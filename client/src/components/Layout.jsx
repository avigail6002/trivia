import { Suspense, useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate, useNavigationType } from 'react-router';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import Logo7Boom from './Logo7Boom.jsx';
import { LockBanner, UnlockProvider } from './Unlock.jsx';

// תפריט עליון – לפי תפקיד. contact: רק ללקוחות (המנהלת עונה לפניות מ"ניהול מערכת")
const NAV = [
  { to: '/admin/games', label: 'משחקים' },
  { to: '/admin/questions', label: 'מאגר שאלות' },
  { to: '/admin/ideas', label: 'רשימות רעיונות' },
  { to: '/admin/players', label: 'שחקנים' },
  { to: '/admin/guide', label: 'מדריך' },
  { to: '/admin/contact', label: 'צור קשר', customerOnly: true },
  { to: '/admin/account', label: 'החשבון שלי' },
];

// מונה הפניות לתפריט: לקוח – מענים שלא נקראו, מנהלת – פניות שממתינות למענה. מתעדכן בכל מעבר דף
function useTicketBadge() {
  const { pathname } = useLocation();
  const [badge, setBadge] = useState({ unread: 0, waiting: 0 });
  useEffect(() => {
    api('/api/tickets/badge').then(setBadge).catch(() => {});
  }, [pathname]);
  return badge;
}

const Count = ({ n, label }) => (n > 0 ? <span className="nav-count" aria-label={label}>{n}</span> : null);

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
  const { logout, account, isAdmin } = useAuth();
  const navigate = useNavigate();
  const badge = useTicketBadge();
  const pageKey = usePageKey();

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <UnlockProvider>
      <header className="topbar">
        <div className="topbar-inner">
          <NavLink className="brand" to="/admin" aria-label="7-בום – אזור אישי"><Logo7Boom height={46} /> <small>{isAdmin ? 'מערכת ניהול' : 'האזור שלי'}</small></NavLink>
          <nav className="nav" aria-label="תפריט ראשי">
            {NAV.filter((n) => !(n.customerOnly && isAdmin)).map((n) => (
              <NavLink key={n.to} to={n.to}>
                {n.label}
                {n.to === '/admin/contact' && <Count n={badge.unread} label={`${badge.unread} מענים חדשים`} />}
              </NavLink>
            ))}
            {isAdmin && (
              <NavLink to="/admin/manage" className="nav-manage">
                ניהול מערכת <Count n={badge.waiting} label={`${badge.waiting} פניות ממתינות למענה`} />
              </NavLink>
            )}
          </nav>
          <div className="topbar-user">
            {account && <span className="topbar-name" title={account.email}>{account.name || account.email}</span>}
            <button type="button" className="btn-link" onClick={handleLogout}>יציאה</button>
          </div>
        </div>
      </header>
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
