import mongoose from 'mongoose';

const documentSchema = new mongoose.Schema(
  {
    label: {
      type: String,
      trim: true,
      default: 'document'
    },
    originalName: {
      type: String,
      trim: true,
      required: true
    },
    url: {
      type: String,
      required: true
    },
    publicId: {
      type: String,
      default: ''
    },
    storageType: {
      type: String,
      enum: ['cloudinary', 'local'],
      default: 'local'
    },
    mimeType: {
      type: String,
      default: ''
    },
    sizeBytes: {
      type: Number,
      default: 0
    },
    uploadedAt: {
      type: Date,
      default: Date.now
    }
  },
  { _id: true }
);

const providerProfileSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true
    },
    externalProviderId: {
      type: String,
      sparse: true,
      unique: true,
      trim: true
    },
    providerName: {
      type: String,
      required: [true, 'Provider name is required'],
      trim: true,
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
    category: {
      type: String,
      required: [true, 'Category is required'],
      trim: true,
      index: true
    },
    serviceName: {
      type: String,
      trim: true,
      default: ''
    },
    areasServed: {
      type: [String],
      default: [],
      index: true
    },
    yearsExperience: {
      type: Number,
      default: 0,
      min: [0, 'Experience cannot be negative']
    },
    hourlyRate: {
      type: Number,
      default: 0,
      min: [0, 'Hourly rate cannot be negative']
    },
    baseRate: {
      type: Number,
      default: 0,
      min: [0, 'Base rate cannot be negative']
    },
    bio: {
      type: String,
      trim: true,
      default: '',
      maxlength: [1500, 'Bio cannot exceed 1500 characters']
    },
    documents: {
      type: [documentSchema],
      default: []
    },
    verificationStatus: {
      type: String,
      enum: ['pending', 'verified', 'rejected'],
      default: 'pending',
      index: true
    },
    isVerified: {
      type: Boolean,
      default: false,
      index: true
    },
    rejectionReason: {
      type: String,
      trim: true,
      default: ''
    },
    verifiedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    verifiedAt: {
      type: Date,
      default: null
    },
    ratingAvg: {
      type: Number,
      default: 0,
      min: 0,
      max: 5
    },
    ratingCount: {
      type: Number,
      default: 0,
      min: 0
    },
    joinedDate: {
      type: Date,
      default: Date.now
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

providerProfileSchema.index({ category: 1, isVerified: 1, ratingAvg: -1 });
providerProfileSchema.index({ providerName: 'text', bio: 'text', serviceName: 'text' });

const ProviderProfile = mongoose.model('ProviderProfile', providerProfileSchema);
export default ProviderProfile;
