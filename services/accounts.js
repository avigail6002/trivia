// חשבונות: הרשמה, סיסמאות (scrypt), חשבון המנהלת וקישורי איפוס חד-פעמיים
const crypto = require('node:crypto');
const { db } = require('../db');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const RESET_MS = 60 * 60 * 1000;   // קישור איפוס תקף לשעה

const normEmail = (v) => String(v ?? '').trim().toLowerCase();
const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');

function safeEqual(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(String(pw), salt, 64);
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}

// 'env' = חשבון המנהלת שנוצר מ-.env: נבדק מול ADMIN_PASSWORD (מתעדכן אוטומטית כשהסיסמה בקובץ משתנה)
function verifyPassword(pw, stored) {
  if (!stored) return false;
  if (stored === 'env') return Boolean(process.env.ADMIN_PASSWORD) && safeEqual(pw, process.env.ADMIN_PASSWORD);
  const [kind, saltHex, hashHex] = String(stored).split('$');
  if (kind !== 'scrypt' || !saltHex || !hashHex) return false;
  const want = Buffer.from(hashHex, 'hex');
  const got = crypto.scryptSync(String(pw), Buffer.from(saltHex, 'hex'), want.length);
  return crypto.timingSafeEqual(want, got);
}

const byId = (id) => db.prepare('SELECT * FROM accounts WHERE id = ?').get(Number(id));
const byEmail = (email) => db.prepare('SELECT * FROM accounts WHERE email = ?').get(normEmail(email));

// כניסה במייל: כל הכתובות ב-ADMIN_EMAIL מובילות לאותו חשבון מנהלת (אותם משחקים ושאלות)
const byLoginEmail = (email) => (adminEmails().includes(normEmail(email)) ? adminAccount() || byEmail(email) : byEmail(email));

const publicView = (a) => (a ? { id: a.id, name: a.name, email: a.email, role: a.role, phone: a.phone, status: a.status } : null);

function validateSignup(body = {}) {
  const email = normEmail(body.email);
  const name = String(body.name ?? '').trim();
  const phone = String(body.phone ?? '').replace(/[^\d+]/g, '');
  const password = String(body.password ?? '');
  const errors = [];
  if (!name) errors.push('חסר שם');
  if (name.length > 80) errors.push('השם ארוך מדי');
  if (!EMAIL_RE.test(email) || email.length > 200) errors.push('כתובת המייל אינה תקינה');
  if (password.length < 8) errors.push('הסיסמה חייבת להכיל לפחות 8 תווים');
  if (password.length > 200) errors.push('הסיסמה ארוכה מדי');
  if (body.accept !== true) errors.push('יש לאשר את תנאי השימוש');
  return { email, name, phone, password, error: errors.join(' · ') };
}

function create({ email, name, phone = '', password, role = 'owner' }) {
  const r = db.prepare('INSERT INTO accounts (email, name, phone, pass_hash, role) VALUES (?, ?, ?, ?, ?)')
    .run(normEmail(email), name, phone, password === 'env' ? 'env' : hashPassword(password), role);
  return byId(Number(r.lastInsertRowid));
}

function touchLogin(id) {
  db.prepare(`UPDATE accounts SET last_login = datetime('now','localtime'), login_count = login_count + 1 WHERE id = ?`).run(id);
}

function setPassword(id, password) {
  db.prepare('UPDATE accounts SET pass_hash = ? WHERE id = ?').run(hashPassword(password), id);
}

// מנתק את כל החיבורים של החשבון (אחרי איפוס סיסמה / חסימה)
function dropSessions(id) {
  db.prepare(`DELETE FROM sessions WHERE json_extract(sess, '$.accountId') = ?`).run(Number(id));
}

const adminAccount = () => db.prepare(`SELECT * FROM accounts WHERE role = 'admin' ORDER BY id LIMIT 1`).get();

// ADMIN_EMAIL יכול להכיל כמה כתובות מופרדות בפסיק: הראשונה היא חשבון המנהלת הראשי (בעלת הנתונים הקיימים)
const adminEmails = () => String(process.env.ADMIN_EMAIL || '').split(/[,;\s]+/).map(normEmail).filter((e) => EMAIL_RE.test(e));

// בהפעלת השרת: יוצר את חשבון המנהלת (פעם אחת) ומשייך אליו משחקים ושאלות בלי בעלים (נתונים קיימים)
function ensureAdmin() {
  const emails = adminEmails();
  let admin = adminAccount();
  if (!admin) {
    const email = emails[0] || 'admin@local';
    const existing = byEmail(email);
    if (existing) {
      db.prepare(`UPDATE accounts SET role = 'admin' WHERE id = ?`).run(existing.id);
      admin = byId(existing.id);
    } else {
      admin = create({ email, name: 'מנהלת', password: 'env', role: 'admin' });
    }
    console.log('נוצר חשבון מנהלת:', admin.email);
  } else if (admin.email === 'admin@local' && emails[0] && !byEmail(emails[0])) {
    // החשבון נוצר לפני ש-ADMIN_EMAIL הוגדר: מעדכנים למייל האמיתי
    db.prepare('UPDATE accounts SET email = ? WHERE id = ?').run(emails[0], admin.id);
    admin = byId(admin.id);
    console.log('עודכן מייל חשבון המנהלת:', admin.email);
  }
  const g = db.prepare('UPDATE games SET owner_id = ? WHERE owner_id IS NULL').run(admin.id).changes;
  const q = db.prepare('UPDATE questions SET owner_id = ? WHERE owner_id IS NULL').run(admin.id).changes;
  if (g || q) console.log(`שויכו לחשבון המנהלת: ${g} משחקים, ${q} שאלות`);
  return admin;
}

// קישור איפוס: 32 בתים אקראיים, נשמר רק ה-SHA-256
function createResetToken(accountId, createdBy = null) {
  const token = crypto.randomBytes(32).toString('hex');
  db.prepare('INSERT INTO password_resets (token_hash, account_id, expires, created_by) VALUES (?, ?, ?, ?)')
    .run(sha256(token), accountId, Date.now() + RESET_MS, createdBy);
  return token;
}

// מחזיר את החשבון אחרי האיפוס, או null אם הקוד לא תקין / פג / נוצל
function consumeResetToken(token, password) {
  const row = db.prepare('SELECT * FROM password_resets WHERE token_hash = ?').get(sha256(String(token || '')));
  if (!row || row.used_at || row.expires < Date.now()) return null;
  const acc = byId(row.account_id);
  if (!acc) return null;
  db.exec('BEGIN');
  try {
    const r = db.prepare(`UPDATE password_resets SET used_at = datetime('now','localtime') WHERE id = ? AND used_at IS NULL`).run(row.id);
    if (!r.changes) { db.exec('ROLLBACK'); return null; }
    setPassword(acc.id, password);
    dropSessions(acc.id);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  return { account: acc, reset: row };
}

module.exports = {
  EMAIL_RE, normEmail, hashPassword, verifyPassword, safeEqual, byId, byEmail, byLoginEmail, publicView, validateSignup, create,
  touchLogin, setPassword, dropSessions, adminAccount, ensureAdmin, createResetToken, consumeResetToken,
};
