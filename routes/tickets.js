// פניות של הלקוח (צור קשר): הרשימה שלו, פנייה חדשה, צפייה בהתכתבות והוספת הודעה.
// כל הודעה נשלחת במייל למנהלת. פנייה של חשבון אחר – 404
const express = require('express');
const tickets = require('../services/tickets');
const files = require('../services/ticketFiles');
const mailer = require('../services/mailer');
const rl = require('../services/rateLimit');
const { isAdmin } = require('../middleware/auth');

const router = express.Router();
const HOUR = 60 * 60 * 1000;
const LIMITS = { create: [10, HOUR], message: [40, HOUR] };
const TOO_MANY = 'נשלחו יותר מדי הודעות בזמן קצר. נסו שוב מאוחר יותר';

const handle = (fn) => async (req, res) => {
  try {
    const out = await fn(req, res);
    if (!res.headersSent) res.json(out ?? { ok: true });
  } catch (err) {
    if (!err.status) console.error(err);
    res.status(err.status || 500).json({ error: err.status ? err.message : 'שגיאה בשרת' });
  }
};

const own = (req) => {
  const t = tickets.get(req.params.id);
  if (!t || t.account_id !== req.account.id) throw new tickets.TicketError('הפנייה לא נמצאה', 404);
  return t;
};

// שליחת המייל למנהלת. כישלון בשליחה לא מבטל את ההודעה – היא כבר שמורה באתר
async function notifyAdmin(ticket, messageId, body, isNew) {
  const r = await mailer.sendTicketToAdmin(ticket, body, { isNew, messageId });
  if (r.ok) tickets.markEmailed(messageId);
  else tickets.markEmailFailed(messageId);
}

router.get('/', handle((req) => tickets.forAccount(req.account.id)));

// מונה לתפריט: לקוח – מענים שלא נקראו; מנהלת – פניות שממתינות למענה
router.get('/badge', handle((req) => (isAdmin(req)
  ? { unread: 0, waiting: tickets.counts().waiting }
  : { unread: tickets.unreadFor(req.account.id), waiting: 0 })));

// פנייה חדשה: JSON, או multipart עם קבצים (files). בקשת רכישה בהעברה: product_id + players
router.post('/', handle(async (req, res) => {
  if (!rl.hit('ticket-create', req.account.id, ...LIMITS.create)) throw new tickets.TicketError(TOO_MANY, 429);
  const upload = await files.parse(req, res);
  files.checkQuota(req.account.id, upload);
  const { ticket, messageId, body } = tickets.create(req.account.id, req.body || {}, upload);
  await notifyAdmin(ticket, messageId, body, true);
  res.status(201);
  return { ticket };
}));

router.get('/:id', handle((req) => {
  const t = own(req);
  tickets.markRead(t.id, 'customer');
  return { ticket: { ...t, customer_unread: false }, messages: tickets.messages(t.id) };
}));

// קובץ מצורף: צפייה, או הורדה עם ?download=1
router.get('/:id/files/:fileId', (req, res) => {
  try {
    const t = own(req);
    files.send(res, t.id, req.params.fileId, req.query.download === '1');
  } catch (err) {
    res.status(err.status || 500).json({ error: err.status ? err.message : 'שגיאה בשרת' });
  }
});

router.post('/:id/messages', handle(async (req, res) => {
  const t = own(req);
  if (!rl.hit('ticket-message', req.account.id, ...LIMITS.message)) throw new tickets.TicketError(TOO_MANY, 429);
  const upload = await files.parse(req, res);
  files.checkQuota(req.account.id, upload);
  const { ticket, messageId, body } = tickets.customerMessage(t, req.account.id, req.body && req.body.body, upload);
  await notifyAdmin(ticket, messageId, body, false);
  return { ticket, messages: tickets.messages(t.id) };
}));

module.exports = router;
