import mongoose from 'mongoose';

const providerAvailabilitySchema = new mongoose.Schema(
  {
    provider: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ProviderProfile',
      required: true,
      index: true
    },
    externalProviderId: {
      type: String,
      trim: true,
      index: true
    },
    date: {
      type: String,
      required: [true, 'Date (YYYY-MM-DD) is required'],
      match: [/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format'],
      index: true
    },
    slot: {
      type: String,
      required: [true, 'Time slot (HH:mm) is required'],
      match: [/^\d{2}:\d{2}$/, 'Slot must be in HH:mm format']
    },
    isBooked: {
      type: Boolean,
      default: false,
      index: true
    },
    booking: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Booking',
      default: null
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

providerAvailabilitySchema.index({ provider: 1, date: 1, slot: 1 }, { unique: true });

const ProviderAvailability = mongoose.model('ProviderAvailability', providerAvailabilitySchema);
export default ProviderAvailability;
