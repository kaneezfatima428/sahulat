import mongoose from 'mongoose';

export const BOOKING_STATUSES = [
  'Requested',
  'Accepted',
  'On the way',
  'In Progress',
  'Completed',
  'Cancelled'
];

export const ACTIVE_BOOKING_STATUSES = [
  'Requested',
  'Accepted',
  'On the way',
  'In Progress',
  'Completed'
];

const statusHistoryEntrySchema = new mongoose.Schema(
  {
    status: {
      type: String,
      enum: BOOKING_STATUSES,
      required: true,
      immutable: true
    },
    changedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      immutable: true
    },
    role: {
      type: String,
      enum: ['Customer', 'Provider', 'Admin', 'System'],
      required: true,
      immutable: true
    },
    note: {
      type: String,
      trim: true,
      default: '',
      immutable: true
    },
    timestamp: {
      type: Date,
      default: Date.now,
      required: true,
      immutable: true
    }
  },
  { _id: true }
);

const serializeEntry = (entry) => ({
  status: entry.status,
  changedBy: entry.changedBy ? String(entry.changedBy) : null,
  role: entry.role,
  note: entry.note || '',
  timestamp: entry.timestamp ? new Date(entry.timestamp).toISOString() : null
});

const bookingSchema = new mongoose.Schema(
  {
    trackingNumber: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true
    },
    externalBookingId: {
      type: String,
      sparse: true,
      unique: true,
      trim: true
    },
    customer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Customer is required'],
      index: true
    },
    provider: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ProviderProfile',
      required: [true, 'Provider is required'],
      index: true
    },
    providerUser: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Provider user account is required'],
      index: true
    },
    service: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Service',
      index: true
    },
    serviceId: {
      type: String,
      trim: true,
      index: true
    },
    serviceName: {
      type: String,
      required: [true, 'Service name is required'],
      trim: true
    },
    category: {
      type: String,
      required: [true, 'Category is required'],
      trim: true,
      index: true
    },
    area: {
      type: String,
      required: [true, 'Service area is required'],
      trim: true,
      index: true
    },
    address: {
      type: String,
      trim: true,
      default: ''
    },
    scheduledDate: {
      type: String,
      required: [true, 'Scheduled date (YYYY-MM-DD) is required'],
      match: [/^\d{4}-\d{2}-\d{2}$/, 'scheduledDate must be YYYY-MM-DD'],
      index: true
    },
    scheduledSlot: {
      type: String,
      required: [true, 'Scheduled slot (HH:mm) is required'],
      trim: true
    },
    scheduledFor: {
      type: Date,
      index: true
    },
    bookedAt: {
      type: Date,
      default: Date.now
    },
    status: {
      type: String,
      enum: {
        values: BOOKING_STATUSES,
        message: 'Invalid booking status'
      },
      default: 'Requested',
      index: true
    },
    quotedPricePkr: {
      type: Number,
      required: [true, 'Quoted price in PKR is required'],
      min: [0, 'Quoted price cannot be negative']
    },
    channel: {
      type: String,
      enum: ['Web', 'App', 'AI Assistant', 'API'],
      default: 'Web'
    },
    notes: {
      type: String,
      trim: true,
      default: '',
      maxlength: 1000
    },
    paymentStatus: {
      type: String,
      enum: ['unpaid', 'paid', 'refunded'],
      default: 'unpaid',
      index: true
    },
    payment: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Payment',
      default: null
    },
    review: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Review',
      default: null
    },
    statusHistory: {
      type: [statusHistoryEntrySchema],
      default: []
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

// Prevent double-booked provider slots at the database index level
bookingSchema.index(
  { provider: 1, scheduledDate: 1, scheduledSlot: 1 },
  {
    unique: true,
    partialFilterExpression: {
      status: { $in: ACTIVE_BOOKING_STATUSES }
    }
  }
);

bookingSchema.index({ customer: 1, createdAt: -1 });
bookingSchema.index({ providerUser: 1, status: 1, scheduledDate: 1 });
bookingSchema.index({ status: 1, category: 1, area: 1 });

// Snapshot initial statusHistory on document hydration
bookingSchema.post('init', function (doc) {
  doc._originalStatusHistory = (doc.statusHistory || []).map(serializeEntry);
});

// Guard against any modification or deletion of existing statusHistory entries on .save()
bookingSchema.pre('save', function () {
  if (this.isNew) {
    if (!this.statusHistory || this.statusHistory.length === 0) {
      this.statusHistory = [
        {
          status: this.status || 'Requested',
          changedBy: this.customer,
          role: 'Customer',
          note: 'Booking created',
          timestamp: new Date()
        }
      ];
    }
    return;
  }

  const original = this._originalStatusHistory;
  if (!Array.isArray(original)) return;

  const current = (this.statusHistory || []).map(serializeEntry);
  if (current.length < original.length) {
    const err = new Error('ImmutableViolationError: statusHistory entries cannot be deleted.');
    err.statusCode = 400;
    throw err;
  }

  for (let i = 0; i < original.length; i += 1) {
    const prev = original[i];
    const curr = current[i];
    if (
      prev.status !== curr.status ||
      prev.changedBy !== curr.changedBy ||
      prev.role !== curr.role ||
      prev.note !== curr.note ||
      prev.timestamp !== curr.timestamp
    ) {
      const err = new Error('ImmutableViolationError: Existing statusHistory entries cannot be edited.');
      err.statusCode = 400;
      throw err;
    }
  }
});

bookingSchema.post('save', function (doc) {
  doc._originalStatusHistory = (doc.statusHistory || []).map(serializeEntry);
});

// Guard query-level updates from mutating or deleting statusHistory entries
const blockMutableHistoryQuery = function () {
  const update = this.getUpdate() || {};
  const forbiddenOperators = ['$set', '$unset', '$pull', '$pullAll', '$pop', '$rename', '$setOnInsert'];

  for (const op of forbiddenOperators) {
    if (update[op] && typeof update[op] === 'object') {
      const touchesHistory = Object.keys(update[op]).some(
        (key) => key === 'statusHistory' || key.startsWith('statusHistory.')
      );
      if (touchesHistory) {
        const err = new Error(
          `ImmutableViolationError: '${op}' on statusHistory is forbidden; statusHistory is append-only.`
        );
        err.statusCode = 400;
        throw err;
      }
    }
  }

  if ('statusHistory' in update) {
    const err = new Error(
      'ImmutableViolationError: Direct replacement of statusHistory is forbidden; use $push.'
    );
    err.statusCode = 400;
    throw err;
  }
};

bookingSchema.pre('updateOne', blockMutableHistoryQuery);
bookingSchema.pre('findOneAndUpdate', blockMutableHistoryQuery);
bookingSchema.pre('updateMany', blockMutableHistoryQuery);

const Booking = mongoose.model('Booking', bookingSchema);
export default Booking;
