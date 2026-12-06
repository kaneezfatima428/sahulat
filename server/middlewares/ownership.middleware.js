import mongoose from 'mongoose';
import Booking from '../models/Booking.js';
import ProviderProfile from '../models/ProviderProfile.js';

export const isBookingParticipant = async (req, res, next) => {
  try {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required.'
      });
    }

    const { id } = req.params;
    let booking = null;

    if (mongoose.Types.ObjectId.isValid(id)) {
      booking = await Booking.findById(id);
    } else if (/^SH-\d{4}-\d+$/i.test(id)) {
      booking = await Booking.findOne({ trackingNumber: id.toUpperCase() });
    } else {
      return res.status(400).json({
        success: false,
        message: 'Invalid booking identifier format.'
      });
    }

    if (!booking) {
      return res.status(404).json({
        success: false,
        message: 'Booking not found.'
      });
    }

    const userId = req.user._id.toString();
    const isOwnerCustomer = booking.customer && booking.customer.toString() === userId;
    const isAssignedProvider = booking.providerUser && booking.providerUser.toString() === userId;
    const isAdminUser = req.user.role === 'Admin';

    if (!isOwnerCustomer && !isAssignedProvider && !isAdminUser) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: You are not a participant of this booking.'
      });
    }

    req.booking = booking;
    next();
  } catch (error) {
    next(error);
  }
};

export const isProviderOwner = async (req, res, next) => {
  try {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required.'
      });
    }

    const { id } = req.params;
    let provider = null;

    if (mongoose.Types.ObjectId.isValid(id)) {
      provider = await ProviderProfile.findOne({
        $or: [{ _id: id }, { user: id }]
      });
    } else {
      provider = await ProviderProfile.findOne({ externalProviderId: id.toUpperCase() });
    }

    if (!provider) {
      return res.status(404).json({
        success: false,
        message: 'Provider profile not found.'
      });
    }

    const isOwner = provider.user && provider.user.toString() === req.user._id.toString();
    const isAdminUser = req.user.role === 'Admin';

    if (!isOwner && !isAdminUser) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: You do not own this provider profile.'
      });
    }

    req.providerProfile = provider;
    next();
  } catch (error) {
    next(error);
  }
};
