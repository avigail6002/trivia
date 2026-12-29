import { useEffect, useId, useRef, useState } from 'react';
import TOPICS from '../../../shared/ticket-topics.json';
import { fmtDateTime } from './format.js';

// פניות (צור קשר): רכיבים משותפים ללקוח ולמנהלת
export { TOPICS };

export const TICKET_STATUS = { open: 'פתוחה', closed: 'נסגרה' };

export const TicketStatus = ({ status }) => (
  <span className={`badge ticket-${status}`}>{TICKET_STATUS[status] || status}</span>
);

const EVENT_TEXT = { closed: 'הפנייה נסגרה', reopened: 'הפנייה נפתחה מחדש' };
// בקשת משוב שנשלחה במייל: המנהלת רואה גם מה נשלח; הלקוח מגיע לכאן מהכפתור שבמייל
const FEEDBACK_TEXT = { admin: '✉ נשלחה ללקוח בקשת משוב', customer: '✉ ביקשנו את המשוב שלך – אפשר לכתוב אותו כאן למטה' };

export const MAX_FILES = 5;
const MAX_SIZE = 8 * 1024 * 1024;
const ACCEPT = 'image/jpeg,image/png,image/webp,image/gif,application/pdf';

export function fileSize(n) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

// קבצים מצורפים להודעה: תמונה ממוזערת / סמל PDF, צפייה (בלשונית חדשה) והורדה. base – כתובת הקבצים של הפנייה
export function FileList({ files, base }) {
  if (!files?.length) return null;
  return (
    <ul className="ticket-files">
      {files.map((f) => {
        const url = `${base}/${f.id}`;
        const image = f.mime.startsWith('image/');
        return (
          <li key={f.id} className="ticket-file">
            <a href={url} target="_blank" rel="noopener" className="ticket-file-thumb" title="צפייה">
              {image ? <img src={url} alt="" loading="lazy" /> : <span aria-hidden="true">PDF</span>}
            </a>
            <div className="ticket-file-info">
              <span className="ticket-file-name" dir="auto" title={f.name}>{f.name}</span>
              <span className="sub-note">{fileSize(f.size)}</span>
              <span className="ticket-file-actions">
                <a href={url} target="_blank" rel="noopener">צפייה</a>
                <a href={`${url}?download=1`} download={f.name}>הורדה</a>
              </span>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

// מה קרה עם המייל על ההודעה (למנהלת בלבד). מייל שנכשל ונשלח שוב – שני הזמנים, כדי לא לומר ללקוח
// "קיבלת מייל ב-X" כשהוא קיבל אותו בפועל ב-Y. author – מי כתב: מענה שלך נשלח ללקוח, הודעה של הלקוח – התראה אלייך
export function MailNote({ m }) {
  const [to, failed, sent] = m.author === 'admin' ? ['המייל ללקוח', 'נכשל', 'נשלח'] : ['ההתראה אלייך במייל', 'נכשלה', 'נשלחה'];
  if (m.email_failed_at && m.emailed) {
    return (
      <span className="sub-note mail-note is-late">
        ✉ {to} {failed} ב-{fmtDateTime(m.email_failed_at)} · <b>{sent} בפועל ב-{fmtDateTime(m.emailed_at)}</b>
      </span>
    );
  }
  if (m.email_failed_at) {
    return <span className="sub-note mail-note is-failed">⚠ {to} {failed} ({fmtDateTime(m.email_failed_at)}) – אפשר לשלוח שוב מ"מיילים שנשלחו"</span>;
  }
  if (m.emailed) {
    return <span className="sub-note mail-note" title={m.emailed_at ? `נשלח ${fmtDateTime(m.emailed_at)}` : 'נשלח גם במייל'}>✉ נשלח במייל</span>;
  }
  return null;
}

// כל מהלך הפנייה: הודעות ואירועי סטטוס. viewer: 'customer' | 'admin' – קובע איך נקרא כל צד. fileBase – כתובת הקבצים
export function TicketThread({ messages, viewer, customerName = '', fileBase = '' }) {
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
            {viewer === 'admin' && <MailNote m={m} />}
          </div>
          {m.body && <div className="ticket-msg-body">{m.body}</div>}
          <FileList files={m.files} base={fileBase} />
        </li>
      ) : m.kind === 'feedback' ? (
        <li key={m.id} className="ticket-event ev-feedback">
          <span>{FEEDBACK_TEXT[viewer]}</span> · <span className="sub-note">{fmtDateTime(m.created_at)}</span>
          {viewer === 'admin' && m.email_failed_at && <> · <MailNote m={m} /></>}
          {viewer === 'admin' && m.body && (
            <details className="ticket-event-details">
              <summary>מה נשלח</summary>
              <div className="ticket-msg-body">{m.body}</div>
            </details>
          )}
        </li>
      ) : (
        <li key={m.id} className={`ticket-event ev-${m.kind}`}>
          <span>{EVENT_TEXT[m.kind] || m.kind}</span> · <span className="sub-note">{fmtDateTime(m.created_at)}</span>
        </li>
      )))}
    </ol>
  );
}

// הוספת קבצים (שנבחרו, הודבקו או נגררו) לרשימה: רק תמונות / PDF עד maxSize (8MB), עד maxFiles (MAX_FILES).
// onChange לפני onError: מי שמנקה את השגיאה ב-onChange (ReplyBox) לא ימחק את השגיאה החדשה
function addFiles(value, list, onChange, onError, { maxFiles = MAX_FILES, maxSize = MAX_SIZE } = {}) {
  const picked = [...list];
  const ok = picked.filter((f) => ACCEPT.split(',').includes(f.type) && f.size <= maxSize);
  onChange([...value, ...ok].slice(0, maxFiles));
  if (ok.length < picked.length) onError?.(`אפשר לצרף רק תמונות או PDF, עד ${Math.round(maxSize / 1024 / 1024)}MB לקובץ`);
  else if (value.length + ok.length > maxFiles) onError?.(`אפשר לצרף עד ${maxFiles} קבצים בהודעה`);
}

// הדבקת צילום מסך (Ctrl+V) וגרירת קבצים אל הטופס. מחזיר מאזינים ל-<form>. limits – { maxFiles, maxSize } (רשות)
export function fileDropHandlers(value, onChange, onError, limits) {
  return {
    onPaste: (e) => {
      const cd = e.clipboardData;
      // טקסט שהועתק (גם כשמגיעה איתו תמונה, למשל מאקסל או מוורד) – מודבק כרגיל
      if (!cd?.files?.length || cd.types.includes('text/plain')) return;
      e.preventDefault();
      addFiles(value, cd.files, onChange, onError, limits);
    },
    // בלי זה הדפדפן פותח את הקובץ שנגרר במקום הדף (והטקסט שנכתב הולך לאיבוד)
    onDragOver: (e) => { if (e.dataTransfer?.types?.includes('Files')) e.preventDefault(); },
    onDrop: (e) => {
      if (!e.dataTransfer?.files?.length) return;
      e.preventDefault();
      addFiles(value, e.dataTransfer.files, onChange, onError, limits);
    },
  };
}

// בחירת קבצים לצירוף (תמונות / PDF). value – מערך File, onChange(מערך חדש), onError(הודעה).
// maxFiles / maxSize – מגבלות אחרות מברירת המחדל (בטופס הציבורי: 3 קבצים של עד 5MB)
export function FilePicker({ value, onChange, onError, label = '📎 צירוף קובץ', maxFiles = MAX_FILES, maxSize = MAX_SIZE, note = '' }) {
  const inputRef = useRef(null);
  const id = useId();
  const add = (e) => {
    const picked = [...e.target.files];
    e.target.value = '';
    addFiles(value, picked, onChange, onError, { maxFiles, maxSize });
  };
  return (
    <div className="file-picker">
      <input ref={inputRef} type="file" id={id} multiple accept={ACCEPT} onChange={add} hidden />
      <button type="button" className="btn btn-outline" onClick={() => inputRef.current.click()} disabled={value.length >= maxFiles}>
        {label}
      </button>
      {value.length === 0 && <span className="sub-note">{note && <>{note}<br /></>}<span className="fp-paste">אפשר גם להדביק צילום מסך (Ctrl+V) או לגרור לכאן</span></span>}
      {value.length > 0 && (
        <ul className="file-picker-list">
          {value.map((f, i) => (
            <li key={`${f.name}-${i}`}>
              <span dir="auto">{f.name}</span> <span className="sub-note">{fileSize(f.size)}</span>
              <button type="button" className="link-btn" aria-label={`הסרת ${f.name}`} onClick={() => onChange(value.filter((_, j) => j !== i))}>×</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// גוף הבקשה: JSON רגיל, או FormData כשיש קבצים
export function messagePayload(fields, files = []) {
  if (!files.length) return fields;
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) if (v !== undefined && v !== null) fd.append(k, String(v));
  for (const f of files) fd.append('files', f);
  return fd;
}

// תיבת כתיבה. children – תוספות מעל הכפתור (למשל "לסגור עם המענה").
// onSend(body, files) מחזיר Promise<boolean>. draft – טקסט שממלאים מבחוץ (למשל הודעה מוכנה עם קוד הקופון)
export function ReplyBox({ label, placeholder, submitLabel, note, onSend, children, draft = null, fileHint = '' }) {
  const [body, setBody] = useState('');
  const [files, setFiles] = useState([]);
  const [fileError, setFileError] = useState('');
  const [busy, setBusy] = useState(false);
  const areaRef = useRef(null);
  useEffect(() => {
    if (draft == null) return;
    setBody((b) => (draft.append && b.trim() ? `${b.trimEnd()}\n\n${draft.text}` : draft.text));
    areaRef.current?.focus();
    areaRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [draft]);
  const submit = async (e) => {
    e.preventDefault();
    if ((!body.trim() && !files.length) || busy) return;
    setBusy(true);
    try {
      if (await onSend(body.trim(), files)) { setBody(''); setFiles([]); setFileError(''); }
    } finally {
      setBusy(false);
    }
  };
  const changeFiles = (v) => { setFiles(v); setFileError(''); };
  return (
    <form className="card ticket-reply" onSubmit={submit} {...fileDropHandlers(files, changeFiles, setFileError)}>
      <label htmlFor="ticket-body">{label}</label>
      <textarea ref={areaRef} id="ticket-body" rows={5} maxLength={5000} value={body} placeholder={placeholder} onChange={(e) => setBody(e.target.value)} />
      <FilePicker value={files} onChange={changeFiles} onError={setFileError} />
      {fileError && <p className="hint hint-error">{fileError}</p>}
      {fileHint && <p className="hint">{fileHint}</p>}
      {note && <p className="hint">{note}</p>}
      <div className="ticket-reply-foot">
        {children}
        <button type="submit" className="btn btn-primary" disabled={busy || (!body.trim() && !files.length)}>{busy ? 'שולח…' : submitLabel}</button>
      </div>
    </form>
  );
}
