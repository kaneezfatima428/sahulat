export const KARACHI_AREAS = [
  'DHA',
  'Clifton',
  'Gulshan-e-Iqbal',
  'Gulistan-e-Johar',
  'North Nazimabad',
  'Nazimabad',
  'PECHS',
  'FB Area',
  'Saddar',
  'Korangi',
  'Malir',
  'Lyari'
];

export const SERVICE_CATEGORIES = [
  'Home Services',
  'Health',
  'Bills & Top-ups',
  'Education'
];

export const BOOKING_STEPS = [
  'Requested',
  'Accepted',
  'On the way',
  'In Progress',
  'Completed'
];

export const STATUS_META = {
  Requested: {
    badge: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    dot: 'bg-amber-400',
    ur: 'درخواست موصول'
  },
  Accepted: {
    badge: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30',
    dot: 'bg-cyan-400',
    ur: 'قبول شدہ'
  },
  'On the way': {
    badge: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
    dot: 'bg-sky-400',
    ur: 'راستے میں'
  },
  'In Progress': {
    badge: 'bg-teal-500/15 text-teal-300 border-teal-500/30',
    dot: 'bg-teal-400',
    ur: 'کام جاری ہے'
  },
  Completed: {
    badge: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    dot: 'bg-emerald-400',
    ur: 'مکمل'
  },
  Cancelled: {
    badge: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
    dot: 'bg-rose-400',
    ur: 'منسوخ'
  }
};

export const formatPKR = (amount) => {
  const num = Number(amount) || 0;
  return `PKR ${num.toLocaleString('en-PK')}`;
};

export const formatDateTime = (value) => {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleString('en-PK', {
    dateStyle: 'medium',
    timeStyle: 'short'
  });
};

export const getErrorMessage = (error, fallback = 'Something went wrong. Please try again.') =>
  error?.response?.data?.message || error?.message || fallback;
