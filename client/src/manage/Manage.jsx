import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router';
import { api } from '../api.js';
import { useToast } from '../components/Toast.jsx';
import { shekel } from '../components/format.js';

// אזור הניהול של המערכת (מנהלת בלבד): תפריט משני + התוכן
const SUB = [
  { to: '/admin/manage', label: 'לוח בקרה', end: true },
  { to: '/admin/manage/customers', label: 'לקוחות' },
  { to: '/admin/manage/games', label: 'משחקים' },
  { to: '/admin/manage/tickets', label: 'פניות' },
  { to: '/admin/manage/products', label: 'מחירים וחבילות' },
  { to: '/admin/manage/coupons', label: 'קופונים' },
  { to: '/admin/manage/ideas', label: 'רשימות רעיונות' },
  { to: '/admin/manage/landing', label: 'דף הנחיתה' },
  { to: '/admin/manage/flow', label: 'מהלך הצגת השאלות' },
  { to: '/admin/manage/mail', label: 'נוסח המיילים' },
  { to: '/admin/manage/mail-log', label: 'מיילים שנשלחו' },
  { to: '/admin/manage/legal', label: 'מסמכים משפטיים' },
  { to: '/admin/manage/sales', label: 'מכירות' },
  { to: '/admin/manage/logins', label: 'כניסות' },
  { to: '/admin/manage/audit', label: 'יומן פעולות' },
  { to: '/admin/manage/archive', label: '🗄 ארכיון' },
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

// מצב שליחת המיילים (Brevo) ומייל בדיקה
function MailStatus() {
  const toast = useToast();
  const [st, setSt] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { api('/api/admin/mail').then(setSt).catch(() => {}); }, []);
  if (!st) return null;

  const test = async () => {
    setBusy(true);
    try {
      const r = await api('/api/admin/mail/test', { method: 'POST' });
      toast(`מייל בדיקה נשלח ל-${r.to}`);
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={`alert ${st.configured ? 'alert-ok' : 'alert-info'} mail-status`}>
      <span>
        {st.configured
          ? <>✉ מיילים נשלחים דרך Brevo מ-<b dir="ltr">{st.from}</b>. פניות מגיעות ל-<b dir="ltr">{st.support || '—'}</b>.</>
          : <>✉ שליחת המיילים עוד לא הוגדרה – ממלאים <code>BREVO_API_KEY</code> ו-<code>MAIL_FROM_EMAIL</code> בקובץ ההגדרות (.env) ומפעילים מחדש את השרת. עד אז המיילים רק נרשמים ביומן השרת.</>}
      </span>
      <Link className="btn btn-ghost btn-sm" to="/admin/manage/mail">עריכת נוסח המיילים</Link>
      {st.configured && <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={test}>שליחת מייל בדיקה</button>}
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
    { label: 'פניות ממתינות למענה', value: s.tickets.waiting, note: `${s.tickets.open} פניות פתוחות`, to: '/admin/manage/tickets' },
    {
      label: 'מיילים ב-7 ימים', value: s.mail.week, to: s.mail.pending ? '/admin/manage/mail-log?status=pending' : '/admin/manage/mail-log',
      note: s.mail.pending ? `⚠ ${s.mail.pending === 1 ? 'מייל אחד נכשל' : `${s.mail.pending} נכשלו`} – ממתין לשליחה שוב` : `${s.mail.today} היום`,
    },
    { label: 'כניסות ב-24 שעות', value: s.auth.logins, note: s.auth.failed_logins ? `${s.auth.failed_logins} ניסיונות שנכשלו` : 'אין ניסיונות שנכשלו', to: '/admin/manage/logins' },
  ] : [];

  return (
    <>
      <div className="page-head">
        <div>
          <h1>ניהול מערכת</h1>
          <p className="subtitle">תמונת מצב של הלקוחות, המכירות והמשחקים</p>
        </div>
      </div>
      <MailStatus />
      {!s ? <p className="subtitle">טוען…</p> : (
        <div className="stat-grid big">
          {tiles.map((t) => (
            <div key={t.label} className="card stat">
              <small>{t.label}</small>
              <b>{t.to ? <Link to={t.to}>{t.value}</Link> : t.value}</b>
              {t.note && <span className="sub-note">{t.note}</span>}
            </div>
          ))}
        </div>
      )}
    </>
  );
}
