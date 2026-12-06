import mongoose from 'mongoose';

const serviceSchema = new mongoose.Schema(
  {
    serviceId: {
      type: String,
      required: [true, 'Service ID is required'],
      unique: true,
      trim: true
    },
    category: {
      type: String,
      required: [true, 'Category is required'],
      trim: true,
      index: true
    },
    serviceName: {
      type: String,
      required: [true, 'Service name is required'],
      trim: true,
      index: true
    },
    minPricePkr: {
      type: Number,
      required: true,
      min: 0
    },
    maxPricePkr: {
      type: Number,
      required: true,
      min: 0
    },
    description: {
      type: String,
      trim: true,
      default: ''
    },
    isActive: {
      type: Boolean,
      default: true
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

const Service = mongoose.model('Service', serviceSchema);
export default Service;
