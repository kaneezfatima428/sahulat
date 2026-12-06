import mongoose from 'mongoose';
import ProviderProfile from '../models/ProviderProfile.js';
import ProviderAvailability from '../models/ProviderAvailability.js';
import Review from '../models/Review.js';
import Service from '../models/Service.js';
import { uploadProviderDocs } from '../services/cloudinary.service.js';
import { notifyAdmins } from '../services/notification.service.js';
import { asyncHandler } from '../middlewares/error.middleware.js';
import {
  isValidDateString,
  isValidSlotString,
  parseListField,
  parsePagination
} from '../utils/validators.util.js';

export const applyProvider = asyncHandler(async (req, res) => {
  const {
    providerName,
    category,
    serviceId,
    serviceName,
    serviceArea,
    areasServed,
    experience,
    yearsExperience,
    hourlyRate,
    baseRate,
    bio
  } = req.body;

  let service = null;
  if (serviceId) {
    service = mongoose.Types.ObjectId.isValid(serviceId)
      ? await Service.findById(serviceId)
      : await Service.findOne({ serviceId: String(serviceId).trim().toUpperCase() });
  } else if (serviceName) {
    service = await Service.findOne({
      serviceName: new RegExp(`^${String(serviceName).trim()}$`, 'i')
    });
  }

  const resolvedCategory = (category || service?.category || '').trim();
  const resolvedServiceName = (serviceName || service?.serviceName || '').trim();
  const areas = parseListField(areasServed || serviceArea);
  const expNum = Number(yearsExperience ?? experience ?? 0);
  const hourlyNum = Number(hourlyRate ?? baseRate ?? 0);
  const baseNum = Number(baseRate ?? hourlyRate ?? service?.minPricePkr ?? 0);

  if (!resolvedCategory) {
    return res.status(400).json({
      success: false,
      message: 'Category (or valid serviceId) is required.'
    });
  }
  if (areas.length === 0) {
    return res.status(400).json({
      success: false,
      message: 'At least one service area is required.'
    });
  }
  if (!Number.isFinite(expNum) || expNum < 0) {
    return res.status(400).json({
      success: false,
      message: 'Years of experience must be a non-negative number.'
    });
  }

  const uploadedDocs = await uploadProviderDocs(req.files || [], 'verification_doc');

  let profile = await ProviderProfile.findOne({ user: req.user._id });
  if (!profile) {
    profile = new ProviderProfile({
      user: req.user._id,
      providerName: (providerName || req.user.name).trim(),
      service: service?._id,
      serviceId: service?.serviceId || (serviceId ? String(serviceId).trim().toUpperCase() : ''),
      category: resolvedCategory,
      serviceName: resolvedServiceName,
      areasServed: areas,
      yearsExperience: expNum,
      hourlyRate: Number.isFinite(hourlyNum) ? hourlyNum : 0,
      baseRate: Number.isFinite(baseNum) ? baseNum : 0,
      bio: bio ? String(bio).trim() : '',
      documents: uploadedDocs,
      verificationStatus: 'pending',
      isVerified: false,
      rejectionReason: ''
    });
  } else {
    if (providerName) profile.providerName = providerName.trim();
    if (service) {
      profile.service = service._id;
      profile.serviceId = service.serviceId;
    } else if (serviceId) {
      profile.serviceId = String(serviceId).trim().toUpperCase();
    }
    profile.category = resolvedCategory;
    if (resolvedServiceName) profile.serviceName = resolvedServiceName;
    profile.areasServed = areas;
    profile.yearsExperience = expNum;
    if (Number.isFinite(hourlyNum) && hourlyNum >= 0) profile.hourlyRate = hourlyNum;
    if (Number.isFinite(baseNum) && baseNum >= 0) profile.baseRate = baseNum;
    if (bio !== undefined) profile.bio = String(bio).trim();
    if (uploadedDocs.length > 0) {
      profile.documents.push(...uploadedDocs);
    }
    profile.verificationStatus = 'pending';
    profile.isVerified = false;
    profile.rejectionReason = '';
  }

  await profile.save();

  await notifyAdmins({
    type: 'provider:application_submitted',
    title: `Provider Application: ${profile.providerName}`,
    message: `${profile.providerName} applied for ${profile.category} (${profile.areasServed.join(', ')}).`,
    data: {
      providerId: profile._id,
      userId: req.user._id,
      category: profile.category,
      documentsCount: profile.documents.length
    }
  });

  res.status(201).json({
    success: true,
    message: 'Provider application submitted and pending admin verification.',
    provider: profile
  });
});

export const getMyProviderProfile = asyncHandler(async (req, res) => {
  const profile = await ProviderProfile.findOne({ user: req.user._id }).populate('service');
  if (!profile) {
    return res.status(404).json({
      success: false,
      message: 'Provider profile not found. Submit an application via POST /api/providers/apply.'
    });
  }
  res.status(200).json({
    success: true,
    provider: profile
  });
});

export const listProviders = asyncHandler(async (req, res) => {
  const { category, serviceId, area, verified, minRating, search, sort } = req.query;
  const { page, limit, skip } = parsePagination(req.query, 20, 100);

  const filter = { verificationStatus: { $ne: 'rejected' } };
  if (category) filter.category = new RegExp(`^${String(category).trim()}$`, 'i');
  if (serviceId) filter.serviceId = String(serviceId).trim().toUpperCase();
  if (area) filter.areasServed = new RegExp(String(area).trim(), 'i');
  if (verified === 'true') filter.isVerified = true;
  if (verified === 'false') filter.isVerified = false;
  if (minRating !== undefined && !Number.isNaN(Number(minRating))) {
    filter.ratingAvg = { $gte: Number(minRating) };
  }
  if (search) {
    const regex = new RegExp(String(search).trim(), 'i');
    filter.$or = [
      { providerName: regex },
      { serviceName: regex },
      { category: regex },
      { bio: regex },
      { areasServed: regex }
    ];
  }

  let sortStage = { isVerified: -1, ratingAvg: -1, yearsExperience: -1 };
  if (sort === 'rating') sortStage = { ratingAvg: -1, ratingCount: -1 };
  else if (sort === 'experience') sortStage = { yearsExperience: -1, ratingAvg: -1 };
  else if (sort === 'price_asc') sortStage = { baseRate: 1, ratingAvg: -1 };
  else if (sort === 'price_desc') sortStage = { baseRate: -1, ratingAvg: -1 };

  const [providers, total] = await Promise.all([
    ProviderProfile.find(filter)
      .select('-documents.publicId')
      .populate('service', 'serviceId category serviceName minPricePkr maxPricePkr')
      .sort(sortStage)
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

export const getProviderById = asyncHandler(async (req, res) => {
  const { id } = req.params;
  let provider = null;

  if (mongoose.Types.ObjectId.isValid(id)) {
    provider = await ProviderProfile.findOne({ $or: [{ _id: id }, { user: id }] })
      .populate('service', 'serviceId category serviceName minPricePkr maxPricePkr')
      .populate('user', 'name city area');
  } else {
    provider = await ProviderProfile.findOne({ externalProviderId: id.toUpperCase() })
      .populate('service', 'serviceId category serviceName minPricePkr maxPricePkr')
      .populate('user', 'name city area');
  }

  if (!provider) {
    return res.status(404).json({
      success: false,
      message: 'Provider not found.'
    });
  }

  const [availableSlots, recentReviews] = await Promise.all([
    ProviderAvailability.find({ provider: provider._id, isBooked: false })
      .sort({ date: 1, slot: 1 })
      .limit(30)
      .lean(),
    Review.find({ provider: provider._id })
      .populate('customer', 'name')
      .sort({ reviewedAt: -1 })
      .limit(10)
      .lean()
  ]);

  res.status(200).json({
    success: true,
    provider,
    availableSlots,
    recentReviews
  });
});

export const getProviderAvailability = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { date, includeBooked } = req.query;

  const provider = mongoose.Types.ObjectId.isValid(id)
    ? await ProviderProfile.findOne({ $or: [{ _id: id }, { user: id }] }).select('_id providerName')
    : await ProviderProfile.findOne({ externalProviderId: id.toUpperCase() }).select('_id providerName');

  if (!provider) {
    return res.status(404).json({ success: false, message: 'Provider not found.' });
  }

  const query = { provider: provider._id };
  if (date) query.date = String(date).trim();
  if (includeBooked !== 'true') query.isBooked = false;

  const slots = await ProviderAvailability.find(query).sort({ date: 1, slot: 1 }).lean();

  res.status(200).json({
    success: true,
    providerId: provider._id,
    providerName: provider.providerName,
    count: slots.length,
    slots
  });
});

export const addProviderAvailability = asyncHandler(async (req, res) => {
  const provider = req.providerProfile;
  const rawSlots = Array.isArray(req.body.slots)
    ? req.body.slots
    : req.body.date && req.body.slot
    ? [{ date: req.body.date, slot: req.body.slot }]
    : [];

  if (rawSlots.length === 0) {
    return res.status(400).json({
      success: false,
      message: 'Provide slots array [{ date, slot }] or { date, slot }.'
    });
  }

  const ops = [];
  for (const item of rawSlots) {
    if (!isValidDateString(item.date) || !isValidSlotString(item.slot)) {
      return res.status(400).json({
        success: false,
        message: `Invalid slot format (${item.date} ${item.slot}). Use YYYY-MM-DD and HH:mm.`
      });
    }
    ops.push({
      updateOne: {
        filter: { provider: provider._id, date: item.date, slot: item.slot },
        update: {
          $setOnInsert: {
            provider: provider._id,
            externalProviderId: provider.externalProviderId,
            date: item.date,
            slot: item.slot,
            isBooked: false
          }
        },
        upsert: true
      }
    });
  }

  await ProviderAvailability.bulkWrite(ops);
  const updatedSlots = await ProviderAvailability.find({ provider: provider._id, isBooked: false })
    .sort({ date: 1, slot: 1 })
    .lean();

  res.status(201).json({
    success: true,
    message: 'Availability slots updated.',
    slots: updatedSlots
  });
});
