// קבצים מצורפים לפניות (למשל צילום אסמכתא של העברה): תמונה או PDF, עד 5 קבצים של עד 8MB בהודעה, ועד 50MB ללקוח ב-24 שעות.
// נשמרים בשם אקראי ב-data/ticket-files ונגישים רק לבעל הפנייה ולמנהלת (צפייה בדפדפן או הורדה)
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const multer = require('multer');
const { db, TICKET_DIR } = require('../db');

const MAX_FILES = 5;
const MAX_SIZE = 8 * 1024 * 1024;
const TYPES = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif', 'application/pdf': '.pdf' };
const MAGIC = { '.jpg': [0xff, 0xd8, 0xff], '.png': [0x89, 0x50, 0x4e, 0x47], '.gif': [0x47, 0x49, 0x46], '.pdf': [0x25, 0x50, 0x44, 0x46] };

const httpError = (status, message) => Object.assign(new Error(message), { status });

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_SIZE, files: MAX_FILES },
  fileFilter: (req, file, cb) => {
    if (TYPES[file.mimetype]) return cb(null, true);
    cb(httpError(400, 'אפשר לצרף רק תמונות (JPG, PNG, WEBP, GIF) או קובצי PDF'));
  },
}).array('files', MAX_FILES);

// הטופס הציבורי ("צור קשר" בלי חשבון) – מגבלות קטנות יותר: 3 קבצים של עד 5MB, ומעט שדות קצרים
// (כך בקשה אחת של מי שלא מחובר לא תופסת הרבה זיכרון בשרת)
const GUEST = { files: 3, size: 5 * 1024 * 1024 };
const guestUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: GUEST.size, files: GUEST.files, fields: 12, fieldSize: 32 * 1024, parts: 20, headerPairs: 50 },
  fileFilter: (req, file, cb) => {
    if (TYPES[file.mimetype]) return cb(null, true);
    cb(httpError(400, 'אפשר לצרף רק תמונות (JPG, PNG, WEBP, GIF) או קובצי PDF'));
  },
}).array('files', GUEST.files);

// multer כ-promise. בקשת JSON רגילה עוברת בלי שינוי (req.files ריק)
const run = (mw, max, maxMb) => (req, res) => new Promise((resolve, reject) => {
  mw(req, res, (err) => {
    if (!err) return resolve(req.files || []);
    if (err.status) return reject(err);
    if (err.code === 'LIMIT_FILE_SIZE') return reject(httpError(400, `קובץ גדול מדי (עד ${maxMb}MB לקובץ)`));
    if (err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE') return reject(httpError(400, `אפשר לצרף עד ${max} קבצים בהודעה`));
    if (err.code === 'LIMIT_FIELD_VALUE' || err.code === 'LIMIT_FIELD_COUNT' || err.code === 'LIMIT_PART_COUNT') return reject(httpError(400, 'הטופס ארוך מדי'));
    reject(httpError(400, 'העלאת הקבצים נכשלה'));
  });
});
const parse = run(upload, MAX_FILES, 8);
const parseGuest = run(guestUpload, GUEST.files, 5);

// בדיקת תוכן הקובץ (לא רק הסוג שהדפדפן הצהיר)
function checkContent(file) {
  const ext = TYPES[file.mimetype];
  const magic = MAGIC[ext];
  const ok = magic ? magic.every((b, i) => file.buffer[i] === b) : file.buffer.subarray(8, 12).toString('latin1') === 'WEBP';
  if (!ok) throw httpError(400, `הקובץ "${displayName(file)}" אינו תמונה או PDF תקינים`);
  return ext;
}

// דפדפנים שולחים שם קובץ ב-UTF-8 ו-multer מפענח אותו כ-latin1 – מחזירים לעברית
function displayName(file) {
  const raw = String(file.originalname || '');
  const utf = Buffer.from(raw, 'latin1').toString('utf8');
  const name = utf.includes('�') ? raw : utf;
  return name.replace(/[\u0000-\u001f\\/]/g, '_').slice(-120) || 'file';
}

// בדיקה לפני שמירה – כדי שקובץ פגום לא ישאיר הודעה בלי הקבצים שלה
const validate = (files) => files.forEach(checkContent);

// PDF "פעיל": קוד JavaScript, פעולת הפעלה (Launch), קבצים מוטמעים או מדיה מוטמעת. במסמך שנשלח ב"צור קשר" (צילום, אישור,
// מכתב) אין בהם צורך, והם הדרך הנפוצה להחביא בו תוכן זדוני – ולכן קובץ כזה מהטופס הציבורי נדחה.
// בודקים גם את התוכן הדחוס (FlateDecode – שם בדרך כלל מסתתרים האובייקטים), עם תקרה לגודל הפריסה (נגד "פצצת ZIP"),
// ואחרי פענוח שמות שנכתבו בקוד hex (‎/J#61vaScript = ‎/JavaScript)
const PDF_ACTIVE = /\/(JavaScript|JS|Launch|EmbeddedFiles?|RichMedia)(?![A-Za-z0-9])/;
const PDF_MAX_INFLATE = 40 * 1024 * 1024;
const pdfNames = (s) => s.replace(/#([0-9a-fA-F]{2})/g, (m, h) => String.fromCharCode(parseInt(h, 16)));
function pdfIsActive(buf) {
  const raw = buf.toString('latin1');
  if (PDF_ACTIVE.test(pdfNames(raw))) return true;
  let budget = PDF_MAX_INFLATE;
  const re = /(?<!end)stream\r?\n/g;   // תחילת זרם (ולא סוף של זרם קודם – endstream)
  let m;
  while ((m = re.exec(raw)) && budget > 0) {
    const start = m.index + m[0].length;
    const end = raw.indexOf('endstream', start);
    if (end < 0) break;
    try {
      const out = zlib.inflateSync(buf.subarray(start, end), { maxOutputLength: budget, finishFlush: zlib.constants.Z_SYNC_FLUSH });
      budget -= out.length;
      if (PDF_ACTIVE.test(pdfNames(out.toString('latin1')))) return true;
    } catch (err) {
      // זרם שאינו דחוס ב-Flate (תמונה, טקסט גלוי) – כבר נבדק בתוכן הגולמי. פריסה שעברה את התקרה – קובץ חשוד
      if (err.code === 'ERR_BUFFER_TOO_LARGE' || err.code === 'ERR_OUT_OF_RANGE') return true;
    }
    re.lastIndex = end;
  }
  return budget <= 0;
}

// בדיקה מחמירה לקבצים מהטופס הציבורי: התוכן תואם לסוג (כמו validate), ו-PDF בלי תוכן פעיל
function validateGuest(files) {
  for (const f of files) {
    if (checkContent(f) === '.pdf' && pdfIsActive(f.buffer)) {
      throw httpError(400, `הקובץ "${displayName(f)}" מכיל תוכן פעיל (קוד או קבצים מוטמעים) ולכן לא התקבל. אפשר לשלוח צילום מסך שלו במקום`);
    }
  }
}

// מכסה ללקוח: עד DAILY_QUOTA של קבצים ב-24 השעות האחרונות (בכל הפניות שלו יחד), כדי שחשבון אחד לא ימלא את הדיסק.
// המענים של המנהלת לא נספרים
const DAILY_QUOTA = 50 * 1024 * 1024;
function checkQuota(accountId, files) {
  if (!files.length) return;
  const incoming = files.reduce((sum, f) => sum + f.size, 0);
  const { used } = db.prepare(`SELECT COALESCE(SUM(f.size), 0) AS used FROM ticket_files f JOIN tickets t ON t.id = f.ticket_id
    WHERE t.account_id = ? AND f.author = 'customer' AND f.created_at >= datetime(il_now(), '-1 day')`).get(Number(accountId));
  if (used + incoming > DAILY_QUOTA) {
    throw httpError(429, 'הגעת למכסת הקבצים היומית (50MB ב-24 שעות). אפשר לשלוח את ההודעה בלי הקבצים ולצרף אותם מאוחר יותר');
  }
}

// שמירת הקבצים והרשומות (בתוך הטרנזקציה של ההודעה). מחזיר את שמות הקבצים שנכתבו – למחיקה אם הטרנזקציה נכשלה
function save(ticketId, messageId, author, files) {
  const written = [];
  const ins = db.prepare('INSERT INTO ticket_files (ticket_id, message_id, author, name, mime, size, file) VALUES (?, ?, ?, ?, ?, ?, ?)');
  for (const f of files) {
    const name = crypto.randomBytes(16).toString('hex') + checkContent(f);
    fs.writeFileSync(path.join(TICKET_DIR, name), f.buffer);
    written.push(name);
    ins.run(ticketId, messageId, author, displayName(f), f.mimetype, f.size, name);
  }
  return written;
}

const discard = (names) => names.forEach((n) => fs.rmSync(path.join(TICKET_DIR, n), { force: true }));

const toFile = (r) => ({ id: r.id, message_id: r.message_id, author: r.author, name: r.name, mime: r.mime, size: r.size, created_at: r.created_at });

const forTicket = (ticketId) => db.prepare('SELECT * FROM ticket_files WHERE ticket_id = ? ORDER BY id').all(Number(ticketId)).map(toFile);

// שליחת הקובץ: צפייה בדפדפן (inline) או הורדה (?download=1)
function send(res, ticketId, fileId, download) {
  sendRow(res, db.prepare('SELECT * FROM ticket_files WHERE id = ? AND ticket_id = ?').get(Number(fileId), Number(ticketId)), download);
}

// r – שורה של ticket_files (גם מהעותק בארכיון של פנייה שנמחקה: הקובץ נשאר בדיסק עד מחיקה לצמיתות)
function sendRow(res, r, download) {
  if (!r || !/^[a-f0-9]{32}\.(jpg|png|webp|gif|pdf)$/.test(r.file)) return res.status(404).json({ error: 'הקובץ לא נמצא' });
  const ascii = r.name.replace(/[^\x20-\x7e]/g, '_').replace(/"/g, '');
  res.set({
    'Content-Type': r.mime,
    'Content-Disposition': `${download ? 'attachment' : 'inline'}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(r.name)}`,
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'private, no-store',
  });
  // תמונה שנפתחת ישירות בדפדפן: sandbox – גם קובץ "כפול" (תמונה שמסתתר בה HTML) לא ירוץ כדף של האתר.
  // ל-PDF לא – בדפדפנים הצפייה המובנית ב-PDF לא עובדת ב-sandbox; הוא מוגש כ-application/pdf בלבד (nosniff)
  if (r.mime.startsWith('image/')) res.set('Content-Security-Policy', "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox");
  res.sendFile(path.join(TICKET_DIR, r.file), (err) => { if (err && !res.headersSent) res.status(404).json({ error: 'הקובץ לא נמצא' }); });
}

module.exports = { MAX_FILES, MAX_SIZE, DAILY_QUOTA, GUEST, parse, parseGuest, validate, validateGuest, pdfIsActive, checkQuota, save, discard, forTicket, send, sendRow, displayName };
