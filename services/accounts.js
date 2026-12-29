// חשבונות: הרשמה, סיסמאות (scrypt), חשבון המנהלת וקישורי איפוס חד-פעמיים
const crypto = require('node:crypto');
const { db } = require('../db');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const RESET_MS = 60 * 60 * 1000;   // קישור איפוס תקף לשעה
// אורך סיסמה: לפחות 8 תווים מכל סוג (אותיות, ספרות, כל תו), עד 200, ולא סיסמה נפוצה.
// חל על סיסמאות חדשות בלבד (הרשמה, איפוס, קביעה בניהול) – סיסמאות קיימות ממשיכות לעבוד.
// PASSWORD_POLICY=test (בבדיקות האוטומטיות בלבד) – הכלל הישן (4 תווים, בלי רשימת הנפוצות)
const TEST_POLICY = process.env.PASSWORD_POLICY === 'test';
const PASSWORD_MIN = TEST_POLICY ? 4 : 8;
const PASSWORD_MAX = 200;
const PASSWORD_SHORT_MSG = `הסיסמה חייבת להכיל לפחות ${PASSWORD_MIN} תווים`;
const PASSWORD_COMMON_MSG = 'הסיסמה נפוצה מדי וקלה לניחוש. בחרו סיסמה אחרת';
// סיסמאות נפוצות (באורך 8 ומעלה). נבדקות גם בלי רישיות
const COMMON_PASSWORDS = new Set([
  // 8–9 תווים
  '12345678', '123456789', '87654321', '987654321', '11111111', '111111111', '00000000', '000000000', '12341234',
  '11223344', '12121212', '88888888', '99999999', '123123123', '1234abcd', 'abcd1234', 'abcdefgh', 'a1234567',
  '1q2w3e4r', '1qaz2wsx', 'qwertyui', 'qwerty12', 'qwerty123', 'asdfghjk', 'asdf1234', 'zxcvbnm1', 'zaq12wsx',
  'password', 'password1', 'password!', 'passw0rd', 'p@ssw0rd', 'iloveyou', 'iloveyou1', 'sunshine', 'princess',
  'football', 'baseball', 'superman', 'welcome1', 'letmein1', 'trustno1', 'whatever', 'computer', 'internet',
  'admin123', 'shalom12', 'shalom123', 'israel12', 'israel123', 'trivia123', '7boom123', '7boom7boom7',
  // 10 תווים ומעלה
  '1234567890', '0123456789', '0987654321', '9876543210', '1111111111', '0000000000', '1212121212', '1122334455',
  '123456789a', 'a123456789', '1234567890a', '12345678910', '123123123123', '1234512345', '0102030405',
  'qwertyuiop', 'qwertyuiop1', 'qwerty1234', 'qwerty12345', '1q2w3e4r5t', '1qaz2wsx3edc', 'asdfghjkl1', 'zxcvbnm123',
  'password12', 'password123', 'password1234', 'passw0rd123', 'password!1', 'iloveyou12', 'iloveyou123',
  'abcdefghij', 'abcd123456', 'abc1234567', 'aaaaaaaaaa', 'welcome123', 'admin12345', 'administrator', 'letmein123',
  'trustno1234', 'football123', 'baseball123', 'sunshine123', 'princess123', 'monkey12345', 'dragon12345',
  'shalom1234', 'shalom12345', 'israel1234', 'israel12345', 'play7boom', 'play7boom1', '7boom12345', '7boom7boom',
]);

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
// בלי סיסמה שמורה (או בלי חשבון) – אותו חישוב בדיוק, כדי שזמן התשובה לא יגלה אם המייל רשום
const DUMMY_SALT = crypto.randomBytes(16);
function verifyPassword(pw, stored) {
  if (!stored) {
    crypto.scryptSync(String(pw), DUMMY_SALT, 64);
    return false;
  }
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

const byGoogleSub = (sub) => (sub ? db.prepare('SELECT * FROM accounts WHERE google_sub = ?').get(String(sub)) : null);

// signup_method – איך נרשם (password / google); has_password – אפשר להיכנס גם במייל וסיסמה
const publicView = (a) => (a ? {
  id: a.id, name: a.name, email: a.email, role: a.role, phone: a.phone, status: a.status,
  signup_method: a.signup_method || 'password', has_password: Boolean(a.pass_hash), google: Boolean(a.google_sub),
} : null);

function validateSignup(body = {}) {
  const email = normEmail(body.email);
  const name = String(body.name ?? '').trim();
  const phone = String(body.phone ?? '').replace(/[^\d+]/g, '');
  const password = String(body.password ?? '');
  const errors = [];
  if (!name) errors.push('חסר שם');
  if (name.length > 80) errors.push('השם ארוך מדי');
  if (!EMAIL_RE.test(email) || email.length > 200) errors.push('כתובת המייל אינה תקינה');
  const pwError = validatePassword(password);
  if (pwError) errors.push(pwError);
  if (body.accept !== true) errors.push('יש לאשר את תנאי השימוש');
  return { email, name, phone, password, error: errors.join(' · ') };
}

// עריכת פרטים על ידי המנהלת: { name?, email?, phone? }. מחזיר { fields, error } – רק השדות שנשלחו
function validateProfile(body = {}, current) {
  const fields = {};
  const errors = [];
  if (body.name !== undefined) {
    fields.name = String(body.name ?? '').trim();
    if (!fields.name) errors.push('חסר שם');
    if (fields.name.length > 80) errors.push('השם ארוך מדי');
  }
  if (body.email !== undefined) {
    fields.email = normEmail(body.email);
    if (!EMAIL_RE.test(fields.email) || fields.email.length > 200) errors.push('כתובת המייל אינה תקינה');
    else {
      const other = byEmail(fields.email);
      if (other && other.id !== current.id) errors.push('כתובת המייל כבר רשומה בחשבון אחר');
    }
  }
  if (body.phone !== undefined) fields.phone = String(body.phone ?? '').replace(/[^\d+]/g, '').slice(0, 20);
  return { fields, error: errors.join(' · ') };
}

function updateProfile(id, fields) {
  const cols = Object.keys(fields).filter((k) => ['name', 'email', 'phone'].includes(k));
  if (fields.email !== undefined && fields.email !== byId(id)?.email) dropResets(id);
  if (cols.length) db.prepare(`UPDATE accounts SET ${cols.map((c) => c + ' = ?').join(', ')} WHERE id = ?`).run(...cols.map((c) => fields[c]), Number(id));
  return byId(id);
}

function validatePassword(password) {
  const pw = String(password ?? '');
  if (pw.length < PASSWORD_MIN) return PASSWORD_SHORT_MSG;
  if (pw.length > PASSWORD_MAX) return 'הסיסמה ארוכה מדי';
  if (!TEST_POLICY) {
    const low = pw.toLowerCase();
    // סיסמה נפוצה, או תו אחד שחוזר על עצמו (aaaaaaaaaa)
    if (COMMON_PASSWORDS.has(low) || /^(.)\1+$/.test(pw)) return PASSWORD_COMMON_MSG;
  }
  return '';
}

// מחיקת חשבון (טעות בהרשמה וכד'): שום דבר לא אובד – הכול עובר לארכיון (services/archive.js), ומשם אפשר לשחזר או למחוק לצמיתות:
// החשבון (עם קישורי האיפוס והשימושים בקופונים שלו), וכל משחק, שאלה ופנייה שלו – כל אחד ברשומה משלו שקשורה לרשומה של הלקוח.
// המיילים שנשלחו ללקוח וההתראות אלייך על הפניות שלו מסומנים כארכיון ביומן המיילים. הרכישות ויומן הפעולות נשארים במקומם
// (רישום כספי – ההכנסות לא משתנות). משחק פעיל – אי אפשר (נבדק ב-routes/admin.js).
// by – {id, email} של המנהלת. מחזיר { deleted, archive_id, games, questions, tickets, mails_archived }
function remove(id, by = null) {
  const acc = byId(id);
  if (!acc) return { deleted: false };
  const archive = require('./archive');
  return archive.tx(() => {
    const extra = {
      password_resets: db.prepare('SELECT * FROM password_resets WHERE account_id = ?').all(acc.id),
      coupon_uses: db.prepare('SELECT * FROM coupon_uses WHERE account_id = ? AND purchase_id IS NULL').all(acc.id),
    };
    const aid = archive.add('account', acc.id, { reason: 'admin', by, extra });
    const opts = { reason: 'account', by, batch: aid, owner: acc };
    const moveAll = (kind, sql) => db.prepare(sql).all(acc.id).map((r) => archive.move(kind, r.id, opts)).length;
    // המשחקים לפני השאלות: העותק של משחק כולל את התשובות והשאלות שבו (שנמחקות גם עם השאלה)
    const games = moveAll('game', 'SELECT id FROM games WHERE owner_id = ? ORDER BY id');
    const questions = moveAll('question', 'SELECT id FROM questions WHERE owner_id = ? ORDER BY id');
    // המיילים: עם השם והמייל של החשבון ונושא הפנייה – כי החשבון והפניות עצמם עוברים לארכיון
    const mails = db.prepare(`UPDATE mail_log SET archived_at = il_now(), archived_name = ?, archived_email = ?, archive_id = ?,
        ticket_subject = COALESCE((SELECT subject FROM tickets WHERE tickets.id = mail_log.ticket_id), ticket_subject)
      WHERE archived_at IS NULL AND (account_id = ? OR ticket_id IN (SELECT id FROM tickets WHERE account_id = ?))`)
      .run(acc.name, acc.email, aid, acc.id, acc.id).changes;
    const ticketCount = moveAll('ticket', 'SELECT id FROM tickets WHERE account_id = ? ORDER BY id');
    db.prepare('DELETE FROM password_resets WHERE account_id = ?').run(acc.id);
    db.prepare('DELETE FROM coupon_uses WHERE account_id = ? AND purchase_id IS NULL').run(acc.id);
    dropSessions(acc.id);
    db.prepare('DELETE FROM accounts WHERE id = ?').run(acc.id);
    const purchases = db.prepare('SELECT COUNT(*) AS n FROM purchases WHERE account_id = ?').get(acc.id).n;
    archive.setCounts(aid, { games, questions, tickets: ticketCount, mails, purchases });
    return { deleted: true, archive_id: aid, games, questions, tickets: ticketCount, mails_archived: mails };
  });
}

// password: null – חשבון בלי סיסמה (נרשם עם Google; אפשר לקבוע סיסמה דרך "שכחתי סיסמה")
function create({ email, name, phone = '', password, role = 'owner', method = 'password', googleSub = null }) {
  const hash = password == null ? '' : password === 'env' ? 'env' : hashPassword(password);
  const r = db.prepare('INSERT INTO accounts (email, name, phone, pass_hash, role, signup_method, google_sub) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(normEmail(email), name, phone, hash, role, method, googleSub);
  return byId(Number(r.lastInsertRowid));
}

// הוכחת בעלות על המייל: נעשה שימוש בקישור איפוס שהמשתמש ביקש בעצמו (הקישור מגיע רק לתיבה)
const emailProven = (id) => Boolean(db.prepare(
  'SELECT 1 FROM password_resets WHERE account_id = ? AND used_at IS NOT NULL AND created_by IS NULL LIMIT 1').get(Number(id)));

// קישור חשבון Google לחשבון קיים (אותו מייל, מאומת ב-Google).
// בהרשמה עם סיסמה המייל לא נבדק, ולכן ייתכן שזר נרשם מראש עם המייל הזה. אם הבעלות לא הוכחה – הסיסמה הישנה
// מתבטלת והחיבורים הפתוחים נסגרים (אפשר לקבוע סיסמה חדשה ב"שכחתי סיסמה"). מחזיר true אם הסיסמה בוטלה
function linkGoogle(id, sub) {
  const drop = Boolean(byId(id)?.pass_hash) && !emailProven(id);
  db.prepare('UPDATE accounts SET google_sub = ? WHERE id = ?').run(String(sub), Number(id));
  if (drop) {
    db.prepare("UPDATE accounts SET pass_hash = '' WHERE id = ?").run(Number(id));
    dropSessions(id);
  }
  return drop;
}

function touchLogin(id) {
  db.prepare(`UPDATE accounts SET last_login = il_now(), login_count = login_count + 1 WHERE id = ?`).run(id);
}

function setPassword(id, password) {
  db.prepare('UPDATE accounts SET pass_hash = ? WHERE id = ?').run(hashPassword(password), id);
  dropResets(id);
}

// כל קישורי האיפוס הפתוחים של החשבון מתבטלים (אחרי שינוי סיסמה או מייל).
// לא מסמנים used_at: קישור שנוצל הוא הוכחה שהמייל שייך לבעל החשבון (emailProven)
function dropResets(id) {
  db.prepare('UPDATE password_resets SET expires = 0 WHERE account_id = ? AND used_at IS NULL').run(Number(id));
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
    const r = db.prepare(`UPDATE password_resets SET used_at = il_now() WHERE id = ? AND used_at IS NULL`).run(row.id);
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
  EMAIL_RE, normEmail, hashPassword, verifyPassword, safeEqual, byId, byEmail, byLoginEmail, byGoogleSub, linkGoogle, publicView, validateSignup, create,
  validateProfile, updateProfile, validatePassword, PASSWORD_MIN, PASSWORD_MAX, remove,
  touchLogin, setPassword, dropSessions, adminAccount, ensureAdmin, createResetToken, consumeResetToken,
};
