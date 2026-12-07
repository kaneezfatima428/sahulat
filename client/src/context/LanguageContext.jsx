import { createContext, useContext, useEffect, useState } from 'react';

const LanguageContext = createContext(null);

const TRANSLATIONS = {
  en: {
    brand: 'Sahulat',
    tagline: 'One App for Everyday Services',
    navServices: 'Services',
    navHowItWorks: 'How It Works',
    navTrack: 'Live Track',
    navBecomeProvider: 'Become a Provider',
    navLogin: 'Sign In',
    navRegister: 'Get Started',
    navDashboard: 'Dashboard',
    navAi: 'Sahulat AI',
    heroBadge: 'Karachi’s Everyday Super-App · Live Sync + Idempotent Wallet',
    heroTitle: 'Home Services, Health, Bills & Tutoring — Tracked Live.',
    heroSubtitle:
      'Book verified professionals across Karachi, pay safely with Sahulat Wallet (zero double-charges), and track every step from Request to Completion in real time.',
    quickFindPlaceholder: 'Search service (e.g. AC Repair, Plumber, GP, Quran Tutor)...',
    quickTrackPlaceholder: 'Enter tracking ID (e.g. SH-2026-0001)',
    trackNow: 'Track Live',
    exploreServices: 'Explore Catalog',
    bookNow: 'Book Now',
    verifiedOnly: 'Verified Only',
    verifiedBadge: 'Verified',
    pendingBadge: 'Pending Review',
    rejectedBadge: 'Rejected',
    walletBalance: 'Wallet',
    notifications: 'Notifications',
    unread: 'unread',
    markAllRead: 'Mark all read',
    noNotifications: 'No notifications yet.',
    logout: 'Sign Out',
    workspace: 'workspace',
    applicationRejected: 'Application rejected',
    pendingReview: 'Pending review',
    completeProfile: 'Complete your profile',
    profileTrusted: 'Your profile is trusted by customers',
    submitDocuments: 'Submit your documents to get verified',
    liveUpdatesOn: 'Live Sync (Auto-updating)',
    liveUpdatesOffline: 'Live Sync (Auto-updating)',
    needHelp: 'Need help?',
    backToSahulat: 'Back to Sahulat',
    restoringSession: 'Restoring your secure session…',
    closeMenu: 'Close menu',
    overview: 'Overview',
    myBookings: 'My Bookings',
    walletReceipts: 'Wallet & Receipts',
    jobQueue: 'Job Requests & Active',
    onboarding: 'Verification & Docs',
    availability: 'Availability & Slots',
    adminAnalytics: 'Analytics Overview',
    providerQueue: 'Provider Verification',
    marketplaceLedger: 'Bookings Ledger',
    faqTitle: 'Sahulat Policies & Help Centre',
    aiGreeting: 'Ask Sahulat AI in English or Urdu'
  },
  ur: {
    brand: 'سہولت',
    tagline: 'روزمرہ سروسز کے لیے ایک سپر ایپ',
    navServices: 'سروسز',
    navHowItWorks: 'طریقہ کار',
    navTrack: 'لائیو ٹریکنگ',
    navBecomeProvider: 'پرووائیڈر بنیں',
    navLogin: 'لاگ ان',
    navRegister: 'رجسٹر کریں',
    navDashboard: 'ڈیش بورڈ',
    navAi: 'سہولت AI',
    heroBadge: 'کراچی کی سپر ایپ · لائیو اپ ڈیٹس اور محفوظ والٹ',
    heroTitle: 'گھریلو سروسز، صحت، بلز اور ٹیوشن — لائیو ٹریکنگ کے ساتھ۔',
    heroSubtitle:
      'کراچی بھر میں تصدیق شدہ ماہرین بُک کریں، سہولت والٹ سے محفوظ ادائیگی کریں (بغیر ڈبل چارج)، اور ہر مرحلہ لائیو دیکھیں۔',
    quickFindPlaceholder: 'سروس تلاش کریں (مثلاً AC Repair، پلمبر، ڈاکٹر، ٹیوٹر)...',
    quickTrackPlaceholder: 'ٹریکنگ نمبر درج کریں (SH-2026-0001)',
    trackNow: 'لائیو ٹریک کریں',
    exploreServices: 'تمام سروسز دیکھیں',
    bookNow: 'ابھی بُک کریں',
    verifiedOnly: 'صرف تصدیق شدہ',
    verifiedBadge: 'تصدیق شدہ',
    pendingBadge: 'زیرِ جائزہ',
    rejectedBadge: 'مسترد',
    walletBalance: 'والٹ',
    notifications: 'اطلاعات',
    unread: 'غیر پڑھی ہوئی',
    markAllRead: 'سب پڑھا ہوا نشان زد کریں',
    noNotifications: 'ابھی کوئی اطلاع نہیں ہے۔',
    logout: 'لاگ آؤٹ',
    workspace: 'ورک اسپیس',
    applicationRejected: 'درخواست مسترد',
    pendingReview: 'زیرِ جائزہ',
    completeProfile: 'اپنا پروفائل مکمل کریں',
    profileTrusted: 'صارفین آپ کے پروفائل پر اعتماد کرتے ہیں',
    submitDocuments: 'تصدیق کے لیے دستاویزات جمع کریں',
    liveUpdatesOn: 'لائیو اپ ڈیٹس آن',
    liveUpdatesOffline: 'لائیو اپ ڈیٹس آف لائن',
    needHelp: 'مدد چاہیے؟',
    backToSahulat: 'سہولت پر واپس جائیں',
    restoringSession: 'محفوظ سیشن بحال ہو رہا ہے…',
    closeMenu: 'مینو بند کریں',
    overview: 'جائزہ',
    myBookings: 'میری بکنگز',
    walletReceipts: 'والٹ اور رسیدیں',
    jobQueue: 'نئی اور جاری جابز',
    onboarding: 'تصدیق اور دستاویزات',
    availability: 'دستیاب اوقات',
    adminAnalytics: 'ایڈمن تجزیات',
    providerQueue: 'پرووائیڈر تصدیق',
    marketplaceLedger: 'تمام بکنگز ریکارڈ',
    faqTitle: 'سہولت پالیسیاں اور ہیلپ سینٹر',
    aiGreeting: 'سہولت AI سے اردو یا انگریزی میں پوچھیں'
  }
};

export const LanguageProvider = ({ children }) => {
  const [lang, setLang] = useState(() => localStorage.getItem('sahulat_lang') || 'en');

  useEffect(() => {
    localStorage.setItem('sahulat_lang', lang);
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ur' ? 'rtl' : 'ltr';
  }, [lang]);

  const toggleLanguage = () => setLang((prev) => (prev === 'en' ? 'ur' : 'en'));
  const t = (key) => TRANSLATIONS[lang]?.[key] || TRANSLATIONS.en[key] || key;

  return (
    <LanguageContext.Provider value={{ lang, setLang, toggleLanguage, isRtl: lang === 'ur', t }}>
      {children}
    </LanguageContext.Provider>
  );
};

export const useLanguage = () => {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error('useLanguage must be used within LanguageProvider');
  return ctx;
};
