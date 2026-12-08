import { useState } from 'react';
import TOPICS from '../../../shared/ticket-topics.json';
import { fmtDateTime } from './format.js';

// פניות (צור קשר): רכיבים משותפים ללקוח ולמנהלת
export { TOPICS };

export const TICKET_STATUS = { open: 'פתוחה', closed: 'נסגרה' };

export const TicketStatus = ({ status }) => (
  <span className={`badge ticket-${status}`}>{TICKET_STATUS[status] || status}</span>
);

const EVENT_TEXT = { closed: 'הפנייה נסגרה', reopened: 'הפנייה נפתחה מחדש' };

// כל מהלך הפנייה: הודעות ואירועי סטטוס. viewer: 'customer' | 'admin' – קובע איך נקרא כל צד
export function TicketThread({ messages, viewer, customerName = '' }) {
  const who = (author) => (author === 'admin'
    ? (viewer === 'admin' ? 'מענה 7-בום' : 'צוות 7-בום')
    : (viewer === 'customer' ? 'אני' : customerName || 'הלקוח'));
  return (
    <ol className="ticket-thread">
      {messages.map((m) => (m.kind === 'message' ? (
        <li key={m.id} className={`ticket-msg from-${m.author}`}>
          <div className="ticket-msg-head">
            <b>{who(m.author)}</b>
            <span className="sub-note">{fmtDateTime(m.created_at)}</span>
            {viewer === 'admin' && m.emailed && <span className="sub-note" title="נשלח גם במייל">✉ נשלח במייל</span>}
          </div>
          <div className="ticket-msg-body">{m.body}</div>
        </li>
      ) : (
        <li key={m.id} className={`ticket-event ev-${m.kind}`}>
          <span>{EVENT_TEXT[m.kind] || m.kind}</span> · <span className="sub-note">{fmtDateTime(m.created_at)}</span>
        </li>
      )))}
    </ol>
  );
}

// תיבת כתיבה. children – תוספות מעל הכפתור (למשל "לסגור עם המענה"). onSend(body) מחזיר Promise
export function ReplyBox({ label, placeholder, submitLabel, note, onSend, children }) {
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    if (!body.trim() || busy) return;
    setBusy(true);
    try {
      if (await onSend(body.trim())) setBody('');
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="card ticket-reply" onSubmit={submit}>
      <label htmlFor="ticket-body">{label}</label>
      <textarea id="ticket-body" rows={5} maxLength={5000} value={body} placeholder={placeholder} onChange={(e) => setBody(e.target.value)} />
      {note && <p className="hint">{note}</p>}
      <div className="ticket-reply-foot">
        {children}
        <button type="submit" className="btn btn-primary" disabled={busy || !body.trim()}>{busy ? 'שולח…' : submitLabel}</button>
      </div>
    </form>
  );
}
