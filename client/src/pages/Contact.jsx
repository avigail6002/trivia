import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { api } from '../api.js';
import { useToast } from '../components/Toast.jsx';
import { fmtDateTime } from '../components/format.js';
import { ReplyBox, TOPICS, TicketStatus, TicketThread } from '../components/TicketThread.jsx';

// צור קשר (לקוח): הפניות שלי, פנייה חדשה וההתכתבות בכל פנייה. כל הודעה נשלחת לצוות במייל ונשמרת כאן

// נושא מוצע לפנייה חדשה לפי התחום (?topic=)
const SUGGESTED_SUBJECT = { activate: 'אני רוצה להפעיל משחק' };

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
        <Link className="btn btn-primary" to="/admin/contact/new">+ פנייה חדשה</Link>
      </div>
      {!items ? <p className="subtitle">טוען…</p> : !items.length ? (
        <div className="card empty">
          עוד לא שלחת פניות.
          <div style={{ marginTop: 12 }}><Link className="btn btn-primary" to="/admin/contact/new">כתיבת פנייה</Link></div>
        </div>
      ) : (
        <div className="card table-wrap">
          <table className="table ticket-table">
            <thead>
              <tr><th>#</th><th>נושא</th><th>תחום</th><th>סטטוס</th><th>עדכון אחרון</th></tr>
            </thead>
            <tbody>
              {items.map((t) => (
                <tr key={t.id} className={t.customer_unread ? 'is-unread' : ''}>
                  <td className="num">{t.id}</td>
                  <td>
                    <Link to={`/admin/contact/${t.id}`}>{t.subject}</Link>
                    {t.customer_unread && <span className="badge ticket-new">מענה חדש</span>}
                    <div className="sub-note ticket-preview">{t.preview}</div>
                  </td>
                  <td>{t.topic_label}</td>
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
  const [form, setForm] = useState({ topic: initialTopic, subject: SUGGESTED_SUBJECT[initialTopic] || '', body: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const { ticket } = await api('/api/tickets', { method: 'POST', body: form });
      toast('הפנייה נשלחה. נחזור אליך בהקדם');
      navigate(`/admin/contact/${ticket.id}`, { replace: true });
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <>
      <div className="page-head">
        <div>
          <Link to="/admin/contact" className="crumbs">צור קשר ‹</Link>
          <h1>פנייה חדשה</h1>
          <p className="subtitle">נחזור אליך במייל, וכל ההתכתבות תישמר כאן</p>
        </div>
      </div>
      <form className="card ticket-new-form" onSubmit={submit}>
        {error && <div className="alert alert-error" role="alert">{error}</div>}
        <div className="field">
          <label htmlFor="t-topic">תחום</label>
          <select id="t-topic" value={form.topic} onChange={set('topic')}>
            {Object.entries(TOPICS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="t-subject">נושא</label>
          <input type="text" id="t-subject" maxLength={150} required value={form.subject} onChange={set('subject')} />
        </div>
        <div className="field">
          <label htmlFor="t-body">ההודעה</label>
          <textarea id="t-body" rows={7} maxLength={5000} required value={form.body} onChange={set('body')}
            placeholder={form.topic === 'activate' ? 'ספרו לנו על האירוע: מתי, כמה משתתפים בערך…' : ''} />
        </div>
        <div className="actions">
          <button type="submit" className="btn btn-primary" disabled={busy || !form.subject.trim() || !form.body.trim()}>{busy ? 'שולח…' : 'שליחת הפנייה'}</button>
          <Link className="btn btn-ghost" to="/admin/contact">ביטול</Link>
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

  const send = async (body) => {
    try {
      setData(await api(`/api/tickets/${id}/messages`, { method: 'POST', body: { body } }));
      toast('ההודעה נשלחה');
      return true;
    } catch (err) {
      toast(err.message, 'error');
      return false;
    }
  };

  if (error) return <div className="alert alert-error">{error}</div>;
  if (!data) return <p className="subtitle">טוען…</p>;
  const t = data.ticket;
  return (
    <>
      <div className="page-head">
        <div>
          <Link to="/admin/contact" className="crumbs">צור קשר ‹</Link>
          <h1>{t.subject}</h1>
          <p className="subtitle">פנייה #{t.id} · {t.topic_label} · נפתחה {fmtDateTime(t.created_at)}</p>
        </div>
        <TicketStatus status={t.status} />
      </div>
      <TicketThread messages={data.messages} viewer="customer" />
      <ReplyBox
        label="הודעה נוספת"
        submitLabel="שליחה"
        note={t.status === 'closed' ? 'הפנייה סגורה. שליחת הודעה תפתח אותה מחדש.' : ''}
        onSend={send}
      />
    </>
  );
}
