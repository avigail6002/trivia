import { useEffect, useState } from 'react';
import { NavLink, Outlet } from 'react-router';
import { api } from '../api.js';
import { useToast } from '../components/Toast.jsx';
import { shekel } from '../components/format.js';

// אזור הניהול של המערכת (מנהלת בלבד): תפריט משני + התוכן
const SUB = [
  { to: '/admin/manage', label: 'לוח בקרה', end: true },
  { to: '/admin/manage/customers', label: 'לקוחות' },
  { to: '/admin/manage/products', label: 'מחירים וחבילות' },
  { to: '/admin/manage/coupons', label: 'קופונים' },
  { to: '/admin/manage/ideas', label: 'רשימות רעיונות' },
  { to: '/admin/manage/sales', label: 'מכירות' },
  { to: '/admin/manage/audit', label: 'יומן פעולות' },
];

export default function Manage() {
  return (
    <div className="manage">
      <nav className="manage-nav" aria-label="ניהול מערכת">
        {SUB.map((s) => <NavLink key={s.to} to={s.to} end={s.end}>{s.label}</NavLink>)}
      </nav>
      <Outlet />
    </div>
  );
}

export function Dashboard() {
  const toast = useToast();
  const [s, setS] = useState(null);
  useEffect(() => { api('/api/admin/stats').then(setS).catch((e) => toast(e.message, 'error')); }, [toast]);

  const tiles = s ? [
    { label: 'לקוחות', value: s.customers, note: s.blocked ? `${s.blocked} חסומים` : '' },
    { label: 'הרשמות השבוע', value: s.signups_week },
    { label: 'הכנסות החודש', value: shekel(s.revenue_month_agorot), note: `${s.purchases_month} רכישות (${s.month})` },
    { label: 'משחקים פעילים עכשיו', value: s.active_games, note: `${s.games_total} משחקים בסך הכול` },
  ] : [];

  return (
    <>
      <div className="page-head">
        <div>
          <h1>ניהול מערכת</h1>
          <p className="subtitle">תמונת מצב של הלקוחות, המכירות והמשחקים</p>
        </div>
      </div>
      {!s ? <p className="subtitle">טוען…</p> : (
        <div className="stat-grid big">
          {tiles.map((t) => (
            <div key={t.label} className="card stat">
              <small>{t.label}</small>
              <b>{t.value}</b>
              {t.note && <span className="sub-note">{t.note}</span>}
            </div>
          ))}
        </div>
      )}
    </>
  );
}
