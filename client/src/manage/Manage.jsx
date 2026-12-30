import { Suspense, useEffect, useRef } from 'react';
import { Link, NavLink, Outlet, useLocation, useOutletContext } from 'react-router';
import Loading from '../components/Loading.jsx';

// אזור הניהול של המערכת (מנהלת בלבד): תפריט בשתי רמות – קבוצות, ומתחת הדפים של הקבוצה הפתוחה.
// לחיצה על קבוצה פותחת את הדף הראשון שלה. badge – מונה הפניות שממתינות למענה (מהתפריט העליון)
const GROUPS = [
  { key: 'home', icon: '📊', label: 'לוח בקרה', pages: [{ to: '/admin', label: 'לוח בקרה', end: true }, { to: '/admin/visits', label: 'כניסות לאתר' }] },
  {
    key: 'people', icon: '👥', label: 'לקוחות ופניות', pages: [
      { to: '/admin/customers', label: 'לקוחות' },
      { to: '/admin/tickets', label: 'פניות', badge: true },
      { to: '/admin/games', label: 'כל המשחקים' },
    ],
  },
  {
    key: 'sales', icon: '💰', label: 'מכירות', pages: [
      { to: '/admin/sales', label: 'מכירות והכנסות' },
      { to: '/admin/products', label: 'מחירים וחבילות' },
      { to: '/admin/coupons', label: 'קופונים' },
    ],
  },
  {
    key: 'content', icon: '🎨', label: 'תוכן והגדרות', pages: [
      { to: '/admin/landing', label: 'דף הנחיתה' },
      { to: '/admin/blog', label: 'בלוג' },
      { to: '/admin/ideas', label: 'משחקים מוכנים' },
      { to: '/admin/flow', label: 'מהלך הצגת השאלות' },
      { to: '/admin/legal', label: 'מסמכים משפטיים' },
      // דף מחוץ לאזור הניהול (מסך מלא) – נפתח בלשונית חדשה. ההדמיות החדשות פתוחות למנהלת בלבד (Screen.jsx)
      { href: '/screen/demos', label: 'הדמיות מסך ↗' },
    ],
  },
  {
    key: 'mail', icon: '✉️', label: 'מיילים', pages: [
      { to: '/admin/mail-log', label: 'מיילים שנשלחו' },
      { to: '/admin/mail', label: 'נוסח המיילים' },
    ],
  },
  {
    key: 'logs', icon: '🛡️', label: 'יומנים וארכיון', pages: [
      { to: '/admin/logins', label: 'כניסות והרשמות' },
      { to: '/admin/audit', label: 'יומן פעולות' },
      { to: '/admin/archive', label: 'ארכיון' },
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

  // בנייד הלשוניות נגללות לרוחב: הלשונית הפתוחה תמיד נראית
  const nav = useRef(null);
  useEffect(() => {
    for (const el of nav.current?.querySelectorAll('.mnav-group.is-active, .mnav-page.active') || []) {
      const box = el.parentElement;
      if (box.scrollWidth > box.clientWidth) box.scrollLeft += el.getBoundingClientRect().left + el.offsetWidth / 2 - box.getBoundingClientRect().left - box.clientWidth / 2;
    }
  }, [pathname]);

  return (
    <div className="manage">
      <nav ref={nav} className="mnav" aria-label="ניהול מערכת">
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
        <Suspense fallback={<Loading />}><Outlet /></Suspense>
      </div>
    </div>
  );
}
