import { getOrCreateWallet, topUpWallet } from '../services/wallet.service.js';
import { asyncHandler } from '../middlewares/error.middleware.js';

export const getMyWallet = asyncHandler(async (req, res) => {
  const wallet = await getOrCreateWallet(req.user._id, 0);
  const transactions = [...wallet.transactions].sort(
    (a, b) => new Date(b.createdAt) - new Date(a.createdAt)
  );

  res.status(200).json({
    success: true,
    wallet: {
      _id: wallet._id,
      user: wallet.user,
      balance: wallet.balance,
      currency: wallet.currency,
      transactions
    }
  });
});

export const topUpMyWallet = asyncHandler(async (req, res) => {
  const { amount, method, reference } = req.body;
  const wallet = await topUpWallet({
    userId: req.user._id,
    amount,
    method: method || 'Raast',
    reference
  });

  res.status(200).json({
    success: true,
    message: `PKR ${Number(amount)} added to Sahulat Wallet.`,
    wallet: {
      balance: wallet.balance,
      currency: wallet.currency,
      latestTransaction: wallet.transactions[wallet.transactions.length - 1]
    }
  });
});
