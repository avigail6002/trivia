// ניהול מאגר השאלות: רשימה, הוספה, עריכה, מחיקה וייבוא מ-CSV
// סוגים (SPEC-v3 סעיף 14.1): choice (אמריקאית מדורגת), number (מספרית), poll (סקר + הערכה), boom (בום)
const crypto = require('node:crypto');
const path = require('node:path');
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

// קובץ מדיה לשאלה (תמונה / וידאו / אודיו) – נשמר ב-data/media בשם אקראי
const MEDIA_EXT = {
  image: ['.jpg', '.jpeg', '.png', '.gif', '.webp', '.svg', '.avif'],
  video: ['.mp4', '.webm', '.mov', '.m4v', '.ogv'],
  audio: ['.mp3', '.wav', '.ogg', '.m4a', '.aac', '.oga', '.flac'],
};
const kindOfFile = (name, mime = '') => {
  const ext = path.extname(name || '').toLowerCase();
  for (const [kind, list] of Object.entries(MEDIA_EXT)) if (list.includes(ext)) return { kind, ext };
  const major = String(mime).split('/')[0];
  if (MEDIA_EXT[major]) return { kind: major, ext: ext || '.' + String(mime).split('/')[1] };
  return null;
};
const mediaUpload = multer({
  storage: multer.diskStorage({
    destination: MEDIA_DIR,
    filename: (req, file, cb) => {
      const k = kindOfFile(file.originalname, file.mimetype);
      cb(null, crypto.randomBytes(12).toString('hex') + (k ? k.ext.replace(/[^.a-z0-9]/g, '') : '.bin'));
    },
  }),
  limits: { fileSize: 500 * 1024 * 1024 },
  fileFilter: (req, file, cb) => cb(null, Boolean(kindOfFile(file.originalname, file.mimetype))),
});

router.post('/media', (req, res) => {
  mediaUpload.single('file')(req, res, (err) => {
    if (err) {
      const big = err.code === 'LIMIT_FILE_SIZE';
      return res.status(400).json({ error: big ? 'הקובץ גדול מדי (עד 500MB)' : 'העלאת הקובץ נכשלה' });
    }
    if (!req.file) return res.status(400).json({ error: 'יש לבחור קובץ תמונה, וידאו או אודיו' });
    const k = kindOfFile(req.file.originalname, req.file.mimetype);
    res.json({ file: req.file.filename, kind: k.kind, url: '/media/' + req.file.filename, name: req.file.originalname });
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
// רק השדות שנשלחו משתנים. זמן מענה לא חל על שאלות בום (אין להן זמן כולל); media_sec – רק לתמונות
router.post('/bulk', (req, res) => {
  const ids = [...new Set((Array.isArray(req.body?.ids) ? req.body.ids : []).map(Number).filter((n) => Number.isInteger(n) && n > 0))];
  const set = req.body?.set || {};
  if (!ids.length) return res.status(400).json({ error: 'לא נבחרו שאלות' });
  const has = (k) => set[k] !== undefined && set[k] !== null && set[k] !== '';
  const errors = [];
  if (has('time_limit_sec')) {
    const t = Number(set.time_limit_sec);
    if (!Number.isInteger(t) || t < 5 || t > 120) errors.push('זמן המענה חייב להיות בין 5 ל-120 שניות');
  }
  if (has('difficulty') && ![1, 2, 3].includes(Number(set.difficulty))) errors.push('רמת הקושי חייבת להיות 1, 2 או 3');
  if (has('media_sec')) {
    const m = Number(set.media_sec);
    if (!Number.isInteger(m) || m < 0 || m > 120) errors.push('זמן הצגת התמונה חייב להיות בין 0 ל-120 שניות');
  }
  if (set.category !== undefined && set.category !== null && clean(set.category).length > 60) errors.push('שם הקטגוריה ארוך מדי');
  const fields = ['time_limit_sec', 'difficulty', 'media_sec'].filter(has);
  if (set.category !== undefined && set.category !== null) fields.push('category');
  if (errors.length) return res.status(400).json({ error: errors.join(' · ') });
  if (!fields.length) return res.status(400).json({ error: 'לא נבחר מה לשנות' });

  let changed = 0;
  let skippedBoom = 0;
  db.exec('BEGIN');
  try {
    for (const id of ids) {
      if (!canEdit(req, id)) continue;
      const q = Q.getQuestion(id);
      if (!q) continue;
      const next = { ...q, media: q.media };
      if (has('time_limit_sec')) {
        if (q.type === 'boom') skippedBoom++;
        else next.time_limit_sec = Number(set.time_limit_sec);
      }
      if (has('difficulty')) next.difficulty = Number(set.difficulty);
      if (set.category !== undefined && set.category !== null) next.category = clean(set.category);
      if (has('media_sec')) {
        next.media = q.media.map((m) => (m.kind === 'image' ? { ...m, sec: Number(set.media_sec) } : m));
      }
      Q.updateQuestion(id, next);
      changed++;
    }
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    console.error(e);
    return res.status(500).json({ error: 'שגיאה בעדכון השאלות. לא נשמר דבר.' });
  }
  res.json({ changed, skipped_boom: skippedBoom });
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
