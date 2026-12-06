// התחברות והתנתקות של המנהלת (סיסמה אחת מתוך .env)
const express = require('express');
const crypto = require('node:crypto');

const router = express.Router();

// השוואה בזמן קבוע, כדי שאי אפשר יהיה לנחש את הסיסמה לפי זמן התגובה
function safeEqual(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

router.post('/login', (req, res) => {
  const expected = process.env.ADMIN_PASSWORD;
  if (!expected) return res.status(500).json({ error: 'לא הוגדרה סיסמת מנהל בקובץ ‎.env' });
  const given = (req.body && req.body.password) || '';
  if (!safeEqual(given, expected)) return res.status(401).json({ error: 'הסיסמה שגויה' });
  req.session.regenerate((err) => {
    if (err) return res.status(500).json({ error: 'שגיאה בהתחברות' });
    req.session.admin = true;
    res.json({ ok: true });
  });
});

router.post('/logout', (req, res) => {
  req.session.destroy(() => res.json({ ok: true }));
});

router.get('/me', (req, res) => {
  res.json({ admin: Boolean(req.session && req.session.admin) });
});

module.exports = router;
