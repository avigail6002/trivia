// יומן המיילים שנשלחו: כל מייל שהמערכת שולחת (או מנסה לשלוח) נרשם כאן – סוג, נמען, מתי, מה נשלח בדיוק, והאם הצליח.
// הרישום נעשה במקום אחד – mailer.send – כך שאף מייל לא מתפספס.
//
// שרשור (thread): מיילים של פנייה – "ticket:<מספר>" (גם ההתראות אלייך וגם המענים, הקופון ובקשת המשוב ללקוח);
// כל מייל אחר – "to:<מייל הנמען>" (איפוס סיסמה, עדכון חשבון, קופון מדף הקופונים...).
// מיילים לא נמחקים לעולם: כשחשבון של לקוח נמחק, המיילים שלו עוברים לארכיון (archived_at – ראו accounts.remove).
// מייל שנכשל אפשר לשלוח שוב: כל ניסיון נרשם כמייל חדש, והמייל שנכשל מצביע עליו (resent_id ← → resend_of).
// סודות (קישור איפוס, סיסמה שנשלחה ללקוח) מוסתרים לפני השמירה
const multi = require('./multi');
const { db } = require('../db');

const MASK = '••••••';
const MAX_HTML = 200000;
const MAX_TEXT = 50000;
const STATUSES = ['sent', 'failed', 'logged'];
const INTERNAL = ['ticket_admin', 'test'];   // מיילים אלייך ולא ללקוחות
const DATE = /^\d{4}-\d{2}-\d{2}$/;

// נכשל ועוד לא נשלח שוב, ואפשר לשלוח אותו שוב (מייל עם סיסמה מוסתרת – אי אפשר; איפוס סיסמה – נשלח עם קישור חדש)
const PENDING = `(m.status = 'failed' AND m.resent_id IS NULL AND m.archived_at IS NULL AND NOT (m.masked = 1 AND m.template <> 'reset'))`;
// לסינון: failed – כל מה שנכשל; pending – נכשל ועוד לא נשלח שוב; resent – נכשל וכבר לא מחכה לשליחה
const STATUS_SQL = {
  sent: `m.status = 'sent'`, failed: `m.status = 'failed'`, logged: `m.status = 'logged'`,
  pending: PENDING, resent: `m.status = 'failed' AND NOT ${PENDING}`,
};
const AUDIENCE_SQL = Object.fromEntries([['internal', 'IN'], ['customer', 'NOT IN']]
  .map(([k, op]) => [k, `m.template ${op} (${INTERNAL.map((t) => `'${t}'`).join(',')})`]));

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const hide = (str, secrets) => secrets.reduce((out, s) => out.split(s).join(MASK).split(esc(s)).join(MASK), String(str || ''));

// { template, to, toName, subject, text, html, status, error, providerId, accountId, ticketId, refId, by, secrets, resendOf }.
// accountId לא נמסר – לפי המייל של הנמען; null – בלי חשבון (מייל פנימי). resendOf – המייל שנכשל ונשלח כאן שוב.
// מחזיר את מזהה הרשומה. הרישום לא מפיל שליחה
function record(m) {
  try {
    const email = String(m.to || '').trim().toLowerCase().slice(0, 200);
    const secrets = (m.secrets || []).filter((s) => typeof s === 'string' && s.length >= 4);
    const accountId = m.accountId !== undefined
      ? (m.accountId == null ? null : Number(m.accountId))
      : (db.prepare('SELECT id FROM accounts WHERE email = ?').get(email) || {}).id ?? null;
    const ticketId = m.ticketId ? Number(m.ticketId) : null;
    const resendOf = m.resendOf ? Number(m.resendOf) : null;
    const r = db.prepare(`INSERT INTO mail_log (template, to_email, to_name, account_id, ticket_id, thread, subject, body_text, body_html,
        status, error, provider_id, masked, actor_id, ref_id, resend_of) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(
        String(m.template || '').slice(0, 40), email, String(m.toName || '').slice(0, 200), accountId, ticketId,
        ticketId ? `ticket:${ticketId}` : `to:${email}`, String(m.subject || '').slice(0, 500),
        hide(m.text, secrets).slice(0, MAX_TEXT), hide(m.html, secrets).slice(0, MAX_HTML),
        STATUSES.includes(m.status) ? m.status : 'sent', String(m.error || '').slice(0, 500), String(m.providerId || '').slice(0, 200),
        secrets.length || m.masked ? 1 : 0, m.by ? Number(m.by) : null, m.refId ? Number(m.refId) : null, resendOf,
      );
    const id = Number(r.lastInsertRowid);
    if (resendOf) db.prepare('UPDATE mail_log SET resent_id = ? WHERE id = ?').run(id, resendOf);
    return id;
  } catch (err) {
    console.error('mail log', err.message);
    return null;
  }
}

const FROM = `FROM mail_log m
  LEFT JOIN accounts a ON a.id = m.account_id
  LEFT JOIN tickets t ON t.id = m.ticket_id`;

// הסינון – משותף לרשימה ולקיבוצים:
//   archived – '1': רק הארכיון (לקוחות שנמחקו); אחרת – רק מה שלא בארכיון
//   q – חיפוש חופשי (מייל, שם, נושא, תוכן, נושא הפנייה; "#12" / "12" – גם מספר פנייה), template, status, audience (customer | internal),
//   pending – '1': נכשלו ועוד לא נשלחו שוב, from / to (YYYY-MM-DD), account, ticket, thread, email (נמען מדויק), day (YYYY-MM-DD),
//   customer – המייל של לקוח שנמחק (בארכיון)
function filters(f = {}) {
  const where = [f.archived === '1' ? 'm.archived_at IS NOT NULL' : 'm.archived_at IS NULL'];
  const params = [];
  const q = String(f.q || '').trim();
  if (q) {
    const like = `%${q}%`;
    const num = /^#?\d+$/.test(q) ? Number(q.replace('#', '')) : null;
    where.push(`(m.to_email LIKE ? OR m.to_name LIKE ? OR m.subject LIKE ? OR m.body_text LIKE ? OR a.name LIKE ? OR t.subject LIKE ?
      OR m.ticket_subject LIKE ? OR m.archived_name LIKE ? OR m.archived_email LIKE ?${num ? ' OR m.ticket_id = ?' : ''})`);
    params.push(like, like, like, like, like, like, like, like, like, ...(num ? [num] : []));
  }
  const byTemplate = multi.where(f.template, 'm.template', (t) => /^[a-z_]{1,40}$/.test(t));
  if (byTemplate) { where.push(byTemplate.sql); params.push(...byTemplate.params); }
  const byStatus = multi.whereAny(f.status, STATUS_SQL);
  if (byStatus) where.push(byStatus);
  if (f.pending === '1') where.push(PENDING);
  const byAudience = multi.whereAny(f.audience, AUDIENCE_SQL);
  if (byAudience) where.push(byAudience);
  if (DATE.test(String(f.from || ''))) { where.push('m.at >= ?'); params.push(f.from); }
  if (DATE.test(String(f.to || ''))) { where.push(`m.at < date(?, '+1 day')`); params.push(f.to); }
  if (Number(f.account) > 0) { where.push('m.account_id = ?'); params.push(Number(f.account)); }
  if (Number(f.ticket) > 0) { where.push('m.ticket_id = ?'); params.push(Number(f.ticket)); }
  if (f.thread) { where.push('m.thread = ?'); params.push(String(f.thread)); }
  if (f.email) { where.push('m.to_email = ?'); params.push(String(f.email).trim().toLowerCase()); }
  if (f.customer) { where.push('m.archived_email = ?'); params.push(String(f.customer).trim().toLowerCase()); }
  if (DATE.test(String(f.day || ''))) { where.push('substr(m.at, 1, 10) = ?'); params.push(f.day); }
  return { sql: 'WHERE ' + where.join(' AND '), params };
}

const limits = (limit, offset, def = 50) => ({
  n: Math.min(Math.max(Math.trunc(Number(limit)) || def, 1), 500),
  skip: Math.max(Math.trunc(Number(offset)) || 0, 0),
});

const preview = (text) => String(text || '').replace(/\s+/g, ' ').trim().slice(0, 160);

// למה אי אפשר לשלוח שוב (ריק – אפשר). m – שורה מהיומן עם account_exists
function cantResend(m) {
  if (m.status !== 'failed') return 'אפשר לשלוח שוב רק מייל שנכשל';
  if (m.resent_id) return 'המייל כבר נשלח שוב';
  if (m.archived_at) return 'המייל בארכיון – החשבון של הלקוח נמחק';
  if (m.template === 'game_share') return 'שולחים הזמנה חדשה מדף המשחק, ברשימת מי שיכול לערוך';
  if (m.masked && m.template !== 'reset') {
    return 'במייל הייתה סיסמה, והיא לא נשמרת ביומן. כדי לשלוח שוב – קובעים ללקוח סיסמה חדשה מכרטיס הלקוח';
  }
  if (m.template === 'reset' && !m.account_exists) return 'החשבון של הלקוח לא נמצא';
  return '';
}

const COLUMNS = `m.id, m.template, m.to_email, m.to_name, m.account_id, a.name AS account_name, (a.id IS NOT NULL) AS account_exists,
  m.ticket_id, COALESCE(t.subject, NULLIF(m.ticket_subject, '')) AS ticket_subject, (t.id IS NOT NULL) AS ticket_exists, m.thread, m.subject,
  m.status, m.error, m.masked, m.actor_id, m.resend_of, m.resent_id, nx.status AS resent_status, nx.at AS resent_at,
  m.archived_at, m.archived_name, m.archived_email, m.at`;

const shape = (r) => ({
  ...r, masked: Boolean(r.masked), account_exists: Boolean(r.account_exists), ticket_exists: Boolean(r.ticket_exists),
  can_resend: !cantResend({ ...r, masked: Boolean(r.masked), account_exists: Boolean(r.account_exists) }),
});

// הרשימה, מהחדש לישן – או order: 'asc' מהישן לחדש (שרשור, כמו התכתבות). בלי גוף המייל – הוא נטען בפתיחת מייל אחד: { items, more, total }
function list(f = {}) {
  const { sql, params } = filters(f);
  const { n, skip } = limits(f.limit, f.offset);
  const dir = f.order === 'asc' ? 'ASC' : 'DESC';
  const rows = db.prepare(`SELECT ${COLUMNS}, substr(m.body_text, 1, 400) AS body_start
    ${FROM} LEFT JOIN mail_log nx ON nx.id = m.resent_id ${sql} ORDER BY m.id ${dir} LIMIT ${n} OFFSET ${skip}`).all(...params);
  const { total } = db.prepare(`SELECT COUNT(*) AS total ${FROM} ${sql}`).get(...params);
  const items = rows.map(({ body_start: start, ...r }) => ({ ...shape(r), preview: preview(start) }));
  return { items, total, more: skip + items.length < total };
}

// קיבוץ: thread (שרשור – פנייה, או נמען למיילים שלא שייכים לפנייה), to (נמען), template (סוג המייל), day (יום),
// customer (בארכיון: הלקוח שנמחק). הקבוצות לפי הפעילות האחרונה בהן:
// { by, items: [{ id: המפתח, count, sent, failed, pending, first_at, last_at, templates, last }], more, total }.
// last – המייל האחרון בקבוצה, עם פרטי הנמען והפנייה (לכותרת הקבוצה)
const GROUP_BY = { thread: 'm.thread', to: 'm.to_email', template: 'm.template', day: 'substr(m.at, 1, 10)', customer: 'm.archived_email' };

function groups(by, f = {}) {
  const key = GROUP_BY[by] ? by : 'thread';
  const expr = GROUP_BY[key];
  const { sql, params } = filters(f);
  const { n, skip } = limits(f.limit, f.offset);
  const rows = db.prepare(`SELECT ${expr} AS id, COUNT(*) AS count, SUM(m.status = 'sent') AS sent, SUM(m.status = 'failed') AS failed,
      SUM(${PENDING}) AS pending, MIN(m.at) AS first_at, MAX(m.at) AS last_at, MAX(m.id) AS last_id, GROUP_CONCAT(DISTINCT m.template) AS templates
    ${FROM} ${sql} GROUP BY ${expr} ORDER BY last_id DESC LIMIT ${n} OFFSET ${skip}`).all(...params);
  const { total } = db.prepare(`SELECT COUNT(*) AS total FROM (SELECT 1 ${FROM} ${sql} GROUP BY ${expr})`).get(...params);
  const ids = rows.map((r) => r.last_id);
  const last = new Map(ids.length ? db.prepare(`SELECT m.id, m.to_email, m.to_name, m.account_id, a.name AS account_name, m.ticket_id,
      COALESCE(t.subject, NULLIF(m.ticket_subject, '')) AS ticket_subject, (t.id IS NOT NULL) AS ticket_exists, ta.id AS ticket_account_id,
      COALESCE(ta.name, NULLIF(m.archived_name, '')) AS ticket_account_name, COALESCE(ta.email, NULLIF(m.archived_email, '')) AS ticket_account_email,
      m.subject, m.template, m.archived_at, m.archived_name, m.archived_email
    ${FROM} LEFT JOIN accounts ta ON ta.id = t.account_id WHERE m.id IN (${ids.map(() => '?').join(',')})`).all(...ids)
    .map((r) => [r.id, { ...r, ticket_exists: Boolean(r.ticket_exists) }]) : []);
  const items = rows.map(({ last_id: lastId, templates, ...g }) => ({
    ...g, templates: String(templates || '').split(',').filter(Boolean), last: last.get(lastId) || null,
  }));
  return { by: key, items, total, more: skip + items.length < total };
}

// מייל אחד, כולל מה שנשלח בדיוק (טקסט ו-HTML)
function get(id) {
  const r = db.prepare(`SELECT ${COLUMNS}, m.body_text, m.body_html, m.provider_id, m.ref_id,
      ac.email AS actor_email, ac.name AS actor_name
    ${FROM} LEFT JOIN mail_log nx ON nx.id = m.resent_id LEFT JOIN accounts ac ON ac.id = m.actor_id WHERE m.id = ?`).get(Number(id));
  return r ? shape(r) : null;
}

// מונים לראש הדף (בלי הארכיון): היום, 7 הימים האחרונים, ומה שנכשל ועוד לא נשלח שוב. archived – כמה בארכיון
function summary() {
  const r = db.prepare(`SELECT COALESCE(SUM(at >= date(il_now())), 0) AS today, COALESCE(SUM(at >= datetime(il_now(), '-7 days')), 0) AS week,
      COALESCE(SUM(status = 'failed' AND at >= datetime(il_now(), '-7 days')), 0) AS failed_week
    FROM mail_log WHERE archived_at IS NULL`).get();
  const { pending } = db.prepare(`SELECT COUNT(*) AS pending FROM mail_log m WHERE ${PENDING}`).get();
  const { archived } = db.prepare('SELECT COUNT(*) AS archived FROM mail_log WHERE archived_at IS NOT NULL').get();
  return { ...r, pending, archived };
}

// המיילים שנכשלו ועוד לא נשלחו שוב – לשליחה חוזרת של כולם (מהישן לחדש)
const pendingIds = (limit = 20) => db.prepare(`SELECT m.id FROM mail_log m WHERE ${PENDING} ORDER BY m.id LIMIT ?`).all(limit).map((r) => r.id);

// הזמן של הניסיון הראשון בשרשרת השליחות החוזרות (resend_of) שהמייל הזה שייך אליה
function firstAt(id) {
  let row = db.prepare('SELECT id, at, resend_of FROM mail_log WHERE id = ?').get(Number(id));
  for (let hops = 0; row && row.resend_of && hops < 50; hops++) {
    const prev = db.prepare('SELECT id, at, resend_of FROM mail_log WHERE id = ?').get(row.resend_of);
    if (!prev) break;
    row = prev;
  }
  return row ? row.at : null;
}

// כל המזהים שמתאימים לסינון (לבחירה של "הכול" בארכיון)
function ids(f = {}) {
  const { sql, params } = filters(f);
  return db.prepare(`SELECT m.id ${FROM} ${sql} ORDER BY m.id DESC`).all(...params).map((r) => r.id);
}

module.exports = { record, list, groups, get, summary, cantResend, pendingIds, firstAt, ids, STATUSES, INTERNAL, MASK };
