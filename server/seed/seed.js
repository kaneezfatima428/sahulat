import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import { parse } from 'csv-parse/sync';
import mongoose from 'mongoose';

import '../config/env.js';
import { env } from '../config/env.js';
import connectDB from '../config/db.js';
import User from '../models/User.js';
import Service from '../models/Service.js';
import ProviderProfile from '../models/ProviderProfile.js';
import ProviderAvailability from '../models/ProviderAvailability.js';
import Booking from '../models/Booking.js';
import Wallet from '../models/Wallet.js';
import Payment from '../models/Payment.js';
import Review from '../models/Review.js';
import Counter from '../models/Counter.js';
import Notification from '../models/Notification.js';
import IdempotencyRecord from '../models/IdempotencyRecord.js';
import { syncCounterAtLeast } from '../services/tracking.service.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.join(__dirname, 'data');

const CHUNK_SIZE = 1000;

const readCsv = async (filename) => {
  const raw = await fs.readFile(path.join(DATA_DIR, filename), 'utf8');
  return parse(raw, {
    columns: true,
    skip_empty_lines: true,
    trim: true
  });
};

const readJson = async (filename) => {
  const raw = await fs.readFile(path.join(DATA_DIR, filename), 'utf8');
  return JSON.parse(raw);
};

const bulkWriteChunked = async (Model, ops, chunkSize = CHUNK_SIZE) => {
  for (let i = 0; i < ops.length; i += chunkSize) {
    const slice = ops.slice(i, i + chunkSize);
    if (slice.length > 0) {
      await Model.bulkWrite(slice, { ordered: false });
    }
  }
};

const mapDataPackStatus = (rawStatus) => {
  switch (String(rawStatus || '').trim()) {
    case 'Pending':
      return 'Requested';
    case 'Accepted':
      return 'Accepted';
    case 'On the way':
      return 'On the way';
    case 'In Progress':
      return 'In Progress';
    case 'Completed':
      return 'Completed';
    case 'Cancelled':
    case 'No-show':
      return 'Cancelled';
    default:
      return 'Requested';
  }
};

const buildSeededHistory = (rawStatus, mappedStatus, customerId, providerUserId, bookedAt) => {
  const baseTime = bookedAt && !Number.isNaN(bookedAt.getTime()) ? bookedAt : new Date();
  const history = [
    {
      status: 'Requested',
      changedBy: customerId,
      role: 'Customer',
      note: 'Imported from Sahulat Data Pack',
      timestamp: baseTime
    }
  ];

  if (mappedStatus === 'In Progress') {
    history.push(
      {
        status: 'Accepted',
        changedBy: providerUserId,
        role: 'Provider',
        note: 'Accepted by provider',
        timestamp: new Date(baseTime.getTime() + 15 * 60 * 1000)
      },
      {
        status: 'In Progress',
        changedBy: providerUserId,
        role: 'Provider',
        note: 'Service started',
        timestamp: new Date(baseTime.getTime() + 60 * 60 * 1000)
      }
    );
  } else if (mappedStatus === 'Completed') {
    history.push(
      {
        status: 'Accepted',
        changedBy: providerUserId,
        role: 'Provider',
        note: 'Accepted by provider',
        timestamp: new Date(baseTime.getTime() + 15 * 60 * 1000)
      },
      {
        status: 'In Progress',
        changedBy: providerUserId,
        role: 'Provider',
        note: 'Service in progress',
        timestamp: new Date(baseTime.getTime() + 60 * 60 * 1000)
      },
      {
        status: 'Completed',
        changedBy: providerUserId,
        role: 'Provider',
        note: 'Service completed',
        timestamp: new Date(baseTime.getTime() + 120 * 60 * 1000)
      }
    );
  } else if (mappedStatus === 'Cancelled') {
    history.push({
      status: 'Cancelled',
      changedBy: customerId,
      role: 'System',
      note: rawStatus === 'No-show' ? 'Provider no-show' : 'Cancelled',
      timestamp: new Date(baseTime.getTime() + 30 * 60 * 1000)
    });
  }

  return history;
};

const nextUniqueSlotForDate = (usedSlotsMap, providerKey, dateStr, bookedAtStr) => {
  const key = `${providerKey}|${dateStr}`;
  if (!usedSlotsMap.has(key)) usedSlotsMap.set(key, new Set());
  const used = usedSlotsMap.get(key);

  let minutes = 9 * 60;
  if (bookedAtStr && /\d{2}:\d{2}/.test(bookedAtStr)) {
    const match = bookedAtStr.match(/(\d{2}):(\d{2})/);
    if (match) {
      minutes = Number(match[1]) * 60 + Number(match[2]);
    }
  }

  // Find a free HH:mm slot on that date (wrapping by 1-minute increments to avoid unique index collision)
  for (let offset = 0; offset < 1440; offset += 1) {
    const candidateMins = (minutes + offset) % 1440;
    const hh = String(Math.floor(candidateMins / 60)).padStart(2, '0');
    const mm = String(candidateMins % 60).padStart(2, '0');
    const slot = `${hh}:${mm}`;
    if (!used.has(slot)) {
      used.add(slot);
      return slot;
    }
  }
  return '09:00';
};

export const runSeed = async ({ reset = false, closeOnFinish = true } = {}) => {
  const startMs = Date.now();
  const conn = await connectDB();
  if (!conn) {
    throw new Error('Cannot run seed: MongoDB connection failed.');
  }

  if (reset) {
    console.log('Resetting Sahulat collections...');
    await Promise.all([
      User.deleteMany({}),
      Service.deleteMany({}),
      ProviderProfile.deleteMany({}),
      ProviderAvailability.deleteMany({}),
      Booking.deleteMany({}),
      Wallet.deleteMany({}),
      Payment.deleteMany({}),
      Review.deleteMany({}),
      Notification.deleteMany({}),
      IdempotencyRecord.deleteMany({}),
      Counter.deleteMany({})
    ]);
  }

  // 1. Seed Services (17)
  const servicesCsv = await readCsv('services.csv');
  await bulkWriteChunked(
    Service,
    servicesCsv.map((s) => ({
      updateOne: {
        filter: { serviceId: s.service_id },
        update: {
          $setOnInsert: {
            serviceId: s.service_id,
            category: s.category,
            serviceName: s.service_name,
            minPricePkr: Number(s.min_price_pkr) || 0,
            maxPricePkr: Number(s.max_price_pkr) || 0,
            isActive: true
          }
        },
        upsert: true
      }
    }))
  );
  const serviceDocs = await Service.find({}).lean();
  const serviceByCode = new Map(serviceDocs.map((s) => [s.serviceId, s]));

  // Pre-hash passwords once for blazing fast deterministic seeding
  const [packPasswordHash, demoCustomerHash, demoProviderHash, demoAdminHash] = await Promise.all([
    bcrypt.hash('Sahulat@123', 10),
    bcrypt.hash('Customer@123', 10),
    bcrypt.hash('Provider@123', 10),
    bcrypt.hash(process.env.ADMIN_PASSWORD || 'Admin@123', 10)
  ]);

  // 2. Seed Demo Accounts (Customer, Provider, Admin)
  const demoAdminEmail = (process.env.ADMIN_EMAIL || 'admin@sahulat.pk').toLowerCase();
  await User.bulkWrite([
    {
      updateOne: {
        filter: { email: 'customer@sahulat.pk' },
        update: {
          $setOnInsert: {
            name: 'Ayesha Khan (Demo Customer)',
            email: 'customer@sahulat.pk',
            password: demoCustomerHash,
            role: 'Customer',
            phone: '0300-1112233',
            gender: 'F',
            area: 'DHA',
            city: 'Karachi',
            preferredLanguage: 'English',
            isActive: true
          }
        },
        upsert: true
      }
    },
    {
      updateOne: {
        filter: { email: 'provider@sahulat.pk' },
        update: {
          $setOnInsert: {
            name: 'Bilal Ahmed (Demo Provider)',
            email: 'provider@sahulat.pk',
            password: demoProviderHash,
            role: 'Provider',
            phone: '0321-4445566',
            gender: 'M',
            area: 'DHA',
            city: 'Karachi',
            preferredLanguage: 'Urdu',
            isActive: true
          }
        },
        upsert: true
      }
    },
    {
      updateOne: {
        filter: { email: demoAdminEmail },
        update: {
          $setOnInsert: {
            name: process.env.ADMIN_NAME || 'Sahulat Admin',
            email: demoAdminEmail,
            password: demoAdminHash,
            role: 'Admin',
            phone: '0300-0000001',
            area: 'PECHS',
            city: 'Karachi',
            preferredLanguage: 'English',
            isActive: true
          }
        },
        upsert: true
      }
    }
  ]);

  const [demoCustomer, demoProviderUser, demoAdmin] = await Promise.all([
    User.findOne({ email: 'customer@sahulat.pk' }).lean(),
    User.findOne({ email: 'provider@sahulat.pk' }).lean(),
    User.findOne({ email: demoAdminEmail }).lean()
  ]);

  const acService = serviceByCode.get('S001');
  await ProviderProfile.updateOne(
    { user: demoProviderUser._id },
    {
      $setOnInsert: {
        user: demoProviderUser._id,
        providerName: 'Bilal Ahmed',
        service: acService?._id,
        serviceId: 'S001',
        category: 'Home Services',
        serviceName: 'AC Repair',
        areasServed: ['DHA', 'Clifton', 'PECHS'],
        yearsExperience: 7,
        hourlyRate: 2500,
        baseRate: 3500,
        bio: 'Certified AC & HVAC technician serving DHA, Clifton, and PECHS.',
        verificationStatus: 'verified',
        isVerified: true,
        verifiedBy: demoAdmin._id,
        verifiedAt: new Date(),
        ratingAvg: 4.85,
        ratingCount: 12,
        joinedDate: new Date('2025-02-01')
      }
    },
    { upsert: true }
  );

  const demoProviderProfile = await ProviderProfile.findOne({ user: demoProviderUser._id }).lean();

  // Ensure Demo Wallets exist (Customer starts with PKR 25,000 for live testing)
  await Wallet.bulkWrite([
    {
      updateOne: {
        filter: { user: demoCustomer._id },
        update: {
          $setOnInsert: {
            user: demoCustomer._id,
            balance: 25000,
            currency: 'PKR',
            transactions: [
              {
                type: 'topup',
                amount: 25000,
                balanceAfter: 25000,
                method: 'Seed Demo',
                reference: 'DEMO-INIT-2026',
                description: 'Initial demo wallet balance'
              }
            ]
          }
        },
        upsert: true
      }
    },
    {
      updateOne: {
        filter: { user: demoProviderUser._id },
        update: { $setOnInsert: { user: demoProviderUser._id, balance: 0, currency: 'PKR', transactions: [] } },
        upsert: true
      }
    },
    {
      updateOne: {
        filter: { user: demoAdmin._id },
        update: { $setOnInsert: { user: demoAdmin._id, balance: 0, currency: 'PKR', transactions: [] } },
        upsert: true
      }
    }
  ]);

  // 3. Seed Customers from customers.csv (1200)
  const customersCsv = await readCsv('customers.csv');
  await bulkWriteChunked(
    User,
    customersCsv.map((c) => ({
      updateOne: {
        filter: { email: c.email.toLowerCase() },
        update: {
          $setOnInsert: {
            name: c.full_name,
            email: c.email.toLowerCase(),
            password: packPasswordHash,
            role: 'Customer',
            phone: c.phone,
            gender: c.gender || '',
            area: c.area,
            city: c.city || 'Karachi',
            preferredLanguage: c.preferred_language || 'English',
            externalCustomerId: c.customer_id,
            isActive: true,
            createdAt: c.signup_date ? new Date(c.signup_date) : new Date()
          }
        },
        upsert: true
      }
    }))
  );

  const seededCustomers = await User.find({ externalCustomerId: { $exists: true, $ne: null } })
    .select('_id externalCustomerId')
    .lean();
  const customerIdMap = new Map(seededCustomers.map((u) => [u.externalCustomerId, u._id]));

  // Seed wallets for Data Pack customers (5000 PKR)
  await bulkWriteChunked(
    Wallet,
    seededCustomers.map((u) => ({
      updateOne: {
        filter: { user: u._id },
        update: {
          $setOnInsert: {
            user: u._id,
            balance: 5000,
            currency: 'PKR',
            transactions: []
          }
        },
        upsert: true
      }
    }))
  );

  // 4. Seed Providers from providers.json (180)
  const providersJson = await readJson('providers.json');
  await bulkWriteChunked(
    User,
    providersJson.map((p) => ({
      updateOne: {
        filter: { email: `${p.provider_id.toLowerCase()}@provider.sahulat.pk` },
        update: {
          $setOnInsert: {
            name: p.provider_name,
            email: `${p.provider_id.toLowerCase()}@provider.sahulat.pk`,
            password: packPasswordHash,
            role: 'Provider',
            phone: `0300-${String(1000000 + Number.parseInt(p.provider_id.slice(1), 10)).slice(0, 7)}`,
            area: String(p.areas_served || '').split(';')[0] || 'Karachi',
            city: 'Karachi',
            preferredLanguage: 'Urdu',
            isActive: true
          }
        },
        upsert: true
      }
    }))
  );

  const providerUsers = await User.find({ email: /@provider\.sahulat\.pk$/ })
    .select('_id email')
    .lean();
  const providerUserByEmail = new Map(providerUsers.map((u) => [u.email, u._id]));

  await bulkWriteChunked(
    ProviderProfile,
    providersJson.map((p) => {
      const userId = providerUserByEmail.get(`${p.provider_id.toLowerCase()}@provider.sahulat.pk`);
      const svc = serviceByCode.get(p.service_id);
      const isVerified = Boolean(p.verified);
      const minP = Number(p.min_price_pkr) || svc?.minPricePkr || 1000;
      const maxP = Number(p.max_price_pkr) || svc?.maxPricePkr || 3000;
      return {
        updateOne: {
          filter: { externalProviderId: p.provider_id },
          update: {
            $setOnInsert: {
              user: userId,
              externalProviderId: p.provider_id,
              providerName: p.provider_name,
              service: svc?._id,
              serviceId: p.service_id,
              category: p.category,
              serviceName: p.service_name || svc?.serviceName || '',
              areasServed: String(p.areas_served || '')
                .split(';')
                .map((a) => a.trim())
                .filter(Boolean),
              yearsExperience: Number(p.years_experience) || 0,
              hourlyRate: minP,
              baseRate: Math.round((minP + maxP) / 2),
              bio: `${p.provider_name} — ${p.years_experience} yrs experience in ${p.service_name || p.category}.`,
              verificationStatus: isVerified ? 'verified' : 'pending',
              isVerified,
              verifiedBy: isVerified ? demoAdmin._id : null,
              verifiedAt: isVerified ? new Date(p.joined_date || Date.now()) : null,
              ratingAvg: Number(p.rating_avg) || 0,
              ratingCount: 0,
              joinedDate: p.joined_date ? new Date(p.joined_date) : new Date()
            }
          },
          upsert: true
        }
      };
    })
  );

  const allProviders = await ProviderProfile.find({ externalProviderId: { $exists: true, $ne: null } })
    .select('_id user externalProviderId')
    .lean();
  const providerByExtId = new Map(allProviders.map((p) => [p.externalProviderId, p]));

  // 5. Seed Provider Availability (3166 slots + demo provider slots)
  const availabilityCsv = await readCsv('provider_availability.csv');
  const availabilityOps = availabilityCsv
    .map((row) => {
      const prov = providerByExtId.get(row.provider_id);
      if (!prov) return null;
      return {
        updateOne: {
          filter: { provider: prov._id, date: row.date, slot: row.slot },
          update: {
            $setOnInsert: {
              provider: prov._id,
              externalProviderId: row.provider_id,
              date: row.date,
              slot: row.slot,
              isBooked: false
            }
          },
          upsert: true
        }
      };
    })
    .filter(Boolean);

  // Add upcoming slots for the Demo Provider
  for (const date of ['2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10']) {
    for (const slot of ['09:00', '11:00', '14:00', '17:00']) {
      availabilityOps.push({
        updateOne: {
          filter: { provider: demoProviderProfile._id, date, slot },
          update: {
            $setOnInsert: {
              provider: demoProviderProfile._id,
              date,
              slot,
              isBooked: false
            }
          },
          upsert: true
        }
      });
    }
  }
  await bulkWriteChunked(ProviderAvailability, availabilityOps);

  // 6. Seed Demo Tracking Booking SH-2026-0001 + Data Pack Bookings (8073)
  const existingDemoBooking = await Booking.exists({ trackingNumber: 'SH-2026-0001' });
  if (!existingDemoBooking) {
    await Booking.create({
      trackingNumber: 'SH-2026-0001',
      customer: demoCustomer._id,
      provider: demoProviderProfile._id,
      providerUser: demoProviderUser._id,
      service: acService?._id,
      serviceId: 'S001',
      serviceName: 'AC Repair',
      category: 'Home Services',
      area: 'DHA',
      address: 'Phase 6, DHA Karachi',
      scheduledDate: '2026-12-07',
      scheduledSlot: '11:00',
      scheduledFor: new Date('2026-12-07T11:00:00+05:00'),
      status: 'Accepted',
      quotedPricePkr: 3500,
      channel: 'Web',
      notes: 'AC cooling issue in master bedroom',
      paymentStatus: 'unpaid',
      statusHistory: [
        {
          status: 'Requested',
          changedBy: demoCustomer._id,
          role: 'Customer',
          note: 'Booking requested by demo customer',
          timestamp: new Date('2026-12-06T09:00:00+05:00')
        },
        {
          status: 'Accepted',
          changedBy: demoProviderUser._id,
          role: 'Provider',
          note: 'Accepted by Bilal Ahmed',
          timestamp: new Date('2026-12-06T09:15:00+05:00')
        }
      ]
    });
  }
  await syncCounterAtLeast('booking_2026', 1);

  const bookingsCsv = await readCsv('bookings.csv');
  const bookingLimit = Number(process.env.SEED_BOOKINGS_LIMIT) || bookingsCsv.length;
  const usedSlotsMap = new Map();

  // Pre-seed usedSlotsMap with existing bookings so repeated `npm run seed` never hits partial index conflict
  const existingPackBookings = await Booking.find({
    externalBookingId: { $exists: true, $ne: null }
  })
    .select('externalBookingId provider scheduledDate scheduledSlot status')
    .lean();
  const existingBookingExtSet = new Set(existingPackBookings.map((b) => b.externalBookingId));
  for (const eb of existingPackBookings) {
    if (eb.status !== 'Cancelled') {
      const k = `${eb.provider.toString()}|${eb.scheduledDate}`;
      if (!usedSlotsMap.has(k)) usedSlotsMap.set(k, new Set());
      usedSlotsMap.get(k).add(eb.scheduledSlot);
    }
  }

  const bookingDocsToInsert = [];
  for (const row of bookingsCsv.slice(0, bookingLimit)) {
    if (existingBookingExtSet.has(row.booking_id)) continue;
    const customerId = customerIdMap.get(row.customer_id);
    const provider = providerByExtId.get(row.provider_id);
    const svc = serviceByCode.get(row.service_id);
    if (!customerId || !provider) continue;

    const mappedStatus = mapDataPackStatus(row.status);
    const bookedAtDate = row.booked_at ? new Date(row.booked_at.replace(' ', 'T') + '+05:00') : new Date();
    const schedDate = /^\d{4}-\d{2}-\d{2}$/.test(row.scheduled_for) ? row.scheduled_for : '2026-01-01';
    const slot = nextUniqueSlotForDate(usedSlotsMap, provider._id.toString(), schedDate, row.booked_at);
    const trackingNumber = `SH-DP-${row.booking_id.slice(1)}`;

    bookingDocsToInsert.push({
      trackingNumber,
      externalBookingId: row.booking_id,
      customer: customerId,
      provider: provider._id,
      providerUser: provider.user,
      service: svc?._id,
      serviceId: row.service_id,
      serviceName: svc?.serviceName || row.service_id,
      category: svc?.category || 'Home Services',
      area: row.area,
      scheduledDate: schedDate,
      scheduledSlot: slot,
      scheduledFor: new Date(`${schedDate}T${slot}:00+05:00`),
      bookedAt: bookedAtDate,
      status: mappedStatus,
      quotedPricePkr: Number(row.quoted_price_pkr) || 0,
      channel: ['Web', 'App', 'AI Assistant'].includes(row.channel) ? row.channel : 'App',
      paymentStatus: 'unpaid',
      statusHistory: buildSeededHistory(row.status, mappedStatus, customerId, provider.user, bookedAtDate)
    });
  }
  for (let i = 0; i < bookingDocsToInsert.length; i += CHUNK_SIZE) {
    const slice = bookingDocsToInsert.slice(i, i + CHUNK_SIZE);
    if (slice.length > 0) {
      await Booking.insertMany(slice, { ordered: false });
    }
  }

  const seededBookings = await Booking.find({ externalBookingId: { $exists: true, $ne: null } })
    .select('_id externalBookingId customer provider trackingNumber')
    .lean();
  const bookingByExtId = new Map(seededBookings.map((b) => [b.externalBookingId, b]));

  // 7. Seed Payments (5088)
  const paymentsCsv = await readCsv('payments.csv');
  const paymentOps = [];
  const paidBookingIds = [];
  const paymentBookingUpdates = [];

  for (const row of paymentsCsv) {
    const b = bookingByExtId.get(row.booking_id);
    if (!b) continue;
    const paidAt = row.paid_at ? new Date(row.paid_at.replace(' ', 'T') + '+05:00') : new Date();
    paymentOps.push({
      updateOne: {
        filter: { externalPaymentId: row.payment_id },
        update: {
          $setOnInsert: {
            booking: b._id,
            user: b.customer,
            receiptNumber: `RCP-DP-${row.payment_id.slice(1)}`,
            externalPaymentId: row.payment_id,
            method: row.method,
            amountPkr: Number(row.amount_pkr) || 0,
            currency: 'PKR',
            status: 'paid',
            paidAt,
            qrTrackingUrl: `${env.publicAppUrl.replace(/\/$/, '')}/api/public/track/${b.trackingNumber}`,
            isFlaggedFraud: String(row.is_flagged_fraud) === '1'
          }
        },
        upsert: true
      }
    });
    paidBookingIds.push(b._id);
  }
  await bulkWriteChunked(Payment, paymentOps);

  const seededPayments = await Payment.find({ externalPaymentId: { $exists: true, $ne: null } })
    .select('_id booking')
    .lean();
  for (const p of seededPayments) {
    paymentBookingUpdates.push({
      updateOne: {
        filter: { _id: p.booking, paymentStatus: { $ne: 'paid' } },
        update: { $set: { paymentStatus: 'paid', payment: p._id } }
      }
    });
  }
  await bulkWriteChunked(Booking, paymentBookingUpdates);

  // 8. Seed Reviews (2274)
  const reviewsCsv = await readCsv('reviews.csv');
  const reviewOps = [];
  for (const row of reviewsCsv) {
    const b = bookingByExtId.get(row.booking_id);
    if (!b) continue;
    const ratingNum = Math.min(5, Math.max(1, Number(row.rating) || 5));
    reviewOps.push({
      updateOne: {
        filter: { externalReviewId: row.review_id },
        update: {
          $setOnInsert: {
            booking: b._id,
            customer: b.customer,
            provider: b.provider,
            externalReviewId: row.review_id,
            rating: ratingNum,
            comment: row.comment || '',
            reviewedAt: row.reviewed_at ? new Date(row.reviewed_at) : new Date()
          }
        },
        upsert: true
      }
    });
  }
  await bulkWriteChunked(Review, reviewOps);

  // Update ratingCount on providers from seeded reviews
  const reviewCounts = await Review.aggregate([
    { $group: { _id: '$provider', count: { $sum: 1 }, avg: { $avg: '$rating' } } }
  ]);
  if (reviewCounts.length > 0) {
    await bulkWriteChunked(
      ProviderProfile,
      reviewCounts.map((rc) => ({
        updateOne: {
          filter: { _id: rc._id },
          update: {
            $set: {
              ratingCount: rc.count,
              ratingAvg: Math.round(rc.avg * 100) / 100
            }
          }
        }
      }))
    );
  }

  const summary = {
    services: await Service.countDocuments(),
    users: await User.countDocuments(),
    providers: await ProviderProfile.countDocuments(),
    availabilitySlots: await ProviderAvailability.countDocuments(),
    bookings: await Booking.countDocuments(),
    payments: await Payment.countDocuments(),
    reviews: await Review.countDocuments(),
    wallets: await Wallet.countDocuments(),
    durationSeconds: ((Date.now() - startMs) / 1000).toFixed(2)
  };

  console.log('Sahulat Data Pack seed completed:', summary);
  console.log('Demo Credentials:');
  console.log('  Customer : customer@sahulat.pk / Customer@123 (Wallet: PKR 25,000)');
  console.log('  Provider : provider@sahulat.pk / Provider@123 (Verified AC Repair)');
  console.log(`  Admin    : ${demoAdminEmail} / ${process.env.ADMIN_PASSWORD || 'Admin@123'}`);
  console.log('  Demo Track: SH-2026-0001');

  if (closeOnFinish) {
    await mongoose.disconnect();
  }
  return summary;
};

// Run directly via CLI (`npm run seed` or `npm run seed:reset`)
const isDirectCli = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isDirectCli) {
  const reset = process.argv.includes('--reset');
  runSeed({ reset, closeOnFinish: true }).catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  });
}
