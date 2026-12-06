import { Router } from 'express';
import {
  applyProvider,
  getMyProviderProfile,
  listProviders,
  getProviderById,
  getProviderAvailability,
  addProviderAvailability
} from '../controllers/provider.controller.js';
import { requireAuth, requireRole } from '../middlewares/auth.middleware.js';
import { isProviderOwner } from '../middlewares/ownership.middleware.js';
import { uploadProviderDocuments } from '../middlewares/upload.middleware.js';

const router = Router();

router.get('/', listProviders);
router.get('/me/profile', requireAuth, requireRole('Provider'), getMyProviderProfile);
router.post('/apply', requireAuth, requireRole('Provider'), uploadProviderDocuments, applyProvider);
router.get('/:id', getProviderById);
router.get('/:id/availability', getProviderAvailability);
router.post(
  '/:id/availability',
  requireAuth,
  requireRole('Provider', 'Admin'),
  isProviderOwner,
  addProviderAvailability
);

export default router;
