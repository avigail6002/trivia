import { Routes, Route, Navigate } from 'react-router';
import { AuthProvider, RequireAuth, RequireAdmin } from './auth.jsx';
import Layout from './components/Layout.jsx';
import Login, { Signup, Forgot, Reset } from './pages/Login.jsx';
import Landing, { LANDING_PAGES } from './pages/Landing.jsx';
import { SoonGate } from './pages/ComingSoon.jsx';
import Legal from './pages/Legal.jsx';
import Account, { MockPay } from './pages/Account.jsx';
import Ideas from './pages/Ideas.jsx';
import Contact, { ContactNew, ContactTicket } from './pages/Contact.jsx';
import Questions from './pages/Questions.jsx';
import Players from './pages/Players.jsx';
import Games from './pages/Games.jsx';
import GameEditor from './admin/GameEditor.jsx';
import GameReport from './admin/GameReport.jsx';
import Guide from './admin/Guide.jsx';
import Host from './pages/Host.jsx';
import Screen from './pages/Screen.jsx';
import { lazy, Suspense } from 'react';
// סימולטור הטלפון: כלי בדיקה. בפיתוח – לכל משתמש מחובר; בייצור – למנהלת בלבד, ובקובץ נפרד (לא בחבילה הראשית)
const Phone = lazy(() => import('./pages/Phone.jsx'));
const PhoneGuard = import.meta.env.DEV ? RequireAuth : RequireAdmin;
import Manage from './manage/Manage.jsx';
import Dashboard from './manage/Dashboard.jsx';
import Customers, { CustomerDetail } from './manage/Customers.jsx';
import Products from './manage/Products.jsx';
import Coupons from './manage/Coupons.jsx';
import IdeaPacks, { IdeaPackDetail } from './manage/IdeaPacks.jsx';
import Sales, { Audit } from './manage/Sales.jsx';
import Tickets, { TicketDetail } from './manage/Tickets.jsx';
import LandingEditor from './manage/LandingEditor.jsx';
import LegalEditor from './manage/LegalEditor.jsx';
import MailEditor from './manage/MailEditor.jsx';
import MailLog from './manage/MailLog.jsx';
import Archive from './manage/Archive.jsx';
import QuestionFlow from './manage/QuestionFlow.jsx';
import AllGames from './manage/AllGames.jsx';
import AuthLog from './manage/AuthLog.jsx';

export default function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route path="/" element={<SoonGate><Landing /></SoonGate>} />
        {/* הדפים הנפרדים של דף הנחיתה (‎/how-it-works, ‎/boom, ‎/pricing, ‎/faq) – הכתובות ב-shared/landing-content.json */}
        {LANDING_PAGES.map((p) => <Route key={p.id} path={p.path} element={<SoonGate><Landing page={p.id} /></SoonGate>} />)}
        <Route path="/login" element={<Login />} />
        <Route path="/signup" element={<SoonGate><Signup /></SoonGate>} />
        <Route path="/forgot" element={<Forgot />} />
        <Route path="/reset/:token" element={<Reset />} />
        <Route path="/terms" element={<Legal doc="terms" />} />
        <Route path="/privacy" element={<Legal doc="privacy" />} />
        <Route path="/accessibility" element={<Legal doc="accessibility" />} />
        <Route path="/admin/login" element={<Navigate to="/login" replace />} />
        <Route path="/billing/mock/:id" element={<RequireAuth><MockPay /></RequireAuth>} />
        <Route path="/admin" element={<RequireAuth><Layout /></RequireAuth>}>
          <Route index element={<Navigate to="games" replace />} />
          <Route path="questions" element={<Questions />} />
          <Route path="ideas" element={<Ideas />} />
          <Route path="players" element={<Players />} />
          <Route path="games" element={<Games />} />
          <Route path="games/new" element={<GameEditor key="new" />} />
          <Route path="games/:id/edit" element={<GameEditor key="edit" />} />
          <Route path="games/:id/report" element={<GameReport />} />
          <Route path="host/:id" element={<Host />} />
          <Route path="guide" element={<Guide />} />
          <Route path="account" element={<Account />} />
          <Route path="contact" element={<Contact />} />
          <Route path="contact/new" element={<ContactNew />} />
          <Route path="contact/:id" element={<ContactTicket />} />
          <Route path="manage" element={<RequireAdmin><Manage /></RequireAdmin>}>
            <Route index element={<Dashboard />} />
            <Route path="customers" element={<Customers />} />
            <Route path="customers/:id" element={<CustomerDetail />} />
            <Route path="games" element={<AllGames />} />
            <Route path="logins" element={<AuthLog />} />
            <Route path="products" element={<Products />} />
            <Route path="coupons" element={<Coupons />} />
            <Route path="ideas" element={<IdeaPacks />} />
            <Route path="ideas/:id" element={<IdeaPackDetail />} />
            <Route path="tickets" element={<Tickets />} />
            <Route path="tickets/:id" element={<TicketDetail />} />
            <Route path="landing" element={<LandingEditor />} />
            <Route path="flow" element={<QuestionFlow />} />
            <Route path="mail" element={<MailEditor />} />
            <Route path="mail-log" element={<MailLog />} />
            <Route path="archive" element={<Archive />} />
            <Route path="legal" element={<LegalEditor />} />
            <Route path="sales" element={<Sales />} />
            <Route path="audit" element={<Audit />} />
          </Route>
        </Route>
        {/* מסך ההקרנה: עם מפתח המסך (?k=) או לבעל המשחק המחובר */}
        <Route path="/screen/:id" element={<Screen />} />
        <Route path="/dev/phone" element={<PhoneGuard><Suspense fallback={null}><Phone /></Suspense></PhoneGuard>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AuthProvider>
  );
}
