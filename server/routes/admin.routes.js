import { Router } from 'express';
import {
  verifyProviderHandler,
  listAdminProviders,
  listAdminBookings,
  listAdminUsers,
  updateUserStatus,
  getAnalyticsHandler,
  exportBookingsCsv
} from '../controllers/admin.controller.js';
import { requireAuth, requireRole, isAdmin } from '../middlewares/auth.middleware.js';

const router = Router();

router.use(requireAuth, requireRole('Admin'), isAdmin);

router.get('/analytics', getAnalyticsHandler);
router.get('/export/csv', exportBookingsCsv);
router.get('/providers', listAdminProviders);
router.patch('/providers/:id/verify', verifyProviderHandler);
router.get('/bookings', listAdminBookings);
router.get('/users', listAdminUsers);
router.patch('/users/:id/status', updateUserStatus);

export default router;
