import FilterBar, { MonthFilter } from '../components/FilterBar.jsx';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useToast } from '../components/Toast.jsx';
import { LoadMore, usePaged } from '../components/Paged.jsx';
import { PurchaseTable } from '../pages/Account.jsx';
import { LinkGameDialog, ManualPaymentDialog } from './Payments.jsx';
import { PAY_LABEL, PURCHASE_STATUS, fmtDateTime, shekel } from '../components/format.js';
import MultiSelect, { ALL, isAll, multiParam, only, optionsOf } from '../components/MultiSelect.jsx';
import Loading from '../components/Loading.jsx';

// תשלום ידני בלי ההעברות (להן יש שורה משלהן) – כדי שכל רכישה תהיה בשורה אחת
const METHODS = { card: PAY_LABEL.card, transfer: PAY_LABEL.transfer, manual_other: 'תשלום ידני אחר', coupon: PAY_LABEL.coupon, grant: PAY_LABEL.grant, free: PAY_LABEL.free };

// מכירות: כל הרכישות, סינון לפי סטטוס, אמצעי תשלום וחודש, וסכומים. רישום תשלום ידני וקישור כרטיס למשחק
export default function Sales() {
  const toast = useToast();
  const [params] = useSearchParams();
  const [status, setStatus] = useState(ALL);
  const [method, setMethod] = useState(() => (METHODS[params.get('method')] ? only(params.get('method')) : ALL));   // ?method= – מהפנייה
  const [month, setMonth] = useState('');
  const [adding, setAdding] = useState(false);
  const [linking, setLinking] = useState(null);

  // טעינה בעמודים (עוד רכישות בגלילה לסוף הטבלה). הסכומים – לכל הרכישות שמתאימות לסינון
  const paged = usePaged('/api/admin/purchases?' + new URLSearchParams({ status: multiParam(status), method: multiParam(method), month }), { onError: (m) => toast(m, 'error') });
  const { data, reload } = paged;

  const t = data?.totals;
  return (
    <>
      <div className="page-head">
        <div>
          <h1>רכישות</h1>
          <p className="subtitle">כל הרכישות במערכת</p>
        </div>
        <div className="actions">
          <button type="button" className="btn btn-primary" onClick={() => setAdding(true)}>＋ רישום תשלום ידני</button>
        </div>
      </div>
      <FilterBar found={t?.count} on={!isAll(status) || !isAll(method) || Boolean(month)} onClear={() => { setStatus(ALL); setMethod(ALL); setMonth(''); }}>
        <MultiSelect options={optionsOf(PURCHASE_STATUS)} value={status} onChange={setStatus} all="כל הסטטוסים" many="סטטוסים" />
        <MultiSelect options={optionsOf(METHODS)} value={method} onChange={setMethod} all="כל אמצעי התשלום" many="אמצעי תשלום" />
        <MonthFilter value={month} onChange={setMonth} />
      </FilterBar>
      {t && (
        <div className="stat-grid">
          <div className="card stat"><small>רכישות ברשימה</small><b>{t.count}</b></div>
          <div className="card stat"><small>שולמו / ניתנו</small><b>{t.paid_count}</b></div>
          <div className="card stat"><small>הכנסות</small><b>{shekel(t.paid_agorot)}</b></div>
          <div className="card stat"><small>הנחות</small><b>{shekel(t.discount_agorot)}</b></div>
        </div>
      )}
      <div className="card table-wrap">
        {data ? <PurchaseTable items={data.items} showAccount onLinkGame={setLinking} /> : <Loading />}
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
  settings_update: 'עדכון הגדרות', area_invite: 'הזמנה לאזור מוסד', area_uninvite: 'ביטול כניסה לאזור מוסד', area_delete: 'מחיקת אזור מוסד', game_open: 'פתיחת משחק למוסד', game_self_run: 'הרשאת הפעלה למוסד', load_test: 'בדיקת עומס', coupon_create: 'קופון חדש', coupon_update: 'עדכון קופון', coupon_delete: 'מחיקת קופון',
  coupon_send: 'שליחת קופון במייל', coupon_fail: 'ניסיון קופון כושל', idea_pack_create: 'רשימת רעיונות חדשה', idea_pack_update: 'עדכון רשימת רעיונות',
  idea_pack_delete: 'מחיקת רשימת רעיונות', idea_pack_cover: 'תמונה של משחק מוכן', idea_pack_pricing: 'כרטיס משחק בדף המחירים', blog_order: 'סידור הבלוג', blog_pin: 'המאמר שבראש הבלוג', idea_pack_order: 'סידור הרשימות והמשחקים המוכנים', idea_pack_tags: 'תגיות של משחקים מוכנים', idea_pack_boost: 'הקפצה ופרסום', idea_pack_unboost: 'ביטול הקפצה ופרסום', idea_pack_group: 'כותרת משותפת למשחקים', idea_pack_ungroup: 'ביטול כותרת משותפת', idea_question_create: 'שאלה חדשה ברשימה', idea_question_update: 'עדכון שאלה ברשימה',
  idea_question_delete: 'מחיקת שאלה מרשימה', idea_questions_copy: 'העתקת שאלות לרשימה',
  ticket_reply: 'מענה לפנייה', ticket_close: 'סגירת פנייה', ticket_reopen: 'פתיחת פנייה מחדש', ticket_feedback: 'בקשת משוב',
  ticket_coupon: 'קופון לבקשת רכישה', ticket_payment: 'תשלום בהעברה (מפנייה)', ticket_request: 'פנייה → בקשת רכישה',
  ticket_ignore: 'התעלמות מבקשת תשלום', ticket_unignore: 'החזרת בקשת תשלום',
  account_update: 'עדכון פרטי לקוח', account_password: 'קביעת סיסמה ללקוח', account_delete: 'מחיקת חשבון',
  landing_update: 'עדכון דף הנחיתה', question_flow_update: 'עדכון מהלך הצגת השאלות', wait_page_update: 'עדכון דף ההמתנה ומסך הסיום', legal_update: 'עדכון מסמכים משפטיים', mail_templates_update: 'עדכון נוסח המיילים',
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
  institution: (id) => ['/area/' + id, 'מוסד'],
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
  const [action, setAction] = useState(ALL);
  // טעינה בעמודים: עוד רשומות בגלילה לסוף הטבלה
  const paged = usePaged('/api/admin/audit?' + new URLSearchParams({ action: multiParam(action) }), { onError: (m) => toast(m, 'error') });
  const rows = paged.items;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>יומן פעולות</h1>
          <p className="subtitle">פעולות באזור הניהול, שימוש בקישורי איפוס וניסיונות קופון כושלים</p>
        </div>
      </div>
      <FilterBar found={paged.data?.total} on={!isAll(action)} onClear={() => setAction(ALL)}>
        <MultiSelect options={optionsOf(ACTION_LABEL)} value={action} onChange={setAction} all="כל הפעולות" many="פעולות" />
      </FilterBar>
      <div className="card table-wrap">
        {!rows ? <Loading /> : !rows.length ? <div className="empty">אין רשומות</div> : (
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
