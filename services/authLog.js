// יומן כניסות והרשמות: כל כניסה, הרשמה, כניסה עם Google, יציאה ובקשת איפוס – כולל ניסיונות שנכשלו וסיבתם.
// לא נשמרות סיסמאות. רשומות ישנות מ-180 יום נמחקות (prune – בהפעלת השרת ופעם ביום)
const multi = require('./multi');
const { db } = require('../db');

const KEEP_DAYS = 180;

const KINDS = ['login', 'signup', 'google', 'logout', 'forgot', 'reset'];

// קודי הסיבה (לסינון ולתצוגה בעברית בצד הלקוח)
const REASONS = [
  'bad_password', 'no_account', 'blocked', 'rate_limited', 'invalid', 'exists', 'soon', 'admin_password',
  'no_password', 'google_off', 'google_state', 'google_denied', 'google_token', 'google_unverified', 'google_mismatch', 'admin_google',
  'new_account', 'linked', 'bad_token',
];

const ipOf = (req) => String((req && (req.ip || (req.socket && req.socket.remoteAddress))) || '').slice(0, 64);
const uaOf = (req) => String((req && req.get && req.get('user-agent')) || '').slice(0, 200);

// { kind, ok, reason, email, account } – account: חשבון או מזהה
function record(req, { kind, ok = false, reason = '', email = '', account = null }) {
  try {
    const accountId = account == null ? null : typeof account === 'object' ? account.id : Number(account);
    db.prepare(`INSERT INTO auth_events (kind, ok, reason, email, account_id, ip, user_agent) VALUES (?, ?, ?, ?, ?, ?, ?)`)
      .run(String(kind), ok ? 1 : 0, String(reason || '').slice(0, 60), String(email || '').trim().toLowerCase().slice(0, 200),
        accountId, ipOf(req), uaOf(req));
  } catch (err) {
    console.error('auth log', err.message);   // היומן לא מפיל כניסה
  }
}

// רשימה לאזור הניהול: kind, ok ('1' / '0'), q (מייל / IP), account, from / to (YYYY-MM-DD), limit, offset
function list({ kind = '', ok = '', q = '', account = null, from = '', to = '', limit = 200, offset = 0 } = {}) {
  const where = [];
  const params = [];
  const add = (c) => { if (c) { where.push(c.sql); params.push(...c.params); } };
  add(multi.where(kind, 'e.kind', (k) => KINDS.includes(k)));
  add(multi.where(ok, 'e.ok', (x) => x === '1' || x === '0', Number));
  if (q) { where.push('(e.email LIKE ? OR e.ip LIKE ? OR a.name LIKE ?)'); const like = `%${String(q).trim()}%`; params.push(like, like, like); }
  if (account) { where.push('e.account_id = ?'); params.push(Number(account)); }
  if (/^\d{4}-\d{2}-\d{2}$/.test(from)) { where.push('e.at >= ?'); params.push(from); }
  if (/^\d{4}-\d{2}-\d{2}$/.test(to)) { where.push(`e.at < date(?, '+1 day')`); params.push(to); }
  const sqlWhere = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const n = Math.min(Math.max(Number(limit) || 200, 1), 1000);
  const skip = Math.max(Number(offset) || 0, 0);
  const items = db.prepare(`SELECT e.*, a.name AS account_name FROM auth_events e LEFT JOIN accounts a ON a.id = e.account_id
    ${sqlWhere} ORDER BY e.id DESC LIMIT ${n} OFFSET ${skip}`).all(...params)
    .map((r) => ({ ...r, ok: Boolean(r.ok) }));
  const { total } = db.prepare(`SELECT COUNT(*) AS total FROM auth_events e LEFT JOIN accounts a ON a.id = e.account_id ${sqlWhere}`).get(...params);
  return { items, total, more: skip + items.length < total };
}

// סיכום ל-24 השעות האחרונות (לוח הבקרה ודף היומן)
function summary() {
  const r = db.prepare(`SELECT
      COALESCE(SUM(kind IN ('login','google') AND ok = 1), 0) AS logins,
      COALESCE(SUM(kind IN ('login','google') AND ok = 0), 0) AS failed_logins,
      COALESCE(SUM((kind = 'signup' OR (kind = 'google' AND reason = 'new_account')) AND ok = 1), 0) AS signups,
      COALESCE(SUM(kind = 'signup' AND ok = 0), 0) AS failed_signups,
      COUNT(DISTINCT CASE WHEN ok = 0 THEN ip END) AS failed_ips
    FROM auth_events WHERE at >= datetime(il_now(),'-1 day')`).get();
  return { ...r };
}

function prune() {
  return db.prepare(`DELETE FROM auth_events WHERE at < datetime(il_now(),'-${KEEP_DAYS} days')`).run().changes;
}

module.exports = { record, list, summary, prune, KINDS, REASONS };
