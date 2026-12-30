import { Suspense, useEffect } from 'react';
import { Outlet, useLocation } from 'react-router';
import SiteHeader, { ContactFab, useLanding } from '../pages/SiteHeader.jsx';
import { useTicketBadge } from './areaNav.jsx';
import { LockBanner, UnlockProvider } from './Unlock.jsx';
import Loading from './Loading.jsx';
import { useNavType } from '../navType.js';

// מעבר לדף אחר: הדף החדש נכנס בהבלחה עדינה (page-anim ב-CSS) ומתחיל מלמעלה.
// אזור הניהול מנפיש את הדפים שלו בעצמו – כדי שהתפריט שלו יישאר במקום ורק התוכן יתחלף
function usePageKey() {
  const { pathname } = useLocation();
  const navType = useNavType();
  useEffect(() => {
    if (navType !== 'POP') window.scrollTo(0, 0);   // חזרה אחורה – הדפדפן מחליט
  }, [pathname, navType]);
  return pathname.startsWith('/admin') ? '/admin' : pathname;
}

export default function Layout() {
  const badge = useTicketBadge();
  const pageKey = usePageKey();
  const { c, ready } = useLanding();
  const hosting = useLocation().pathname.startsWith('/host/');   // לוח המנחה: כל הגובה למשחק

  return (
    <UnlockProvider>
      {/* ln-root: הצבעים והגופן של התפריט האחיד. בלי תיבה משלו (display: contents), כדי שהסרגל יישאר צמוד בגלילה */}
      <div className="ln-root ln-root-bare"><SiteHeader area badge={badge} pinned={!hosting} />{ready && <ContactFab c={c} />}</div>
      <LockBanner />
      <main className="container">
        <div className="page-anim" key={pageKey}>
          {/* הדפים נטענים בקבצים נפרדים (App.jsx) – בזמן הטעינה הסרגל נשאר, ורק אזור התוכן ריק לרגע */}
          <Suspense fallback={<Loading />}><Outlet context={{ badge }} /></Suspense>
        </div>
      </main>
    </UnlockProvider>
  );
}
