// רכישות וזכאות: יצירת רכישה (עם שמירת מקום בקופון בתוך טרנזקציה), אישור תשלום, מתן ידני,
// וזכאות להפעלת משחק (מנוי בתוקף / כרטיס אירוע שלא נוצל / משחק ניסיון)
const multi = require('./multi');
const { db } = require('../db');
const { tx, countPlayers } = require('./game');
const products = require('./products');
const coupons = require('./coupons');
const settings = require('./settings');
const accounts = require('./accounts');
const paging = require('./paging');
const playerCap = require('./playerCap');

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const STALE_MS = 2 * HOUR;          // רכישה שלא שולמה תוך שעתיים – נכשלת ומשחררת את הקופון
const PAID = `('paid','granted')`;
// הכנסות: שולמו בפועל. prepaid – העברה בנקאית שהמנהלת אישרה בפנייה, והקופון שנשלח ללקוח עוד לא מומש:
// נספרת בהכנסות מרגע האישור, אבל עוד לא נותנת חבילה (ראו redeemPrepaid – המימוש הופך אותה לרכישה הפעילה)
const REVENUE = `('paid','prepaid')`;

class BillingError extends Error {
  constructor(message, status = 400, extra = {}) {
    super(message);
    this.status = status;
    Object.assign(this, extra);
  }
}

const get = (id) => db.prepare('SELECT * FROM purchases WHERE id = ?').get(Number(id));
const isPaid = (p) => Boolean(p) && (p.status === 'paid' || p.status === 'granted');

// אמצעי תשלום ידני (תשלום שהמנהלת רושמת: העברה, ביט וכו')
const PAY_METHODS = { transfer: 'העברה בנקאית', bit: 'ביט / פייבוקס', cash: 'מזומן', check: 'צ׳ק', other: 'אחר' };
const NEEDS_PROOF = ['transfer', 'bit', 'check'];   // חייבים מספר אסמכתא או צילום

// איך שולמה הרכישה: coupon (קופון שכיסה הכול) | manual (תשלום ידני) | grant (מתן ידני בלי תשלום) | free | card (סליקה)
function methodOf(p) {
  if (!p) return null;
  if (p.provider === 'manual') return 'manual';
  if (p.provider === 'grant') return 'grant';
  if (p.coupon_code && !p.paid_agorot) return 'coupon';
  if (p.provider === 'free') return 'free';
  return 'card';
}

const toPurchase = (r) => (r ? {
  id: r.id, account_id: r.account_id, product_id: r.product_id, kind: r.kind, product_name: r.product_name,
  max_players: r.max_players, valid_hours: r.valid_hours, period_days: r.period_days,
  price_agorot: r.price_agorot, discount_agorot: r.discount_agorot, paid_agorot: r.paid_agorot,
  coupon_code: r.coupon_code || '', status: r.status, provider: r.provider, game_id: r.game_id,
  valid_until: r.valid_until, created_at: r.created_at, paid_at: r.paid_at, note: r.note,
  used: r.kind === 'event' && r.game_id != null,
  method: methodOf(r), pay_method: r.pay_method || '', provider_ref: r.provider_ref || '', has_receipt: Boolean(r.receipt_file),
  ticket_id: r.ticket_id ?? null,   // תשלום שאושר בפנייה (רק ברשימות שמצרפות אותו – TICKET_OF)
} : null);

// הפנייה שבה אושר התשלום: הפנייה שהקופון של הרכישה קושר אליה (בקשת רכישה בהעברה)
const TICKET_OF = `(SELECT MIN(t.id) FROM tickets t WHERE p.coupon_id IS NOT NULL AND t.req_coupon_id = p.coupon_id
  AND t.account_id = p.account_id) AS ticket_id`;

const forAccount = (accountId) =>
  db.prepare('SELECT * FROM purchases WHERE account_id = ? ORDER BY id DESC').all(accountId).map(toPurchase);

function mustProduct(productId, { activeOnly = true } = {}) {
  const p = products.get(productId);
  if (!p || (activeOnly && !p.active)) throw new BillingError('החבילה לא נמצאה', 404);
  return p;
}

// חבילה בתשלום בהעברה נרכשת רק עם קופון שמכסה את כל המחיר (הקופון האישי שהמנהלת יוצרת אחרי אישור ההעברה)
const TRANSFER_ONLY = 'החבילה הזו נרכשת בהעברה בנקאית: שלחו בקשה, ואחרי שנאשר את התשלום תקבלו קוד קופון אישי לרכישה';
const transferBlocked = (product, c, total) => product.coupon_only && (!c || total > 0);

// החבילה כפי שתירכש עם הקופון: קופון עם מספר משתתפים משלו גובר על מספר המשתתפים שבחבילה
const withCoupon = (product, c) => (c && c.max_players ? { ...product, max_players: playerCap.clamp(c.max_players) } : product);

// הצעת מחיר. coupon_ok: null = לא נשלח קוד
function quote(accountId, productId, code) {
  const product = mustProduct(productId);
  const c = code ? coupons.byCode(code) : null;
  const verdict = code ? coupons.check(c, product, accountId) : null;
  const ok = verdict && verdict.ok;
  const pr = coupons.price(product, ok ? c : null);
  const blocked = transferBlocked(product, ok ? c : null, pr.total);
  return {
    product, ...pr, coupon_ok: verdict ? verdict.ok : null,
    message: verdict && !(ok && blocked) ? verdict.message : blocked && code ? 'הקופון אינו מכסה את החבילה הזו' : '',
    max_players: withCoupon(product, ok ? c : null).max_players, transfer_only: blocked,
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
      provider_ref = ?, paid_at = il_now(), valid_until = ? WHERE id = ?`)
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
    if (transferBlocked(product, c, pr.total)) throw new BillingError(TRANSFER_ONLY, 400, { transfer_only: true });
    // קופון חינם שהתשלום עליו כבר אושר בפנייה (העברה בנקאית) – הרכישה שנרשמה אז הופכת לחבילה הפעילה
    if (c && pr.total === 0) {
      const pre = db.prepare(`SELECT * FROM purchases WHERE coupon_id = ? AND account_id = ? AND status = 'prepaid'
        ORDER BY id LIMIT 1`).get(c.id, accountId);
      if (pre) return redeemPrepaid(pre, product, c);
    }
    const r = db.prepare(`INSERT INTO purchases (account_id, product_id, kind, product_name, max_players, valid_hours, period_days,
      price_agorot, discount_agorot, paid_agorot, coupon_id, coupon_code, status, created_ms)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`).run(accountId, product.id, product.kind, product.name,
      withCoupon(product, c).max_players, product.valid_hours, product.period_days, pr.price, pr.discount, pr.total,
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

// מימוש קופון של העברה שכבר נרשמה (prepaid): שמירת המקום בקופון כמו ברכישה רגילה, והרכישה מקבלת את פרטי החבילה
// שממומשת ונעשית פעילה. הסכום, אמצעי התשלום ותאריך התשלום (paid_at – מתי שהמנהלת אישרה) נשארים. בתוך הטרנזקציה של create
function redeemPrepaid(pre, product, c) {
  const u = db.prepare(`UPDATE coupons SET used_count = used_count + 1
    WHERE id = ? AND (max_uses IS NULL OR used_count < max_uses)`).run(c.id);
  if (!u.changes) throw new BillingError('הקופון כבר נוצל עד הסוף', 400, { coupon_failed: true });
  db.prepare('INSERT INTO coupon_uses (coupon_id, account_id, purchase_id) VALUES (?, ?, ?)').run(c.id, pre.account_id, pre.id);
  const validUntil = product.kind === 'subscription'
    ? Math.max(Date.now(), subscriptionUntil(pre.account_id) || 0) + product.period_days * DAY : null;
  db.prepare(`UPDATE purchases SET product_id = ?, kind = ?, product_name = ?, max_players = ?, valid_hours = ?, period_days = ?,
    price_agorot = ?, discount_agorot = ?, coupon_code = ?, status = 'paid', valid_until = ? WHERE id = ?`).run(product.id, product.kind,
    product.name, withCoupon(product, c).max_players, product.valid_hours, product.period_days, product.price_agorot,
    Math.max(product.price_agorot - pre.paid_agorot, 0), c.code, validUntil, pre.id);
  return toPurchase(get(pre.id));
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

// ---------- תשלום ידני וקישור למשחק ----------

// קישור רכישה (כרטיס אירוע) למשחק של אותו לקוח. משחק שעוד לא הופעל – הכרטיס שמור לו, והתוקף מתחיל בהפעלה;
// משחק שכבר רץ / הסתיים – לתיעוד (והמשחק עובר לכרטיס, עם מגבלת המשתתפים שלו)
function linkGame(purchaseId, gameId) {
  return tx(() => {
    const p = get(purchaseId);
    if (!p) throw new BillingError('הרכישה לא נמצאה', 404);
    if (!isPaid(p)) throw new BillingError('אפשר לקשר רק רכישה ששולמה');
    if (p.kind !== 'event') throw new BillingError('מנוי חל על כל המשחקים של הלקוח – אין צורך לקשר אותו למשחק');
    const g = db.prepare('SELECT * FROM games WHERE id = ?').get(Number(gameId));
    if (!g) throw new BillingError('המשחק לא נמצא', 404);
    if (g.owner_id !== p.account_id) throw new BillingError('המשחק שייך ללקוח אחר');
    if (p.game_id != null && p.game_id !== g.id) throw new BillingError(`הכרטיס כבר משויך למשחק #${p.game_id}`);
    if (g.purchase_id && g.purchase_id !== p.id) {
      const other = get(g.purchase_id);
      if (other && other.kind === 'event' && other.game_id === g.id) throw new BillingError(`המשחק כבר משויך לרכישה #${other.id}`);
    }
    if (g.status === 'draft') {
      db.prepare('UPDATE purchases SET game_id = ?, valid_until = NULL WHERE id = ?').run(g.id, p.id);
    } else {
      db.prepare('UPDATE purchases SET game_id = ?, valid_until = COALESCE(valid_until, ?) WHERE id = ?')
        .run(g.id, Date.now() + p.valid_hours * HOUR, p.id);
    }
    db.prepare(`UPDATE games SET plan = 'event', purchase_id = ?, max_players = ? WHERE id = ?`).run(p.id, p.max_players, g.id);
    return toPurchase(get(p.id));
  });
}

// תשלום שהמנהלת רושמת ידנית (העברה בנקאית, ביט...). amountAgorot – הסכום ששולם בפועל
function validateManual(body = {}) {
  const errors = [];
  const accountId = Number(body.account_id);
  const productId = Number(body.product_id);
  const amount = Math.round(Number(String(body.amount ?? '').replace(/[,₪\s]/g, '')) * 100);
  const payMethod = String(body.pay_method || '');
  const ref = String(body.ref || '').trim().slice(0, 120);
  const gameId = body.game_id ? Number(body.game_id) : null;
  if (!Number.isInteger(accountId) || !accounts.byId(accountId)) errors.push('בחרו לקוח');
  if (!Number.isInteger(productId) || !products.get(productId)) errors.push('בחרו חבילה');
  if (!Number.isInteger(amount) || amount < 0 || amount > 100000000) errors.push('הסכום אינו תקין');
  if (!PAY_METHODS[payMethod]) errors.push('בחרו אמצעי תשלום');
  if (gameId != null && !Number.isInteger(gameId)) errors.push('המשחק אינו תקין');
  return {
    m: { accountId, productId, amount, payMethod, ref, gameId, note: String(body.note || '').trim().slice(0, 300) },
    errors,
    needsProof: NEEDS_PROOF.includes(payMethod),
  };
}

function recordManual(m, { adminId, receiptFile = '' }) {
  return tx(() => {
    const product = mustProduct(m.productId, { activeOnly: false });
    const discount = Math.max(product.price_agorot - m.amount, 0);
    const r = db.prepare(`INSERT INTO purchases (account_id, product_id, kind, product_name, max_players, valid_hours, period_days,
      price_agorot, discount_agorot, paid_agorot, status, provider, granted_by, note, pay_method, receipt_file, created_ms)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 'manual', ?, ?, ?, ?, ?)`).run(m.accountId, product.id, product.kind,
      product.name, product.max_players, product.valid_hours, product.period_days, product.price_agorot, discount, m.amount,
      adminId, m.note, m.payMethod, receiptFile, Date.now());
    const id = Number(r.lastInsertRowid);
    markPaid(id, 'manual', m.ref);
    if (m.gameId) linkGame(id, m.gameId);
    return toPurchase(get(id));
  });
}

// העברה בנקאית שהמנהלת אישרה בפנייה (בקשת רכישה עם קופון אישי). amount – באגורות, ref – מספר אסמכתא (רשות).
// הקופון עוד לא מומש → רכישה prepaid (בהכנסות מעכשיו, החבילה – כשהלקוח מממש). כבר מומש → הרכישה של המימוש
// (שנרשמה כקופון חינם) מתעדכנת לתשלום בהעברה. תשלום שכבר נרשם לקופון הזה – שגיאה
function recordTicketPayment(ticket, { amount, ref = '', adminId }) {
  const r = ticket.request;
  const c = r && r.coupon_id ? coupons.get(r.coupon_id) : null;
  if (!c) throw new BillingError('קודם יוצרים קופון לבקשה');
  if (!Number.isInteger(amount) || amount < 1 || amount > 100000000) throw new BillingError('הסכום שהתקבל אינו תקין');
  const note = `העברה בנקאית – פנייה #${ticket.id}`;
  const cleanRef = String(ref || '').trim().slice(0, 120);
  return tx(() => {
    const done = db.prepare(`SELECT id FROM purchases WHERE coupon_id = ? AND account_id = ? AND provider = 'manual'`).get(c.id, ticket.account_id);
    if (done) throw new BillingError(`התשלום על הקופון הזה כבר נרשם (רכישה #${done.id})`, 409);
    const redeemed = db.prepare(`SELECT * FROM purchases WHERE coupon_id = ? AND account_id = ? AND status IN ${PAID}
      ORDER BY id LIMIT 1`).get(c.id, ticket.account_id);
    if (redeemed && redeemed.provider !== 'free') throw new BillingError(`הקופון כבר מומש ברכישה #${redeemed.id} ששולמה באתר`, 409);
    if (redeemed) {
      db.prepare(`UPDATE purchases SET provider = 'manual', pay_method = 'transfer', provider_ref = ?, paid_agorot = ?, discount_agorot = ?,
        status = 'paid', granted_by = ?, note = ? WHERE id = ?`).run(cleanRef, amount, Math.max(redeemed.price_agorot - amount, 0),
        adminId, note, redeemed.id);
      return toPurchase(get(redeemed.id));
    }
    const product = mustProduct(r.product_id, { activeOnly: false });
    const res = db.prepare(`INSERT INTO purchases (account_id, product_id, kind, product_name, max_players, valid_hours, period_days,
      price_agorot, discount_agorot, paid_agorot, coupon_id, coupon_code, status, provider, provider_ref, granted_by, note, pay_method,
      created_ms, paid_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'prepaid', 'manual', ?, ?, ?, 'transfer', ?, il_now())`)
      .run(ticket.account_id, product.id, product.kind, product.name, withCoupon(product, c).max_players, product.valid_hours,
        product.period_days, product.price_agorot, Math.max(product.price_agorot - amount, 0), amount, c.id, c.code,
        cleanRef, adminId, note, Date.now());
    return toPurchase(get(Number(res.lastInsertRowid)));
  });
}

const receiptOf = (id) => {
  const p = get(id);
  return p && p.receipt_file ? p.receipt_file : null;
};

function attachReceipt(id, file) {
  const p = get(id);
  if (!p) throw new BillingError('הרכישה לא נמצאה', 404);
  db.prepare('UPDATE purchases SET receipt_file = ? WHERE id = ?').run(file, p.id);
  return { previous: p.receipt_file || '', purchase: toPurchase(get(p.id)) };
}

// ---------- כל המשחקים (אזור הניהול): איך כל משחק "שולם" ----------
// pay: admin (משחק של המנהלת) | none (טרם הופעל, בלי תשלום) | trial | subscription / event לפי אמצעי התשלום של הרכישה
const GAME_FROM = `FROM games g
  LEFT JOIN accounts a ON a.id = g.owner_id
  LEFT JOIN purchases p ON p.id = COALESCE(g.purchase_id, (SELECT x.id FROM purchases x WHERE x.game_id = g.id ORDER BY x.id DESC LIMIT 1))`;
// אופן התשלום של משחק – כמו methodOf ו-gameRow, ב-SQL (כדי לסנן ולספור לפיו במסד, ולטעון בעמודים)
const PAY_SQL = `CASE
    WHEN a.role = 'admin' THEN 'admin'
    WHEN p.id IS NOT NULL THEN CASE
      WHEN p.provider = 'manual' THEN 'manual'
      WHEN p.provider = 'grant' THEN 'grant'
      WHEN p.coupon_code <> '' AND COALESCE(p.paid_agorot, 0) = 0 THEN 'coupon'
      WHEN p.provider = 'free' THEN 'free'
      ELSE 'card' END
    WHEN g.plan = 'trial' THEN 'trial'
    ELSE 'none' END`;
const GAME_SQL = `SELECT g.id, g.name, g.status, g.plan, g.max_players, g.created_at, g.owner_id,
    a.name AS owner_name, a.email AS owner_email, a.role AS owner_role,
    (SELECT COUNT(*) FROM game_players gp WHERE gp.game_id = g.id) AS players,
    p.id AS p_id, p.kind AS p_kind, p.product_name AS p_product, p.status AS p_status, p.provider AS p_provider,
    p.provider_ref AS p_ref, p.coupon_id AS p_coupon_id, p.coupon_code AS p_coupon, p.paid_agorot AS p_paid,
    p.price_agorot AS p_price, p.pay_method AS p_pay_method, p.receipt_file AS p_receipt, p.paid_at AS p_paid_at,
    ${PAY_SQL} AS pay_sql
  ${GAME_FROM}`;

function gameRow(r) {
  const purchase = r.p_id ? {
    id: r.p_id, kind: r.p_kind, product_name: r.p_product, status: r.p_status, provider_ref: r.p_ref || '',
    coupon_id: r.p_coupon_id, coupon_code: r.p_coupon || '', paid_agorot: r.p_paid, price_agorot: r.p_price,
    pay_method: r.p_pay_method || '', has_receipt: Boolean(r.p_receipt), paid_at: r.p_paid_at,
    method: methodOf({ provider: r.p_provider, coupon_code: r.p_coupon, paid_agorot: r.p_paid }),
  } : null;
  return {
    id: r.id, name: r.name, status: r.status, plan: r.plan, max_players: r.max_players, created_at: r.created_at, players: r.players,
    owner: r.owner_id ? { id: r.owner_id, name: r.owner_name, email: r.owner_email } : null,
    pay: r.pay_sql,   // PAY_SQL – אותו חישוב שלפיו מסננים וסופרים
    purchase,
  };
}

const PAY_FILTERS = ['admin', 'none', 'trial', 'coupon', 'manual', 'grant', 'free', 'card'];

// q: שם / מספר משחק, לקוח, קוד קופון או אסמכתא; status; pay; month (YYYY-MM); account – רק המשחקים של לקוח אחד.
// page (paging.page) – עמוד אחד מהרשימה; בלי page – עד 1000 המשחקים האחרונים.
// counts / total – לכל המשחקים שמתאימים לסינון (בלי סינון pay), לא רק לעמוד
function listGames({ q = '', status = '', pay = '', month = '', account = null, page = null } = {}) {
  const where = [];
  const params = [];
  if (account) { where.push('g.owner_id = ?'); params.push(Number(account)); }
  const byStatus = multi.where(status, 'g.status', (s) => ['draft', 'live', 'ended'].includes(s));
  if (byStatus) { where.push(byStatus.sql); params.push(...byStatus.params); }
  if (/^\d{4}-\d{2}$/.test(String(month || ''))) { where.push('substr(g.created_at, 1, 7) = ?'); params.push(month); }
  const text = String(q || '').trim();
  if (text) {
    const like = `%${text}%`;
    where.push('(g.name LIKE ? OR a.email LIKE ? OR a.name LIKE ? OR p.coupon_code LIKE ? OR p.provider_ref LIKE ? OR CAST(g.id AS TEXT) = ?)');
    params.push(like, like, like, like, like, text.replace(/^#/, ''));
  }
  const sqlWhere = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const counts = {};
  let total = 0;
  for (const r of db.prepare(`SELECT ${PAY_SQL} AS pay, COUNT(*) AS n ${GAME_FROM} ${sqlWhere} GROUP BY 1`).all(...params)) {
    counts[r.pay] = r.n;
    total += r.n;
  }
  const byPay = PAY_FILTERS.includes(pay);
  const rows = db.prepare(`${GAME_SQL} ${byPay ? `${sqlWhere ? sqlWhere + ' AND' : 'WHERE'} ${PAY_SQL} = ?` : sqlWhere}
    ORDER BY g.id DESC${paging.sql(page, 1000)}`).all(...params, ...(byPay ? [pay] : [])).map(gameRow);
  return { ...paging.result(rows, page), counts, total };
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
    trial_players: settings.trialPlayers(),
    can_start: planFor(null, accountId) != null,
    active_coupon: activeCoupon(accountId),
  };
}

// זכאות בתוקף שהתקבלה בקוד קופון (לפס החיובי באזור האישי), או null. אם יש כמה – הכי הרבה משתתפים, ואז התוקף המאוחר.
// until_kind: datetime – until הוא רגע סיום (מנוי / כרטיס שכבר הופעל); date – סוף היום של תוקף הקופון (until = התאריך כפי שנשמר בקופון);
// hours – כרטיס שלא הופעל ולקופון אין תאריך סיום: בתוקף valid_hours שעות מתחילת המשחק
function activeCoupon(accountId, now = Date.now()) {
  const rows = db.prepare(`SELECT * FROM purchases WHERE account_id = ? AND coupon_code <> '' AND status IN ${PAID}
    AND ((kind = 'subscription' AND valid_until > ?) OR (kind = 'event' AND (valid_until IS NULL OR valid_until > ?)))`)
    .all(accountId, now, now);
  let best = null;
  for (const p of rows) {
    let v;
    if (p.valid_until != null) {
      v = { until: new Date(p.valid_until).toISOString(), until_kind: 'datetime', sortKey: p.valid_until };
    } else {
      if (p.game_id != null) continue;   // כרטיס שהמנהלת קישרה למשחק ועוד לא הופעל – שייך לאותו משחק בלבד
      const c = p.coupon_id ? coupons.get(p.coupon_id) : coupons.byCode(p.coupon_code);
      const cu = c ? coupons.timeOf(c.valid_until, true) : null;
      v = cu != null && cu > now
        ? { until: c.valid_until, until_kind: /^\d{4}-\d{2}-\d{2}$/.test(String(c.valid_until)) ? 'date' : 'datetime', sortKey: cu }
        : { until: null, until_kind: 'hours', sortKey: now + p.valid_hours * HOUR };
    }
    const cand = { code: p.coupon_code, kind: p.kind, max_players: p.max_players, valid_hours: p.valid_hours,
      started: p.kind === 'event' && p.valid_until != null, ...v };
    if (!best || cand.max_players > best.max_players || (cand.max_players === best.max_players && cand.sortKey > best.sortKey)) best = cand;
  }
  if (!best) return null;
  const { sortKey, ...out } = best;
  return out;
}

// איך ייפתח המשחק g (null = משחק חדש) של החשבון, או null אם אין זכאות. לא משנה דבר במסד.
// { plan, max_players, purchase_id, keep: המשחק כבר משויך לכרטיס בתוקף, pass: כרטיס אירוע שייצרך }
function planFor(g, accountId, now = Date.now()) {
  const p = findPlan(g, accountId, now);
  return p && { ...p, max_players: playerCap.clamp(p.max_players) };   // גם רכישה ישנה עם מספר גדול יותר
}
function findPlan(g, accountId, now) {
  // 1. כבר משויך לכרטיס אירוע בתוקף, או לכרטיס שהמנהלת קישרה למשחק לפני ההפעלה (התוקף יתחיל בהפעלה)
  if (g && g.plan === 'event' && g.purchase_id) {
    const p = get(g.purchase_id);
    if (p && p.game_id === g.id && isPaid(p)) {
      if (p.valid_until == null) return { plan: 'event', max_players: p.max_players, purchase_id: p.id, bound: p };
      if (p.valid_until > now) return { plan: 'event', max_players: g.max_players, purchase_id: p.id, keep: true };
    }
  }
  // 2. מנוי בתוקף
  const sub = activeSubscription(accountId, now);
  if (sub) return { plan: 'subscription', max_players: sub.max_players, purchase_id: sub.id };
  // 3. משחק מוכן שהתקבל בחינם (עד free_players משתתפים) – לפני כרטיס האירוע, כדי שמשחק חינם לא ינצל כרטיס ששולם עליו
  const trial = settings.trialPlayers();
  if (g && g.free_players > 0) return { plan: 'trial', max_players: Math.max(g.free_players, trial), purchase_id: null };
  // 4. כרטיס אירוע שלא נוצל (הוותיק ביותר)
  const pass = db.prepare(`SELECT * FROM purchases WHERE account_id = ? AND kind = 'event' AND status IN ${PAID}
    AND game_id IS NULL ORDER BY id LIMIT 1`).get(accountId);
  if (pass) return { plan: 'event', max_players: pass.max_players, purchase_id: pass.id, pass };
  // 5. משחק ניסיון (אם הופעל באזור הניהול)
  if (trial > 0) return { plan: 'trial', max_players: trial, purchase_id: null };
  return null;
}

const NEED_PURCHASE = 'כדי לפתוח את הלובי צריך כרטיס אירוע, מנוי או קוד קופון';

// יש במשחק יותר שחקנים ממה שמותר: בטיוטה מסירים שחקנים; בהתחלה מחדש השחקנים נשמרים, ולכן קודם מאפסים
function mustFit(g, max) {
  const n = countPlayers(g.id);
  if (max == null || n <= max) return;
  throw new BillingError(g.status === 'draft'
    ? `יש בלובי ${n} שחקנים, והחבילה מתאימה לעד ${max}. אפשר להסיר שחקנים או לבחור חבילה גדולה יותר`
    : `במשחק יש ${n} שחקנים, ועכשיו אפשר עד ${max}. אפשר לאפס את המשחק ולצרף את השחקנים מחדש`, 409);
}

// המנהלת מפעילה משחק (גם של לקוח): הכרטיס של הלקוח לא נצרך, אבל מגבלת השחקנים נרשמת כמו בכל משחק
function prepareAdminStart(g) {
  const owner = g.owner_id != null ? accounts.byId(g.owner_id) : null;
  const plan = playerCap.bigCapacity(g.id) == null && owner && owner.role !== 'admin' ? planFor(g, owner.id) : null;
  const max = plan ? plan.max_players : playerCap.capOf(g.id);
  mustFit(g, max);
  db.prepare('UPDATE games SET max_players = ? WHERE id = ?').run(max, g.id);
}

// לפני הפעלת משחק או התחלה מחדש (לא מנהלת). נקרא בתוך הטרנזקציה של ההפעלה. מחזיר את התוכנית שנקבעה למשחק
function prepareStart(g, account, now = Date.now()) {
  const p = planFor(g, account.id, now);
  if (!p) throw new BillingError(NEED_PURCHASE, 402, { need_purchase: true });
  // החבילה התחלפה או הוקטנה אחרי שנכנסו שחקנים ללובי: לא מפעילים מעבר למגבלה, והכרטיס לא נצרך
  mustFit(g, p.max_players);
  if (p.keep) return { plan: p.plan, max_players: p.max_players };
  // כרטיס אירוע נצרך עכשיו: התוקף מתחיל מרגע ההפעלה
  if (p.pass) db.prepare('UPDATE purchases SET game_id = ?, valid_until = ? WHERE id = ?').run(g.id, now + p.pass.valid_hours * HOUR, p.pass.id);
  if (p.bound) db.prepare('UPDATE purchases SET valid_until = ? WHERE id = ?').run(now + p.bound.valid_hours * HOUR, p.bound.id);
  db.prepare('UPDATE games SET plan = ?, max_players = ?, purchase_id = ? WHERE id = ?').run(p.plan, p.max_players, p.purchase_id, g.id);
  return { plan: p.plan, max_players: p.max_players };
}

// מגבלת המשתתפים בלובי של טיוטה, לפי החבילה שתופעל. null = אין חבילה (משחק של המנהלת) – רק התקרה הכללית (game.limitOf)
function lobbyLimit(g) {
  const big = playerCap.bigCapacity(g.id);
  if (big != null) return big;
  const owner = g.owner_id != null ? accounts.byId(g.owner_id) : null;
  if (!owner || owner.role === 'admin') return null;
  const p = planFor(g, owner.id);
  return p ? p.max_players : 0;
}

// האם החשבון יכול להפעיל משחק (המנהלת – תמיד)
function canStart(account, g = null) {
  if (!account) return false;
  return account.role === 'admin' || planFor(g, account.id) != null;
}

// משחק בטיוטה שבעליו לא יכול להפעיל אותו: הלובי נעול, קוד ההצטרפות מוסתר ואי אפשר להצטרף בטלפון
function gameLocked(g) {
  if (!g || g.status !== 'draft') return false;
  const owner = g.owner_id != null ? accounts.byId(g.owner_id) : null;
  return Boolean(owner) && !canStart(owner, g);
}

// תמונת מצב של משחק נעול, בלי קוד ההצטרפות (לוח המנחה ומסך ההקרנה)
const hideJoinCode = (snap) => (snap && snap.game ? { ...snap, game: { ...snap.game, join_code: null } } : snap);

// קופון שהוזן בלי לבחור חבילה: כל החבילות הפעילות שהוא חל עליהן, מהזולה (אחרי ההנחה) ליקרה
function couponOffers(accountId, code) {
  const c = coupons.byCode(code);
  const offers = [];
  let message = '';
  for (const product of products.listActive()) {
    const verdict = coupons.check(c, product, accountId);
    const pr = verdict.ok ? coupons.price(product, c) : null;
    if (pr && !transferBlocked(product, c, pr.total)) offers.push({ product: products.publicView(withCoupon(product, c)), ...pr });
    else if (!message) message = verdict.ok ? 'הקופון אינו חל על אף חבילה זמינה' : verdict.message;
  }
  if (!offers.length) return { ok: false, message: c && c.product_ids.length ? 'הקופון אינו חל על אף חבילה זמינה' : message || 'קוד הקופון אינו תקין', offers };
  offers.sort((a, b) => a.total - b.total);
  return { ok: true, message: 'הקופון תקין', offers };
}

// רשימה לאזור הניהול: status, month (YYYY-MM), account. page – עמוד אחד (totals תמיד לכל הרשימה)
function list({ status = '', month = '', account = null, method = '', page = null } = {}) {
  const where = [];
  const params = [];
  const byStatus = multi.where(status, 'p.status');
  if (byStatus) { where.push(byStatus.sql); params.push(...byStatus.params); }
  // אמצעי תשלום (כמו methodOf, ב-SQL). manual – כל התשלומים הידניים; manual_other – בלי ההעברות
  const METHOD_SQL = {
    manual: `p.provider = 'manual'`, grant: `p.provider = 'grant'`, transfer: `p.provider = 'manual' AND p.pay_method = 'transfer'`,
    manual_other: `p.provider = 'manual' AND COALESCE(p.pay_method, '') <> 'transfer'`,
    coupon: `p.provider NOT IN ('manual','grant') AND p.coupon_code <> '' AND p.paid_agorot = 0`,
    free: `p.provider = 'free' AND NOT (p.coupon_code <> '' AND p.paid_agorot = 0)`,
    card: `p.provider NOT IN ('manual','grant','free') AND NOT (p.coupon_code <> '' AND p.paid_agorot = 0)`,
  };
  const byMethod = multi.whereAny(method, METHOD_SQL);
  if (byMethod) where.push(byMethod);
  if (/^\d{4}-\d{2}$/.test(String(month || ''))) { where.push(`substr(COALESCE(p.paid_at, p.created_at), 1, 7) = ?`); params.push(month); }
  if (account) { where.push('p.account_id = ?'); params.push(Number(account)); }
  const sqlWhere = where.length ? 'WHERE ' + where.join(' AND ') : '';
  // חשבון שנמחק: השם והמייל מהארכיון (הרכישה עצמה נשארת – רישום כספי)
  const rows = db.prepare(`SELECT p.*, COALESCE(a.email, x.owner_email) AS email, COALESCE(a.name, x.owner_name) AS account_name,
      a.id IS NULL AS account_deleted, ${TICKET_OF}
    FROM purchases p LEFT JOIN accounts a ON a.id = p.account_id
    LEFT JOIN archive x ON a.id IS NULL AND x.id = (SELECT MAX(y.id) FROM archive y WHERE y.kind = 'account' AND y.ref_id = p.account_id)
    ${sqlWhere} ORDER BY p.id DESC${paging.sql(page)}`).all(...params)
    .map((r) => ({ ...toPurchase(r), email: r.email, account_name: r.account_name, account_deleted: Boolean(r.account_deleted) }));
  const t = db.prepare(`SELECT COUNT(*) AS count,
      COALESCE(SUM(CASE WHEN p.status IN ${REVENUE} THEN p.paid_agorot ELSE 0 END), 0) AS paid_agorot,
      COALESCE(SUM(CASE WHEN p.status IN ${PAID} THEN p.discount_agorot ELSE 0 END), 0) AS discount_agorot,
      COALESCE(SUM(CASE WHEN p.status IN ('paid','granted','prepaid') THEN 1 ELSE 0 END), 0) AS paid_count
    FROM purchases p ${sqlWhere}`).get(...params);
  return { ...paging.result(rows, page), totals: t };
}

module.exports = {
  BillingError, get, toPurchase, forAccount, quote, create, markPaid, markFailed, grant, expireStale, entitlement,
  NEED_PURCHASE, prepareStart, prepareAdminStart, lobbyLimit, planFor, canStart, gameLocked, hideJoinCode, couponOffers, subscriptionUntil, activeCoupon, list,
  PAY_METHODS, methodOf, linkGame, validateManual, recordManual, recordTicketPayment, receiptOf, attachReceipt, listGames, REVENUE,
};
