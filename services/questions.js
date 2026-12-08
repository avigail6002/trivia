// מודל השאלה: המרה משורה במסד לאובייקט API, ובדיקת תקינות של שאלה חדשה/מעודכנת
// סוגים (SPEC-v3 סעיף 2, 14.1): choice | number | poll | boom
const { db } = require('../db');
const { isPrime } = require('./scoring');

const TYPES = ['choice', 'number', 'poll', 'boom'];
const SCALES = ['percent', 'log', 'linear'];
const MIN_OPTIONS = 2;
const MAX_OPTIONS = 4;   // בטלפון מקישים 1–4

const clean = (v) => String(v ?? '').trim();
const blank = (v) => v === null || v === undefined || clean(v) === '';

function parseOptions(json) {
  try {
    const arr = JSON.parse(json || '[]');
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

const numOrNull = (v) => (v == null ? null : Number(v));

// ---------- מדיה מצורפת לשאלה ----------
// mode: before = שלב בפני עצמו לפני השאלה · with = יחד עם נוסח השאלה · after = שלב בפני עצמו אחרי החשיפה
const MEDIA_KINDS = ['image', 'video', 'audio'];
const MEDIA_MODES = ['before', 'with', 'after'];
const MEDIA_CAPTION_MAX = 140;
const MEDIA_FILE_RE = /^[a-f0-9]{16,40}\.[a-z0-9]{2,5}$/;
const DEFAULT_TIME = 15;        // זמן המענה כברירת מחדל (שניות)
const BOOM_MAX = 999999999;   // בום: עד 9 ספרות (מגבלת ההקשה בטלפון)

// מדיה של שאלה: עד קובץ אחד לכל מועד – לפני השאלה, יחד איתה ואחריה (אפשר גם את שלושתם).
// מקבל מערך, אובייקט בודד (המבנה הישן) או JSON של אחד מהם. מחזיר מערך לפי הסדר before → with → after (ריק = אין מדיה)
function parseMedia(v) {
  let m = v;
  if (typeof v === 'string') {
    try { m = v ? JSON.parse(v) : null; } catch { m = null; }
  }
  const raw = Array.isArray(m) ? m : m ? [m] : [];
  const bySlot = {};
  for (const x of raw) {
    const one = parseOneMedia(x);
    if (one && !bySlot[one.mode]) bySlot[one.mode] = one;
  }
  return MEDIA_MODES.filter((k) => bySlot[k]).map((k) => bySlot[k]);
}

// קובץ מדיה בודד → אובייקט תקין, או null
function parseOneMedia(m) {
  if (!m || typeof m !== 'object' || !MEDIA_FILE_RE.test(String(m.file || ''))) return null;
  const kind = MEDIA_KINDS.includes(m.kind) ? m.kind : 'image';
  // משך הצגת תמונה בשניות (0 = עד הלחיצה הבאה). רק לתמונות
  const sec = Math.round(Number(m.sec));
  // משפט הסבר/ליווי שמוצג על המסך יחד עם המדיה (לא חובה)
  const caption = String(m.caption ?? '').replace(/\s+/g, ' ').trim().slice(0, MEDIA_CAPTION_MAX);
  return {
    file: String(m.file),
    kind,
    mode: MEDIA_MODES.includes(m.mode) ? m.mode : 'with',
    sec: kind === 'image' && sec >= 1 && sec <= 120 ? sec : 0,
    caption,
    url: '/media/' + m.file,
  };
}
const mediaJson = (list) => (list && list.length
  ? JSON.stringify(list.map((m) => ({ file: m.file, kind: m.kind, mode: m.mode, sec: m.sec || 0, ...(m.caption ? { caption: m.caption } : {}) })))
  : '');

// שורה מטבלת questions → Question לפי SPEC
function toQuestion(row) {
  if (!row) return null;
  const type = TYPES.includes(row.type) ? row.type : 'choice';
  const hasOptions = type === 'choice' || type === 'poll';
  return {
    id: row.id,
    text: row.text,
    type,
    category: row.category || '',
    difficulty: row.difficulty ?? 2,
    time_limit_sec: row.time_limit_sec ?? DEFAULT_TIME,
    options: hasOptions ? parseOptions(row.options).map((o) => ({
      text: String(o.text ?? ''),
      percent: type === 'poll' || o.percent == null ? null : Number(o.percent),
    })) : [],
    answer_value: type === 'number' ? numOrNull(row.answer_value) : null,
    unit: type === 'number' ? row.unit || '' : '',
    scale: type === 'number' ? row.scale || 'percent' : null,
    tolerance: type === 'number' ? numOrNull(row.tolerance) : null,
    ask_option: type === 'poll' ? row.ask_option || 1 : null,
    target: type === 'boom' ? numOrNull(row.target) : null,
    target_prime: type === 'boom' ? (row.target_prime ? 1 : 0) : 0,
    media: parseMedia(row.media),
    created_at: row.created_at,
  };
}

const getQuestion = (id) => toQuestion(db.prepare('SELECT * FROM questions WHERE id = ?').get(id));

// אחוז: מספר שלם 0–100 (מקבל גם "80%")
function parsePercent(v) {
  if (blank(v)) return NaN;
  const n = Number(clean(v).replace('%', ''));
  return Number.isFinite(n) ? Math.round(n) : NaN;
}

// מספר (מקבל גם "1,000")
function parseNumber(v) {
  if (blank(v)) return null;
  const n = Number(clean(v).replace(/[,\s]/g, ''));
  return Number.isFinite(n) ? n : NaN;
}

function parseBool(v) {
  if (v === true || v === 1) return 1;
  const s = clean(v).toLowerCase();
  return ['1', 'true', 'yes', 'כן', 'v', '✓'].includes(s) ? 1 : 0;
}

// בודק שאלה ומחזיר אותה מנורמלת יחד עם רשימת שגיאות (ריקה אם הכול תקין)
function validate(input = {}) {
  let type = clean(input.type) === '' ? 'choice' : clean(input.type);
  if (type === 'scored') type = 'choice';
  const rawOptions = Array.isArray(input.options) ? input.options : [];
  const hasOptions = type === 'choice' || type === 'poll';
  const q = {
    text: clean(input.text),
    type,
    category: clean(input.category),
    difficulty: blank(input.difficulty) ? 2 : Number(input.difficulty),
    time_limit_sec: blank(input.time_limit_sec) ? DEFAULT_TIME : Number(input.time_limit_sec),
    options: hasOptions ? rawOptions
      .map((o) => (o && typeof o === 'object' ? o : { text: o }))
      .filter((o) => clean(o.text) !== '')
      .map((o) => ({ text: clean(o.text), percent: type === 'poll' ? null : parsePercent(o.percent) })) : [],
    answer_value: null,
    unit: '',
    scale: 'percent',
    tolerance: null,
    ask_option: 1,
    target: null,
    target_prime: 0,
    media: parseMedia(input.media),
  };
  const errors = [];
  {
    const given = (Array.isArray(input.media) ? input.media : input.media ? [input.media] : [])
      .filter((m) => m && typeof m === 'object' && m.file);
    if (given.length > q.media.length) errors.push('אחד מקובצי המדיה אינו תקין, או שיש שני קבצים לאותו מועד');
  }
  if (!q.text) errors.push('חסר נוסח השאלה');
  if (!TYPES.includes(q.type)) errors.push('סוג השאלה חייב להיות אמריקאית, מספרית, סקר או בום');

  if (hasOptions && (q.options.length < MIN_OPTIONS || q.options.length > MAX_OPTIONS)) {
    errors.push(`לשאלה צריכות להיות בין ${MIN_OPTIONS} ל-${MAX_OPTIONS} תשובות`);
  }
  if (q.type === 'choice') {
    q.options.forEach((o, i) => {
      if (!Number.isInteger(o.percent) || o.percent < 0 || o.percent > 100) {
        errors.push(`האחוז של תשובה ${i + 1} חייב להיות מספר בין 0 ל-100`);
      }
    });
    if (q.options.length && !q.options.some((o) => o.percent > 0)) {
      errors.push('לפחות לתשובה אחת צריך להיות אחוז גבוה מ-0');
    }
  }
  if (q.type === 'number') {
    q.answer_value = parseNumber(input.answer_value);
    q.unit = clean(input.unit);
    q.scale = blank(input.scale) ? 'percent' : clean(input.scale);
    q.tolerance = parseNumber(input.tolerance);
    if (q.answer_value === null || Number.isNaN(q.answer_value)) errors.push('חסר ערך האמת (מספר)');
    if (!SCALES.includes(q.scale)) errors.push('סוג הסולם חייב להיות percent, log או linear');
    if (Number.isNaN(q.tolerance)) errors.push('גבול הטעות חייב להיות מספר');
    else if (q.scale === 'percent') {
      if (q.tolerance === null) q.tolerance = 100;
      if (!(q.tolerance > 0)) errors.push('אחוז הטעות (T) חייב להיות גדול מ-0');
    } else if (q.scale === 'log') {
      if (q.tolerance === null) q.tolerance = 10;
      if (!(q.tolerance > 1)) errors.push('בסולם יחסי, K חייב להיות גדול מ-1');
      if (q.answer_value !== null && !(q.answer_value > 0)) errors.push('בסולם יחסי ערך האמת חייב להיות חיובי');
    } else if (q.scale === 'linear') {
      if (!(q.tolerance > 0)) errors.push('בסולם ליניארי חובה להגדיר טווח גדול מ-0');
    }
  }
  if (q.type === 'poll') {
    q.ask_option = blank(input.ask_option) ? 1 : Number(input.ask_option);
    if (!Number.isInteger(q.ask_option) || q.ask_option < 1 || q.ask_option > Math.max(q.options.length, 1)) {
      errors.push('התשובה שעליה שואלים "כמה אחוז בחרו" חייבת להיות אחת מהתשובות');
    }
  }
  if (q.type === 'boom') {
    const target = parseNumber(input.target);
    q.target = target;
    // "מספר ראשוני" בטקסט → הגרלת ראשוני, אלא אם נקבע במפורש
    q.target_prime = blank(input.target_prime) ? (/ראשוני/.test(q.text) ? 1 : 0) : parseBool(input.target_prime);
    if (target !== null && (!Number.isInteger(target) || target < 0 || target > BOOM_MAX)) {
      errors.push('המספר הסודי חייב להיות מספר שלם חיובי (עד 9 ספרות), או ריק להגרלה');
    } else if (target !== null && q.target_prime && !isPrime(target)) {
      errors.push('המספר הסודי שנבחר אינו ראשוני');
    }
  }
  if (![1, 2, 3].includes(q.difficulty)) errors.push('רמת הקושי חייבת להיות 1, 2 או 3');
  if (!Number.isInteger(q.time_limit_sec) || q.time_limit_sec < 5 || q.time_limit_sec > 120) {
    errors.push('זמן המענה חייב להיות בין 5 ל-120 שניות');
  }
  return { q, errors };
}

const COLUMNS = ['text', 'type', 'options', 'category', 'difficulty', 'time_limit_sec',
  'answer_value', 'unit', 'scale', 'tolerance', 'ask_option', 'target', 'target_prime', 'media'];
const values = (q) => [q.text, q.type, JSON.stringify(q.options), q.category, q.difficulty, q.time_limit_sec,
  q.answer_value, q.unit, q.scale || 'percent', q.tolerance, q.ask_option || 1, q.target, q.target_prime ? 1 : 0,
  mediaJson(q.media)];

// ownerId: החשבון שהשאלה נכנסת למאגר שלו (NULL – משויך למנהלת בהפעלה הבאה של השרת)
function insertQuestion(q, ownerId = null) {
  const r = db.prepare(`INSERT INTO questions (${COLUMNS.join(',')}, owner_id) VALUES (${COLUMNS.map(() => '?').join(',')}, ?)`)
    .run(...values(q), ownerId ?? null);
  return Number(r.lastInsertRowid);
}

// בעל השאלה (undefined = השאלה לא קיימת)
const ownerOf = (id) => {
  const r = db.prepare('SELECT owner_id FROM questions WHERE id = ?').get(id);
  return r ? r.owner_id : undefined;
};

function updateQuestion(id, q) {
  return db.prepare(`UPDATE questions SET ${COLUMNS.map((c) => c + ' = ?').join(', ')} WHERE id = ?`)
    .run(...values(q), id).changes;
}

module.exports = {
  TYPES, SCALES, MIN_OPTIONS, MAX_OPTIONS, DEFAULT_TIME, MEDIA_KINDS, MEDIA_MODES, BOOM_MAX, parseMedia, clean, parseOptions, parsePercent, parseNumber, parseBool,
  toQuestion, getQuestion, validate, insertQuestion, updateQuestion, ownerOf, COLUMNS, values,
};
