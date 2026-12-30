import SearchField from '../components/SearchField.jsx';
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { api } from '../api.js';
import { useToast } from '../components/Toast.jsx';
import { PRODUCT_KIND, fmtDateTime, fmtValid, localInput, shekel } from '../components/format.js';
import { ReplyBox, TICKET_STATUS, TOPICS, TicketStatus, TicketThread, messagePayload } from '../components/TicketThread.jsx';
import { CouponForm } from './Coupons.jsx';
import Modal from '../components/Modal.jsx';
import { LoadMore, usePaged } from '../components/Paged.jsx';
import MultiSelect, { ALL, multiParam, only, optionsOf } from '../components/MultiSelect.jsx';

// פניות לקוחות (מנהלת): חיפוש וסינון, ההתכתבות המלאה בכל פנייה, מענה (נשלח ללקוח במייל) ושליטה בסטטוס

const SORTS = { updated: 'עדכון אחרון', created: 'תאריך פתיחה', oldest: 'הוותיקות קודם' };
const EMPTY_FILTERS = { q: '', status: ALL, topic: ALL, waiting: false, guest: false, from: '', to: '', sort: 'updated' };

export default function Tickets() {
  const toast = useToast();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const account = params.get('account') || '';   // מדף הלקוח: הפניות של לקוח אחד
  // מלוח הבקרה: ?waiting=1 (ממתינות למענה), ?topic=billing (בקשות תשלום בהעברה)
  const [f, setF] = useState(() => ({ ...EMPTY_FILTERS, waiting: params.get('waiting') === '1', topic: params.get('topic') ? only(params.get('topic')) : ALL }));
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));

  // טעינה בעמודים (עוד פניות בגלילה לסוף הטבלה). חיפוש טקסט – אחרי הפסקה קצרה בהקלדה
  const paged = usePaged('/api/admin/tickets?' + new URLSearchParams({ ...f, status: multiParam(f.status), topic: multiParam(f.topic), waiting: f.waiting ? '1' : '', guest: f.guest ? '1' : '', account }),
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
          <button type="button" className={`btn btn-sm ${f.guest ? 'btn-gold' : 'btn-outline'}`} onClick={() => setF((x) => ({ ...x, guest: !x.guest }))}
            title='פניות שנשלחו מ"צור קשר" באתר בלי להתחבר'>
            בלי חשבון
          </button>
        </div>
      </div>

      <div className="card toolbar ticket-filters">
        <SearchField placeholder="חיפוש: נושא, תוכן, מייל, שם, טלפון או מספר פנייה" aria-label="חיפוש פניות" value={f.q} onChange={(q) => setF((x) => ({ ...x, q }))} found={data?.total} />
        <MultiSelect options={optionsOf(TICKET_STATUS)} value={f.status} onChange={(status) => setF((x) => ({ ...x, status }))} all="כל הסטטוסים" many="סטטוסים" pair />
        <MultiSelect options={optionsOf(TOPICS)} value={f.topic} onChange={(topic) => setF((x) => ({ ...x, topic }))} all="כל התחומים" many="תחומים" />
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
              <tr><th>#</th><th>נושא</th><th>לקוח</th><th className="col-opt">תחום</th><th>סטטוס</th><th className="col-opt">הודעות</th><th>עדכון אחרון</th></tr>
            </thead>
            <tbody>
              {data.items.map((t) => (
                <tr key={t.id} className={`is-link ${t.admin_unread ? 'is-unread' : ''}`} onClick={() => navigate(`/admin/tickets/${t.id}`)}>
                  <td className="num">{t.id}</td>
                  <td>
                    <Link to={`/admin/tickets/${t.id}`} onClick={(e) => e.stopPropagation()}>{t.subject}</Link>
                    {t.admin_unread && <span className="badge ticket-new">חדש</span>}
                    {t.request && (
                      <span className={`badge ${t.request.coupon_id ? 'acc-active' : 'transfer-badge'}`}>
                        {t.request.coupon_id ? 'קופון נשלח' : '🏦 בקשת רכישה'}
                      </span>
                    )}
                    {t.file_count > 0 && <span className="sub-note" title="קבצים מצורפים"> 📎{t.file_count}</span>}
                    <div className="sub-note ticket-preview">{t.preview}</div>
                  </td>
                  <td className="ticket-who">
                    {t.account_id
                      ? <Link to={`/admin/customers/${t.account_id}`} onClick={(e) => e.stopPropagation()}>{t.account_name || t.email}</Link>
                      : (t.account_name || '—')}
                    {t.guest && <span className="badge ticket-guest" title='נשלחה מ"צור קשר" באתר בלי להתחבר'>בלי חשבון</span>}
                    <div className="sub-note" dir="ltr">{t.email}</div>
                  </td>
                  <td className="col-opt">{t.topic_label}</td>
                  <td className="ticket-status">
                    <TicketStatus status={t.status} />
                    {t.status === 'open' && t.last_author === 'customer' && <div className="sub-note ticket-waiting">ממתינה למענה</div>}
                  </td>
                  <td className="num col-opt">{t.message_count}</td>
                  <td className="nowrap">{fmtDateTime(t.updated_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {data && <LoadMore {...paged} count={data.items.length} total={data.total} />}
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
  const [changingProduct, setChangingProduct] = useState(false);   // בחירת חבילה אחרת לבקשה (לפני שנוצר קופון)
  const [paying, setPaying] = useState(false);   // רישום התשלום לבקשה שכבר יש בה קופון
  const [askingFeedback, setAskingFeedback] = useState(false);   // חלון בקשת המשוב
  const [mailCount, setMailCount] = useState(null);   // כמה מיילים נשלחו בפנייה (יומן המיילים)

  // בקשת רכישה שעוד לא נשלח בה קופון – המענה (פרטי ההעברה) לא סוגר את הפנייה
  const apply = useCallback((d) => {
    setData(d);
    setCloseOnReply(!(d.ticket.request && !d.ticket.request.coupon_id));
  }, []);
  const load = useCallback(() => api(`/api/admin/tickets/${id}`).then(apply).catch((e) => setError(e.message)), [id, apply]);
  useEffect(() => { load(); }, [load]);
  // מונה המיילים – מתעדכן אחרי כל פעולה (מענה, בקשת משוב, סגירה עם קופון...)
  useEffect(() => {
    if (!data) return;
    api(`/api/admin/mails?ticket=${id}&limit=1`).then((r) => setMailCount(r.total)).catch(() => {});
  }, [id, data]);
  // החבילות ופרטי ההעברה – בכל פנייה (גם פנייה כללית יכולה להפוך לבקשת רכישה)
  useEffect(() => {
    api('/api/admin/products').then(setProducts).catch(() => {});
    api('/api/admin/settings').then((s) => setTransferDetails(s.transfer_details || '')).catch(() => {});
  }, []);

  const reply = async (body, files) => {
    try {
      const r = await api(`/api/admin/tickets/${id}/reply`, { method: 'POST', body: messagePayload({ body, close: closeOnReply }, files) });
      apply(r);
      if (r.coupon_sent) toast('המענה נשמר בפנייה, והלקוח קיבל מייל "יש לך קופון" עם הקוד');
      else toast(r.sent ? 'המענה נשלח ללקוח במייל' : 'המענה נשמר, אבל שליחת המייל נכשלה', r.sent ? 'ok' : 'error');
      return true;
    } catch (err) {
      toast(err.message, 'error');
      return false;
    }
  };

  // יצירת קופון לבקשה: הקוד לפי המייל של הלקוח (מה שלפני ה-@), חינם, לחבילה המבוקשת, רק למייל של הלקוח, שימוש אחד,
  // במספר המשתתפים שביקש, ובתוקף לפי החבילה (מעכשיו: שעות התוקף של כרטיס לאירוע / אורך המנוי)
  const openCoupon = async (tk = data.ticket) => {
    const r = tk.request;
    const hours = couponHours(r);
    let code = '';   // לא הצליח – ריק = קוד אקראי בשמירה
    try {
      code = (await api(`/api/admin/coupons/code-from-email?email=${encodeURIComponent(tk.email || '')}`)).code;
    } catch { /* קוד אקראי */ }
    setCouponDraft({
      code, kind: 'free', value: '0', product_ids: [r.product_id], allowed_emails: tk.email || '',
      max_uses: '1', per_account: 1, max_players: String(r.players || ''), valid_from: '',
      valid_until: hours ? localInput(Date.now() + hours * 3600 * 1000) : '', active: true,
      note: `העברה בנקאית – פנייה #${tk.id}`,
    });
  };

  // pay – { amount (₪), ref } מהטופס: התשלום נרשם בהכנסות יחד עם קישור הקופון
  const couponSaved = async (c, pay) => {
    setCouponDraft(null);
    try {
      const r = await api(`/api/admin/tickets/${id}/coupon`, {
        method: 'POST', body: { coupon_id: c.id, amount: pay?.amount ?? '', ref: pay?.ref ?? '' },
      });
      apply(r);
      setCloseOnReply(true);
      setDraft({ text: couponMessage(r.ticket, c) });
      if (r.payment_error) toast(`הקופון נוצר, אבל רישום התשלום נכשל: ${r.payment_error}`, 'error');
      else toast(`הקופון נוצר${r.payment ? ` והתשלום (${shekel(r.payment.paid_agorot)}) נרשם בהכנסות` : ''}. ההודעה עם הקוד מוכנה למטה – בשליחה והסגירה הלקוח יקבל מייל "יש לך קופון"`);
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  // פנייה כללית → בקשת רכישה (או החלפת החבילה), ואז הפעולה שנבחרה: פרטי ההעברה למענה / יצירת קופון
  const setRequest = async (productId, players, action) => {
    try {
      const r = await api(`/api/admin/tickets/${id}/request`, { method: 'POST', body: { product_id: productId, players } });
      apply(r);
      setChangingProduct(false);
      if (action === 'details') setDraft({ text: transferMessage(r.ticket, transferDetails), append: true });
      else if (action === 'coupon') await openCoupon(r.ticket);
      else toast('החבילה עודכנה');
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const setStatus = async (status) => {
    setBusy(true);
    try {
      const r = await api(`/api/admin/tickets/${id}/status`, { method: 'POST', body: { status } });
      apply(r);
      if (r.coupon_sent) toast('הפנייה נסגרה, והלקוח קיבל מייל "יש לך קופון" עם הקוד');
      if (r.coupon_failed) toast('הפנייה נסגרה, אבל שליחת המייל "יש לך קופון" נכשלה', 'error');
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  if (error) return <div className="alert alert-error">{error}</div>;
  if (!data) return <p className="subtitle">טוען…</p>;
  const t = data.ticket;
  const lastFeedback = data.messages.filter((m) => m.kind === 'feedback').at(-1);
  // קופון שעוד לא נשלח עליו מייל – יישלח כשהפנייה נסגרת (במענה שסוגר: במקום מייל המענה הרגיל)
  const couponPending = Boolean(t.request?.coupon_id && !t.request.coupon_mailed_at);
  const replyNote = t.guest ? 'המענה יישלח במייל לפונה (שאין לו חשבון באתר) ויישמר כאן. אם יענה למייל – התשובה תגיע לתיבת המייל שלך.'
    : !couponPending ? 'המענה יישלח ללקוח במייל ויישמר בפנייה.'
    : closeOnReply ? 'המענה יישמר בפנייה, ובמקום מייל המענה הרגיל הלקוח יקבל מייל "יש לך קופון" עם הקוד.'
      : 'המענה יישלח ללקוח במייל ויישמר בפנייה. מייל "יש לך קופון" יישלח כשהפנייה תיסגר.';
  return (
    <>
      <div className="page-head">
        <div>
          <Link to="/admin/tickets" className="crumbs">פניות ‹</Link>
          <h1>{t.subject}</h1>
          <p className="subtitle">
            פנייה #{t.id} · {t.topic_label} · נפתחה {fmtDateTime(t.created_at)}
            {t.closed_at && t.status === 'closed' && <> · נסגרה {fmtDateTime(t.closed_at)}</>}
            {lastFeedback && <> · בקשת משוב נשלחה {fmtDateTime(lastFeedback.created_at)}</>}
          </p>
        </div>
        <div className="actions">
          {/* בקשת משוב מובילה לפנייה באזור האישי – לפונה בלי חשבון אין כזה */}
          {!t.guest && (
            <button type="button" className="btn btn-outline btn-sm" disabled={!t.email} onClick={() => setAskingFeedback(true)}
              title={!t.email ? 'ללקוח של הפנייה אין כתובת מייל' : 'מייל ללקוח שמבקש את המשוב שלו. לפני השליחה אפשר לשנות את הנוסח'}>
              ✉ {lastFeedback ? 'בקשת משוב שוב' : 'בקשת משוב'}
            </button>
          )}
          <TicketStatus status={t.status} />
          {t.status === 'open'
            ? <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => setStatus('closed')}>סגירת הפנייה</button>
            : <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => setStatus('open')}>פתיחה מחדש</button>}
        </div>
      </div>

      <div className="card ticket-customer">
        <b>{t.account_name || 'לקוח'}</b>
        {t.guest && <span className="badge ticket-guest" title='נשלחה מ"צור קשר" באתר בלי להתחבר'>בלי חשבון</span>}
        <span dir="ltr">{t.email}</span>
        {t.account_phone && <span dir="ltr">{t.account_phone}</span>}
        {!t.guest && <Link to={`/admin/customers/${t.account_id}`}>לכרטיס הלקוח</Link>}
        {!t.guest && <Link to={`/admin/tickets?account=${t.account_id}`}>כל הפניות של הלקוח</Link>}
        <Link to={`/admin/mail-log?ticket=${t.id}`}>✉ מיילים בפנייה{mailCount != null ? ` (${mailCount})` : ''}</Link>
      </div>
      {t.guest && (
        <p className="hint">
          הפנייה נשלחה מ"צור קשר" באתר בלי להתחבר. הקבצים שצורפו נבדקו (רק תמונות / PDF אמיתיים, בלי קוד) ונפתחים רק כאן.
          כדי לרכוש חבילה או לממש קופון, הפונה צריך/ה להירשם לאתר עם המייל הזה.
        </p>
      )}

      {t.request && !changingProduct && (
        <RequestCard
          ticket={t} messages={data.messages} transferDetails={transferDetails}
          onDetails={() => setDraft({ text: transferMessage(t, transferDetails), append: true })}
          onCoupon={() => openCoupon()}
          onResend={() => setDraft({ text: couponMessage(t, { code: t.request.coupon_code, valid_until: t.request.coupon_valid_until }) })}
          onChangeProduct={() => setChangingProduct(true)}
          onPayment={() => setPaying(true)}
        />
      )}
      {(!t.request || changingProduct) && !t.guest && (
        <PurchaseSetup
          products={products} request={t.request} onPick={setRequest} onCancel={changingProduct ? () => setChangingProduct(false) : null}
        />
      )}

      <TicketThread messages={data.messages} viewer="admin" customerName={t.account_name} fileBase={`/api/admin/tickets/${t.id}/files`} />
      <ReplyBox label="מענה ללקוח" submitLabel="שליחת מענה" note={replyNote} onSend={reply} draft={draft}>
        <label className="check-line ticket-close-check">
          <input type="checkbox" checked={closeOnReply} onChange={(e) => setCloseOnReply(e.target.checked)} />
          לסגור את הפנייה עם המענה
        </label>
      </ReplyBox>

      <CouponForm
        item={couponDraft} products={products} onClose={() => setCouponDraft(null)} onSaved={couponSaved} mail={false}
        payment={t.request ? { amount: String((t.request.price_agorot || 0) / 100) } : null}
        intro={<div className="alert alert-ok">הפרטים מולאו לפי הבקשה: קוד לפי המייל של הלקוח, חינם, לחבילה שביקשו, רק למייל של הלקוח, שימוש אחד ומספר המשתתפים שביקשו{t.request && couponHours(t.request) ? `, ובתוקף ${validityLabel(t.request)} מעכשיו` : ''}. אפשר לשנות לפני השמירה. אחרי השמירה חוזרים לפנייה, וכשסוגרים אותה הלקוח מקבל מייל "יש לך קופון".</div>}
      />
      <TicketPaymentDialog
        open={paying} ticket={t} onClose={() => setPaying(false)}
        onDone={(r) => { setPaying(false); apply(r); toast(`התשלום (${shekel(r.payment.paid_agorot)}) נרשם בהכנסות`); }}
      />
      <FeedbackDialog
        open={askingFeedback} ticket={t} onClose={() => setAskingFeedback(false)}
        onSent={(r) => { setAskingFeedback(false); apply(r); toast('בקשת המשוב נשלחה ללקוח במייל'); }}
      />
    </>
  );
}

// { שדה: הנוסח הקבוע עם הפרטים של הלקוח }
const original = (fields) => Object.fromEntries(fields.map((f) => [f.id, f.value]));

// בקשת משוב ללקוח: הנוסח הקבוע (ניהול מערכת ← מיילים) נפתח עם הפרטים של הלקוח, לעריכה ולתצוגה מקדימה לפני השליחה.
// השינויים כאן חלים רק על המייל הזה
function FeedbackDialog({ open, ticket, onClose, onSent }) {
  const [fields, setFields] = useState(null);   // [{ id, label, multiline, required, value }] – value: הנוסח הקבוע עם הפרטים של הלקוח
  const [text, setText] = useState({});         // { שדה: טקסט } – מה שיישלח
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return undefined;
    let live = true;
    setFields(null);
    setPreview(null);
    setError('');
    api(`/api/admin/tickets/${ticket.id}/feedback`)
      .then((r) => { if (live) { setFields(r.fields); setText(original(r.fields)); } })
      .catch((e) => { if (live) setError(e.message); });
    return () => { live = false; };
  }, [open, ticket.id]);

  // תצוגה מקדימה – רגע אחרי שמפסיקים להקליד (כששדה חובה ריק נשארת התצוגה הקודמת)
  useEffect(() => {
    if (!open || !fields) return undefined;
    const timer = setTimeout(() => {
      api(`/api/admin/tickets/${ticket.id}/feedback/preview`, { method: 'POST', body: { text } }).then(setPreview).catch(() => {});
    }, 350);
    return () => clearTimeout(timer);
  }, [open, fields, text, ticket.id]);

  const empty = (fields || []).filter((f) => f.required && !(text[f.id] || '').trim());
  const changed = (fields || []).some((f) => text[f.id] !== f.value);
  const setField = (id, value) => setText((x) => ({ ...x, [id]: value }));

  const submit = async () => {
    if (!fields || empty.length || busy) return;
    setBusy(true);
    setError('');
    try {
      onSent(await api(`/api/admin/tickets/${ticket.id}/feedback`, { method: 'POST', body: { text } }));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} title="בקשת משוב" onClose={onClose} onSubmit={submit} className="feedback-dialog"
      footer={<>
        <button type="submit" className="btn btn-primary" disabled={!fields || busy || empty.length > 0}>{busy ? 'שולח…' : '✉ שליחה ללקוח'}</button>
        {changed && <button type="button" className="btn btn-ghost" onClick={() => setText(original(fields))}>↺ חזרה לנוסח הקבוע</button>}
        <button type="button" className="btn btn-ghost" onClick={onClose}>ביטול</button>
      </>}>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      <p className="hint">
        יישלח אל <b dir="ltr">{ticket.email}</b>{ticket.account_name ? ` (${ticket.account_name})` : ''}.
        {' '}זה הנוסח הקבוע עם הפרטים של הלקוח – אפשר לשנות אותו כאן לפני השליחה, והשינויים חלים רק על המייל הזה.
        {' '}את הנוסח הקבוע עורכים ב<Link to="/admin/mail" target="_blank">נוסח המיילים</Link>.
      </p>
      {!fields ? (!error && <p className="subtitle">טוען…</p>) : (
        <div className="me-layout">
          <div>
            {fields.map((f) => {
              const id = `fb-${f.id}`;
              const value = text[f.id] ?? '';
              const missing = f.required && !value.trim();
              const onChange = (e) => setField(f.id, e.target.value);
              return (
                <div key={f.id} className="le-field">
                  <label htmlFor={id}>
                    {f.label}{!f.required && <small> (אפשר להשאיר ריק)</small>}
                    {value !== f.value && (
                      <button type="button" className="link-btn le-reset" onClick={() => setField(f.id, f.value)} title={f.value}>↺ כמו בנוסח הקבוע</button>
                    )}
                  </label>
                  {f.multiline
                    ? <textarea id={id} rows={f.id === 'body' ? 6 : 2} maxLength={3000} value={value} onChange={onChange} aria-invalid={missing} />
                    : <input type="text" id={id} maxLength={3000} value={value} onChange={onChange} aria-invalid={missing}
                      onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault(); }} />}
                  {missing && <span className="field-error">שדה חובה</span>}
                </div>
              );
            })}
          </div>
          <section className="me-preview" aria-label="תצוגה מקדימה">
            {preview ? (
              <>
                <p className="me-subject"><span>נושא:</span> {preview.subject}</p>
                <iframe title="תצוגה מקדימה של המייל" className="me-frame" srcDoc={preview.html} sandbox="" />
              </>
            ) : <p className="subtitle">טוען תצוגה מקדימה…</p>}
          </section>
        </div>
      )}
    </Modal>
  );
}

// פנייה כללית של לקוח שרוצה לרכוש: בוחרים חבילה ומספר משתתפים, והפנייה נעשית בקשת רכישה בהעברה –
// ואז אותן פעולות כמו בבקשה מדף החבילות. request – החבילה הנוכחית (בהחלפת חבילה)
function PurchaseSetup({ products, request, onPick, onCancel }) {
  const [pid, setPid] = useState(request ? String(request.product_id) : '');
  const [players, setPlayers] = useState(request ? String(request.players) : '');
  const [busy, setBusy] = useState(false);
  const list = products.filter((p) => p.active || String(p.id) === pid);
  const product = list.find((p) => String(p.id) === pid);
  const go = async (action) => {
    setBusy(true);
    await onPick(Number(pid), players === '' ? product.max_players : Number(players), action);
    setBusy(false);
  };
  return (
    <section className="card transfer-request transfer-setup" aria-label="רכישה בהעברה בנקאית">
      <b>🏦 {request ? 'החלפת החבילה בבקשה' : 'הלקוח רוצה לרכוש בהעברה בנקאית?'}</b>
      {!request && <p className="hint">בוחרים חבילה ומספר משתתפים, והפנייה נעשית בקשת רכישה: פרטי ההעברה למענה, קופון ללקוח ורישום התשלום בהכנסות.</p>}
      <div className="inline-row">
        <select value={pid} onChange={(e) => { setPid(e.target.value); setPlayers(''); }} aria-label="חבילה">
          <option value="" disabled>בחירת חבילה</option>
          {list.map((p) => <option key={p.id} value={p.id}>{p.name} · {shekel(p.price_agorot)} · עד {p.max_players} משתתפים</option>)}
        </select>
        <input type="number" min={1} value={players} onChange={(e) => setPlayers(e.target.value)} aria-label="מספר משתתפים"
          placeholder={product ? `${product.max_players} משתתפים` : 'משתתפים'} />
      </div>
      <div className="actions">
        {request ? (
          <>
            <button type="button" className="btn btn-primary btn-sm" disabled={!product || busy} onClick={() => go('save')}>שמירה</button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel}>ביטול</button>
          </>
        ) : (
          <>
            <button type="button" className="btn btn-outline btn-sm" disabled={!product || busy} onClick={() => go('details')}>הוספת פרטי ההעברה למענה</button>
            <button type="button" className="btn btn-outline btn-sm" disabled={!product || busy} onClick={() => go('coupon')}>✓ התשלום התקבל – יצירת קופון ללקוח</button>
          </>
        )}
      </div>
    </section>
  );
}

// רישום התשלום בהעברה לבקשה שכבר יש בה קופון (בלי תשלום רשום) – למשל קופון שנוצר לפני שהיה רישום כזה
function TicketPaymentDialog({ open, ticket, onClose, onDone }) {
  const [amount, setAmount] = useState('');
  const [ref, setRef] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    setAmount(String((ticket.request?.price_agorot || 0) / 100));
    setRef('');
    setError('');
  }, [open]);   // ticket – של אותה פנייה
  const submit = async () => {
    setBusy(true);
    try {
      onDone(await api(`/api/admin/tickets/${ticket.id}/payment`, { method: 'POST', body: { amount, ref } }));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open={open} title="רישום התשלום בהכנסות" onClose={onClose} onSubmit={submit}
      footer={<>
        <button type="submit" className="btn btn-primary" disabled={busy}>רישום התשלום</button>
        <button type="button" className="btn btn-ghost" onClick={onClose}>ביטול</button>
      </>}>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      <p className="hint">ההעברה הבנקאית תירשם במכירות ובהכנסות החודש, עם קישור לפנייה הזו. קופון שכבר מומש – הרכישה שלו מתעדכנת לתשלום בהעברה.</p>
      <div className="row">
        <div className="field">
          <label htmlFor="tp-amount">הסכום שהתקבל (₪)</label>
          <input type="number" id="tp-amount" min="1" step="0.01" dir="ltr" required value={amount} onChange={(e) => setAmount(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="tp-ref">מספר אסמכתא <small className="muted">(לא חובה)</small></label>
          <input type="text" id="tp-ref" dir="ltr" maxLength={120} value={ref} onChange={(e) => setRef(e.target.value)} />
        </div>
      </div>
    </Modal>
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

לתשלום של ${shekel(r.price_agorot)} יש להעביר לחשבון:
${details || '[פרטי החשבון]'}

אחרי ההעברה, צרפו כאן בפנייה צילום מסך או PDF של אישור ההעברה. ונשלח אליכם קוד קופון אישי שמפעיל את החבילה.`;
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

בהצלחה במשחק!`;
}

// בקשת רכישה בהעברה: מה ביקשו, איפה זה עומד, ופעולות מהירות
function RequestCard({ ticket, messages, transferDetails, onDetails, onCoupon, onResend, onChangeProduct, onPayment }) {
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
            <button type="button" className="btn btn-ghost btn-sm" onClick={onChangeProduct}>החלפת חבילה</button>
          </>
        )}
        {r.coupon_id && (
          <>
            <span className="code-chip">{r.coupon_code}</span>
            <Link className="btn btn-ghost btn-sm" to={`/admin/coupons?id=${r.coupon_id}`}>לקופון</Link>
            {!r.coupon_used && <button type="button" className="btn btn-outline btn-sm" onClick={onResend}>שליחת הקוד שוב</button>}
            {!r.payment && <button type="button" className="btn btn-outline btn-sm" onClick={onPayment}>💰 רישום התשלום בהכנסות</button>}
          </>
        )}
      </div>
      {r.payment && (
        <p className="hint transfer-paid">
          💰 התשלום נרשם בהכנסות: <b>{shekel(r.payment.paid_agorot)}</b> בהעברה בנקאית
          {r.payment.ref && <> · אסמכתא <b dir="ltr">{r.payment.ref}</b></>}
          {r.payment.paid_at && <> · {fmtDateTime(r.payment.paid_at)}</>}
          {' · '}<Link to="/admin/sales?method=transfer">למכירות</Link>
        </p>
      )}
      {r.coupon_id && (
        <p className="hint">
          {r.coupon_mailed_at && r.coupon_mail_failed_at ? (
            // נכשל ונשלח שוב: שני הזמנים – הלקוח קיבל את המייל רק בזמן השני
            <>✉ מייל "יש לך קופון" נכשל ב-{fmtDateTime(r.coupon_mail_failed_at)} · <b>נשלח ללקוח בפועל ב-{fmtDateTime(r.coupon_mailed_at)}</b></>
          ) : r.coupon_mailed_at ? `✉ מייל "יש לך קופון" נשלח ללקוח ${fmtDateTime(r.coupon_mailed_at)}`
            : r.coupon_mail_failed_at ? (
              <>⚠ מייל "יש לך קופון" נכשל ב-{fmtDateTime(r.coupon_mail_failed_at)}. אפשר לשלוח שוב מ<Link to={`/admin/mail-log?ticket=${ticket.id}`}>המיילים של הפנייה</Link>, או שיישלח שוב כשהפנייה תיסגר</>
            ) : '✉ מייל "יש לך קופון" עם הקוד יישלח ללקוח כשהפנייה תיסגר'}
        </p>
      )}
      {!transferDetails && !r.coupon_id && (
        <p className="hint">טיפ: שמרי את פרטי החשבון פעם אחת ב"מחירים וחבילות", והם יתווספו למענה בלחיצה.</p>
      )}
    </section>
  );
}
