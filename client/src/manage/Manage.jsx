import { Suspense } from 'react';
import { Link, NavLink, Outlet, useLocation, useOutletContext } from 'react-router';

// אזור הניהול של המערכת (מנהלת בלבד): תפריט בשתי רמות – קבוצות, ומתחת הדפים של הקבוצה הפתוחה.
// לחיצה על קבוצה פותחת את הדף הראשון שלה. badge – מונה הפניות שממתינות למענה (מהתפריט העליון)
const GROUPS = [
  { key: 'home', icon: '📊', label: 'לוח בקרה', pages: [{ to: '/admin/manage', label: 'לוח בקרה', end: true }] },
  {
    key: 'people', icon: '👥', label: 'לקוחות ופניות', pages: [
      { to: '/admin/manage/customers', label: 'לקוחות' },
      { to: '/admin/manage/tickets', label: 'פניות', badge: true },
      { to: '/admin/manage/games', label: 'כל המשחקים' },
    ],
  },
  {
    key: 'sales', icon: '💰', label: 'מכירות', pages: [
      { to: '/admin/manage/sales', label: 'מכירות והכנסות' },
      { to: '/admin/manage/products', label: 'מחירים וחבילות' },
      { to: '/admin/manage/coupons', label: 'קופונים' },
    ],
  },
  {
    key: 'content', icon: '🎨', label: 'תוכן והגדרות', pages: [
      { to: '/admin/manage/landing', label: 'דף הנחיתה' },
      { to: '/admin/manage/blog', label: 'בלוג' },
      { to: '/admin/manage/ideas', label: 'רשימות רעיונות' },
      { to: '/admin/manage/flow', label: 'מהלך הצגת השאלות' },
      { to: '/admin/manage/legal', label: 'מסמכים משפטיים' },
      // דף מחוץ לאזור הניהול (מסך מלא) – נפתח בלשונית חדשה. ההדמיות החדשות פתוחות למנהלת בלבד (Screen.jsx)
      { href: '/screen/demos', label: 'הדמיות מסך ↗' },
    ],
  },
  {
    key: 'mail', icon: '✉️', label: 'מיילים', pages: [
      { to: '/admin/manage/mail-log', label: 'מיילים שנשלחו' },
      { to: '/admin/manage/mail', label: 'נוסח המיילים' },
    ],
  },
  {
    key: 'logs', icon: '🛡️', label: 'יומנים וארכיון', pages: [
      { to: '/admin/manage/logins', label: 'כניסות והרשמות' },
      { to: '/admin/manage/audit', label: 'יומן פעולות' },
      { to: '/admin/manage/archive', label: 'ארכיון' },
    ],
  },
];

// הדף שייך לקבוצה אם הכתובת שלו היא הדף או דף פנימי שלו (customers/12 שייך ל"לקוחות")
const inPage = (pathname, p) => (!p.to ? false : p.end ? pathname.replace(/\/$/, '') === p.to : pathname === p.to || pathname.startsWith(`${p.to}/`));

const Count = ({ n }) => (n > 0 ? <span className="nav-count" aria-label={`${n} ממתינות למענה`}>{n}</span> : null);

export default function Manage() {
  const { pathname } = useLocation();
  const waiting = useOutletContext()?.badge?.waiting || 0;
  const active = GROUPS.find((g) => g.pages.some((p) => inPage(pathname, p))) || GROUPS[0];

  return (
    <div className="manage">
      <nav className="mnav" aria-label="ניהול מערכת">
        <div className="mnav-groups">
          {GROUPS.map((g) => (
            <Link key={g.key} to={g.pages[0].to} className={`mnav-group${g === active ? ' is-active' : ''}`}
              aria-current={g === active && g.pages.length === 1 ? 'page' : undefined}>
              <span className="mnav-ic" aria-hidden="true">{g.icon}</span>
              <span>{g.label}</span>
              {g.pages.some((p) => p.badge) && <Count n={waiting} />}
            </Link>
          ))}
        </div>
        {active.pages.length > 1 && (
          <div className="mnav-pages" key={active.key} role="group" aria-label={active.label}>
            {active.pages.map((p) => (p.href ? (
              <a key={p.href} href={p.href} target="_blank" rel="noreferrer" className="mnav-page">{p.label}</a>
            ) : (
              <NavLink key={p.to} to={p.to} end={p.end} className="mnav-page">
                {p.label}
                {p.badge && <Count n={waiting} />}
              </NavLink>
            )))}
          </div>
        )}
      </nav>
      <div className="page-anim" key={pathname}>
        <Suspense fallback={null}><Outlet /></Suspense>
      </div>
    </div>
  );
}
