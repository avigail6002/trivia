import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { api } from '../api.js';
import { useToast } from '../components/Toast.jsx';
import { fmtDateTime } from '../components/format.js';
import { ReplyBox, TICKET_STATUS, TOPICS, TicketStatus, TicketThread } from '../components/TicketThread.jsx';

// פניות לקוחות (מנהלת): חיפוש וסינון, ההתכתבות המלאה בכל פנייה, מענה (נשלח ללקוח במייל) ושליטה בסטטוס

const SORTS = { updated: 'עדכון אחרון', created: 'תאריך פתיחה', oldest: 'הוותיקות קודם' };
const EMPTY_FILTERS = { q: '', status: '', topic: '', waiting: false, from: '', to: '', sort: 'updated' };

export default function Tickets() {
  const toast = useToast();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const account = params.get('account') || '';   // מדף הלקוח: הפניות של לקוח אחד
  const [f, setF] = useState(EMPTY_FILTERS);
  const [data, setData] = useState(null);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));

  useEffect(() => {
    // חיפוש טקסט – אחרי הפסקה קצרה בהקלדה
    const t = setTimeout(() => {
      const qs = new URLSearchParams({ ...f, waiting: f.waiting ? '1' : '', account });
      api('/api/admin/tickets?' + qs).then(setData).catch((e) => toast(e.message, 'error'));
    }, 250);
    return () => clearTimeout(t);
  }, [f, account, toast]);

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
      </div>
    </>
  );
}

export function TicketDetail() {
  const { id } = useParams();
  const toast = useToast();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [closeOnReply, setCloseOnReply] = useState(true);   // ברירת מחדל: המענה סוגר את הפנייה
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => api(`/api/admin/tickets/${id}`).then(setData).catch((e) => setError(e.message)), [id]);
  useEffect(() => { load(); }, [load]);

  const reply = async (body) => {
    try {
      const r = await api(`/api/admin/tickets/${id}/reply`, { method: 'POST', body: { body, close: closeOnReply } });
      setData(r);
      setCloseOnReply(true);
      toast(r.sent ? 'המענה נשלח ללקוח במייל' : 'המענה נשמר, אבל שליחת המייל נכשלה', r.sent ? 'ok' : 'error');
      return true;
    } catch (err) {
      toast(err.message, 'error');
      return false;
    }
  };

  const setStatus = async (status) => {
    setBusy(true);
    try {
      setData(await api(`/api/admin/tickets/${id}/status`, { method: 'POST', body: { status } }));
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

      <TicketThread messages={data.messages} viewer="admin" customerName={t.account_name} />
      <ReplyBox label="מענה ללקוח" submitLabel="שליחת מענה" note="המענה יישלח ללקוח במייל ויישמר בפנייה." onSend={reply}>
        <label className="check-line ticket-close-check">
          <input type="checkbox" checked={closeOnReply} onChange={(e) => setCloseOnReply(e.target.checked)} />
          לסגור את הפנייה עם המענה
        </label>
      </ReplyBox>
    </>
  );
}
