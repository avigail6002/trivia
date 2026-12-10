import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { api } from '../api.js';
import { useToast } from '../components/Toast.jsx';
import { PRODUCT_KIND, fmtDateTime, fmtValid, localInput, shekel } from '../components/format.js';
import { ReplyBox, TICKET_STATUS, TOPICS, TicketStatus, TicketThread, messagePayload } from '../components/TicketThread.jsx';
import { CouponForm } from './Coupons.jsx';
import { LoadMore, usePaged } from '../components/Paged.jsx';

// פניות לקוחות (מנהלת): חיפוש וסינון, ההתכתבות המלאה בכל פנייה, מענה (נשלח ללקוח במייל) ושליטה בסטטוס

const SORTS = { updated: 'עדכון אחרון', created: 'תאריך פתיחה', oldest: 'הוותיקות קודם' };
const EMPTY_FILTERS = { q: '', status: '', topic: '', waiting: false, from: '', to: '', sort: 'updated' };

export default function Tickets() {
  const toast = useToast();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const account = params.get('account') || '';   // מדף הלקוח: הפניות של לקוח אחד
  const [f, setF] = useState(EMPTY_FILTERS);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));

  // טעינה בעמודים (עוד פניות בגלילה לסוף הטבלה). חיפוש טקסט – אחרי הפסקה קצרה בהקלדה
  const paged = usePaged('/api/admin/tickets?' + new URLSearchParams({ ...f, waiting: f.waiting ? '1' : '', account }),
    { delay: 250, onError: (m) => toast(m, 'error') });
  const { data } = paged;

  const filtered = JSON.stringify(f) !== JSON.stringify(EMPTY_FILTERS) || account;
  const c = data?.counts;
  return (
    <>
      <div className="page-head">
        <div>
          <h1>פניות</h1>
          <p className="subtitle">
            {c ? <>{c.open} פתוחות · <b>{c.waiting}</b> ממתינות למענה</> : 'טוען…'}
          </p>
        </div>
        <div className="actions">
          <button type="button" className={`btn btn-sm ${f.waiting ? 'btn-gold' : 'btn-outline'}`} onClick={() => setF((x) => ({ ...x, waiting: !x.waiting }))}>
            ממתינות למענה{c?.waiting ? ` (${c.waiting})` : ''}
          </button>
        </div>
      </div>

      <div className="card toolbar ticket-filters">
        <input type="search" placeholder="חיפוש: נושא, תוכן, מייל, שם, טלפון או מספר פנייה" aria-label="חיפוש פניות" value={f.q} onChange={set('q')} />
        <select value={f.status} onChange={set('status')} aria-label="סינון לפי סטטוס">
          <option value="">כל הסטטוסים</option>
          {Object.entries(TICKET_STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <select value={f.topic} onChange={set('topic')} aria-label="סינון לפי תחום">
          <option value="">כל התחומים</option>
          {Object.entries(TOPICS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <label className="field-inline">
          <span>מתאריך</span>
          <input type="date" value={f.from} onChange={set('from')} aria-label="נפתחה מתאריך" />
        </label>
        <label className="field-inline">
          <span>עד</span>
          <input type="date" value={f.to} onChange={set('to')} aria-label="נפתחה עד תאריך" />
        </label>
        <select value={f.sort} onChange={set('sort')} aria-label="מיון">
          {Object.entries(SORTS).map(([k, l]) => <option key={k} value={k}>מיון: {l}</option>)}
        </select>
        {filtered && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setF(EMPTY_FILTERS); if (account) setParams({}); }}>
            ניקוי הסינון
          </button>
        )}
      </div>
      {account && data?.items[0] && (
        <p className="hint">מוצגות רק הפניות של {data.items[0].account_name || data.items[0].email}</p>
      )}

      <div className="card table-wrap">
        {!data ? <p className="subtitle">טוען…</p> : !data.items.length ? <div className="empty">אין פניות {filtered ? 'שמתאימות לסינון' : 'עדיין'}</div> : (
          <table className="table ticket-table">
            <thead>
              <tr><th>#</th><th>נושא</th><th>לקוח</th><th>תחום</th><th>סטטוס</th><th>הודעות</th><th>עדכון אחרון</th></tr>
            </thead>
            <tbody>
              {data.items.map((t) => (
                <tr key={t.id} className={`is-link ${t.admin_unread ? 'is-unread' : ''}`} onClick={() => navigate(`/admin/manage/tickets/${t.id}`)}>
                  <td className="num">{t.id}</td>
                  <td>
                    <Link to={`/admin/manage/tickets/${t.id}`} onClick={(e) => e.stopPropagation()}>{t.subject}</Link>
                    {t.admin_unread && <span className="badge ticket-new">חדש</span>}
                    {t.request && (
                      <span className={`badge ${t.request.coupon_id ? 'acc-active' : 'transfer-badge'}`}>
                        {t.request.coupon_id ? 'קופון נשלח' : '🏦 בקשת רכישה'}
                      </span>
                    )}
                    {t.file_count > 0 && <span className="sub-note" title="קבצים מצורפים"> 📎{t.file_count}</span>}
                    <div className="sub-note ticket-preview">{t.preview}</div>
                  </td>
                  <td>
                    {t.account_id
                      ? <Link to={`/admin/manage/customers/${t.account_id}`} onClick={(e) => e.stopPropagation()}>{t.account_name || t.email}</Link>
                      : (t.account_name || '—')}
                    <div className="sub-note" dir="ltr">{t.email}</div>
                  </td>
                  <td>{t.topic_label}</td>
                  <td>
                    <TicketStatus status={t.status} />
                    {t.status === 'open' && t.last_author === 'customer' && <div className="sub-note ticket-waiting">ממתינה למענה</div>}
                  </td>
                  <td className="num">{t.message_count}</td>
                  <td className="nowrap">{fmtDateTime(t.updated_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {data && <LoadMore {...paged} count={data.items.length} />}
      </div>
    </>
  );
}

export function TicketDetail() {
  const { id } = useParams();
  const toast = useToast();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [closeOnReply, setCloseOnReply] = useState(true);   // ברירת מחדל: המענה סוגר את הפנייה (בבקשת רכישה – רק אחרי הקופון)
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState(null);           // טקסט מוכן לתיבת המענה
  const [couponDraft, setCouponDraft] = useState(null);   // טופס הקופון עם פרטי הבקשה
  const [products, setProducts] = useState([]);
  const [transferDetails, setTransferDetails] = useState('');

  // בקשת רכישה שעוד לא נשלח בה קופון – המענה (פרטי ההעברה) לא סוגר את הפנייה
  const apply = useCallback((d) => {
    setData(d);
    setCloseOnReply(!(d.ticket.request && !d.ticket.request.coupon_id));
  }, []);
  const load = useCallback(() => api(`/api/admin/tickets/${id}`).then(apply).catch((e) => setError(e.message)), [id, apply]);
  useEffect(() => { load(); }, [load]);
  const hasRequest = Boolean(data?.ticket.request);
  useEffect(() => {
    if (!hasRequest) return;
    api('/api/admin/products').then(setProducts).catch(() => {});
    api('/api/admin/settings').then((s) => setTransferDetails(s.transfer_details || '')).catch(() => {});
  }, [hasRequest]);

  const reply = async (body, files) => {
    try {
      const r = await api(`/api/admin/tickets/${id}/reply`, { method: 'POST', body: messagePayload({ body, close: closeOnReply }, files) });
      apply(r);
      toast(r.sent ? 'המענה נשלח ללקוח במייל' : 'המענה נשמר, אבל שליחת המייל נכשלה', r.sent ? 'ok' : 'error');
      return true;
    } catch (err) {
      toast(err.message, 'error');
      return false;
    }
  };

  // יצירת קופון לבקשה: חינם, לחבילה המבוקשת, רק למייל של הלקוח, שימוש אחד, במספר המשתתפים שביקש,
  // ובתוקף לפי החבילה (מעכשיו: שעות התוקף של כרטיס לאירוע / אורך המנוי)
  const openCoupon = () => {
    const r = data.ticket.request;
    const hours = couponHours(r);
    setCouponDraft({
      code: '', kind: 'free', value: '0', product_ids: [r.product_id], allowed_emails: data.ticket.email || '',
      max_uses: '1', per_account: 1, max_players: String(r.players || ''), valid_from: '',
      valid_until: hours ? localInput(Date.now() + hours * 3600 * 1000) : '', active: true,
      note: `העברה בנקאית – פנייה #${data.ticket.id}`,
    });
  };

  const couponSaved = async (c) => {
    setCouponDraft(null);
    try {
      apply(await api(`/api/admin/tickets/${id}/coupon`, { method: 'POST', body: { coupon_id: c.id } }));
      setCloseOnReply(true);
      setDraft({ text: couponMessage(data.ticket, c) });
      toast('הקופון נוצר. ההודעה עם הקוד מוכנה למטה – בדקי ושלחי');
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const setStatus = async (status) => {
    setBusy(true);
    try {
      apply(await api(`/api/admin/tickets/${id}/status`, { method: 'POST', body: { status } }));
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  if (error) return <div className="alert alert-error">{error}</div>;
  if (!data) return <p className="subtitle">טוען…</p>;
  const t = data.ticket;
  return (
    <>
      <div className="page-head">
        <div>
          <Link to="/admin/manage/tickets" className="crumbs">פניות ‹</Link>
          <h1>{t.subject}</h1>
          <p className="subtitle">
            פנייה #{t.id} · {t.topic_label} · נפתחה {fmtDateTime(t.created_at)}
            {t.closed_at && t.status === 'closed' && <> · נסגרה {fmtDateTime(t.closed_at)}</>}
          </p>
        </div>
        <div className="actions">
          <TicketStatus status={t.status} />
          {t.status === 'open'
            ? <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => setStatus('closed')}>סגירת הפנייה</button>
            : <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => setStatus('open')}>פתיחה מחדש</button>}
        </div>
      </div>

      <div className="card ticket-customer">
        <b>{t.account_name || 'לקוח'}</b>
        <span dir="ltr">{t.email}</span>
        {t.account_phone && <span dir="ltr">{t.account_phone}</span>}
        <Link to={`/admin/manage/customers/${t.account_id}`}>לכרטיס הלקוח</Link>
        <Link to={`/admin/manage/tickets?account=${t.account_id}`}>כל הפניות של הלקוח</Link>
      </div>

      {t.request && (
        <RequestCard
          ticket={t} messages={data.messages} transferDetails={transferDetails}
          onDetails={() => setDraft({ text: transferMessage(t, transferDetails), append: true })}
          onCoupon={openCoupon}
          onResend={() => setDraft({ text: couponMessage(t, { code: t.request.coupon_code, valid_until: t.request.coupon_valid_until }) })}
        />
      )}

      <TicketThread messages={data.messages} viewer="admin" customerName={t.account_name} fileBase={`/api/admin/tickets/${t.id}/files`} />
      <ReplyBox label="מענה ללקוח" submitLabel="שליחת מענה" note="המענה יישלח ללקוח במייל ויישמר בפנייה." onSend={reply} draft={draft}>
        <label className="check-line ticket-close-check">
          <input type="checkbox" checked={closeOnReply} onChange={(e) => setCloseOnReply(e.target.checked)} />
          לסגור את הפנייה עם המענה
        </label>
      </ReplyBox>

      <CouponForm
        item={couponDraft} products={products} onClose={() => setCouponDraft(null)} onSaved={couponSaved}
        intro={<div className="alert alert-ok">הפרטים מולאו לפי הבקשה: חינם, לחבילה שביקשו, רק למייל של הלקוח, שימוש אחד ומספר המשתתפים שביקשו{t.request && couponHours(t.request) ? `, ובתוקף ${validityLabel(t.request)} מעכשיו` : ''}. אפשר לשנות לפני השמירה.</div>}
      />
    </>
  );
}

// כמה זמן הקופון של בקשה בתוקף: כרטיס לאירוע – שעות התוקף של החבילה; מנוי – אורך המנוי (מימוש מאוחר יותר ממילא היה "מבזבז" מנוי)
function couponHours(r) {
  if (r.product_kind === 'subscription') return r.period_days > 0 ? r.period_days * 24 : 0;
  return r.valid_hours > 0 ? r.valid_hours : 0;
}
function validityLabel(r) {
  if (r.product_kind === 'subscription') return r.period_days === 1 ? 'יום אחד' : `${r.period_days} ימים`;
  return r.valid_hours % 24 === 0 && r.valid_hours >= 72 ? `${r.valid_hours / 24} ימים` : `${r.valid_hours} שעות`;
}

const hello = (t) => `שלום${t.account_name ? ` ${t.account_name}` : ''},`;

// הודעה עם פרטי ההעברה (מההגדרות במחירים וחבילות)
function transferMessage(t, details) {
  const r = t.request;
  return `${hello(t)}
תודה על הבקשה לחבילה "${r.product_name}" עד ${r.players} משתתפים.

לתשלום של ${shekel(r.price_agorot)} יש להעביר לחשבון:
${details || '[פרטי החשבון]'}

אחרי ההעברה, צרפו כאן בפנייה צילום מסך או PDF של אישור ההעברה. כשנאשר את קבלת התשלום תקבלו קוד קופון אישי שמפעיל את החבילה.`;
}

// הודעה עם קוד הקופון
function couponMessage(t, c) {
  const r = t.request;
  return `${hello(t)}
קיבלנו את התשלום, תודה! 🎉

קוד הקופון האישי שלך: ${c.code}
הקוד מפעיל את החבילה "${r.product_name}" עד ${r.players} משתתפים.
${c.valid_until ? `הקוד בתוקף עד ${fmtValid(c.valid_until)} – יש לממש אותו עד אז.
` : ''}
איך מממשים: נכנסים ל"החשבון שלי", ובחבילה לוחצים "כבר קיבלתי קוד קופון" ומזינים את הקוד (אפשר גם ישר מהכפתור "למימוש הקוד" בראש הפנייה הזו, או בחלון "פתיחת הלובי" כשמתחילים משחק).

בהצלחה באירוע!`;
}

// בקשת רכישה בהעברה: מה ביקשו, איפה זה עומד, ופעולות מהירות
function RequestCard({ ticket, messages, transferDetails, onDetails, onCoupon, onResend }) {
  const r = ticket.request;
  const proof = messages.some((m) => m.author === 'customer' && m.files?.length);
  const answered = messages.some((m) => m.kind === 'message' && m.author === 'admin');
  const stage = r.coupon_id
    ? (r.coupon_used ? 'הקופון מומש – החבילה פעילה אצל הלקוח' : 'הקופון נשלח, הלקוח עוד לא מימש אותו')
    : proof ? 'הלקוח צירף אסמכתא – לבדוק שהכסף התקבל וליצור קופון'
      : answered ? 'ממתינה להעברה ולאסמכתא מהלקוח' : 'בקשה חדשה – לשלוח פרטי העברה';
  return (
    <section className="card transfer-request" aria-label="בקשת רכישה בהעברה">
      <div className="transfer-product">
        <div>
          <b>🏦 בקשת רכישה בהעברה: {r.product_name}</b>
          <span className="sub-note">
            {PRODUCT_KIND[r.product_kind] || ''} · <b>עד {r.players} משתתפים</b>
            {r.product_players && r.product_players !== r.players ? ` (בחבילה: עד ${r.product_players})` : ''}
          </span>
        </div>
        {r.price_agorot != null && <span className="transfer-price">{shekel(r.price_agorot)}</span>}
      </div>
      <p className={`transfer-stage ${proof && !r.coupon_id ? 'is-action' : ''}`}>{stage}</p>
      <div className="actions">
        {!r.coupon_id && (
          <>
            <button type="button" className="btn btn-outline btn-sm" onClick={onDetails}
              title={transferDetails ? '' : 'אפשר לשמור את פרטי החשבון במחירים וחבילות'}>
              הוספת פרטי ההעברה למענה
            </button>
            <button type="button" className={`btn btn-sm ${proof ? 'btn-primary' : 'btn-outline'}`} onClick={onCoupon}>
              ✓ התשלום התקבל – יצירת קופון ללקוח
            </button>
          </>
        )}
        {r.coupon_id && (
          <>
            <span className="code-chip">{r.coupon_code}</span>
            <Link className="btn btn-ghost btn-sm" to={`/admin/manage/coupons?id=${r.coupon_id}`}>לקופון</Link>
            {!r.coupon_used && <button type="button" className="btn btn-outline btn-sm" onClick={onResend}>שליחת הקוד שוב</button>}
          </>
        )}
      </div>
      {!transferDetails && !r.coupon_id && (
        <p className="hint">טיפ: שמרי את פרטי החשבון פעם אחת ב"מחירים וחבילות", והם יתווספו למענה בלחיצה.</p>
      )}
    </section>
  );
}
