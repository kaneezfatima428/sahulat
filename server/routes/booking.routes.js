import { Router } from 'express';
import {
  createBookingHandler,
  listBookingsHandler,
  getBookingByIdHandler,
  updateBookingStatusHandler,
  payBookingHandler,
  getBookingReceiptHandler,
  createBookingReviewHandler
} from '../controllers/booking.controller.js';
import { requireAuth, requireRole } from '../middlewares/auth.middleware.js';
import { isBookingParticipant } from '../middlewares/ownership.middleware.js';

const router = Router();

router.post('/', requireAuth, requireRole('Customer'), createBookingHandler);
router.get('/', requireAuth, listBookingsHandler);
router.get('/:id', requireAuth, isBookingParticipant, getBookingByIdHandler);
router.patch('/:id/status', requireAuth, isBookingParticipant, updateBookingStatusHandler);
router.post('/:id/pay', requireAuth, isBookingParticipant, payBookingHandler);
router.get('/:id/receipt', requireAuth, isBookingParticipant, getBookingReceiptHandler);
router.post(
  '/:id/review',
  requireAuth,
  requireRole('Customer'),
  isBookingParticipant,
  createBookingReviewHandler
);

export default router;
