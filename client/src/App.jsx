import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { BrowserRouter, Link, Navigate, Outlet, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import {
  Activity, ArrowDownLeft, ArrowRight, ArrowUpRight, BadgeCheck, Bell, BookOpen,
  BriefcaseBusiness, CalendarDays, Check, CheckCircle2, ChevronDown, ChevronRight,
  CircleDollarSign, CircleHelp, Clock3, CreditCard, Download, FileCheck2, FileText,
  Filter, Globe2, GraduationCap, HeartPulse, Home, LayoutDashboard, ListChecks,
  LoaderCircle, LogOut, MapPin, Menu, MessageCircle, Plus, Printer, Search, Send,
  ShieldCheck, SlidersHorizontal, Sparkles, Star, TrendingUp, UploadCloud, UserRound,
  UsersRound, Wallet, Wrench, X, Zap
} from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import api from './api/axios.js'
import { AuthProvider, useAuth } from './context/AuthContext.jsx'
import { LanguageProvider, useLanguage } from './context/LanguageContext.jsx'
import { NotificationProvider, useNotifications } from './context/NotificationContext.jsx'
import usePolling from './hooks/usePolling.js'
import { BOOKING_STEPS, KARACHI_AREAS, SERVICE_CATEGORIES, STATUS_META, formatDateTime, formatPKR, getErrorMessage } from './utils/formatters.js'
import { confirmAction, promptInput, toastError, toastSuccess } from './utils/sweetAlert.js'

const tr = (lang, en, ur) => lang === 'ur' ? ur : en
const cx = (...classes) => classes.filter(Boolean).join(' ')
const serviceFallback = [
  { serviceId: 'S001', category: 'Home Services', serviceName: 'AC Repair', minPricePkr: 2500, maxPricePkr: 6000 },
  { serviceId: 'S002', category: 'Home Services', serviceName: 'Electrician', minPricePkr: 800, maxPricePkr: 3000 },
  { serviceId: 'S003', category: 'Home Services', serviceName: 'Plumber', minPricePkr: 700, maxPricePkr: 2800 },
  { serviceId: 'S004', category: 'Home Services', serviceName: 'Deep Cleaning', minPricePkr: 3000, maxPricePkr: 9000 },
  { serviceId: 'S007', category: 'Health', serviceName: 'GP Consultation', minPricePkr: 1000, maxPricePkr: 2500 },
  { serviceId: 'S009', category: 'Health', serviceName: 'Physiotherapy Session', minPricePkr: 2000, maxPricePkr: 4500 },
  { serviceId: 'S011', category: 'Bills & Top-ups', serviceName: 'Electricity Bill', minPricePkr: 2000, maxPricePkr: 25000 },
  { serviceId: 'S016', category: 'Education', serviceName: 'Quran Tutor', minPricePkr: 2500, maxPricePkr: 8000 },
  { serviceId: 'S017', category: 'Education', serviceName: 'Coding Class', minPricePkr: 4000, maxPricePkr: 15000 }
]

const categoryIcon = (category) => ({
  'Home Services': Wrench,
  Health: HeartPulse,
  'Bills & Top-ups': Zap,
  Education: GraduationCap
}[category] || Home)

const categoryLabel = (category, lang) => lang === 'ur'
  ? ({ 'Home Services': 'گھریلو سروسز', Health: 'صحت', 'Bills & Top-ups': 'بلز اور ٹاپ اپ', Education: 'تعلیم' }[category] || category)
  : category

const roleHome = (role) => ({
  Customer: '/customer/dashboard',
  Provider: '/provider/dashboard',
  Admin: '/admin/dashboard'
}[role] || '/')

function PageIntro({ eyebrow, title, description, action }) {
  return <div className="page-intro"><div><div className="eyebrow">{eyebrow}</div><h1>{title}</h1>{description && <p>{description}</p>}</div>{action}</div>
}

function Button({ children, variant = 'primary', className = '', ...props }) {
  return <button className={cx('button', `button-${variant}`, className)} {...props}>{children}</button>
}

function Card({ children, className = '' }) {
  return <section className={cx('surface-card', className)}>{children}</section>
}

function StatusBadge({ status }) {
  const { lang } = useLanguage()
  const meta = STATUS_META[status] || STATUS_META.Requested
  return <span className={cx('status-badge', meta.badge)}><i className={meta.dot} />{lang === 'ur' ? meta.ur : status}</span>
}

function Verified({ verified = true }) {
  const { lang } = useLanguage()
  return verified
    ? <span className="verified-tag"><BadgeCheck size={14} />{tr(lang, 'Verified', 'تصدیق شدہ')}</span>
    : <span className="pending-tag"><Clock3 size={13} />{tr(lang, 'Pending review', 'زیرِ جائزہ')}</span>
}

function Loading({ label = 'Loading…' }) {
  return <div className="loading-state"><LoaderCircle className="spin" size={22} />{label}</div>
}

function EmptyState({ icon: Icon = CircleHelp, title, text, action }) {
  return <div className="empty-state"><div className="empty-icon"><Icon size={22} /></div><h3>{title}</h3><p>{text}</p>{action}</div>
}

function AppProviders({ children }) {
  return <AuthProvider><LanguageProvider><NotificationProvider>{children}</NotificationProvider></LanguageProvider></AuthProvider>
}

export default function App() {
  return <BrowserRouter><AppProviders><AppFrame /></AppProviders></BrowserRouter>
}

function AppFrame() {
  const { pathname } = useLocation()
  const portal = pathname.startsWith('/customer') || pathname.startsWith('/provider') || pathname.startsWith('/admin')
  return <div className="app-shell"><TopNav portal={portal} /><Routes>
    <Route path="/" element={<HomePage />} />
    <Route path="/services" element={<ServicesPage />} />
    <Route path="/track" element={<TrackPage />} />
    <Route path="/track/:trackingNumber" element={<TrackPage />} />
    <Route path="/login" element={<AuthPage mode="login" />} />
    <Route path="/register" element={<AuthPage mode="register" />} />
    <Route element={<ProtectedRoute role="Customer" />}><Route path="/customer" element={<PortalLayout role="Customer" />}>
      <Route index element={<Navigate to="dashboard" replace />} />
      <Route path="dashboard" element={<CustomerDashboard />} />
      <Route path="bookings" element={<CustomerBookings />} />
      <Route path="bookings/:id" element={<BookingDetail />} />
      <Route path="wallet" element={<WalletPage />} />
    </Route></Route>
    <Route element={<ProtectedRoute role="Provider" />}><Route path="/provider" element={<PortalLayout role="Provider" />}>
      <Route index element={<Navigate to="dashboard" replace />} />
      <Route path="dashboard" element={<ProviderDashboard />} />
      <Route path="jobs" element={<ProviderJobs />} />
      <Route path="onboarding" element={<ProviderOnboarding />} />
      <Route path="availability" element={<ProviderAvailabilityPage />} />
    </Route></Route>
    <Route element={<ProtectedRoute role="Admin" />}><Route path="/admin" element={<PortalLayout role="Admin" />}>
      <Route index element={<Navigate to="dashboard" replace />} />
      <Route path="dashboard" element={<AdminDashboard />} />
      <Route path="providers" element={<AdminProviders />} />
      <Route path="bookings" element={<AdminBookings />} />
    </Route></Route>
    <Route path="*" element={<NotFound />} />
  </Routes><AssistantWidget /><SiteFooter /></div>
}

function TopNav({ portal }) {
  const { t, lang, toggleLanguage } = useLanguage()
  const { user, wallet, isAuthenticated, logout, getDashboardPath } = useAuth()
  const { unreadCount } = useNotifications()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [notificationOpen, setNotificationOpen] = useState(false)
  const navigate = useNavigate()
  const location = useLocation()
  const publicLinks = [
    { href: '/services', label: t('navServices') },
    { href: '/#how-it-works', label: t('navHowItWorks') },
    { href: '/track', label: t('navTrack') },
    { href: '/register?role=Provider', label: t('navBecomeProvider') }
  ]
  const signOut = async () => { await logout(); navigate('/') }
  return <>
    <header className={cx('topbar', portal && 'topbar-portal')}>
      <Link to="/" className="brand-lockup" aria-label="Sahulat home"><span className="brand-mark"><Home size={18} /></span><span><b>{t('brand')}</b><small>EVERYDAY, EASIER</small></span></Link>
      {!portal && <nav className={cx('main-nav', mobileOpen && 'main-nav-open')}>{publicLinks.map((item) => item.href.startsWith('/#') ? <a key={item.href} href={item.href}>{item.label}</a> : <Link key={item.href} to={item.href} onClick={() => setMobileOpen(false)}>{item.label}</Link>)}</nav>}
      <div className="topbar-actions">
        <button className="language-toggle" onClick={toggleLanguage} aria-label="Toggle language"><Globe2 size={15} />{lang === 'en' ? 'اردو' : 'EN'}</button>
        {!portal && <button className="nav-ai-button" onClick={() => window.dispatchEvent(new Event('sahulat:open-assistant'))}><Sparkles size={15} />{t('navAi')}</button>}
        {isAuthenticated ? <>
          {portal && user.role === 'Customer' && <button className="wallet-pill" onClick={() => navigate('/customer/wallet')}><Wallet size={15} /><span>{formatPKR(wallet.balance || 0)}</span></button>}
          {portal && <div className="notification-wrap"><button className="icon-button" aria-label={t('notifications')} onClick={() => setNotificationOpen((open) => !open)}><Bell size={18} />{unreadCount > 0 && <span className="notification-count">{unreadCount > 9 ? '9+' : unreadCount}</span>}</button>{notificationOpen && <NotificationPopover onClose={() => setNotificationOpen(false)} />}</div>}
          <button className="user-chip" onClick={() => navigate(getDashboardPath())}><span className="avatar">{(user?.name || 'S').slice(0, 1).toUpperCase()}</span><span className="user-chip-name">{user?.name?.split(' ')[0]}</span></button>
          <button className="icon-button signout" title={t('logout')} onClick={signOut}><LogOut size={17} /></button>
        </> : <><Link className="nav-login" to="/login">{t('navLogin')}</Link><Link className="button button-primary nav-cta" to="/register">{t('navRegister')}<ArrowRight size={15} /></Link></>}
        {!portal && <button className="menu-toggle icon-button" onClick={() => setMobileOpen((open) => !open)} aria-label={tr(lang, mobileOpen ? 'Close menu' : 'Open menu', mobileOpen ? 'مینو بند کریں' : 'مینو کھولیں')}>{mobileOpen ? <X size={20} /> : <Menu size={20} />}</button>}
      </div>
    </header>
    <div className="topbar-spacer" />
    {location.hash === '#how-it-works' && null}
  </>
}

function NotificationPopover({ onClose }) {
  const { notifications, unreadCount, refresh, markAsRead, markAllAsRead } = useNotifications()
  const { t, lang } = useLanguage()
  return <div className="notification-popover"><div className="popover-heading"><div><b>{t('notifications')}</b><small>{unreadCount} {t('unread')}</small></div><button className="text-button" onClick={refresh}>Refresh</button><button className="text-button" onClick={() => markAllAsRead()}>{t('markAllRead')}</button><button className="bare-icon" onClick={onClose} aria-label={tr(lang, 'Close menu', 'مینو بند کریں')}><X size={17} /></button></div><div className="notification-list">{notifications.length ? notifications.slice(0, 8).map((notification) => <button key={notification._id} className={cx('notification-item', !notification.isRead && 'notification-unread')} onClick={() => { markAsRead(notification._id); onClose() }}><span className="notification-dot"><Bell size={14} /></span><span><b>{notification.title}</b><small>{notification.message}</small><time>{formatDateTime(notification.createdAt)}</time></span></button>) : <div className="notification-empty">{t('noNotifications')}</div>}</div><div className="sync-status-pill">Live Sync (Auto-updating)</div></div>
}

const roleNavigation = {
  Customer: [
    { to: '/customer/dashboard', key: 'overview', icon: LayoutDashboard },
    { to: '/customer/bookings', key: 'myBookings', icon: ListChecks },
    { to: '/customer/wallet', key: 'walletReceipts', icon: Wallet }
  ],
  Provider: [
    { to: '/provider/dashboard', key: 'overview', icon: LayoutDashboard },
    { to: '/provider/jobs', key: 'jobQueue', icon: BriefcaseBusiness },
    { to: '/provider/onboarding', key: 'onboarding', icon: FileCheck2 },
    { to: '/provider/availability', key: 'availability', icon: CalendarDays }
  ],
  Admin: [
    { to: '/admin/dashboard', key: 'adminAnalytics', icon: LayoutDashboard },
    { to: '/admin/providers', key: 'providerQueue', icon: ShieldCheck },
    { to: '/admin/bookings', key: 'marketplaceLedger', icon: ListChecks }
  ]
}

function PortalLayout({ role }) {
  const { t, lang } = useLanguage()
  const { user, wallet, providerProfile } = useAuth()
  const location = useLocation()
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const status = providerProfile?.verificationStatus || 'unverified'
  return <div className={cx('portal-frame', `portal-${role.toLowerCase()}`)}>
    <button className="mobile-sidebar-trigger icon-button" onClick={() => setSidebarOpen((open) => !open)} aria-label={tr(lang, 'Open menu', 'مینو کھولیں')}><Menu size={20} /></button>
    {sidebarOpen && <button aria-label={t('closeMenu')} className="sidebar-backdrop" onClick={() => setSidebarOpen(false)} />}
    <aside className={cx('sidebar', sidebarOpen && 'sidebar-open')}><div className="sidebar-top"><span className="sidebar-kicker">{tr(lang, role, role === 'Customer' ? 'صارف' : role === 'Provider' ? 'پرووائیڈر' : 'ایڈمن')} {t('workspace')}</span><div className="sidebar-user"><span className="avatar avatar-large">{(user?.name || 'S').slice(0, 1).toUpperCase()}</span><span><b>{user?.name}</b><small>{user?.email}</small></span></div></div>
      {role === 'Provider' && <div className={cx('verification-banner', status)}><span className="verification-icon">{status === 'verified' ? <BadgeCheck size={17} /> : <Clock3 size={17} />}</span><span><b>{status === 'verified' ? tr(lang, 'Verified provider', 'تصدیق شدہ پرووائیڈر') : status === 'rejected' ? t('applicationRejected') : status === 'pending' ? t('pendingReview') : t('completeProfile')}</b><small>{providerProfile?.rejectionReason || (status === 'verified' ? t('profileTrusted') : t('submitDocuments'))}</small></span></div>}
      <div className="side-label">WORKSPACE</div><nav className="sidebar-nav">{roleNavigation[role].map(({ to, key, icon: Icon }) => <Link key={to} to={to} onClick={() => setSidebarOpen(false)} className={cx('sidebar-link', location.pathname === to && 'sidebar-link-active')}><Icon size={17} /><span>{t(key)}</span><ChevronRight size={14} className="side-chevron" /></Link>)}</nav>
      <div className="sidebar-bottom"><div className="connection-indicator"><i className="connected" /><span>Live Sync (Auto-updating)</span></div><div className="sidebar-help"><CircleHelp size={17} /><span>{t('needHelp')}</span><MessageCircle size={15} /></div><Link className="sidebar-home" to="/"><ArrowDownLeft size={15} />{t('backToSahulat')}</Link></div>
    </aside>
    <main className="portal-main"><div className="portal-topline"><span>{tr(lang, `Good ${new Date().getHours() < 12 ? 'morning' : 'day'}`, `خوش آمدید`)}{user?.name ? `, ${user.name.split(' ')[0]}` : ''}</span><span className="portal-date"><CalendarDays size={14} />{new Date().toLocaleDateString(lang === 'ur' ? 'ur-PK' : 'en-PK', { weekday: 'long', month: 'short', day: 'numeric' })}</span></div><Outlet /></main>
  </div>
}

function ProtectedRoute({ role }) {
  const { isAuthenticated, user, loading } = useAuth()
  const { t } = useLanguage()
  const location = useLocation()
  if (loading) return <Loading label={t('restoringSession')} />
  if (!isAuthenticated) return <Navigate to="/login" state={{ from: location }} replace />
  if (user?.role !== role) return <Navigate to={roleHome(user?.role)} replace />
  return <Outlet />
}

function SiteFooter() {
  const { t } = useLanguage()
  const location = useLocation()
  if (location.pathname.startsWith('/customer') || location.pathname.startsWith('/provider') || location.pathname.startsWith('/admin')) return null
  return <footer className="site-footer"><div className="footer-inner"><Link to="/" className="brand-lockup"><span className="brand-mark"><Home size={17} /></span><span><b>{t('brand')}</b><small>EVERYDAY, EASIER</small></span></Link><p>{t('tagline')}</p><div className="footer-links"><Link to="/services">{t('navServices')}</Link><Link to="/track">{t('navTrack')}</Link><Link to="/register?role=Provider">{t('navBecomeProvider')}</Link><a href="#policies">{t('faqTitle')}</a></div><span className="footer-copy">© 2026 Sahulat · Made for Karachi</span></div></footer>
}

function HomePage() {
  const { t, lang } = useLanguage()
  const { isAuthenticated, user } = useAuth()
  const [services, setServices] = useState(serviceFallback)
  const [faqOpen, setFaqOpen] = useState(0)
  const [trackCode, setTrackCode] = useState('')
  const [search, setSearch] = useState('')
  const [area, setArea] = useState('DHA')
  const navigate = useNavigate()
  useEffect(() => { api.get('/api/services').then(({ data }) => { if (data.services?.length) setServices(data.services) }).catch(() => {}) }, [])
  const topServices = services.slice(0, 4)
  const faq = [
    ['How do refunds work?', 'A full refund is available if your provider does not arrive within 60 minutes of the booked slot. Support can review a partial refund of up to 50% for incomplete work within 48 hours. Completed and rated bookings are not refundable after 7 days. Refunds return to the original method in 3–5 working days for Raast or wallets, or up to 7 days for cards.'],
    ['Can I cancel or reschedule?', 'Free cancellation or rescheduling is available up to 2 hours before your slot. Late cancellation is PKR 200 for home services; health and education bookings have no late cancellation fee.'],
    ['How does pricing work?', 'The catalog shows a price range. Your provider confirms the final quote before starting, and must not charge above that confirmed amount.'],
    ['Which payment methods are accepted?', 'Sahulat Wallet, Raast, JazzCash, Easypaisa, debit or credit card, and cash on service are accepted. Wallet checkout uses idempotency protection against duplicate charges.'],
    ['How are providers verified?', 'Providers marked Verified have passed ID checks. You can request a female provider for home visits where one is available.'],
    ['When can I get support?', 'Sahulat AI is available 24/7. Human support is available from 9am–9pm, and urgent safety issues are escalated immediately.']
  ]
  const localizedFaq = lang === 'ur' ? [
    ['رقم کی واپسی کیسے ہوتی ہے؟', 'اگر پرووائیڈر بک کیے گئے وقت کے 60 منٹ کے اندر نہ پہنچے تو مکمل رقم واپس مل سکتی ہے۔ نامکمل کام پر سپورٹ 48 گھنٹوں میں 50٪ تک جزوی واپسی کا جائزہ لے سکتی ہے۔ مکمل اور ریویو شدہ بکنگ کی 7 دن کے بعد واپسی نہیں ہوتی۔ رقم اصل طریقۂ ادائیگی پر واپس کی جاتی ہے۔'],
    ['کیا میں بکنگ منسوخ یا دوبارہ شیڈول کر سکتا ہوں؟', 'وقت سے 2 گھنٹے پہلے تک منسوخی یا دوبارہ شیڈول مفت ہے۔ ہوم سروسز کے لیے دیر سے منسوخی کی فیس 200 روپے ہے؛ صحت اور تعلیم کی سروسز پر یہ فیس نہیں۔'],
    ['قیمت کیسے طے ہوتی ہے؟', 'کیٹلاگ میں قیمت کی حد دکھائی جاتی ہے۔ کام شروع کرنے سے پہلے پرووائیڈر حتمی قیمت بتاتا ہے اور اس سے زیادہ وصول نہیں کر سکتا۔'],
    ['ادائیگی کے کون سے طریقے دستیاب ہیں؟', 'سہولت والٹ، راسٹ، جاز کیش، ایزی پیسہ، ڈیبٹ یا کریڈٹ کارڈ اور سروس کے بعد نقد ادائیگی دستیاب ہیں۔ والٹ ادائیگی میں ڈبل چارج سے بچاؤ شامل ہے۔'],
    ['پرووائیڈرز کی تصدیق کیسے ہوتی ہے؟', 'تصدیق شدہ پرووائیڈرز کے شناختی کاغذات چیک کیے گئے ہیں۔ جہاں دستیاب ہو، گھر کی سروس کے لیے خاتون پرووائیڈر کی درخواست کی جا سکتی ہے۔'],
    ['سپورٹ کب دستیاب ہے؟', 'سہولت AI چوبیس گھنٹے دستیاب ہے۔ انسانی سپورٹ صبح 9 سے رات 9 بجے تک دستیاب ہے اور فوری حفاظتی مسائل فوراً آگے بھیجے جاتے ہیں۔']
  ] : faq
  const goTrack = (event) => { event.preventDefault(); if (trackCode.trim()) navigate(`/track/${encodeURIComponent(trackCode.trim().toUpperCase())}`) }
  const findServices = (event) => { event.preventDefault(); navigate(`/services?search=${encodeURIComponent(search)}&area=${encodeURIComponent(area)}`) }
  return <main className="public-main">
    <section className="hero-section"><div className="hero-orb hero-orb-one" /><div className="hero-orb hero-orb-two" />
      <div className="hero-content"><div className="hero-copy"><div className="hero-kicker"><span className="live-dot" />{t('heroBadge')}</div><h1>{t('heroTitle')}</h1><p className="hero-description">{t('heroSubtitle')}</p><form className="quick-finder" onSubmit={findServices}><Search size={19} /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t('quickFindPlaceholder')} /><span className="finder-divider" /><MapPin size={17} /><select value={area} onChange={(e) => setArea(e.target.value)} aria-label={tr(lang, 'Area', 'علاقہ')}>{KARACHI_AREAS.slice(0, 8).map((a) => <option key={a}>{a}</option>)}</select><button aria-label={tr(lang, 'Search services', 'سروسز تلاش کریں')}><ArrowRight size={18} /></button></form>
        <div className="hero-ctas"><Link className="button button-primary" to="/services">{t('exploreServices')}<ArrowRight size={16} /></Link><Link className="button button-quiet" to={isAuthenticated ? roleHome(user?.role) : '/register?role=Provider'}>{isAuthenticated ? t('navDashboard') : t('navBecomeProvider')}<ArrowUpRight size={15} /></Link></div>
        <div className="hero-trust"><div className="avatar-stack"><span>AK</span><span>BM</span><span>SH</span><span>+</span></div><div><div className="rating-stars">★★★★★ <b>4.9</b></div><small>{tr(lang, 'Trusted by Karachi neighbourhoods', 'کراچی کے محلّوں کا اعتماد')}</small></div><span className="trust-divider" /><span className="verified-tag"><ShieldCheck size={14} />{tr(lang, 'Verified pros', 'تصدیق شدہ ماہرین')}</span></div>
      </div><div className="hero-visual"><div className="hero-grid-pattern" /><div className="hero-image-wrap"><div className="hero-map-lines" /><span className="hero-map-point point-one"><MapPin size={14} /></span><span className="hero-map-point point-two"><MapPin size={13} /></span><div className="hero-person-card"><div className="hero-person-art"><div className="person-halo" /><div className="person-portrait"><UserRound size={56} strokeWidth={1.4} /></div><span className="person-sparkle"><Sparkles size={13} /></span></div><div className="hero-provider-caption"><span><b>Bilal Ahmed</b><small>{tr(lang, 'Home service professional', 'گھریلو سروس پروفیشنل')}</small></span><Verified /></div><div className="hero-provider-meta"><span><Star size={12} fill="currentColor" />4.9 <small>({tr(lang, '128 reviews', '128 ریویوز')})</small></span><span><MapPin size={12} />DHA · Clifton</span></div><div className="hero-service-chip"><Wrench size={13} />{tr(lang, 'AC repair & home services', 'اے سی مرمت اور گھریلو سروسز')}</div></div><div className="hero-orbit-chip orbit-chip-top"><span><ShieldCheck size={15} /></span><b>{tr(lang, 'Verified', 'تصدیق شدہ')}<br /><small>{tr(lang, 'identity checked', 'شناخت کی تصدیق شدہ')}</small></b></div><div className="hero-orbit-chip orbit-chip-bottom"><span><Clock3 size={15} /></span><b>{tr(lang, 'On time', 'وقت پر')}<br /><small>{tr(lang, 'service promise', 'سروس کا وعدہ')}</small></b></div></div><div className="floating-live-card"><div className="live-card-head"><span className="live-dot" />{tr(lang, 'LIVE BOOKING', 'لائیو بکنگ')} <span className="tracking-id">SH-2026-0001</span></div><div className="live-progress"><div className="progress-line"><i /></div>{BOOKING_STEPS.map((step, index) => <div key={step} className={cx('progress-step', index < 3 && 'is-done', index === 3 && 'is-current')}><span>{index < 3 ? <Check size={11} /> : index + 1}</span><small>{lang === 'ur' ? STATUS_META[step]?.ur || step : step}</small></div>)}</div><div className="live-card-footer"><span><span className="mini-avatar">BA</span> {tr(lang, 'Bilal is on the way', 'بلال راستے میں ہیں')}</span><span className="arriving-tag"><Clock3 size={12} />{tr(lang, '12 min', '12 منٹ')}</span></div></div><div className="floating-shield"><ShieldCheck size={20} /><span><b>{tr(lang, 'Verified', 'تصدیق شدہ')}</b><small>{tr(lang, 'Identity checked', 'شناخت کی تصدیق شدہ')}</small></span></div></div></div>
      <form className="track-quick" onSubmit={goTrack}><span className="track-quick-icon"><Activity size={17} /></span><span><b>{tr(lang, 'Already booked?', 'پہلے سے بکنگ ہے؟')}</b><small>{tr(lang, 'Follow your service in real time', 'اپنی سروس کو لائیو دیکھیں')}</small></span><input aria-label="Tracking code" placeholder={t('quickTrackPlaceholder')} value={trackCode} onChange={(e) => setTrackCode(e.target.value)} /><button className="button button-outline">{t('trackNow')}<ArrowRight size={15} /></button></form>
    </section>
    <section className="section-block categories-section"><div className="section-heading"><div><div className="eyebrow">{tr(lang, 'YOUR DAY, MADE EASIER', 'آپ کا دن، مزید آسان')}</div><h2>{tr(lang, 'One app. All the everyday things.', 'روزمرہ کی ہر ضرورت، ایک ہی ایپ میں۔')}</h2><p>{tr(lang, 'Reliable services, thoughtfully brought together.', 'قابلِ اعتماد سروسز، سب ایک جگہ۔')}</p></div><Link className="inline-link" to="/services">{tr(lang, 'Explore all services', 'تمام سروسز دیکھیں')} <ArrowRight size={15} /></Link></div><div className="category-grid">{SERVICE_CATEGORIES.map((category, index) => { const Icon = categoryIcon(category); const service = services.find((s) => s.category === category); const names = { 'Home Services': 'Home Services', Health: 'Health & wellness', 'Bills & Top-ups': 'Bills & utilities', Education: 'Learning & tutoring' }; const urNames = { 'Home Services': 'گھریلو سروسز', Health: 'صحت اور تندرستی', 'Bills & Top-ups': 'بلز اور یوٹیلٹیز', Education: 'تعلیم اور ٹیوشن' }; const sub = { 'Home Services': 'Repairs, cleaning & more', Health: 'Care that comes to you', 'Bills & Top-ups': 'Easy, secure payments', Education: 'Grow from home' }; const urSub = { 'Home Services': 'مرمت، صفائی اور مزید', Health: 'آپ کے گھر پر نگہداشت', 'Bills & Top-ups': 'آسان اور محفوظ ادائیگی', Education: 'گھر بیٹھے سیکھیں' }; return <Link key={category} to={`/services?category=${encodeURIComponent(category)}`} className={cx('category-card', `category-card-${index + 1}`)}><span className="category-icon"><Icon size={21} /></span><span className="category-content"><b>{lang === 'ur' ? urNames[category] : names[category]}</b><small>{lang === 'ur' ? urSub[category] : sub[category]}</small><span className="category-start">{tr(lang, 'From', 'سے')} {formatPKR(service?.minPricePkr || 700)}</span></span><ArrowUpRight className="category-arrow" size={16} /></Link> })}</div></section>
    <section className="section-block how-section" id="how-it-works"><div className="section-heading centered"><div className="eyebrow">{tr(lang, 'SIMPLE BY DESIGN', 'آسان طریقۂ کار')}</div><h2>{tr(lang, 'Help is just a few taps away.', 'چند قدم میں مدد حاصل کریں۔')}</h2><p>{tr(lang, 'From finding a pro to a safe, simple payment.', 'ماہر تلاش کرنے سے محفوظ ادائیگی تک۔')}</p></div><div className="how-grid">{[{ n: '01', icon: Search, title: tr(lang, 'Find your service', 'اپنی سروس تلاش کریں'), body: tr(lang, 'Browse trusted services and providers in your Karachi neighbourhood.', 'کراچی میں قابلِ اعتماد سروسز اور پرووائیڈرز دیکھیں۔') }, { n: '02', icon: CalendarDays, title: tr(lang, 'Book with confidence', 'اعتماد سے بک کریں'), body: tr(lang, 'Choose a convenient time and see your booking details upfront.', 'اپنے لیے مناسب وقت منتخب کریں اور تفصیل پہلے دیکھیں۔') }, { n: '03', icon: Activity, title: tr(lang, 'Track it live', 'لائیو ٹریک کریں'), body: tr(lang, 'Follow every update—from request accepted to job completed.', 'درخواست سے کام مکمل ہونے تک ہر اپ ڈیٹ دیکھیں۔') }, { n: '04', icon: Wallet, title: tr(lang, 'Pay securely', 'محفوظ ادائیگی'), body: tr(lang, 'Settle up through Sahulat Wallet, with built-in double-charge protection.', 'ڈبل چارج سے تحفظ کے ساتھ سہولت والٹ سے ادائیگی کریں۔') }].map(({ n, icon: Icon, title, body }) => <article className="how-card" key={n}><span className="how-number">{n}</span><div className="how-icon"><Icon size={20} /></div><h3>{title}</h3><p>{body}</p></article>)}</div></section>
    <section className="trust-section"><div className="trust-section-inner"><div className="trust-copy"><div className="eyebrow">{tr(lang, 'BUILT AROUND YOUR TRUST', 'آپ کے اعتماد کے لیے بنایا گیا')}</div><h2>{tr(lang, 'Good service starts with peace of mind.', 'اچھی سروس کا آغاز اطمینان سے ہوتا ہے۔')}</h2><p>{tr(lang, 'From verified professionals to secure payments, every part of Sahulat is designed to make everyday services feel easy and dependable.', 'تصدیق شدہ پروفیشنلز سے محفوظ ادائیگی تک، سہولت روزمرہ سروسز کو آسان اور قابلِ اعتماد بناتا ہے۔')}</p><Link className="inline-link" to="/services">{tr(lang, 'Meet your local providers', 'اپنے علاقے کے پرووائیڈرز دیکھیں')} <ArrowRight size={15} /></Link></div><div className="trust-points">{[{ icon: BadgeCheck, title: tr(lang, 'Verified providers', 'تصدیق شدہ پرووائیڈرز'), text: tr(lang, 'Identity and documents reviewed before the verified badge.', 'بیج سے پہلے شناخت اور دستاویزات کی جانچ۔') }, { icon: ShieldCheck, title: tr(lang, 'No duplicate payments', 'ڈبل ادائیگی سے تحفظ'), text: tr(lang, 'Idempotent wallet payments protect every checkout.', 'والٹ کی ادائیگی میں ڈبل چارج سے تحفظ۔') }, { icon: Activity, title: tr(lang, 'Live status updates', 'لائیو اسٹیٹس اپ ڈیٹس'), text: tr(lang, 'Booking progress updates automatically as you use Sahulat.', 'سہولت استعمال کرتے ہوئے بکنگ کی پیش رفت خودکار اپ ڈیٹ ہوتی ہے۔') }, { icon: MessageCircle, title: tr(lang, 'Help in your language', 'اپنی زبان میں مدد'), text: tr(lang, 'Get answers in English or Urdu, anytime with Sahulat AI.', 'سہولت AI سے انگریزی یا اردو میں مدد حاصل کریں۔') }].map(({ icon: Icon, title, text }) => <div className="trust-point" key={title}><span><Icon size={19} /></span><div><b>{title}</b><small>{text}</small></div><CheckCircle2 size={17} className="trust-check" /></div>)}</div></div></section>
    <section className="section-block faq-section" id="policies"><div className="section-heading"><div><div className="eyebrow">{tr(lang, 'HERE TO HELP', 'آپ کی مدد کے لیے')}</div><h2>{tr(lang, 'Good to know.', 'ضروری معلومات')}</h2><p>{tr(lang, 'Clear answers to common questions about using Sahulat.', 'سہولت کے استعمال سے متعلق عام سوالات کے جواب۔')}</p></div><CircleHelp size={29} className="faq-heading-icon" /></div><div className="faq-list">{localizedFaq.map(([question, answer], i) => <div className={cx('faq-item', faqOpen === i && 'faq-item-open')} key={question}><button onClick={() => setFaqOpen(faqOpen === i ? -1 : i)}><span>{question}</span><ChevronDown size={18} /></button>{faqOpen === i && <p>{answer}</p>}</div>)}</div><p className="policy-source">{tr(lang, 'Policy summary from Sahulat Help Centre', 'سہولت ہیلپ سینٹر کی پالیسی کا خلاصہ')} · <Link to="/services">{tr(lang, 'Explore services', 'سروسز دیکھیں')}</Link></p></section>
    <section className="bottom-cta"><div><span className="bottom-cta-icon"><Sparkles size={20} /></span><div><b>{tr(lang, 'Make room for what matters.', 'اپنے اہم کاموں کے لیے وقت نکالیں۔')}</b><small>{tr(lang, 'Get the little things done—with Sahulat.', 'روزمرہ کے کام سہولت کے ساتھ مکمل کریں۔')}</small></div></div><Link className="button button-primary" to="/services">{tr(lang, 'Find a service', 'سروس تلاش کریں')}<ArrowRight size={16} /></Link></section>
  </main>
}

function ServicesPage() {
  const { lang } = useLanguage()
  const { isAuthenticated, user } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const query = new URLSearchParams(location.search)
  const [services, setServices] = useState(serviceFallback)
  const [providers, setProviders] = useState([])
  const [loading, setLoading] = useState(true)
  const [category, setCategory] = useState(query.get('category') || '')
  const [area, setArea] = useState(query.get('area') || '')
  const [search, setSearch] = useState(query.get('search') || '')
  const [minRating, setMinRating] = useState('')
  const [verified, setVerified] = useState(false)
  const [minPrice, setMinPrice] = useState('')
  const [maxPrice, setMaxPrice] = useState('')
  const [bookingService, setBookingService] = useState(null)
  const [catalogError, setCatalogError] = useState('')
  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [serviceRes, providerRes] = await Promise.all([
        api.get('/api/services', { params: { category: category || undefined, search: search || undefined } }),
        api.get('/api/providers', { params: { category: category || undefined, area: area || undefined, verified: verified ? 'true' : undefined, minRating: minRating || undefined, search: search || undefined, limit: 100, sort: 'rating' } })
      ])
      setServices(serviceRes.data.services || [])
      setProviders(providerRes.data.providers || [])
      setCatalogError('')
    } catch (error) {
      setServices(serviceFallback.filter((s) => (!category || s.category === category) && (!search || `${s.serviceName} ${s.category}`.toLowerCase().includes(search.toLowerCase()))))
      setProviders([])
      setCatalogError(getErrorMessage(error))
    } finally { setLoading(false) }
  }, [category, area, verified, minRating, search])
  useEffect(() => { load() }, [load])
  const visibleServices = services.filter((service) => (!maxPrice || service.minPricePkr <= Number(maxPrice)) && (!minPrice || service.maxPricePkr >= Number(minPrice)))
  const visibleProviders = providers.filter((provider) => {
    const price = Number(provider.baseRate || 0)
    return (!minPrice || !price || price >= Number(minPrice)) && (!maxPrice || !price || price <= Number(maxPrice))
  })
  const book = (service) => {
    if (!isAuthenticated || user?.role !== 'Customer') { toastError('Customer account required', 'Sign in as a customer to book a service.'); navigate('/login'); return }
    setBookingService(service)
  }
  return <main className="page-container"><PageIntro eyebrow={tr(lang, 'THE SAHULAT MARKETPLACE', 'سہولت سروسز مارکیٹ')} title={tr(lang, 'Find the right help, nearby.', 'اپنے قریب درست مدد تلاش کریں۔')} description={tr(lang, 'Explore local services and trusted providers across Karachi.', 'کراچی بھر میں مقامی سروسز اور قابلِ اعتماد پرووائیڈرز دیکھیں۔')} action={<div className="catalog-result-count"><span className="live-dot" />{providers.length} {tr(lang, 'providers listed', 'پرووائیڈرز')}</div>} />
    {catalogError && <div className="inline-alert error-alert catalog-error">{tr(lang, 'Live marketplace data is unavailable. Showing the local service catalog; provider details need a connection.', 'لائیو مارکیٹ ڈیٹا دستیاب نہیں۔ مقامی سروس کی فہرست دکھائی جا رہی ہے؛ پرووائیڈر کی تفصیل کے لیے کنکشن درکار ہے۔')}</div>}
    <div className="catalog-layout"><aside className="filter-panel surface-card"><div className="filter-heading"><SlidersHorizontal size={17} /><b>{tr(lang, 'Filters', 'فلٹرز')}</b><button className="text-button" onClick={() => { setCategory(''); setArea(''); setSearch(''); setMinRating(''); setVerified(false); setMinPrice(''); setMaxPrice('') }}>{tr(lang, 'Reset', 'ری سیٹ')}</button></div><label className="field-label">{tr(lang, 'Search', 'تلاش')}<input className="field-input" placeholder={tr(lang, 'Service or provider', 'سروس یا پرووائیڈر')} value={search} onChange={(e) => setSearch(e.target.value)} /></label><label className="field-label">{tr(lang, 'Category', 'کیٹیگری')}<select className="field-input" value={category} onChange={(e) => setCategory(e.target.value)}><option value="">{tr(lang, 'All categories', 'تمام کیٹیگریز')}</option>{SERVICE_CATEGORIES.map((c) => <option key={c} value={c}>{categoryLabel(c, lang)}</option>)}</select></label><label className="field-label">{tr(lang, 'Karachi area', 'کراچی کا علاقہ')}<select className="field-input" value={area} onChange={(e) => setArea(e.target.value)}><option value="">{tr(lang, 'All areas', 'تمام علاقے')}</option>{KARACHI_AREAS.map((a) => <option key={a}>{a}</option>)}</select></label><label className="field-label">{tr(lang, 'Minimum price', 'کم از کم قیمت')}<input type="number" min="0" className="field-input" placeholder={tr(lang, 'Any price (PKR)', 'کوئی بھی قیمت (PKR)')} value={minPrice} onChange={(e) => setMinPrice(e.target.value)} /></label><label className="field-label">{tr(lang, 'Maximum price', 'زیادہ سے زیادہ قیمت')}<input type="number" min="0" className="field-input" placeholder={tr(lang, 'Any price (PKR)', 'کوئی بھی قیمت (PKR)')} value={maxPrice} onChange={(e) => setMaxPrice(e.target.value)} /></label><label className="field-label">{tr(lang, 'Minimum rating', 'کم از کم ریٹنگ')}<select className="field-input" value={minRating} onChange={(e) => setMinRating(e.target.value)}><option value="">{tr(lang, 'Any rating', 'کوئی بھی ریٹنگ')}</option><option value="4">4.0+</option><option value="4.5">4.5+</option></select></label><label className="toggle-row"><span><BadgeCheck size={16} />{tr(lang, 'Verified only', 'صرف تصدیق شدہ')}</span><input type="checkbox" checked={verified} onChange={(e) => setVerified(e.target.checked)} /><i /></label></aside>
      <div className="catalog-content"><div className="catalog-toolbar"><span>{visibleServices.length} {tr(lang, 'services available', 'سروسز دستیاب')}</span><span><Filter size={14} /> {tr(lang, 'Sorted by relevance', 'مطابقت کے مطابق')}</span></div>{loading ? <Loading label={tr(lang, 'Finding services and providers…', 'سروسز اور پرووائیڈرز تلاش کر رہے ہیں…')} /> : visibleServices.length ? <div className="service-grid">{visibleServices.map((service) => { const Icon = categoryIcon(service.category); const matching = providers.filter((p) => p.serviceId === service.serviceId || p.category === service.category); return <article className="service-card surface-card" key={service._id || service.serviceId}><div className="service-card-top"><span className="service-icon"><Icon size={20} /></span><span className="service-category">{categoryLabel(service.category, lang)}</span></div><h3>{service.serviceName}</h3><p>{service.description || `Book a trusted ${service.serviceName.toLowerCase()} professional in your area.`}</p><div className="service-price">{tr(lang, 'From', 'سے')} <b>{formatPKR(service.minPricePkr)}</b><small> · {tr(lang, 'up to', 'تک')} {formatPKR(service.maxPricePkr)}</small></div><div className="service-card-meta"><span><UsersRound size={14} />{matching.length} {tr(lang, 'nearby providers', 'قریبی پرووائیڈرز')}</span><span><MapPin size={14} />{tr(lang, 'Karachi', 'کراچی')}</span></div><Button onClick={() => book(service)}>{tr(lang, 'Book service', 'سروس بُک کریں')}<ArrowRight size={15} /></Button></article> })}</div> : <EmptyState icon={Search} title={tr(lang, 'No services found', 'کوئی سروس نہیں ملی')} text={tr(lang, 'Try changing your search or filters.', 'تلاش یا فلٹرز تبدیل کر کے دیکھیں۔')} action={<Button variant="outline" onClick={() => { setSearch(''); setCategory(''); setArea('') }}>{tr(lang, 'Clear filters', 'فلٹرز صاف کریں')}</Button>} />}
        {visibleProviders.length > 0 && <section className="provider-results"><div className="section-heading compact"><div><div className="eyebrow">{tr(lang, 'LOCAL PROFESSIONALS', 'مقامی پروفیشنلز')}</div><h2>{tr(lang, 'Providers near you', 'آپ کے قریب پرووائیڈرز')}</h2></div></div><div className="provider-grid">{visibleProviders.slice(0, 12).map((provider) => <ProviderCard key={provider._id} provider={provider} onBook={() => book({ serviceId: provider.serviceId, category: provider.category, serviceName: provider.serviceName || provider.category, minPricePkr: provider.baseRate || 1000, maxPricePkr: provider.baseRate || 1000 })} />)}</div></section>}
      </div></div>
    {bookingService && <BookingModal service={bookingService} onClose={() => setBookingService(null)} />}
  </main>
}

function ProviderCard({ provider, onBook }) {
  const { lang } = useLanguage()
  return <article className="provider-card surface-card"><div className="provider-avatar">{(provider.providerName || 'P').slice(0, 1)}</div><div className="provider-card-info"><div className="provider-name-row"><b>{provider.providerName}</b><Verified verified={provider.isVerified} /></div><span>{provider.serviceName || provider.category} · {provider.yearsExperience || 0} yrs exp.</span><div className="provider-rating"><Star size={13} fill="currentColor" />{Number(provider.ratingAvg || 0).toFixed(1)} <small>({provider.ratingCount || 0})</small></div><div className="provider-areas"><MapPin size={12} />{(provider.areasServed || []).slice(0, 2).join(', ') || 'Karachi'}</div></div><div className="provider-card-end"><b>{formatPKR(provider.baseRate || 0)}</b><small>starting rate</small><button className="button button-outline button-small" onClick={onBook} disabled={!provider.isVerified}>{provider.isVerified ? (lang === 'ur' ? 'بُک کریں' : 'Book') : (lang === 'ur' ? 'زیرِ جائزہ' : 'Pending')}</button></div></article>
}

function BookingModal({ service, onClose, provider: initialProvider }) {
  const { user, refreshMe } = useAuth()
  const [providers, setProviders] = useState(initialProvider ? [initialProvider] : [])
  const [saving, setSaving] = useState(false)
  const [loading, setLoading] = useState(!initialProvider)
  const [availableSlots, setAvailableSlots] = useState([])
  const { register, handleSubmit, watch, setValue, formState: { errors } } = useForm({ defaultValues: { providerId: initialProvider?._id || '', area: user?.area || 'DHA', scheduledDate: new Date(Date.now() + 86400000).toISOString().slice(0, 10), scheduledSlot: '10:00', address: '', notes: '', quotedPricePkr: service.minPricePkr || 1500 } })
  const selectedProviderId = watch('providerId')
  const scheduledDate = watch('scheduledDate')
  useEffect(() => {
    if (initialProvider) return
    api.get('/api/providers', { params: { category: service.category, verified: 'true', limit: 100 } }).then(({ data }) => setProviders(data.providers || [])).catch((error) => toastError('Could not load providers', getErrorMessage(error))).finally(() => setLoading(false))
  }, [service.category, initialProvider])
  useEffect(() => {
    if (!selectedProviderId || !scheduledDate) return
    setAvailableSlots([])
    setValue('scheduledSlot', '')
    api.get(`/api/providers/${selectedProviderId}/availability`, { params: { date: scheduledDate, includeBooked: 'true' } })
      .then(({ data }) => {
        const daySlots = data.slots || []
        const openSlots = daySlots.filter((slot) => !slot.isBooked)
        setAvailableSlots(openSlots)
        if (openSlots.length) setValue('scheduledSlot', openSlots[0].slot)
      })
      .catch((error) => {
        setAvailableSlots([])
        toastError('Could not load provider availability', getErrorMessage(error))
      })
  }, [selectedProviderId, scheduledDate, setValue])
  const submit = async (values) => {
    setSaving(true)
    try {
      const { data } = await api.post('/api/bookings', { ...values, serviceId: service.serviceId || service._id, quotedPricePkr: Number(values.quotedPricePkr), channel: 'Web' })
      await refreshMe()
      toastSuccess('Booking requested', `${data.booking.trackingNumber} is ready to track.`)
      onClose()
      window.location.assign(`/customer/bookings/${data.booking._id}`)
    } catch (error) { toastError('Booking could not be created', getErrorMessage(error)) }
    finally { setSaving(false) }
  }
  return <div className="modal-backdrop" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && onClose()}><div className="modal-card"><div className="modal-header"><div><span className="eyebrow">BOOK A SERVICE</span><h2>{service.serviceName}</h2></div><button className="icon-button" onClick={onClose}><X size={19} /></button></div><form className="modal-form" onSubmit={handleSubmit(submit)}>{loading ? <Loading label="Loading verified providers…" /> : <><label className="field-label">Choose a verified provider<select className="field-input" {...register('providerId', { required: 'Choose a provider' })}><option value="">Select a provider</option>{providers.map((p) => <option key={p._id} value={p._id}>{p.providerName} · ★ {Number(p.ratingAvg || 0).toFixed(1)}</option>)}</select>{errors.providerId && <small className="field-error">{errors.providerId.message}</small>}</label>{providers.length === 0 && <div className="inline-alert">No verified providers are available for this service yet. Please try another category.</div>}<div className="form-grid"><label className="field-label">Area<select className="field-input" {...register('area', { required: true })}>{KARACHI_AREAS.map((a) => <option key={a}>{a}</option>)}</select></label><label className="field-label">Preferred date<input type="date" min={new Date().toISOString().slice(0, 10)} className="field-input" {...register('scheduledDate', { required: true })} /></label><label className="field-label">Time slot<select className="field-input" {...register('scheduledSlot', { required: 'Choose an available slot' })}><option value="">Choose an available time</option>{availableSlots.map((slot) => <option key={slot._id} value={slot.slot}>{slot.slot}</option>)}</select>{availableSlots.length === 0 && <small className="field-error">No open times for this date. Choose another day.</small>}</label><label className="field-label">Expected budget (PKR)<input type="number" min="1" className="field-input" {...register('quotedPricePkr', { required: true, min: 1 })} /></label></div><label className="field-label">Address<input className="field-input" placeholder="Street, building and landmarks" {...register('address')} /></label><label className="field-label">Notes for provider<textarea className="field-input" rows="2" placeholder="Anything the provider should know?" {...register('notes')} /></label><div className="modal-summary"><ShieldCheck size={16} /><span>Final price is confirmed by the provider before work begins.</span></div><div className="modal-actions"><Button type="button" variant="outline" onClick={onClose}>Cancel</Button><Button disabled={saving || loading || providers.length === 0 || !selectedProviderId || availableSlots.length === 0}>{saving ? <LoaderCircle className="spin" size={16} /> : <Check size={16} />}Confirm booking</Button></div></>}</form></div></div>
}

function TrackPage() {
  const { trackingNumber: param } = useParams()
  const { lang } = useLanguage()
  const [trackingNumber, setTrackingNumber] = useState(param || '')
  const [tracking, setTracking] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const navigate = useNavigate()
  const getTracking = useCallback(async (number, { silent = false, reportErrors = !silent, signal } = {}) => {
    if (!number?.trim()) return
    if (!silent) { setLoading(true); setError(''); setTracking(null) }
    try { const { data } = await api.get(`/api/public/track/${encodeURIComponent(number.trim().toUpperCase())}`, { signal }); setTracking(data.tracking) }
    catch (e) { if (reportErrors) setError(getErrorMessage(e, 'No booking found for that tracking number.')) }
    finally { if (!silent) setLoading(false) }
  }, [])
  useEffect(() => {
    setTrackingNumber(param || '')
    setTracking(null)
    setLoading(Boolean(param))
    setError('')
  }, [param])
  const terminal = ['Completed', 'Cancelled'].includes(tracking?.status)
  const refreshTracking = useCallback(({ signal, isInitial, isManual } = {}) => getTracking(param, { silent: !isInitial, reportErrors: isInitial || isManual, signal }), [param, getTracking])
  const refresh = usePolling(refreshTracking, 5000, Boolean(param && (loading || (tracking && !terminal))))
  const submit = (e) => { e.preventDefault(); if (trackingNumber.trim()) navigate(`/track/${encodeURIComponent(trackingNumber.trim().toUpperCase())}`) }
  const history = tracking?.timeline || []
  const activeIdx = BOOKING_STEPS.indexOf(tracking?.status)
  return <main className="page-container track-page"><PageIntro eyebrow={tr(lang, 'PUBLIC BOOKING TRACKER', 'عوامی بکنگ ٹریکر')} title={tr(lang, 'Your service, in sight.', 'اپنی سروس کی پیش رفت دیکھیں۔')} description={tr(lang, 'Enter your tracking number to see live progress. No sign-in needed.', 'لائیو پیش رفت دیکھنے کے لیے ٹریکنگ نمبر درج کریں۔ لاگ اِن کی ضرورت نہیں۔')} action={tracking && <div className="button-pair"><span className="live-pill"><i className="connected" />Live Sync (Auto-updating)</span><Button variant="outline" onClick={refresh}>Refresh</Button></div>} /><form className="track-search-card surface-card" onSubmit={submit}><div className="track-search-icon"><Activity size={20} /></div><label><span>{tr(lang, 'Tracking number', 'ٹریکنگ نمبر')}</span><input value={trackingNumber} onChange={(e) => setTrackingNumber(e.target.value)} placeholder="e.g. SH-2026-0001" /></label><Button disabled={!trackingNumber.trim() || loading}>{loading ? <LoaderCircle className="spin" size={17} /> : <Search size={17} />}{tr(lang, 'Track booking', 'بکنگ ٹریک کریں')}</Button></form>
    {loading && <Card><Loading label={tr(lang, 'Looking up your booking…', 'بکنگ تلاش کی جا رہی ہے…')} /></Card>}
    {error && <div className="inline-alert error-alert"><CircleHelp size={18} /><span>{error}</span></div>}
    {tracking && <div className="track-result"><Card className="tracking-overview"><div className="track-overview-top"><div><span className="eyebrow">{tr(lang, 'BOOKING', 'بکنگ')} {tracking.trackingNumber}</span><h2>{tracking.serviceName}</h2><p>{categoryLabel(tracking.category, lang)} <span>·</span> {tracking.area} <span>·</span> {tracking.scheduledDate} {tr(lang, 'at', 'بوقت')} {tracking.scheduledSlot}</p></div><StatusBadge status={tracking.status} /></div><div className="public-stepper">{BOOKING_STEPS.map((step, index) => <div className={cx('stepper-item', index < activeIdx && 'stepper-done', index === activeIdx && 'stepper-active', tracking.status === 'Cancelled' && 'stepper-muted')} key={step}><span className="stepper-node">{index < activeIdx ? <Check size={14} /> : index + 1}</span><small>{lang === 'ur' ? STATUS_META[step]?.ur || step : step}</small></div>)}</div><div className="track-info-row"><span><Clock3 size={15} />{tr(lang, 'Updated', 'اپ ڈیٹ')} {formatDateTime(tracking.lastUpdatedAt)}</span><span><ShieldCheck size={15} />{tr(lang, 'Private customer details are hidden', 'صارف کی نجی تفصیلات پوشیدہ ہیں')}</span></div></Card>
      <div className="tracking-details-grid"><Card><div className="card-title-row"><div><span className="eyebrow">{tr(lang, 'SERVICE DETAILS', 'سروس کی تفصیل')}</span><h3>{tr(lang, 'Booking summary', 'بکنگ کا خلاصہ')}</h3></div><FileText size={19} /></div><div className="detail-list"><div><span>{tr(lang, 'Service', 'سروس')}</span><b>{tracking.serviceName}</b></div><div><span>{tr(lang, 'Area', 'علاقہ')}</span><b>{tracking.area}, {tr(lang, 'Karachi', 'کراچی')}</b></div><div><span>{tr(lang, 'Scheduled', 'طے شدہ وقت')}</span><b>{tracking.scheduledDate} · {tracking.scheduledSlot}</b></div><div><span>{tr(lang, 'Payment', 'ادائیگی')}</span><b className="capitalize">{tracking.paymentStatus}</b></div></div>{tracking.provider && <div className="public-provider"><span className="provider-avatar">{tracking.provider.name?.slice(0, 1) || 'P'}</span><span><b>{tracking.provider.name}</b><small>{tr(lang, 'Service provider', 'سروس پرووائیڈر')}</small></span><Verified verified={tracking.provider.isVerified} /></div>}</Card><Card><div className="card-title-row"><div><span className="eyebrow">{tr(lang, 'STATUS HISTORY', 'اسٹیٹس کی تاریخ')}</span><h3>{tr(lang, 'Progress timeline', 'پیش رفت کی تفصیل')}</h3></div><Activity size={19} /></div><div className="history-list">{history.length ? history.map((entry, i) => <div className="history-entry" key={`${entry.status}-${i}`}><span className="history-point"><i /></span><div><div><b>{lang === 'ur' ? STATUS_META[entry.status]?.ur || entry.status : entry.status}</b><time>{formatDateTime(entry.timestamp)}</time></div><small>{tr(lang, entry.role, entry.role === 'Customer' ? 'صارف' : entry.role === 'Provider' ? 'پرووائیڈر' : entry.role === 'Admin' ? 'ایڈمن' : entry.role)}{entry.note ? ` · ${entry.note}` : ''}</small></div></div>) : <p className="muted-text">{tr(lang, 'Updates will appear here as your booking progresses.', 'بکنگ کی پیش رفت کے ساتھ اپ ڈیٹس یہاں دکھائی دیں گی۔')}</p>}</div></Card></div></div>}
  </main>
}

function AuthPage({ mode }) {
  const { login, register, isAuthenticated, user } = useAuth()
  const { lang } = useLanguage()
  const navigate = useNavigate()
  const location = useLocation()
  const isRegister = mode === 'register'
  const roleFromQuery = new URLSearchParams(location.search).get('role')
  const [role, setRole] = useState(['Customer', 'Provider', 'Admin'].includes(roleFromQuery) ? roleFromQuery : 'Customer')
  const [submitting, setSubmitting] = useState(false)
  const { register: field, handleSubmit, setValue, formState: { errors } } = useForm({ defaultValues: { role: roleFromQuery || 'Customer', name: '', email: '', password: '', inviteCode: '', phone: '', area: 'DHA' } })
  useEffect(() => { if (isAuthenticated) navigate(roleHome(user?.role), { replace: true }) }, [isAuthenticated, user, navigate])
  const roleChange = (next) => { setRole(next); setValue('role', next) }
  const onSubmit = async (values) => {
    setSubmitting(true)
    try {
      const session = isRegister
        ? await register({ ...values, role, preferredLanguage: lang === 'ur' ? 'Urdu' : 'English', city: 'Karachi' })
        : await login({ email: values.email, password: values.password })
      const next = location.state?.from?.pathname || roleHome(session.user?.role)
      navigate(next, { replace: true })
      toastSuccess(isRegister ? 'Welcome to Sahulat' : 'Welcome back', 'Your account is ready.')
    } catch (error) { toastError(isRegister ? 'Could not create account' : 'Sign in failed', getErrorMessage(error)) }
    finally { setSubmitting(false) }
  }
  const demo = (demoRole) => {
    const creds = {
      Customer: ['customer@sahulat.pk', 'Customer@123'],
      Provider: ['provider@sahulat.pk', 'Provider@123'],
      Admin: [import.meta.env.VITE_DEMO_ADMIN_EMAIL || 'admin@sahulat.pk', 'Admin@123']
    }[demoRole]
    roleChange(demoRole)
    setValue('email', creds[0], { shouldValidate: true })
    setValue('password', creds[1], { shouldValidate: true })
  }
  return <main className="auth-page"><div className="auth-decoration"><div className="auth-glow" /><div className="auth-promise"><div className="brand-mark"><Home size={20} /></div><div className="eyebrow">SAHULAT · KARACHI</div><h2>{tr(lang, 'Everyday help,', 'روزمرہ کی مدد،')}<br /><span>{tr(lang, 'made simple.', 'آسان انداز میں۔')}</span></h2><p>{tr(lang, 'Trusted local professionals, secure payments and peace of mind—all in one place.', 'قابلِ اعتماد مقامی ماہرین، محفوظ ادائیگی اور اطمینان—سب ایک جگہ۔')}</p><div className="auth-promise-stats"><span><b>4.9/5</b><small>{tr(lang, 'Customer rating', 'صارفین کی ریٹنگ')}</small></span><span><b>100%</b><small>{tr(lang, 'Payment protected', 'محفوظ ادائیگی')}</small></span></div></div><span className="auth-decoration-text">SAHULAT / 2026</span></div>
    <section className="auth-panel"><div className="auth-form-wrap"><Link to="/" className="auth-back"><ArrowDownLeft size={15} />{tr(lang, 'Back to home', 'ہوم پیج پر واپس')}</Link><span className="eyebrow">{isRegister ? tr(lang, 'JOIN THE COMMUNITY', 'کمیونٹی میں شامل ہوں') : tr(lang, 'YOUR SAHULAT ACCOUNT', 'آپ کا سہولت اکاؤنٹ')}</span><h1>{isRegister ? tr(lang, 'Create your account', 'اپنا اکاؤنٹ بنائیں') : tr(lang, 'Welcome back', 'واپس خوش آمدید')}</h1><p>{isRegister ? tr(lang, 'A few details and you’re ready to go.', 'چند تفصیلات درج کریں اور شروع کریں۔') : tr(lang, 'Sign in to pick up where you left off.', 'جاری رکھنے کے لیے سائن اِن کریں۔')}</p>
      <form className="auth-form" onSubmit={handleSubmit(onSubmit)}>{isRegister && <><label className="field-label">{tr(lang, 'I’m joining as', 'میں شامل ہو رہا/رہی ہوں بطور')}</label><div className="role-selector">{['Customer', 'Provider', 'Admin'].map((r) => <button type="button" className={role === r ? 'role-option role-option-active' : 'role-option'} key={r} onClick={() => roleChange(r)}>{r === 'Customer' ? <UserRound size={16} /> : r === 'Provider' ? <BriefcaseBusiness size={16} /> : <ShieldCheck size={16} />}{lang === 'ur' ? ({ Customer: 'صارف', Provider: 'پرووائیڈر', Admin: 'ایڈمن' }[r]) : r}</button>)}</div></>}
        {isRegister && <label className="field-label">{tr(lang, 'Full name', 'پورا نام')}<input className="field-input" placeholder={tr(lang, 'Your name', 'آپ کا نام')} {...field('name', { required: tr(lang, 'Please enter your name', 'اپنا نام درج کریں'), minLength: { value: 2, message: tr(lang, 'Name must be at least 2 characters', 'نام کم از کم 2 حروف کا ہونا چاہیے') } })} />{errors.name && <small className="field-error">{errors.name.message}</small>}</label>}
        <label className="field-label">{tr(lang, 'Email address', 'ای میل ایڈریس')}<input type="email" autoComplete="email" className="field-input" placeholder="you@example.com" {...field('email', { required: tr(lang, 'Email is required', 'ای میل درج کریں'), pattern: { value: /^\S+@\S+\.\S+$/, message: tr(lang, 'Enter a valid email address', 'درست ای میل ایڈریس درج کریں') } })} />{errors.email && <small className="field-error">{errors.email.message}</small>}</label>
        <label className="field-label">{tr(lang, 'Password', 'پاس ورڈ')}<input type="password" autoComplete={isRegister ? 'new-password' : 'current-password'} className="field-input" placeholder={isRegister ? tr(lang, 'At least 8 characters', 'کم از کم 8 حروف') : tr(lang, 'Enter your password', 'اپنا پاس ورڈ درج کریں')} {...field('password', { required: tr(lang, 'Password is required', 'پاس ورڈ درج کریں'), minLength: isRegister ? { value: 8, message: tr(lang, 'Use at least 8 characters', 'کم از کم 8 حروف استعمال کریں') } : undefined })} />{errors.password && <small className="field-error">{errors.password.message}</small>}</label>
        {isRegister && <><div className="form-grid"><label className="field-label">{tr(lang, 'Phone (optional)', 'فون (اختیاری)')}<input className="field-input" placeholder="03xx xxxxxxx" {...field('phone')} /></label><label className="field-label">{tr(lang, 'Area', 'علاقہ')}<select className="field-input" {...field('area')}>{KARACHI_AREAS.map((a) => <option key={a}>{a}</option>)}</select></label></div>{role === 'Admin' && <label className="field-label">{tr(lang, 'Admin invite code', 'ایڈمن دعوتی کوڈ')}<input className="field-input" type="password" placeholder={tr(lang, 'Invite code', 'دعوتی کوڈ')} {...field('inviteCode', { required: tr(lang, 'Admin invite code is required', 'ایڈمن دعوتی کوڈ درج کرنا ضروری ہے') })} />{errors.inviteCode && <small className="field-error">{errors.inviteCode.message}</small>}</label>}</>}
        <Button className="auth-submit" disabled={submitting}>{submitting ? <LoaderCircle className="spin" size={17} /> : null}{isRegister ? tr(lang, 'Create account', 'اکاؤنٹ بنائیں') : tr(lang, 'Sign in', 'سائن اِن')}<ArrowRight size={16} /></Button></form>
      {!isRegister && <div className="demo-box"><div className="demo-box-head"><span><Sparkles size={15} />{tr(lang, 'One-click demo fill', 'ڈیمو اکاؤنٹ ایک کلک میں')}</span><small>{tr(lang, 'Seeded demo accounts', 'تیار ڈیمو اکاؤنٹس')}</small></div><div className="demo-buttons">{['Customer', 'Provider', 'Admin'].map((r) => <button key={r} onClick={() => demo(r)}>{lang === 'ur' ? ({ Customer: 'صارف', Provider: 'پرووائیڈر', Admin: 'ایڈمن' }[r]) : r}</button>)}</div></div>}
      <div className="auth-switch">{isRegister ? tr(lang, 'Already have an account?', 'پہلے سے اکاؤنٹ ہے؟') : tr(lang, 'New to Sahulat?', 'سہولت پر نئے ہیں؟')} <Link to={isRegister ? '/login' : '/register'}>{isRegister ? tr(lang, 'Sign in', 'سائن اِن') : tr(lang, 'Create an account', 'اکاؤنٹ بنائیں')}</Link></div><div className="auth-secure"><LockKeyholeIcon />{tr(lang, 'Your data is encrypted and secure', 'آپ کا ڈیٹا محفوظ اور انکرپٹڈ ہے')}</div>
    </div></section></main>
}

function LockKeyholeIcon() { return <ShieldCheck size={14} /> }

function NotFound() {
  return <main className="page-container not-found"><div className="not-found-mark">404</div><div className="eyebrow">WRONG TURN?</div><h1>We can’t find that page.</h1><p>The page may have moved, or the link might be incorrect.</p><Link className="button button-primary" to="/">Back to Sahulat<ArrowRight size={15} /></Link></main>
}

function AssistantWidget() {
  const { lang, t } = useLanguage()
  const [open, setOpen] = useState(false)
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [messages, setMessages] = useState(() => {
    try { return JSON.parse(sessionStorage.getItem('sahulat_ai_chat') || '[]') } catch { return [] }
  })
  const endRef = useRef(null)
  useEffect(() => {
    const openAssistant = () => setOpen(true)
    window.addEventListener('sahulat:open-assistant', openAssistant)
    return () => window.removeEventListener('sahulat:open-assistant', openAssistant)
  }, [])
  const prompts = lang === 'ur'
    ? ['میری بکنگ ٹریک کریں', 'کراچی میں تصدیق شدہ الیکٹریشن تلاش کریں', 'سہولت والٹ کیسے کام کرتا ہے؟', 'منسوخی کی پالیسی']
    : ['Track my booking SH-2026-0001', 'Find a verified electrician in Karachi', 'How does Sahulat Wallet work?', 'Cancellation policy']
  useEffect(() => { sessionStorage.setItem('sahulat_ai_chat', JSON.stringify(messages.slice(-20))); endRef.current?.scrollIntoView({ behavior: 'smooth' }) }, [messages, open])
  const send = async (text = input) => {
    const clean = text.trim()
    if (!clean || busy) return
    const history = messages.slice(-8).map(({ role, content }) => ({ role, content }))
    setMessages((items) => [...items, { role: 'user', content: clean }])
    setInput(''); setBusy(true)
    try {
      const { data } = await api.post('/api/ai/chat', { message: clean, language: lang, conversationHistory: history })
      setMessages((items) => [...items, { role: 'assistant', content: data.reply, sources: data.sources || [], matchedData: data.matchedData }])
    } catch (error) {
      setMessages((items) => [...items, { role: 'assistant', content: getErrorMessage(error, 'I could not connect right now. Please try again in a moment.'), error: true }])
    } finally { setBusy(false) }
  }
  return <div className="assistant-widget">{open && <section className="assistant-panel"><div className="assistant-head"><span className="assistant-avatar"><Sparkles size={17} /></span><div><b>Sahulat AI</b><small><i className="connected" />{t('aiGreeting')}</small></div><button className="bare-icon" onClick={() => setOpen(false)} aria-label={tr(lang, 'Close assistant', 'اسسٹنٹ بند کریں')}><X size={18} /></button></div><div className="assistant-messages">{messages.length === 0 ? <div className="assistant-welcome"><span className="assistant-welcome-icon"><Sparkles size={22} /></span><b>{lang === 'ur' ? 'السلام علیکم!' : 'Assalam-o-Alaikum!'}</b><p>{lang === 'ur' ? 'میں سروسز، بکنگ ٹریکنگ اور سہولت پالیسیوں میں مدد کر سکتا ہوں۔' : 'I can help with services, live booking tracking and Sahulat policies.'}</p><div className="prompt-chips">{prompts.map((prompt) => <button key={prompt} onClick={() => send(prompt)}>{prompt}</button>)}</div></div> : messages.map((message, i) => <div key={i} className={cx('chat-message', `chat-${message.role}`, message.error && 'chat-error')}><div className="chat-content">{message.content.split('\n').map((line, j) => <span key={j}>{line || '\u00a0'}<br /></span>)}</div>{message.sources?.length > 0 && <small className="chat-sources">{tr(lang, 'Sources:', 'ذرائع:')} {message.sources.join(' · ')}</small>}{message.matchedData?.bookings?.map((b, n) => <Link className="chat-booking-card" key={`${b.trackingNumber}-${n}`} to={`/track/${b.trackingNumber}`} onClick={() => setOpen(false)}><span><b>{b.trackingNumber}</b><small>{b.serviceName || tr(lang, 'Booking', 'بکنگ')} · {b.area}</small></span><StatusBadge status={b.status} /></Link>)}</div>)}{busy && <div className="chat-message chat-assistant"><LoaderCircle className="spin" size={16} />{tr(lang, 'Thinking…', 'سوچ رہا ہوں…')}</div>}<div ref={endRef} /></div><form className="assistant-compose" onSubmit={(e) => { e.preventDefault(); send() }}><input value={input} onChange={(e) => setInput(e.target.value)} placeholder={lang === 'ur' ? 'اپنا سوال لکھیں...' : 'Ask Sahulat anything...'} /><button disabled={!input.trim() || busy} aria-label={tr(lang, 'Send message', 'پیغام بھیجیں')}><Send size={17} /></button></form><div className="assistant-foot">{tr(lang, 'Sahulat AI · English and Urdu · 24/7', 'سہولت AI · اردو اور انگریزی · 24/7')}</div></section>}<button className={cx('assistant-fab', open && 'assistant-fab-open')} onClick={() => setOpen((v) => !v)} aria-label={tr(lang, open ? 'Close Sahulat AI' : 'Open Sahulat AI', open ? 'سہولت AI بند کریں' : 'سہولت AI کھولیں')}>{open ? <X size={21} /> : <><Sparkles size={18} /><span>{tr(lang, 'Ask Sahulat', 'سہولت سے پوچھیں')}</span></>}</button></div>
}

function useBookings(params = {}) {
  const [bookings, setBookings] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const load = useCallback(async ({ signal, isInitial, isManual } = {}) => {
    if (isInitial) setLoading(true)
    try { const { data } = await api.get('/api/bookings', { params: { limit: 100, ...params }, signal }); setBookings(data.bookings || []); setError('') }
    catch (e) { if ((isInitial || isManual) && !signal?.aborted) setError(getErrorMessage(e, 'Could not load bookings.')) }
    finally { if (isInitial) setLoading(false) }
  }, [JSON.stringify(params)])
  const refresh = usePolling(load, 4000, true)
  return { bookings, setBookings, loading, error, refresh }
}

function MetricCard({ label, value, note, icon: Icon = Activity, tone = 'teal' }) {
  return <div className="metric-card surface-card"><div className={cx('metric-icon', `metric-${tone}`)}><Icon size={19} /></div><div className="metric-label">{label}</div><div className="metric-value">{value}</div>{note && <div className="metric-note">{note}</div>}</div>
}

function CustomerDashboard() {
  const { user, wallet } = useAuth()
  const { bookings, loading, error } = useBookings()
  const [services, setServices] = useState(serviceFallback)
  const [providers, setProviders] = useState([])
  const [selectedService, setSelectedService] = useState(null)
  const active = bookings.filter((b) => !['Completed', 'Cancelled'].includes(b.status))
  useEffect(() => { api.get('/api/services').then(({ data }) => setServices(data.services || serviceFallback)).catch((error) => toastError('Could not load service catalog', getErrorMessage(error))) }, [])
  useEffect(() => { api.get('/api/providers', { params: { verified: 'true', limit: 50 } }).then(({ data }) => setProviders(data.providers || [])).catch(() => {}) }, [])
  return <><PageIntro eyebrow="CUSTOMER OVERVIEW" title="Your everyday, made easier." description="Book help, follow progress and keep everything in one place." action={<Link className="button button-primary" to="/services"><Plus size={16} />Browse services</Link>} />
    <div className="metrics-grid"><MetricCard label="Active bookings" value={loading ? '—' : active.length} note="Across all services" icon={Activity} /><MetricCard label="Completed services" value={loading ? '—' : bookings.filter((b) => b.status === 'Completed').length} note="Your Sahulat history" icon={CheckCircle2} tone="green" /><MetricCard label="Wallet balance" value={formatPKR(wallet.balance || 0)} note="Ready for checkout" icon={Wallet} tone="blue" /></div>
    <div className="dashboard-columns"><section className="dashboard-primary"><Card><div className="section-heading compact"><div><div className="eyebrow">YOUR SERVICES</div><h2>Pick up where you left off</h2></div><Link className="inline-link" to="/customer/bookings">All bookings<ArrowRight size={14} /></Link></div>{loading ? <Loading /> : error ? <div className="inline-alert error-alert">{error}</div> : bookings.length ? <div className="booking-list">{bookings.slice(0, 4).map((booking) => <BookingRow key={booking._id} booking={booking} />)}</div> : <EmptyState icon={CalendarDays} title="Your next booking starts here" text="Find local professionals for the things you need done." action={<Link className="button button-outline" to="/services">Explore services<ArrowRight size={14} /></Link>} />}</Card>
      <Card><div className="section-heading compact"><div><div className="eyebrow">POPULAR IN KARACHI</div><h2>Book a service</h2></div><Link className="inline-link" to="/services">View catalog<ArrowRight size={14} /></Link></div><div className="mini-service-grid">{services.slice(0, 4).map((s) => { const Icon = categoryIcon(s.category); const provider = providers.find((p) => p.serviceId === s.serviceId || p.category === s.category); return <button className="mini-service-card" key={s.serviceId || s._id} onClick={() => provider ? setSelectedService({ service: s, provider }) : setSelectedService({ service: s, provider: null })}><span><Icon size={18} /></span><b>{s.serviceName}</b><small>From {formatPKR(s.minPricePkr)}</small></button> })}</div></Card></section>
      <aside className="dashboard-aside"><Card className="wallet-highlight"><div className="wallet-highlight-head"><span><Wallet size={17} /></span><small>SAHULAT WALLET</small></div><div className="wallet-amount">{formatPKR(wallet.balance || 0)}</div><p>Simple, secure checkout with built-in payment protection.</p><Link className="button button-light" to="/customer/wallet">View wallet<ArrowRight size={15} /></Link><div className="wallet-decoration">₨</div></Card><Card className="dashboard-tip"><span className="tip-icon"><ShieldCheck size={18} /></span><div><b>Your safety comes first</b><p>Look for the Verified badge when choosing a provider.</p><Link to="/services">How verification works <ArrowRight size={13} /></Link></div></Card><Card className="quick-links-card"><div className="eyebrow">QUICK LINKS</div><Link to="/customer/bookings"><ListChecks size={16} />Manage bookings<ChevronRight size={15} /></Link><Link to="/customer/wallet"><CreditCard size={16} />Payment history<ChevronRight size={15} /></Link><Link to="/track"><Activity size={16} />Track a booking<ChevronRight size={15} /></Link></Card></aside></div>
    {selectedService && (selectedService.provider ? <BookingModal service={selectedService.service} provider={selectedService.provider} onClose={() => setSelectedService(null)} /> : <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && setSelectedService(null)}><div className="modal-card"><div className="modal-header"><div><span className="eyebrow">NO VERIFIED PROVIDER YET</span><h2>{selectedService.service.serviceName}</h2></div><button className="icon-button" onClick={() => setSelectedService(null)}><X size={18} /></button></div><p className="modal-message">There are no verified providers available for this service right now. Browse all providers or try again later.</p><div className="modal-actions"><Button variant="outline" onClick={() => setSelectedService(null)}>Close</Button><Link to={`/services?category=${encodeURIComponent(selectedService.service.category)}`} className="button button-primary">Explore catalog</Link></div></div></div>)}
  </>
}

function BookingRow({ booking }) {
  const Icon = categoryIcon(booking.category)
  return <Link className="booking-row" to={`/customer/bookings/${booking._id}`}><span className="booking-row-icon"><Icon size={18} /></span><span className="booking-row-main"><b>{booking.serviceName}</b><small>{booking.trackingNumber} · {booking.area}</small></span><span className="booking-row-time">{booking.scheduledDate}<small>{booking.scheduledSlot}</small></span><StatusBadge status={booking.status} /><ArrowRight size={15} className="booking-row-arrow" /></Link>
}

function CustomerBookings() {
  const { bookings, loading, error } = useBookings()
  const [tab, setTab] = useState('All')
  const tabs = ['All', 'Active', 'Completed', 'Cancelled']
  const filtered = bookings.filter((b) => tab === 'All' || (tab === 'Active' ? !['Completed', 'Cancelled'].includes(b.status) : b.status === tab))
  return <><PageIntro eyebrow="YOUR SAHULAT HISTORY" title="My bookings" description="Every request, update and completed service in one place." action={<Link className="button button-primary" to="/services"><Plus size={16} />New booking</Link>} /><div className="tabs-row">{tabs.map((t) => <button key={t} className={tab === t ? 'tab-active' : ''} onClick={() => setTab(t)}>{t}<span>{t === 'All' ? bookings.length : t === 'Active' ? bookings.filter((b) => !['Completed', 'Cancelled'].includes(b.status)).length : bookings.filter((b) => b.status === t).length}</span></button>)}</div><Card className="booking-table-card">{loading ? <Loading /> : error ? <div className="inline-alert error-alert">{error}</div> : filtered.length ? <div className="booking-list">{filtered.map((booking) => <BookingRow key={booking._id} booking={booking} />)}</div> : <EmptyState icon={CalendarDays} title="Nothing in this view" text="Bookings you make will show up here." action={<Link className="button button-outline" to="/services">Find a service<ArrowRight size={14} /></Link>} />}</Card></>
}

function BookingDetail() {
  const { id } = useParams()
  const [booking, setBooking] = useState(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [receipt, setReceipt] = useState(null)
  const [reviewed, setReviewed] = useState(false)
  const [reviewOpen, setReviewOpen] = useState(false)
  const [rating, setRating] = useState(5)
  const [comment, setComment] = useState('')
  const { refreshMe } = useAuth()
  const paymentKeyRef = useRef(null)
  useEffect(() => {
    paymentKeyRef.current = null
    setBooking(null)
    setReceipt(null)
    setLoading(true)
  }, [id])
  const load = useCallback(async ({ signal, isInitial, isManual } = {}) => {
    try {
      const { data } = await api.get(`/api/bookings/${id}`, { signal })
      setBooking(data.booking)
      if (data.booking.paymentStatus === 'paid') {
        const receiptResponse = await api.get(`/api/bookings/${id}/receipt`, { signal })
        setReceipt(receiptResponse.data.receipt)
      }
    } catch (error) {
      if ((isInitial || isManual) && !signal?.aborted) toastError('Could not load booking', getErrorMessage(error))
    } finally {
      if (isInitial) setLoading(false)
    }
  }, [id])
  const isActive = !booking || !['Completed', 'Cancelled'].includes(booking.status)
  const refresh = usePolling(load, 4000, Boolean(id && isActive))
  const pay = async () => {
    const okay = await confirmAction({ title: 'Pay with Sahulat Wallet?', text: `We’ll charge ${formatPKR(booking.quotedPricePkr)}. This payment is protected against duplicate charges.`, confirmText: 'Pay securely' })
    if (!okay) return
    setBusy(true)
    if (!paymentKeyRef.current) paymentKeyRef.current = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`
    try { const { data } = await api.post(`/api/bookings/${id}/pay`, { method: 'Sahulat Wallet', amount: booking.quotedPricePkr }, { headers: { 'Idempotency-Key': paymentKeyRef.current } }); paymentKeyRef.current = null; setReceipt(data.receipt); await Promise.all([refresh(), refreshMe()]); toastSuccess('Payment complete', 'Your receipt is ready.') }
    catch (error) { toastError('Payment was not completed', getErrorMessage(error, 'Please check your balance and try again.')) }
    finally { setBusy(false) }
  }
  const submitReview = async () => { setBusy(true); try { await api.post(`/api/bookings/${id}/review`, { rating, comment }); setReviewed(true); setReviewOpen(false); toastSuccess('Thanks for your review', 'Your feedback helps the Sahulat community.') } catch (error) { toastError('Review not submitted', getErrorMessage(error)) } finally { setBusy(false) } }
  const cancelBooking = async () => {
    if (!await confirmAction({ title: 'Cancel this booking?', text: 'Cancellation terms depend on how close you are to the scheduled time.', confirmText: 'Cancel booking', danger: true })) return
    setBusy(true)
    try { await api.patch(`/api/bookings/${id}/status`, { status: 'Cancelled', note: 'Cancelled by customer' }); await refresh(); toastSuccess('Booking cancelled', booking.trackingNumber) }
    catch (error) { toastError('Could not cancel booking', getErrorMessage(error)) }
    finally { setBusy(false) }
  }
  if (loading) return <Loading />
  if (!booking) return <EmptyState title="Booking unavailable" text="This booking could not be loaded." action={<Link to="/customer/bookings" className="button button-outline">Back to bookings</Link>} />
  const activeIdx = BOOKING_STEPS.indexOf(booking.status)
  const canCancel = ['Requested', 'Accepted', 'On the way'].includes(booking.status)
  return <><PageIntro eyebrow={booking.trackingNumber} title={booking.serviceName} description={`${booking.category} · ${booking.area}, Karachi · ${booking.scheduledDate} at ${booking.scheduledSlot}`} action={<div className="button-pair"><StatusBadge status={booking.status} />{canCancel && <Button variant="danger" disabled={busy} onClick={cancelBooking}>Cancel booking</Button>}</div>} />
    <div className="detail-page-grid"><div className="detail-main-column"><Card><div className="card-title-row"><div><span className="eyebrow">LIVE SERVICE PROGRESS</span><h3>Booking status</h3></div><span className="live-pill"><i className="connected" />Live Sync (Auto-updating)</span></div><div className="public-stepper detail-stepper">{BOOKING_STEPS.map((step, index) => <div className={cx('stepper-item', index < activeIdx && 'stepper-done', index === activeIdx && 'stepper-active', booking.status === 'Cancelled' && 'stepper-muted')} key={step}><span className="stepper-node">{index < activeIdx ? <Check size={14} /> : index + 1}</span><small>{step}</small></div>)}</div><div className="history-list">{(booking.statusHistory || []).map((entry, i) => <div className="history-entry" key={`${entry.status}-${i}`}><span className="history-point"><i /></span><div><div><b>{entry.status}</b><time>{formatDateTime(entry.timestamp)}</time></div><small>{entry.role}{entry.note ? ` · ${entry.note}` : ''}</small></div></div>)}</div></Card>
        {booking.status === 'Completed' && <Card className="payment-card"><div className="card-title-row"><div><span className="eyebrow">SERVICE COMPLETE</span><h3>{booking.paymentStatus === 'paid' ? 'Payment receipt' : 'Complete your payment'}</h3></div><CircleDollarSign size={20} /></div><div className="payment-summary"><span>Service total</span><b>{formatPKR(booking.quotedPricePkr)}</b></div>{booking.paymentStatus === 'unpaid' ? <Button onClick={pay} disabled={busy}>{busy ? <LoaderCircle className="spin" size={16} /> : <Wallet size={16} />}Pay with Sahulat Wallet</Button> : <div className="paid-banner"><CheckCircle2 size={17} />Paid securely · {receipt?.receiptNumber || 'Receipt available'}</div>}{booking.paymentStatus === 'paid' && !reviewed && !booking.review && <Button variant="outline" onClick={() => setReviewOpen(true)}><Star size={16} />Rate & review</Button>}</Card>}
      </div><aside className="detail-aside-column"><Card><div className="card-title-row"><div><span className="eyebrow">BOOKING DETAILS</span><h3>Service summary</h3></div><FileText size={18} /></div><div className="detail-list"><div><span>Tracking number</span><b className="font-mono-code">{booking.trackingNumber}</b></div><div><span>Provider</span><b>{booking.provider?.providerName || 'Assigned provider'} {booking.provider?.isVerified && <Verified />}</b></div><div><span>Scheduled</span><b>{booking.scheduledDate} · {booking.scheduledSlot}</b></div><div><span>Location</span><b>{booking.area}</b></div><div><span>Payment</span><b className="capitalize">{booking.paymentStatus}</b></div><div><span>Quoted price</span><b>{formatPKR(booking.quotedPricePkr)}</b></div></div></Card><Card className="detail-help"><ShieldCheck size={18} /><b>Your payment is protected</b><p>Payments are processed once. If a request needs retrying, your payment key prevents a duplicate charge.</p></Card>{receipt && <Link className="button button-outline full-width" to="/customer/wallet"><FileText size={16} />View digital receipt<ArrowRight size={14} /></Link>}</aside></div>
    {reviewOpen && <div className="modal-backdrop"><div className="modal-card review-modal"><div className="modal-header"><div><span className="eyebrow">SHARE YOUR EXPERIENCE</span><h2>How did it go?</h2></div><button className="icon-button" onClick={() => setReviewOpen(false)}><X size={18} /></button></div><p>Rate the service from {booking.provider?.providerName || 'your provider'}.</p><div className="star-picker">{[1, 2, 3, 4, 5].map((n) => <button key={n} onClick={() => setRating(n)} aria-label={`${n} stars`}><Star size={30} fill={n <= rating ? 'currentColor' : 'none'} /></button>)}</div><label className="field-label">Your feedback<textarea className="field-input" rows="4" value={comment} onChange={(e) => setComment(e.target.value)} placeholder="What did you like?" /></label><div className="modal-actions"><Button variant="outline" onClick={() => setReviewOpen(false)}>Cancel</Button><Button onClick={submitReview} disabled={busy}>{busy ? 'Submitting…' : 'Submit review'}</Button></div></div></div>}
  </>
}

function WalletPage() {
  const { wallet, setWallet, refreshMe } = useAuth()
  const [transactions, setTransactions] = useState([])
  const [amount, setAmount] = useState('')
  const [method, setMethod] = useState('Raast')
  const [loading, setLoading] = useState(true)
  const [adding, setAdding] = useState(false)
  const [receipt, setReceipt] = useState(null)
  useEffect(() => { api.get('/api/wallet').then(({ data }) => { setWallet(data.wallet); setTransactions(data.wallet.transactions || []) }).catch((e) => toastError('Wallet unavailable', getErrorMessage(e))).finally(() => setLoading(false)) }, [setWallet])
  const topUp = async (event) => {
    event.preventDefault()
    if (Number(amount) < 100) { toastError('Invalid amount', 'Add at least PKR 100.'); return }
    setAdding(true)
    try { const { data } = await api.post('/api/wallet/topup', { amount: Number(amount), method }); setWallet({ ...wallet, balance: data.wallet.balance, currency: data.wallet.currency }); await refreshMe(); const refresh = await api.get('/api/wallet'); setTransactions(refresh.data.wallet.transactions || []); setAmount(''); toastSuccess('Wallet topped up', data.message) }
    catch (e) { toastError('Top-up failed', getErrorMessage(e)) }
    finally { setAdding(false) }
  }
  const openReceipt = async (transaction) => {
    if (!transaction.booking) { toastError('Receipt unavailable', 'This wallet transaction is not linked to a service booking.'); return }
    try { const { data } = await api.get(`/api/bookings/${transaction.booking}/receipt`); setReceipt(data.receipt) } catch (e) { toastError('Receipt unavailable', getErrorMessage(e)) }
  }
  return <><PageIntro eyebrow="PAYMENTS & RECEIPTS" title="Sahulat Wallet" description="Top up securely, see your wallet activity and access service receipts." />
    <div className="wallet-page-grid"><Card className="wallet-balance-card"><div className="wallet-balance-top"><span className="wallet-icon"><Wallet size={20} /></span><span className="live-pill"><i className="connected" />SECURE</span></div><small>AVAILABLE BALANCE</small><div className="wallet-large-amount">{formatPKR(wallet.balance || 0)}</div><p>Payments protected with one-time checkout keys.</p><div className="wallet-card-brand"><span>SAHULAT</span><span>PKR · WALLET</span></div><div className="wallet-card-glow" /></Card><Card><div className="card-title-row"><div><span className="eyebrow">ADD MONEY</span><h3>Top up your wallet</h3></div><Plus size={19} /></div><form className="topup-form" onSubmit={topUp}><label className="field-label">Amount (PKR)<div className="amount-input-wrap"><span>₨</span><input type="number" min="100" step="100" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="e.g. 5,000" /></div></label><div className="amount-presets">{[1000, 3000, 5000, 10000].map((n) => <button type="button" className={Number(amount) === n ? 'preset-active' : ''} key={n} onClick={() => setAmount(String(n))}>{n.toLocaleString()}</button>)}</div><label className="field-label">Top-up method<select className="field-input" value={method} onChange={(e) => setMethod(e.target.value)}><option>Raast</option><option>JazzCash</option><option>Easypaisa</option><option>Debit/Credit Card</option></select></label><Button disabled={adding || Number(amount) < 100}>{adding ? <LoaderCircle className="spin" size={16} /> : <Plus size={16} />}Add funds</Button><small className="form-caption">Demo top-ups are simulated. No external payment is processed.</small></form></Card></div>
    <Card className="ledger-card"><div className="section-heading compact"><div><div className="eyebrow">WALLET ACTIVITY</div><h2>Transaction history</h2></div><span className="ledger-currency">PKR · {transactions.length} transactions</span></div>{loading ? <Loading /> : transactions.length ? <div className="ledger-list">{transactions.map((transaction, i) => { const type = String(transaction.type || transaction.direction || '').toLowerCase(); const positive = ['credit', 'topup', 'top-up', 'refund'].includes(type); return <div className="ledger-row" key={transaction._id || i}><span className={cx('ledger-icon', positive ? 'ledger-in' : 'ledger-out')}>{positive ? <ArrowDownLeft size={17} /> : <ArrowUpRight size={17} />}</span><span className="ledger-main"><b>{transaction.description || transaction.type || 'Wallet transaction'}</b><small>{formatDateTime(transaction.createdAt)} · {transaction.method || 'Sahulat Wallet'}</small></span><b className={positive ? 'ledger-positive' : 'ledger-negative'}>{positive ? '+' : '−'}{formatPKR(Math.abs(Number(transaction.amount) || 0))}</b>{transaction.booking && <button className="icon-button" title="View receipt" onClick={() => openReceipt(transaction)}><FileText size={16} /></button>}</div> })}</div> : <EmptyState icon={CreditCard} title="Your wallet history is empty" text="Your top-ups and service payments will appear here." />}</Card>
    {receipt && <ReceiptModal receipt={receipt} onClose={() => setReceipt(null)} />}
  </>
}

function ReceiptModal({ receipt, onClose }) {
  const trackUrl = `${window.location.origin}/track/${receipt.trackingNumber}`
  return <div className="modal-backdrop"><div className="modal-card receipt-modal"><div className="modal-header no-print"><div><span className="eyebrow">DIGITAL RECEIPT</span><h2>{receipt.receiptNumber}</h2></div><button className="icon-button" onClick={onClose}><X size={18} /></button></div>  <div className="receipt-content"><div className="receipt-brand"><span className="brand-mark"><Home size={16} /></span><b>SAHULAT</b><small>PAYMENT RECEIPT</small></div><div className="receipt-success"><CheckCircle2 size={18} />Payment complete</div><div className="receipt-total">{formatPKR(receipt.amount)}</div><div className="receipt-items">{(receipt.lineItems || []).map((item, i) => <div key={i}><span>{item.serviceName}<small>{item.providerName} · {item.scheduledDate}</small></span><b>{formatPKR(item.amountPkr)}</b></div>)}</div><div className="receipt-meta"><span>Receipt number<b>{receipt.receiptNumber}</b></span><span>Tracking number<b>{receipt.trackingNumber}</b></span><span>Payment method<b>{receipt.method}</b></span><span>Paid on<b>{formatDateTime(receipt.paidAt)}</b></span></div><div className="receipt-qr"><QRCodeSVG value={trackUrl} size={112} bgColor="#ffffff" fgColor="#06181c" level="M" /><small>Scan to track this booking</small></div></div><div className="modal-actions no-print"><Button variant="outline" onClick={onClose}>Close</Button><Button onClick={() => window.print()}><Printer size={15} />Print / Download</Button></div></div></div>
}

function ProviderDashboard() {
  const { bookings, loading, error, refresh } = useBookings()
  const { providerProfile } = useAuth()
  const { notifications, markAsRead } = useNotifications()
  const newJob = notifications.find((notification) => notification.type === 'booking:new_job' && !notification.isRead)
  const active = bookings.filter((b) => !['Completed', 'Cancelled'].includes(b.status))
  const completed = bookings.filter((b) => b.status === 'Completed')
  const earnings = completed.filter((b) => b.paymentStatus === 'paid').reduce((sum, b) => sum + Number(b.quotedPricePkr || 0), 0)
  return <><PageIntro eyebrow="PROVIDER COMMAND" title="Good work starts here." description="Your jobs, schedule and earnings at a glance." action={<div className="button-pair"><span className="live-pill"><i className="connected" />Live Sync (Auto-updating)</span><Button variant="outline" onClick={refresh}>Refresh</Button><Link className="button button-outline" to="/provider/availability"><CalendarDays size={16} />Manage availability</Link></div>} />
    {!providerProfile && <div className="inline-alert"><FileCheck2 size={17} />Complete your provider profile to start receiving service requests.<Link to="/provider/onboarding">Get started<ArrowRight size={14} /></Link></div>}
    {newJob && <div className="job-alert"><span className="job-alert-icon"><Zap size={18} /></span><span><b>New job request just came in</b><small>{newJob.data?.trackingNumber || 'New booking'} · {newJob.data?.serviceName || 'Service'} in {newJob.data?.area || 'Karachi'}</small></span><Link to="/provider/jobs" className="button button-light button-small">View request<ArrowRight size={14} /></Link><button className="bare-icon" onClick={() => markAsRead(newJob._id)}><X size={16} /></button></div>}
    <div className="metrics-grid"><MetricCard label="Jobs in progress" value={loading ? '—' : active.length} note="Live Sync (Auto-updating)" icon={BriefcaseBusiness} /><MetricCard label="Completed jobs" value={loading ? '—' : completed.length} note="All-time completions" icon={CheckCircle2} tone="green" /><MetricCard label="Paid earnings" value={formatPKR(earnings)} note="Based on completed payments" icon={TrendingUp} tone="blue" /></div>
    <div className="dashboard-columns"><section className="dashboard-primary"><Card><div className="section-heading compact"><div><div className="eyebrow">YOUR ACTIVE JOBS</div><h2>Jobs to take care of</h2></div><Link className="inline-link" to="/provider/jobs">All jobs<ArrowRight size={14} /></Link></div>{loading ? <Loading /> : error ? <div className="inline-alert error-alert">{error}</div> : active.length ? <div className="booking-list">{active.slice(0, 5).map((booking) => <ProviderJobRow key={booking._id} booking={booking} refresh={refresh} />)}</div> : <EmptyState icon={BriefcaseBusiness} title="Your next job is on its way" text="New customer requests will appear here in real time." action={<Link to="/provider/onboarding" className="button button-outline">View provider profile</Link>} />}</Card></section><aside className="dashboard-aside"><Card className="provider-status-card"><span className="eyebrow">YOUR PROVIDER STATUS</span><div className="provider-status-main"><span className={cx('provider-status-icon', providerProfile?.isVerified && 'is-verified')}><BadgeCheck size={20} /></span><div><b>{providerProfile?.isVerified ? 'Verified provider' : providerProfile?.verificationStatus === 'pending' ? 'Under review' : providerProfile?.verificationStatus === 'rejected' ? 'Needs attention' : 'Not verified yet'}</b><small>{providerProfile?.category || 'Set up your provider profile'}</small></div></div><Link to="/provider/onboarding" className="button button-outline full-width">{providerProfile ? 'Manage profile' : 'Apply for verification'}<ArrowRight size={14} /></Link></Card><Card className="quick-links-card"><div className="eyebrow">PROVIDER TOOLS</div><Link to="/provider/jobs"><BriefcaseBusiness size={16} />Requests & active jobs<ChevronRight size={15} /></Link><Link to="/provider/availability"><CalendarDays size={16} />Availability calendar<ChevronRight size={15} /></Link><Link to="/provider/onboarding"><FileCheck2 size={16} />Verification documents<ChevronRight size={15} /></Link></Card></aside></div>
  </>
}

function ProviderJobRow({ booking, refresh }) {
  const [busy, setBusy] = useState(false)
  const nextStatus = { Requested: 'Accepted', Accepted: 'On the way', 'On the way': 'In Progress', 'In Progress': 'Completed' }[booking.status]
  const actionLabel = { Requested: 'Accept job', Accepted: 'Mark on the way', 'On the way': 'Start work', 'In Progress': 'Complete job' }[booking.status]
  const move = async () => {
    let note = ''
    if (nextStatus === 'Completed' || nextStatus === 'In Progress') note = await promptInput({ title: nextStatus === 'Completed' ? 'Complete this job' : 'Start this service', inputLabel: 'Optional note for the customer', placeholder: 'Add a short progress update', confirmText: 'Continue', allowEmpty: true }) || ''
    setBusy(true)
    try { await api.patch(`/api/bookings/${booking._id}/status`, { status: nextStatus, note }); toastSuccess(`Booking ${nextStatus.toLowerCase()}`, booking.trackingNumber); refresh() }
    catch (error) { toastError('Could not update booking', getErrorMessage(error)) }
    finally { setBusy(false) }
  }
  return <div className="provider-job-row"><span className="booking-row-icon"><BriefcaseBusiness size={17} /></span><span className="booking-row-main"><b>{booking.serviceName}</b><small>{booking.trackingNumber} · {booking.area} · {booking.scheduledDate} {booking.scheduledSlot}</small></span><StatusBadge status={booking.status} />{nextStatus && <Button className="button-small" disabled={busy} onClick={move}>{busy ? <LoaderCircle className="spin" size={14} /> : null}{actionLabel}</Button>}</div>
}

function ProviderJobs() {
  const { bookings, loading, error, refresh } = useBookings()
  const [tab, setTab] = useState('Requests')
  const requests = bookings.filter((b) => b.status === 'Requested')
  const active = bookings.filter((b) => !['Requested', 'Completed', 'Cancelled'].includes(b.status))
  const list = tab === 'Requests' ? requests : tab === 'Active jobs' ? active : bookings.filter((b) => ['Completed', 'Cancelled'].includes(b.status))
  return <><PageIntro eyebrow="JOB MANAGEMENT" title="Requests & active jobs" description="Accept requests and keep customers updated as work progresses." action={<div className="button-pair"><span className="live-pill"><i className="connected" />Live Sync (Auto-updating)</span><Button variant="outline" onClick={refresh}>Refresh</Button></div>} /><div className="tabs-row">{['Requests', 'Active jobs', 'History'].map((t) => <button key={t} className={tab === t ? 'tab-active' : ''} onClick={() => setTab(t)}>{t}<span>{t === 'Requests' ? requests.length : t === 'Active jobs' ? active.length : bookings.length - requests.length - active.length}</span></button>)}</div><Card>{loading ? <Loading /> : error ? <div className="inline-alert error-alert">{error}</div> : list.length ? <div className="provider-jobs-list">{list.map((booking) => <div className="job-card" key={booking._id}><div className="job-card-head"><span className="job-card-icon"><BriefcaseBusiness size={18} /></span><div><b>{booking.serviceName}</b><small>{booking.trackingNumber}</small></div><StatusBadge status={booking.status} /></div><div className="job-card-details"><span><MapPin size={14} />{booking.area}, Karachi</span><span><CalendarDays size={14} />{booking.scheduledDate}</span><span><Clock3 size={14} />{booking.scheduledSlot}</span><span><CircleDollarSign size={14} />{formatPKR(booking.quotedPricePkr)}</span></div>{booking.notes && <p className="job-customer-note">Customer note: {booking.notes}</p>}<ProviderJobRow booking={booking} refresh={refresh} /></div>)}</div> : <EmptyState icon={BriefcaseBusiness} title={tab === 'Requests' ? 'All caught up' : 'No jobs to show'} text={tab === 'Requests' ? 'New requests will appear here as soon as a customer books you.' : 'Jobs that match this filter will appear here.'} />}</Card></>
}

function ProviderOnboarding() {
  const { providerProfile, setProviderProfile, refreshMe } = useAuth()
  const [services, setServices] = useState(serviceFallback)
  const [loading, setLoading] = useState(false)
  const [selectedFiles, setSelectedFiles] = useState([])
  const [filePreviews, setFilePreviews] = useState([])
  const { register, handleSubmit, setValue, watch, formState: { errors } } = useForm({ defaultValues: { providerName: providerProfile?.providerName || '', serviceId: providerProfile?.serviceId || '', category: providerProfile?.category || '', serviceName: providerProfile?.serviceName || '', areasServed: (providerProfile?.areasServed || []).join(', '), yearsExperience: providerProfile?.yearsExperience || 0, baseRate: providerProfile?.baseRate || '', hourlyRate: providerProfile?.hourlyRate || '', bio: providerProfile?.bio || '' } })
  useEffect(() => { api.get('/api/services').then(({ data }) => setServices(data.services || serviceFallback)).catch((error) => toastError('Could not load service catalog', getErrorMessage(error))) }, [])
  useEffect(() => {
    const previews = selectedFiles.map((file) => ({ name: file.name, size: file.size, url: file.type.startsWith('image/') ? URL.createObjectURL(file) : '' }))
    setFilePreviews(previews)
    return () => previews.forEach((preview) => preview.url && URL.revokeObjectURL(preview.url))
  }, [selectedFiles])
  const serviceChange = (event) => {
    const selected = services.find((s) => s.serviceId === event.target.value)
    setValue('serviceId', event.target.value)
    if (selected) { setValue('category', selected.category); setValue('serviceName', selected.serviceName); if (!providerProfile?.baseRate) setValue('baseRate', selected.minPricePkr) }
  }
  const submit = async (values) => {
    setLoading(true)
    try {
      const body = new FormData()
      Object.entries(values).forEach(([key, value]) => body.append(key, value))
      selectedFiles.forEach((file) => body.append('documents', file))
      const { data } = await api.post('/api/providers/apply', body, { headers: { 'Content-Type': 'multipart/form-data' } })
      setProviderProfile(data.provider); await refreshMe(); toastSuccess('Application submitted', 'The Sahulat team will review your documents.')
    } catch (error) { toastError('Could not submit application', getErrorMessage(error)) }
    finally { setLoading(false) }
  }
  return <><PageIntro eyebrow="PROVIDER ONBOARDING" title="Build your Sahulat profile." description="Tell customers what you do and submit your documents for review." action={providerProfile && <span className={cx('verification-pill', providerProfile.verificationStatus)}><i />{providerProfile.verificationStatus || 'unverified'}</span>} /><Card className="onboarding-card"><form className="onboarding-form" onSubmit={handleSubmit(submit)}><div className="form-section-head"><span className="onboarding-step">01</span><div><h3>Your service profile</h3><p>Choose your core service and the areas you cover.</p></div></div>    <div className="form-grid"><label className="field-label">Provider / business name<input className="field-input" placeholder="How customers know you" {...register('providerName', { required: 'Name is required' })} />{errors.providerName && <small className="field-error">{errors.providerName.message}</small>}</label><label className="field-label">Primary service<select className="field-input" {...register('serviceId', { required: 'Select a service' })} value={watch('serviceId')} onChange={serviceChange}><option value="">Select a service</option>{services.map((s) => <option value={s.serviceId} key={s.serviceId}>{s.serviceName} · {s.category}</option>)}</select>{errors.serviceId && <small className="field-error">{errors.serviceId.message}</small>}</label><label className="field-label">Areas served <small className="field-hint">(comma separated)</small><input className="field-input" placeholder="DHA, Clifton, PECHS" {...register('areasServed', { required: 'Add at least one service area' })} />{errors.areasServed && <small className="field-error">{errors.areasServed.message}</small>}</label><div className="form-grid"><label className="field-label">Years of experience<input type="number" min="0" className="field-input" {...register('yearsExperience', { valueAsNumber: true, min: 0 })} /></label><label className="field-label">Starting rate (PKR)<input type="number" min="0" className="field-input" {...register('baseRate', { valueAsNumber: true, min: 0 })} /></label></div></div><label className="field-label">About your work<textarea className="field-input" rows="4" placeholder="Experience, approach and what customers can expect" {...register('bio')} /></label>
      <div className="form-section-head upload-section-head"><span className="onboarding-step">02</span><div><h3>Identity & work documents</h3><p>Upload clear photos or PDFs. Documents are shared only with Sahulat reviewers.</p></div></div><label className="upload-zone" htmlFor="provider-documents"><UploadCloud size={23} /><b>Choose documents to upload</b><span>CNIC front/back, trade license or relevant certificates · PDF, JPG, PNG or WebP (5 MB max)</span><input id="provider-documents" type="file" accept=".pdf,.jpg,.jpeg,.png,.webp" multiple onChange={(event) => setSelectedFiles(Array.from(event.target.files || []))} /></label>{filePreviews.length > 0 && <div className="upload-previews">{filePreviews.map((preview, index) => <div className="upload-preview" key={`${preview.name}-${index}`}>{preview.url ? <img src={preview.url} alt="" /> : <span className="upload-file-icon"><FileText size={18} /></span>}<span><b>{preview.name}</b><small>{(preview.size / 1024 / 1024).toFixed(2)} MB</small></span><button type="button" className="bare-icon" aria-label={`Remove ${preview.name}`} onClick={() => setSelectedFiles((files) => files.filter((_, fileIndex) => fileIndex !== index))}><X size={15} /></button></div>)}</div>}{providerProfile?.documents?.length > 0 && <div className="document-list">{providerProfile.documents.map((doc) => <a key={doc._id || doc.url} href={doc.url} target="_blank" rel="noreferrer"><FileText size={16} />{doc.originalName}<ArrowUpRight size={14} /></a>)}</div>}
      {providerProfile?.rejectionReason && <div className="inline-alert error-alert"><CircleHelp size={17} />Reviewer note: {providerProfile.rejectionReason}</div>}<div className="onboarding-submit"><span><ShieldCheck size={16} />Your application status will update here.</span><Button disabled={loading}>{loading ? <LoaderCircle className="spin" size={16} /> : <FileCheck2 size={16} />}{providerProfile ? 'Resubmit for review' : 'Submit application'}<ArrowRight size={15} /></Button></div></form></Card></>
}

function ProviderAvailabilityPage() {
  const { providerProfile } = useAuth()
  const [slots, setSlots] = useState([])
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [date, setDate] = useState(new Date(Date.now() + 86400000).toISOString().slice(0, 10))
  const [selected, setSelected] = useState([])
  const timeSlots = ['09:00', '10:00', '11:00', '12:00', '13:00', '14:00', '15:00', '16:00', '17:00']
  const load = useCallback(async () => { if (!providerProfile?._id) return; setLoading(true); try { const { data } = await api.get(`/api/providers/${providerProfile._id}/availability`, { params: { includeBooked: 'true' } }); setSlots(data.slots || []) } catch (e) { toastError('Could not load availability', getErrorMessage(e)) } finally { setLoading(false) } }, [providerProfile?._id])
  useEffect(() => { load() }, [load])
  const save = async () => { if (!providerProfile?._id) return toastError('Provider profile required', 'Submit your provider profile first.'); if (selected.length === 0) return toastError('Choose time slots', 'Select one or more slots to publish.'); setSaving(true); try { const { data } = await api.post(`/api/providers/${providerProfile._id}/availability`, { slots: selected.map((slot) => ({ date, slot })) }); setSlots(data.slots || []); setSelected([]); toastSuccess('Availability saved', `${selected.length} time slots are now available.`) } catch (e) { toastError('Could not save availability', getErrorMessage(e)) } finally { setSaving(false) } }
  const daySlots = slots.filter((slot) => slot.date === date)
  return <><PageIntro eyebrow="SCHEDULE MANAGEMENT" title="Set your availability." description="Publish open time slots so customers can find a time that works." action={<span className="live-pill"><CalendarDays size={14} />Karachi time</span>} /><div className="availability-grid"><Card><div className="card-title-row"><div><span className="eyebrow">ADD OPEN SLOTS</span><h3>Choose a day and times</h3></div><CalendarDays size={19} /></div><label className="field-label">Date<input type="date" className="field-input" min={new Date().toISOString().slice(0, 10)} value={date} onChange={(e) => { setDate(e.target.value); setSelected([]) }} /></label><div className="slot-grid">{timeSlots.map((time) => { const exists = daySlots.some((s) => s.slot === time); const busy = daySlots.some((s) => s.slot === time && s.isBooked); return <button type="button" disabled={exists} onClick={() => setSelected((s) => s.includes(time) ? s.filter((v) => v !== time) : [...s, time])} className={cx('slot-button', exists && 'slot-existing', busy && 'slot-booked', selected.includes(time) && 'slot-selected')} key={time}>{time}{busy ? <small>Booked</small> : exists ? <small>Open</small> : null}</button> })}</div><Button onClick={save} disabled={saving || !selected.length}>{saving ? <LoaderCircle className="spin" size={16} /> : <Plus size={16} />}Publish {selected.length || ''} slots</Button></Card><Card><div className="card-title-row"><div><span className="eyebrow">YOUR CALENDAR</span><h3>Published availability</h3></div><button className="icon-button" onClick={load}><Activity size={16} /></button></div>{loading ? <Loading /> : slots.length ? <div className="availability-list">{slots.slice(0, 30).map((slot) => <div key={slot._id} className="availability-row"><span><CalendarDays size={15} />{slot.date}</span><b>{slot.slot}</b><span className={cx('availability-status', slot.isBooked && 'is-booked')}>{slot.isBooked ? 'Booked' : 'Open'}</span></div>)}</div> : <EmptyState icon={CalendarDays} title="No slots published" text="Add available times so customers can book with you." />}</Card></div></>
}

function AdminDashboard() {
  const { notifications } = useNotifications()
  const [analytics, setAnalytics] = useState(null)
  const [loading, setLoading] = useState(true)
  const load = useCallback(async ({ signal, isInitial, isManual } = {}) => {
    if (isInitial) setLoading(true)
    try {
      const { data } = await api.get('/api/admin/analytics', { signal })
      setAnalytics(data.analytics)
    } catch (error) {
      if ((isInitial || isManual) && !signal?.aborted) toastError('Analytics unavailable', getErrorMessage(error))
    } finally {
      if (isInitial) setLoading(false)
    }
  }, [])
  const refresh = usePolling(load, 9000, true)
  const exportCsv = async () => {
    try { const response = await api.get('/api/admin/export/csv', { params: { limit: 5000 }, responseType: 'blob' }); const url = URL.createObjectURL(response.data); const a = document.createElement('a'); a.href = url; a.download = 'sahulat-bookings-report.csv'; a.click(); URL.revokeObjectURL(url) }
    catch (e) { toastError('Export failed', getErrorMessage(e)) }
  }
  if (loading) return <><PageIntro eyebrow="MARKETPLACE OPERATIONS" title="Marketplace overview." description="A real-time view of Sahulat’s services and operations." /><Loading /></>
  if (!analytics) return <EmptyState icon={Activity} title="Analytics unavailable" text="The dashboard could not load marketplace metrics." action={<Button onClick={refresh}>Try again</Button>} />
  const statusMax = Math.max(1, ...analytics.bookingsByStatus.map((row) => row.count))
  const categoryMax = Math.max(1, ...analytics.bookingsByCategory.map((row) => row.count))
  const areaMax = Math.max(1, ...analytics.bookingsByArea.map((row) => row.count))
  return <><PageIntro eyebrow="MARKETPLACE OPERATIONS" title="Marketplace overview." description="A real-time view of Sahulat’s services and operations." action={<div className="button-pair"><span className="live-pill"><i className="connected" />Live Sync (Auto-updating)</span><Button variant="outline" onClick={refresh}>Refresh</Button><Button variant="outline" onClick={() => window.print()}><Printer size={15} />Print report</Button><Button onClick={exportCsv}><Download size={15} />Export CSV</Button></div>} />
    <div className="metrics-grid admin-metrics"><MetricCard label="Total bookings" value={analytics.totalBookings.toLocaleString()} note="All marketplace requests" icon={ListChecks} /><MetricCard label="Simulated revenue" value={formatPKR(analytics.revenue.totalRevenuePkr)} note={`${analytics.revenue.paidTransactions} paid transactions`} icon={TrendingUp} tone="green" /><MetricCard label="Verified providers" value={analytics.providers.verified || 0} note={`${analytics.providers.total || 0} total provider profiles`} icon={BadgeCheck} tone="blue" /><MetricCard label="Pending approvals" value={analytics.providers.pending || 0} note="Applications awaiting review" icon={Clock3} tone="amber" /></div>
    <div className="analytics-grid"><Card><div className="card-title-row"><div><span className="eyebrow">BOOKINGS</span><h3>By status</h3></div><Activity size={18} /></div><div className="chart-list">{analytics.bookingsByStatus.map((row) => <div className="chart-row" key={row.status}><div><span>{row.status}</span><b>{row.count}</b></div><div className="chart-track"><i style={{ width: `${Math.max(3, row.count / statusMax * 100)}%` }} /></div></div>)}</div></Card><Card><div className="card-title-row"><div><span className="eyebrow">POPULAR SERVICES</span><h3>By category</h3></div><SlidersHorizontal size={18} /></div><div className="chart-list">{analytics.bookingsByCategory.map((row) => <div className="chart-row" key={row.category}><div><span>{row.category}</span><b>{row.count}</b></div><div className="chart-track chart-track-cyan"><i style={{ width: `${Math.max(3, row.count / categoryMax * 100)}%` }} /></div></div>)}</div></Card><Card className="analytics-wide"><div className="card-title-row"><div><span className="eyebrow">KARACHI COVERAGE</span><h3>Bookings by area</h3></div><MapPin size={18} /></div><div className="area-chart">{analytics.bookingsByArea.slice(0, 10).map((row, i) => <div className="area-bar-row" key={row.area}><span>{row.area}</span><div className="area-bar-track"><i style={{ width: `${Math.max(4, row.count / areaMax * 100)}%` }} /></div><b>{row.count}</b><small>{analytics.totalBookings ? Math.round(row.count / analytics.totalBookings * 100) : 0}%</small><span className="area-bar-rank">{String(i + 1).padStart(2, '0')}</span></div>)}</div></Card></div>
    <Card className="admin-activity-feed"><div className="card-title-row"><div><span className="eyebrow">MARKETPLACE SIGNALS</span><h3>Recent activity</h3></div><span className="live-pill"><i className="connected" />Live Sync (Auto-updating)</span></div>{notifications.length ? <div className="activity-feed-list">{notifications.slice(0, 6).map((notification) => <div className="activity-feed-item" key={notification._id}><span className="activity-feed-icon"><Activity size={14} /></span><span><b>{notification.title}</b><small>{notification.message}</small></span><time>{formatDateTime(notification.createdAt)}</time></div>)}</div> : <p className="muted-text">Marketplace events and review updates will appear here in real time.</p>}</Card>
    <div className="admin-shortcuts"><Link to="/admin/providers"><ShieldCheck size={17} />Review provider applications<ChevronRight size={15} /></Link><Link to="/admin/bookings"><ListChecks size={17} />Open marketplace ledger<ChevronRight size={15} /></Link></div>
  </>
}

function AdminProviders() {
  const [providers, setProviders] = useState([])
  const [status, setStatus] = useState('pending')
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')
  const load = useCallback(async ({ signal, isInitial, isManual } = {}) => {
    if (isInitial) setLoading(true)
    if (isInitial || isManual) setError('')
    try {
      const { data } = await api.get('/api/admin/providers', { params: { verificationStatus: status || undefined, search: search || undefined, limit: 100 }, signal })
      setProviders(data.providers || [])
      setError('')
    } catch (error) {
      if ((isInitial || isManual) && !signal?.aborted) setError(getErrorMessage(error))
    } finally {
      if (isInitial) setLoading(false)
    }
  }, [status, search])
  const refresh = usePolling(load, 9000, true)
  const review = async (provider, action) => {
    let reason
    if (action === 'reject') { reason = await promptInput({ title: `Reject ${provider.providerName}?`, inputLabel: 'Reason for rejection', placeholder: 'Explain what needs to be corrected', confirmText: 'Reject application' }); if (!reason) return }
    else if (!await confirmAction({ title: 'Approve provider?', text: `${provider.providerName} will receive the Verified badge.`, confirmText: 'Approve provider' })) return
    setBusy(provider._id)
    try { await api.patch(`/api/admin/providers/${provider._id}/verify`, action === 'approve' ? { action } : { action, reason }); toastSuccess(action === 'approve' ? 'Provider verified' : 'Application rejected', provider.providerName); await refresh() }
    catch (e) { toastError('Could not update verification', getErrorMessage(e)) }
    finally { setBusy('') }
  }
  const tabs = [{ value: 'pending', label: 'Pending' }, { value: 'verified', label: 'Verified' }, { value: 'rejected', label: 'Rejected' }, { value: '', label: 'All' }]
  return <><PageIntro eyebrow="PROVIDER TRUST & SAFETY" title="Verification queue." description="Review provider profiles and documents, then make the verification decision." action={<span className="live-pill"><ShieldCheck size={14} />Admin review</span>} /><div className="admin-filter-row"><div className="tabs-row">{tabs.map((tab) => <button key={tab.value} className={status === tab.value ? 'tab-active' : ''} onClick={() => setStatus(tab.value)}>{tab.label}</button>)}</div><label className="table-search"><Search size={16} /><input placeholder="Search providers…" value={search} onChange={(e) => setSearch(e.target.value)} /></label></div><Card>{loading ? <Loading /> : error ? <div className="inline-alert error-alert">{error}</div> : providers.length ? <div className="admin-provider-list">{providers.map((provider) => <article className="admin-provider-card" key={provider._id}><div className="admin-provider-top"><span className="provider-avatar provider-avatar-large">{provider.providerName?.slice(0, 1)}</span><div className="admin-provider-summary"><div className="provider-name-row"><b>{provider.providerName}</b><span className={cx('verification-pill', provider.verificationStatus)}><i />{provider.verificationStatus}</span></div><span>{provider.serviceName || provider.category} · {provider.yearsExperience || 0} years experience</span><small>{provider.user?.email} · {provider.user?.phone || 'No phone on file'}</small><div className="provider-areas"><MapPin size={13} />{provider.areasServed?.join(', ') || 'No service areas listed'}</div></div><div className="admin-provider-rate"><b>{formatPKR(provider.baseRate || 0)}</b><small>starting rate</small><span><Star size={13} fill="currentColor" />{Number(provider.ratingAvg || 0).toFixed(1)} ({provider.ratingCount || 0})</span></div></div>{provider.bio && <p className="admin-provider-bio">{provider.bio}</p>}{provider.rejectionReason && <div className="reviewer-note"><b>Previous review note</b><span>{provider.rejectionReason}</span></div>}<div className="admin-documents"><b><FileText size={14} />Submitted documents ({provider.documents?.length || 0})</b>{provider.documents?.length ? provider.documents.map((doc) => <a key={doc._id || doc.url} href={doc.url} target="_blank" rel="noreferrer"><FileCheck2 size={14} />{doc.originalName}<ArrowUpRight size={13} /></a>) : <small>No documents attached</small>}</div>{provider.verificationStatus !== 'verified' && <div className="admin-provider-actions"><span>Review submitted profile before granting the verified badge.</span><div>{provider.verificationStatus !== 'rejected' && <Button variant="danger" disabled={busy === provider._id} onClick={() => review(provider, 'reject')}>Reject</Button>}<Button disabled={busy === provider._id} onClick={() => review(provider, 'approve')}>{busy === provider._id ? <LoaderCircle className="spin" size={15} /> : <Check size={15} />}Approve & verify</Button></div></div>}</article>)}</div> : <EmptyState icon={ShieldCheck} title={`No ${status || ''} provider profiles`} text="Applications and review history will appear in this queue." />}</Card></>
}

function AdminBookings() {
  const [bookings, setBookings] = useState([])
  const [receipt, setReceipt] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [category, setCategory] = useState('')
  const [area, setArea] = useState('')
  const [paymentStatus, setPaymentStatus] = useState('')
  const [expanded, setExpanded] = useState('')
  const [page, setPage] = useState(1)
  const [pages, setPages] = useState(1)
  const load = useCallback(async ({ signal, isInitial, isManual } = {}) => {
    if (isInitial) setLoading(true)
    if (isInitial || isManual) setError('')
    try {
      const { data } = await api.get('/api/admin/bookings', { params: { search: search || undefined, status: status || undefined, category: category || undefined, area: area || undefined, paymentStatus: paymentStatus || undefined, page, limit: 25 }, signal })
      setBookings(data.bookings || [])
      setPages(data.pages || 1)
      setError('')
    } catch (error) {
      if ((isInitial || isManual) && !signal?.aborted) setError(getErrorMessage(error))
    } finally {
      if (isInitial) setLoading(false)
    }
  }, [search, status, category, area, paymentStatus, page])
  const refresh = usePolling(load, 9000, true)
  const viewReceipt = async (bookingId) => {
    try { const { data } = await api.get(`/api/bookings/${bookingId}/receipt`); setReceipt(data.receipt) }
    catch (e) { toastError('Receipt unavailable', getErrorMessage(e)) }
  }
  const statuses = ['Requested', 'Accepted', 'On the way', 'In Progress', 'Completed', 'Cancelled']
  return <><PageIntro eyebrow="MARKETPLACE OPERATIONS" title="All bookings." description="Search and inspect booking records, payment state and immutable progress history." action={<div className="button-pair"><span className="live-pill"><i className="connected" />Live Sync (Auto-updating)</span><Button variant="outline" onClick={refresh}>Refresh</Button></div>} /><Card className="ledger-filter-card"><div className="ledger-filters"><label className="table-search"><Search size={16} /><input placeholder="Tracking ID, service, customer…" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1) }} /></label><select className="field-input" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1) }}><option value="">All statuses</option>{statuses.map((s) => <option key={s}>{s}</option>)}</select><select className="field-input" value={category} onChange={(e) => { setCategory(e.target.value); setPage(1) }}><option value="">All categories</option>{SERVICE_CATEGORIES.map((s) => <option key={s}>{s}</option>)}</select><select className="field-input" value={area} onChange={(e) => { setArea(e.target.value); setPage(1) }}><option value="">All areas</option>{KARACHI_AREAS.map((s) => <option key={s}>{s}</option>)}</select><select className="field-input" value={paymentStatus} onChange={(e) => { setPaymentStatus(e.target.value); setPage(1) }}><option value="">All payments</option><option value="paid">Paid</option><option value="unpaid">Unpaid</option><option value="refunded">Refunded</option></select></div></Card>
    <Card className="admin-booking-table-card">{loading ? <Loading /> : error ? <div className="inline-alert error-alert">{error}</div> : bookings.length ? <><div className="responsive-table-wrap"><table className="admin-table"><thead><tr><th>Tracking / Service</th><th>Customer</th><th>Provider</th><th>Area / Date</th><th>Status</th><th>Amount / Payment</th><th></th></tr></thead><tbody>{bookings.map((booking) => <BookingTableRows key={booking._id} booking={booking} expanded={expanded === booking._id} onToggle={() => setExpanded(expanded === booking._id ? '' : booking._id)} onViewReceipt={() => viewReceipt(booking._id)} />)}</tbody></table></div><div className="table-pagination"><span>Page {page} of {pages}</span><div><Button variant="outline" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>Previous</Button><Button variant="outline" disabled={page >= pages} onClick={() => setPage((p) => Math.min(pages, p + 1))}>Next<ArrowRight size={14} /></Button></div></div></> : <EmptyState icon={Search} title="No bookings match" text="Try clearing some filters or using a different search." />}</Card>{receipt && <ReceiptModal receipt={receipt} onClose={() => setReceipt(null)} />}</>
}

function BookingTableRows({ booking, expanded, onToggle, onViewReceipt }) {
  return <>
    <tr><td><button className="table-booking-link" onClick={onToggle}><span className="font-mono-code">{booking.trackingNumber}</span><small>{booking.serviceName}</small></button></td><td><b>{booking.customer?.name || '—'}</b><small>{booking.customer?.email || ''}</small></td><td><b>{booking.provider?.providerName || '—'}</b><small>{booking.provider?.isVerified ? 'Verified' : 'Not verified'}</small></td><td><b>{booking.area}</b><small>{booking.scheduledDate} · {booking.scheduledSlot}</small></td><td><StatusBadge status={booking.status} /></td><td><b>{formatPKR(booking.quotedPricePkr)}</b><small className="capitalize">{booking.paymentStatus}</small></td><td><button className="icon-button table-expand" onClick={onToggle} aria-label="Toggle booking details"><ChevronDown size={16} /></button></td></tr>
    {expanded && <tr className="expanded-table-row"><td colSpan="7"><div className="expanded-booking"><div><span className="eyebrow">STATUS HISTORY</span>{(booking.statusHistory || []).map((event, i) => <div className="expanded-history-row" key={i}><span><i />{event.status}</span><small>{event.role} · {formatDateTime(event.timestamp)}{event.note ? ` · ${event.note}` : ''}</small></div>)}</div><div><span className="eyebrow">PAYMENT & RECEIPT</span><p>{booking.payment?.receiptNumber || 'Payment status: ' + booking.paymentStatus}</p><p>{booking.payment?.method || booking.paymentStatus}</p>{booking.paymentStatus === 'paid' && <button className="text-button" onClick={onViewReceipt}>Inspect receipt<ArrowRight size={12} /></button>}</div><div><span className="eyebrow">CUSTOMER NOTES</span><p>{booking.notes || 'No customer notes'}</p><p>{booking.address || 'Address not provided'}</p></div></div></td></tr>}
  </>
}

