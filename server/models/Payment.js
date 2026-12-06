import mongoose from 'mongoose';

const paymentSchema = new mongoose.Schema(
  {
    booking: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Booking',
      required: true,
      index: true
    },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true
    },
    receiptNumber: {
      type: String,
      required: true,
      unique: true,
      trim: true
    },
    externalPaymentId: {
      type: String,
      sparse: true,
      unique: true,
      trim: true
    },
    method: {
      type: String,
      enum: ['Sahulat Wallet', 'Raast', 'JazzCash', 'Easypaisa', 'Card', 'Cash on Service'],
      default: 'Sahulat Wallet'
    },
    amountPkr: {
      type: Number,
      required: true,
      min: 0
    },
    currency: {
      type: String,
      default: 'PKR'
    },
    status: {
      type: String,
      enum: ['paid', 'refunded', 'failed'],
      default: 'paid',
      index: true
    },
    paidAt: {
      type: Date,
      default: Date.now
    },
    idempotencyKey: {
      type: String,
      trim: true,
      index: true
    },
    qrTrackingUrl: {
      type: String,
      default: ''
    },
    qrCodeDataUrl: {
      type: String,
      default: ''
    },
    isFlaggedFraud: {
      type: Boolean,
      default: false
    }
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      }
    }
  }
);

paymentSchema.index(
  { booking: 1, status: 1 },
  { unique: true, partialFilterExpression: { status: 'paid' } }
);

const Payment = mongoose.model('Payment', paymentSchema);
export default Payment;
