// מפתח החתימה של עוגיות הכניסה כש-SESSION_SECRET לא הוגדר בייצור: נוצר פעם אחת ונשמר ליד מסד הנתונים (לא ציבורי)
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { DATA_DIR } = require('../db');

const FILE = path.join(DATA_DIR, 'session-secret');

function load() {
  try {
    const saved = fs.readFileSync(FILE, 'utf8').trim();
    if (saved.length >= 32) return saved;
  } catch { /* עוד לא נוצר */ }
  const secret = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(FILE, secret, { mode: 0o600 });
  return secret;
}

module.exports = { load };
