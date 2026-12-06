import crypto from 'node:crypto';
import mongoose from 'mongoose';
import QRCode from 'qrcode';
import Wallet from '../models/Wallet.js';
import Payment from '../models/Payment.js';
import Booking from '../models/Booking.js';
import IdempotencyRecord from '../models/IdempotencyRecord.js';
import { supportsTransactions } from '../config/db.js';
import { env } from '../config/env.js';
import { generateReceiptNumber } from './tracking.service.js';
import { createNotification, notifyAdmins } from './notification.service.js';
import { createHttpError } from '../utils/validators.util.js';

export const getOrCreateWallet = async (userId, initialBalance = 0) => {
  let wallet = await Wallet.findOne({ user: userId });
  if (!wallet) {
    wallet = await Wallet.create({
      user: userId,
      balance: initialBalance,
      currency: 'PKR',
      transactions:
        initialBalance > 0
          ? [
              {
                type: 'topup',
                amount: initialBalance,
                balanceAfter: initialBalance,
                method: 'Initial Seed',
                reference: 'INIT-WALLET',
                description: 'Initial Sahulat Wallet balance'
              }
            ]
          : []
    });
  }
  return wallet;
};

export const topUpWallet = async ({ userId, amount, method = 'Raast', reference = '' }) => {
  const numericAmount = Number(amount);
  if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
    throw createHttpError(400, 'Top-up amount must be a positive number in PKR.');
  }
  if (numericAmount > 500000) {
    throw createHttpError(400, 'Maximum single top-up limit is PKR 500,000.');
  }

  await getOrCreateWallet(userId);
  const refCode = reference || `TOP-${Date.now()}`;

  // Atomic increment and ledger push
  const current = await Wallet.findOne({ user: userId }).select('balance');
  const expectedAfter = (current?.balance || 0) + numericAmount;

  const updated = await Wallet.findOneAndUpdate(
    { user: userId },
    [
      {
        $set: {
          balance: { $add: ['$balance', numericAmount] },
          transactions: {
            $concatArrays: [
              '$transactions',
              [
                {
                  _id: new mongoose.Types.ObjectId(),
                  type: 'topup',
                  amount: numericAmount,
                  balanceAfter: { $add: ['$balance', numericAmount] },
                  method: String(method || 'Raast'),
                  reference: refCode,
                  description: `Wallet top-up via ${method || 'Raast'}`,
                  booking: null,
                  createdAt: new Date()
                }
              ]
            ]
          }
        }
      }
    ],
    { returnDocument: 'after', updatePipeline: true }
  ).catch(async () => {
    // Fallback for MongoDB topologies that disallow pipeline updates in tests
    const doc = await Wallet.findOneAndUpdate(
      { user: userId },
      {
        $inc: { balance: numericAmount },
        $push: {
          transactions: {
            type: 'topup',
            amount: numericAmount,
            balanceAfter: expectedAfter,
            method: String(method || 'Raast'),
            reference: refCode,
            description: `Wallet top-up via ${method || 'Raast'}`
          }
        }
      },
      { returnDocument: 'after' }
    );
    return doc;
  });

  return updated;
};

const hashPaymentRequest = ({ bookingId, amount, method }) =>
  crypto
    .createHash('sha256')
    .update(JSON.stringify({ bookingId: String(bookingId), amount: Number(amount), method: String(method) }))
    .digest('hex');

const buildReceiptPayload = async ({ booking, payment, idempotencyKey, walletBalance }) => {
  const populatedBooking = await Booking.findById(booking._id)
    .populate('customer', 'name email phone area')
    .populate('provider', 'providerName category serviceName areasServed isVerified');

  const qrTrackingUrl = `${env.publicAppUrl.replace(/\/$/, '')}/api/public/track/${booking.trackingNumber}`;
  let qrCodeDataUrl = payment.qrCodeDataUrl;
  if (!qrCodeDataUrl) {
    qrCodeDataUrl = await QRCode.toDataURL(qrTrackingUrl);
  }

  return {
    success: true,
    message: 'Payment processed successfully via Sahulat Wallet.',
    replayed: false,
    receipt: {
      receiptNumber: payment.receiptNumber,
      trackingNumber: booking.trackingNumber,
      bookingId: booking._id,
      amount: payment.amountPkr,
      currency: 'PKR',
      method: payment.method,
      status: payment.status,
      paidAt: payment.paidAt,
      idempotencyKey,
      qrTrackingUrl,
      qrCodeDataUrl,
      lineItems: [
        {
          serviceName: booking.serviceName,
          category: booking.category,
          area: booking.area,
          providerName: populatedBooking?.provider?.providerName || 'Sahulat Provider',
          scheduledDate: booking.scheduledDate,
          scheduledSlot: booking.scheduledSlot,
          amountPkr: payment.amountPkr
        }
      ]
    },
    wallet: {
      balance: walletBalance,
      currency: 'PKR'
    }
  };
};

export const payForBooking = async ({
  booking,
  payerUser,
  idempotencyKey,
  method = 'Sahulat Wallet',
  requestedAmount
}) => {
  const cleanKey = String(idempotencyKey || '').trim();
  if (!cleanKey) {
    throw createHttpError(400, 'Idempotency-Key header is required for booking payments.');
  }
  if (cleanKey.length > 128) {
    throw createHttpError(400, 'Idempotency-Key cannot exceed 128 characters.');
  }

  const amount = requestedAmount !== undefined ? Number(requestedAmount) : booking.quotedPricePkr;
  if (!Number.isFinite(amount) || amount <= 0) {
    throw createHttpError(400, 'Payment amount must be greater than 0 PKR.');
  }
  if (amount !== booking.quotedPricePkr) {
    throw createHttpError(
      400,
      `Payment amount (${amount} PKR) must match the booking quoted price (${booking.quotedPricePkr} PKR).`
    );
  }

  const requestHash = hashPaymentRequest({
    bookingId: booking._id,
    amount,
    method
  });

  // 1. Check existing idempotency record for (userId, idempotencyKey)
  const existingIdempotency = await IdempotencyRecord.findOne({
    userId: payerUser._id,
    idempotencyKey: cleanKey
  });

  if (existingIdempotency) {
    if (existingIdempotency.requestHash !== requestHash) {
      throw createHttpError(
        409,
        'Idempotency conflict: This Idempotency-Key was already used with a different booking or amount.'
      );
    }
    return {
      replayed: true,
      statusCode: existingIdempotency.statusCode || 200,
      payload: {
        ...existingIdempotency.responseBody,
        replayed: true
      }
    };
  }

  // 2. Validate booking eligibility
  if (booking.status === 'Cancelled') {
    throw createHttpError(400, 'Cannot pay for a cancelled booking.');
  }
  if (booking.paymentStatus === 'paid') {
    throw createHttpError(409, 'This booking has already been paid.');
  }

  const walletOwnerId = booking.customer;
  await getOrCreateWallet(walletOwnerId);

  const receiptNumber = await generateReceiptNumber(2026);
  const qrTrackingUrl = `${env.publicAppUrl.replace(/\/$/, '')}/api/public/track/${booking.trackingNumber}`;
  const qrCodeDataUrl = await QRCode.toDataURL(qrTrackingUrl);

  const useTransactions = await supportsTransactions();

  const executePaymentSteps = async (session = null) => {
    const opts = session ? { returnDocument: 'after', session } : { returnDocument: 'after' };

    // Atomic balance deduction: fails safely if balance < amount under concurrency
    const updatedWallet = await Wallet.findOneAndUpdate(
      { user: walletOwnerId, balance: { $gte: amount } },
      {
        $inc: { balance: -amount },
        $push: {
          transactions: {
            type: 'payment',
            amount,
            balanceAfter: 0, // updated below or computed cleanly
            method,
            reference: receiptNumber,
            description: `Payment for ${booking.trackingNumber} (${booking.serviceName})`,
            booking: booking._id,
            createdAt: new Date()
          }
        }
      },
      opts
    );

    if (!updatedWallet) {
      throw createHttpError(
        402,
        `Insufficient Sahulat Wallet balance. Required: PKR ${amount}. Please top up your wallet.`
      );
    }

    // Patch balanceAfter on the pushed transaction accurately
    const lastTx = updatedWallet.transactions[updatedWallet.transactions.length - 1];
    if (lastTx) {
      lastTx.balanceAfter = updatedWallet.balance;
      await updatedWallet.save(session ? { session } : {});
    }

    let payment;
    try {
      const createdPayments = await Payment.create(
        [
          {
            booking: booking._id,
            user: walletOwnerId,
            receiptNumber,
            method,
            amountPkr: amount,
            currency: 'PKR',
            status: 'paid',
            paidAt: new Date(),
            idempotencyKey: cleanKey,
            qrTrackingUrl,
            qrCodeDataUrl
          }
        ],
        session ? { session } : {}
      );
      payment = createdPayments[0];

      const updatedBooking = await Booking.findOneAndUpdate(
        { _id: booking._id, paymentStatus: { $ne: 'paid' } },
        { $set: { paymentStatus: 'paid', payment: payment._id } },
        opts
      );

      if (!updatedBooking) {
        throw createHttpError(409, 'Booking payment was already completed by a concurrent request.');
      }

      const responseBody = await buildReceiptPayload({
        booking: updatedBooking,
        payment,
        idempotencyKey: cleanKey,
        walletBalance: updatedWallet.balance
      });

      await IdempotencyRecord.create(
        [
          {
            userId: payerUser._id,
            idempotencyKey: cleanKey,
            requestHash,
            statusCode: 200,
            responseBody,
            bookingId: booking._id
          }
        ],
        session ? { session } : {}
      );

      return { responseBody, payment };
    } catch (err) {
      // Compensating rollback when running on standalone MongoDB without multi-doc transactions
      if (!session) {
        await Wallet.updateOne(
          { user: walletOwnerId },
          {
            $inc: { balance: amount },
            $push: {
              transactions: {
                type: 'refund',
                amount,
                balanceAfter: updatedWallet.balance + amount,
                method: 'Auto-Rollback',
                reference: `RB-${receiptNumber}`,
                description: `Automatic rollback for failed/duplicate payment on ${booking.trackingNumber}`,
                booking: booking._id
              }
            }
          }
        );
        if (payment?._id) {
          await Payment.deleteOne({ _id: payment._id });
        }
      }
      throw err;
    }
  };

  let result;
  try {
    if (useTransactions) {
      const session = await mongoose.startSession();
      try {
        await session.withTransaction(async () => {
          result = await executePaymentSteps(session);
        });
      } finally {
        await session.endSession();
      }
    } else {
      result = await executePaymentSteps(null);
    }
  } catch (err) {
    // Handle concurrent identical Idempotency-Key race cleanly
    if (err.code === 11000) {
      const winner = await IdempotencyRecord.findOne({
        userId: payerUser._id,
        idempotencyKey: cleanKey
      });
      if (winner) {
        if (winner.requestHash !== requestHash) {
          throw createHttpError(
            409,
            'Idempotency conflict: Key already used with a different booking or amount.'
          );
        }
        return {
          replayed: true,
          statusCode: winner.statusCode || 200,
          payload: {
            ...winner.responseBody,
            replayed: true
          }
        };
      }
    }
    throw err;
  }

  // Emit real-time payment confirmation notifications
  const notifyData = {
    bookingId: booking._id,
    trackingNumber: booking.trackingNumber,
    receiptNumber: result.payment.receiptNumber,
    amountPkr: amount,
    paidAt: result.payment.paidAt
  };

  await createNotification({
    recipientId: booking.customer,
    type: 'wallet:payment_received',
    title: `Payment Receipt ${result.payment.receiptNumber}`,
    message: `PKR ${amount} paid for ${booking.trackingNumber} (${booking.serviceName}).`,
    data: notifyData
  });

  await createNotification({
    recipientId: booking.providerUser,
    type: 'wallet:payment_received',
    title: `Payment Received for ${booking.trackingNumber}`,
    message: `Customer paid PKR ${amount} for ${booking.serviceName}.`,
    data: notifyData
  });

  await notifyAdmins({
    type: 'wallet:payment_received',
    title: `Wallet Payment ${result.payment.receiptNumber}`,
    message: `PKR ${amount} received for ${booking.trackingNumber}.`,
    data: notifyData
  });

  return {
    replayed: false,
    statusCode: 200,
    payload: result.responseBody
  };
};
