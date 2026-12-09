// הרשמה, התחברות (מייל + סיסמה, Google, או סיסמת המנהלת בלבד – הצורה הישנה), התנתקות ושחזור סיסמה.
// כל ניסיון (גם כושל) נרשם ביומן הכניסות (services/authLog) – בלי סיסמאות
const express = require('express');
const accounts = require('../services/accounts');
const audit = require('../services/audit');
const authLog = require('../services/authLog');
const google = require('../services/google');
const mailer = require('../services/mailer');
const purchases = require('../services/purchases');
const rl = require('../services/rateLimit');
const { accountOf } = require('../middleware/auth');

const router = express.Router();

const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const LIMITS = {
  loginEmailIp: [5, 15 * MIN],  // ניסיונות כושלים למייל מאותו IP
  loginEmail: [30, HOUR],       // ניסיונות כושלים למייל מכל ה-IP יחד (זר מ-IP אחד לא יכול לנעול לקוחה אמיתית)
  loginIp: [20, 15 * MIN],      // ניסיונות כושלים ל-IP (נגד ניסיון סיסמה נפוצה על הרבה מיילים)
  adminIp: [5, 15 * MIN],       // סיסמת המנהלת בלבד: 5 כשלונות ל-IP – ואז נעילה ל-15 דקות
  forgotEmail: [3, HOUR],       // 3 מיילי שחזור לשעה לכתובת
  forgotIp: [10, HOUR],
  signupIp: [20, HOUR],
  resetIp: [10, HOUR],
  googleIp: [30, 15 * MIN],
};
const TOO_MANY = 'יותר מדי ניסיונות. נסו שוב בעוד כמה דקות';
const GOOGLE_STATE_MS = 10 * MIN;

const ipOf = (req) => req.ip || (req.socket && req.socket.remoteAddress) || '';

// מצב המשתמש המחובר (אחרי כניסה / הרשמה וב-/me). can_start: false – פס האזהרה ונעילת "פתיחת הלובי"
const meView = (acc) => ({
  admin: acc.role === 'admin',
  account: accounts.publicView(acc),
  can_start: purchases.canStart(acc),
  // זכאות בתוקף מקוד קופון – פס חיובי במקום פס האזהרה (purchases.activeCoupon)
  active_coupon: acc.role === 'admin' ? null : purchases.activeCoupon(acc.id),
});

// חיבור חדש (מונע קיבוע session) עם החשבון. done(err) – אחרי השמירה
function openSession(req, account, done) {
  req.session.regenerate((err) => {
    if (err) return done(err);
    req.session.accountId = account.id;
    if (account.role === 'admin') req.session.admin = true;
    accounts.touchLogin(account.id);
    req.session.save(done);
  });
}

function startSession(req, res, account) {
  openSession(req, account, (err) => {
    if (err) return res.status(500).json({ error: 'שגיאה בהתחברות' });
    res.json({ ok: true, ...meView(accounts.byId(account.id)) });
  });
}

router.post('/signup', (req, res) => {
  const body = req.body || {};
  const typed = accounts.normEmail(body.email);
  const fail = (status, reason, error) => {
    authLog.record(req, { kind: 'signup', reason, email: typed });
    return res.status(status).json({ error });
  };
  if (process.env.SITE_MODE === 'soon') return fail(403, 'soon', 'ההרשמה תיפתח בקרוב');
  if (!rl.hit('signup-ip', ipOf(req), ...LIMITS.signupIp)) return fail(429, 'rate_limited', TOO_MANY);
  const { email, name, phone, password, error } = accounts.validateSignup(body);
  if (error) return fail(400, `invalid: ${error}`, error);
  if (accounts.byLoginEmail(email)) return fail(409, 'exists', 'כתובת המייל כבר רשומה. אפשר להתחבר או לשחזר סיסמה');
  let account;
  try {
    account = accounts.create({ email, name, phone, password });
  } catch (err) {
    if (/UNIQUE/.test(String(err.message))) return fail(409, 'exists', 'כתובת המייל כבר רשומה');
    throw err;
  }
  authLog.record(req, { kind: 'signup', ok: true, email, account });
  startSession(req, res, account);
});

router.post('/login', (req, res) => {
  const ip = ipOf(req);
  const body = req.body || {};
  const email = accounts.normEmail(body.email);
  const password = String(body.password ?? '');
  const fail = (status, reason, error, account = null) => {
    authLog.record(req, { kind: 'login', reason, email, account });
    return res.status(status).json({ error });
  };

  if (rl.blocked('login-ip', ip, ...LIMITS.loginIp)) return fail(429, 'rate_limited', TOO_MANY);

  // הצורה הישנה: סיסמת המנהלת בלבד (מ-.env)
  if (!email) {
    // הגבלה נפרדת ומחמירה לסיסמת המנהלת (אין שם משתמש – כל ניחוש מכוון ישר לחשבון הניהול)
    if (rl.blocked('admin-login-ip', ip, ...LIMITS.adminIp)) {
      return fail(429, 'admin_rate_limited', TOO_MANY);
    }
    const expected = process.env.ADMIN_PASSWORD;
    if (!expected) return res.status(500).json({ error: 'לא הוגדרה סיסמת מנהל בקובץ ‎.env' });
    if (!password || !accounts.safeEqual(password, expected)) {
      rl.hit('login-ip', ip, ...LIMITS.loginIp);
      rl.hit('admin-login-ip', ip, ...LIMITS.adminIp);
      console.warn(`⚠ ניסיון כניסה כושל עם סיסמת המנהלת מ-${ip}`);
      return fail(401, 'admin_password', 'הסיסמה שגויה');
    }
    rl.reset('admin-login-ip', ip);
    const admin = accounts.adminAccount() || accounts.ensureAdmin();
    authLog.record(req, { kind: 'login', ok: true, reason: 'admin_password', email: admin.email, account: admin });
    return startSession(req, res, admin);
  }

  const emailIp = `${email}|${ip}`;
  if (rl.blocked('login-email-ip', emailIp, ...LIMITS.loginEmailIp) || rl.blocked('login-email', email, ...LIMITS.loginEmail)) {
    return fail(429, 'rate_limited', TOO_MANY);
  }
  const acc = accounts.byLoginEmail(email);
  if (!acc || !accounts.verifyPassword(password, acc.pass_hash)) {
    rl.hit('login-email-ip', emailIp, ...LIMITS.loginEmailIp);
    rl.hit('login-email', email, ...LIMITS.loginEmail);
    rl.hit('login-ip', ip, ...LIMITS.loginIp);
    const reason = !acc ? 'no_account' : acc.pass_hash ? 'bad_password' : 'no_password';
    return fail(401, reason, 'המייל או הסיסמה שגויים', acc);
  }
  if (acc.status === 'blocked') return fail(403, 'blocked', 'החשבון חסום. פנו אלינו לבירור', acc);
  rl.reset('login-email-ip', emailIp);
  authLog.record(req, { kind: 'login', ok: true, email, account: acc });
  startSession(req, res, acc);
});

// ---------- Google ----------
// אילו דרכי כניסה זמינות (הכפתור "המשך עם Google" מוצג רק כשההגדרות קיימות)
router.get('/auth/providers', (req, res) => res.json({ google: google.configured() }));

// לאן חוזרים אחרי הכניסה: רק נתיב פנימי באתר
const safeNext = (v) => {
  const s = String(v || '');
  return /^\/(?![/\\])/.test(s) && !s.startsWith('/api/') ? s.slice(0, 300) : '/admin';
};

router.get('/auth/google/start', (req, res) => {
  if (!google.configured()) return res.redirect('/login?google=off');
  if (rl.blocked('google-ip', ipOf(req), ...LIMITS.googleIp)) return res.redirect('/login?google=limit');
  const state = google.newState();
  req.session.google = { state, next: safeNext(req.query.next), at: Date.now() };
  req.session.save((err) => {
    if (err) return res.redirect('/login?google=failed');
    res.redirect(google.authUrl(state));
  });
});

router.get('/auth/google/callback', async (req, res) => {
  const saved = req.session.google || null;
  delete req.session.google;
  let email = '';
  const fail = (reason, code, account = null) => {
    rl.hit('google-ip', ipOf(req), ...LIMITS.googleIp);
    authLog.record(req, { kind: 'google', reason, email, account });
    res.redirect(`/login?google=${code}`);
  };

  if (!google.configured()) return fail('google_off', 'off');
  if (req.query.error) return fail('google_denied', 'cancelled');   // המשתמש ביטל במסך של Google
  const state = String(req.query.state || '');
  if (!saved || !state || !accounts.safeEqual(state, saved.state) || Date.now() - saved.at > GOOGLE_STATE_MS) {
    return fail('google_state', 'expired');
  }

  let profile;
  try {
    profile = await google.profileFromCode(req.query.code);
  } catch (err) {
    console.error('google login:', err.message);
    return fail(err.code || 'google_token', err.code === 'google_unverified' ? 'unverified' : 'failed');
  }
  email = profile.email;

  let acc = accounts.byGoogleSub(profile.sub);
  let reason = '';
  if (!acc) {
    acc = accounts.byEmail(profile.email);
    if (acc && acc.google_sub && acc.google_sub !== profile.sub) return fail('google_mismatch', 'mismatch', acc);
    if (acc) reason = 'linked';
  }
  if (acc && acc.role === 'admin') return fail('admin_google', 'admin', acc);   // חשבון ניהול – רק בסיסמה
  if (acc && acc.status === 'blocked') return fail('blocked', 'blocked', acc);

  if (!acc) {
    if (process.env.SITE_MODE === 'soon') return fail('soon', 'soon');
    const name = profile.name || profile.email.split('@')[0];
    try {
      acc = accounts.create({ email: profile.email, name, password: null, method: 'google', googleSub: profile.sub });
    } catch (err) {
      if (/UNIQUE/.test(String(err.message))) return fail('exists', 'failed');
      throw err;
    }
    reason = 'new_account';
  } else if (reason === 'linked') {
    accounts.linkGoogle(acc.id, profile.sub);
  }

  authLog.record(req, { kind: 'google', ok: true, reason, email: profile.email, account: acc });
  openSession(req, acc, (err) => {
    if (err) return res.redirect('/login?google=failed');
    res.redirect(saved.next || '/admin');
  });
});

router.post('/logout', (req, res) => {
  const acc = accountOf(req.session);
  if (acc) authLog.record(req, { kind: 'logout', ok: true, email: acc.email, account: acc });
  req.session.destroy(() => res.json({ ok: true }));
});

router.get('/me', (req, res) => {
  const acc = accountOf(req.session);
  if (!acc || acc.status === 'blocked') return res.json({ admin: false, account: null });
  res.json(meView(acc));
});

// "שכחתי סיסמה": תמיד ok – כדי שאי אפשר יהיה לגלות אילו מיילים רשומים
router.post('/forgot', async (req, res) => {
  const ip = ipOf(req);
  const email = accounts.normEmail(req.body && req.body.email);
  const okIp = rl.hit('forgot-ip', ip, ...LIMITS.forgotIp);
  const okEmail = email ? rl.hit('forgot-email', email, ...LIMITS.forgotEmail) : false;
  res.json({ ok: true });
  if (!okIp || !okEmail) {
    authLog.record(req, { kind: 'forgot', reason: email ? 'rate_limited' : 'invalid', email });
    return;
  }
  const acc = accounts.byEmail(email);
  if (!acc || acc.status === 'blocked') {
    authLog.record(req, { kind: 'forgot', reason: acc ? 'blocked' : 'no_account', email, account: acc });
    return;
  }
  authLog.record(req, { kind: 'forgot', ok: true, email, account: acc });
  try {
    const token = accounts.createResetToken(acc.id, null);
    await mailer.sendReset(acc, token);
  } catch (err) { console.error('forgot', err); }
});

router.post('/reset', (req, res) => {
  const ip = ipOf(req);
  const fail = (status, reason, error) => {
    authLog.record(req, { kind: 'reset', reason });
    return res.status(status).json({ error });
  };
  if (!rl.hit('reset-ip', ip, ...LIMITS.resetIp)) return fail(429, 'rate_limited', TOO_MANY);
  const token = String((req.body && req.body.token) || '');
  const password = String((req.body && req.body.password) || '');
  const pwError = accounts.validatePassword(password);
  if (pwError) return res.status(400).json({ error: pwError });
  const done = accounts.consumeResetToken(token, password);
  if (!done) return fail(400, 'bad_token', 'הקישור אינו תקין, פג תוקפו או שכבר נעשה בו שימוש');
  authLog.record(req, { kind: 'reset', ok: true, email: done.account.email, account: done.account });
  audit.log({ id: done.account.id, email: done.account.email }, 'password_reset_used', `account:${done.account.id}`,
    { created_by: done.reset.created_by });
  res.json({ ok: true });
});

module.exports = router;
