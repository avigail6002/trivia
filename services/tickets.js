// פניות (צור קשר): הלקוח פותח פנייה ומוסיף הודעות, המנהלת עונה. כל הודעה נשלחת במייל לצד השני ונשמרת כאן.
// סטטוס: מענה של המנהלת סוגר את הפנייה (ברירת מחדל, אפשר לבחור להשאיר פתוחה); הודעה חדשה של הלקוח פותחת אותה שוב.
// שינויי סטטוס נשמרים כאירועים (kind = closed | reopened) כדי שכל מהלך הפנייה יופיע בהיסטוריה, וכך גם בקשת משוב שנשלחה (feedback).
// לכל הודעה אפשר לצרף קבצים (ticketFiles). בקשת רכישה בהעברה (req_product_id, req_players) היא פנייה בתחום billing;
// אחרי אישור התשלום המנהלת יוצרת קופון אישי ומקשרת אותו לפנייה (req_coupon_id)
const { db } = require('../db');
const { tx } = require('./game');
const files = require('./ticketFiles');
const products = require('./products');
const coupons = require('./coupons');
const paging = require('./paging');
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

// הודעה: טקסט, או קבצים מצורפים בלי טקסט
function validateBody(v, fileCount = 0) {
  const body = clean(v);
  if (!body && !fileCount) throw new TicketError('נא לכתוב הודעה');
  if (body.length > MAX_BODY) throw new TicketError(`ההודעה ארוכה מדי (עד ${MAX_BODY} תווים)`);
  return body;
}

// בקשת רכישה: { product_id, players }. החבילה חייבת להיות פעילה
function validateRequest(input) {
  if (input.product_id === undefined || input.product_id === '' || input.product_id === null) return null;
  const product = products.get(input.product_id);
  if (!product || !product.active) throw new TicketError('החבילה לא נמצאה');
  const players = input.players === undefined || input.players === '' ? product.max_players : Number(input.players);
  if (!Number.isInteger(players) || players < 1 || players > 100000) throw new TicketError('נא לכתוב מספר משתתפים תקין');
  return { product, players };
}

function validateNew(input = {}, fileCount = 0) {
  const request = validateRequest(input);
  const topic = request ? 'billing' : Object.hasOwn(TOPICS, input.topic) ? input.topic : 'general';
  let subject = clean(input.subject).replace(/\s+/g, ' ');
  if (!subject && request) subject = `בקשה לרכישת ${request.product.name} – עד ${request.players} משתתפים`;
  if (!subject) throw new TicketError('נא לכתוב נושא לפנייה');
  if (subject.length > MAX_SUBJECT) throw new TicketError(`הנושא ארוך מדי (עד ${MAX_SUBJECT} תווים)`);
  let body = clean(input.body);
  if (request && !body) body = `אני רוצה לרכוש את החבילה "${request.product.name}" עד ${request.players} משתתפים.`;
  return { topic, subject, body: validateBody(body, fileCount), request };
}

const TICKET_SQL = `SELECT t.*, a.email, a.name AS account_name, a.phone AS account_phone,
    p.name AS req_product_name, p.kind AS req_product_kind, p.price_agorot AS req_product_price, p.max_players AS req_product_players,
    p.valid_hours AS req_product_valid_hours, p.period_days AS req_product_period_days,
    c.code AS req_coupon_code, c.used_count AS req_coupon_used, c.valid_until AS req_coupon_valid_until,
    pp.id AS req_pay_id, pp.paid_agorot AS req_pay_agorot, pp.status AS req_pay_status, pp.provider_ref AS req_pay_ref, pp.paid_at AS req_pay_at,
    (SELECT COUNT(*) FROM ticket_messages m WHERE m.ticket_id = t.id AND m.kind = 'message') AS message_count,
    (SELECT COUNT(*) FROM ticket_files f WHERE f.ticket_id = t.id) AS file_count,
    (SELECT m.body FROM ticket_messages m WHERE m.ticket_id = t.id AND m.kind = 'message' ORDER BY m.id DESC LIMIT 1) AS last_body
  FROM tickets t LEFT JOIN accounts a ON a.id = t.account_id
  LEFT JOIN products p ON p.id = t.req_product_id LEFT JOIN coupons c ON c.id = t.req_coupon_id
  LEFT JOIN purchases pp ON pp.id = (SELECT x.id FROM purchases x WHERE x.coupon_id = t.req_coupon_id AND x.account_id = t.account_id
    AND x.provider = 'manual' ORDER BY x.id LIMIT 1)`;   // pp – התשלום בהעברה שנרשם לקופון של הבקשה (בהכנסות)

const toTicket = (r) => (r ? {
  id: r.id, account_id: r.account_id, topic: r.topic, topic_label: TOPICS[r.topic] || r.topic, subject: r.subject,
  status: r.status, last_author: r.last_author, admin_unread: Boolean(r.admin_unread), customer_unread: Boolean(r.customer_unread),
  created_at: r.created_at, updated_at: r.updated_at, closed_at: r.closed_at, message_count: r.message_count, file_count: r.file_count,
  preview: String(r.last_body || '').slice(0, 140), email: r.email, account_name: r.account_name, account_phone: r.account_phone,
  request: r.req_product_id ? {
    product_id: r.req_product_id, product_name: r.req_product_name || `חבילה #${r.req_product_id}`, product_kind: r.req_product_kind,
    price_agorot: r.req_product_price, product_players: r.req_product_players, players: r.req_players,
    valid_hours: r.req_product_valid_hours ?? null, period_days: r.req_product_period_days ?? null,   // לתוקף הקופון שנוצר לבקשה
    coupon_id: r.req_coupon_id, coupon_code: r.req_coupon_code || '', coupon_used: Boolean(r.req_coupon_used),
    coupon_valid_until: r.req_coupon_valid_until || null,
    coupon_mailed_at: r.req_coupon_mailed_at || null,   // מייל "יש לך קופון" (נשלח בסגירת הפנייה)
    coupon_mail_failed_at: r.req_coupon_mail_failed_at || null,   // הניסיון הראשון לשלוח אותו נכשל (ואז coupon_mailed_at – מתי יצא בפועל)
    payment: r.req_pay_id ? {   // התשלום שנרשם בהכנסות: prepaid (הקופון עוד לא מומש) או paid
      purchase_id: r.req_pay_id, paid_agorot: r.req_pay_agorot, status: r.req_pay_status, ref: r.req_pay_ref || '', paid_at: r.req_pay_at,
    } : null,
  } : null,
} : null);

const get = (id) => toTicket(db.prepare(`${TICKET_SQL} WHERE t.id = ?`).get(Number(id)));

// ההודעות וקבצי כל הודעה
function messages(ticketId) {
  const byMessage = new Map();
  for (const f of files.forTicket(ticketId)) {
    if (!byMessage.has(f.message_id)) byMessage.set(f.message_id, []);
    byMessage.get(f.message_id).push(f);
  }
  return db.prepare(`SELECT id, kind, author, body, emailed, emailed_at, email_failed_at, created_at FROM ticket_messages
    WHERE ticket_id = ? ORDER BY id`).all(Number(ticketId))
    .map((m) => ({ ...m, emailed: Boolean(m.emailed), files: byMessage.get(m.id) || [] }));
}

// הטקסט שנשלח במייל: ההודעה ורשימת הקבצים שצורפו
function mailText(body, list = []) {
  if (!list.length) return body;
  const names = list.map((f) => `📎 ${files.displayName(f)}`).join('\n');
  return body ? `${body}\n\n${names}` : names;
}

// כתיבת הודעה + קבצים בטרנזקציה. קבצים שנכתבו לדיסק נמחקים אם הטרנזקציה נכשלה
function withFiles(list, fn) {
  files.validate(list);
  let written = [];
  try {
    return tx(() => fn((ticketId, messageId, author) => { written = written.concat(files.save(ticketId, messageId, author, list)); }));
  } catch (err) {
    files.discard(written);
    throw err;
  }
}

const forAccount = (accountId) =>
  db.prepare(`${TICKET_SQL} WHERE t.account_id = ? ORDER BY t.updated_at DESC, t.id DESC`).all(Number(accountId)).map(toTicket);

function insertMessage(ticketId, kind, author, authorId, body = '') {
  const r = db.prepare('INSERT INTO ticket_messages (ticket_id, kind, author, author_id, body) VALUES (?, ?, ?, ?, ?)')
    .run(ticketId, kind, author, authorId ?? null, body);
  return Number(r.lastInsertRowid);
}

function setStatusRow(ticketId, status) {
  db.prepare(`UPDATE tickets SET status = ?, closed_at = CASE WHEN ? = 'closed' THEN il_now() ELSE NULL END,
    updated_at = il_now() WHERE id = ?`).run(status, status, ticketId);
}

// פנייה חדשה של לקוח. upload – קבצים מצורפים (multer).
// מחזיר { ticket, messageId, body } (body – הטקסט למייל: ההודעה ושמות הקבצים)
function create(accountId, input, upload = []) {
  const { topic, subject, body, request } = validateNew(input, upload.length);
  return withFiles(upload, (attach) => {
    const r = db.prepare('INSERT INTO tickets (account_id, topic, subject, req_product_id, req_players) VALUES (?, ?, ?, ?, ?)')
      .run(accountId, topic, subject, request ? request.product.id : null, request ? request.players : null);
    const id = Number(r.lastInsertRowid);
    const messageId = insertMessage(id, 'message', 'customer', accountId, body);
    attach(id, messageId, 'customer');
    return { ticket: get(id), messageId, body: mailText(body, upload) };
  });
}

// הודעה של הלקוח בפנייה קיימת – פנייה סגורה נפתחת מחדש
function customerMessage(ticket, accountId, text, upload = []) {
  const body = validateBody(text, upload.length);
  return withFiles(upload, (attach) => {
    if (ticket.status === 'closed') {
      insertMessage(ticket.id, 'reopened', 'customer', accountId);
      setStatusRow(ticket.id, 'open');
    }
    const messageId = insertMessage(ticket.id, 'message', 'customer', accountId, body);
    attach(ticket.id, messageId, 'customer');
    db.prepare(`UPDATE tickets SET last_author = 'customer', admin_unread = 1, updated_at = il_now()
      WHERE id = ?`).run(ticket.id);
    return { ticket: get(ticket.id), messageId, body: mailText(body, upload) };
  });
}

// מענה של המנהלת. close (ברירת מחדל true) – הפנייה נסגרת עם המענה
function adminReply(ticket, adminId, text, { close = true } = {}, upload = []) {
  const body = validateBody(text, upload.length);
  return withFiles(upload, (attach) => {
    const messageId = insertMessage(ticket.id, 'message', 'admin', adminId, body);
    attach(ticket.id, messageId, 'admin');
    db.prepare(`UPDATE tickets SET last_author = 'admin', customer_unread = 1, admin_unread = 0,
      updated_at = il_now() WHERE id = ?`).run(ticket.id);
    if (close && ticket.status !== 'closed') {
      insertMessage(ticket.id, 'closed', 'admin', adminId);
      setStatusRow(ticket.id, 'closed');
    }
    return { ticket: get(ticket.id), messageId, body: mailText(body, upload) };
  });
}

// פנייה כללית של לקוח שרוצה לרכוש: המנהלת בוחרת חבילה ומספר משתתפים, והפנייה נעשית בקשת רכישה בהעברה
// (פרטי ההעברה, הקופון והתשלום – כמו בבקשה שנפתחה מדף החבילות). אפשר להחליף חבילה כל עוד לא נוצר קופון
function setRequest(ticket, input = {}) {
  if (ticket.request && ticket.request.coupon_id) throw new TicketError('כבר נוצר קופון לבקשה הזו – אי אפשר להחליף חבילה');
  const request = validateRequest(input);
  if (!request) throw new TicketError('בחרו חבילה');
  db.prepare('UPDATE tickets SET req_product_id = ?, req_players = ? WHERE id = ?').run(request.product.id, request.players, ticket.id);
  return get(ticket.id);
}

// קישור הקופון שנוצר לבקשת הרכישה. קופון אחר מהקודם – מייל "יש לך קופון" יישלח עליו מחדש בסגירה
function linkCoupon(ticket, couponId) {
  if (!coupons.get(couponId)) throw new TicketError('הקופון לא נמצא', 404);
  db.prepare(`UPDATE tickets SET req_coupon_mailed_at = CASE WHEN req_coupon_id IS ? THEN req_coupon_mailed_at END,
    req_coupon_mail_failed_at = CASE WHEN req_coupon_id IS ? THEN req_coupon_mail_failed_at END,
    req_coupon_id = ? WHERE id = ?`).run(Number(couponId), Number(couponId), Number(couponId), ticket.id);
  return get(ticket.id);
}

// הקופון של הפנייה, אם עוד לא נשלח עליו מייל "יש לך קופון" (נשלח כשהפנייה נסגרת)
const pendingCoupon = (ticket) =>
  (ticket.request && ticket.request.coupon_id && !ticket.request.coupon_mailed_at ? coupons.get(ticket.request.coupon_id) : null);
const markCouponMailed = (ticketId) => db.prepare('UPDATE tickets SET req_coupon_mailed_at = il_now() WHERE id = ?').run(Number(ticketId));
// השליחה נכשלה: נשמר מתי (הניסיון הראשון) – כדי שבפנייה יהיה כתוב גם מתי נכשל וגם מתי יצא בפועל אחרי שליחה חוזרת
const markCouponMailFailed = (ticketId) => db.prepare(`UPDATE tickets SET req_coupon_mail_failed_at = COALESCE(req_coupon_mail_failed_at, il_now())
  WHERE id = ?`).run(Number(ticketId));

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

// המייל על ההודעה יצא (emailed_at – מתי בפועל: אחרי כישלון ושליחה חוזרת זה מאוחר מזמן ההודעה)
const markEmailed = (messageId) => db.prepare('UPDATE ticket_messages SET emailed = 1, emailed_at = il_now() WHERE id = ?').run(messageId);
// השליחה נכשלה – נשמר הניסיון הראשון. בפנייה יופיעו שני הזמנים: מתי נכשל ומתי יצא בפועל
const markEmailFailed = (messageId) => db.prepare(`UPDATE ticket_messages SET email_failed_at = COALESCE(email_failed_at, il_now())
  WHERE id = ?`).run(messageId);

// בקשת משוב שנשלחה ללקוח: אירוע בהיסטוריה (kind = feedback) עם הטקסט שנשלח. לא משנה את הסטטוס ולא את "ממתינה למענה".
// failedAt – בקשה שנכשלה ונשלחה שוב מיומן המיילים: מתי נכשל הניסיון הראשון
function logFeedback(ticketId, adminId, text, failedAt = null) {
  const id = insertMessage(Number(ticketId), 'feedback', 'admin', adminId, String(text || '').slice(0, MAX_BODY * 2));
  markEmailed(id);
  if (failedAt) db.prepare('UPDATE ticket_messages SET email_failed_at = ? WHERE id = ?').run(String(failedAt), id);
  return id;
}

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
// status: open | closed. waiting: רק פניות שהלקוח כתב בהן אחרון (ממתינות למענה). topic, account, from/to (YYYY-MM-DD).
// page (paging.page) – עמוד אחד: מחזיר שורה אחת יותר מהעמוד (paging.result מפריד אותה). בלי page – עד 500
function list({ q = '', status = '', topic = '', waiting = false, account = null, from = '', to = '', sort = 'updated', page = null } = {}) {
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
  return db.prepare(`${TICKET_SQL} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY ${order}${paging.sql(page, 500)}`)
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
  TOPICS, TicketError, validateNew, get, messages, forAccount, create, customerMessage, adminReply, setStatus, setRequest, linkCoupon,
  pendingCoupon, markCouponMailed, markCouponMailFailed, markEmailed, markEmailFailed, logFeedback, markRead, list, counts, unreadFor,
};
