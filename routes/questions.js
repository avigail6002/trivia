// ניהול מאגר השאלות: רשימה, הוספה, עריכה, מחיקה וייבוא מ-CSV
// סוגים (SPEC-v3 סעיף 14.1): choice (אמריקאית מדורגת), number (מספרית), poll (סקר + הערכה), boom (בום)
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { sniffMedia, readHead } = require('../services/mediaType');
const express = require('express');
const multer = require('multer');
const { parse } = require('csv-parse/sync');
const { db, MEDIA_DIR } = require('../db');
const Q = require('../services/questions');
const { isAdmin } = require('../middleware/auth');

const router = express.Router();

// המאגר שמוצג: של החשבון. מנהלת: ?owner=all (כל המאגרים) או ?owner=<מזהה חשבון>. null = ללא סינון
function scopeOwner(req) {
  if (!isAdmin(req)) return req.account.id;
  const o = String(req.query.owner || '');
  if (o === 'all') return null;
  return /^\d+$/.test(o) ? Number(o) : req.account.id;
}
// שאלה שהחשבון רשאי לשנות (מנהלת – כל שאלה)
const canEdit = (req, id) => {
  const owner = Q.ownerOf(id);
  return owner !== undefined && (isAdmin(req) || owner === req.account.id);
};
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });

// קובץ מדיה לשאלה (תמונה / וידאו / אודיו) – נשמר ב-data/media בשם אקראי.
// אבטחה: הסוג והסיומת נקבעים לפי תוכן הקובץ בלבד (services/mediaType), לא לפי השם או הסוג שהדפדפן הצהיר.
// HTML / SVG / כל קובץ שאינו מדיה אמיתית – נדחה. הקובץ נכתב קודם לתיקייה זמנית שאינה מוגשת לציבור,
// ועובר לתיקיית המדיה רק אחרי הבדיקה
const MEDIA_TMP = path.join(MEDIA_DIR, '..', 'media-tmp');
fs.mkdirSync(MEDIA_TMP, { recursive: true });
const mediaUpload = multer({
  storage: multer.diskStorage({
    destination: MEDIA_TMP,
    filename: (req, file, cb) => cb(null, crypto.randomBytes(12).toString('hex') + '.part'),
  }),
  limits: { fileSize: 500 * 1024 * 1024, files: 1 },
});
const removeQuiet = (file) => { try { fs.rmSync(file, { force: true }); } catch { /* כבר נמחק */ } };

router.post('/media', (req, res) => {
  mediaUpload.single('file')(req, res, (err) => {
    if (err) {
      if (req.file) removeQuiet(req.file.path);
      const big = err.code === 'LIMIT_FILE_SIZE';
      return res.status(400).json({ error: big ? 'הקובץ גדול מדי (עד 500MB)' : 'העלאת הקובץ נכשלה' });
    }
    if (!req.file) return res.status(400).json({ error: 'יש לבחור קובץ תמונה, וידאו או אודיו' });
    const tmp = req.file.path;
    let k = null;
    try { k = sniffMedia(readHead(tmp), String(req.file.mimetype).split('/')[0]); } catch { k = null; }
    if (!k) {
      removeQuiet(tmp);
      return res.status(400).json({ error: 'הקובץ אינו תמונה, וידאו או אודיו בפורמט נתמך (JPG, PNG, GIF, WEBP, MP4, WEBM, MOV, MP3, WAV, OGG, M4A)' });
    }
    const name = crypto.randomBytes(12).toString('hex') + k.ext;
    try {
      fs.renameSync(tmp, path.join(MEDIA_DIR, name));
    } catch (e) {
      removeQuiet(tmp);
      console.error('media move', e);
      return res.status(500).json({ error: 'שמירת הקובץ נכשלה' });
    }
    res.json({ file: name, kind: k.kind, url: '/media/' + name, name: req.file.originalname });
  });
});
const { clean } = Q;

// עמודות ה-CSV: שאלה, סוג, קטגוריה, זמן מענה, ערך אמת/מספר בום, יחידה, סולם, גבול טעות,
// שואלים על תשובה (סקר), ראשוני (בום), ואז זוגות תשובה/אחוז עד 4
const FIXED = ['שאלה', 'סוג (אמריקאית/מספרית/סקר/בום)', 'קטגוריה', 'זמן מענה',
  'ערך אמת / מספר בום', 'יחידה', 'סולם (percent/log/linear)', 'גבול טעות', 'שואלים על תשובה (סקר)', 'ראשוני (בום)'];
const TEMPLATE_HEADER = [...FIXED];
for (let n = 1; n <= Q.MAX_OPTIONS; n++) TEMPLATE_HEADER.push(`תשובה ${n}`, `אחוז ${n}`);

// רשימת שאלות עם חיפוש וסינון
router.get('/', (req, res) => {
  const where = [];
  const params = [];
  const owner = scopeOwner(req);
  if (owner != null) { where.push('owner_id = ?'); params.push(owner); }
  const search = clean(req.query.q);
  if (search) {
    where.push('(text LIKE ? OR options LIKE ? OR category LIKE ?)');
    params.push(`%${search}%`, `%${search}%`, `%${search}%`);
  }
  if (clean(req.query.category)) { where.push('category = ?'); params.push(clean(req.query.category)); }
  if (clean(req.query.type)) { where.push('type = ?'); params.push(clean(req.query.type)); }
  if (clean(req.query.difficulty)) { where.push('difficulty = ?'); params.push(Number(req.query.difficulty)); }
  const sql = `SELECT * FROM questions ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY id`;
  const { total } = owner != null
    ? db.prepare('SELECT COUNT(*) AS total FROM questions WHERE owner_id = ?').get(owner)
    : db.prepare('SELECT COUNT(*) AS total FROM questions').get();
  res.json({ total, items: db.prepare(sql).all(...params).map(Q.toQuestion) });
});

// זמני ברירת המחדל של הצגת השאלה והאפשרויות (לטופס השאלה ולעורך המשחק)
router.get('/timing', (req, res) => {
  const { show_sec, options_sec } = require('../services/questionFlow').get();
  res.json({ show_sec, options_sec });
});

router.get('/categories', (req, res) => {
  const owner = scopeOwner(req);
  const rows = owner != null
    ? db.prepare(`SELECT DISTINCT category FROM questions WHERE category <> '' AND owner_id = ? ORDER BY category`).all(owner)
    : db.prepare(`SELECT DISTINCT category FROM questions WHERE category <> '' ORDER BY category`).all();
  res.json(rows.map((r) => r.category));
});

// תבנית CSV להורדה (עם BOM כדי ש-Excel יציג עברית נכון)
router.get('/template.csv', (req, res) => {
  const pad = (arr) => [...arr, ...Array(TEMPLATE_HEADER.length - arr.length).fill('')];
  const examples = [
    pad(['כמה שנים הלכו בני ישראל במדבר?', 'אמריקאית', 'תנ"ך', '15', '', '', '', '', '', '',
      '40', '100', '39', '80', '50', '40', '20', '10']),
    pad(['כמה פסוקים יש בתורה?', 'מספרית', 'תנ"ך', '15', '5845', 'פסוקים', 'percent', '100']),
    pad(['מה גובה הר החרמון?', 'מספרית', 'גאוגרפיה', '15', '2814', 'מטרים', 'linear', '1000']),
    pad(['איזה מאכל שבת הכי טעים?', 'סקר', 'סקרים', '15', '', '', '', '', '1', '',
      'חמין', '', 'קוגל', '', 'דגים', '', 'סלטים', '']),
    pad(['המערכת בחרה מספר ראשוני בן ארבע ספרות – מצאו אותו', 'בום', 'בום', '', '', '', '', '', '', 'כן']),
  ];
  const toLine = (arr) => arr.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="trivia-template.csv"');
  res.send('﻿' + [TEMPLATE_HEADER, ...examples].map(toLine).join('\r\n') + '\r\n');
});

router.post('/', (req, res) => {
  const { q, errors } = Q.validate(req.body || {});
  if (errors.length) return res.status(400).json({ error: errors.join(' · ') });
  const id = Q.insertQuestion(q, req.account.id);
  res.status(201).json(Q.getQuestion(id));
});

// עדכון מרוכז של כמה שאלות: {ids: [...], set: {time_limit_sec?, difficulty?, category?, media_sec?}}
// רק השדות שנשלחו משתנים (services/questions.js – bulkUpdate). שאלה של חשבון אחר – מדלגים
router.post('/bulk', (req, res) => {
  try {
    res.json(Q.bulkUpdate(req.body?.ids, req.body?.set, {
      load: (id) => (canEdit(req, id) ? Q.getQuestion(id) : null),
      save: (id, q) => Q.updateQuestion(id, q),
    }));
  } catch (err) {
    if (!err.status) console.error(err);
    res.status(err.status || 500).json({ error: err.status ? err.message : 'שגיאה בעדכון השאלות. לא נשמר דבר.' });
  }
});

router.put('/:id', (req, res) => {
  const id = Number(req.params.id);
  const { q, errors } = Q.validate(req.body || {});
  if (!canEdit(req, id)) return res.status(404).json({ error: 'השאלה לא נמצאה' });
  if (errors.length) return res.status(400).json({ error: errors.join(' · ') });
  const old = Q.getQuestion(id);
  if (!old) return res.status(404).json({ error: 'השאלה לא נמצאה' });
  // שאלה שכבר נענתה: אי אפשר לשנות סוג או מספר תשובות (זה ישבש תוצאות של משחקים קודמים)
  const { used } = db.prepare('SELECT COUNT(*) AS used FROM answers WHERE question_id = ?').get(id);
  if (used && (old.type !== q.type || old.options.length !== q.options.length)) {
    return res.status(409).json({ error: 'השאלה כבר נענתה במשחק, ולכן אי אפשר לשנות את הסוג או את מספר התשובות' });
  }
  Q.updateQuestion(id, q);
  res.json(Q.getQuestion(id));
});

router.delete('/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!canEdit(req, id)) return res.status(404).json({ error: 'השאלה לא נמצאה' });
  // שאלה שכבר נענתה במשחק לא נמחקת, כדי לא לשנות ניקוד של משחקים קודמים
  const { used } = db.prepare('SELECT COUNT(*) AS used FROM answers WHERE question_id = ?').get(id);
  if (used) return res.status(409).json({ error: 'השאלה כבר נענתה במשחק ולכן אי אפשר למחוק אותה' });
  const r = db.prepare('DELETE FROM questions WHERE id = ?').run(id);
  if (!r.changes) return res.status(404).json({ error: 'השאלה לא נמצאה' });
  res.json({ ok: true });
});

// פענוח הקובץ: UTF-8, ואם לא תקין – קידוד עברית ישן של Excel (windows-1255)
function decode(buffer) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    return new TextDecoder('windows-1255').decode(buffer);
  }
}

function parseType(v) {
  const s = clean(v).toLowerCase().replace(/[\s\-–_"']/g, '');
  if (['', 'אמריקאית', 'אמריקאי', 'choice', 'scored', 'חםקר', 'חםוקר', 'רגיל', 'רגילה'].includes(s)) return 'choice';
  if (['מספרית', 'מספר', 'מספרי', 'number', 'numeric'].includes(s)) return 'number';
  if (['סקר', 'poll'].includes(s)) return 'poll';
  if (['בום', 'boom'].includes(s)) return 'boom';
  return s; // יידחה בבדיקת התקינות
}

// שורת CSV → קלט לשאלה. legacy = תבנית v2 (שאלה, סוג, קטגוריה, זמן, ואז זוגות תשובה/אחוז)
function rowToInput(row, legacy) {
  const optStart = legacy ? 4 : FIXED.length;
  const options = [];
  for (let n = 0; n < (legacy ? 6 : Q.MAX_OPTIONS); n++) {
    const text = clean(row[optStart + n * 2]);
    if (text) options.push({ text, percent: row[optStart + 1 + n * 2] });
  }
  const input = { text: row[0], type: parseType(row[1]), category: row[2], time_limit_sec: row[3], options };
  if (!legacy) {
    const value = row[4];
    if (input.type === 'boom') input.target = value;
    else input.answer_value = value;
    input.unit = row[5];
    input.scale = clean(row[6]).toLowerCase();
    input.tolerance = row[7];
    input.ask_option = row[8];
    input.target_prime = row[9];
  }
  return input;
}

router.post('/import', upload.single('file'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'לא נבחר קובץ' });
  const text = decode(req.file.buffer).replace(/^﻿/, '');
  const firstLine = text.split(/\r?\n/, 1)[0];
  const delimiter = [',', ';', '\t'].reduce((best, d) =>
    firstLine.split(d).length > firstLine.split(best).length ? d : best, ',');

  let rows;
  try {
    rows = parse(text, { delimiter, skip_empty_lines: true, relax_column_count: true, relax_quotes: true, trim: true });
  } catch (e) {
    return res.status(400).json({ error: 'לא ניתן לקרוא את הקובץ. ודאי שזה קובץ CSV תקין.' });
  }

  // שורת כותרת מזוהה לפי המילים "שאלה" / "אחוז". כותרת בלי "יחידה" = תבנית ישנה (v2)
  let start = 0;
  let legacy = false;
  if (rows.length && (clean(rows[0][0]) === 'שאלה' || rows[0].some((c) => /אחוז|תשובה 1/.test(String(c))))) {
    start = 1;
    legacy = !rows[0].some((c) => /יחידה/.test(String(c)));
  }

  const exists = db.prepare('SELECT 1 FROM questions WHERE text = ? AND owner_id = ?');
  const result = { inserted: 0, duplicates: 0, errors: [] };

  db.exec('BEGIN');
  try {
    for (let i = start; i < rows.length; i++) {
      if (rows[i].every((c) => clean(c) === '')) continue;
      const { q, errors } = Q.validate(rowToInput(rows[i], legacy));
      if (errors.length) { result.errors.push({ line: i + 1, message: errors.join(' · ') }); continue; }
      if (exists.get(q.text, req.account.id)) { result.duplicates++; continue; }
      Q.insertQuestion(q, req.account.id);
      result.inserted++;
    }
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    console.error(e);
    return res.status(500).json({ error: 'שגיאה בשמירת השאלות. לא נשמר דבר.' });
  }
  res.json(result);
});

module.exports = router;
