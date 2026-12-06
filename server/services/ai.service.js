import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Service from '../models/Service.js';
import ProviderProfile from '../models/ProviderProfile.js';
import Booking from '../models/Booking.js';
import { env } from '../config/env.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const FAQ_PATH = path.resolve(__dirname, '../seed/data/sahulat_policies_faq.md');

let cachedFaqText = null;

const getPoliciesFaq = async () => {
  if (cachedFaqText) return cachedFaqText;
  try {
    cachedFaqText = await fs.readFile(FAQ_PATH, 'utf8');
  } catch {
    cachedFaqText = [
      '# Sahulat Policies & FAQ',
      '- Free cancellation up to 2 hours before slot; PKR 200 late fee for home services.',
      '- Full refund for provider no-show (>60 min); partial up to 50% for incomplete work.',
      '- Accepted payments: Sahulat Wallet, Raast, JazzCash, Easypaisa, Card, Cash on Service.',
      '- All Verified providers pass CNIC & license verification.'
    ].join('\n');
  }
  return cachedFaqText;
};

const KARACHI_AREAS = [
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

const detectLanguage = (message, requestedLang) => {
  if (requestedLang === 'ur' || requestedLang === 'en') return requestedLang;
  const text = String(message || '');
  if (/[\u0600-\u06FF]/.test(text)) return 'ur';
  if (/\b(kya|kaise|kitna|mera|meri|mere|karna|chahiye|batao|bataen|shukriya|salam|madad|paisay|waapis|cancel|booking)\b/i.test(text)) {
    return 'ur';
  }
  return 'en';
};

const findRelevantPolicies = (faqText, query) => {
  const sections = faqText.split(/\n## /);
  const q = query.toLowerCase();
  const scored = sections.map((sec) => {
    const lower = sec.toLowerCase();
    let score = 0;
    if (/(refund|money back|wapsi|waapis|no-show|noshow|incomplete|ریفرنڈ|واپسی)/.test(q) && lower.includes('refund')) score += 5;
    if (/(cancel|reschedule|late|fee|منسوخ|کینسل)/.test(q) && lower.includes('cancel')) score += 5;
    if (/(price|cost|quote|overcharg|rate|charges|کتنے|قیمت|کرایہ)/.test(q) && lower.includes('pricing')) score += 5;
    if (/(pay|wallet|jazzcash|easypaisa|raast|card|cash|ادائیگی|والٹ)/.test(q) && lower.includes('payment')) score += 5;
    if (/(safe|verify|verified|female|woman|cnic|حفاظت|تصدیق)/.test(q) && lower.includes('safety')) score += 5;
    if (/(support|hour|time|human|help|مدد|سپورٹ)/.test(q) && lower.includes('support')) score += 5;
    return { sec: sec.startsWith('#') ? sec : `## ${sec}`, score };
  });
  return scored.filter((s) => s.score > 0).sort((a, b) => b.score - a.score);
};

const buildLiveContext = async ({ message, user }) => {
  const q = String(message || '').trim();
  const trackingMatches = q.match(/SH-\d{4}-\d+/gi) || [];

  // 1. Live service catalog
  const allServices = await Service.find({ isActive: true }).sort({ serviceId: 1 }).lean();
  const matchedServices = allServices.filter((s) => {
    const tokens = s.serviceName.toLowerCase().split(/\s+/);
    const catTokens = s.category.toLowerCase().split(/\s+/);
    return (
      tokens.some((t) => t.length > 2 && q.toLowerCase().includes(t)) ||
      catTokens.some((t) => t.length > 3 && q.toLowerCase().includes(t))
    );
  });

  // 2. Area & provider search
  const matchedArea = KARACHI_AREAS.find((a) => q.toLowerCase().includes(a.toLowerCase()));
  const providerQuery = { verificationStatus: { $ne: 'rejected' } };
  if (matchedArea) providerQuery.areasServed = matchedArea;
  if (matchedServices.length > 0) {
    providerQuery.$or = [
      { serviceId: { $in: matchedServices.map((s) => s.serviceId) } },
      { category: { $in: matchedServices.map((s) => s.category) } }
    ];
  }

  let recommendedProviders = [];
  if (matchedArea || matchedServices.length > 0 || /(provider|technician|plumber|electrician|ac|tutor|doctor|dentist|clean|کاریگر|استاد|ڈاکٹر)/i.test(q)) {
    recommendedProviders = await ProviderProfile.find(providerQuery)
      .sort({ isVerified: -1, ratingAvg: -1 })
      .limit(5)
      .select('externalProviderId providerName category serviceName areasServed ratingAvg ratingCount yearsExperience baseRate isVerified')
      .lean();
  }

  // 3. Authorized booking lookups
  const bookingLookups = [];
  for (const trk of trackingMatches.slice(0, 3)) {
    const b = await Booking.findOne({ trackingNumber: trk.toUpperCase() })
      .populate('provider', 'providerName isVerified')
      .lean();
    if (!b) {
      bookingLookups.push({ trackingNumber: trk.toUpperCase(), found: false });
      continue;
    }

    const isAuthorized =
      user &&
      (user.role === 'Admin' ||
        b.customer?.toString() === user._id.toString() ||
        b.providerUser?.toString() === user._id.toString());

    if (isAuthorized) {
      bookingLookups.push({
        trackingNumber: b.trackingNumber,
        found: true,
        authorized: true,
        status: b.status,
        serviceName: b.serviceName,
        category: b.category,
        area: b.area,
        scheduledDate: b.scheduledDate,
        scheduledSlot: b.scheduledSlot,
        quotedPricePkr: b.quotedPricePkr,
        paymentStatus: b.paymentStatus,
        providerName: b.provider?.providerName || 'Assigned Provider'
      });
    } else {
      // Non-PII public summary only
      bookingLookups.push({
        trackingNumber: b.trackingNumber,
        found: true,
        authorized: false,
        status: b.status,
        serviceName: b.serviceName,
        area: b.area,
        scheduledDate: b.scheduledDate,
        scheduledSlot: b.scheduledSlot
      });
    }
  }

  let userActiveBookings = [];
  const asksMyBookings = /(my booking|my bookings|my order|active booking|status|mere booking|meri booking|میری بکنگ|بکنگ کا اسٹیٹس)/i.test(q);
  if (user && asksMyBookings && trackingMatches.length === 0) {
    const filter =
      user.role === 'Provider'
        ? { providerUser: user._id }
        : user.role === 'Admin'
        ? {}
        : { customer: user._id };
    userActiveBookings = await Booking.find(filter)
      .sort({ createdAt: -1 })
      .limit(5)
      .select('trackingNumber serviceName category area scheduledDate scheduledSlot status quotedPricePkr paymentStatus')
      .lean();
  }

  return {
    allServices,
    matchedServices,
    matchedArea,
    recommendedProviders,
    bookingLookups,
    userActiveBookings,
    asksMyBookings
  };
};

const callOpenAI = async ({ systemPrompt, conversationHistory, message }) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  try {
    const messages = [
      { role: 'system', content: systemPrompt },
      ...(Array.isArray(conversationHistory) ? conversationHistory.slice(-6) : [])
        .filter((m) => m && ['user', 'assistant'].includes(m.role) && m.content)
        .map((m) => ({ role: m.role, content: String(m.content).slice(0, 1000) })),
      { role: 'user', content: message }
    ];

    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${env.ai.openaiApiKey}`
      },
      body: JSON.stringify({
        model: env.ai.openaiModel,
        messages,
        temperature: 0.3,
        max_tokens: 450
      }),
      signal: controller.signal
    });
    if (!response.ok) throw new Error(`OpenAI HTTP ${response.status}`);
    const data = await response.json();
    return data.choices?.[0]?.message?.content?.trim() || null;
  } finally {
    clearTimeout(timer);
  }
};

const callGemini = async ({ systemPrompt, message }) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${env.ai.geminiModel}:generateContent?key=${encodeURIComponent(
      env.ai.geminiApiKey
    )}`;
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            role: 'user',
            parts: [{ text: `${systemPrompt}\n\nUser query: ${message}` }]
          }
        ],
        generationConfig: { temperature: 0.3, maxOutputTokens: 450 }
      }),
      signal: controller.signal
    });
    if (!response.ok) throw new Error(`Gemini HTTP ${response.status}`);
    const data = await response.json();
    return data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || null;
  } finally {
    clearTimeout(timer);
  }
};

const nextStepForStatus = (status, paymentStatus, lang) => {
  const isUr = lang === 'ur';
  switch (status) {
    case 'Requested':
      return isUr
        ? 'اب سروس پرووائیڈر کے قبول کرنے کا انتظار ہے۔ آپ In Progress سے پہلے مفت یا پالیسی کے مطابق منسوخ کر سکتے ہیں۔'
        : 'Waiting for the provider to accept your request. You can cancel before it moves to In Progress.';
    case 'Accepted':
      return isUr
        ? 'پرووائیڈر نے بکنگ قبول کر لی ہے اور جلد روانہ ہوں گے۔'
        : 'The provider has accepted your booking and will head out shortly.';
    case 'On the way':
      return isUr
        ? 'پرووائیڈر راستے میں ہیں۔ براہ کرم رابطے میں رہیں۔'
        : 'Your provider is on the way to your location.';
    case 'In Progress':
      return isUr
        ? 'کام جاری ہے۔ مکمل ہونے کے بعد ادائیگی اور ریویو دیا جا سکتا ہے۔'
        : 'Work is currently in progress. Once completed, you can pay and leave a review.';
    case 'Completed':
      if (paymentStatus === 'unpaid') {
        return isUr
          ? 'کام مکمل ہو گیا ہے۔ براہ کرم سہولت والٹ سے ادائیگی کریں اور ریویو دیں۔'
          : 'Service is completed! Please complete payment via Sahulat Wallet and submit your rating.';
      }
      return isUr
        ? 'بکنگ مکمل اور ادا ہو چکی ہے۔ آپ ریویو دے سکتے ہیں۔'
        : 'Booking is completed and paid. Thank you for using Sahulat!';
    case 'Cancelled':
      return isUr ? 'یہ بکنگ منسوخ ہو چکی ہے۔' : 'This booking has been cancelled.';
    default:
      return '';
  }
};

const generateDeterministicReply = ({ message, lang, faqText, context, user }) => {
  const isUr = lang === 'ur';
  const parts = [];
  const sources = [];

  // 1. Tracking number lookup
  if (context.bookingLookups.length > 0) {
    sources.push('Live Booking Database');
    for (const b of context.bookingLookups) {
      if (!b.found) {
        parts.push(
          isUr
            ? `ٹریکنگ نمبر **${b.trackingNumber}** کی کوئی بکنگ نہیں ملی۔ براہ کرم درست ٹریکنگ نمبر درج کریں۔`
            : `No booking was found for tracking number **${b.trackingNumber}**. Please double-check the ID.`
        );
      } else if (b.authorized) {
        const next = nextStepForStatus(b.status, b.paymentStatus, lang);
        parts.push(
          isUr
            ? `بکنگ **${b.trackingNumber}** (${b.serviceName} - ${b.area}):\n• اسٹیٹس: **${b.status}**\n• وقت: ${b.scheduledDate} (${b.scheduledSlot})\n• پرووائیڈر: ${b.providerName}\n• رقم: PKR ${b.quotedPricePkr} (${b.paymentStatus})\n• اگلا مرحلہ: ${next}`
            : `Booking **${b.trackingNumber}** (${b.serviceName} in ${b.area}):\n• Status: **${b.status}**\n• Schedule: ${b.scheduledDate} at ${b.scheduledSlot}\n• Provider: ${b.providerName}\n• Price: PKR ${b.quotedPricePkr} (${b.paymentStatus})\n• Next step: ${next}`
        );
      } else {
        parts.push(
          isUr
            ? `بکنگ **${b.trackingNumber}** (${b.serviceName}, ${b.area}) کا موجودہ اسٹیٹس **${b.status}** ہے (${b.scheduledDate} ${b.scheduledSlot})۔ مکمل تفصیلات دیکھنے کے لیے براہ کرم لاگ ان کریں۔`
            : `Public tracking for **${b.trackingNumber}** (${b.serviceName}, ${b.area}): Status is **${b.status}** (scheduled ${b.scheduledDate} at ${b.scheduledSlot}). Sign in as the booking participant to view pricing and payment details.`
        );
      }
    }
  }

  // 2. Authenticated user's active bookings
  if (context.asksMyBookings && context.bookingLookups.length === 0) {
    if (!user) {
      parts.push(
        isUr
          ? 'آپ کی ذاتی بکنگز دیکھنے کے لیے براہ کرم لاگ ان کریں، یا ٹریکنگ نمبر (جیسے `SH-2026-0001`) لکھیں۔'
          : 'Please sign in to view your personal bookings, or provide a tracking number such as `SH-2026-0001`.'
      );
    } else if (context.userActiveBookings.length === 0) {
      parts.push(
        isUr
          ? `${user.name}، آپ کی کوئی حالیہ بکنگ نہیں ملی۔ آپ ہوم سروسز، ہیلتھ، بلز یا ٹیوشن بک کر سکتے ہیں۔`
          : `${user.name}, you currently have no bookings on record. You can book Home Services, Health, Bills & Top-ups, or Education.`
      );
    } else {
      sources.push('User Bookings');
      const lines = context.userActiveBookings.map(
        (b) =>
          `• **${b.trackingNumber}** — ${b.serviceName} (${b.area}, ${b.scheduledDate} ${b.scheduledSlot}): **${b.status}** | PKR ${b.quotedPricePkr} (${b.paymentStatus})`
      );
      parts.push(
        isUr
          ? `آپ کی حالیہ بکنگز:\n${lines.join('\n')}`
          : `Here are your recent bookings:\n${lines.join('\n')}`
      );
    }
  }

  // 3. Policy / FAQ match
  const policyMatches = findRelevantPolicies(faqText, message);
  if (policyMatches.length > 0) {
    sources.push('sahulat_policies_faq.md');
    const summaryText = policyMatches
      .slice(0, 2)
      .map((m) => m.sec.trim())
      .join('\n\n');
    if (isUr) {
      parts.push(
        `سہولت پالیسی کے مطابق:\n${summaryText}\n\n(خلاصہ: سلاٹ سے 2 گھنٹے پہلے تک مفت منسوخی؛ ہوم سروسز پر تاخیر سے منسوخی کی فیس PKR 200؛ پرووائیڈر کے 60 منٹ نہ آنے پر مکمل ریفرنڈ؛ ادائیگی Sahulat Wallet، Raast، JazzCash، Easypaisa یا کارڈ سے ممکن ہے۔)`
      );
    } else {
      parts.push(`According to Sahulat Policies:\n${summaryText}`);
    }
  }

  // 4. Service pricing & Provider recommendations
  if (context.matchedServices.length > 0 || /(service|catalog|menu|services|categories|سروسز|فہرست)/i.test(message)) {
    sources.push('Service Catalog');
    const list = (context.matchedServices.length > 0 ? context.matchedServices : context.allServices.slice(0, 8))
      .map((s) => `• ${s.serviceName} (${s.category}): PKR ${s.minPricePkr.toLocaleString()} – ${s.maxPricePkr.toLocaleString()}`)
      .join('\n');
    parts.push(
      isUr
        ? `دستیاب سروسز اور قیمتوں کی رینج:\n${list}`
        : `Available Sahulat services & PKR price ranges:\n${list}`
    );
  }

  if (context.recommendedProviders.length > 0) {
    sources.push('Verified Providers Directory');
    const provLines = context.recommendedProviders
      .map(
        (p) =>
          `• **${p.providerName}** (${p.serviceName || p.category}) ${p.isVerified ? '[Verified]' : '[Pending]'} — Rating: ${p.ratingAvg}/5, Exp: ${p.yearsExperience} yrs, Areas: ${p.areasServed.join(', ')}`
      )
      .join('\n');
    parts.push(
      isUr
        ? `تجویز کردہ سروس پرووائیڈرز:\n${provLines}`
        : `Recommended providers:\n${provLines}`
    );
  }

  // 5. Fallback greeting / help menu if nothing specific matched
  if (parts.length === 0) {
    sources.push('Sahulat Super-App Guide');
    if (isUr) {
      parts.push(
        'السلام علیکم! میں **سہولت AI اسسٹنٹ** ہوں۔ میں آپ کی مدد کر سکتا ہوں:\n• ہوم سروسز، ہیلتھ، بلز اور ٹیوشن کی قیمتیں اور پرووائیڈرز تلاش کرنے میں\n• بکنگ اسٹیٹس چیک کرنے میں (مثال: `SH-2026-0001`)\n• منسوخی، ریفرنڈ اور سہولت والٹ پالیسی بتانے میں\nآپ اردو یا انگریزی میں سوال پوچھ سکتے ہیں!'
      );
    } else {
      parts.push(
        'Assalam-o-Alaikum! I am the **Sahulat AI Assistant**. I can help you with:\n• Finding verified providers & PKR pricing (Home Services, Health, Bills & Top-ups, Education)\n• Live booking status lookup (e.g., `SH-2026-0001` or "show my bookings")\n• Refund, cancellation, safety, and Sahulat Wallet policies\nAsk me anything in English or Urdu!'
      );
    }
  }

  return {
    reply: parts.join('\n\n'),
    sources: Array.from(new Set(sources))
  };
};

export const handleAiChat = async ({ message, language, conversationHistory = [], user = null }) => {
  const cleanMessage = String(message || '').trim();
  const lang = detectLanguage(cleanMessage, language);
  const faqText = await getPoliciesFaq();
  const context = await buildLiveContext({ message: cleanMessage, user });

  const systemPrompt = [
    'You are the Sahulat AI Assistant for a Pakistani everyday services super-app (Karachi).',
    `Respond strictly in ${lang === 'ur' ? 'Urdu (or polite Roman Urdu/Urdu script matching the user)' : 'clear concise English'}.`,
    'Ground every answer ONLY in the provided Sahulat policies and live database context. Never invent prices, tracking IDs, or policies.',
    '',
    '=== SAHULAT POLICIES & FAQ ===',
    faqText,
    '',
    '=== LIVE DATABASE CONTEXT ===',
    JSON.stringify({
      matchedServices: context.matchedServices.slice(0, 6),
      allCategoriesCount: context.allServices.length,
      recommendedProviders: context.recommendedProviders,
      bookingLookups: context.bookingLookups,
      userBookings: context.userActiveBookings
    })
  ].join('\n');

  let reply = null;
  let mode = 'deterministic-db';

  if (env.ai.openaiApiKey) {
    try {
      reply = await callOpenAI({ systemPrompt, conversationHistory, message: cleanMessage });
      if (reply) mode = 'openai';
    } catch {
      reply = null;
    }
  }

  if (!reply && env.ai.geminiApiKey) {
    try {
      reply = await callGemini({ systemPrompt, message: cleanMessage });
      if (reply) mode = 'gemini';
    } catch {
      reply = null;
    }
  }

  const deterministic = generateDeterministicReply({
    message: cleanMessage,
    lang,
    faqText,
    context,
    user
  });

  if (!reply) {
    reply = deterministic.reply;
    mode = 'deterministic-db';
  }

  const suggestions =
    lang === 'ur'
      ? ['میری بکنگز دکھائیں', 'DHA میں AC Repair پرووائیڈر بتائیں', 'منسوخی اور ریفرنڈ پالیسی کیا ہے؟']
      : ['Check booking SH-2026-0001', 'Find verified Electrician in DHA', 'What is the cancellation and refund policy?'];

  return {
    success: true,
    reply,
    language: lang,
    mode,
    sources: deterministic.sources,
    suggestions,
    matchedData: {
      services: context.matchedServices.slice(0, 5),
      providers: context.recommendedProviders,
      bookings: context.bookingLookups.length > 0 ? context.bookingLookups : context.userActiveBookings
    }
  };
};
