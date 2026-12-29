import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useToast } from '../components/Toast.jsx';
import { LoadMore, usePaged } from '../components/Paged.jsx';
import { PurchaseTable } from '../pages/Account.jsx';
import { LinkGameDialog, ManualPaymentDialog } from './Payments.jsx';
import { PAY_LABEL, PURCHASE_STATUS, fmtDateTime, shekel } from '../components/format.js';

const METHODS = ['card', 'transfer', 'coupon', 'manual', 'grant', 'free'];

// מכירות: כל הרכישות, סינון לפי סטטוס, אמצעי תשלום וחודש, וסכומים. רישום תשלום ידני וקישור כרטיס למשחק
export default function Sales() {
  const toast = useToast();
  const [params] = useSearchParams();
  const [status, setStatus] = useState('');
  const [method, setMethod] = useState(() => (METHODS.includes(params.get('method')) ? params.get('method') : ''));   // ?method= – מהפנייה
  const [month, setMonth] = useState('');
  const [adding, setAdding] = useState(false);
  const [linking, setLinking] = useState(null);

  // טעינה בעמודים (עוד רכישות בגלילה לסוף הטבלה). הסכומים – לכל הרכישות שמתאימות לסינון
  const paged = usePaged('/api/admin/purchases?' + new URLSearchParams({ status, method, month }), { onError: (m) => toast(m, 'error') });
  const { data, reload } = paged;

  const t = data?.totals;
  return (
    <>
      <div className="page-head">
        <div>
          <h1>מכירות</h1>
          <p className="subtitle">כל הרכישות במערכת</p>
        </div>
        <div className="actions">
          <button type="button" className="btn btn-primary" onClick={() => setAdding(true)}>＋ רישום תשלום ידני</button>
        </div>
      </div>
      <div className="card toolbar">
        <label className="field-inline">
          <span>סטטוס</span>
          <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="סינון לפי סטטוס">
            <option value="">הכול</option>
            {Object.entries(PURCHASE_STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </label>
        <label className="field-inline">
          <span>אמצעי תשלום</span>
          <select value={method} onChange={(e) => setMethod(e.target.value)} aria-label="סינון לפי אמצעי תשלום">
            <option value="">הכול</option>
            {METHODS.map((k) => <option key={k} value={k}>{PAY_LABEL[k]}</option>)}
          </select>
        </label>
        <label className="field-inline">
          <span>חודש</span>
          <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} aria-label="סינון לפי חודש" />
        </label>
        {month && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setMonth('')}>כל החודשים</button>}
      </div>
      {t && (
        <div className="stat-grid">
          <div className="card stat"><small>רכישות ברשימה</small><b>{t.count}</b></div>
          <div className="card stat"><small>שולמו / ניתנו</small><b>{t.paid_count}</b></div>
          <div className="card stat"><small>הכנסות</small><b>{shekel(t.paid_agorot)}</b></div>
          <div className="card stat"><small>הנחות</small><b>{shekel(t.discount_agorot)}</b></div>
        </div>
      )}
      <div className="card table-wrap">
        {data ? <PurchaseTable items={data.items} showAccount onLinkGame={setLinking} /> : <p className="subtitle">טוען…</p>}
        {data && <LoadMore {...paged} count={data.items.length} total={data.totals.count} />}
      </div>
      <ManualPaymentDialog open={adding} onClose={() => setAdding(false)} onSaved={() => { setAdding(false); reload(); }} />
      <LinkGameDialog purchase={linking} onClose={() => setLinking(null)} onSaved={() => { setLinking(null); reload(); }} />
    </>
  );
}

const ACTION_LABEL = {
  account_block: 'חסימת חשבון', account_unblock: 'שחרור חשבון', reset_link: 'קישור איפוס', password_reset_used: 'שימוש בקישור איפוס',
  grant: 'מתן ידני', product_create: 'חבילה חדשה', product_update: 'עדכון חבילה', product_delete: 'מחיקת חבילה',
  settings_update: 'עדכון הגדרות', coupon_create: 'קופון חדש', coupon_update: 'עדכון קופון', coupon_delete: 'מחיקת קופון',
  coupon_send: 'שליחת קופון במייל', coupon_fail: 'ניסיון קופון כושל', idea_pack_create: 'רשימת רעיונות חדשה', idea_pack_update: 'עדכון רשימת רעיונות',
  idea_pack_delete: 'מחיקת רשימת רעיונות', idea_pack_cover: 'תמונה של משחק מוכן', idea_pack_pricing: 'כרטיס משחק בדף המחירים', blog_order: 'סידור הבלוג', blog_pin: 'המאמר שבראש הבלוג', idea_pack_order: 'סידור הרשימות והמשחקים המוכנים', idea_pack_boost: 'הקפצה ופרסום', idea_pack_unboost: 'ביטול הקפצה ופרסום', idea_pack_group: 'כותרת משותפת למשחקים', idea_pack_ungroup: 'ביטול כותרת משותפת', idea_question_create: 'שאלה חדשה ברשימה', idea_question_update: 'עדכון שאלה ברשימה',
  idea_question_delete: 'מחיקת שאלה מרשימה', idea_questions_copy: 'העתקת שאלות לרשימה',
  ticket_reply: 'מענה לפנייה', ticket_close: 'סגירת פנייה', ticket_reopen: 'פתיחת פנייה מחדש', ticket_feedback: 'בקשת משוב',
  ticket_coupon: 'קופון לבקשת רכישה', ticket_payment: 'תשלום בהעברה (מפנייה)', ticket_request: 'פנייה → בקשת רכישה',
  ticket_ignore: 'התעלמות מבקשת תשלום', ticket_unignore: 'החזרת בקשת תשלום',
  account_update: 'עדכון פרטי לקוח', account_password: 'קביעת סיסמה ללקוח', account_delete: 'מחיקת חשבון',
  landing_update: 'עדכון דף הנחיתה', question_flow_update: 'עדכון מהלך הצגת השאלות', legal_update: 'עדכון מסמכים משפטיים', mail_templates_update: 'עדכון נוסח המיילים',
  manual_payment: 'רישום תשלום ידני', purchase_link_game: 'קישור רכישה למשחק', purchase_receipt: 'צירוף אסמכתא',
  mail_header_update: 'עדכון ראש המייל', mail_resend: 'שליחה חוזרת של מייל', mail_logo_upload: 'העלאת לוגו למיילים', idea_questions_bulk: 'עריכה מרוכזת ברשימה',
  archive_restore: 'שחזור מהארכיון', archive_purge: 'מחיקה לצמיתות מהארכיון',
};

// יעד הפעולה → קישור לדף שלו (לקוח, פנייה, קופון, רשימת רעיונות, חבילה, משחק)
const TARGET_LINKS = {
  account: (id) => ['/admin/customers/' + id, 'לקוח'],
  ticket: (id) => ['/admin/tickets/' + id, 'פנייה'],
  coupon: (id) => ['/admin/coupons?id=' + id, 'קופון'],
  idea_pack: (id) => ['/admin/ideas/' + id, 'רשימת רעיונות'],
  product: () => ['/admin/products', 'חבילה'],
  purchase: () => ['/admin/sales', 'רכישה'],
  game: (id) => ['/admin/games?q=' + id, 'משחק'],
};

function targetLink(target) {
  const a = /^archive(?::([a-z_]+))?$/.exec(target || '');   // שחזור / מחיקה לצמיתות מהארכיון
  if (a) return <Link to={`/admin/archive${a[1] ? `?tab=${a[1]}` : ''}`}>ארכיון</Link>;
  const m = /^([a-z_]+):(\d+)$/.exec(target || '');
  if (!m || !TARGET_LINKS[m[1]]) return target || '—';
  const [to, label] = TARGET_LINKS[m[1]](m[2]);
  return <Link to={to}>{label} #{m[2]}</Link>;
}

// יומן פעולות
export function Audit() {
  const toast = useToast();
  const [action, setAction] = useState('');
  // טעינה בעמודים: עוד רשומות בגלילה לסוף הטבלה
  const paged = usePaged('/api/admin/audit?' + new URLSearchParams({ action }), { onError: (m) => toast(m, 'error') });
  const rows = paged.items;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>יומן פעולות</h1>
          <p className="subtitle">פעולות באזור הניהול, שימוש בקישורי איפוס וניסיונות קופון כושלים</p>
        </div>
      </div>
      <div className="card toolbar">
        <label className="field-inline">
          <span>פעולה</span>
          <select value={action} onChange={(e) => setAction(e.target.value)} aria-label="סינון לפי פעולה">
            <option value="">הכול</option>
            {Object.entries(ACTION_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </label>
      </div>
      <div className="card table-wrap">
        {!rows ? <p className="subtitle">טוען…</p> : !rows.length ? <div className="empty">אין רשומות</div> : (
          <table className="table">
            <thead><tr><th>מתי</th><th>מי</th><th>פעולה</th><th>יעד</th><th>פרטים</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="nowrap">{fmtDateTime(r.at)}</td>
                  <td dir="ltr" className="cell-ltr">{r.actor_id ? <Link to={`/admin/customers/${r.actor_id}`}>{r.actor_email}</Link> : (r.actor_email || '—')}</td>
                  <td>{ACTION_LABEL[r.action] || r.action}</td>
                  <td>{targetLink(r.target)}</td>
                  <td><code className="audit-details" title={summarize(r.details, Infinity)}>{summarize(r.details)}</code></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {rows && <LoadMore {...paged} count={rows.length} />}
      </div>
    </>
  );
}

function summarize(d, max = 220) {
  if (!d || typeof d !== 'object') return '';
  const s = JSON.stringify(d);
  return s === '{}' ? '' : s.length > max ? s.slice(0, max) + '…' : s;
}
