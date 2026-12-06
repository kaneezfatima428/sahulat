import { Router } from 'express';
import { aiChatHandler } from '../controllers/ai.controller.js';
import { optionalAuth } from '../middlewares/auth.middleware.js';

const router = Router();

router.post('/chat', optionalAuth, aiChatHandler);

export default router;
