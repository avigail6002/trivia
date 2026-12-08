// אזור הניהול (מנהלת בלבד): לוח בקרה, לקוחות, מוצרים, הגדרות, קופונים, רשימות רעיונות, מכירות ויומן פעולות.
// כל שינוי נרשם ב-audit_log
const express = require('express');
const { db } = require('../db');
const accounts = require('../services/accounts');
const audit = require('../services/audit');
const mailer = require('../services/mailer');
const products = require('../services/products');
const coupons = require('../services/coupons');
const purchases = require('../services/purchases');
const settings = require('../services/settings');
const ideas = require('../services/ideas');
const Q = require('../services/questions');
const game = require('../services/game');

const router = express.Router();

const handle = (fn) => async (req, res) => {
  try {
    const out = await fn(req, res);
    if (!res.headersSent) res.json(out ?? { ok: true });
  } catch (err) {
    if (!err.status) console.error(err);
    res.status(err.status || 500).json({ error: err.status ? err.message : 'שגיאה בשרת' });
  }
};
const httpError = (status, message) => Object.assign(new Error(message), { status });
const bad = (message) => httpError(400, message);
const nf = (message = 'לא נמצא') => httpError(404, message);
const log = (req, action, target, details) => audit.log(req.account, action, target, details);

// ---------- לוח בקרה ----------
router.get('/stats', handle(() => {
  const one = (sql, ...p) => db.prepare(sql).get(...p);
  const month = new Date().toISOString().slice(0, 7);
  return {
    customers: one(`SELECT COUNT(*) AS n FROM accounts WHERE role = 'owner'`).n,
    blocked: one(`SELECT COUNT(*) AS n FROM accounts WHERE status = 'blocked'`).n,
    signups_week: one(`SELECT COUNT(*) AS n FROM accounts WHERE role = 'owner' AND created_at >= datetime('now','localtime','-7 days')`).n,
    revenue_month_agorot: one(`SELECT COALESCE(SUM(paid_agorot), 0) AS n FROM purchases WHERE status = 'paid' AND substr(paid_at, 1, 7) = ?`, month).n,
    purchases_month: one(`SELECT COUNT(*) AS n FROM purchases WHERE status IN ('paid','granted') AND substr(paid_at, 1, 7) = ?`, month).n,
    active_games: one(`SELECT COUNT(*) AS n FROM games WHERE status = 'live'`).n,
    games_total: one('SELECT COUNT(*) AS n FROM games').n,
    month,
  };
}));

// ---------- לקוחות ----------
const ACCOUNT_SQL = `SELECT a.id, a.email, a.name, a.phone, a.role, a.status, a.created_at, a.last_login, a.login_count,
  (SELECT COUNT(*) FROM games g WHERE g.owner_id = a.id) AS games_count,
  (SELECT COUNT(*) FROM purchases p WHERE p.account_id = a.id AND p.status IN ('paid','granted')) AS purchases_count,
  (SELECT COALESCE(SUM(p.paid_agorot), 0) FROM purchases p WHERE p.account_id = a.id AND p.status = 'paid') AS purchases_total_agorot
  FROM accounts a`;
const SORTS = {
  created: 'a.created_at DESC, a.id DESC', name: 'a.name COLLATE NOCASE, a.id', email: 'a.email, a.id',
  last_login: 'a.last_login DESC', logins: 'a.login_count DESC', games: 'games_count DESC', purchases: 'purchases_total_agorot DESC',
};

router.get('/accounts', handle((req) => {
  const q = String(req.query.q || '').trim();
  const order = SORTS[String(req.query.sort || 'created')] || SORTS.created;
  if (!q) return db.prepare(`${ACCOUNT_SQL} ORDER BY ${order}`).all();
  const like = `%${q}%`;
  return db.prepare(`${ACCOUNT_SQL} WHERE a.email LIKE ? OR a.name LIKE ? OR a.phone LIKE ? ORDER BY ${order}`).all(like, like, like);
}));

const mustAccount = (id) => {
  const a = db.prepare(`${ACCOUNT_SQL} WHERE a.id = ?`).get(Number(id));
  if (!a) throw nf('החשבון לא נמצא');
  return a;
};

router.get('/accounts/:id', handle((req) => {
  const account = mustAccount(req.params.id);
  return {
    account,
    games: game.listGames(account.id),
    purchases: purchases.forAccount(account.id),
    entitlement: purchases.entitlement(account.id),
  };
}));

router.post('/accounts/:id/block', handle((req) => {
  const a = mustAccount(req.params.id);
  const blocked = Boolean(req.body && req.body.blocked);
  if (a.id === req.account.id && blocked) throw bad('אי אפשר לחסום את החשבון שלך');
  db.prepare('UPDATE accounts SET status = ? WHERE id = ?').run(blocked ? 'blocked' : 'active', a.id);
  if (blocked) accounts.dropSessions(a.id);
  log(req, blocked ? 'account_block' : 'account_unblock', `account:${a.id}`, { email: a.email });
  return { ok: true, account: mustAccount(a.id) };
}));

// קישור איפוס חד-פעמי (שעה). send: true – גם נשלח במייל ללקוח
router.post('/accounts/:id/reset-link', handle(async (req) => {
  const a = mustAccount(req.params.id);
  const token = accounts.createResetToken(a.id, req.account.id);
  const url = mailer.resetUrl(token);
  const send = Boolean(req.body && req.body.send);
  let sent = false;
  if (send) sent = (await mailer.sendReset(a, token)).ok;
  log(req, 'reset_link', `account:${a.id}`, { email: a.email, send, sent });
  return { url, sent };
}));

router.post('/accounts/:id/grant', handle((req) => {
  const a = mustAccount(req.params.id);
  const p = purchases.grant(a.id, Number(req.body && req.body.product_id), req.account.id, req.body && req.body.note);
  log(req, 'grant', `account:${a.id}`, { email: a.email, purchase_id: p.id, product: p.product_name });
  return { ok: true, purchase: p };
}));

// ---------- מוצרים ----------
router.get('/products', handle(() => products.list()));

router.post('/products', handle((req, res) => {
  const { p, error } = products.validate(req.body || {});
  if (error) throw bad(error);
  const created = products.create(p);
  log(req, 'product_create', `product:${created.id}`, created);
  res.status(201);
  return created;
}));

router.put('/products/:id', handle((req) => {
  const cur = products.get(req.params.id);
  if (!cur) throw nf('המוצר לא נמצא');
  const { p, error } = products.validate(req.body || {}, cur);
  if (error) throw bad(error);
  const updated = products.update(cur.id, p);
  log(req, 'product_update', `product:${cur.id}`, { before: cur, after: updated });
  return updated;
}));

router.delete('/products/:id', handle((req) => {
  const cur = products.get(req.params.id);
  if (!cur) throw nf('המוצר לא נמצא');
  const out = products.remove(cur.id);
  log(req, 'product_delete', `product:${cur.id}`, { name: cur.name, ...out });
  return { ok: true, ...out };
}));

// ---------- הגדרות ----------
router.get('/settings', handle(() => settings.all()));

router.put('/settings', handle((req) => {
  const body = req.body || {};
  const before = settings.all();
  if (body.trial_players !== undefined) {
    const n = Number(body.trial_players);
    if (!Number.isInteger(n) || n < 0 || n > 1000) throw bad('מספר המשתתפים במשחק ניסיון חייב להיות בין 0 ל-1000');
    settings.set('trial_players', n);
  }
  const after = settings.all();
  log(req, 'settings_update', 'settings', { before, after });
  return after;
}));

// ---------- קופונים ----------
router.get('/coupons', handle(() => coupons.list()));
router.get('/coupons/random-code', handle(() => {
  let code;
  do { code = coupons.randomCode(); } while (coupons.byCode(code));
  return { code };
}));

router.post('/coupons', handle((req, res) => {
  const { c, error } = coupons.validate(req.body || {});
  if (error) throw bad(error);
  const created = coupons.create(c);
  log(req, 'coupon_create', `coupon:${created.id}`, created);
  res.status(201);
  return created;
}));

router.put('/coupons/:id', handle((req) => {
  const cur = coupons.get(req.params.id);
  if (!cur) throw nf('הקופון לא נמצא');
  const { c, error } = coupons.validate(req.body || {}, cur);
  if (error) throw bad(error);
  const updated = coupons.update(cur.id, c);
  log(req, 'coupon_update', `coupon:${cur.id}`, { before: cur, after: updated });
  return updated;
}));

router.delete('/coupons/:id', handle((req) => {
  const cur = coupons.get(req.params.id);
  if (!cur) throw nf('הקופון לא נמצא');
  const out = coupons.remove(cur.id);
  log(req, 'coupon_delete', `coupon:${cur.id}`, { code: cur.code, ...out });
  return { ok: true, ...out };
}));

router.get('/coupons/:id/uses', handle((req) => {
  if (!coupons.get(req.params.id)) throw nf('הקופון לא נמצא');
  return coupons.uses(req.params.id);
}));

// ---------- רשימות רעיונות ----------
router.get('/ideas', handle(() => ideas.listPacks({ activeOnly: false })));

router.get('/ideas/:id', handle((req) => {
  const pack = ideas.getPack(req.params.id);
  if (!pack) throw nf('הרשימה לא נמצאה');
  return { ...pack, questions: ideas.packQuestions(pack.id) };
}));

router.post('/ideas', handle((req, res) => {
  const { p, error } = ideas.validatePack(req.body || {});
  if (error) throw bad(error);
  const created = ideas.createPack(p);
  log(req, 'idea_pack_create', `idea_pack:${created.id}`, { title: created.title });
  res.status(201);
  return created;
}));

router.put('/ideas/:id', handle((req) => {
  const cur = ideas.getPack(req.params.id);
  if (!cur) throw nf('הרשימה לא נמצאה');
  const { p, error } = ideas.validatePack(req.body || {}, cur);
  if (error) throw bad(error);
  const updated = ideas.updatePack(cur.id, p);
  log(req, 'idea_pack_update', `idea_pack:${cur.id}`, { title: updated.title });
  return updated;
}));

router.delete('/ideas/:id', handle((req) => {
  const cur = ideas.getPack(req.params.id);
  if (!cur) throw nf('הרשימה לא נמצאה');
  ideas.deletePack(cur.id);
  log(req, 'idea_pack_delete', `idea_pack:${cur.id}`, { title: cur.title });
  return { ok: true };
}));

// הוספת שאלה לרשימה: {question: {...}} או העתקה מהמאגר שלך {from_question_ids: [...]}
router.post('/ideas/:id/questions', handle((req, res) => {
  const pack = ideas.getPack(req.params.id);
  if (!pack) throw nf('הרשימה לא נמצאה');
  const body = req.body || {};
  if (Array.isArray(body.from_question_ids)) {
    const own = body.from_question_ids.filter((id) => Q.ownerOf(Number(id)) === req.account.id);
    const added = ideas.copyFromBank(pack.id, own);
    log(req, 'idea_questions_copy', `idea_pack:${pack.id}`, { count: added.length });
    res.status(201);
    return { added: added.length, questions: added.map(ideas.getIdea) };
  }
  const { q, errors } = Q.validate(body.question || body);
  if (errors.length) throw bad(errors.join(' · '));
  const id = ideas.insertIdea(pack.id, q);
  log(req, 'idea_question_create', `idea_pack:${pack.id}`, { id, text: q.text });
  res.status(201);
  return ideas.getIdea(id);
}));

const mustIdea = (req) => {
  const it = ideas.getIdea(req.params.qid);
  if (!it || it.pack_id !== Number(req.params.id)) throw nf('השאלה לא נמצאה');
  return it;
};

router.put('/ideas/:id/questions/:qid', handle((req) => {
  const it = mustIdea(req);
  const body = req.body || {};
  const { q, errors } = Q.validate(body.question || body);
  if (errors.length) throw bad(errors.join(' · '));
  ideas.updateIdea(it.id, q);
  log(req, 'idea_question_update', `idea_pack:${it.pack_id}`, { id: it.id });
  return ideas.getIdea(it.id);
}));

router.delete('/ideas/:id/questions/:qid', handle((req) => {
  const it = mustIdea(req);
  ideas.deleteIdea(it.id);
  log(req, 'idea_question_delete', `idea_pack:${it.pack_id}`, { id: it.id, text: it.text });
  return { ok: true };
}));

// ---------- מכירות ויומן ----------
router.get('/purchases', handle((req) => purchases.list({
  status: req.query.status || '', month: req.query.month || '', account: req.query.account || null,
})));

router.get('/audit', handle((req) => audit.list({ limit: req.query.limit, action: req.query.action || '', actor: req.query.actor || null })));

module.exports = router;
