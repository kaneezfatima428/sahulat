import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import ProviderProfile from '../models/ProviderProfile.js';
import { env } from '../config/env.js';
import { getOrCreateWallet } from '../services/wallet.service.js';
import { asyncHandler } from '../middlewares/error.middleware.js';
import { normalizeRole } from '../utils/validators.util.js';

const signToken = (user) =>
  jwt.sign(
    {
      userId: user._id.toString(),
      role: user.role
    },
    env.jwtSecret,
    { expiresIn: env.jwtExpire }
  );

const setAuthCookie = (res, token) => {
  res.cookie('token', token, {
    httpOnly: true,
    secure: env.nodeEnv === 'production',
    sameSite: env.nodeEnv === 'production' ? 'none' : 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000
  });
};

export const register = asyncHandler(async (req, res) => {
  const {
    name,
    email,
    password,
    role,
    inviteCode,
    phone,
    gender,
    area,
    city,
    preferredLanguage
  } = req.body;

  if (!name || !email || !password) {
    return res.status(400).json({
      success: false,
      message: 'Name, email, and password are required.'
    });
  }

  const normalizedRole = normalizeRole(role || 'Customer');
  if (!normalizedRole) {
    return res.status(400).json({
      success: false,
      message: "Invalid role. Allowed roles: 'Customer', 'Provider', 'Admin'."
    });
  }

  // Strict server-side Admin invite code verification
  if (normalizedRole === 'Admin') {
    const expectedCode = env.adminInviteCode;
    if (!expectedCode || !inviteCode || String(inviteCode).trim() !== expectedCode) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: Valid server ADMIN_INVITE_CODE is required for Admin registration.'
      });
    }
  }

  const normalizedEmail = String(email).toLowerCase().trim();
  const existing = await User.findOne({ email: normalizedEmail });
  if (existing) {
    return res.status(409).json({
      success: false,
      message: 'An account with this email already exists.'
    });
  }

  const user = await User.create({
    name: String(name).trim(),
    email: normalizedEmail,
    password,
    role: normalizedRole,
    phone: phone ? String(phone).trim() : '',
    gender: gender || '',
    area: area ? String(area).trim() : '',
    city: city ? String(city).trim() : 'Karachi',
    preferredLanguage: preferredLanguage || 'English'
  });

  const wallet = await getOrCreateWallet(user._id, 0);
  const token = signToken(user);
  setAuthCookie(res, token);

  res.status(201).json({
    success: true,
    message: `${user.role} registered successfully.`,
    token,
    user: user.toJSON(),
    wallet: {
      balance: wallet.balance,
      currency: wallet.currency
    }
  });
});

export const login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({
      success: false,
      message: 'Email and password are required.'
    });
  }

  const user = await User.findOne({ email: String(email).toLowerCase().trim() }).select('+password');
  if (!user) {
    return res.status(401).json({
      success: false,
      message: 'Invalid email or password.'
    });
  }

  if (!user.isActive) {
    return res.status(403).json({
      success: false,
      message: 'Your account has been deactivated. Contact an administrator.'
    });
  }

  const isMatch = await user.matchPassword(String(password));
  if (!isMatch) {
    return res.status(401).json({
      success: false,
      message: 'Invalid email or password.'
    });
  }

  const wallet = await getOrCreateWallet(user._id, 0);
  const token = signToken(user);
  setAuthCookie(res, token);

  let providerProfile = null;
  if (user.role === 'Provider') {
    providerProfile = await ProviderProfile.findOne({ user: user._id }).lean();
  }

  res.status(200).json({
    success: true,
    message: 'Login successful.',
    token,
    user: user.toJSON(),
    wallet: {
      balance: wallet.balance,
      currency: wallet.currency
    },
    ...(providerProfile && { providerProfile })
  });
});

export const getMe = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id);
  const wallet = await getOrCreateWallet(req.user._id, 0);

  let providerProfile = null;
  if (user.role === 'Provider') {
    providerProfile = await ProviderProfile.findOne({ user: user._id }).populate('service');
  }

  res.status(200).json({
    success: true,
    user,
    wallet: {
      balance: wallet.balance,
      currency: wallet.currency,
      transactionCount: wallet.transactions.length
    },
    ...(providerProfile && { providerProfile })
  });
});

export const logout = asyncHandler(async (_req, res) => {
  res.clearCookie('token');
  res.status(200).json({
    success: true,
    message: 'Logged out successfully.'
  });
});
