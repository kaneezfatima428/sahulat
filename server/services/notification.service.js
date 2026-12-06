import Notification from '../models/Notification.js';
import User from '../models/User.js';
import { getIO } from '../sockets/socket.js';

export const createNotification = async ({
  recipientId,
  type = 'system',
  title,
  message,
  data = {},
  emit = true,
  extraRooms = []
}) => {
  const notification = await Notification.create({
    recipient: recipientId,
    type,
    title,
    message,
    data
  });

  if (emit) {
    const io = getIO();
    if (io) {
      const payload = {
        notificationId: notification._id,
        type,
        title,
        message,
        data,
        isRead: false,
        createdAt: notification.createdAt
      };
      const rooms = Array.from(new Set([`user:${recipientId.toString()}`, ...extraRooms]));
      io.to(rooms).emit(type, payload);
      io.to(`user:${recipientId.toString()}`).emit('notification:new', payload);
    }
  }

  return notification;
};

export const notifyManyRecipients = async ({
  recipientIds = [],
  type = 'system',
  title,
  message,
  data = {},
  extraRooms = []
}) => {
  const uniqueIds = Array.from(new Set(recipientIds.filter(Boolean).map((id) => id.toString())));
  if (uniqueIds.length === 0 && extraRooms.length === 0) return [];

  const docs = uniqueIds.map((recipient) => ({
    recipient,
    type,
    title,
    message,
    data
  }));

  const saved = docs.length > 0 ? await Notification.insertMany(docs) : [];

  const io = getIO();
  if (io) {
    const rooms = Array.from(new Set([...uniqueIds.map((id) => `user:${id}`), ...extraRooms]));
    const payload = {
      type,
      title,
      message,
      data,
      createdAt: new Date().toISOString()
    };
    if (rooms.length > 0) {
      io.to(rooms).emit(type, payload);
    }
    saved.forEach((doc) => {
      io.to(`user:${doc.recipient.toString()}`).emit('notification:new', {
        notificationId: doc._id,
        ...payload,
        isRead: false,
        createdAt: doc.createdAt
      });
    });
  }

  return saved;
};

export const notifyAdmins = async ({ type = 'system', title, message, data = {} }) => {
  const admins = await User.find({ role: 'Admin', isActive: true }).select('_id').lean();
  const adminIds = admins.map((a) => a._id.toString());
  return notifyManyRecipients({
    recipientIds: adminIds,
    type,
    title,
    message,
    data,
    extraRooms: ['role:admins']
  });
};
