// "צור קשר" באתר בלי להתחבר (הדף ‎/contact): שם ומייל (חובה), טלפון (רשות), תחום, הודעה וקבצים מצורפים.
// הפנייה נשמרת כמו כל פנייה (בלי חשבון – services/tickets.createGuest) ונשלחת במייל לכתובת הפניות;
// המענה מאזור הניהול יוצא למייל של הפונה.
//
// הטופס פתוח לכל העולם, ולכן:
//   - טוקן טופס חתום (GET) – בלעדיו אין שליחה. תקף מ-3 שניות אחרי שהדף נפתח ועד 24 שעות, ולשליחה אחת בלבד
//   - שדה מלכודת (website) שאדם לא רואה: מולא = רובוט – תשובת "נשלח" בלי לשמור כלום
//   - הגבלת קצב: לפי IP (8 ניסיונות בשעה, 20 ביום) ולפי מייל (5 פניות ביום). גודל הבקשה נבדק לפני שקוראים אותה
//   - קבצים: עד 3 של עד 5MB, רק תמונות / PDF אמיתיים (לפי התוכן, לא לפי השם), PDF בלי קוד / קבצים מוטמעים,
//     ומכסה כללית לכל הפניות בלי חשבון (200MB ליום) – כדי שאי אפשר יהיה למלא את הדיסק
//   - הקבצים נשמרים בשם אקראי מחוץ לתיקיות הציבוריות, ונפתחים רק למנהלת (services/ticketFiles)
//   - לפונה לא נשלח מייל אישור – כך אי אפשר להשתמש בטופס כדי לשלוח מיילים לכתובות של אחרים
const crypto = require('node:crypto');
const express = require('express');
const tickets = require('../services/tickets');
const files = require('../services/ticketFiles');
const mailer = require('../services/mailer');
const rl = require('../services/rateLimit');

const router = express.Router();
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const TOKEN_MIN_MS = 3000;
const TOKEN_MAX_MS = DAY;
const LIMITS = { ipHour: [8, HOUR], ipDay: [20, DAY], email: [5, DAY] };
const GUEST_DAILY_BYTES = 200 * 1024 * 1024;
// גוף בקשה מקסימלי: הקבצים + השדות + מעטפת ה-multipart
const MAX_REQUEST = files.GUEST.files * files.GUEST.size + 256 * 1024;
const TOO_MANY = 'נשלחו יותר מדי פניות בזמן קצר. נסו שוב מאוחר יותר';

const secret = () => `contact-form|${process.env.SESSION_SECRET || 'change-me'}`;
const sign = (data) => crypto.createHmac('sha256', secret()).update(data).digest('base64url');

// טוקן: <זמן>.<אקראי>.<חתימה>
function issueToken() {
  const data = `${Date.now()}.${crypto.randomBytes(12).toString('base64url')}`;
  return `${data}.${sign(data)}`;
}

// טוקנים שכבר שימשו לשליחה (עד שהם פגים ממילא)
const used = new Map();
setInterval(() => {
  const now = Date.now();
  for (const [nonce, exp] of used) if (exp < now) used.delete(nonce);
}, HOUR).unref();

// מחזיר הודעת שגיאה, או '' כשהטוקן תקין. retry – הטוקן עצמו לא תקף (פג / כבר שימש): הדף מבקש טוקן חדש
function checkToken(token) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3) return 'הטופס חודש. לחצו שוב על "שליחת הפנייה"';
  const [ts, nonce, sig] = parts;
  const got = Buffer.from(sig);
  const want = Buffer.from(sign(`${ts}.${nonce}`));
  if (got.length !== want.length || !crypto.timingSafeEqual(got, want)) return 'הטופס חודש. לחצו שוב על "שליחת הפנייה"';
  const age = Date.now() - Number(ts);
  if (!(age >= TOKEN_MIN_MS)) return 'רגע, הטופס נשלח מהר מדי. נסו שוב בעוד כמה שניות';
  if (age > TOKEN_MAX_MS) return 'הטופס היה פתוח זמן רב מדי וחודש. לחצו שוב על "שליחת הפנייה"';
  if (used.has(nonce)) return 'הטופס חודש. לחצו שוב על "שליחת הפנייה"';
  return '';
}

// clientCode – נשלח לדף כ-code (token = לבקש טוקן חדש ולשלוח שוב)
const fail = (status, message, clientCode = '') => Object.assign(new Error(message), { status, clientCode });

router.get('/', (req, res) => {
  res.set('Cache-Control', 'no-store').json({
    token: issueToken(),
    topics: tickets.GUEST_TOPICS.map((id) => ({ id, label: tickets.TOPICS[id] })),
    max_files: files.GUEST.files,
    max_size: files.GUEST.size,
  });
});

router.post('/', async (req, res) => {
  try {
    const length = Number(req.headers['content-length'] || 0);
    if (length > MAX_REQUEST) throw fail(413, 'הקבצים גדולים מדי (עד 3 קבצים של עד 5MB)');
    const ip = String(req.ip || req.socket?.remoteAddress || '');
    // כל ניסיון נספר (גם כזה שנכשל) – כדי שאי אפשר יהיה להציף את השרת בבקשות שגויות
    if (!rl.hit('contact-ip-hour', ip, ...LIMITS.ipHour) || !rl.hit('contact-ip-day', ip, ...LIMITS.ipDay)) throw fail(429, TOO_MANY);

    const upload = await files.parseGuest(req, res);
    const b = req.body || {};
    // שדה המלכודת מולא – רובוט. תשובה רגילה, בלי לשמור ובלי מייל
    if (String(b.website || '').trim()) return res.status(201).json({ ok: true });

    const tokenError = checkToken(b.token);
    if (tokenError) throw fail(400, tokenError, /מהר מדי/.test(tokenError) ? '' : 'token');
    const email = String(b.email || '').trim().toLowerCase();
    if (email && rl.blocked('contact-email', email, ...LIMITS.email)) throw fail(429, TOO_MANY);

    files.validateGuest(upload);
    const incoming = upload.reduce((sum, f) => sum + f.size, 0);
    if (incoming && tickets.guestBytesToday() + incoming > GUEST_DAILY_BYTES) {
      throw fail(429, 'כרגע אי אפשר לצרף קבצים. אפשר לשלוח את הפנייה בלי הקבצים, ונבקש אותם במענה');
    }

    const { ticket, messageId, body } = tickets.createGuest(b, upload);
    used.set(String(b.token).split('.')[1], Date.now() + TOKEN_MAX_MS);
    rl.hit('contact-email', email, ...LIMITS.email);
    // מייל לכתובת הפניות. כישלון בשליחה לא מבטל את הפנייה – היא כבר שמורה, ומופיעה בניהול הפניות
    const r = await mailer.sendTicketToAdmin(ticket, body, { isNew: true, messageId });
    if (r.ok) tickets.markEmailed(messageId);
    else tickets.markEmailFailed(messageId);
    res.status(201).json({ ok: true });
  } catch (err) {
    if (!err.status) console.error('contact', err);
    if (!res.headersSent) {
      res.status(err.status || 500).json({ error: err.status ? err.message : 'שגיאה בשרת. נסו שוב בעוד רגע', ...(err.clientCode ? { code: err.clientCode } : {}) });
    }
  }
});

module.exports = router;
