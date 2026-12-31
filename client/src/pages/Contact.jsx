import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { api } from '../api.js';
import { useToast } from '../components/Toast.jsx';
import { fmtDateTime, shekel } from '../components/format.js';
import { FilePicker, ReplyBox, TOPICS, TicketStatus, TicketThread, fileDropHandlers, messagePayload } from '../components/TicketThread.jsx';
import { TransferSteps } from '../components/TransferRequest.jsx';
import Loading from '../components/Loading.jsx';
import { useLanding } from './SiteHeader.jsx';

// צור קשר (לקוח): הפניות שלי, פנייה חדשה וההתכתבות בכל פנייה. כל הודעה נשלחת לצוות במייל ונשמרת כאן

// נושא מוצע לפנייה חדשה לפי התחום (?topic=)
const SUGGESTED_SUBJECT = { activate: 'אני רוצה להפעיל משחק' };
const PLACEHOLDER = {
  activate: 'ספרו לנו על האירוע: מתי, כמה משתתפים בערך…',
};

export default function Contact() {
  const toast = useToast();
  const [items, setItems] = useState(null);

  useEffect(() => { api('/api/tickets').then(setItems).catch((e) => toast(e.message, 'error')); }, [toast]);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>צור קשר</h1>
          <p className="subtitle">הפניות שלך והמענים שקיבלת. המענים נשלחים גם למייל שלך</p>
        </div>
        <Link className="btn btn-primary" to="/tickets/new">+ פנייה חדשה</Link>
      </div>
      {!items ? <Loading /> : !items.length ? (
        <div className="card empty">
          עוד לא שלחת פניות.
          <div style={{ marginTop: 12 }}><Link className="btn btn-primary" to="/tickets/new">כתיבת פנייה</Link></div>
        </div>
      ) : (
        <div className="card table-wrap">
          <table className="table ticket-table ticket-mine">
            <thead>
              <tr><th>#</th><th>נושא</th><th>תחום</th><th>סטטוס</th><th>עדכון אחרון</th></tr>
            </thead>
            <tbody>
              {items.map((t) => (
                <tr key={t.id} className={t.customer_unread ? 'is-unread' : ''}>
                  <td className="num">{t.id}</td>
                  <td>
                    <Link to={`/tickets/${t.id}`}>{t.subject}</Link>
                    {t.customer_unread && <span className="badge ticket-new">מענה חדש</span>}
                    <div className="sub-note ticket-preview">{t.preview}</div>
                  </td>
                  <td className="ticket-topic">{t.topic_label}</td>
                  <td><TicketStatus status={t.status} /></td>
                  <td className="nowrap">{fmtDateTime(t.updated_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

export function ContactNew() {
  const navigate = useNavigate();
  const toast = useToast();
  const [params] = useSearchParams();
  const initialTopic = Object.hasOwn(TOPICS, params.get('topic') || '') ? params.get('topic') : 'general';
  const [form, setForm] = useState({ topic: initialTopic, subject: null, body: null });   // null – עוד לא נגעו בשדה: מוצג הנוסח המוצע לתחום
  const { c } = useLanding();
  // מוסדות וקבוצות: נוסח מוכן להצעת מחיר, אותו אחד כמו בטופס שבאתר (ניהול ← דפי האתר ← צור קשר). השורה הראשונה – הנושא
  const org = form.topic === 'org';
  const [quoteSubject, ...quoteBody] = org ? c.t('contact.quote').split('\n') : [];
  const template = { subject: quoteSubject ?? SUGGESTED_SUBJECT[form.topic] ?? '', body: quoteBody.join('\n') };
  const subject = form.subject ?? template.subject;
  const body = form.body ?? template.body;
  const hint = org ? c.t('contact.quote', 'hint') : '';
  const [files, setFiles] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    if (org && subject.trim() === template.subject.trim() && body.trim() === template.body.trim()) { setError(hint || 'נא להשלים את הפרטים בהודעה'); return; }
    setError('');
    setBusy(true);
    try {
      const { ticket } = await api('/api/tickets', { method: 'POST', body: messagePayload({ ...form, subject, body }, files) });
      toast('הפנייה נשלחה. נחזור אליך בהקדם');
      navigate(`/tickets/${ticket.id}`, { replace: true });
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <>
      <div className="page-head">
        <div>
          <Link to="/tickets" className="crumbs">צור קשר ‹</Link>
          <h1>פנייה חדשה</h1>
          <p className="subtitle">נחזור אליך במייל, וכל ההתכתבות תישמר כאן</p>
        </div>
      </div>
      <form className="card ticket-new-form" onSubmit={submit} {...fileDropHandlers(files, setFiles, setError)}>
        {error && <div className="alert alert-error" role="alert">{error}</div>}
        <div className="field">
          <label htmlFor="t-topic">תחום</label>
          <select id="t-topic" value={form.topic} onChange={set('topic')}>
            {Object.entries(TOPICS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </div>
        <div className="field">
          {hint && <p className="subtitle">{hint}</p>}
          <label htmlFor="t-subject">נושא</label>
          <input type="text" id="t-subject" maxLength={150} required value={subject} onChange={set('subject')} />
        </div>
        <div className="field">
          <label htmlFor="t-body">ההודעה</label>
          <textarea id="t-body" rows={7} maxLength={5000} required value={body} onChange={set('body')}
            placeholder={PLACEHOLDER[form.topic] || ''} />
        </div>
        <div className="field">
          <FilePicker value={files} onChange={setFiles} onError={setError} note="עד 5 תמונות או קובצי PDF (למשל אישור העברה), עד 8MB לקובץ" />
        </div>
        <div className="actions">
          <button type="submit" className="btn btn-primary" disabled={busy || !subject.trim() || !body.trim()}>{busy ? 'שולח…' : 'שליחת הפנייה'}</button>
          <Link className="btn btn-ghost" to="/tickets">ביטול</Link>
        </div>
      </form>
    </>
  );
}

export function ContactTicket() {
  const { id } = useParams();
  const toast = useToast();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(() => api(`/api/tickets/${id}`).then(setData).catch((e) => setError(e.message)), [id]);
  useEffect(() => { load(); }, [load]);

  const send = async (body, files) => {
    try {
      setData(await api(`/api/tickets/${id}/messages`, { method: 'POST', body: messagePayload({ body }, files) }));
      toast(files.length ? 'ההודעה והקבצים נשלחו' : 'ההודעה נשלחה');
      return true;
    } catch (err) {
      toast(err.message, 'error');
      return false;
    }
  };

  if (error) return <div className="alert alert-error">{error}</div>;
  if (!data) return <Loading />;
  const t = data.ticket;
  return (
    <>
      <div className="page-head">
        <div>
          <Link to="/tickets" className="crumbs">צור קשר ‹</Link>
          <h1>{t.subject}</h1>
          <p className="subtitle">פנייה #{t.id} · {t.topic_label} · נפתחה {fmtDateTime(t.created_at)}</p>
        </div>
        <TicketStatus status={t.status} />
      </div>
      {t.request && <RequestProgress ticket={t} messages={data.messages} />}
      <TicketThread messages={data.messages} viewer="customer" fileBase={`/api/tickets/${t.id}/files`} />
      <ReplyBox
        label="הודעה נוספת"
        submitLabel="שליחה"
        note={t.status === 'closed' ? 'הפנייה סגורה. שליחת הודעה תפתח אותה מחדש.' : ''}
        fileHint={t.request && !t.request.coupon_id ? 'העברתם את התשלום? צרפו כאן צילום מסך או PDF של אישור ההעברה.' : ''}
        onSend={send}
      />
    </>
  );
}

// בקשת רכישה בהעברה: באיזה שלב הבקשה ומה עושים עכשיו
function RequestProgress({ ticket, messages }) {
  const r = ticket.request;
  const answered = messages.some((m) => m.kind === 'message' && m.author === 'admin');
  const proof = messages.some((m) => m.author === 'customer' && m.files?.length);
  const step = r.coupon_id ? (r.coupon_used ? 5 : 4) : proof ? 4 : answered ? 3 : 2;
  const NOW = {
    2: 'קיבלנו את הבקשה. נחזור אליך בקרוב עם פרטי החשבון להעברה.',
    3: 'אחרי שתעבירו את התשלום, צרפו כאן למטה צילום של אישור ההעברה.',
    4: 'קיבלנו את האסמכתא. כשנאשר שהתשלום התקבל, יישלח אליך קוד קופון אישי.',
  };
  return (
    <section className="card transfer-status" aria-label="מצב הבקשה">
      <div className="transfer-product">
        <div>
          <b>בקשת רכישה: {r.product_name}</b>
          <span className="sub-note">עד {r.players} משתתפים</span>
        </div>
        {r.price_agorot != null && <span className="transfer-price">{shekel(r.price_agorot)}</span>}
      </div>
      <TransferSteps current={step} compact />
      {r.coupon_code ? (
        <div className="transfer-coupon">
          <span>{r.coupon_used ? 'הקופון מומש והחבילה פעילה 🎉' : 'התשלום אושר! קוד הקופון שלך:'}</span>
          <span className="code-chip">{r.coupon_code}</span>
          {!r.coupon_used && (
            <Link className="btn btn-primary btn-sm" to={`/account?buy=${r.product_id}&code=${encodeURIComponent(r.coupon_code)}`}>
              למימוש הקוד
            </Link>
          )}
        </div>
      ) : (
        <p className="transfer-now">{NOW[step]}</p>
      )}
    </section>
  );
}
