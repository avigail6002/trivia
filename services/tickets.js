// פניות (צור קשר): הלקוח פותח פנייה ומוסיף הודעות, המנהלת עונה. כל הודעה נשלחת במייל לצד השני ונשמרת כאן.
// סטטוס: מענה של המנהלת סוגר את הפנייה (ברירת מחדל, אפשר לבחור להשאיר פתוחה); הודעה חדשה של הלקוח פותחת אותה שוב.
// שינויי סטטוס נשמרים כאירועים (kind = closed | reopened) כדי שכל מהלך הפנייה יופיע בהיסטוריה
const { db } = require('../db');
const { tx } = require('./game');
const TOPICS = require('../shared/ticket-topics.json');

const MAX_SUBJECT = 150;
const MAX_BODY = 5000;

class TicketError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

const clean = (v) => String(v ?? '').replace(/\r\n/g, '\n').trim();

function validateBody(v) {
  const body = clean(v);
  if (!body) throw new TicketError('נא לכתוב הודעה');
  if (body.length > MAX_BODY) throw new TicketError(`ההודעה ארוכה מדי (עד ${MAX_BODY} תווים)`);
  return body;
}

function validateNew(input = {}) {
  const topic = Object.hasOwn(TOPICS, input.topic) ? input.topic : 'general';
  const subject = clean(input.subject).replace(/\s+/g, ' ');
  if (!subject) throw new TicketError('נא לכתוב נושא לפנייה');
  if (subject.length > MAX_SUBJECT) throw new TicketError(`הנושא ארוך מדי (עד ${MAX_SUBJECT} תווים)`);
  return { topic, subject, body: validateBody(input.body) };
}

const TICKET_SQL = `SELECT t.*, a.email, a.name AS account_name, a.phone AS account_phone,
    (SELECT COUNT(*) FROM ticket_messages m WHERE m.ticket_id = t.id AND m.kind = 'message') AS message_count,
    (SELECT m.body FROM ticket_messages m WHERE m.ticket_id = t.id AND m.kind = 'message' ORDER BY m.id DESC LIMIT 1) AS last_body
  FROM tickets t LEFT JOIN accounts a ON a.id = t.account_id`;

const toTicket = (r) => (r ? {
  id: r.id, account_id: r.account_id, topic: r.topic, topic_label: TOPICS[r.topic] || r.topic, subject: r.subject,
  status: r.status, last_author: r.last_author, admin_unread: Boolean(r.admin_unread), customer_unread: Boolean(r.customer_unread),
  created_at: r.created_at, updated_at: r.updated_at, closed_at: r.closed_at, message_count: r.message_count,
  preview: String(r.last_body || '').slice(0, 140), email: r.email, account_name: r.account_name, account_phone: r.account_phone,
} : null);

const get = (id) => toTicket(db.prepare(`${TICKET_SQL} WHERE t.id = ?`).get(Number(id)));

const messages = (ticketId) => db.prepare(`SELECT id, kind, author, body, emailed, created_at FROM ticket_messages
  WHERE ticket_id = ? ORDER BY id`).all(Number(ticketId)).map((m) => ({ ...m, emailed: Boolean(m.emailed) }));

const forAccount = (accountId) =>
  db.prepare(`${TICKET_SQL} WHERE t.account_id = ? ORDER BY t.updated_at DESC, t.id DESC`).all(Number(accountId)).map(toTicket);

function insertMessage(ticketId, kind, author, authorId, body = '') {
  const r = db.prepare('INSERT INTO ticket_messages (ticket_id, kind, author, author_id, body) VALUES (?, ?, ?, ?, ?)')
    .run(ticketId, kind, author, authorId ?? null, body);
  return Number(r.lastInsertRowid);
}

function setStatusRow(ticketId, status) {
  db.prepare(`UPDATE tickets SET status = ?, closed_at = CASE WHEN ? = 'closed' THEN datetime('now','localtime') ELSE NULL END,
    updated_at = datetime('now','localtime') WHERE id = ?`).run(status, status, ticketId);
}

// פנייה חדשה של לקוח. מחזיר { ticket, messageId, body } (body – ההודעה כפי שנשמרה)
function create(accountId, input) {
  const { topic, subject, body } = validateNew(input);
  return tx(() => {
    const r = db.prepare('INSERT INTO tickets (account_id, topic, subject) VALUES (?, ?, ?)').run(accountId, topic, subject);
    const id = Number(r.lastInsertRowid);
    const messageId = insertMessage(id, 'message', 'customer', accountId, body);
    return { ticket: get(id), messageId, body };
  });
}

// הודעה של הלקוח בפנייה קיימת – פנייה סגורה נפתחת מחדש
function customerMessage(ticket, accountId, text) {
  const body = validateBody(text);
  return tx(() => {
    if (ticket.status === 'closed') {
      insertMessage(ticket.id, 'reopened', 'customer', accountId);
      setStatusRow(ticket.id, 'open');
    }
    const messageId = insertMessage(ticket.id, 'message', 'customer', accountId, body);
    db.prepare(`UPDATE tickets SET last_author = 'customer', admin_unread = 1, updated_at = datetime('now','localtime')
      WHERE id = ?`).run(ticket.id);
    return { ticket: get(ticket.id), messageId, body };
  });
}

// מענה של המנהלת. close (ברירת מחדל true) – הפנייה נסגרת עם המענה
function adminReply(ticket, adminId, text, { close = true } = {}) {
  const body = validateBody(text);
  return tx(() => {
    const messageId = insertMessage(ticket.id, 'message', 'admin', adminId, body);
    db.prepare(`UPDATE tickets SET last_author = 'admin', customer_unread = 1, admin_unread = 0,
      updated_at = datetime('now','localtime') WHERE id = ?`).run(ticket.id);
    if (close && ticket.status !== 'closed') {
      insertMessage(ticket.id, 'closed', 'admin', adminId);
      setStatusRow(ticket.id, 'closed');
    }
    return { ticket: get(ticket.id), messageId, body };
  });
}

// שינוי סטטוס ידני (המנהלת)
function setStatus(ticket, status, adminId) {
  if (!['open', 'closed'].includes(status)) throw new TicketError('סטטוס לא תקין');
  if (ticket.status === status) return ticket;
  return tx(() => {
    insertMessage(ticket.id, status === 'closed' ? 'closed' : 'reopened', 'admin', adminId);
    setStatusRow(ticket.id, status);
    return get(ticket.id);
  });
}

const markEmailed = (messageId) => db.prepare('UPDATE ticket_messages SET emailed = 1 WHERE id = ?').run(messageId);

// side: 'admin' | 'customer' – הצד שפתח את הפנייה ראה את כל ההודעות
function markRead(ticketId, side) {
  const col = side === 'admin' ? 'admin_unread' : 'customer_unread';
  db.prepare(`UPDATE tickets SET ${col} = 0 WHERE id = ? AND ${col} = 1`).run(Number(ticketId));
}

const SORTS = {
  updated: 't.updated_at DESC, t.id DESC',
  created: 't.created_at DESC, t.id DESC',
  oldest: 't.updated_at ASC, t.id ASC',
};

// רשימה לאזור הניהול.
// q: חיפוש בנושא, בתוכן ההודעות, במייל / בשם / בטלפון של הלקוח, או מספר פנייה (#12)
// status: open | closed. waiting: רק פניות שהלקוח כתב בהן אחרון (ממתינות למענה). topic, account, from/to (YYYY-MM-DD)
function list({ q = '', status = '', topic = '', waiting = false, account = null, from = '', to = '', sort = 'updated' } = {}) {
  const where = [];
  const params = [];
  const text = String(q || '').trim();
  if (text) {
    const idMatch = /^#?(\d+)$/.exec(text);
    const like = `%${text}%`;
    where.push(`(t.subject LIKE ? OR a.email LIKE ? OR a.name LIKE ? OR a.phone LIKE ?
      OR EXISTS (SELECT 1 FROM ticket_messages m WHERE m.ticket_id = t.id AND m.body LIKE ?)${idMatch ? ' OR t.id = ?' : ''})`);
    params.push(like, like, like, like, like);
    if (idMatch) params.push(Number(idMatch[1]));
  }
  if (['open', 'closed'].includes(status)) { where.push('t.status = ?'); params.push(status); }
  if (Object.hasOwn(TOPICS, topic)) { where.push('t.topic = ?'); params.push(topic); }
  if (waiting) where.push(`t.status = 'open' AND t.last_author = 'customer'`);
  if (account) { where.push('t.account_id = ?'); params.push(Number(account)); }
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(from || ''))) { where.push('substr(t.created_at, 1, 10) >= ?'); params.push(from); }
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(to || ''))) { where.push('substr(t.created_at, 1, 10) <= ?'); params.push(to); }
  const order = SORTS[sort] || SORTS.updated;
  return db.prepare(`${TICKET_SQL} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY ${order} LIMIT 500`)
    .all(...params).map(toTicket);
}

// מונים: לתפריט ולוח הבקרה של המנהלת
function counts() {
  return db.prepare(`SELECT
      COALESCE(SUM(status = 'open'), 0) AS open,
      COALESCE(SUM(status = 'open' AND last_author = 'customer'), 0) AS waiting,
      COALESCE(SUM(admin_unread), 0) AS unread
    FROM tickets`).get();
}

// מספר הפניות עם מענה שהלקוח עוד לא ראה
const unreadFor = (accountId) =>
  db.prepare('SELECT COUNT(*) AS n FROM tickets WHERE account_id = ? AND customer_unread = 1').get(Number(accountId)).n;

module.exports = {
  TOPICS, TicketError, validateNew, get, messages, forAccount, create, customerMessage, adminReply, setStatus,
  markEmailed, markRead, list, counts, unreadFor,
};
