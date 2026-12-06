import Booking from '../models/Booking.js';
import { asyncHandler } from '../middlewares/error.middleware.js';

export const trackBookingPublic = asyncHandler(async (req, res) => {
  const trackingNumber = String(req.params.trackingNumber || '').trim().toUpperCase();
  if (!trackingNumber) {
    return res.status(400).json({
      success: false,
      message: 'Tracking number is required.'
    });
  }

  // Strictly non-PII projection: never expose customer name, email, phone, address, or internal notes
  const booking = await Booking.findOne({ trackingNumber })
    .select(
      'trackingNumber serviceName category area scheduledDate scheduledSlot status paymentStatus statusHistory updatedAt createdAt'
    )
    .populate('provider', 'providerName isVerified ratingAvg')
    .lean();

  if (!booking) {
    return res.status(404).json({
      success: false,
      message: `No booking found for tracking number '${trackingNumber}'.`
    });
  }

  const timeline = (booking.statusHistory || []).map((entry) => ({
    status: entry.status,
    role: entry.role,
    timestamp: entry.timestamp
  }));

  res.status(200).json({
    success: true,
    tracking: {
      trackingNumber: booking.trackingNumber,
      status: booking.status,
      serviceName: booking.serviceName,
      category: booking.category,
      area: booking.area,
      scheduledDate: booking.scheduledDate,
      scheduledSlot: booking.scheduledSlot,
      paymentStatus: booking.paymentStatus,
      provider: booking.provider
        ? {
            name: booking.provider.providerName,
            isVerified: booking.provider.isVerified,
            ratingAvg: booking.provider.ratingAvg
          }
        : null,
      timeline,
      lastUpdatedAt: booking.updatedAt
    }
  });
});
