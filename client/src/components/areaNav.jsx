import { useEffect, useState } from 'react';
import { NavLink, useLocation } from 'react-router';
import { api } from '../api.js';

// הדפים של האזור האישי – לפי תפקיד. contact: רק ללקוחות (המנהלת עונה לפניות מ"ניהול מערכת").
// מוצגים בתפריט העליון (SiteHeader.jsx) במקום דפי האתר. "החשבון שלי" הוא הכפתור שבצד הסרגל
const NAV = [
  { to: '/admin/games', label: 'משחקים' },
  { to: '/admin/questions', label: 'מאגר שאלות' },
  { to: '/admin/ideas', label: 'רשימות רעיונות' },
  { to: '/admin/players', label: 'שחקנים' },
  { to: '/admin/guide', label: 'מדריך' },
  { to: '/admin/contact', label: 'צור קשר', customerOnly: true },
];

const Count = ({ n, label }) => (n > 0 ? <span className="nav-count" aria-label={label}>{n}</span> : null);

// מונה הפניות: לקוח – מענים שלא נקראו, מנהלת – פניות שממתינות למענה. מתעדכן בכל מעבר דף
export function useTicketBadge() {
  const { pathname } = useLocation();
  const [badge, setBadge] = useState({ unread: 0, waiting: 0 });
  useEffect(() => {
    api('/api/tickets/badge').then(setBadge).catch(() => {});
  }, [pathname]);
  return badge;
}

export function AreaLinks({ isAdmin, badge }) {
  return (
    <>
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
    </>
  );
}
