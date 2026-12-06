import Booking from '../models/Booking.js';
import Payment from '../models/Payment.js';
import Review from '../models/Review.js';
import ProviderProfile from '../models/ProviderProfile.js';
import { createBooking, transitionBookingStatus } from '../services/booking.service.js';
import { payForBooking } from '../services/wallet.service.js';
import { asyncHandler } from '../middlewares/error.middleware.js';
import { parsePagination } from '../utils/validators.util.js';

export const createBookingHandler = asyncHandler(async (req, res) => {
  const booking = await createBooking({
    customerUser: req.user,
    payload: req.body
  });

  const populated = await Booking.findById(booking._id)
    .populate('provider', 'providerName category serviceName isVerified ratingAvg')
    .populate('customer', 'name email phone area');

  res.status(201).json({
    success: true,
    message: 'Booking requested successfully.',
    booking: populated
  });
});

export const listBookingsHandler = asyncHandler(async (req, res) => {
  const { status, category, area, paymentStatus, search } = req.query;
  const { page, limit, skip } = parsePagination(req.query, 20, 100);

  const filter = {};
  if (req.user.role === 'Customer') {
    filter.customer = req.user._id;
  } else if (req.user.role === 'Provider') {
    filter.providerUser = req.user._id;
  }

  if (status) filter.status = status;
  if (category) filter.category = new RegExp(`^${String(category).trim()}$`, 'i');
  if (area) filter.area = new RegExp(String(area).trim(), 'i');
  if (paymentStatus) filter.paymentStatus = paymentStatus;
  if (search) {
    const regex = new RegExp(String(search).trim(), 'i');
    filter.$or = [{ trackingNumber: regex }, { serviceName: regex }, { area: regex }];
  }

  const [bookings, total] = await Promise.all([
    Booking.find(filter)
      .populate('customer', 'name email phone area')
      .populate('provider', 'providerName category serviceName isVerified ratingAvg')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Booking.countDocuments(filter)
  ]);

  res.status(200).json({
    success: true,
    page,
    limit,
    total,
    pages: Math.ceil(total / limit),
    bookings
  });
});

export const getBookingByIdHandler = asyncHandler(async (req, res) => {
  const booking = await Booking.findById(req.booking._id)
    .populate('customer', 'name email phone area')
    .populate('provider', 'providerName category serviceName areasServed isVerified ratingAvg')
    .populate('payment')
    .populate('review');

  res.status(200).json({
    success: true,
    booking
  });
});

export const updateBookingStatusHandler = asyncHandler(async (req, res) => {
  const { status, note } = req.body;
  const updated = await transitionBookingStatus({
    booking: req.booking,
    actorUser: req.user,
    nextStatus: status,
    note
  });

  res.status(200).json({
    success: true,
    message: `Booking status updated to '${updated.status}'.`,
    booking: updated
  });
});

export const payBookingHandler = asyncHandler(async (req, res) => {
  if (req.user.role === 'Provider') {
    return res.status(403).json({
      success: false,
      message: 'Forbidden: Providers cannot initiate payment on behalf of a customer.'
    });
  }

  const idempotencyKey = req.get('Idempotency-Key') || req.headers['idempotency-key'];
  const { method = 'Sahulat Wallet', amount } = req.body || {};

  const result = await payForBooking({
    booking: req.booking,
    payerUser: req.user,
    idempotencyKey,
    method,
    requestedAmount: amount
  });

  if (result.replayed) {
    res.set('X-Idempotent-Replay', 'true');
  }

  res.status(result.statusCode).json(result.payload);
});

export const getBookingReceiptHandler = asyncHandler(async (req, res) => {
  const payment = await Payment.findOne({
    booking: req.booking._id,
    status: 'paid'
  }).lean();

  if (!payment) {
    return res.status(404).json({
      success: false,
      message: 'No paid receipt found for this booking yet.'
    });
  }

  const provider = await ProviderProfile.findById(req.booking.provider)
    .select('providerName category serviceName isVerified')
    .lean();

  res.status(200).json({
    success: true,
    receipt: {
      receiptNumber: payment.receiptNumber,
      trackingNumber: req.booking.trackingNumber,
      bookingId: req.booking._id,
      amount: payment.amountPkr,
      currency: payment.currency,
      method: payment.method,
      status: payment.status,
      paidAt: payment.paidAt,
      idempotencyKey: payment.idempotencyKey,
      qrTrackingUrl: payment.qrTrackingUrl,
      qrCodeDataUrl: payment.qrCodeDataUrl,
      lineItems: [
        {
          serviceName: req.booking.serviceName,
          category: req.booking.category,
          area: req.booking.area,
          providerName: provider?.providerName || 'Sahulat Provider',
          scheduledDate: req.booking.scheduledDate,
          scheduledSlot: req.booking.scheduledSlot,
          amountPkr: payment.amountPkr
        }
      ]
    }
  });
});

export const createBookingReviewHandler = asyncHandler(async (req, res) => {
  if (!req.booking.customer.equals(req.user._id)) {
    return res.status(403).json({
      success: false,
      message: 'Forbidden: Only the booking customer can submit a review.'
    });
  }

  if (req.booking.status !== 'Completed') {
    return res.status(400).json({
      success: false,
      message: `Reviews can only be submitted after booking status is 'Completed' (current: '${req.booking.status}').`
    });
  }

  const existing = await Review.findOne({ booking: req.booking._id });
  if (existing) {
    return res.status(409).json({
      success: false,
      message: 'A review has already been submitted for this booking.'
    });
  }

  const ratingNum = Number(req.body.rating);
  if (!Number.isFinite(ratingNum) || ratingNum < 1 || ratingNum > 5) {
    return res.status(400).json({
      success: false,
      message: 'Rating must be a number between 1 and 5.'
    });
  }

  const review = await Review.create({
    booking: req.booking._id,
    customer: req.user._id,
    provider: req.booking.provider,
    rating: ratingNum,
    comment: String(req.body.comment || '').trim()
  });

  req.booking.review = review._id;
  await req.booking.save();

  // Recalculate provider rating average and count accurately
  const [stats] = await Review.aggregate([
    { $match: { provider: req.booking.provider } },
    {
      $group: {
        _id: '$provider',
        avg: { $avg: '$rating' },
        count: { $sum: 1 }
      }
    }
  ]);

  if (stats) {
    await ProviderProfile.updateOne(
      { _id: req.booking.provider },
      {
        $set: {
          ratingAvg: Math.round(stats.avg * 100) / 100,
          ratingCount: stats.count
        }
      }
    );
  }

  res.status(201).json({
    success: true,
    message: 'Review submitted successfully.',
    review,
    providerRating: stats
      ? { ratingAvg: Math.round(stats.avg * 100) / 100, ratingCount: stats.count }
      : undefined
  });
});
