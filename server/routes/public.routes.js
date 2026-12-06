import { Router } from 'express';
import { trackBookingPublic } from '../controllers/public.controller.js';

const router = Router();

router.get('/track/:trackingNumber', trackBookingPublic);

export default router;
