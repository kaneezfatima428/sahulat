import mongoose from 'mongoose';
import Booking, { ACTIVE_BOOKING_STATUSES, BOOKING_STATUSES } from '../models/Booking.js';
import ProviderProfile from '../models/ProviderProfile.js';
import ProviderAvailability from '../models/ProviderAvailability.js';
import Service from '../models/Service.js';
import { generateTrackingNumber } from './tracking.service.js';
import { createNotification, notifyAdmins } from './notification.service.js';
import { getIO } from '../sockets/socket.js';
import { createHttpError, isValidDateString, isValidSlotString } from '../utils/validators.util.js';

export const VALID_TRANSITIONS = {
  Requested: ['Accepted', 'Cancelled'],
  Accepted: ['On the way', 'Cancelled'],
  'On the way': ['In Progress', 'Cancelled'],
  'In Progress': ['Completed'],
  Completed: [],
  Cancelled: []
};

const PROVIDER_PROGRESS_TRANSITIONS = {
  Requested: ['Accepted', 'Cancelled'],
  Accepted: ['On the way', 'Cancelled'],
  'On the way': ['In Progress'],
  'In Progress': ['Completed'],
  Completed: [],
  Cancelled: []
};

export const resolveProviderByIdentifier = async (providerIdentifier) => {
  if (!providerIdentifier) return null;
  if (mongoose.Types.ObjectId.isValid(providerIdentifier)) {
    const byId = await ProviderProfile.findOne({
      $or: [{ _id: providerIdentifier }, { user: providerIdentifier }]
    }).populate('service');
    if (byId) return byId;
  }
  return ProviderProfile.findOne({
    externalProviderId: String(providerIdentifier).trim().toUpperCase()
  }).populate('service');
};

export const resolveServiceByIdentifier = async (serviceIdentifier) => {
  if (!serviceIdentifier) return null;
  if (mongoose.Types.ObjectId.isValid(serviceIdentifier)) {
    const byId = await Service.findById(serviceIdentifier);
    if (byId) return byId;
  }
  return Service.findOne({
    serviceId: String(serviceIdentifier).trim().toUpperCase()
  });
};

export const createBooking = async ({ customerUser, payload }) => {
  const {
    providerId,
    serviceId,
    area,
    address = '',
    scheduledDate,
    scheduledSlot,
    notes = '',
    quotedPricePkr,
    channel = 'Web'
  } = payload;

  if (!providerId) throw createHttpError(400, 'providerId is required.');
  if (!area || !String(area).trim()) throw createHttpError(400, 'Service area is required.');
  if (!isValidDateString(scheduledDate)) {
    throw createHttpError(400, 'scheduledDate must be in YYYY-MM-DD format.');
  }
  if (!isValidSlotString(scheduledSlot)) {
    throw createHttpError(400, 'scheduledSlot must be in HH:mm format (e.g. 11:00).');
  }

  const provider = await resolveProviderByIdentifier(providerId);
  if (!provider) throw createHttpError(404, 'Selected provider not found.');
  if (provider.verificationStatus === 'rejected') {
    throw createHttpError(400, 'Cannot book a provider whose verification was rejected.');
  }

  let service = serviceId ? await resolveServiceByIdentifier(serviceId) : null;
  if (!service && provider.service) {
    service = provider.service._id ? provider.service : await Service.findById(provider.service);
  }
  if (!service && provider.serviceId) {
    service = await Service.findOne({ serviceId: provider.serviceId });
  }

  const resolvedServiceName = service?.serviceName || provider.serviceName || provider.category;
  const resolvedCategory = service?.category || provider.category;
  const resolvedServiceId = service?.serviceId || provider.serviceId || '';

  // Compute quoted price if not explicitly provided
  let price = Number(quotedPricePkr);
  if (!Number.isFinite(price) || price <= 0) {
    if (provider.baseRate > 0) {
      price = provider.baseRate;
    } else if (service) {
      price = Math.round((service.minPricePkr + service.maxPricePkr) / 2);
    } else {
      price = 1500;
    }
  }

  // Check for existing active booking collision first
  const existingSlotBooking = await Booking.findOne({
    provider: provider._id,
    scheduledDate,
    scheduledSlot,
    status: { $in: ACTIVE_BOOKING_STATUSES }
  }).lean();

  if (existingSlotBooking) {
    throw createHttpError(
      409,
      `Slot conflict: Provider already has an active booking on ${scheduledDate} at ${scheduledSlot}.`
    );
  }

  // If provider has availability configured for this date, validate & lock the slot atomically
  const hasCalendarForDate = await ProviderAvailability.exists({
    provider: provider._id,
    date: scheduledDate
  });

  let lockedSlotDoc = null;
  if (hasCalendarForDate) {
    lockedSlotDoc = await ProviderAvailability.findOneAndUpdate(
      {
        provider: provider._id,
        date: scheduledDate,
        slot: scheduledSlot,
        isBooked: false
      },
      { $set: { isBooked: true } },
      { returnDocument: 'after' }
    );

    if (!lockedSlotDoc) {
      throw createHttpError(
        409,
        `Slot unavailable: ${scheduledSlot} on ${scheduledDate} is not open or already booked for this provider.`
      );
    }
  }

  const trackingNumber = await generateTrackingNumber(2026);
  const scheduledForDate = new Date(`${scheduledDate}T${scheduledSlot}:00+05:00`);

  let booking;
  try {
    booking = await Booking.create({
      trackingNumber,
      customer: customerUser._id,
      provider: provider._id,
      providerUser: provider.user,
      service: service?._id || undefined,
      serviceId: resolvedServiceId,
      serviceName: resolvedServiceName,
      category: resolvedCategory,
      area: String(area).trim(),
      address: String(address).trim(),
      scheduledDate,
      scheduledSlot,
      scheduledFor: Number.isNaN(scheduledForDate.getTime()) ? undefined : scheduledForDate,
      status: 'Requested',
      quotedPricePkr: price,
      channel: ['Web', 'App', 'AI Assistant', 'API'].includes(channel) ? channel : 'Web',
      notes: String(notes || '').trim(),
      statusHistory: [
        {
          status: 'Requested',
          changedBy: customerUser._id,
          role: 'Customer',
          note: notes ? `Requested: ${String(notes).trim()}` : 'Booking requested by customer',
          timestamp: new Date()
        }
      ]
    });

    if (lockedSlotDoc) {
      await ProviderAvailability.updateOne(
        { _id: lockedSlotDoc._id },
        { $set: { booking: booking._id } }
      );
    }
  } catch (error) {
    // Release locked calendar slot if booking creation failed (e.g. concurrent 11000 duplicate slot)
    if (lockedSlotDoc) {
      await ProviderAvailability.updateOne(
        { _id: lockedSlotDoc._id },
        { $set: { isBooked: false, booking: null } }
      );
    }
    if (error.code === 11000) {
      throw createHttpError(
        409,
        `Slot conflict: Provider is already booked on ${scheduledDate} at ${scheduledSlot}.`
      );
    }
    throw error;
  }

  // Real-time notifications: booking:new_job to Provider, role:providers, and Admins
  const eventData = {
    bookingId: booking._id,
    trackingNumber: booking.trackingNumber,
    serviceName: booking.serviceName,
    category: booking.category,
    area: booking.area,
    scheduledDate: booking.scheduledDate,
    scheduledSlot: booking.scheduledSlot,
    quotedPricePkr: booking.quotedPricePkr,
    status: booking.status
  };

  await createNotification({
    recipientId: provider.user,
    type: 'booking:new_job',
    title: `New Job Request: ${booking.trackingNumber}`,
    message: `${customerUser.name} requested ${booking.serviceName} in ${booking.area} on ${booking.scheduledDate} at ${booking.scheduledSlot}.`,
    data: eventData,
    extraRooms: ['role:providers']
  });

  await notifyAdmins({
    type: 'booking:new_job',
    title: `New Booking ${booking.trackingNumber}`,
    message: `${booking.serviceName} in ${booking.area} (PKR ${booking.quotedPricePkr}) assigned to ${provider.providerName}.`,
    data: eventData
  });

  return booking;
};

export const transitionBookingStatus = async ({ booking, actorUser, nextStatus, note = '' }) => {
  if (!nextStatus || !BOOKING_STATUSES.includes(nextStatus)) {
    throw createHttpError(
      400,
      `Invalid status '${nextStatus}'. Valid statuses: ${BOOKING_STATUSES.join(', ')}.`
    );
  }

  const currentStatus = booking.status;
  if (currentStatus === nextStatus) {
    throw createHttpError(400, `Booking is already in '${currentStatus}' status.`);
  }

  if (currentStatus === 'Completed' || currentStatus === 'Cancelled') {
    throw createHttpError(400, `Cannot change status once booking is '${currentStatus}'.`);
  }

  // Role-based state machine validation
  if (actorUser.role === 'Customer') {
    if (!booking.customer.equals(actorUser._id)) {
      throw createHttpError(403, 'Forbidden: Only the booking customer can perform this action.');
    }
    if (nextStatus !== 'Cancelled') {
      throw createHttpError(
        403,
        'Forbidden: Customers can only cancel bookings; providers advance service progress.'
      );
    }
    if (!['Requested', 'Accepted', 'On the way'].includes(currentStatus)) {
      throw createHttpError(
        400,
        `Cannot cancel booking once status is '${currentStatus}'. Customers can only cancel before 'In Progress'.`
      );
    }
  } else if (actorUser.role === 'Provider') {
    if (!booking.providerUser.equals(actorUser._id)) {
      throw createHttpError(403, 'Forbidden: Only the assigned provider can update this job.');
    }
    const allowedForProvider = PROVIDER_PROGRESS_TRANSITIONS[currentStatus] || [];
    if (!allowedForProvider.includes(nextStatus)) {
      throw createHttpError(
        400,
        `Invalid transition for Provider from '${currentStatus}' to '${nextStatus}'. Allowed: ${
          allowedForProvider.join(', ') || 'none'
        }.`
      );
    }
  } else if (actorUser.role === 'Admin') {
    const allowedForAdmin =
      currentStatus === 'In Progress'
        ? ['Completed', 'Cancelled']
        : VALID_TRANSITIONS[currentStatus] || [];
    if (!allowedForAdmin.includes(nextStatus)) {
      throw createHttpError(
        400,
        `Invalid transition from '${currentStatus}' to '${nextStatus}'.`
      );
    }
  } else {
    throw createHttpError(403, 'Forbidden: Unauthorized role for status update.');
  }

  const historyEntry = {
    status: nextStatus,
    changedBy: actorUser._id,
    role: actorUser.role,
    note: String(note || `Status changed from ${currentStatus} to ${nextStatus}`).trim(),
    timestamp: new Date()
  };

  booking.status = nextStatus;
  booking.statusHistory.push(historyEntry);
  await booking.save();

  // Release availability slot if booking is cancelled
  if (nextStatus === 'Cancelled') {
    await ProviderAvailability.updateMany(
      { booking: booking._id },
      { $set: { isBooked: false, booking: null } }
    );
  }

  const eventData = {
    bookingId: booking._id,
    trackingNumber: booking.trackingNumber,
    previousStatus: currentStatus,
    status: nextStatus,
    changedByRole: actorUser.role,
    note: historyEntry.note,
    timestamp: historyEntry.timestamp
  };

  // Notify Customer
  await createNotification({
    recipientId: booking.customer,
    type: 'booking:status_updated',
    title: `Booking ${booking.trackingNumber}: ${nextStatus}`,
    message: `Your ${booking.serviceName} booking is now '${nextStatus}'.`,
    data: eventData,
    extraRooms: [`booking:${booking._id.toString()}`]
  });

  // Notify Assigned Provider
  await createNotification({
    recipientId: booking.providerUser,
    type: 'booking:status_updated',
    title: `Job ${booking.trackingNumber}: ${nextStatus}`,
    message: `${booking.serviceName} status updated to '${nextStatus}' by ${actorUser.role}.`,
    data: eventData
  });

  // Emit to Admins
  const io = getIO();
  if (io) {
    io.to('role:admins').emit('booking:status_updated', eventData);
  }

  return booking;
};
