// אזור הניהול (מנהלת בלבד): לוח בקרה, לקוחות, מוצרים, הגדרות, קופונים, רשימות רעיונות, מכירות ויומן פעולות.
// כל שינוי נרשם ב-audit_log
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const express = require('express');
const { localDate } = require('../tz');
const multer = require('multer');
const { db, RECEIPT_DIR, BRAND_DIR, BLOG_DIR } = require('../db');
const blogStore = require('../services/blogStore');
const { imageInfo } = require('../services/imageInfo');
const authLog = require('../services/authLog');
const accounts = require('../services/accounts');
const audit = require('../services/audit');
const paging = require('../services/paging');
const mailer = require('../services/mailer');
const mailTemplates = require('../services/mailTemplates');
const mailLog = require('../services/mailLog');
const archive = require('../services/archive');
const products = require('../services/products');
const coupons = require('../services/coupons');
const purchases = require('../services/purchases');
const settings = require('../services/settings');
const questionFlow = require('../services/questionFlow');
const waitPages = require('../services/waitPages');
const ideas = require('../services/ideas');
const tickets = require('../services/tickets');
const ticketFiles = require('../services/ticketFiles');
const landing = require('../services/landing');
const legal = require('../services/legal');
const Q = require('../services/questions');
const game = require('../services/game');
const loadTest = require('../services/loadTest');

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

// ---------- בדיקת עומס ----------
router.get('/load-test', handle(() => loadTest.status()));
router.post('/load-test', handle((req) => loadTest.start(req.account, req.body?.calls)));
router.delete('/load-test', handle(() => loadTest.stop()));

// ---------- לוח בקרה ----------
// חודש "YYYY-MM" שלפני / אחרי month (shift חודשים)
const shiftMonth = (month, shift) => {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + shift, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
};

router.get('/stats', handle(() => {
  const one = (sql, ...p) => db.prepare(sql).get(...p);
  const today = localDate();
  const month = today.slice(0, 7);
  const revenueSql = `SELECT COALESCE(SUM(paid_agorot), 0) AS agorot, COUNT(*) AS n FROM purchases WHERE status IN ${purchases.REVENUE}`;

  // הכנסות: מתחילת החודש עד היום, מול אותם ימים בחודש הקודם (השוואה הוגנת לחודש שעוד לא נגמר)
  const prev = shiftMonth(month, -1);
  const [py, pm] = prev.split('-').map(Number);
  const prevDay = Math.min(Number(today.slice(8, 10)), new Date(Date.UTC(py, pm, 0)).getUTCDate());
  const prevSame = one(`${revenueSql} AND substr(paid_at, 1, 10) BETWEEN ? AND ?`, `${prev}-01`, `${prev}-${String(prevDay).padStart(2, '0')}`);

  // הכנסות ב-6 החודשים האחרונים (כולל החודש הנוכחי) – לגרף
  const months = Array.from({ length: 6 }, (_, i) => shiftMonth(month, i - 5));
  const byMonth = Object.fromEntries(db.prepare(`${revenueSql.replace('SELECT', 'SELECT substr(paid_at, 1, 7) AS m,')} AND substr(paid_at, 1, 7) >= ? GROUP BY m`)
    .all(months[0]).map((r) => [r.m, r]));

  // משחקים שהשחקנים התקשרו אליהם (game_players) – 30 הימים האחרונים מול 30 הימים שלפניהם
  const played = (from, to) => one(`SELECT COUNT(DISTINCT game_id) AS games, COUNT(*) AS joins FROM game_players
    WHERE joined_at >= datetime(il_now(), ?) AND joined_at < datetime(il_now(), ?)`, from, to);

  // משחקים פעילים עכשיו
  const live = db.prepare(`SELECT g.id, g.name, g.chapter_no, g.touched_at, g.owner_id, a.name AS owner_name, a.email AS owner_email,
      (SELECT COUNT(*) FROM game_players gp WHERE gp.game_id = g.id) AS players
    FROM games g LEFT JOIN accounts a ON a.id = g.owner_id WHERE g.status = 'live' ORDER BY g.touched_at DESC LIMIT 8`).all();

  // פעילות אחרונה: הרשמות, רכישות ופניות חדשות
  const recent = db.prepare(`SELECT * FROM (
      SELECT 'signup' AS kind, a.created_at AS at, a.id AS account_id, a.name, a.email, NULL AS ref_id, '' AS title, 0 AS agorot, a.signup_method AS extra
        FROM accounts a WHERE a.role = 'owner'
      UNION ALL
      SELECT 'purchase', p.paid_at, p.account_id, a.name, a.email, p.id, p.product_name, p.paid_agorot, p.status
        FROM purchases p LEFT JOIN accounts a ON a.id = p.account_id WHERE p.status IN ('paid','prepaid','granted') AND p.paid_at IS NOT NULL
      UNION ALL
      SELECT 'ticket', t.created_at, t.account_id, COALESCE(a.name, NULLIF(t.guest_name, '')), COALESCE(a.email, NULLIF(t.guest_email, '')),
        t.id, t.subject, 0, t.topic
        FROM tickets t LEFT JOIN accounts a ON a.id = t.account_id
    ) ORDER BY at DESC LIMIT 8`).all();

  return {
    customers: one(`SELECT COUNT(*) AS n FROM accounts WHERE role = 'owner'`).n,
    blocked: one(`SELECT COUNT(*) AS n FROM accounts WHERE status = 'blocked'`).n,
    signups_week: one(`SELECT COUNT(*) AS n FROM accounts WHERE role = 'owner' AND created_at >= datetime(il_now(),'-7 days')`).n,
    signups_prev_week: one(`SELECT COUNT(*) AS n FROM accounts WHERE role = 'owner'
      AND created_at >= datetime(il_now(),'-14 days') AND created_at < datetime(il_now(),'-7 days')`).n,
    revenue_month_agorot: one(`SELECT COALESCE(SUM(paid_agorot), 0) AS n FROM purchases WHERE status IN ${purchases.REVENUE} AND substr(paid_at, 1, 7) = ?`, month).n,
    revenue_prev_same_agorot: prevSame.agorot,
    prev_period: { month: prev, to_day: prevDay },
    revenue_months: months.map((m) => ({ month: m, agorot: byMonth[m]?.agorot || 0, purchases: byMonth[m]?.n || 0 })),
    purchases_month: one(`SELECT COUNT(*) AS n FROM purchases WHERE status IN ('paid','granted','prepaid') AND substr(paid_at, 1, 7) = ?`, month).n,
    played_30: played('-30 days', '+1 day'),
    played_prev_30: played('-60 days', '-30 days'),
    active_games: one(`SELECT COUNT(*) AS n FROM games WHERE status = 'live'`).n,
    live_games: live,
    games_total: one('SELECT COUNT(*) AS n FROM games').n,
    tickets: tickets.counts(),
    transfer_waiting: tickets.transferWaitingCount(),   // בקשות רכישה בהעברה שמחכות לאישור התשלום
    recent,
    auth: authLog.summary(),
    mail: { ...mailLog.summary(), configured: mailer.status().configured },
    month,
  };
}));

// ---------- כניסות לאתר ----------
const visits = require('../services/visits');
const { MAX_PLAYERS } = require('../services/playerCap');
router.get('/visits', handle((req) => ({ ...visits.report(req.query.days), mine: visits.isMine(req.headers.cookie) })));
router.get('/visits/list', handle((req) => visits.list(req.query)));
// "המכשיר שלי": עוגייה בדפדפן של המנהלת בלבד
router.post('/visits/mine', (req, res) => {
  const on = req.body?.on === true;
  const opt = { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/' };
  if (on) res.cookie(visits.MINE, '1', { ...opt, maxAge: 365 * 24 * 60 * 60 * 1000 }); else res.clearCookie(visits.MINE, opt);
  res.json({ mine: on });
});

// ---------- יומן כניסות והרשמות ----------
router.get('/auth-events', handle((req) => ({
  ...authLog.list({
    kind: String(req.query.kind || ''), ok: String(req.query.ok || ''), q: String(req.query.q || ''),
    account: req.query.account || null, from: String(req.query.from || ''), to: String(req.query.to || ''),
    limit: req.query.limit, offset: req.query.offset,
  }),
  summary: authLog.summary(),
})));

// ---------- לקוחות ----------
const ACCOUNT_SQL = `SELECT a.id, a.email, a.name, a.phone, a.role, a.status, a.created_at, a.last_login, a.login_count,
  a.signup_method, (a.google_sub IS NOT NULL) AS google, (a.pass_hash <> '') AS has_password,
  (SELECT COUNT(*) FROM games g WHERE g.owner_id = a.id) AS games_count,
  (SELECT COUNT(*) FROM purchases p WHERE p.account_id = a.id AND p.status IN ('paid','granted','prepaid')) AS purchases_count,
  (SELECT COALESCE(SUM(p.paid_agorot), 0) FROM purchases p WHERE p.account_id = a.id AND p.status IN ('paid','prepaid')) AS purchases_total_agorot
  FROM accounts a`;
// מיון רשימת הלקוחות: sort – עמודה (כמו בטבלה בדף הלקוחות), dir – asc / desc. a.id בסוף – סדר קבוע בין עמודים
const SORTS = {
  created_at: 'a.created_at', name: 'a.name COLLATE NOCASE', email: 'a.email COLLATE NOCASE', phone: 'a.phone',
  signup_method: 'a.signup_method', last_login: 'a.last_login', login_count: 'a.login_count', games_count: 'games_count',
  purchases_count: 'purchases_count', status: 'a.status',
};

// בלי limit – כל החשבונות (מערך, לבחירת לקוח בטפסים). עם limit – עמוד אחד: { items, more, total }
router.get('/accounts', handle((req) => {
  const q = String(req.query.q || '').trim();
  const col = SORTS[String(req.query.sort || 'created_at')] || SORTS.created_at;
  const dir = req.query.dir === 'asc' ? 'ASC' : 'DESC';
  const order = `${col} ${dir}, a.id ${dir}`;
  const where = q ? 'WHERE a.email LIKE ? OR a.name LIKE ? OR a.phone LIKE ?' : '';
  const params = q ? [`%${q}%`, `%${q}%`, `%${q}%`] : [];
  const page = paging.page(req.query.limit, req.query.offset);
  const rows = db.prepare(`${ACCOUNT_SQL} ${where} ORDER BY ${order}${paging.sql(page)}`).all(...params);
  if (!page) return rows;
  const { n } = db.prepare(`SELECT COUNT(*) AS n FROM accounts a ${where}`).get(...params);
  return { ...paging.result(rows, page), total: n };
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
    auth_events: authLog.list({ account: account.id, limit: 15 }).items,
    // איך שולם כל משחק (קופון / העברה / ניסיון...) – לטבלת המשחקים בכרטיס הלקוח
    game_pay: Object.fromEntries(purchases.listGames({ account: account.id }).items.map((g) => [g.id, { pay: g.pay, purchase: g.purchase }])),
    tickets: tickets.list({ account: account.id }).slice(0, 20),
    mails: mailLog.list({ account: account.id, limit: 10 }),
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
  if (send) sent = (await mailer.sendReset(a, token, req.account.id)).ok;
  log(req, 'reset_link', `account:${a.id}`, { email: a.email, send, sent });
  return { url, sent };
}));

// עריכת פרטים: { name?, email?, phone? }. שינוי מייל – הלקוח מקבל הודעה (לכתובת החדשה ולישנה)
router.put('/accounts/:id', handle(async (req) => {
  const a = mustAccount(req.params.id);
  const { fields, error } = accounts.validateProfile(req.body || {}, a);
  if (error) throw bad(error);
  accounts.updateProfile(a.id, fields);
  const emailChanged = fields.email !== undefined && fields.email !== a.email;
  let sent = null;
  if (emailChanged) sent = (await mailer.sendAccountChanged(accounts.byId(a.id), { email: { from: a.email, to: fields.email } }, req.account.id)).ok;
  log(req, 'account_update', `account:${a.id}`, { before: { name: a.name, email: a.email, phone: a.phone }, after: fields, sent });
  return { ok: true, account: mustAccount(a.id), sent };
}));

// סיסמה חדשה שהמנהלת קובעת: { password, send } – send: הסיסמה נשלחת ללקוח במייל. כל החיבורים של הלקוח מתנתקים
router.post('/accounts/:id/password', handle(async (req) => {
  const a = mustAccount(req.params.id);
  const password = String((req.body && req.body.password) || '');
  const error = accounts.validatePassword(password);
  if (error) throw bad(error);
  accounts.setPassword(a.id, password);
  accounts.dropSessions(a.id);
  const send = Boolean(req.body && req.body.send);
  const sent = (await mailer.sendAccountChanged(accounts.byId(a.id), { password: send ? password : true }, req.account.id)).ok;
  log(req, 'account_password', `account:${a.id}`, { email: a.email, send, sent });
  return { ok: true, sent };
}));

// מחיקת חשבון: { confirm: המייל של החשבון } – הגנה מלחיצה בטעות. הכול עובר לארכיון (accounts.remove)
router.delete('/accounts/:id', handle((req) => {
  const a = mustAccount(req.params.id);
  if (a.role === 'admin') throw bad('אי אפשר למחוק חשבון מנהלת');
  if (accounts.normEmail(req.body && req.body.confirm) !== a.email) throw bad('כדי למחוק, הקלידו את כתובת המייל של החשבון');
  const live = db.prepare(`SELECT id FROM games WHERE owner_id = ? AND status = 'live'`).all(a.id);
  if (live.length) throw bad('ללקוח יש משחק פעיל עכשיו. אפשר למחוק אחרי שהמשחק יסתיים');
  const ids = db.prepare('SELECT id FROM games WHERE owner_id = ?').all(a.id).map((g) => g.id);
  const out = accounts.remove(a.id, req.account);
  for (const id of ids) game.forget(id);
  log(req, 'account_delete', `account:${a.id}`, { email: a.email, name: a.name, games: a.games_count, purchases: a.purchases_count, archive_id: out.archive_id });
  return { ok: true, ...out };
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
  const out = products.remove(cur.id, req.account);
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
    if (!Number.isInteger(n) || n < 0 || n > MAX_PLAYERS) throw bad(`מספר המשתתפים במשחק ניסיון חייב להיות בין 0 ל-${MAX_PLAYERS}`);
    settings.set('trial_players', n);
  }
  if (body.trial_enabled !== undefined) settings.set('trial_enabled', Boolean(body.trial_enabled));
  if (body.transfer_details !== undefined) {
    const text = String(body.transfer_details ?? '').replace(/\r\n/g, '\n').trim();
    if (text.length > 2000) throw bad('פרטי ההעברה ארוכים מדי (עד 2000 תווים)');
    settings.set('transfer_details', text);
  }
  const after = settings.all();
  log(req, 'settings_update', 'settings', { before, after });
  return after;
}));

// ---------- מהלך הצגת השאלות: זמני ברירת מחדל ומסכי ההסבר לכל סוג ----------
router.get('/question-flow', handle(() => ({ ...questionFlow.get(), defaults: questionFlow.DEFAULTS })));

router.put('/question-flow', handle((req) => {
  const before = questionFlow.get();
  const after = questionFlow.save(req.body || {});
  log(req, 'question_flow_update', 'question_flow', { before, after });
  return { ...after, defaults: questionFlow.DEFAULTS };
}));

// ---------- דף ההמתנה ומסך הסיום: הנוסח הכללי לכל המשחקים ----------
const waitData = () => ({ page: waitPages.base(), defaults: waitPages.DEFAULTS, uploads: waitPages.uploads() });
router.get('/wait-page', handle(waitData));
router.put('/wait-page', handle((req) => {
  const before = waitPages.base();
  const after = waitPages.save(req.body || {});
  log(req, 'wait_page_update', 'wait_page', { before, after });
  game.refreshWait();
  return waitData();
}));

// ---------- דף הנחיתה ----------
router.get('/landing', handle(() => ({ ...landing.get(), trial_players: settings.trialPlayers() })));

router.put('/landing', handle((req) => {
  const before = landing.get();
  const after = landing.save(req.body || {});
  log(req, 'landing_update', 'landing', { before, after });
  return { ...after, trial_players: settings.trialPlayers() };
}));

// ---------- מסמכים משפטיים ----------
// ---------- הבלוג (services/blogStore.js) ----------
const blogAll = () => ({ index: blogStore.index(), posts: blogStore.list({ all: true }).map(blogStore.summaryOf), ordered: blogStore.isOrdered() });
router.get('/blog', handle(blogAll));
// הסדר בבלוג: { ids } מהראשון לאחרון, או { ids: null } – לפי תאריך הפרסום. המאמר שבראש: { id } או { id: null }
router.put('/blog/order', handle((req) => {
  const ids = req.body && req.body.ids;
  blogStore.setOrder(ids === undefined ? [] : ids);
  log(req, 'blog_order', 'blog', { count: ids ? ids.length : 0 });
  return blogAll();
}));
router.put('/blog/pinned', handle((req) => {
  const p = blogStore.setPinned(req.body && req.body.id);
  log(req, 'blog_pin', p ? `blog:${p.id}` : 'blog', { title: p ? p.title : '' });
  return blogAll();
}));
router.put('/blog/index', handle((req) => {
  const before = blogStore.index();
  const after = blogStore.saveIndex(req.body || {});
  log(req, 'blog_index_update', 'blog', { before, after });
  return after;
}));
router.get('/blog/:id', handle((req) => {
  const p = blogStore.byId(req.params.id);
  if (!p) throw nf('המאמר לא נמצא');
  return p;
}));
router.post('/blog', handle((req) => {
  const p = blogStore.create(req.body || {});
  log(req, 'blog_create', `blog:${p.id}`, { slug: p.slug, title: p.title, status: p.status });
  return p;
}));
router.put('/blog/:id', handle((req) => {
  const { before, after } = blogStore.update(req.params.id, req.body || {});
  log(req, 'blog_update', `blog:${after.id}`, { slug: after.slug, status: after.status, before_status: before.status, before_slug: before.slug });
  return after;
}));
router.put('/blog/:id/status', handle((req) => {
  const { before, after } = blogStore.setStatus(req.params.id, req.body?.status);
  log(req, 'blog_status', `blog:${after.id}`, { slug: after.slug, from: before.status, to: after.status });
  return after;
}));
// מחיקה: המאמר המלא נשמר ביומן הפעולות (אפשר לשחזר ממנו ידנית)
router.delete('/blog/:id', handle((req) => {
  const p = blogStore.remove(req.params.id);
  log(req, 'blog_delete', `blog:${p.id}`, { post: p });
  return { ok: true };
}));
// תמונת שער (multipart: image) – PNG / JPEG / GIF עד 4MB. מומלץ 1200×630 (היחס של תצוגת השיתוף בגוגל ובוואטסאפ)
const blogImageUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 4 * 1024 * 1024, files: 1 } }).single('image');
async function readImage(req, res, { minW, minH, hint }) {
  await new Promise((resolve, reject) => blogImageUpload(req, res, (err) => (err
    ? reject(bad(err.code === 'LIMIT_FILE_SIZE' ? 'התמונה גדולה מדי (עד 4MB)' : 'העלאת התמונה נכשלה')) : resolve())));
  if (!req.file) throw bad('בחרו קובץ תמונה');
  const info = imageInfo(req.file.buffer);
  if (!info) throw bad('הקובץ צריך להיות תמונת JPG, PNG או GIF');
  if (info.width < minW || info.height < minH || info.width > 6000 || info.height > 6000) throw bad(`מידות התמונה אינן מתאימות (${hint})`);
  return { file: req.file, info };
}
router.post('/blog/:id/image', handle(async (req, res) => {
  const { info } = await readImage(req, res, { minW: 200, minH: 100, hint: 'לפחות 200×100. מומלץ 1200×630' });
  const name = 'blog-' + crypto.createHash('sha256').update(req.file.buffer).digest('hex').slice(0, 20) + info.ext;
  fs.writeFileSync(path.join(BLOG_DIR, name), req.file.buffer);
  const { after } = blogStore.setImage(req.params.id, { url: `/blog-images/${name}`, width: info.width, height: info.height });
  log(req, 'blog_image_upload', `blog:${after.id}`, { file: name, width: info.width, height: info.height });
  return after;
}));
// הסרת התמונה הנוכחית (המאמר נשאר בלי תמונת שער)
router.delete('/blog/:id/image', handle((req) => {
  const { before, after } = blogStore.setImage(req.params.id, { url: null });
  log(req, 'blog_image_remove', `blog:${after.id}`, { image: before.image });
  return after;
}));

router.get('/legal', handle(() => legal.get()));

router.put('/legal', handle((req) => {
  const before = legal.get();
  const after = legal.save(req.body || {});
  const changed = legal.DOCS.filter((id) => JSON.stringify(before.docs[id]) !== JSON.stringify(after.docs[id]));
  log(req, 'legal_update', 'legal', { docs: changed, draft: after.draft, vars: after.vars });
  return after;
}));

// ---------- מיילים ----------
router.get('/mail', handle(() => mailer.status()));

// הטקסטים של המיילים: התבניות (עם ברירות המחדל) והשינויים השמורים
router.get('/mail/templates', handle(() => ({ templates: mailTemplates.list(), ...mailTemplates.get(), header: mailTemplates.header() })));

// ראש המייל: { mode: text | image, size, bg }
router.put('/mail/header', handle((req) => {
  const b = req.body || {};
  const { header } = mailTemplates.setHeader({ mode: b.mode, size: b.size, bg: b.bg });
  log(req, 'mail_header_update', 'mail_templates', { mode: header.mode, size: header.size, bg: header.bg });
  return header;
}));

// העלאת לוגו למיילים (multipart: logo) – PNG / JPEG / GIF עד 2MB (תוכנות דואר רבות לא מציגות SVG או WebP)
const logoUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 2 * 1024 * 1024, files: 1 } }).single('logo');
router.post('/mail/logo', handle(async (req, res) => {
  await new Promise((resolve, reject) => logoUpload(req, res, (err) => (err
    ? reject(bad(err.code === 'LIMIT_FILE_SIZE' ? 'התמונה גדולה מדי (עד 2MB)' : 'העלאת התמונה נכשלה')) : resolve())));
  if (!req.file) throw bad('בחרו קובץ תמונה');
  const info = imageInfo(req.file.buffer);
  if (!info) throw bad('הקובץ צריך להיות תמונת PNG, JPG או GIF');
  if (info.width < 20 || info.height < 20 || info.width > 4000 || info.height > 4000) throw bad('מידות התמונה אינן מתאימות ללוגו');
  const name = 'mail-logo-' + crypto.createHash('sha256').update(req.file.buffer).digest('hex').slice(0, 20) + info.ext;
  fs.writeFileSync(path.join(BRAND_DIR, name), req.file.buffer);
  const { header, previous } = mailTemplates.setHeader({ file: name, width: info.width, height: info.height });
  if (previous && /^mail-logo-[a-f0-9]+.(png|jpg|gif)$/.test(previous)) fs.rmSync(path.join(BRAND_DIR, previous), { force: true });
  log(req, 'mail_logo_upload', 'mail_templates', { file: name, width: info.width, height: info.height });
  return header;
}));

router.put('/mail/templates', handle((req) => {
  const before = mailTemplates.get();
  const after = mailTemplates.save(req.body || {});
  log(req, 'mail_templates_update', 'mail_templates', { before, after });
  return { templates: mailTemplates.list(), ...after };
}));

const mustTemplate = (id) => {
  const t = String(id || 'test');
  if (!mailTemplates.has(t)) throw bad('תבנית מייל לא מוכרת');
  return t;
};

// תצוגה מקדימה עם פרטים לדוגמה: { template, text } – text = טיוטת הטקסטים מהטופס
router.post('/mail/preview', handle((req) => {
  const body = req.body || {};
  const m = mailer.preview(mustTemplate(body.template), body.text ? { text: body.text } : null);
  return { subject: m.subject, html: m.html, text: m.text };
}));

// מייל בדיקה לכתובת של המנהלת המחוברת: { template?, text? } – בלי תבנית: מייל הבדיקה הרגיל
router.post('/mail/test', handle(async (req) => {
  const body = req.body || {};
  const template = mustTemplate(body.template);
  const st = mailer.status();
  if (!st.configured) throw bad('שליחת המיילים עוד לא הוגדרה: חסרים BREVO_API_KEY ו-MAIL_FROM_EMAIL בקובץ ההגדרות');
  const r = await mailer.sendTest(req.account.email, template, body.text ? { text: body.text } : null, req.account.id);
  if (!r.ok) throw httpError(502, 'Brevo דחתה את השליחה. בדקו את המפתח ושהשולח מאומת (פרטים ביומן השרת)');
  return { ok: true, to: req.account.email };
}));

// ---------- יומן המיילים שנשלחו ----------
// הסינון (ב-query): archived, q, template, status, pending, audience, from, to, account, ticket, thread, email, customer, day – ראו mailLog.filters
const mailFilters = (q) => Object.fromEntries(
  ['archived', 'q', 'template', 'status', 'pending', 'audience', 'from', 'to', 'account', 'ticket', 'thread', 'email', 'customer', 'day', 'order', 'limit', 'offset']
    .map((k) => [k, typeof q[k] === 'string' ? q[k] : '']),
);

// רשימה (מהחדש לישן), או קבוצות עם ?group=thread|to|template|day|customer. בעמוד הראשון גם המונים לראש הדף
router.get('/mails', handle((req) => {
  const f = mailFilters(req.query);
  const out = req.query.group ? mailLog.groups(String(req.query.group), f) : mailLog.list(f);
  return Number(f.offset) > 0 ? out : { ...out, summary: mailLog.summary() };
}));

// מייל אחד – כולל מה שנשלח בדיוק
const mustMail = (id) => {
  const m = mailLog.get(id);
  if (!m) throw nf('המייל לא נמצא ביומן');
  return m;
};
router.get('/mails/:id', handle((req) => mustMail(req.params.id)));

// ---------- שליחה חוזרת של מייל שנכשל ----------
// אותו תוכן בדיוק לאותה כתובת; איפוס סיסמה – עם קישור חדש (הקוד הקודם לא נשמר ביומן).
// כשהשליחה מצליחה – מסומן מה שהמייל המקורי היה אמור לסמן: הודעה בפנייה "נשלחה במייל", בקשת המשוב בהיסטוריה של הפנייה,
// מייל "יש לך קופון" של הפנייה. מחזיר { ok, logId }
const resending = new Set();   // מייל שנשלח שוב עכשיו – לחיצה כפולה לא תשלח פעמיים
async function resendMail(req, m) {
  const why = mailLog.cantResend(m);
  if (why) throw bad(why);
  if (resending.has(m.id)) throw httpError(409, 'המייל כבר בשליחה');
  resending.add(m.id);
  try {
    const by = req.account.id;
    const r = m.template === 'reset'
      ? await mailer.sendReset(accounts.byId(m.account_id), accounts.createResetToken(m.account_id, by), by, m.id)
      : await mailer.resend(m, by);
    if (r.ok) afterResend(m, by);
    log(req, 'mail_resend', `mail:${m.id}`, { to: m.to_email, template: m.template, ticket: m.ticket_id, sent: r.ok, new_mail: r.logId });
    return r;
  } finally {
    resending.delete(m.id);
  }
}

// המייל יצא אחרי שנכשל: הפנייה מתעדכנת – ההודעה מסומנת "נשלח במייל" עם הזמן שבו יצא בפועל, לצד הזמן שבו נכשל
// (כדי לא לומר ללקוח "קיבלת מייל ב-X" כשהוא קיבל אותו ב-Y)
function afterResend(m, by) {
  const t = m.ticket_id ? tickets.get(m.ticket_id) : null;
  if (!t) return;
  if (['ticket_reply', 'guest_reply', 'ticket_admin'].includes(m.template) && m.ref_id) tickets.markEmailed(m.ref_id);
  // בקשת משוב שנכשלה לא נרשמה בפנייה (ראו POST /tickets/:id/feedback) – נרשמת עכשיו, עם הזמן של הניסיון הראשון
  if (m.template === 'feedback') tickets.logFeedback(t.id, by, `נושא: ${m.subject}\n\n${m.body_text}`, mailLog.firstAt(m.id));
  if (m.template === 'coupon' && tickets.pendingCoupon(t)) tickets.markCouponMailed(t.id);
}

router.post('/mails/:id/resend', handle(async (req) => {
  const r = await resendMail(req, mustMail(req.params.id));
  return { sent: r.ok, id: r.logId, summary: mailLog.summary() };
}));

// כל מה שנכשל ועוד לא נשלח שוב, מהישן לחדש – עד 20 בכל לחיצה. אחרי 3 כישלונות ברצף עוצרים (Brevo כנראה לא זמינה כרגע).
// מחזיר { sent, failed, skipped, left: כמה עוד ממתינים }
const RESEND_BULK = 20;
router.post('/mails/resend-failed', handle(async (req) => {
  const out = { sent: 0, failed: 0, skipped: 0 };
  let streak = 0;
  for (const id of mailLog.pendingIds(RESEND_BULK)) {
    const m = mailLog.get(id);
    if (!m || mailLog.cantResend(m) || resending.has(m.id)) { out.skipped++; continue; }
    const r = await resendMail(req, m);
    if (r.ok) { out.sent++; streak = 0; } else { out.failed++; streak++; }
    if (streak >= 3) break;
  }
  const summary = mailLog.summary();
  return { ...out, left: summary.pending, summary };
}));

// ---------- ארכיון: כל מה שנמחק (services/archive.js) – צפייה, שחזור ומחיקה לצמיתות ----------
// לשוניות (tab): account | game | question | ticket | player | coupon | product | idea_pack | idea_question – רשומות בארכיון;
// mail – המיילים בארכיון (הרשימה עצמה: GET /mails?archived=1); payment – התשלומים של לקוחות שנמחקו (נשארים במכירות)
const ARCHIVE_TABS = [...Object.keys(archive.KINDS), 'mail', 'payment'];
const archiveTab = (v) => {
  const tab = String(v || '');
  if (!ARCHIVE_TABS.includes(tab)) throw bad('לשונית לא מוכרת');
  return tab;
};
const archiveFilters = (q) => Object.fromEntries(['q', 'account', 'reason', 'from', 'to', 'batch']
  .map((k) => [k, typeof q[k] === 'string' ? q[k] : '']));

router.get('/archive', handle((req) => {
  const tab = archiveTab(req.query.tab || 'account');
  if (tab === 'mail') throw bad('המיילים בארכיון – ב-/mails?archived=1');
  const page = paging.page(req.query.limit, req.query.offset);
  const f = archiveFilters(req.query);
  const out = tab === 'payment' ? archive.payments(f, page) : archive.list({ ...f, kind: tab }, page);
  return page && page.offset > 0 ? out : { ...out, summary: archive.summary() };
}));

// כל המזהים שמתאימים לסינון – לבחירה של כל התוצאות (לא רק מה שנטען בדף)
router.get('/archive/ids', handle((req) => {
  const tab = archiveTab(req.query.tab);
  if (tab === 'mail') return { ids: mailLog.ids({ ...mailFilters(req.query), archived: '1' }) };
  if (tab === 'payment') return { ids: archive.paymentIds(archiveFilters(req.query)) };
  return { ids: archive.ids({ ...archiveFilters(req.query), kind: tab }) };
}));

router.get('/archive/:id', handle((req) => archive.get(req.params.id)));

// קובץ שצורף לפנייה שבארכיון (צפייה, או הורדה עם ?download=1)
router.get('/archive/:id/files/:fileId', (req, res) => {
  const f = archive.ticketFile(req.params.id, req.params.fileId);
  if (!f) return res.status(404).json({ error: 'הקובץ לא נמצא' });
  return ticketFiles.sendRow(res, f, req.query.download === '1');
});

const archiveIds = (body) => {
  const ids = body && Array.isArray(body.ids) ? body.ids.map(Number).filter((n) => Number.isInteger(n) && n > 0) : [];
  if (!ids.length) throw bad('לא נבחר דבר');
  if (ids.length > 5000) throw bad('אפשר עד 5000 בכל פעם');
  return ids;
};

// שחזור: { ids } – רשומות בארכיון. לקוח חוזר עם כל מה שנמחק איתו (משחקים, שאלות, פניות, מיילים)
router.post('/archive/restore', handle((req) => {
  const out = archive.restore(archiveIds(req.body));
  log(req, 'archive_restore', 'archive', {
    restored: out.restored.slice(0, 50).map((r) => `${r.kind}:${r.ref_id} ${r.title}`.slice(0, 120)), count: out.restored.length,
    failed: out.failed.slice(0, 20).map((r) => `${r.kind}: ${r.title} – ${r.error}`.slice(0, 160)),
  });
  return { ...out, summary: archive.summary() };
}));

// מחיקה לצמיתות: { tab, ids, related, confirm: 'PURGE' }. related – בלקוחות: גם מה שנמחק איתם (משחקים, שאלות, פניות, מיילים).
// התשלומים נמחקים רק מהלשונית שלהם
router.post('/archive/purge', handle((req) => {
  const body = req.body || {};
  if (body.confirm !== 'PURGE') throw bad('חסר אישור למחיקה לצמיתות');
  const tab = archiveTab(body.tab);
  const ids = archiveIds(body);
  const titles = tab === 'mail' || tab === 'payment' ? [] : db.prepare(`SELECT kind, ref_id, title FROM archive WHERE id IN (${ids.slice(0, 30).map(() => '?').join(',')})`)
    .all(...ids.slice(0, 30)).map((r) => `${r.kind}:${r.ref_id} ${r.title}`.slice(0, 120));
  const out = tab === 'mail' ? archive.purgeMails(ids)
    : tab === 'payment' ? archive.purgePayments(ids)
      : archive.purge(ids, { related: body.related === true });
  log(req, 'archive_purge', `archive:${tab}`, { ...out, ids: ids.slice(0, 200), titles, related: body.related === true });
  return { ...out, summary: archive.summary() };
}));

// ---------- קופונים ----------
router.get('/coupons', handle(() => coupons.list()));
router.get('/coupons/random-code', handle(() => {
  let code;
  do { code = coupons.randomCode(); } while (coupons.byCode(code));
  return { code };
}));
// קוד לפי מייל (מה שלפני ה-@), שעוד לא תפוס: ?email= – לקופון שנוצר מפנייה
router.get('/coupons/code-from-email', handle((req) => ({ code: coupons.codeFromEmail(req.query.email) })));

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
  const out = coupons.remove(cur.id, req.account);
  log(req, 'coupon_delete', `coupon:${cur.id}`, { code: cur.code, ...out });
  return { ok: true, ...out };
}));

router.get('/coupons/:id/uses', handle((req) => {
  if (!coupons.get(req.params.id)) throw nf('הקופון לא נמצא');
  return coupons.uses(req.params.id);
}));

// שליחת הקופון במייל "יש לך קופון": { to: כתובת או כמה (מערך, או טקסט מופרד בפסיקים / שורות) }.
// כל נמען במייל נפרד, עד 50. בקופון עם רשימת מורשים – רק למורשים (לאחרים הקוד ממילא לא יעבוד).
// מחזיר { sent: [...], failed: [...] }
const MAIL_TO_MAX = 50;
router.post('/coupons/:id/send', handle(async (req) => {
  const c = coupons.get(req.params.id);
  if (!c) throw nf('הקופון לא נמצא');
  const why = coupons.unsendable(c);
  if (why) throw bad(`${why} – אין טעם לשלוח אותו`);
  const to = coupons.parseEmails(req.body && req.body.to);
  if (!to.length) throw bad('נא לכתוב לאיזה מייל לשלוח את הקופון');
  if (to.length > MAIL_TO_MAX) throw bad(`אפשר לשלוח לעד ${MAIL_TO_MAX} כתובות בבת אחת`);
  const invalid = to.filter((e) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e));
  if (invalid.length) throw bad(`כתובות מייל לא תקינות: ${invalid.slice(0, 3).join(', ')}`);
  const blocked = to.filter((e) => !coupons.emailAllowed(c, e));
  if (blocked.length) throw bad(`הקוד לא יעבוד אצל ${blocked.slice(0, 3).join(', ')} – הכתובות לא ברשימת המורשים של הקופון`);
  const sent = [];
  const failed = [];
  for (const email of to) {
    const acc = accounts.byEmail(email);
    const ok = (await mailer.sendCoupon(c, { to: email, name: acc ? acc.name : '', by: req.account.id })).ok;
    (ok ? sent : failed).push(email);
  }
  log(req, 'coupon_send', `coupon:${c.id}`, { code: c.code, sent, failed });
  return { sent, failed };
}));

// ---------- רשימות רעיונות ----------
// התגיות של המשחקים המוכנים (services/packTags.js)
const packTags = require('../services/packTags');
router.get('/ideas', handle(() => ideas.listPacks({ activeOnly: false })));
router.get('/ideas/tags', handle(() => packTags.options()));

// משחק מוכן ממשחק קיים: { game_id }. אם כבר נוצר ממנו משחק מוכן – הוא מתעדכן
router.post('/ideas/from-game', handle((req) => {
  const gid = Number(req.body && req.body.game_id);
  if (!Number.isInteger(gid) || gid < 1) throw bad('לא נבחר משחק');
  const out = ideas.packFromGame(gid, { fresh: Boolean(req.body.fresh) });
  log(req, out.updated ? 'idea_game_update' : 'idea_game_create', `idea_pack:${out.pack.id}`, { game_id: gid, title: out.pack.title });
  return out;
}));

// מאגר השאלות המוכנות (כל המשחקים והרשימות), והעתקה לאזור האישי של המנהלת – גם ממה שעוד לא פורסם
router.get('/library', handle(() => ({ items: ideas.library() })));
router.post('/library/take', handle((req) => {
  const ids = Array.isArray(req.body && req.body.question_ids) ? req.body.question_ids : [];
  if (!ids.length || ids.length > 500) throw bad('בחרו בין 1 ל-500 שאלות');
  return ideas.copyToBank(ids, req.account.id, { any: true });
}));
const mustLib = (req) => {
  const it = ideas.getIdea(req.params.qid);
  if (!it) throw nf('השאלה לא נמצאה');
  return it;
};
const saveIdea = (req, it) => {
  const body = req.body || {};
  const { q, errors } = Q.validate(body.question || body);
  if (errors.length) throw bad(errors.join(' · '));
  const also = ideas.updateEverywhere(it.id, q);
  log(req, 'idea_question_update', `idea_pack:${it.pack_id}`, { id: it.id, count: also || undefined });
  return { ...ideas.getIdea(it.id), also_updated: also };
};
// בחירה מרובה במאגר המוכן: השינוי והמחיקה חלים על כל המקומות שהשאלה נמצאת בהם
const pickIds = (req) => {
  const ids = Array.isArray(req.body && req.body.ids) ? [...new Set(req.body.ids.map(Number))] : [];
  if (!ids.length || ids.length > 1000) throw bad('בחרו בין 1 ל-1000 שאלות');
  return ids;
};
router.post('/library/bulk', handle((req) => {
  const all = ideas.withTwins(pickIds(req));
  const out = Q.bulkUpdate(all, req.body.set, { load: (id) => ideas.getIdea(id), save: (id, q) => ideas.updateIdea(id, q) });
  log(req, 'idea_questions_bulk', 'library', { count: out.changed, set: req.body.set });
  return out;
}));
router.post('/library/bulk-delete', handle((req) => {
  const count = ideas.removeMany(ideas.withTwins(pickIds(req)), req.account);
  if (!count) throw nf('השאלות לא נמצאו');
  log(req, 'idea_question_delete', 'library', { count });
  return { ok: true, count };
}));
router.put('/library/:qid', handle((req) => saveIdea(req, mustLib(req))));
router.post('/library/:qid/unify', handle((req) => {
  const it = mustLib(req);
  const changed = ideas.unify(it.id, req.account);
  log(req, 'idea_question_update', `idea_pack:${it.pack_id}`, { id: it.id, count: changed });
  return { changed };
}));
router.delete('/library/:qid', handle((req) => {
  const it = mustLib(req);
  const count = ideas.removeEverywhere(it.id, req.account);
  log(req, 'idea_question_delete', `idea_pack:${it.pack_id}`, { id: it.id, text: it.text, count });
  return { ok: true, count };
}));
const mustReady = (req) => {
  const pack = ideas.getPack(req.params.id);
  if (!pack || pack.kind !== 'game') throw nf('המשחק המוכן לא נמצא');
  return pack;
};
router.post('/ideas/:id/take', handle((req) => ideas.gameFromPack(mustReady(req).id, req.account.id, { any: true })));
router.get('/ideas/:id/editor', handle((req) => ideas.packEditor(mustReady(req).id)));
router.put('/ideas/:id/editor', handle((req) => {
  const out = ideas.savePackEditor(mustReady(req).id, req.body || {}, req.account);
  log(req, 'idea_pack_update', `idea_pack:${out.id}`, { title: out.name, count: out.items.length });
  return out;
}));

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

// הסדר אצל הלקוחות: { ids } – כל המשחקים המוכנים או כל רשימות הרעיונות, מהראשון לאחרון
router.put('/ideas/order', handle((req) => {
  const out = ideas.setOrder(req.body && req.body.ids);
  log(req, 'idea_pack_order', '', { count: req.body.ids.length });
  return out;
}));

// התגיות של המשחקים המוכנים: { items: [{ id, topic: [], who: [] }] }
router.put('/ideas/tags', handle((req) => {
  const count = ideas.setTags(req.body && req.body.items);
  log(req, 'idea_pack_tags', count === 1 ? `idea_pack:${Number(req.body.items[0].id)}` : '', { count });
  return { ok: true, count };
}));

// כותרת משותפת לכמה משחקים מוכנים (services/packGroups.js)
const groups = require('../services/packGroups');
const saveGroup = (req, id) => {
  const g = groups.save(id, req.body || {});
  log(req, 'idea_pack_group', `pack_group:${g.id}`, { title: g.title, count: g.games.length });
  return g;
};
// תמונה שמעלים למשחק מוכן או לכותרת משותפת. save() – שומר ומחזיר את הכתובת שלה
async function readPackImage(req, res) {
  const { file, info } = await readImage(req, res, { minW: 300, minH: 150, hint: 'לפחות 300×150. מומלץ 720×352' });
  const name = 'pack-' + crypto.createHash('sha256').update(file.buffer).digest('hex').slice(0, 20) + info.ext;
  return { save: () => { fs.writeFileSync(path.join(BLOG_DIR, name), file.buffer); return `/blog-images/${name}`; } };
}
// העלאה לכותרת: מחזיר { cover }, והבחירה נשמרת עם הכותרת עצמה
router.post('/pack-groups/cover', handle(async (req, res) => ({ cover: (await readPackImage(req, res)).save() })));
router.get('/pack-groups', handle(() => groups.list()));
router.post('/pack-groups', handle((req, res) => { const g = saveGroup(req, null); res.status(201); return g; }));
router.put('/pack-groups/:id', handle((req) => saveGroup(req, Number(req.params.id))));
router.delete('/pack-groups/:id', handle((req) => {
  const g = groups.remove(req.params.id);
  log(req, 'idea_pack_ungroup', `pack_group:${g.id}`, { title: g.title });
  return { ok: true };
}));

// הקפצה לראש ופרסום בדף הבית: { on, until, label, home, promo: {title, text, cta, cover, cover_view, tease_id}, free_players }
router.put('/ideas/:id/boost', handle((req) => {
  const cur = ideas.getPack(req.params.id);
  if (!cur) throw nf('הרשימה לא נמצאה');
  const updated = ideas.setBoost(cur.id, req.body || {});
  log(req, updated.boosted || updated.home ? 'idea_pack_boost' : 'idea_pack_unboost', `idea_pack:${cur.id}`, { title: cur.title, until: updated.boost_until || undefined, home: updated.home || undefined, free_players: updated.free_players || undefined });
  return updated;
}));


// תמונת השער של משחק מוכן: { cover } – ציור מהגלריה, או '' – לפי הנושא. POST (multipart: image) – העלאת תמונה, נבחרת מיד
const saveCover = (req, cover, view) => {
  const cur = ideas.getPack(req.params.id);
  if (!cur) throw nf('המשחק לא נמצא');
  const updated = ideas.setCover(cur.id, cover, view);
  log(req, 'idea_pack_cover', `idea_pack:${cur.id}`, { title: cur.title, cover: cover || 'auto' });
  return updated;
};
router.put('/ideas/:id/cover', handle((req) => saveCover(req, req.body?.cover, req.body?.cover_view)));
router.post('/ideas/:id/cover', handle(async (req, res) => {
  const image = await readPackImage(req, res);
  if (mustReady(req).kind !== 'game') throw bad('תמונה יש רק למשחק מוכן');
  return saveCover(req, image.save());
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
  const archiveId = ideas.deletePack(cur.id, req.account);
  log(req, 'idea_pack_delete', `idea_pack:${cur.id}`, { title: cur.title, archive_id: archiveId });
  return { ok: true, archived: true };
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
  // מהמאגר הכללי: שאלות ממשחקים מוכנים ומרשימות אחרות. שאלה שכבר ברשימה – מדלגים
  if (Array.isArray(body.from_library_ids)) {
    const out = ideas.addToPack(pack.id, body.from_library_ids);
    log(req, 'idea_questions_copy', `idea_pack:${pack.id}`, { count: out.added });
    res.status(201);
    return out;
  }
  const input = body.question || body;
  const { q, errors } = Q.validate(input);
  if (errors.length) throw bad(errors.join(' · '));
  // שאלת מספר / מילה במשחק מוכן: האופן שלה (mode), וסוג קבוצתי ישן – באופן team
  ideas.roomFor(pack.id, 1);
  const id = ideas.insertIdea(pack.id, q, null, null, input.mode ?? body.mode ?? Q.legacyType(input.type).mode);
  log(req, 'idea_question_create', `idea_pack:${pack.id}`, { id, text: q.text });
  res.status(201);
  return ideas.getIdea(id);
}));

// עדכון מרוכז של שאלות ברשימה: { ids, set } (כמו במאגר השאלות)
router.post('/ideas/:id/questions/bulk', handle((req) => {
  const pack = ideas.getPack(req.params.id);
  if (!pack) throw nf('הרשימה לא נמצאה');
  const out = Q.bulkUpdate(req.body && req.body.ids, req.body && req.body.set, {
    load: (qid) => { const it = ideas.getIdea(qid); return it && it.pack_id === pack.id ? it : null; },
    save: (qid, q) => ideas.updateIdea(qid, q),
  });
  log(req, 'idea_questions_bulk', `idea_pack:${pack.id}`, { count: out.changed, set: req.body && req.body.set });
  return out;
}));

// מחיקת כמה שאלות מהרשימה הזו בלבד: { ids }
router.post('/ideas/:id/questions/bulk-delete', handle((req) => {
  const pack = ideas.getPack(req.params.id);
  if (!pack) throw nf('הרשימה לא נמצאה');
  const count = ideas.removeMany(pickIds(req).filter((id) => ideas.getIdea(id)?.pack_id === pack.id), req.account);
  if (!count) throw nf('השאלות לא נמצאו');
  log(req, 'idea_question_delete', `idea_pack:${pack.id}`, { count });
  return { ok: true, count };
}));

const mustIdea = (req) => {
  const it = ideas.getIdea(req.params.qid);
  if (!it || it.pack_id !== Number(req.params.id)) throw nf('השאלה לא נמצאה');
  return it;
};

router.put('/ideas/:id/questions/:qid', handle((req) => saveIdea(req, mustIdea(req))));

router.delete('/ideas/:id/questions/:qid', handle((req) => {
  const it = mustIdea(req);
  ideas.deleteIdea(it.id, req.account);
  log(req, 'idea_question_delete', `idea_pack:${it.pack_id}`, { id: it.id, text: it.text });
  return { ok: true };
}));

// ---------- פניות ----------
const mustTicket = (id) => {
  const t = tickets.get(id);
  if (!t) throw nf('הפנייה לא נמצאה');
  return t;
};

router.get('/tickets', handle((req) => {
  const page = paging.page(req.query.limit, req.query.offset);
  const filters = {
    q: req.query.q, status: req.query.status, topic: req.query.topic, waiting: req.query.waiting === '1', guest: req.query.guest === '1',
    account: req.query.account || null, from: req.query.from, to: req.query.to, sort: req.query.sort,
  };
  return { ...paging.result(tickets.list({ ...filters, page }), page), total: tickets.list({ ...filters, count: true }), counts: tickets.counts() };
}));

// לוח הבקרה: בקשות התשלום בהעברה שמחכות לאישור
router.get('/transfer-waiting', handle(() => ({ items: tickets.transferWaiting() })));

// "התעלם" מבקשה בלוח הבקרה, או החזרה שלה: { ignored }
router.post('/tickets/:id/ignore', handle((req) => {
  const t = mustTicket(req.params.id);
  const ignored = (req.body && req.body.ignored) !== false;
  tickets.setRequestIgnored(t, ignored);
  log(req, ignored ? 'ticket_ignore' : 'ticket_unignore', `ticket:${t.id}`, { email: t.email });
  return { ignored, transfer_waiting: tickets.transferWaitingCount() };
}));

router.get('/tickets/:id', handle((req) => {
  const t = mustTicket(req.params.id);
  tickets.markRead(t.id, 'admin');
  return { ticket: { ...t, admin_unread: false }, messages: tickets.messages(t.id) };
}));

// מענה: { body, close } – close חסר = true (המענה סוגר את הפנייה). המענה נשלח ללקוח במייל.
// JSON, או multipart עם קבצים (files) – אז close מגיע כטקסט ('false' = להשאיר פתוחה)
router.post('/tickets/:id/reply', handle(async (req, res) => {
  const t = mustTicket(req.params.id);
  const upload = await ticketFiles.parse(req, res);
  const close = !(req.body && (req.body.close === false || req.body.close === 'false'));
  // מענה שסוגר פנייה עם קופון שעוד לא נשלח: הלקוח מקבל מייל "יש לך קופון" במקום מייל המענה הרגיל (המענה נשמר בפנייה)
  const coupon = close ? tickets.pendingCoupon(t) : null;
  const { ticket, messageId, body } = tickets.adminReply(t, req.account.id, req.body && req.body.body, { close }, upload);
  let sent = false;
  if (ticket.email && coupon) {
    sent = await sendTicketCoupon(ticket, coupon, req.account.id);
  } else if (ticket.email) {
    sent = (await mailer.sendTicketReply(ticket, body, req.account.id, messageId)).ok;
    if (sent) tickets.markEmailed(messageId);
    else tickets.markEmailFailed(messageId);   // אחרי שליחה חוזרת מיומן המיילים יופיעו בפנייה שני הזמנים
  }
  log(req, 'ticket_reply', `ticket:${t.id}`, { email: t.email, close, sent, files: upload.length, ...(coupon ? { coupon_mail: coupon.code } : {}) });
  return { ticket: tickets.get(t.id), messages: tickets.messages(t.id), sent, coupon_sent: Boolean(coupon && sent) };
}));

// מייל "יש לך קופון" ללקוח של הפנייה. נרשם בפנייה רק אם נשלח – אחרת יישלח בסגירה הבאה
async function sendTicketCoupon(ticket, coupon, by) {
  const ok = (await mailer.sendCoupon(coupon, { to: ticket.email, name: ticket.account_name, ticketId: ticket.id, by })).ok;
  if (ok) tickets.markCouponMailed(ticket.id);
  else tickets.markCouponMailFailed(ticket.id);
  return ok;
}

// ---------- בקשת משוב ללקוח של פנייה ----------
// הנוסח הקבוע נערך ב"נוסח המיילים" (תבנית feedback). בפנייה הוא נפתח עם הפרטים של הלקוח, ואפשר לשנות אותו למייל הזה בלבד
const mustMailable = (id) => {
  const t = mustTicket(id);
  if (!t.email) throw bad('ללקוח של הפנייה אין כתובת מייל');
  // הקישור במייל המשוב מוביל לפנייה באזור האישי – ולמי שפנה בלי חשבון אין כזה
  if (t.guest) throw bad('הפנייה נשלחה בלי חשבון – אין לפונה התכתבות באתר שבה אפשר לכתוב משוב');
  return t;
};
// { text: { שדה: טקסט } } – הנוסח מהחלון. שדה חובה ריק → 400
const feedbackOwn = (body) => mailTemplates.ownTexts('feedback', (body && body.text) || {});

// הנוסח לעריכה: השדות של התבנית, כל אחד עם הטקסט השמור והפרטים של הלקוח
router.get('/tickets/:id/feedback', handle((req) => {
  const t = mustMailable(req.params.id);
  const draft = mailer.feedbackDraft(t);
  return { to: t.email, fields: mailTemplates.fieldsOf('feedback').map((f) => ({ ...f, value: draft[f.id] })) };
}));

// תצוגה מקדימה של המייל עם הנוסח מהחלון
router.post('/tickets/:id/feedback/preview', handle((req) => {
  const m = mailer.feedbackMail(mustMailable(req.params.id), feedbackOwn(req.body));
  return { subject: m.subject, html: m.html };
}));

// שליחה: { text }. נרשמת בפנייה (אירוע "נשלחה בקשת משוב" עם הטקסט שנשלח) רק אם המייל נשלח
router.post('/tickets/:id/feedback', handle(async (req) => {
  const t = mustMailable(req.params.id);
  const r = await mailer.sendFeedback(t, feedbackOwn(req.body), req.account.id);
  if (!r.ok) throw httpError(502, 'שליחת המייל נכשלה. אפשר לנסות שוב בעוד רגע (פרטים ביומן השרת)');
  tickets.logFeedback(t.id, req.account.id, `נושא: ${r.mail.subject}\n\n${r.mail.text}`);
  log(req, 'ticket_feedback', `ticket:${t.id}`, { email: t.email, subject: r.mail.subject });
  return { ticket: tickets.get(t.id), messages: tickets.messages(t.id) };
}));

// קובץ מצורף: צפייה, או הורדה עם ?download=1
router.get('/tickets/:id/files/:fileId', (req, res) => {
  ticketFiles.send(res, Number(req.params.id), req.params.fileId, req.query.download === '1');
});

// קישור הקופון שנוצר לבקשת רכישה: { coupon_id, amount?, ref? }. amount (₪) – התשלום שהתקבל בהעברה: נרשם בהכנסות
// (ראו purchases.recordTicketPayment). ריק / 0 – רק קישור
const shekelsToAgorot = (v) => (v === undefined || v === null || String(v).trim() === ''
  ? 0 : Math.round(Number(String(v).replace(/[,₪\s]/g, '')) * 100));
router.post('/tickets/:id/coupon', handle((req) => {
  const t = mustTicket(req.params.id);
  const b = req.body || {};
  const amount = shekelsToAgorot(b.amount);
  if (!Number.isInteger(amount) || amount < 0) throw bad('הסכום שהתקבל אינו תקין');
  if (amount && !t.request) throw bad('הפנייה אינה בקשת רכישה');
  let ticket = tickets.linkCoupon(t, Number(b.coupon_id));
  log(req, 'ticket_coupon', `ticket:${t.id}`, { email: t.email, coupon_id: ticket.request && ticket.request.coupon_id });
  let payment = null;
  let paymentError = '';   // הקופון כבר קושר – שגיאה ברישום התשלום לא מבטלת את זה (אפשר לרשום שוב מכרטיס הבקשה)
  if (amount) {
    try {
      payment = purchases.recordTicketPayment(ticket, { amount, ref: b.ref, adminId: req.account.id });
      log(req, 'ticket_payment', `ticket:${t.id}`, { email: t.email, purchase_id: payment.id, paid_agorot: amount, ref: payment.provider_ref });
      ticket = tickets.get(t.id);
    } catch (err) {
      if (!err.status) throw err;
      paymentError = err.message;
    }
  }
  return { ticket, messages: tickets.messages(t.id), payment, payment_error: paymentError };
}));

// רישום התשלום בהעברה לבקשה שכבר יש בה קופון (למשל קופון שנוצר לפני שהיה רישום כזה): { amount (₪), ref? }
router.post('/tickets/:id/payment', handle((req) => {
  const t = mustTicket(req.params.id);
  const b = req.body || {};
  const amount = shekelsToAgorot(b.amount);
  if (!Number.isInteger(amount) || amount < 1) throw bad('נא לכתוב את הסכום שהתקבל');
  const payment = purchases.recordTicketPayment(t, { amount, ref: b.ref, adminId: req.account.id });
  log(req, 'ticket_payment', `ticket:${t.id}`, { email: t.email, purchase_id: payment.id, paid_agorot: amount, ref: payment.provider_ref });
  return { ticket: tickets.get(t.id), messages: tickets.messages(t.id), payment };
}));

// פנייה כללית → בקשת רכישה בהעברה: { product_id, players }
router.post('/tickets/:id/request', handle((req) => {
  const t = mustTicket(req.params.id);
  const ticket = tickets.setRequest(t, req.body || {});
  log(req, 'ticket_request', `ticket:${t.id}`, { email: t.email, product_id: ticket.request.product_id, players: ticket.request.players });
  return { ticket, messages: tickets.messages(t.id) };
}));

router.post('/tickets/:id/status', handle(async (req) => {
  const t = mustTicket(req.params.id);
  const status = String(req.body && req.body.status);
  const ticket = tickets.setStatus(t, status, req.account.id);
  // סגירה של פנייה עם קופון שעוד לא נשלח – הלקוח מקבל מייל "יש לך קופון"
  const coupon = status === 'closed' && t.status !== 'closed' && ticket.email ? tickets.pendingCoupon(t) : null;
  const couponSent = coupon ? await sendTicketCoupon(ticket, coupon, req.account.id) : false;
  log(req, status === 'closed' ? 'ticket_close' : 'ticket_reopen', `ticket:${t.id}`,
    { email: t.email, ...(coupon ? { coupon_mail: coupon.code, sent: couponSent } : {}) });
  return { ticket: tickets.get(t.id), messages: tickets.messages(t.id), coupon_sent: couponSent, coupon_failed: Boolean(coupon && !couponSent) };
}));

// ---------- מכירות ויומן ----------
router.get('/purchases', handle((req) => purchases.list({
  status: req.query.status || '', month: req.query.month || '', account: req.query.account || null, method: String(req.query.method || ''),
  page: paging.page(req.query.limit, req.query.offset),
})));

// ---------- תשלומים ידניים ואסמכתאות ----------
// אסמכתא: תמונה או PDF עד 8MB. נשמרת בשם אקראי ב-data/receipts ונגישה רק דרך אזור הניהול
const RECEIPT_TYPES = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif', 'application/pdf': '.pdf' };
const RECEIPT_MIME = Object.fromEntries(Object.entries(RECEIPT_TYPES).map(([m, e]) => [e, m]));
const receiptUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => cb(null, Boolean(RECEIPT_TYPES[file.mimetype])),
}).single('receipt');

// multer כ-promise (שגיאת גודל → 400)
const parseReceipt = (req, res) => new Promise((resolve, reject) => {
  receiptUpload(req, res, (err) => {
    if (!err) return resolve();
    reject(err.code === 'LIMIT_FILE_SIZE' ? bad('קובץ האסמכתא גדול מדי (עד 8MB)') : bad('העלאת האסמכתא נכשלה'));
  });
});

// בדיקת תוכן הקובץ (לא רק הסוג שהדפדפן הצהיר)
const MAGIC = { '.jpg': [0xff, 0xd8, 0xff], '.png': [0x89, 0x50, 0x4e, 0x47], '.gif': [0x47, 0x49, 0x46], '.pdf': [0x25, 0x50, 0x44, 0x46] };
function saveReceipt(file) {
  if (!file) return '';
  const ext = RECEIPT_TYPES[file.mimetype];
  const magic = MAGIC[ext];
  const okWebp = ext === '.webp' && file.buffer.subarray(8, 12).toString('latin1') === 'WEBP';
  if (!(magic ? magic.every((b, i) => file.buffer[i] === b) : okWebp)) throw bad('קובץ האסמכתא אינו תמונה או PDF תקינים');
  const name = crypto.randomBytes(16).toString('hex') + ext;
  fs.writeFileSync(path.join(RECEIPT_DIR, name), file.buffer);
  return name;
}

// תשלום ידני (multipart): account_id, product_id, amount (₪), pay_method, ref, game_id?, note?, receipt (קובץ)
router.post('/purchases/manual', handle(async (req, res) => {
  await parseReceipt(req, res);
  const { m, errors, needsProof } = purchases.validateManual(req.body || {});
  if (!errors.length && needsProof && !m.ref && !req.file) errors.push('צרפו מספר אסמכתא או צילום של האישור');
  if (errors.length) throw bad(errors.join(' · '));
  const file = saveReceipt(req.file);
  let p;
  try {
    p = purchases.recordManual(m, { adminId: req.account.id, receiptFile: file });
  } catch (err) {
    if (file) fs.rmSync(path.join(RECEIPT_DIR, file), { force: true });
    throw err;
  }
  log(req, 'manual_payment', `account:${m.accountId}`, {
    purchase_id: p.id, product: p.product_name, paid_agorot: p.paid_agorot, pay_method: m.payMethod, ref: m.ref, game_id: m.gameId, receipt: Boolean(file),
  });
  res.status(201);
  return p;
}));

// קישור רכישה למשחק: { game_id }
router.post('/purchases/:id/link-game', handle((req) => {
  const p = purchases.linkGame(Number(req.params.id), Number(req.body && req.body.game_id));
  log(req, 'purchase_link_game', `account:${p.account_id}`, { purchase_id: p.id, game_id: p.game_id });
  return p;
}));

// צירוף / החלפת אסמכתא לרכישה קיימת (multipart: receipt)
router.post('/purchases/:id/receipt', handle(async (req, res) => {
  await parseReceipt(req, res);
  if (!req.file) throw bad('בחרו קובץ תמונה או PDF');
  const file = saveReceipt(req.file);
  const { previous, purchase } = purchases.attachReceipt(Number(req.params.id), file);
  if (previous) fs.rmSync(path.join(RECEIPT_DIR, previous), { force: true });
  log(req, 'purchase_receipt', `account:${purchase.account_id}`, { purchase_id: purchase.id });
  return purchase;
}));

// צפייה באסמכתא
router.get('/purchases/:id/receipt', (req, res) => {
  const file = purchases.receiptOf(Number(req.params.id));
  if (!file || !/^[a-f0-9]{32}.(jpg|png|webp|gif|pdf)$/.test(file)) return res.status(404).json({ error: 'אין אסמכתא לרכישה הזו' });
  res.set({ 'Content-Type': RECEIPT_MIME[path.extname(file)], 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-store' });
  res.sendFile(path.join(RECEIPT_DIR, file), (err) => { if (err && !res.headersSent) res.status(404).json({ error: 'הקובץ לא נמצא' }); });
});

// ---------- כל המשחקים ----------
router.get('/games', handle((req) => purchases.listGames({
  q: String(req.query.q || ''), status: String(req.query.status || ''), pay: String(req.query.pay || ''), month: String(req.query.month || ''),
  page: paging.page(req.query.limit, req.query.offset),
})));

router.get('/audit', handle((req) => audit.list({
  limit: req.query.limit, offset: req.query.offset, action: req.query.action || '', actor: req.query.actor || null,
})));

module.exports = router;
