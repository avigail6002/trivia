// ניהול מאגר השאלות: רשימה, הוספה, עריכה, מחיקה וייבוא מאקסל / CSV
// סוגים (SPEC-v3 סעיף 14.1, docs/SPEC-modes.md): choice (אמריקאית מדורגת), number (שאלת מספר), word (שאלת מילה),
// poll (סקר + הערכה), boom (בום), mines (שדה מוקשים). כולם גם בייבוא מקובץ. סוג קבוצתי ישן (team_number / team_word,
// גם "מספר קבוצתי" / "מילה קבוצתית" בקובץ) מתקבל ומומר ל-number / word (services/questions.js – validate)
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { sniffMedia, readHead } = require('../services/mediaType');
const express = require('express');
const multer = require('multer');
const rl = require('../services/rateLimit');
const { db, MEDIA_DIR } = require('../db');
const Q = require('../services/questions');
const archive = require('../services/archive');
const dups = require('../services/duplicates');
const sheet = require('../services/sheet');
const sheetUpload = require('../services/sheetUpload');
const { isAdmin, mustOwnGame } = require('../middleware/auth');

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

// מכסה יומית ללקוח (לא למנהלת) – כדי שחשבון אחד לא ימלא את הדיסק של האתר
const MEDIA_DAILY = 3 * 1024 * 1024 * 1024;
const MEDIA_FILES = [150, 24 * 60 * 60 * 1000];
const mediaUsed = new Map();   // `${חשבון}|${יום}` → בתים
const mediaKey = (req) => `${req.account.id}|${new Date().toISOString().slice(0, 10)}`;

router.post('/media', (req, res) => {
  const key = mediaKey(req);
  if (!isAdmin(req)) {
    const size = Number(req.headers['content-length'] || 0);
    if ((mediaUsed.get(key) || 0) + size > MEDIA_DAILY || !rl.hit('media', req.account.id, ...MEDIA_FILES)) {
      return res.status(429).json({ error: 'הגעתם למכסת ההעלאות היומית. אפשר להמשיך מחר, או לפנות אלינו' });
    }
  }
  mediaUpload.single('file')(req, res, (err) => {
    if (err) {
      if (req.file) removeQuiet(req.file.path);
      const big = err.code === 'LIMIT_FILE_SIZE';
      return res.status(400).json({ error: big ? 'הקובץ גדול מדי (עד 500MB)' : 'העלאת הקובץ נכשלה' });
    }
    if (!req.file) return res.status(400).json({ error: 'יש לבחור קובץ תמונה, וידאו או אודיו' });
    for (const k0 of mediaUsed.keys()) if (!k0.endsWith(key.split('|')[1])) mediaUsed.delete(k0);
    mediaUsed.set(key, (mediaUsed.get(key) || 0) + req.file.size);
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

// עמודות הקובץ (אקסל / CSV): שאלה, סוג, קטגוריה, זמן מענה, ערך אמת/מספר סודי, יחידה, סולם, גבול טעות,
// שואלים על תשובה (סקר), ראשוני (בום), זוגות תשובה/אחוז עד 4, ובסוף – העמודות של שדה מוקשים, הטווח של שאלת מספר
// והעמודות של שאלת מילה. בשדה מוקשים "זמן מענה" = הזמן לכל תור
const FIXED = ['שאלה', 'סוג (לבחור מהרשימה)', 'קטגוריה', 'זמן מענה',
  'ערך אמת / מספר סודי', 'יחידה', 'סולם (percent/log/linear)', 'גבול טעות', 'שואלים על תשובה (סקר)', 'ראשוני (בום)'];
// העמודות החדשות נוספו בסוף, כדי שקבצים שמולאו בתבנית הקודמת (18 עמודות) ימשיכו להיקלט כמו שהם.
// בתבנית של השאלות הקבוצתיות (31 עמודות) היו אחרי "אותיות מסיחות" עוד 3 עמודות (העלמת אות, נקודות לקבוצה, בונוס פגיעה) –
// הן כבר לא בשימוש, ומתעלמים מהן; כל השאר באותו מקום
const EXTRA = ['נכונות (מוקשים)', 'מוקשים (מוקשים)', 'מתמודדים (מוקשים)', 'סדר תורות (מוקשים)', 'נקודות לשורדים (מוקשים)',
  'טווח מ- (שאלת מספר)', 'טווח עד (שאלת מספר)', 'מילה (שאלת מילה)', 'קוד התשובה (שאלת מילה)', 'אותיות מסיחות (שאלת מילה)',
  // נוספו במקום שלוש העמודות הקבוצתיות הישנות – לכן נקראות רק כשהכותרת שלהן במקומה (splitHeader)
  'רמת קושי (1-3)', 'זמן הצגת השאלה', 'זמן הצגת האפשרויות'];
const TEMPLATE_HEADER = [...FIXED];
for (let n = 1; n <= Q.MAX_OPTIONS; n++) TEMPLATE_HEADER.push(`תשובה ${n}`, `אחוז ${n}`);
const EXTRA_AT = TEMPLATE_HEADER.length;   // העמודה הראשונה של EXTRA
TEMPLATE_HEADER.push(...EXTRA);
const col = (name) => EXTRA_AT + EXTRA.indexOf(name);
const C = {
  safe: col('נכונות (מוקשים)'), mines: col('מוקשים (מוקשים)'), players: col('מתמודדים (מוקשים)'), turns: col('סדר תורות (מוקשים)'),
  pool: col('נקודות לשורדים (מוקשים)'), rangeMin: col('טווח מ- (שאלת מספר)'), rangeMax: col('טווח עד (שאלת מספר)'),
  word: col('מילה (שאלת מילה)'), code: col('קוד התשובה (שאלת מילה)'), decoys: col('אותיות מסיחות (שאלת מילה)'),
  difficulty: col('רמת קושי (1-3)'), showSec: col('זמן הצגת השאלה'), optionsSec: col('זמן הצגת האפשרויות'),
};
// השמות בעמודת הסוג (כמו בטופס) – גם ברשימה הנפתחת של התבנית
const TYPE_NAMES = ['אמריקאית', 'שאלת מספר', 'שאלת מילה', 'סקר', 'בום', 'שדה מוקשים'];
const TURN_NAMES = ['לפי הסדר', 'הגרלה בכל תור'];
const TYPE_LABEL = { choice: 'אמריקאית', number: 'שאלת מספר', word: 'שאלת מילה', poll: 'סקר', boom: 'בום', mines: 'שדה מוקשים' };

// רשימת שאלות עם חיפוש וסינון
// העתקים שמורים של שאלות ששוחקו (history_of – services/questions.js, keepPlayed) לא מוצגים במאגר
router.get('/', (req, res) => {
  const where = ['history_of IS NULL'];
  const params = [];
  const owner = scopeOwner(req);
  if (owner != null) { where.push('owner_id = ?'); params.push(owner); }
  const search = clean(req.query.q);
  if (search) {
    where.push('(text LIKE ? OR options LIKE ? OR category LIKE ?)');
    params.push(`%${search}%`, `%${search}%`, `%${search}%`);
  }
  if (clean(req.query.category)) { where.push('category = ?'); params.push(clean(req.query.category)); }
  if (clean(req.query.type)) { where.push('type = ?'); params.push(Q.legacyType(req.query.type).type); }
  if (clean(req.query.difficulty)) { where.push('difficulty = ?'); params.push(Number(req.query.difficulty)); }
  // נוסח מדויק – "כל השאלות בנוסח הזה" (מהתג של הכפילויות)
  if (clean(req.query.text)) { where.push('text = ?'); params.push(clean(req.query.text)); }
  const sql = `SELECT * FROM questions WHERE ${where.join(' AND ')} ORDER BY id`;
  const { total } = owner != null
    ? db.prepare('SELECT COUNT(*) AS total FROM questions WHERE history_of IS NULL AND owner_id = ?').get(owner)
    : db.prepare('SELECT COUNT(*) AS total FROM questions WHERE history_of IS NULL').get();
  // כפילויות (docs/SPEC-duplicates.md): same_text – כמה שאלות בנוסח הזה במאגר, twins – כמה זהות לה לגמרי,
  // twin_of – בעותק מיותר: השאלה שתישאר באיחוד
  const dup = dups.info(owner);
  const items = db.prepare(sql).all(...params).map((row) => {
    const d = dup.byId.get(row.id);
    return { ...Q.toQuestion(row), same_text: d ? d.same : 1, twins: d ? d.twins : 0, twin_of: d ? d.twin_of : null };
  });
  res.json({ total, items, dups: { texts: dup.texts, extra: dup.extra } });
});

// איחוד עותקים זהים לגמרי: { ids } – רק השאלות האלה; בלי ids – כל המאגר. העותקים עוברים לארכיון
router.post('/merge', (req, res) => {
  const owner = scopeOwner(req);
  if (owner == null) return res.status(400).json({ error: 'בוחרים מאגר של חשבון אחד' });
  const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(Number).filter((id) => Number.isInteger(id) && canEdit(req, id)) : null;
  const r = dups.merge({ ownerId: owner, ids, by: req.account, reason: isAdmin(req) && owner !== req.account.id ? 'admin' : 'customer' });
  res.json(r);
});

// "להשאיר רק את הגרסה הזו": { ids } – שאלות אחרות מאותו מאגר שעוברות לארכיון, והמשחקים שלהן עוברים לשאלה הזו
router.post('/:id/keep', (req, res) => {
  const id = Number(req.params.id);
  const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(Number).filter(Number.isInteger) : [];
  if (!Number.isInteger(id) || !canEdit(req, id)) return res.status(404).json({ error: 'השאלה לא נמצאה' });
  if (!ids.length || ids.length > 200) return res.status(400).json({ error: 'לא נבחרו שאלות לאיחוד' });
  res.json(dups.keepOne(id, ids, { by: req.account, reason: isAdmin(req) && Q.ownerOf(id) !== req.account.id ? 'admin' : 'customer' }));
});

// זמני ברירת המחדל של הצגת השאלה והאפשרויות (לטופס השאלה ולעורך המשחק)
router.get('/timing', (req, res) => {
  const { show_sec, options_sec, boom_show_sec } = require('../services/questionFlow').get();
  res.json({ show_sec, options_sec, boom_show_sec });
});

router.get('/categories', (req, res) => {
  const owner = scopeOwner(req);
  const rows = owner != null
    ? db.prepare(`SELECT DISTINCT category FROM questions WHERE category <> '' AND history_of IS NULL AND owner_id = ? ORDER BY category`).all(owner)
    : db.prepare(`SELECT DISTINCT category FROM questions WHERE category <> '' AND history_of IS NULL ORDER BY category`).all();
  res.json(rows.map((r) => r.category));
});

// שורות הדוגמה שבתבניות
const pad = (arr) => [...arr, ...Array(TEMPLATE_HEADER.length - arr.length).fill('')];
// שורת דוגמה עם ערכים בעמודות החדשות (בסוף): extra = { safe: '…', word: '…' } לפי השמות ב-C
const padExtra = (arr, extra) => {
  const row = pad(arr);
  for (const [k, v] of Object.entries(extra)) row[C[k]] = v;
  return row;
};
const EXAMPLES = [
  pad(['כמה שנים הלכו בני ישראל במדבר?', 'אמריקאית', 'תנ"ך', '15', '', '', '', '', '', '',
    '40', '100', '39', '80', '50', '40', '20', '10']),
  pad(['כמה פסוקים יש בתורה?', 'שאלת מספר', 'תנ"ך', '15', '5845', 'פסוקים', 'percent', '100']),
  pad(['מה גובה הר החרמון?', 'שאלת מספר', 'גאוגרפיה', '15', '2814', 'מטרים', 'linear', '1000']),
  pad(['איזה מאכל שבת הכי טעים?', 'סקר', 'סקרים', '15', '', '', '', '', '1', '',
    'חמין', '', 'קוגל', '', 'דגים', '', 'סלטים', '']),
  pad(['המערכת בחרה מספר ראשוני בן ארבע ספרות – מצאו אותו', 'בום', 'בום', '', '', '', '', '', '', 'כן']),
  padExtra(['מי מהם מבני יעקב?', 'שדה מוקשים', 'תנ"ך', '10'], {
    safe: 'ראובן, שמעון, לוי, יהודה, יששכר, זבולון, דן, נפתלי, יוסף',
    mines: 'אפרים (בנו של יוסף), מנשה (בנו של יוסף), עשו (אחיו של יעקב)',
    players: '4', turns: 'לפי הסדר', pool: '200',
  }),
  padExtra(['כמה שנים חי מתושלח?', 'שאלת מספר', 'תנ"ך', '30', '969', 'שנים', 'linear', '50'], {
    rangeMin: '900', rangeMax: '1000',
  }),
  padExtra(['נשארת לוחשת אחרי שהאש כבתה', 'שאלת מילה', 'כללי', '30'], {
    word: 'גחלת', code: '3175', decoys: 'שרמ',
  }),
];

// תבנית CSV להורדה (עם BOM כדי ש-Excel יציג עברית נכון)
router.get('/template.csv', (req, res) => {
  const toLine = (arr) => arr.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="trivia-template.csv"');
  res.send('﻿' + [TEMPLATE_HEADER, ...EXAMPLES].map(toLine).join('\r\n') + '\r\n');
});

// גיליון בתבנית הייבוא: הכותרות, רשימות נפתחות והסברים. rows – שורות הנתונים (בלי הכותרות)
function questionsSheet(rows) {
  const LIST_TIP = 'מפרידים בפסיק. תשובה שיש בה פסיק – מפרידים את כל הרשימה בנקודה-פסיק (;)';
  return sheet.writeXlsx({ sheets: [{
    name: 'שאלות',
    rows: [TEMPLATE_HEADER, ...rows],
    widths: TEMPLATE_HEADER.map((h, i) => (i === 0 ? 52 : i === 1 ? 16 : i === C.safe || i === C.mines ? 44
      : i >= FIXED.length && h.startsWith('תשובה') ? 18 : Math.max(11, Math.ceil(h.length * 1.1)))),
    validations: [
      { col: 1, list: TYPE_NAMES, title: 'סוג השאלה', prompt: TYPE_NAMES.join(' · ') },
      { col: 6, list: Q.SCALES },
      { col: 8, list: Array.from({ length: Q.MAX_OPTIONS }, (_, n) => n + 1) },
      { col: 9, list: ['כן', 'לא'] },
      { col: C.safe, title: 'התשובות הנכונות', prompt: `${LIST_TIP}. בסך הכול (נכונות + מוקשים) 9 עד 60 תשובות` },
      { col: C.mines, title: 'המוקשים', prompt: `${LIST_TIP}. הסבר קצר למוקש – בסוגריים אחריו, למשל: אפרים (בנו של יוסף)` },
      { col: C.players, list: Array.from({ length: 11 }, (_, n) => n + 2) },
      { col: C.turns, list: TURN_NAMES },
      { col: C.code, title: 'קוד התשובה (לא חובה)', prompt: 'הספרות שמקישים למילה הנכונה – ספרה 1–9 לכל אות, לפי הסדר. אות שחוזרת – אותה ספרה. ריק = סידור אקראי בכל משחק' },
      { col: C.rangeMin, title: 'טווח לרמז (לא חובה)', prompt: 'שאלת מספר: טווח שבו נמצאת התשובה – ממלאים את שני הערכים, או משאירים את שניהם ריקים' },
      { col: C.decoys, title: 'אותיות מסיחות', prompt: 'אותיות שאינן במילה, שיופיעו גם הן על הלוח. ריק – המערכת משלימה לבד' },
      { col: C.difficulty, list: [1, 2, 3], title: 'רמת קושי', prompt: '1 = קלה, 2 = בינונית, 3 = קשה. ריק = 2' },
      { col: C.showSec, title: 'זמן הצגת השאלה (לא חובה)', prompt: 'שניות (0–120) שבהן מוצגת השאלה לפני שמתחילים לענות. ריק = לפי המשחק' },
      { col: C.optionsSec, title: 'זמן הצגת האפשרויות (לא חובה)', prompt: 'אמריקאית / סקר: שניות (0–120) שבהן מוצגות התשובות לפני המענה. ריק = לפי המשחק' },
    ],
  }] });
}

// תבנית אקסל: אותן עמודות ואותן דוגמאות, עם רשימות נפתחות
router.get('/template.xlsx', (req, res) => {
  const cell = (v) => (/^\d+$/.test(v) ? Number(v) : v);
  sheet.sendXlsx(res, 'trivia-template.xlsx', questionsSheet(EXAMPLES.map((row) => row.map(cell))));
});

// רשימת תשובות לתא אחד (שדה מוקשים) – כך ש-splitList יפרק אותה בחזרה בדיוק
const joinList = (items) => (items.some((s) => /[,;\n]/.test(s)) ? items.join('\n') : items.join(', '));

// שאלה מהמאגר → שורה בתבנית הייבוא (ההפך של rowToInput). מספרים נכתבים כמספרים
function questionRow(q) {
  const row = Array(TEMPLATE_HEADER.length).fill('');
  const num = (v) => (v == null || v === '' ? '' : Number(v));
  row[0] = q.text;
  row[1] = TYPE_LABEL[q.type] || q.type;
  row[2] = q.category || '';
  row[3] = num(q.time_limit_sec);
  if (q.type === 'choice' || q.type === 'poll') {
    q.options.forEach((o, n) => {
      row[FIXED.length + n * 2] = Q.optLabel(o, n);   // תשובה של תמונה / קטע בלי טקסט – "תמונה 1"
      if (q.type === 'choice') row[FIXED.length + 1 + n * 2] = num(o.percent);
    });
    if (q.type === 'poll') row[8] = num(q.ask_option);
  }
  if (q.type === 'number') {
    row[4] = num(q.answer_value);
    row[5] = q.unit || '';
    row[6] = q.scale || 'percent';
    row[7] = num(q.tolerance);
    row[C.rangeMin] = num(q.range_min);
    row[C.rangeMax] = num(q.range_max);
  }
  if (q.type === 'boom') {
    row[4] = num(q.target);
    row[9] = q.target_prime ? 'כן' : 'לא';   // במפורש – ריק פירושו "לפי המילה ראשוני בנוסח"
  }
  if (q.type === 'mines') {
    // מוקש בלי הסבר שהטקסט שלו נגמר בסוגריים – עם "()" ריקים, כדי שהסוגריים שלו לא ייקראו כהסבר
    const mine = (o) => (o.why ? `${o.text} (${o.why})` : /\)$/.test(o.text) ? `${o.text} ()` : o.text);
    row[C.safe] = joinList(q.options.filter((o) => o.ok).map((o) => o.text));
    row[C.mines] = joinList(q.options.filter((o) => !o.ok).map(mine));
    row[C.players] = num(q.players);
    row[C.turns] = q.turn_mode === 'random' ? TURN_NAMES[1] : TURN_NAMES[0];
    row[C.pool] = num(q.pool);
  }
  if (q.type === 'word') {
    row[C.word] = q.word || '';
    row[C.code] = q.code || '';
    row[C.decoys] = q.decoys || '';
  }
  row[C.difficulty] = num(q.difficulty);
  row[C.showSec] = num(q.show_sec);
  row[C.optionsSec] = q.type === 'choice' || q.type === 'poll' ? num(q.options_sec) : '';
  return row;
}

// ייצוא המאגר לאקסל – בדיוק בתבנית הייבוא, כך שאפשר לייבא את הקובץ כמו שהוא למאגר אחר.
// קובצי מדיה (תמונה / וידאו / אודיו) לא עוברים – הם שמורים בשרת
router.get('/export.xlsx', (req, res) => {
  const owner = scopeOwner(req);
  const rows = owner != null
    ? db.prepare('SELECT * FROM questions WHERE history_of IS NULL AND owner_id = ? ORDER BY id').all(owner)
    : db.prepare('SELECT * FROM questions WHERE history_of IS NULL ORDER BY id').all();
  const day = new Date().toISOString().slice(0, 10);
  sheet.sendXlsx(res, `trivia-questions-${day}.xlsx`, questionsSheet(rows.map((r) => questionRow(Q.toQuestion(r)))));
});

router.post('/', (req, res) => {
  const { q, errors } = Q.validate(req.body || {});
  if (errors.length) return res.status(400).json({ error: errors.join(' · ') });
  // שאלה חדשה מתוך עורך המשחק (?game=): למאגר של בעל המשחק – גם כשהמנהלת עורכת משחק של לקוח
  let owner = req.account.id;
  if (req.query.game) {
    try { owner = mustOwnGame(req, req.query.game).owner_id; } catch (err) { return res.status(err.status || 500).json({ error: err.message }); }
  }
  const id = Q.insertQuestion(q, owner);
  res.status(201).json(Q.getQuestion(id));
});

// עדכון מרוכז של כמה שאלות: {ids: [...], set: {time_limit_sec?, difficulty?, category?, media_sec?, needs_edit?}}
// רק השדות שנשלחו משתנים (services/questions.js – bulkUpdate). שאלה של חשבון אחר – מדלגים
router.post('/bulk', (req, res) => {
  try {
    res.json(Q.bulkUpdate(req.body?.ids, req.body?.set, {
      load: (id) => (canEdit(req, id) ? Q.getQuestion(id) : null),
      save: (id, q) => Q.updateQuestion(id, q),
      locked: Q.inLive,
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
  if (q.needs_edit && Q.inLive(id)) return res.status(409).json({ error: 'השאלה נמצאת במשחק פעיל, ולכן אי אפשר לסמן שהיא מחכה לתשובה' });
  // המאגר כללי – כל שינוי מותר. שינוי סוג / מספר תשובות של שאלה ששוחקה: המשחקים ששיחקו אותה
  // נשארים עם הגרסה ששוחקה (העתק שמור – services/questions.js, keepPlayed), והשאלה במאגר משתנה
  // בשאלת מילה גם שינוי של המילה / המסיחים / הקוד: הלוח משתנה, וההקשות ששמורות במשחקים מתפרשות לפי הלוח
  const board = (x) => `${x.word}\u0000${x.decoys}\u0000${x.code}`;
  try {
    archive.tx(() => {
      if (old.type !== q.type || old.options.length !== q.options.length || (q.type === 'word' && board(old) !== board(q))) Q.keepPlayed(id);
      Q.updateQuestion(id, q);
    });
  } catch (err) {
    if (err instanceof Q.QuestionError) return res.status(err.status).json({ error: err.message });
    throw err;
  }
  res.json(Q.getQuestion(id));
});

router.delete('/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!canEdit(req, id)) return res.status(404).json({ error: 'השאלה לא נמצאה' });
  // מחיקה = העברה לארכיון של המנהלת (services/archive.js) – משם אפשר לשחזר או למחוק לצמיתות.
  // שאלה ששוחקה כבר: המשחקים ששיחקו אותה (הפריט, התשובות, הניקוד והדוח) עוברים קודם להעתק שמור שלה
  // (keepPlayed – לא מוצג במאגר), כך שהמחיקה מהמאגר לא משנה שום משחק קודם. משחקים שעוד לא הגיעו אליה – היא יוצאת מהם
  const q = db.prepare('SELECT owner_id FROM questions WHERE id = ?').get(id);
  const mine = q && q.owner_id === req.account.id;
  let archiveId;
  try {
    archiveId = archive.tx(() => {
      Q.keepPlayed(id, 'למחוק אותה');
      return archive.move('question', id, { reason: isAdmin(req) && !mine ? 'admin' : 'customer', by: req.account });
    });
  } catch (err) {
    if (err instanceof Q.QuestionError) return res.status(err.status).json({ error: err.message });
    throw err;
  }
  if (!archiveId) return res.status(404).json({ error: 'השאלה לא נמצאה' });
  res.json({ ok: true });
});

function parseType(v) {
  const s = clean(v).toLowerCase().replace(/[\s\-–_"']/g, '');
  if (['', 'אמריקאית', 'אמריקאי', 'choice', 'scored', 'חםקר', 'חםוקר', 'רגיל', 'רגילה'].includes(s)) return 'choice';
  if (['שאלתמספר', 'מספרית', 'מספר', 'מספרי', 'number', 'numeric'].includes(s)) return 'number';
  if (['שאלתמילה', 'מילה', 'word'].includes(s)) return 'word';
  if (['סקר', 'poll'].includes(s)) return 'poll';
  if (['בום', 'boom'].includes(s)) return 'boom';
  if (['שדהמוקשים', 'מוקשים', 'mines'].includes(s)) return 'mines';
  if (['מספרקבוצתי', 'teamnumber', 'אשנגדקרחמספר'].includes(s)) return 'team_number';
  if (['מילהקבוצתית', 'teamword', 'אשנגדקרחמילה'].includes(s)) return 'team_word';
  return s; // יידחה בבדיקת התקינות
}

// סולם בשאלת מספר: גם בשמות שבטופס (אחוזים / יחסי / ליניארי). ריק = percent (בבדיקת התקינות)
function parseScale(v) {
  const s = clean(v).toLowerCase().replace(/[\s\-–_"'()]/g, '');
  if (['אחוז', 'אחוזים', 'אחוזקרבה', '%'].includes(s)) return 'percent';
  if (['יחסי', 'לוגריתמי', 'לוג', 'logarithmic'].includes(s)) return 'log';
  if (['ליניארי', 'לינארי', 'קווי'].includes(s)) return 'linear';
  return s; // percent / log / linear, או ערך שיידחה בבדיקת התקינות
}

// סדר התורות בשדה מוקשים: "לפי הסדר" (order) או "הגרלה בכל תור" (random). ריק = לפי הסדר
function parseTurns(v) {
  const s = clean(v).toLowerCase().replace(/[\s\-–_"']/g, '');
  if (['', 'לפיהסדר', 'לפיסדר', 'סדר', 'בסדר', 'order'].includes(s)) return 'order';
  if (['הגרלהבכלתור', 'הגרלה', 'אקראי', 'random'].includes(s)) return 'random';
  return clean(v); // יידחה בבדיקת התקינות
}

// רשימת תשובות בתא אחד. מפרידים בפסיק; אם יש בתא שורות (Alt+Enter) או נקודה-פסיק – מפרידים רק בהן,
// וכך תשובה יכולה להכיל פסיק. פסיק בתוך סוגריים (ההסבר של מוקש) אף פעם לא מפריד
function splitList(v) {
  const s = String(v ?? '');
  const byLine = /[\r\n;]/.test(s);
  const out = [];
  let cur = '';
  let depth = 0;
  for (const ch of s) {
    if (ch === '(') depth++;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    if (depth === 0 && (byLine ? ch === '\n' || ch === '\r' || ch === ';' : ch === ',')) {
      out.push(cur);
      cur = '';
    } else cur += ch;
  }
  out.push(cur);
  return out.map(clean).filter(Boolean);
}

// מוקש עם הסבר בסוגריים בסופו: "אפרים (בנו של יוסף)" → { text: 'אפרים', why: 'בנו של יוסף' }
function mineCell(s) {
  const m = /^(.*?\S)\s*\(([^()]*)\)$/.exec(s);
  return m ? { text: m[1], ok: 0, why: m[2] } : { text: s, ok: 0, why: '' };
}

// שורה בקובץ → קלט לשאלה. legacy = תבנית v2 (שאלה, סוג, קטגוריה, זמן, ואז זוגות תשובה/אחוז)
// meta – בקובץ יש את העמודות "רמת קושי" ו"זמן הצגת…" (בתבנית הקבוצתית הישנה היו במקומן עמודות אחרות)
function rowToInput(row, legacy, meta = true) {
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
    input.scale = parseScale(row[6]);
    input.tolerance = row[7];
    input.ask_option = row[8];
    input.target_prime = row[9];
    if (input.type === 'mines') {
      // התשובות – מעמודות "נכונות" ו"מוקשים" (לא מעמודות תשובה/אחוז)
      input.options = [...splitList(row[C.safe]).map((text) => ({ text, ok: 1 })), ...splitList(row[C.mines]).map(mineCell)];
      input.players = row[C.players];
      input.turn_mode = parseTurns(row[C.turns]);
      input.pool = row[C.pool];
    }
    // שאלת מספר / מילה (גם סוג קבוצתי ישן – מומר בבדיקת התקינות)
    const base = Q.legacyType(input.type).type;
    if (base === 'number') {
      input.range_min = row[C.rangeMin];
      input.range_max = row[C.rangeMax];
    }
    if (base === 'word') {
      input.word = row[C.word];
      input.code = row[C.code];
      input.decoys = row[C.decoys];
    }
    // שורה בסוג קבוצתי ישן – מהתבנית הישנה, שבה היו כאן העלמת אות / נקודות לקבוצה / בונוס פגיעה
    if (meta && !Q.TEAM_TYPES.includes(input.type)) {
      input.difficulty = row[C.difficulty];
      input.show_sec = row[C.showSec];
      input.options_sec = row[C.optionsSec];
    }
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
  if (!header) return { data: rows, legacy: false, meta: true };
  const known = clean(cells[0]) === 'שאלה' || cells.filter((c) => /אחוז|תשובה \d/.test(c)).length > 1;
  // רמת קושי / זמני הצגה – רק כשהכותרת שלהן במקומה (או שאין שם כותרת / היא נהרסה). בתבנית הקבוצתית הישנה – "העלמת אות" וכו'
  const head = clean(cells[C.difficulty]);
  const meta = head === '' || /קושי/.test(head) || /^\?+$/.test(head);
  return { data: rows.slice(1), legacy: known && !cells.some((c) => /יחידה/.test(c)), meta };
}

router.post('/import', sheetUpload, (req, res) => {
  let rows;
  try {
    rows = sheet.readRows(req.file.buffer);
  } catch (err) {
    if (!err.status) console.error(err);
    return res.status(err.status || 500).json({ error: err.status ? err.message : 'שגיאה בשרת' });
  }
  const { data, legacy, meta } = splitHeader(rows);

  // כפולה = אותו נוסח באותה קטגוריה. אותו נוסח בקטגוריה אחרת (משפחה אחרת) – נוסף (docs/SPEC-duplicates.md).
  // כל שורה שדולגה – ב-skipped, עם הסיבה: זהה לגמרי / אותו נוסח וקטגוריה עם תוכן אחר / כבר הופיעה בקובץ
  const existing = db.prepare(`SELECT * FROM questions WHERE text = ? AND COALESCE(category, '') = ? AND owner_id = ? AND history_of IS NULL`);
  const result = { inserted: 0, duplicates: 0, skipped: [], errors: [] };
  const fromFile = new Map();   // נוסח + קטגוריה → השורה בקובץ שממנה השאלה נוספה עכשיו

  db.exec('BEGIN');
  try {
    for (const { line, cells } of data) {
      const input = rowToInput(cells, legacy, meta);
      // בתבנית הישנה (v2) אין עמודות לשדה מוקשים ולשאלת מילה
      if (legacy && (input.type === 'mines' || Q.legacyType(input.type).type === 'word')) {
        result.errors.push({ line, message: 'בקובץ הזה אין עמודות לשדה מוקשים ולשאלת מילה – הורידו את התבנית החדשה' });
        continue;
      }
      if (input.type === 'mines' && !input.options.length) {
        result.errors.push({ line, message: 'בשדה מוקשים כותבים את התשובות בעמודות "נכונות" ו"מוקשים" (בסוף התבנית). אין אצלכם עמודות כאלה? הורידו את התבנית החדשה' });
        continue;
      }
      const { q, errors } = Q.validate(input);
      if (errors.length) { result.errors.push({ line, message: errors.join(' · ') }); continue; }
      const key = `${q.text}\u0000${q.category || ''}`;
      const same = existing.all(q.text, q.category || '', req.account.id);
      if (same.length) {
        const cat = q.category ? `בקטגוריה "${q.category}"` : 'בלי קטגוריה';
        const reason = fromFile.has(key) ? `כבר הופיעה בקובץ בשורה ${fromFile.get(key)} (אותו נוסח, ${cat})`
          : same.some((r) => dups.keyOfRow(r) === dups.keyOf(q)) ? `כבר במאגר – זהה לגמרי (${cat})`
            : `כבר יש במאגר שאלה בנוסח הזה ${cat}, עם תשובות או הגדרות אחרות. כדי להוסיף גם אותה – תנו לה קטגוריה אחרת (למשל שם המשפחה)`;
        result.skipped.push({ line, text: q.text, reason });
        result.duplicates++;
        continue;
      }
      Q.insertQuestion(q, req.account.id);
      fromFile.set(key, line);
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
