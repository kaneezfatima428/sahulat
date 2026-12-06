import mongoose from 'mongoose';

export const normalizeRole = (role) => {
  if (!role || typeof role !== 'string') return 'Customer';
  const map = {
    customer: 'Customer',
    provider: 'Provider',
    admin: 'Admin'
  };
  return map[role.trim().toLowerCase()] || null;
};

export const parseListField = (value) => {
  if (!value) return [];
  if (Array.isArray(value)) {
    return value.map((item) => String(item).trim()).filter(Boolean);
  }
  return String(value)
    .split(/[;,]/)
    .map((item) => item.trim())
    .filter(Boolean);
};

export const parsePagination = (query, defaultLimit = 20, maxLimit = 100) => {
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const limit = Math.min(maxLimit, Math.max(1, Number.parseInt(query.limit, 10) || defaultLimit));
  const skip = (page - 1) * limit;
  return { page, limit, skip };
};

export const isValidDateString = (dateStr) => /^\d{4}-\d{2}-\d{2}$/.test(String(dateStr || ''));

export const isValidSlotString = (slotStr) => /^\d{2}:\d{2}$/.test(String(slotStr || ''));

export const isValidObjectId = (id) => mongoose.Types.ObjectId.isValid(id);

export const createHttpError = (statusCode, message) => {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
};
