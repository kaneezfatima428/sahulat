import mongoose from 'mongoose';
import Booking from '../models/Booking.js';
import Payment from '../models/Payment.js';
import ProviderProfile from '../models/ProviderProfile.js';
import User from '../models/User.js';
import Wallet from '../models/Wallet.js';
import { createNotification } from '../services/notification.service.js';
import { asyncHandler } from '../middlewares/error.middleware.js';
import { buildCsv } from '../utils/csv.util.js';
import { parsePagination } from '../utils/validators.util.js';

const buildBookingFilterFromQuery = (query) => {
  const filter = {};
  if (query.status) filter.status = query.status;
  if (query.category) filter.category = new RegExp(`^${String(query.category).trim()}$`, 'i');
  if (query.area) filter.area = new RegExp(String(query.area).trim(), 'i');
  if (query.paymentStatus) filter.paymentStatus = query.paymentStatus;

  if (query.dateFrom || query.dateTo) {
    filter.scheduledDate = {};
    if (query.dateFrom) filter.scheduledDate.$gte = String(query.dateFrom).trim();
    if (query.dateTo) filter.scheduledDate.$lte = String(query.dateTo).trim();
  }

  if (query.search) {
    const regex = new RegExp(String(query.search).trim(), 'i');
    filter.$or = [
      { trackingNumber: regex },
      { externalBookingId: regex },
      { serviceName: regex },
      { category: regex },
      { area: regex }
    ];
  }
  return filter;
};

export const verifyProviderHandler = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { status, action, reason, rejectionReason } = req.body || {};

  let targetStatus = status;
  if (!targetStatus && action) {
    if (action === 'approve') targetStatus = 'verified';
    if (action === 'reject') targetStatus = 'rejected';
  }

  if (!['verified', 'rejected'].includes(targetStatus)) {
    return res.status(400).json({
      success: false,
      message: "Verification status must be 'verified' or 'rejected'."
    });
  }

  const finalReason = String(reason || rejectionReason || '').trim();
  if (targetStatus === 'rejected' && !finalReason) {
    return res.status(400).json({
      success: false,
      message: 'A rejection reason is required when rejecting a provider application.'
    });
  }

  const provider = mongoose.Types.ObjectId.isValid(id)
    ? await ProviderProfile.findOne({ $or: [{ _id: id }, { user: id }] })
    : await ProviderProfile.findOne({ externalProviderId: id.toUpperCase() });

  if (!provider) {
    return res.status(404).json({
      success: false,
      message: 'Provider profile not found.'
    });
  }

  provider.verificationStatus = targetStatus;
  provider.isVerified = targetStatus === 'verified';
  provider.rejectionReason = targetStatus === 'rejected' ? finalReason : '';
  provider.verifiedBy = req.user._id;
  provider.verifiedAt = new Date();
  await provider.save();

  await createNotification({
    recipientId: provider.user,
    type: 'provider:verification_updated',
    title:
      targetStatus === 'verified'
        ? 'Provider Account Verified!'
        : 'Provider Verification Rejected',
    message:
      targetStatus === 'verified'
        ? `Congratulations ${provider.providerName}! Your Sahulat provider profile is now Verified.`
        : `Your provider application was rejected: ${finalReason}`,
    data: {
      providerId: provider._id,
      verificationStatus: provider.verificationStatus,
      isVerified: provider.isVerified,
      rejectionReason: provider.rejectionReason
    }
  });

  res.status(200).json({
    success: true,
    message: `Provider ${targetStatus === 'verified' ? 'verified' : 'rejected'} successfully.`,
    provider
  });
});

export const listAdminProviders = asyncHandler(async (req, res) => {
  const { verificationStatus, category, area, search } = req.query;
  const { page, limit, skip } = parsePagination(req.query, 20, 100);

  const filter = {};
  if (verificationStatus) filter.verificationStatus = verificationStatus;
  if (category) filter.category = new RegExp(`^${String(category).trim()}$`, 'i');
  if (area) filter.areasServed = new RegExp(String(area).trim(), 'i');
  if (search) {
    const regex = new RegExp(String(search).trim(), 'i');
    filter.$or = [{ providerName: regex }, { externalProviderId: regex }, { serviceName: regex }];
  }

  const [providers, total] = await Promise.all([
    ProviderProfile.find(filter)
      .populate('user', 'name email phone isActive')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    ProviderProfile.countDocuments(filter)
  ]);

  res.status(200).json({
    success: true,
    page,
    limit,
    total,
    pages: Math.ceil(total / limit),
    providers
  });
});

export const listAdminBookings = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query, 20, 100);
  const filter = buildBookingFilterFromQuery(req.query);

  const [bookings, total] = await Promise.all([
    Booking.find(filter)
      .populate('customer', 'name email phone area')
      .populate('provider', 'providerName externalProviderId category isVerified')
      .sort({ updatedAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Booking.countDocuments(filter)
  ]);

  res.status(200).json({
    success: true,
    page,
    limit,
    total,
    pages: Math.ceil(total / limit),
    bookings
  });
});

export const listAdminUsers = asyncHandler(async (req, res) => {
  const { role, isActive, search } = req.query;
  const { page, limit, skip } = parsePagination(req.query, 20, 100);

  const filter = {};
  if (role) filter.role = role;
  if (isActive === 'true') filter.isActive = true;
  if (isActive === 'false') filter.isActive = false;
  if (search) {
    const regex = new RegExp(String(search).trim(), 'i');
    filter.$or = [{ name: regex }, { email: regex }, { phone: regex }, { area: regex }];
  }

  const [users, total] = await Promise.all([
    User.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    User.countDocuments(filter)
  ]);

  res.status(200).json({
    success: true,
    page,
    limit,
    total,
    pages: Math.ceil(total / limit),
    users
  });
});

export const updateUserStatus = asyncHandler(async (req, res) => {
  const targetUser = await User.findById(req.params.id);
  if (!targetUser) {
    return res.status(404).json({ success: false, message: 'User not found.' });
  }
  if (targetUser._id.equals(req.user._id)) {
    return res.status(400).json({
      success: false,
      message: 'Admin cannot deactivate their own account.'
    });
  }
  if (typeof req.body.isActive !== 'boolean') {
    return res.status(400).json({
      success: false,
      message: 'Boolean isActive field is required.'
    });
  }

  targetUser.isActive = req.body.isActive;
  await targetUser.save();

  res.status(200).json({
    success: true,
    message: `User account ${targetUser.isActive ? 'activated' : 'deactivated'}.`,
    user: targetUser.toJSON()
  });
});

export const getAnalyticsHandler = asyncHandler(async (req, res) => {
  const bookingMatch = buildBookingFilterFromQuery(req.query);

  const [
    totalBookings,
    bookingsByStatus,
    bookingsByCategory,
    bookingsByArea,
    revenueSummary,
    revenueByMethod,
    providerStats,
    usersByRole,
    walletTotals
  ] = await Promise.all([
    Booking.countDocuments(bookingMatch),
    Booking.aggregate([
      { $match: bookingMatch },
      { $group: { _id: '$status', count: { $sum: 1 }, totalQuotedPkr: { $sum: '$quotedPricePkr' } } },
      { $sort: { count: -1 } }
    ]),
    Booking.aggregate([
      { $match: bookingMatch },
      { $group: { _id: '$category', count: { $sum: 1 }, totalQuotedPkr: { $sum: '$quotedPricePkr' } } },
      { $sort: { count: -1 } }
    ]),
    Booking.aggregate([
      { $match: bookingMatch },
      { $group: { _id: '$area', count: { $sum: 1 }, totalQuotedPkr: { $sum: '$quotedPricePkr' } } },
      { $sort: { count: -1 } }
    ]),
    Payment.aggregate([
      { $match: { status: 'paid' } },
      {
        $group: {
          _id: null,
          totalRevenuePkr: { $sum: '$amountPkr' },
          paidTransactions: { $sum: 1 },
          flaggedFraudCount: { $sum: { $cond: ['$isFlaggedFraud', 1, 0] } }
        }
      }
    ]),
    Payment.aggregate([
      { $match: { status: 'paid' } },
      { $group: { _id: '$method', amountPkr: { $sum: '$amountPkr' }, count: { $sum: 1 } } },
      { $sort: { amountPkr: -1 } }
    ]),
    ProviderProfile.aggregate([
      {
        $group: {
          _id: '$verificationStatus',
          count: { $sum: 1 }
        }
      }
    ]),
    User.aggregate([
      { $group: { _id: '$role', count: { $sum: 1 } } }
    ]),
    Wallet.aggregate([
      { $group: { _id: null, totalWalletBalancePkr: { $sum: '$balance' }, walletCount: { $sum: 1 } } }
    ])
  ]);

  const providerSummary = { total: 0, verified: 0, pending: 0, rejected: 0 };
  for (const row of providerStats) {
    providerSummary[row._id] = row.count;
    providerSummary.total += row.count;
  }

  const rev = revenueSummary[0] || {
    totalRevenuePkr: 0,
    paidTransactions: 0,
    flaggedFraudCount: 0
  };

  res.status(200).json({
    success: true,
    analytics: {
      totalBookings,
      bookingsByStatus: bookingsByStatus.map((r) => ({
        status: r._id,
        count: r.count,
        totalQuotedPkr: r.totalQuotedPkr
      })),
      bookingsByCategory: bookingsByCategory.map((r) => ({
        category: r._id,
        count: r.count,
        totalQuotedPkr: r.totalQuotedPkr
      })),
      bookingsByArea: bookingsByArea.map((r) => ({
        area: r._id,
        count: r.count,
        totalQuotedPkr: r.totalQuotedPkr
      })),
      revenue: {
        currency: 'PKR',
        totalRevenuePkr: rev.totalRevenuePkr,
        paidTransactions: rev.paidTransactions,
        flaggedFraudCount: rev.flaggedFraudCount,
        byMethod: revenueByMethod.map((r) => ({
          method: r._id,
          amountPkr: r.amountPkr,
          count: r.count
        }))
      },
      providers: providerSummary,
      usersByRole: usersByRole.reduce((acc, item) => {
        acc[item._id] = item.count;
        return acc;
      }, {}),
      wallets: walletTotals[0] || { totalWalletBalancePkr: 0, walletCount: 0 }
    }
  });
});

export const exportBookingsCsv = asyncHandler(async (req, res) => {
  const filter = buildBookingFilterFromQuery(req.query);
  const limit = Math.min(10000, Math.max(1, Number.parseInt(req.query.limit, 10) || 2000));

  const bookings = await Booking.find(filter)
    .populate('customer', 'name area')
    .populate('provider', 'providerName isVerified')
    .populate('payment', 'receiptNumber method amountPkr paidAt')
    .sort({ createdAt: -1 })
    .limit(limit)
    .lean();

  const headers = [
    { label: 'Tracking Number', key: 'trackingNumber' },
    { label: 'Status', key: 'status' },
    { label: 'Category', key: 'category' },
    { label: 'Service', key: 'serviceName' },
    { label: 'Area', key: 'area' },
    { label: 'Scheduled Date', key: 'scheduledDate' },
    { label: 'Scheduled Slot', key: 'scheduledSlot' },
    { label: 'Customer', value: (r) => r.customer?.name || '' },
    { label: 'Provider', value: (r) => r.provider?.providerName || '' },
    { label: 'Provider Verified', value: (r) => (r.provider?.isVerified ? 'Yes' : 'No') },
    { label: 'Quoted Price (PKR)', key: 'quotedPricePkr' },
    { label: 'Payment Status', key: 'paymentStatus' },
    { label: 'Payment Method', value: (r) => r.payment?.method || '' },
    { label: 'Receipt Number', value: (r) => r.payment?.receiptNumber || '' },
    { label: 'Paid Amount (PKR)', value: (r) => r.payment?.amountPkr ?? '' },
    { label: 'Channel', key: 'channel' }
  ];

  const csvContent = buildCsv(headers, bookings);

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="sahulat-bookings-report.csv"');
  res.status(200).send(csvContent);
});
