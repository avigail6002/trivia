// רכישות וזכאות: יצירת רכישה (עם שמירת מקום בקופון בתוך טרנזקציה), אישור תשלום, מתן ידני,
// וזכאות להפעלת משחק (מנוי בתוקף / כרטיס אירוע שלא נוצל / משחק ניסיון)
const { db } = require('../db');
const { tx } = require('./game');
const products = require('./products');
const coupons = require('./coupons');
const settings = require('./settings');

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const STALE_MS = 2 * HOUR;          // רכישה שלא שולמה תוך שעתיים – נכשלת ומשחררת את הקופון
const PAID = `('paid','granted')`;

class BillingError extends Error {
  constructor(message, status = 400, extra = {}) {
    super(message);
    this.status = status;
    Object.assign(this, extra);
  }
}

const get = (id) => db.prepare('SELECT * FROM purchases WHERE id = ?').get(Number(id));

const toPurchase = (r) => (r ? {
  id: r.id, account_id: r.account_id, product_id: r.product_id, kind: r.kind, product_name: r.product_name,
  max_players: r.max_players, valid_hours: r.valid_hours, period_days: r.period_days,
  price_agorot: r.price_agorot, discount_agorot: r.discount_agorot, paid_agorot: r.paid_agorot,
  coupon_code: r.coupon_code || '', status: r.status, provider: r.provider, game_id: r.game_id,
  valid_until: r.valid_until, created_at: r.created_at, paid_at: r.paid_at, note: r.note,
  used: r.kind === 'event' && r.game_id != null,
} : null);

const forAccount = (accountId) =>
  db.prepare('SELECT * FROM purchases WHERE account_id = ? ORDER BY id DESC').all(accountId).map(toPurchase);

function mustProduct(productId, { activeOnly = true } = {}) {
  const p = products.get(productId);
  if (!p || (activeOnly && !p.active)) throw new BillingError('החבילה לא נמצאה', 404);
  return p;
}

// הצעת מחיר. coupon_ok: null = לא נשלח קוד
function quote(accountId, productId, code) {
  const product = mustProduct(productId);
  const c = code ? coupons.byCode(code) : null;
  const verdict = code ? coupons.check(c, product, accountId) : null;
  const pr = coupons.price(product, verdict && verdict.ok ? c : null);
  return {
    product, ...pr, coupon_ok: verdict ? verdict.ok : null, message: verdict ? verdict.message : '',
  };
}

// סוף המנוי הפעיל (מילישניות) או null
function subscriptionUntil(accountId, now = Date.now()) {
  const r = db.prepare(`SELECT MAX(valid_until) AS u FROM purchases WHERE account_id = ? AND kind = 'subscription'
    AND status IN ${PAID}`).get(accountId);
  return r && r.u && r.u > now ? r.u : null;
}

function activeSubscription(accountId, now = Date.now()) {
  return db.prepare(`SELECT * FROM purchases WHERE account_id = ? AND kind = 'subscription' AND status IN ${PAID}
    AND valid_until > ? ORDER BY max_players DESC, valid_until DESC LIMIT 1`).get(accountId, now);
}

// אישור תשלום (אידמפוטנטי). מנוי: מתחיל מסוף המנוי הקיים, אם יש
function markPaid(id, provider = '', ref = '', status = 'paid') {
  return tx(() => {
    const p = get(id);
    if (!p) throw new BillingError('הרכישה לא נמצאה', 404);
    if (p.status === 'paid' || p.status === 'granted') return toPurchase(p);
    if (p.status !== 'pending') throw new BillingError('הרכישה אינה ממתינה לתשלום', 409);
    let validUntil = null;
    if (p.kind === 'subscription') {
      const base = Math.max(Date.now(), subscriptionUntil(p.account_id) || 0);
      validUntil = base + p.period_days * DAY;
    }
    db.prepare(`UPDATE purchases SET status = ?, provider = CASE WHEN ? <> '' THEN ? ELSE provider END,
      provider_ref = ?, paid_at = datetime('now','localtime'), valid_until = ? WHERE id = ?`)
      .run(status, provider, provider, String(ref || ''), validUntil, p.id);
    return toPurchase(get(p.id));
  });
}

// רכישה שנכשלה / בוטלה: משחררת את השימוש בקופון
function markFailed(id, status = 'failed') {
  return tx(() => {
    const p = get(id);
    if (!p || p.status !== 'pending') return toPurchase(p);
    db.prepare('UPDATE purchases SET status = ? WHERE id = ?').run(status, p.id);
    if (p.coupon_id) {
      const r = db.prepare('DELETE FROM coupon_uses WHERE purchase_id = ?').run(p.id);
      if (r.changes) db.prepare('UPDATE coupons SET used_count = MAX(used_count - 1, 0) WHERE id = ?').run(p.coupon_id);
    }
    return toPurchase(get(p.id));
  });
}

// יצירת רכישה: בדיקת הקופון ושמירת המקום בו בתוך טרנזקציה אחת (שני משתמשים בבת אחת לא יעברו את המגבלה)
function create(accountId, productId, code) {
  return tx(() => {
    const product = mustProduct(productId);
    let c = null;
    if (code) {
      c = coupons.byCode(code);
      const verdict = coupons.check(c, product, accountId);
      if (!verdict.ok) throw new BillingError(verdict.message, 400, { coupon_failed: true });
    }
    const pr = coupons.price(product, c);
    const r = db.prepare(`INSERT INTO purchases (account_id, product_id, kind, product_name, max_players, valid_hours, period_days,
      price_agorot, discount_agorot, paid_agorot, coupon_id, coupon_code, status, created_ms)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`).run(accountId, product.id, product.kind, product.name,
      product.max_players, product.valid_hours, product.period_days, pr.price, pr.discount, pr.total,
      c ? c.id : null, c ? c.code : '', Date.now());
    const id = Number(r.lastInsertRowid);
    if (c) {
      const u = db.prepare(`UPDATE coupons SET used_count = used_count + 1
        WHERE id = ? AND (max_uses IS NULL OR used_count < max_uses)`).run(c.id);
      if (!u.changes) throw new BillingError('הקופון כבר נוצל עד הסוף', 400, { coupon_failed: true });
      db.prepare('INSERT INTO coupon_uses (coupon_id, account_id, purchase_id) VALUES (?, ?, ?)').run(c.id, accountId, id);
    }
    // סכום 0 – מאושר מיד, בלי חברת סליקה
    if (pr.total === 0) return markPaid(id, 'free', '');
    return toPurchase(get(id));
  });
}

// מתן ידני על ידי המנהלת
function grant(accountId, productId, adminId, note = '') {
  return tx(() => {
    const product = mustProduct(productId, { activeOnly: false });
    const r = db.prepare(`INSERT INTO purchases (account_id, product_id, kind, product_name, max_players, valid_hours, period_days,
      price_agorot, discount_agorot, paid_agorot, status, provider, granted_by, note, created_ms)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'pending', 'grant', ?, ?, ?)`).run(accountId, product.id, product.kind, product.name,
      product.max_players, product.valid_hours, product.period_days, product.price_agorot, product.price_agorot,
      adminId, String(note || '').slice(0, 300), Date.now());
    return markPaid(Number(r.lastInsertRowid), 'grant', '', 'granted');
  });
}

function expireStale() {
  const old = db.prepare(`SELECT id FROM purchases WHERE status = 'pending' AND created_ms IS NOT NULL AND created_ms < ?`)
    .all(Date.now() - STALE_MS);
  for (const { id } of old) markFailed(id);
  return old.length;
}

function entitlement(accountId) {
  const until = subscriptionUntil(accountId);
  const { n } = db.prepare(`SELECT COUNT(*) AS n FROM purchases WHERE account_id = ? AND kind = 'event'
    AND status IN ${PAID} AND game_id IS NULL`).get(accountId);
  return {
    subscription_until: until ? new Date(until).toISOString() : null,
    event_passes: n,
    trial_players: settings.get('trial_players'),
  };
}

// לפני הפעלת משחק (לא מנהלת). נקרא בתוך הטרנזקציה של ההפעלה. מחזיר את התוכנית שנקבעה למשחק
function prepareStart(g, account, now = Date.now()) {
  const setPlan = (plan, cap, purchaseId) => {
    db.prepare('UPDATE games SET plan = ?, max_players = ?, purchase_id = ? WHERE id = ?').run(plan, cap, purchaseId, g.id);
    return { plan, max_players: cap };
  };
  // 1. כבר משויך לכרטיס אירוע בתוקף
  if (g.plan === 'event' && g.purchase_id) {
    const p = get(g.purchase_id);
    if (p && p.game_id === g.id && p.valid_until > now) return { plan: 'event', max_players: g.max_players };
  }
  // 2. מנוי בתוקף
  const sub = activeSubscription(account.id, now);
  if (sub) return setPlan('subscription', sub.max_players, sub.id);
  // 3. כרטיס אירוע שלא נוצל (הוותיק ביותר) – נצרך עכשיו
  const pass = db.prepare(`SELECT * FROM purchases WHERE account_id = ? AND kind = 'event' AND status IN ${PAID}
    AND game_id IS NULL ORDER BY id LIMIT 1`).get(account.id);
  if (pass) {
    db.prepare('UPDATE purchases SET game_id = ?, valid_until = ? WHERE id = ?').run(g.id, now + pass.valid_hours * HOUR, pass.id);
    return setPlan('event', pass.max_players, pass.id);
  }
  // 4. משחק ניסיון
  const trial = settings.get('trial_players');
  if (Number.isInteger(trial) && trial > 0) return setPlan('trial', trial, null);
  throw new BillingError('כדי להפעיל את המשחק צריך לרכוש כרטיס אירוע או מנוי', 402, { need_purchase: true });
}

// רשימה לאזור הניהול: status, month (YYYY-MM), account
function list({ status = '', month = '', account = null } = {}) {
  const where = [];
  const params = [];
  if (status) { where.push('p.status = ?'); params.push(String(status)); }
  if (/^\d{4}-\d{2}$/.test(String(month || ''))) { where.push(`substr(COALESCE(p.paid_at, p.created_at), 1, 7) = ?`); params.push(month); }
  if (account) { where.push('p.account_id = ?'); params.push(Number(account)); }
  const sqlWhere = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const items = db.prepare(`SELECT p.*, a.email, a.name AS account_name FROM purchases p LEFT JOIN accounts a ON a.id = p.account_id
    ${sqlWhere} ORDER BY p.id DESC`).all(...params).map((r) => ({ ...toPurchase(r), email: r.email, account_name: r.account_name }));
  const t = db.prepare(`SELECT COUNT(*) AS count,
      COALESCE(SUM(CASE WHEN p.status = 'paid' THEN p.paid_agorot ELSE 0 END), 0) AS paid_agorot,
      COALESCE(SUM(CASE WHEN p.status IN ${PAID} THEN p.discount_agorot ELSE 0 END), 0) AS discount_agorot,
      COALESCE(SUM(CASE WHEN p.status IN ${PAID} THEN 1 ELSE 0 END), 0) AS paid_count
    FROM purchases p ${sqlWhere}`).get(...params);
  return { items, totals: t };
}

module.exports = {
  BillingError, get, toPurchase, forAccount, quote, create, markPaid, markFailed, grant, expireStale, entitlement,
  prepareStart, subscriptionUntil, list,
};
