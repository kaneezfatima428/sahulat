import { Router } from 'express';
import { getMyWallet, topUpMyWallet } from '../controllers/wallet.controller.js';
import { requireAuth } from '../middlewares/auth.middleware.js';

const router = Router();

router.get('/', requireAuth, getMyWallet);
router.post('/topup', requireAuth, topUpMyWallet);

export default router;
