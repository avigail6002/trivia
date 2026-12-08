// הרשמה, התחברות (מייל + סיסמה, או סיסמת המנהלת בלבד – הצורה הישנה), התנתקות ושחזור סיסמה
const express = require('express');
const accounts = require('../services/accounts');
const audit = require('../services/audit');
const mailer = require('../services/mailer');
const rl = require('../services/rateLimit');
const { accountOf } = require('../middleware/auth');

const router = express.Router();

const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const LIMITS = {
  loginEmail: [5, 15 * MIN],    // ניסיונות כושלים למייל
  loginIp: [30, 15 * MIN],      // ניסיונות כושלים ל-IP
  forgotEmail: [5, HOUR],
  forgotIp: [20, HOUR],
  signupIp: [20, HOUR],
  resetIp: [30, HOUR],
};
const TOO_MANY = 'יותר מדי ניסיונות. נסו שוב בעוד כמה דקות';

const ipOf = (req) => req.ip || (req.socket && req.socket.remoteAddress) || '';

// התחברות: חיבור חדש (מונע קיבוע session) עם החשבון
function startSession(req, res, account) {
  req.session.regenerate((err) => {
    if (err) return res.status(500).json({ error: 'שגיאה בהתחברות' });
    req.session.accountId = account.id;
    if (account.role === 'admin') req.session.admin = true;
    accounts.touchLogin(account.id);
    res.json({ ok: true, admin: account.role === 'admin', account: accounts.publicView(accounts.byId(account.id)) });
  });
}

router.post('/signup', (req, res) => {
  if (process.env.SITE_MODE === 'soon') return res.status(403).json({ error: 'ההרשמה תיפתח בקרוב' });
  const ip = ipOf(req);
  if (!rl.hit('signup-ip', ip, ...LIMITS.signupIp)) return res.status(429).json({ error: TOO_MANY });
  const { email, name, phone, password, error } = accounts.validateSignup(req.body || {});
  if (error) return res.status(400).json({ error });
  if (accounts.byLoginEmail(email)) return res.status(409).json({ error: 'כתובת המייל כבר רשומה. אפשר להתחבר או לשחזר סיסמה' });
  let account;
  try {
    account = accounts.create({ email, name, phone, password });
  } catch (err) {
    if (/UNIQUE/.test(String(err.message))) return res.status(409).json({ error: 'כתובת המייל כבר רשומה' });
    throw err;
  }
  startSession(req, res, account);
});

router.post('/login', (req, res) => {
  const ip = ipOf(req);
  const body = req.body || {};
  const email = accounts.normEmail(body.email);
  const password = String(body.password ?? '');

  if (rl.blocked('login-ip', ip, ...LIMITS.loginIp)) return res.status(429).json({ error: TOO_MANY });

  // הצורה הישנה: סיסמת המנהלת בלבד (מ-.env)
  if (!email) {
    const expected = process.env.ADMIN_PASSWORD;
    if (!expected) return res.status(500).json({ error: 'לא הוגדרה סיסמת מנהל בקובץ ‎.env' });
    if (!password || !accounts.safeEqual(password, expected)) {
      rl.hit('login-ip', ip, ...LIMITS.loginIp);
      return res.status(401).json({ error: 'הסיסמה שגויה' });
    }
    const admin = accounts.adminAccount() || accounts.ensureAdmin();
    return startSession(req, res, admin);
  }

  if (rl.blocked('login-email', email, ...LIMITS.loginEmail)) return res.status(429).json({ error: TOO_MANY });
  const acc = accounts.byLoginEmail(email);
  if (!acc || !accounts.verifyPassword(password, acc.pass_hash)) {
    rl.hit('login-email', email, ...LIMITS.loginEmail);
    rl.hit('login-ip', ip, ...LIMITS.loginIp);
    return res.status(401).json({ error: 'המייל או הסיסמה שגויים' });
  }
  if (acc.status === 'blocked') return res.status(403).json({ error: 'החשבון חסום. פנו אלינו לבירור' });
  rl.reset('login-email', email);
  startSession(req, res, acc);
});

router.post('/logout', (req, res) => {
  req.session.destroy(() => res.json({ ok: true }));
});

router.get('/me', (req, res) => {
  const acc = accountOf(req.session);
  if (!acc || acc.status === 'blocked') return res.json({ admin: false, account: null });
  res.json({
    admin: acc.role === 'admin',
    account: { id: acc.id, name: acc.name, email: acc.email, role: acc.role, phone: acc.phone },
  });
});

// "שכחתי סיסמה": תמיד ok – כדי שאי אפשר יהיה לגלות אילו מיילים רשומים
router.post('/forgot', async (req, res) => {
  const ip = ipOf(req);
  const email = accounts.normEmail(req.body && req.body.email);
  const okIp = rl.hit('forgot-ip', ip, ...LIMITS.forgotIp);
  const okEmail = email ? rl.hit('forgot-email', email, ...LIMITS.forgotEmail) : false;
  res.json({ ok: true });
  if (!okIp || !okEmail) return;
  const acc = accounts.byEmail(email);
  if (!acc || acc.status === 'blocked') return;
  try {
    const token = accounts.createResetToken(acc.id, null);
    await mailer.sendReset(acc, token);
  } catch (err) { console.error('forgot', err); }
});

router.post('/reset', (req, res) => {
  const ip = ipOf(req);
  if (!rl.hit('reset-ip', ip, ...LIMITS.resetIp)) return res.status(429).json({ error: TOO_MANY });
  const token = String((req.body && req.body.token) || '');
  const password = String((req.body && req.body.password) || '');
  if (password.length < 8) return res.status(400).json({ error: 'הסיסמה חייבת להכיל לפחות 8 תווים' });
  if (password.length > 200) return res.status(400).json({ error: 'הסיסמה ארוכה מדי' });
  const done = accounts.consumeResetToken(token, password);
  if (!done) return res.status(400).json({ error: 'הקישור אינו תקין, פג תוקפו או שכבר נעשה בו שימוש' });
  audit.log({ id: done.account.id, email: done.account.email }, 'password_reset_used', `account:${done.account.id}`,
    { created_by: done.reset.created_by });
  res.json({ ok: true });
});

module.exports = router;
