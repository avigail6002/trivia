import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { api } from '../api.js';
import { useToast } from '../components/Toast.jsx';
import { PurchaseTable } from '../pages/Account.jsx';
import { PURCHASE_STATUS, fmtDateTime, shekel } from '../components/format.js';

// מכירות: כל הרכישות, סינון לפי סטטוס וחודש, וסכומים
export default function Sales() {
  const toast = useToast();
  const [status, setStatus] = useState('');
  const [month, setMonth] = useState('');
  const [data, setData] = useState(null);

  useEffect(() => {
    api('/api/admin/purchases?' + new URLSearchParams({ status, month }))
      .then(setData).catch((e) => toast(e.message, 'error'));
  }, [status, month, toast]);

  const t = data?.totals;
  return (
    <>
      <div className="page-head">
        <div>
          <h1>מכירות</h1>
          <p className="subtitle">כל הרכישות במערכת</p>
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
        {data ? <PurchaseTable items={data.items} showAccount /> : <p className="subtitle">טוען…</p>}
      </div>
    </>
  );
}

const ACTION_LABEL = {
  account_block: 'חסימת חשבון', account_unblock: 'שחרור חשבון', reset_link: 'קישור איפוס', password_reset_used: 'שימוש בקישור איפוס',
  grant: 'מתן ידני', product_create: 'חבילה חדשה', product_update: 'עדכון חבילה', product_delete: 'מחיקת חבילה',
  settings_update: 'עדכון הגדרות', coupon_create: 'קופון חדש', coupon_update: 'עדכון קופון', coupon_delete: 'מחיקת קופון',
  coupon_fail: 'ניסיון קופון כושל', idea_pack_create: 'רשימת רעיונות חדשה', idea_pack_update: 'עדכון רשימת רעיונות',
  idea_pack_delete: 'מחיקת רשימת רעיונות', idea_question_create: 'שאלה חדשה ברשימה', idea_question_update: 'עדכון שאלה ברשימה',
  idea_question_delete: 'מחיקת שאלה מרשימה', idea_questions_copy: 'העתקת שאלות לרשימה',
};

function targetLink(target) {
  const m = /^account:(\d+)$/.exec(target || '');
  return m ? <Link to={`/admin/manage/customers/${m[1]}`}>{target}</Link> : target;
}

// יומן פעולות
export function Audit() {
  const toast = useToast();
  const [action, setAction] = useState('');
  const [rows, setRows] = useState(null);

  useEffect(() => {
    api('/api/admin/audit?' + new URLSearchParams({ action, limit: 500 }))
      .then(setRows).catch((e) => toast(e.message, 'error'));
  }, [action, toast]);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>יומן פעולות</h1>
          <p className="subtitle">פעולות באזור הניהול, שימוש בקישורי איפוס וניסיונות קופון כושלים (500 האחרונים)</p>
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
                  <td dir="ltr" className="cell-ltr">{r.actor_email || '—'}</td>
                  <td>{ACTION_LABEL[r.action] || r.action}</td>
                  <td dir="ltr" className="cell-ltr">{targetLink(r.target)}</td>
                  <td><code className="audit-details" title={summarize(r.details, Infinity)}>{summarize(r.details)}</code></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}

function summarize(d, max = 220) {
  if (!d || typeof d !== 'object') return '';
  const s = JSON.stringify(d);
  return s === '{}' ? '' : s.length > max ? s.slice(0, max) + '…' : s;
}
