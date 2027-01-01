import { Navigate, Route } from 'react-router';
import PageRoutes from './pageMotion.jsx';
import TakeGame from './pages/Promo.jsx';
import { AuthProvider, RequireAuth, RequireAdmin } from './auth.jsx';
import Login, { Signup, Forgot, Reset } from './pages/Login.jsx';
import Landing, { LANDING_PAGES } from './pages/Landing.jsx';
import { SoonGate } from './pages/ComingSoon.jsx';
import Legal from './pages/Legal.jsx';
import Blog from './pages/Blog.jsx';
import NotFound from './pages/NotFound.jsx';
import Layout from './components/Layout.jsx';   // לא נטען בנפרד – כדי שהתפריט העליון לא ייעלם לרגע במעבר לאזור האישי
import { Suspense } from 'react';
import { lazyPage, LoadGuard } from './lazyPage.jsx';
import Loading from './components/Loading.jsx';

// האתר הציבורי (נחיתה, בלוג, כניסה, מסמכים) – בחבילה הראשית. אזור הניהול ומסך ההקרנה – בקבצים נפרדים שנטענים
// רק כשנכנסים אליהם, כך שמבקר בדף הנחיתה או בבלוג לא מוריד את כל המערכת (מהירות טעינה = גם קידום בגוגל)
const named = (load, name) => lazyPage(() => load().then((m) => ({ default: m[name] })));
const Account = lazyPage(() => import('./pages/Account.jsx'));
const MockPay = named(() => import('./pages/Account.jsx'), 'MockPay');
const Contact = lazyPage(() => import('./pages/Contact.jsx'));
const ContactNew = named(() => import('./pages/Contact.jsx'), 'ContactNew');
const ContactTicket = named(() => import('./pages/Contact.jsx'), 'ContactTicket');
const Questions = lazyPage(() => import('./pages/Questions.jsx'));
const Players = lazyPage(() => import('./pages/Players.jsx'));
const Games = lazyPage(() => import('./pages/Games.jsx'));
const BigGame = lazyPage(() => import('./big/BigGame.jsx'));
const BigHost = lazyPage(() => import('./big/BigHost.jsx'));
const ShareLink = named(() => import('./big/BigGame.jsx'), 'ShareLink');
const Areas = lazyPage(() => import('./big/Areas.jsx'));
const Area = lazyPage(() => import('./big/Area.jsx'));
const GameEditor = lazyPage(() => import('./admin/GameEditor.jsx'));
const GameReport = lazyPage(() => import('./admin/GameReport.jsx'));
const Guide = lazyPage(() => import('./admin/Guide.jsx'));
const Host = lazyPage(() => import('./pages/Host.jsx'));
const Screen = lazyPage(() => import('./pages/Screen.jsx'));
// סימולטור הטלפון: כלי בדיקה. בפיתוח – לכל משתמש מחובר; בייצור – למנהלת בלבד
const Phone = lazyPage(() => import('./pages/Phone.jsx'));
const PhoneGuard = import.meta.env.DEV ? RequireAuth : RequireAdmin;
const Visits = lazyPage(() => import('./manage/Visits.jsx'));
const Manage = lazyPage(() => import('./manage/Manage.jsx'));
const Dashboard = lazyPage(() => import('./manage/Dashboard.jsx'));
const Customers = lazyPage(() => import('./manage/Customers.jsx'));
const CustomerDetail = named(() => import('./manage/Customers.jsx'), 'CustomerDetail');
const Products = lazyPage(() => import('./manage/Products.jsx'));
const Coupons = lazyPage(() => import('./manage/Coupons.jsx'));
const IdeaPacks = lazyPage(() => import('./manage/IdeaPacks.jsx'));
const IdeaPackDetail = named(() => import('./manage/IdeaPacks.jsx'), 'IdeaPackDetail');
const Sales = lazyPage(() => import('./manage/Sales.jsx'));
const Audit = named(() => import('./manage/Sales.jsx'), 'Audit');
const Tickets = lazyPage(() => import('./manage/Tickets.jsx'));
const TicketDetail = named(() => import('./manage/Tickets.jsx'), 'TicketDetail');
const LandingEditor = lazyPage(() => import('./manage/LandingEditor.jsx'));
const LegalEditor = lazyPage(() => import('./manage/LegalEditor.jsx'));
const BlogAdmin = lazyPage(() => import('./manage/BlogEditor.jsx'));
const BlogPostEditor = named(() => import('./manage/BlogEditor.jsx'), 'BlogPostEditor');
const MailEditor = lazyPage(() => import('./manage/MailEditor.jsx'));
const MailLog = lazyPage(() => import('./manage/MailLog.jsx'));
const Archive = lazyPage(() => import('./manage/Archive.jsx'));
const QuestionFlow = lazyPage(() => import('./manage/QuestionFlow.jsx'));
const WaitPages = lazyPage(() => import('./manage/WaitPages.jsx'));
const AllGames = lazyPage(() => import('./manage/AllGames.jsx'));
const LoadTest = lazyPage(() => import('./manage/LoadTest.jsx'));
const AuthLog = lazyPage(() => import('./manage/AuthLog.jsx'));

export default function App() {
  return (
    <AuthProvider>
      <LoadGuard>
      <Suspense fallback={<Loading />}>
      <PageRoutes>
        <Route path="/" element={<SoonGate><Landing /></SoonGate>} />
        {/* הדפים הנפרדים של דף הנחיתה (‎/how-it-works, ‎/boom, ‎/pricing, ‎/faq) – הכתובות ב-shared/landing-content.json */}
        {LANDING_PAGES.map((p) => <Route key={p.id} path={p.path} element={<SoonGate><Landing page={p.id} /></SoonGate>} />)}
        {/* הבלוג: רשימת המאמרים ומאמר (shared/blog-articles.json) */}
        <Route path="/blog" element={<SoonGate><Blog /></SoonGate>} />
        <Route path="/blog/:slug" element={<SoonGate><Blog /></SoonGate>} />
        <Route path="/login" element={<Login />} />
        <Route path="/signup" element={<SoonGate><Signup /></SoonGate>} />
        <Route path="/forgot" element={<Forgot />} />
        <Route path="/reset/:token" element={<Reset />} />
        <Route path="/terms" element={<Legal doc="terms" />} />
        <Route path="/privacy" element={<Legal doc="privacy" />} />
        <Route path="/accessibility" element={<Legal doc="accessibility" />} />
        <Route path="/billing/mock/:id" element={<RequireAuth><MockPay /></RequireAuth>} />
        {/* האזור האישי: כל דף ישר על הכתובת הראשית (‎/games, ‎/account…). ‎/admin – ניהול המערכת בלבד.
            דף חדש כאן – להוסיף גם ל-services/sitePaths.js, כדי שלא יופיע בגוגל */}
        <Route path="/take/:id" element={<TakeGame />} />
        <Route element={<RequireAuth><Layout /></RequireAuth>}>
          <Route path="/questions" element={<Questions />} />
          <Route path="/ideas" element={<Navigate to="/questions?tab=ready" replace />} />
          <Route path="/players" element={<Players />} />
          <Route path="/games" element={<Games />} />
          <Route path="/games/new" element={<GameEditor key="new" />} />
          <Route path="/games/:id/edit" element={<GameEditor key="edit" />} />
          <Route path="/games/:id/report" element={<GameReport />} />
          <Route path="/big/:id" element={<BigGame />} />
          <Route path="/big/:id/play" element={<BigHost />} />
          <Route path="/area/:id" element={<Area />} />
          <Route path="/share/:token" element={<ShareLink />} />
          <Route path="/host/:id" element={<Host />} />
          <Route path="/guide" element={<Guide />} />
          <Route path="/account" element={<Account />} />
          <Route path="/tickets" element={<Contact />} />
          <Route path="/tickets/new" element={<ContactNew />} />
          <Route path="/tickets/:id" element={<ContactTicket />} />
          <Route path="/admin" element={<RequireAdmin><Manage /></RequireAdmin>}>
            <Route index element={<Dashboard />} />
            <Route path="visits" element={<Visits />} />
            <Route path="customers" element={<Customers />} />
            <Route path="customers/:id" element={<CustomerDetail />} />
            <Route path="games" element={<AllGames />} />
            <Route path="big" element={<Areas />} />
            <Route path="logins" element={<AuthLog />} />
            <Route path="products" element={<Products />} />
            <Route path="coupons" element={<Coupons />} />
            <Route path="ideas" element={<IdeaPacks />} />
            <Route path="bank" element={<Navigate to="/admin/ideas?show=questions" replace />} />
            <Route path="ideas/:id" element={<IdeaPackDetail />} />
            <Route path="tickets" element={<Tickets />} />
            <Route path="tickets/:id" element={<TicketDetail />} />
            <Route path="landing" element={<LandingEditor />} />
            <Route path="flow" element={<QuestionFlow />} />
            <Route path="wait" element={<WaitPages />} />
            <Route path="load" element={<LoadTest />} />
            <Route path="mail" element={<MailEditor />} />
            <Route path="mail-log" element={<MailLog />} />
            <Route path="archive" element={<Archive />} />
            <Route path="legal" element={<LegalEditor />} />
            <Route path="blog" element={<BlogAdmin />} />
            <Route path="blog/:id" element={<BlogPostEditor key="blog-post" />} />
            <Route path="sales" element={<Sales />} />
            <Route path="audit" element={<Audit />} />
          </Route>
        </Route>
        {/* מסך ההקרנה: עם מפתח המסך (?k=) או לבעל המשחק המחובר */}
        <Route path="/screen/:id" element={<Suspense fallback={null}><Screen /></Suspense>} />
        <Route path="/dev/phone" element={<PhoneGuard><Phone /></PhoneGuard>} />
        {/* כתובת שלא קיימת: דף 404 (גם השרת מחזיר 404 – services/seo.js) */}
        <Route path="*" element={<SoonGate><NotFound /></SoonGate>} />
      </PageRoutes>
      </Suspense>
      </LoadGuard>
    </AuthProvider>
  );
}
