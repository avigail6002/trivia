// קופונים: אחוז הנחה, סכום קבוע (באגורות) או חינם. המחיר הסופי מחושב רק בשרת
const crypto = require('node:crypto');
const { db } = require('../db');
const products = require('./products');

const KINDS = ['percent', 'fixed', 'free'];
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';   // בלי תווים מבלבלים (O/0, I/1)

const normalizeCode = (v) => String(v ?? '').trim().toUpperCase().replace(/\s+/g, '');

function randomCode(len = 8) {
  const bytes = crypto.randomBytes(len);
  let s = '';
  for (let i = 0; i < len; i++) s += CODE_CHARS[bytes[i] % CODE_CHARS.length];
  return s;
}

// רשימת המיילים המורשים: כתובות מלאות או דומיין שלם (@example.com). מקבל מערך או טקסט (שורות / פסיקים)
const EMAIL_OR_DOMAIN = /^(?:[^\s@]+@[^\s@]+\.[^\s@]+|@[^\s@]+\.[^\s@]+)$/;
function parseEmails(v) {
  let list = v;
  if (typeof v === 'string') {
    try { list = v.trim().startsWith('[') ? JSON.parse(v) : v.split(/[\s,;]+/); } catch { list = []; }
  }
  return [...new Set((Array.isArray(list) ? list : []).map((e) => String(e).trim().toLowerCase()).filter(Boolean))];
}

// האם המייל של החשבון מורשה לקופון
function emailAllowed(c, email) {
  if (!c.allowed_emails.length) return true;
  const e = String(email || '').toLowerCase();
  return c.allowed_emails.some((x) => (x.startsWith('@') ? e.endsWith(x) : e === x));
}

// קוד לפי המייל: מה שלפני ה-@ (באותיות גדולות; תווים שאסורים בקוד, כמו נקודה, הופכים למקף).
// קצר מדי – משלימים בתווים אקראיים; קוד תפוס – COHEN-2, COHEN-3...
function codeFromEmail(email) {
  let base = String(email ?? '').trim().split('@')[0].toUpperCase()
    .replace(/[^A-Z0-9_-]+/g, '-').replace(/-{2,}/g, '-').slice(0, 34).replace(/^[-_]+|[-_]+$/g, '');
  if (base.length < 3) base = (base ? `${base}-` : '') + randomCode(4);
  let code = base;
  for (let n = 2; byCode(code); n++) code = `${base}-${n}`;
  return code;
}

function parseIds(json) {
  try {
    const a = JSON.parse(json || '[]');
    return Array.isArray(a) ? a.map(Number).filter((n) => Number.isInteger(n) && n > 0) : [];
  } catch { return []; }
}

const toCoupon = (r) => (r ? {
  id: r.id, code: r.code, kind: r.kind, value: r.value, product_ids: parseIds(r.product_ids), allowed_emails: parseEmails(r.allowed_emails),
  max_uses: r.max_uses, max_players: r.max_players ?? null,
  used_count: r.used_count, per_account: r.per_account, valid_from: r.valid_from, valid_until: r.valid_until,
  active: Boolean(r.active), note: r.note, created_at: r.created_at,
} : null);

const get = (id) => toCoupon(db.prepare('SELECT * FROM coupons WHERE id = ?').get(Number(id)));
const byCode = (code) => toCoupon(db.prepare('SELECT * FROM coupons WHERE code = ?').get(normalizeCode(code)));
const list = () => db.prepare('SELECT * FROM coupons ORDER BY id DESC').all().map(toCoupon);

// תאריך בלבד (YYYY-MM-DD): from = תחילת היום, until = סוף היום.
// תאריך ושעה בלי אזור זמן (YYYY-MM-DDTHH:MM[:SS], גם עם רווח במקום T – מ-datetime-local בטופס) = שעון ישראל
// (התהליך רץ ב-Asia/Jerusalem, ראו tz.js). ערך עם אזור זמן מפורש (ISO עם Z/+02:00) נקרא כמו שהוא
function timeOf(v, endOfDay) {
  if (!v) return null;
  const s = String(v).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const [y, m, d] = s.split('-').map(Number);
    return endOfDay ? new Date(y, m - 1, d, 23, 59, 59, 999).getTime() : new Date(y, m - 1, d).getTime();
  }
  const local = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/.exec(s);
  if (local) {
    const [y, mo, d, h, mi, sec] = local.slice(1).map((x) => Number(x || 0));
    const t = new Date(y, mo - 1, d, h, mi, sec).getTime();
    return Number.isFinite(t) ? t : null;
  }
  const t = Date.parse(s);
  return Number.isFinite(t) ? t : null;
}

// בדיקת קופון למוצר ולחשבון. מחזיר { ok, message }
function check(c, product, accountId, now = Date.now()) {
  if (!c || !c.active) return { ok: false, message: 'קוד הקופון אינו תקין' };
  const from = timeOf(c.valid_from, false);
  const until = timeOf(c.valid_until, true);
  if (from != null && now < from) return { ok: false, message: 'הקופון עדיין אינו בתוקף' };
  if (until != null && now > until) return { ok: false, message: 'תוקף הקופון פג' };
  if (c.allowed_emails.length) {
    const acc = db.prepare('SELECT email FROM accounts WHERE id = ?').get(accountId);
    // לא מגלים שהקוד קיים – אותה הודעה כמו קוד שגוי
    if (!acc || !emailAllowed(c, acc.email)) return { ok: false, message: 'קוד הקופון אינו תקין' };
  }
  if (c.product_ids.length && !c.product_ids.includes(product.id)) return { ok: false, message: 'הקופון אינו חל על החבילה הזו' };
  if (c.max_uses != null && c.used_count >= c.max_uses) return { ok: false, message: 'הקופון כבר נוצל עד הסוף' };
  if (c.per_account > 0) {
    const { n } = db.prepare('SELECT COUNT(*) AS n FROM coupon_uses WHERE coupon_id = ? AND account_id = ?').get(c.id, accountId);
    if (n >= c.per_account) return { ok: false, message: 'כבר השתמשת בקופון הזה' };
  }
  return { ok: true, message: 'הקופון הופעל' };
}

function price(product, c) {
  const base = product.price_agorot;
  let discount = 0;
  if (c) {
    if (c.kind === 'free') discount = base;
    else if (c.kind === 'percent') discount = Math.round(base * Math.min(Math.max(c.value, 0), 100) / 100);
    else if (c.kind === 'fixed') discount = Math.min(Math.max(c.value, 0), base);
  }
  return { price: base, discount, total: base - discount };
}

// ---------- למייל "יש לך קופון" ----------
const shekelText = (agorot) => {
  const n = (Number(agorot) || 0) / 100;
  return `₪${Number.isInteger(n) ? n : n.toFixed(2)}`;
};

// מה הקופון נותן, במילים: 'החבילה "X" בחינם, עד 120 משתתפים' / '20% הנחה על כל החבילות'
function benefitText(c) {
  const names = c.product_ids.map((id) => products.get(id)).filter(Boolean).map((p) => `"${p.name}"`);
  const which = !names.length ? '' : names.length === 1 ? `החבילה ${names[0]}` : `החבילות ${names.join(', ')}`;
  let s;
  if (c.kind === 'free') s = which ? `${which} בחינם` : 'חבילה לבחירתך בחינם';
  else s = `${c.kind === 'percent' ? `${c.value}% הנחה` : `הנחה של ${shekelText(c.value)}`} על ${which || 'כל החבילות'}`;
  return c.max_players ? `${s}, עד ${c.max_players} משתתפים` : s;
}

// "עד" של הקופון לתצוגה: תאריך בלבד → "14.12.2026"; תאריך ושעה → "14.12.2026 בשעה 20:00" (שעון ישראל)
function validText(v) {
  if (!v) return '';
  const s = String(v).trim();
  const t = timeOf(s, true);
  if (t == null) return s;
  const d = new Date(t);
  const p = (n) => String(n).padStart(2, '0');
  const date = `${p(d.getDate())}.${p(d.getMonth() + 1)}.${d.getFullYear()}`;
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? date : `${date} בשעה ${p(d.getHours())}:${p(d.getMinutes())}`;
}

// אפשר לשלוח את הקופון במייל? מחזיר את הסיבה שלא, או '' (קופון מושבת / שפג תוקפו / שנוצל עד הסוף – לא שולחים)
function unsendable(c, now = Date.now()) {
  if (!c.active) return 'הקופון מושבת';
  const until = timeOf(c.valid_until, true);
  if (until != null && now > until) return 'תוקף הקופון פג';
  if (c.max_uses != null && c.used_count >= c.max_uses) return 'הקופון כבר נוצל עד הסוף';
  return '';
}

function validate(body = {}, current = null) {
  const pick = (k, d) => (body[k] !== undefined ? body[k] : current ? current[k] : d);
  const blankToNull = (v) => (v === '' || v === undefined || v === null ? null : v);
  const c = {
    code: normalizeCode(pick('code', '')) || randomCode(),
    kind: String(pick('kind', 'percent')),
    value: Number(pick('value', 0)),
    product_ids: (Array.isArray(pick('product_ids', [])) ? pick('product_ids', []) : []).map(Number).filter((n) => Number.isInteger(n) && n > 0),
    allowed_emails: parseEmails(pick('allowed_emails', [])),
    max_uses: blankToNull(pick('max_uses', null)),
    max_players: blankToNull(pick('max_players', null)),
    per_account: Number(pick('per_account', 1)),
    valid_from: blankToNull(pick('valid_from', null)),
    valid_until: blankToNull(pick('valid_until', null)),
    active: pick('active', true) ? 1 : 0,
    note: String(pick('note', '') ?? '').trim().slice(0, 300),
  };
  if (c.max_uses != null) c.max_uses = Number(c.max_uses);
  if (c.max_players != null) c.max_players = Number(c.max_players);
  if (c.kind === 'free') c.value = 0;
  const errors = [];
  if (!/^[A-Z0-9_-]{3,40}$/.test(c.code)) errors.push('קוד הקופון: 3–40 אותיות לועזיות / ספרות');
  if (!KINDS.includes(c.kind)) errors.push('סוג הקופון חייב להיות percent, fixed או free');
  if (c.kind === 'percent' && (!Number.isInteger(c.value) || c.value < 1 || c.value > 100)) errors.push('אחוז ההנחה חייב להיות בין 1 ל-100');
  if (c.kind === 'fixed' && (!Number.isInteger(c.value) || c.value < 1)) errors.push('סכום ההנחה (באגורות) חייב להיות חיובי');
  if (c.max_uses != null && (!Number.isInteger(c.max_uses) || c.max_uses < 1)) errors.push('מספר השימושים המרבי אינו תקין');
  if (c.max_players != null && (!Number.isInteger(c.max_players) || c.max_players < 1 || c.max_players > 100000)) errors.push('מספר המשתתפים אינו תקין');
  const badEmails = c.allowed_emails.filter((e) => !EMAIL_OR_DOMAIN.test(e));
  if (badEmails.length) errors.push(`כתובות לא תקינות ברשימת המורשים: ${badEmails.slice(0, 3).join(', ')}`);
  if (c.allowed_emails.length > 500) errors.push('רשימת המורשים ארוכה מדי (עד 500)');
  if (!Number.isInteger(c.per_account) || c.per_account < 0) errors.push('מספר השימושים לחשבון אינו תקין');
  if (c.valid_from && timeOf(c.valid_from) == null) errors.push('תאריך ההתחלה אינו תקין');
  if (c.valid_until && timeOf(c.valid_until, true) == null) errors.push('תאריך הסיום אינו תקין');
  if (c.valid_from && c.valid_until && timeOf(c.valid_from, false) > timeOf(c.valid_until, true)) errors.push('תאריך הסיום לפני תאריך ההתחלה');
  const dup = db.prepare('SELECT id FROM coupons WHERE code = ?').get(c.code);
  if (dup && (!current || dup.id !== current.id)) errors.push('קוד הקופון כבר קיים');
  return { c, error: errors.join(' · ') };
}

function create(c) {
  const r = db.prepare(`INSERT INTO coupons (code, kind, value, product_ids, allowed_emails, max_uses, max_players, per_account, valid_from,
    valid_until, active, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(c.code, c.kind, c.value, JSON.stringify(c.product_ids),
    JSON.stringify(c.allowed_emails), c.max_uses, c.max_players ?? null,
    c.per_account, c.valid_from, c.valid_until, c.active, c.note);
  return get(Number(r.lastInsertRowid));
}

function update(id, c) {
  db.prepare(`UPDATE coupons SET code = ?, kind = ?, value = ?, product_ids = ?, allowed_emails = ?, max_uses = ?, max_players = ?,
    per_account = ?, valid_from = ?, valid_until = ?, active = ?, note = ? WHERE id = ?`).run(c.code, c.kind, c.value,
    JSON.stringify(c.product_ids), JSON.stringify(c.allowed_emails), c.max_uses, c.max_players ?? null,
    c.per_account, c.valid_from, c.valid_until, c.active, c.note, Number(id));
  return get(id);
}

// קופון שנוצל (או שנרשם עליו תשלום בהעברה שממתין למימוש) לא נמחק – רק מושבת
function remove(id) {
  const used = db.prepare('SELECT 1 FROM coupon_uses WHERE coupon_id = ? LIMIT 1').get(Number(id))
    || db.prepare('SELECT 1 FROM purchases WHERE coupon_id = ? LIMIT 1').get(Number(id));
  if (used) {
    db.prepare('UPDATE coupons SET active = 0 WHERE id = ?').run(Number(id));
    return { deactivated: true };
  }
  return { deleted: db.prepare('DELETE FROM coupons WHERE id = ?').run(Number(id)).changes > 0 };
}

function uses(id) {
  return db.prepare(`SELECT u.id, u.at, u.account_id, u.purchase_id, a.email, a.name, p.status, p.paid_agorot, p.product_name, p.game_id
    FROM coupon_uses u LEFT JOIN accounts a ON a.id = u.account_id LEFT JOIN purchases p ON p.id = u.purchase_id
    WHERE u.coupon_id = ? ORDER BY u.id DESC`).all(Number(id));
}

module.exports = {
  KINDS, normalizeCode, parseEmails, randomCode, codeFromEmail, emailAllowed, benefitText, validText, unsendable,
  get, byCode, list, check, price, validate, create, update, remove, uses, toCoupon, timeOf,
};
