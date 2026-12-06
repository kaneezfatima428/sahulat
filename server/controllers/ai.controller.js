import { handleAiChat } from '../services/ai.service.js';
import { asyncHandler } from '../middlewares/error.middleware.js';

export const aiChatHandler = asyncHandler(async (req, res) => {
  const { message, language, conversationHistory } = req.body || {};

  if (!message || !String(message).trim()) {
    return res.status(400).json({
      success: false,
      message: 'Message is required for the Sahulat AI Assistant.'
    });
  }

  const result = await handleAiChat({
    message,
    language,
    conversationHistory,
    user: req.user || null
  });

  res.status(200).json(result);
});
