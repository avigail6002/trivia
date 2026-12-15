// ניהול מאגר השאלות: רשימה, הוספה, עריכה, מחיקה וייבוא מאקסל / CSV
// סוגים (SPEC-v3 סעיף 14.1): choice (אמריקאית מדורגת), number (מספרית), poll (סקר + הערכה), boom (בום).
// שדה מוקשים ושאלות קבוצתיות (team_number / team_word) – רק בטופס, לא בייבוא מקובץ
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { sniffMedia, readHead } = require('../services/mediaType');
const express = require('express');
const multer = require('multer');
const { db, MEDIA_DIR } = require('../db');
const Q = require('../services/questions');
const archive = require('../services/archive');
const sheet = require('../services/sheet');
const sheetUpload = require('../services/sheetUpload');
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

// עמודות הקובץ (אקסל / CSV): שאלה, סוג, קטגוריה, זמן מענה, ערך אמת/מספר בום, יחידה, סולם, גבול טעות,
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
  const { show_sec, options_sec, boom_show_sec } = require('../services/questionFlow').get();
  res.json({ show_sec, options_sec, boom_show_sec });
});

router.get('/categories', (req, res) => {
  const owner = scopeOwner(req);
  const rows = owner != null
    ? db.prepare(`SELECT DISTINCT category FROM questions WHERE category <> '' AND owner_id = ? ORDER BY category`).all(owner)
    : db.prepare(`SELECT DISTINCT category FROM questions WHERE category <> '' ORDER BY category`).all();
  res.json(rows.map((r) => r.category));
});

// שורות הדוגמה שבתבניות
const pad = (arr) => [...arr, ...Array(TEMPLATE_HEADER.length - arr.length).fill('')];
const EXAMPLES = [
  pad(['כמה שנים הלכו בני ישראל במדבר?', 'אמריקאית', 'תנ"ך', '15', '', '', '', '', '', '',
    '40', '100', '39', '80', '50', '40', '20', '10']),
  pad(['כמה פסוקים יש בתורה?', 'מספרית', 'תנ"ך', '15', '5845', 'פסוקים', 'percent', '100']),
  pad(['מה גובה הר החרמון?', 'מספרית', 'גאוגרפיה', '15', '2814', 'מטרים', 'linear', '1000']),
  pad(['איזה מאכל שבת הכי טעים?', 'סקר', 'סקרים', '15', '', '', '', '', '1', '',
    'חמין', '', 'קוגל', '', 'דגים', '', 'סלטים', '']),
  pad(['המערכת בחרה מספר ראשוני בן ארבע ספרות – מצאו אותו', 'בום', 'בום', '', '', '', '', '', '', 'כן']),
];

// תבנית CSV להורדה (עם BOM כדי ש-Excel יציג עברית נכון)
router.get('/template.csv', (req, res) => {
  const toLine = (arr) => arr.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="trivia-template.csv"');
  res.send('﻿' + [TEMPLATE_HEADER, ...EXAMPLES].map(toLine).join('\r\n') + '\r\n');
});

// תבנית אקסל: אותן עמודות ואותן דוגמאות, עם רשימות נפתחות
router.get('/template.xlsx', (req, res) => {
  const cell = (v) => (/^\d+$/.test(v) ? Number(v) : v);
  sheet.sendXlsx(res, 'trivia-template.xlsx', sheet.writeXlsx({ sheets: [{
    name: 'שאלות',
    rows: [TEMPLATE_HEADER, ...EXAMPLES.map((row) => row.map(cell))],
    widths: TEMPLATE_HEADER.map((h, i) => (i === 0 ? 52 : i >= FIXED.length && h.startsWith('תשובה') ? 18 : Math.max(11, Math.ceil(h.length * 1.2)))),
    validations: [
      { col: 1, list: ['אמריקאית', 'מספרית', 'סקר', 'בום'] },
      { col: 6, list: Q.SCALES },
      { col: 8, list: Array.from({ length: Q.MAX_OPTIONS }, (_, n) => n + 1) },
      { col: 9, list: ['כן', 'לא'] },
    ],
  }] }));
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
  // מחיקה = העברה לארכיון של המנהלת (services/archive.js) – משם אפשר לשחזר או למחוק לצמיתות
  const q = db.prepare('SELECT owner_id FROM questions WHERE id = ?').get(id);
  const mine = q && q.owner_id === req.account.id;
  const archiveId = archive.move('question', id, { reason: isAdmin(req) && !mine ? 'admin' : 'customer', by: req.account });
  if (!archiveId) return res.status(404).json({ error: 'השאלה לא נמצאה' });
  res.json({ ok: true });
});

function parseType(v) {
  const s = clean(v).toLowerCase().replace(/[\s\-–_"']/g, '');
  if (['', 'אמריקאית', 'אמריקאי', 'choice', 'scored', 'חםקר', 'חםוקר', 'רגיל', 'רגילה'].includes(s)) return 'choice';
  if (['מספרית', 'מספר', 'מספרי', 'number', 'numeric'].includes(s)) return 'number';
  if (['סקר', 'poll'].includes(s)) return 'poll';
  if (['בום', 'boom'].includes(s)) return 'boom';
  if (['שדהמוקשים', 'מוקשים', 'mines'].includes(s)) return 'mines';
  if (['מספרקבוצתי', 'teamnumber'].includes(s)) return 'team_number';
  if (['מילהקבוצתית', 'teamword'].includes(s)) return 'team_word';
  return s; // יידחה בבדיקת התקינות
}

// שורה בקובץ → קלט לשאלה. legacy = תבנית v2 (שאלה, סוג, קטגוריה, זמן, ואז זוגות תשובה/אחוז)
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

// מילות כותרת: תא שכל תוכנו הוא שם של עמודה (בלי ההסבר שבסוגריים)
const HEADER_WORDS = new Set(['שאלה', 'השאלה', 'נוסח השאלה', 'סוג', 'סוג השאלה', 'סוג שאלה', 'קטגוריה', 'זמן', 'זמן מענה',
  'ערך אמת', 'יחידה', 'סולם', 'גבול טעות', 'שואלים על', 'שואלים על תשובה', 'ראשוני', 'question', 'text', 'type', 'category']);
const isHeaderWord = (c) => {
  const s = clean(c).replace(/\(.*$/, '').trim().toLowerCase();
  return HEADER_WORDS.has(s) || /^(תשובה|אחוז) ?\d$/.test(s);
};

// שורה 1 בקובץ היא הכותרות, ולכן לא נקלטת ולא נספרת כשגיאה – גם אם הכותרות נהרסו ("????").
// רק אם היא שאלה תקינה לגמרי בלי שום מילת כותרת, הקובץ הוא בלי כותרות והיא נקלטת כמו כולן.
// legacy – תבנית ישנה (v2): יש כותרות מוכרות, ואין בהן "יחידה"
function splitHeader(rows) {
  const cells = rows.length ? rows[0].cells : [];
  const header = isHeaderWord(cells[0]) || cells.filter(isHeaderWord).length > 1 || Q.validate(rowToInput(cells, false)).errors.length > 0;
  if (!header) return { data: rows, legacy: false };
  const known = clean(cells[0]) === 'שאלה' || cells.filter((c) => /אחוז|תשובה \d/.test(c)).length > 1;
  return { data: rows.slice(1), legacy: known && !cells.some((c) => /יחידה/.test(c)) };
}

router.post('/import', sheetUpload, (req, res) => {
  let rows;
  try {
    rows = sheet.readRows(req.file.buffer);
  } catch (err) {
    if (!err.status) console.error(err);
    return res.status(err.status || 500).json({ error: err.status ? err.message : 'שגיאה בשרת' });
  }
  const { data, legacy } = splitHeader(rows);

  const exists = db.prepare('SELECT 1 FROM questions WHERE text = ? AND owner_id = ?');
  const result = { inserted: 0, duplicates: 0, errors: [] };

  db.exec('BEGIN');
  try {
    for (const { line, cells } of data) {
      const input = rowToInput(cells, legacy);
      // 9 משבצות לא נכנסות בתבנית הקובץ – "שדה מוקשים" מוסיפים רק בטופס
      if (input.type === 'mines') { result.errors.push({ line, message: 'שאלות "שדה מוקשים" מוסיפים דרך הטופס במאגר השאלות – לא בייבוא מקובץ' }); continue; }
      // שאלות קבוצתיות (אש נגד קרח) – גם הן רק בטופס
      if (Q.TEAM_TYPES.includes(input.type)) { result.errors.push({ line, message: 'שאלות קבוצתיות מוסיפים דרך הטופס במאגר השאלות – לא בייבוא מקובץ' }); continue; }
      const { q, errors } = Q.validate(input);
      if (errors.length) { result.errors.push({ line, message: errors.join(' · ') }); continue; }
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
