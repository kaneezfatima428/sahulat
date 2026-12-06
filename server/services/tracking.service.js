import Counter from '../models/Counter.js';

export const getNextSequence = async (counterId) => {
  const counter = await Counter.findOneAndUpdate(
    { _id: counterId },
    { $inc: { seq: 1 } },
    { upsert: true, returnDocument: 'after' }
  );
  return counter.seq;
};

export const syncCounterAtLeast = async (counterId, minSeq) => {
  await Counter.findOneAndUpdate(
    { _id: counterId },
    { $max: { seq: minSeq } },
    { upsert: true, returnDocument: 'after' }
  );
};

export const generateTrackingNumber = async (year = 2026) => {
  const seq = await getNextSequence(`booking_${year}`);
  return `SH-${year}-${String(seq).padStart(4, '0')}`;
};

export const generateReceiptNumber = async (year = 2026) => {
  const seq = await getNextSequence(`receipt_${year}`);
  return `RCP-${year}-${String(seq).padStart(4, '0')}`;
};
