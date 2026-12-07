import Notification from '../models/Notification.js';
import User from '../models/User.js';

export const createNotification = async ({
  recipientId,
  type = 'system',
  title,
  message,
  data = {}
}) => {
  return Notification.create({
    recipient: recipientId,
    type,
    title,
    message,
    data
  });
};

export const notifyManyRecipients = async ({
  recipientIds = [],
  type = 'system',
  title,
  message,
  data = {}
}) => {
  const uniqueIds = Array.from(new Set(recipientIds.filter(Boolean).map((id) => id.toString())));
  if (uniqueIds.length === 0) return [];

  const docs = uniqueIds.map((recipient) => ({
    recipient,
    type,
    title,
    message,
    data
  }));

  return Notification.insertMany(docs);
};

export const notifyAdmins = async ({ type = 'system', title, message, data = {} }) => {
  const admins = await User.find({ role: 'Admin', isActive: true }).select('_id').lean();
  const adminIds = admins.map((a) => a._id.toString());
  return notifyManyRecipients({
    recipientIds: adminIds,
    type,
    title,
    message,
    data
  });
};
