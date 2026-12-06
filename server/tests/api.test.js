import assert from 'node:assert/strict';
import http from 'node:http';
import test, { after, before } from 'node:test';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import request from 'supertest';
import { io as ioClient } from 'socket.io-client';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test_sahulat_secret_key_2026';
process.env.ADMIN_INVITE_CODE = 'SAHULAT-TEST-ADMIN-2026';

import '../config/env.js';
import { env } from '../config/env.js';
import connectDB from '../config/db.js';
import app, { allowedOrigins } from '../app.js';
import { initSocket } from '../sockets/socket.js';
import User from '../models/User.js';
import Service from '../models/Service.js';
import ProviderProfile from '../models/ProviderProfile.js';
import ProviderAvailability from '../models/ProviderAvailability.js';
import Booking from '../models/Booking.js';
import Wallet from '../models/Wallet.js';
import Payment from '../models/Payment.js';
import IdempotencyRecord from '../models/IdempotencyRecord.js';
import Notification from '../models/Notification.js';
import Review from '../models/Review.js';
import Counter from '../models/Counter.js';

let httpServer;
let ioServer;
let baseUrl;
let dbConnected = false;
const activeSockets = [];

const getTestMongoUri = () => {
  const base = env.mongoUri || 'mongodb://127.0.0.1:27017/sahulat_test';
  try {
    const url = new URL(base);
    url.pathname = '/sahulat_test';
    return url.toString();
  } catch {
    return 'mongodb://127.0.0.1:27017/sahulat_test';
  }
};

const clearDatabase = async () => {
  await Promise.all([
    User.deleteMany({}),
    Service.deleteMany({}),
    ProviderProfile.deleteMany({}),
    ProviderAvailability.deleteMany({}),
    Booking.deleteMany({}),
    Wallet.deleteMany({}),
    Payment.deleteMany({}),
    IdempotencyRecord.deleteMany({}),
    Notification.deleteMany({}),
    Review.deleteMany({}),
    Counter.deleteMany({})
  ]);
};

before(async () => {
  // Ensure env overrides are reflected in env object
  env.nodeEnv = 'test';
  env.jwtSecret = 'test_sahulat_secret_key_2026';
  env.adminInviteCode = 'SAHULAT-TEST-ADMIN-2026';

  const testUri = getTestMongoUri();
  try {
    const conn = await connectDB(testUri);
    if (!conn) throw new Error('connectDB returned null');
    dbConnected = true;
    await clearDatabase();
    await Promise.all([
      Booking.syncIndexes(),
      ProviderAvailability.syncIndexes(),
      IdempotencyRecord.syncIndexes(),
      Payment.syncIndexes()
    ]);

    await Service.create([
      {
        serviceId: 'S001',
        category: 'Home Services',
        serviceName: 'AC Repair',
        minPricePkr: 2500,
        maxPricePkr: 6000
      },
      {
        serviceId: 'S003',
        category: 'Home Services',
        serviceName: 'Plumber',
        minPricePkr: 700,
        maxPricePkr: 2800
      }
    ]);
  } catch (err) {
    console.error('Test DB connection failed:', err.message);
    dbConnected = false;
  }

  httpServer = http.createServer(app);
  ioServer = initSocket(httpServer, allowedOrigins);
  await new Promise((resolve) => httpServer.listen(0, resolve));
  const { port } = httpServer.address();
  baseUrl = `http://127.0.0.1:${port}`;
  env.publicAppUrl = baseUrl;
});

after(async () => {
  for (const s of activeSockets) {
    try {
      s.close();
    } catch {
      // ignore
    }
  }
  if (ioServer) {
    ioServer.close();
  }
  if (dbConnected) {
    await clearDatabase();
    await mongoose.disconnect();
  }
  if (httpServer) {
    httpServer.closeAllConnections?.();
    await new Promise((resolve) => httpServer.close(resolve));
  }
});

test('1. Auth, Strict Admin Invite Code & RBAC', async () => {
  assert.ok(dbConnected, 'MongoDB test database must be reachable');

  // Admin registration without inviteCode -> 403
  const missingInviteRes = await request(app).post('/api/auth/register').send({
    name: 'Rogue Admin',
    email: 'rogue@sahulat.pk',
    password: 'Password@123',
    role: 'Admin'
  });
  assert.equal(missingInviteRes.status, 403);

  // Admin registration with wrong inviteCode -> 403
  const wrongInviteRes = await request(app).post('/api/auth/register').send({
    name: 'Rogue Admin 2',
    email: 'rogue2@sahulat.pk',
    password: 'Password@123',
    role: 'Admin',
    inviteCode: 'WRONG-CODE'
  });
  assert.equal(wrongInviteRes.status, 403);

  // Admin registration with valid inviteCode -> 201
  const adminRes = await request(app).post('/api/auth/register').send({
    name: 'Sahulat Test Admin',
    email: 'admin.test@sahulat.pk',
    password: 'Password@123',
    role: 'Admin',
    inviteCode: env.adminInviteCode
  });
  assert.equal(adminRes.status, 201);
  assert.equal(adminRes.body.user.role, 'Admin');

  // Verify JWT payload contains { userId, role }
  const decodedAdmin = jwt.verify(adminRes.body.token, env.jwtSecret);
  assert.ok(decodedAdmin.userId);
  assert.equal(decodedAdmin.role, 'Admin');

  // Customer registration -> 201
  const custRes = await request(app).post('/api/auth/register').send({
    name: 'Sara Ali',
    email: 'sara@sahulat.pk',
    password: 'Password@123',
    role: 'Customer',
    area: 'DHA'
  });
  assert.equal(custRes.status, 201);
  assert.equal(custRes.body.wallet.currency, 'PKR');

  // Unauthenticated /me -> 401
  const unauthMe = await request(app).get('/api/auth/me');
  assert.equal(unauthMe.status, 401);

  // Authenticated /me -> 200 with wallet summary
  const meRes = await request(app)
    .get('/api/auth/me')
    .set('Authorization', `Bearer ${custRes.body.token}`);
  assert.equal(meRes.status, 200);
  assert.equal(meRes.body.user.email, 'sara@sahulat.pk');
  assert.equal(meRes.body.wallet.balance, 0);

  // Customer blocked from Admin analytics -> 403
  const forbiddenAdmin = await request(app)
    .get('/api/admin/analytics')
    .set('Authorization', `Bearer ${custRes.body.token}`);
  assert.equal(forbiddenAdmin.status, 403);
});

test('2. Full Lifecycle: Provider Onboarding, Verification, Socket.IO, Booking, Immutability, Idempotent Wallet, AI & Analytics', async () => {
  assert.ok(dbConnected, 'MongoDB test database must be reachable');

  const adminLogin = await request(app).post('/api/auth/login').send({
    email: 'admin.test@sahulat.pk',
    password: 'Password@123'
  });
  const adminToken = adminLogin.body.token;

  const custLogin = await request(app).post('/api/auth/login').send({
    email: 'sara@sahulat.pk',
    password: 'Password@123'
  });
  const customerToken = custLogin.body.token;

  // Register a second customer to verify ownership checks
  const otherCustRes = await request(app).post('/api/auth/register').send({
    name: 'Other Customer',
    email: 'other@sahulat.pk',
    password: 'Password@123',
    role: 'Customer',
    area: 'Clifton'
  });
  const otherCustomerToken = otherCustRes.body.token;

  // Register Provider
  const provReg = await request(app).post('/api/auth/register').send({
    name: 'Usman Technician',
    email: 'usman.tech@sahulat.pk',
    password: 'Password@123',
    role: 'Provider',
    area: 'DHA'
  });
  assert.equal(provReg.status, 201);
  const providerToken = provReg.body.token;

  // Socket.IO: reject unauthenticated connection
  await assert.rejects(
    () =>
      new Promise((resolve, reject) => {
        const badSocket = ioClient(baseUrl, {
          transports: ['websocket'],
          reconnection: false
        });
        badSocket.on('connect', () => {
          badSocket.close();
          resolve('connected');
        });
        badSocket.on('connect_error', (err) => {
          badSocket.close();
          reject(err);
        });
      })
  );

  // Socket.IO: connect authenticated Customer & Provider sockets
  const receivedCustomerEvents = [];
  const receivedProviderEvents = [];

  const custSocket = ioClient(baseUrl, {
    auth: { token: customerToken },
    transports: ['websocket'],
    reconnection: false
  });
  const provSocket = ioClient(baseUrl, {
    auth: { token: providerToken },
    transports: ['websocket'],
    reconnection: false
  });
  activeSockets.push(custSocket, provSocket);

  await Promise.all([
    new Promise((resolve) => custSocket.on('connect', resolve)),
    new Promise((resolve) => provSocket.on('connect', resolve))
  ]);

  custSocket.on('booking:status_updated', (payload) => receivedCustomerEvents.push(payload));
  custSocket.on('wallet:payment_received', (payload) => receivedCustomerEvents.push(payload));
  provSocket.on('booking:new_job', (payload) => receivedProviderEvents.push(payload));
  provSocket.on('provider:verification_updated', (payload) => receivedProviderEvents.push(payload));

  // Provider applies with Multer document upload (local fallback)
  const applyRes = await request(app)
    .post('/api/providers/apply')
    .set('Authorization', `Bearer ${providerToken}`)
    .field('category', 'Home Services')
    .field('serviceId', 'S001')
    .field('areasServed', 'DHA;Clifton')
    .field('yearsExperience', '6')
    .field('hourlyRate', '2000')
    .field('baseRate', '3500')
    .field('bio', 'Expert AC Technician')
    .attach('cnic', Buffer.from('fake-cnic-image-data'), {
      filename: 'cnic.png',
      contentType: 'image/png'
    });

  assert.equal(applyRes.status, 201);
  assert.equal(applyRes.body.provider.isVerified, false);
  assert.equal(applyRes.body.provider.documents.length, 1);
  assert.equal(applyRes.body.provider.documents[0].storageType, 'local');
  const providerId = applyRes.body.provider._id;

  // Admin verifies provider
  const verifyRes = await request(app)
    .patch(`/api/admin/providers/${providerId}/verify`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ status: 'verified' });
  assert.equal(verifyRes.status, 200);
  assert.equal(verifyRes.body.provider.isVerified, true);

  // Public provider listing shows verified badge
  const publicProvList = await request(app).get('/api/providers?area=DHA&verified=true');
  assert.equal(publicProvList.status, 200);
  assert.equal(publicProvList.body.providers.length, 1);
  assert.equal(publicProvList.body.providers[0].isVerified, true);

  // Provider adds availability slot
  const slotRes = await request(app)
    .post(`/api/providers/${providerId}/availability`)
    .set('Authorization', `Bearer ${providerToken}`)
    .send({ date: '2026-12-08', slot: '11:00' });
  assert.equal(slotRes.status, 201);

  // Customer creates booking -> SH-2026-0001
  const bookRes = await request(app)
    .post('/api/bookings')
    .set('Authorization', `Bearer ${customerToken}`)
    .send({
      providerId,
      serviceId: 'S001',
      area: 'DHA',
      scheduledDate: '2026-12-08',
      scheduledSlot: '11:00',
      notes: 'AC not cooling'
    });
  assert.equal(bookRes.status, 201);
  assert.equal(bookRes.body.booking.trackingNumber, 'SH-2026-0001');
  assert.equal(bookRes.body.booking.status, 'Requested');
  assert.equal(bookRes.body.booking.statusHistory.length, 1);
  const bookingId = bookRes.body.booking._id;

  // Double-booking the exact same slot -> 409 Conflict
  const doubleBookRes = await request(app)
    .post('/api/bookings')
    .set('Authorization', `Bearer ${otherCustomerToken}`)
    .send({
      providerId,
      serviceId: 'S001',
      area: 'DHA',
      scheduledDate: '2026-12-08',
      scheduledSlot: '11:00'
    });
  assert.equal(doubleBookRes.status, 409);

  // Non-participant cannot read or update booking -> 403
  const intruderGet = await request(app)
    .get(`/api/bookings/${bookingId}`)
    .set('Authorization', `Bearer ${otherCustomerToken}`);
  assert.equal(intruderGet.status, 403);

  // Customer cannot advance status to Accepted -> 403
  const custAcceptTry = await request(app)
    .patch(`/api/bookings/${bookingId}/status`)
    .set('Authorization', `Bearer ${customerToken}`)
    .send({ status: 'Accepted' });
  assert.equal(custAcceptTry.status, 403);

  // Provider advances through full state machine
  for (const nextStatus of ['Accepted', 'On the way', 'In Progress', 'Completed']) {
    const stepRes = await request(app)
      .patch(`/api/bookings/${bookingId}/status`)
      .set('Authorization', `Bearer ${providerToken}`)
      .send({ status: nextStatus, note: `Moved to ${nextStatus}` });
    assert.equal(stepRes.status, 200);
    assert.equal(stepRes.body.booking.status, nextStatus);
  }

  // Customer cannot cancel once In Progress / Completed -> 400
  const cancelAfterComplete = await request(app)
    .patch(`/api/bookings/${bookingId}/status`)
    .set('Authorization', `Bearer ${customerToken}`)
    .send({ status: 'Cancelled' });
  assert.equal(cancelAfterComplete.status, 400);

  // Verify immutable statusHistory at Mongoose schema + middleware levels
  const bookingDoc = await Booking.findById(bookingId);
  assert.equal(bookingDoc.statusHistory.length, 5);
  const originalNote = bookingDoc.statusHistory[0].note;
  // Schema-level `immutable: true` prevents field mutation
  bookingDoc.statusHistory[0].note = 'Tampered note';
  assert.equal(bookingDoc.statusHistory[0].note, originalNote);
  // Middleware-level guard blocks deletion/popping of existing history entries
  bookingDoc.statusHistory.pop();
  await assert.rejects(() => bookingDoc.save(), /ImmutableViolationError/);

  await assert.rejects(
    () => Booking.updateOne({ _id: bookingId }, { $pull: { statusHistory: { status: 'Accepted' } } }),
    /ImmutableViolationError/
  );
  await assert.rejects(
    () => Booking.updateOne({ _id: bookingId }, { $set: { 'statusHistory.0.note': 'Hacked' } }),
    /ImmutableViolationError/
  );

  // Wallet & Idempotent Payment
  const missingKeyPay = await request(app)
    .post(`/api/bookings/${bookingId}/pay`)
    .set('Authorization', `Bearer ${customerToken}`)
    .send({ method: 'Sahulat Wallet' });
  assert.equal(missingKeyPay.status, 400);

  // Insufficient balance -> 402
  const poorPay = await request(app)
    .post(`/api/bookings/${bookingId}/pay`)
    .set('Authorization', `Bearer ${customerToken}`)
    .set('Idempotency-Key', 'idem-poor-try')
    .send({ method: 'Sahulat Wallet' });
  assert.equal(poorPay.status, 402);

  // Top-up wallet PKR 5000
  const topupRes = await request(app)
    .post('/api/wallet/topup')
    .set('Authorization', `Bearer ${customerToken}`)
    .send({ amount: 5000, method: 'Raast' });
  assert.equal(topupRes.status, 200);
  assert.equal(topupRes.body.wallet.balance, 5000);

  // Pay booking (PKR 3500) with Idempotency-Key
  const pay1 = await request(app)
    .post(`/api/bookings/${bookingId}/pay`)
    .set('Authorization', `Bearer ${customerToken}`)
    .set('Idempotency-Key', 'idem-key-100')
    .send({ method: 'Sahulat Wallet' });
  assert.equal(pay1.status, 200);
  assert.equal(pay1.body.replayed, false);
  assert.equal(pay1.body.receipt.trackingNumber, 'SH-2026-0001');
  assert.equal(pay1.body.receipt.amount, 3500);
  assert.ok(pay1.body.receipt.qrCodeDataUrl.startsWith('data:image/png;base64,'));
  assert.equal(pay1.body.wallet.balance, 1500);

  // Replay exact same Idempotency-Key -> 200 OK without double-deducting!
  const payReplay = await request(app)
    .post(`/api/bookings/${bookingId}/pay`)
    .set('Authorization', `Bearer ${customerToken}`)
    .set('Idempotency-Key', 'idem-key-100')
    .send({ method: 'Sahulat Wallet' });
  assert.equal(payReplay.status, 200);
  assert.equal(payReplay.headers['x-idempotent-replay'], 'true');
  assert.equal(payReplay.body.replayed, true);
  assert.equal(payReplay.body.receipt.receiptNumber, pay1.body.receipt.receiptNumber);

  const walletAfterReplay = await request(app)
    .get('/api/wallet')
    .set('Authorization', `Bearer ${customerToken}`);
  assert.equal(walletAfterReplay.body.wallet.balance, 1500);

  // Create a second booking and reuse the SAME Idempotency-Key -> 409 Conflict!
  const book2Res = await request(app)
    .post('/api/bookings')
    .set('Authorization', `Bearer ${customerToken}`)
    .send({
      providerId,
      serviceId: 'S001',
      area: 'Clifton',
      scheduledDate: '2026-12-09',
      scheduledSlot: '15:00'
    });
  assert.equal(book2Res.status, 201);
  assert.equal(book2Res.body.booking.trackingNumber, 'SH-2026-0002');

  const conflictPay = await request(app)
    .post(`/api/bookings/${book2Res.body.booking._id}/pay`)
    .set('Authorization', `Bearer ${customerToken}`)
    .set('Idempotency-Key', 'idem-key-100')
    .send({ method: 'Sahulat Wallet' });
  assert.equal(conflictPay.status, 409);

  // Review & Rating Aggregation
  const reviewRes = await request(app)
    .post(`/api/bookings/${bookingId}/review`)
    .set('Authorization', `Bearer ${customerToken}`)
    .send({ rating: 5, comment: 'Bohat acha kaam!' });
  assert.equal(reviewRes.status, 201);
  assert.equal(reviewRes.body.providerRating.ratingAvg, 5);

  // Public Non-PII Tracking
  const trackRes = await request(app).get('/api/public/track/SH-2026-0001');
  assert.equal(trackRes.status, 200);
  assert.equal(trackRes.body.tracking.status, 'Completed');
  assert.equal(trackRes.body.tracking.timeline.length, 5);
  assert.equal(trackRes.body.tracking.customer, undefined);

  // Notifications & Mark Read
  const notifRes = await request(app)
    .get('/api/notifications')
    .set('Authorization', `Bearer ${customerToken}`);
  assert.equal(notifRes.status, 200);
  assert.ok(notifRes.body.unreadCount >= 4);
  const firstNotifId = notifRes.body.notifications[0]._id;

  const markOne = await request(app)
    .patch(`/api/notifications/${firstNotifId}/read`)
    .set('Authorization', `Bearer ${customerToken}`);
  assert.equal(markOne.status, 200);

  const markAll = await request(app)
    .patch('/api/notifications/read-all')
    .set('Authorization', `Bearer ${customerToken}`);
  assert.equal(markAll.status, 200);
  assert.equal(markAll.body.unreadCount, 0);

  // Wait briefly for Socket.IO delivery and verify real-time events
  await new Promise((resolve) => setTimeout(resolve, 150));
  assert.ok(receivedProviderEvents.length >= 2, 'Provider socket should receive verification and new job events');
  assert.ok(receivedCustomerEvents.length >= 4, 'Customer socket should receive status and payment events');

  custSocket.close();
  provSocket.close();

  // Sahulat AI Assistant (English & Urdu)
  const aiEn = await request(app)
    .post('/api/ai/chat')
    .set('Authorization', `Bearer ${customerToken}`)
    .send({ message: 'Check booking SH-2026-0001 and refund policy', language: 'en' });
  assert.equal(aiEn.status, 200);
  assert.match(aiEn.body.reply, /SH-2026-0001/);
  assert.match(aiEn.body.reply, /Refund/i);

  const aiUr = await request(app)
    .post('/api/ai/chat')
    .send({ message: 'DHA mein AC Repair provider aur cancel policy bataen', language: 'ur' });
  assert.equal(aiUr.status, 200);
  assert.equal(aiUr.body.language, 'ur');
  assert.match(aiUr.body.reply, /Usman Technician/);

  // Admin Analytics & CSV Export
  const analyticsRes = await request(app)
    .get('/api/admin/analytics')
    .set('Authorization', `Bearer ${adminToken}`);
  assert.equal(analyticsRes.status, 200);
  assert.equal(analyticsRes.body.analytics.totalBookings, 2);
  assert.equal(analyticsRes.body.analytics.revenue.totalRevenuePkr, 3500);
  assert.equal(analyticsRes.body.analytics.providers.verified, 1);

  const csvRes = await request(app)
    .get('/api/admin/export/csv')
    .set('Authorization', `Bearer ${adminToken}`);
  assert.equal(csvRes.status, 200);
  assert.match(csvRes.headers['content-type'], /text\/csv/);
  assert.match(csvRes.text, /SH-2026-0001/);
});
