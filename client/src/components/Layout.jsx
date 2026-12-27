import { Suspense, useEffect } from 'react';
import { Outlet, useLocation, useNavigationType } from 'react-router';
import { useAuth } from '../auth.jsx';
import SiteHeader from '../pages/SiteHeader.jsx';
import { AreaLinks, useTicketBadge } from './areaNav.jsx';
import { LockBanner, UnlockProvider } from './Unlock.jsx';

// מעבר לדף אחר: הדף החדש נכנס בהבלחה עדינה (page-anim ב-CSS) ומתחיל מלמעלה.
// אזור הניהול מנפיש את הדפים שלו בעצמו – כדי שהתפריט שלו יישאר במקום ורק התוכן יתחלף
function usePageKey() {
  const { pathname } = useLocation();
  const navType = useNavigationType();
  useEffect(() => {
    if (navType !== 'POP') window.scrollTo(0, 0);   // חזרה אחורה – הדפדפן מחליט
  }, [pathname, navType]);
  return pathname.startsWith('/admin/manage') ? '/admin/manage' : pathname;
}

export default function Layout() {
  const { account, isAdmin } = useAuth();
  const badge = useTicketBadge();
  const pageKey = usePageKey();
  const hosting = useLocation().pathname.startsWith('/admin/host/');   // לוח המנחה: כל הגובה למשחק

  return (
    <UnlockProvider>
      {/* ln-root: הצבעים והגופן של התפריט האחיד. בלי תיבה משלו (display: contents), כדי שהסרגל יישאר צמוד בגלילה */}
      <div className="ln-root ln-root-bare"><SiteHeader badge={badge} pinned={!hosting} /></div>
      <div className="areabar">
        <div className="areabar-inner">
          <nav className="nav" aria-label="האזור האישי"><AreaLinks isAdmin={isAdmin} badge={badge} /></nav>
          {account && <span className="topbar-name" title={account.email}>{account.name || account.email}</span>}
        </div>
      </div>
      <LockBanner />
      <main className="container">
        <div className="page-anim" key={pageKey}>
          {/* הדפים נטענים בקבצים נפרדים (App.jsx) – בזמן הטעינה הסרגל נשאר, ורק אזור התוכן ריק לרגע */}
          <Suspense fallback={null}><Outlet context={{ badge }} /></Suspense>
        </div>
      </main>
    </UnlockProvider>
  );
}
