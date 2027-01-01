// מוצרים: כרטיסי אירוע ומנויים. המחירים באגורות
// coupon_only – תשלום בהעברה: הלקוח שולח בקשה (פנייה), מעביר את הכסף ומצרף אסמכתא,
// ואחרי אישור התשלום המנהלת יוצרת לו קופון אישי שמממש את החבילה. בלי קופון כזה אי אפשר לרכוש אותה
const pricing = require('../shared/pricing.mjs');
const { db } = require('../db');
const { MAX_PLAYERS, clamp, TOO_MANY } = require('./playerCap');

const KINDS = ['event', 'subscription'];

const toProduct = (r) => (r ? {
  id: r.id, kind: r.kind, name: r.name, description: r.description, max_players: clamp(r.max_players),
  price_agorot: r.price_agorot, valid_hours: r.valid_hours, period_days: r.period_days,
  active: Boolean(r.active), sort: r.sort, coupon_only: Boolean(r.coupon_only), created_at: r.created_at,
} : null);

// השדות שמוצגים ללקוחות (דף הנחיתה, החשבון שלי, מימוש קופון)
const publicView = ({ id, kind, name, description, max_players, price_agorot, valid_hours, period_days, coupon_only }) =>
  ({ id, kind, name, description, max_players, price_agorot, valid_hours, period_days, coupon_only: Boolean(coupon_only) });

const get = (id) => toProduct(db.prepare('SELECT * FROM products WHERE id = ?').get(Number(id)));
const list = () => db.prepare('SELECT * FROM products ORDER BY sort, id').all().map(toProduct);
const listActive = () => db.prepare('SELECT * FROM products WHERE active = 1 ORDER BY sort, id').all().map(toProduct);

// מה שמוצג לציבור בעמוד המחירים, באותו סדר ובאותם טקסטים כמו בדפדפן (shared/pricing.mjs)
const publicOffers = () => pricing.sortProducts(listActive().map(publicView)).map((p) => ({ ...p, price: pricing.formatPrice(p.price_agorot), per: pricing.validityText(p) }));

function validate(body = {}, current = null) {
  const pick = (k, d) => (body[k] !== undefined ? body[k] : current ? current[k] : d);
  const p = {
    kind: String(pick('kind', 'event')),
    name: String(pick('name', '')).trim(),
    description: String(pick('description', '') ?? '').trim(),
    max_players: Number(pick('max_players', 30)),
    price_agorot: Number(pick('price_agorot', 0)),
    valid_hours: Number(pick('valid_hours', 48)),
    period_days: Number(pick('period_days', 30)),
    active: pick('active', true) ? 1 : 0,
    sort: Number(pick('sort', 0)) || 0,
    coupon_only: pick('coupon_only', false) ? 1 : 0,
  };
  const errors = [];
  if (!KINDS.includes(p.kind)) errors.push('סוג המוצר חייב להיות event או subscription');
  if (!p.name || p.name.length > 80) errors.push('חסר שם למוצר (עד 80 תווים)');
  if (!Number.isInteger(p.max_players) || p.max_players < 1) errors.push('מספר המשתתפים אינו תקין');
  else if (p.max_players > MAX_PLAYERS) errors.push(TOO_MANY);
  if (!Number.isInteger(p.price_agorot) || p.price_agorot < 0) errors.push('המחיר (באגורות) חייב להיות מספר שלם חיובי');
  if (!Number.isInteger(p.valid_hours) || p.valid_hours < 1 || p.valid_hours > 24 * 365) errors.push('תוקף הכרטיס (שעות) אינו תקין');
  if (!Number.isInteger(p.period_days) || p.period_days < 1 || p.period_days > 3660) errors.push('אורך המנוי (ימים) אינו תקין');
  return { p, error: errors.join(' · ') };
}

function create(p) {
  const r = db.prepare(`INSERT INTO products (kind, name, description, max_players, price_agorot, valid_hours, period_days, active, sort,
    coupon_only) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(p.kind, p.name, p.description, p.max_players, p.price_agorot, p.valid_hours,
    p.period_days, p.active, p.sort, p.coupon_only);
  return get(Number(r.lastInsertRowid));
}

function update(id, p) {
  db.prepare(`UPDATE products SET kind = ?, name = ?, description = ?, max_players = ?, price_agorot = ?, valid_hours = ?,
    period_days = ?, active = ?, sort = ?, coupon_only = ? WHERE id = ?`).run(p.kind, p.name, p.description, p.max_players, p.price_agorot,
    p.valid_hours, p.period_days, p.active, p.sort, p.coupon_only, Number(id));
  return get(id);
}

// מחיקה = העברה לארכיון (services/archive.js). הרכישות שמרו עותק של פרטי החבילה, כך שהן לא נפגעות; שחזור מחזיר אותה עם אותו מזהה
function remove(id, by = null) {
  const archiveId = require('./archive').move('product', Number(id), { reason: 'admin', by });
  return { archived: Boolean(archiveId), archive_id: archiveId };
}

module.exports = { publicOffers, KINDS, get, list, listActive, validate, create, update, remove, toProduct, publicView };
