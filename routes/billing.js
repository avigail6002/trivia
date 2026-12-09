// רכישות של הלקוח: מצב החשבון, הצעת מחיר עם קופון, מעבר לתשלום, אישור מחברת הסליקה ודף דמה לבדיקות
const express = require('express');
const purchases = require('../services/purchases');
const payments = require('../services/payments');
const audit = require('../services/audit');
const rl = require('../services/rateLimit');
const { requireAccount } = require('../middleware/auth');

const router = express.Router();
const COUPON_LIMIT = [10, 60 * 60 * 1000];   // 10 ניסיונות כושלים לשעה – לחשבון ול-IP
const TOO_MANY = 'יותר מדי ניסיונות קופון. נסו שוב בעוד שעה';

const ipOf = (req) => req.ip || '';

const fail = (res, err) => {
  if (!err.status || err.status >= 500) console.error(err);
  const body = { error: err.status && err.status < 500 ? err.message : err.status === 503 ? err.message : 'שגיאה בשרת' };
  if (err.need_purchase) body.need_purchase = true;
  res.status(err.status || 500).json(body);
};

const couponBlocked = (req) => rl.blocked('coupon-acc', req.account.id, ...COUPON_LIMIT) || rl.blocked('coupon-ip', ipOf(req), ...COUPON_LIMIT);
function couponFailed(req, code, productId, message) {
  rl.hit('coupon-acc', req.account.id, ...COUPON_LIMIT);
  rl.hit('coupon-ip', ipOf(req), ...COUPON_LIMIT);
  audit.log(req.account, 'coupon_fail', `coupon:${String(code).slice(0, 40)}`, { product_id: productId, message, ip: ipOf(req) });
}

// אישור מחברת הסליקה (שרת לשרת) – בלי התחברות. האימות נעשה במתאם של הספק
router.post('/webhook/:provider', async (req, res) => {
  try {
    const p = await payments.handleWebhook(req.params.provider, req);
    res.json({ ok: true, status: p && p.status });
  } catch (err) { fail(res, err); }
});

router.use(requireAccount);

router.get('/', (req, res) => {
  res.json({ purchases: purchases.forAccount(req.account.id), entitlement: purchases.entitlement(req.account.id) });
});

router.post('/quote', (req, res) => {
  const { product_id: productId, coupon } = req.body || {};
  const code = String(coupon || '').trim();
  try {
    if (code && couponBlocked(req)) return res.status(429).json({ error: TOO_MANY });
    const q = purchases.quote(req.account.id, Number(productId), code);
    if (code && !q.coupon_ok) couponFailed(req, code, productId, q.message);
    res.json({
      price: q.price, discount: q.discount, total: q.total, coupon_ok: q.coupon_ok, message: q.message,
      max_players: q.max_players, transfer_only: q.transfer_only,
    });
  } catch (err) { fail(res, err); }
});

// קוד קופון בלי חבילה (חלון "פתיחת הלובי"): החבילות שהקופון חל עליהן והמחיר של כל אחת
router.post('/coupon', (req, res) => {
  const code = String((req.body && req.body.coupon) || '').trim();
  if (!code) return res.status(400).json({ error: 'נא להזין קוד קופון' });
  if (couponBlocked(req)) return res.status(429).json({ error: TOO_MANY });
  try {
    const out = purchases.couponOffers(req.account.id, code);
    if (!out.ok) couponFailed(req, code, null, out.message);
    res.json(out);
  } catch (err) { fail(res, err); }
});

router.post('/checkout', async (req, res) => {
  const { product_id: productId, coupon } = req.body || {};
  const code = String(coupon || '').trim();
  try {
    if (code && couponBlocked(req)) return res.status(429).json({ error: TOO_MANY });
    let p;
    try {
      p = purchases.create(req.account.id, Number(productId), code);
    } catch (err) {
      if (err.coupon_failed) couponFailed(req, code, productId, err.message);
      throw err;
    }
    if (p.status === 'paid' || p.status === 'granted') return res.json({ done: true, purchase: p });
    let out;
    try {
      out = await payments.createCheckout(p);
    } catch (err) {
      purchases.markFailed(p.id);
      throw err;
    }
    res.json({ url: out.url, purchase_id: p.id });
  } catch (err) { fail(res, err); }
});

// ---------- ספק דמה (פיתוח ובדיקות בלבד) ----------
function mockPurchase(req, res) {
  if (!payments.mockEnabled()) { res.status(404).json({ error: 'כתובת לא קיימת' }); return null; }
  const p = purchases.get(req.params.id);
  if (!p || p.account_id !== req.account.id) { res.status(404).json({ error: 'הרכישה לא נמצאה' }); return null; }
  return p;
}

router.get('/mock/:id', (req, res) => {
  const p = mockPurchase(req, res);
  if (p) res.json({ purchase: purchases.toPurchase(p), mock: true });
});

router.post('/mock/:id/confirm', (req, res) => {
  const p = mockPurchase(req, res);
  if (!p) return;
  try {
    const done = req.body && req.body.cancel ? purchases.markFailed(p.id) : purchases.markPaid(p.id, 'mock', 'mock-' + p.id);
    res.json({ ok: true, purchase: done });
  } catch (err) { fail(res, err); }
});

module.exports = router;
