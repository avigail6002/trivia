// מודל השאלה: המרה משורה במסד לאובייקט API, ובדיקת תקינות של שאלה חדשה/מעודכנת
// סוגים (SPEC-v3 סעיף 2, 14.1; docs/SPEC-modes.md סעיף 1): choice | number | word | poll | boom | mines
// mines ("שדה מוקשים") – סוג של שאלת בום (services/game.js, services/mines.js)
// number / word – שאלת מספר / שאלת מילה. האופן (בום / אישי / קבוצתי) נקבע לכל משחק בנפרד (game_questions.mode)
const { db } = require('../db');
const { isPrime } = require('./scoring');
const teams = require('./teams');

const TYPES = ['choice', 'number', 'word', 'poll', 'boom', 'mines'];
// הסוגים הקבוצתיים הישנים: במאגר כבר אין כאלה (db.js – migrateModes), וקלט ישן (ייבוא, רשימות רעיונות, API) מומר – legacyType.
// services/game.js משתמש בשמות האלה כ"סוג בפועל" של פריט באופן team (SPEC-modes סעיף 3)
const TEAM_TYPES = ['team_number', 'team_word'];
const LEGACY_TYPES = Object.freeze({ team_number: 'number', team_word: 'word' });
// האופנים של שאלת מספר / מילה במשחק (SPEC-modes סעיף 1)
const MODES = ['boom', 'individual', 'team'];

// סוג מהקלט → { type: הסוג במאגר, mode: 'team' לסוג קבוצתי ישן (team_number / team_word), אחרת null }
function legacyType(type) {
  const t = clean(type);
  return LEGACY_TYPES[t] ? { type: LEGACY_TYPES[t], mode: 'team' } : { type: t, mode: null };
}
// האופן בפועל: number / word → הערך אם תקין, אחרת individual. כל סוג אחר → null
const modeOf = (type, mode) => (type === 'number' || type === 'word' ? (MODES.includes(mode) ? mode : 'individual') : null);

// ---------- שאלת מספר / שאלת מילה ----------
// number: answer_value = ערך האמת, unit, scale, tolerance. range_min / range_max – טווח לרמז (לא חובה: שניהם או אף אחד),
//         נשמר ב-options = [{range_min, range_max}] (בלי טווח – [])
// word:   text = השאלה / הרמז, word = המילה (2–6 אותיות – כולה בעברית, סופיות כפי שנכתבו, או כולה באנגלית, באותיות גדולות),
//         decoys = אותיות מסיחות, code = קוד התשובה (לא חובה – ראו services/teams.js). options = [{word, decoys, code}], answer_value = NULL
// ב-API תמיד options = [] (לא חושפים את המילה דרך options), והשדות בנפרד. שדות ישנים ב-options (team_points, hit_bonus, burn_sec
// של השאלות הקבוצתיות) לא בשימוש, ולא נמחקים בעדכון (valuesFor)
const TEAM_SEC = 90;          // קלט ישן (סוג קבוצתי) בלי זמן – אורך הסבב שהיה ברירת המחדל
const NUMWORD_SEC_MAX = 300;  // מספר / מילה: עד 5 דקות (באופן קבוצתי – אורך הסבב)

// ---------- שדה מוקשים ----------
// options: מאגר התשובות [{text, ok: 1|0, why}] – 9 עד 60. ok=0 – מוקש; why – הסבר קצר שמוצג כשעולים עליו.
//   על הלוח מוצגות 9 בכל רגע (מקשים 1–9); כל תשובה שנחשפת מתחלפת באחרת מהמאגר, ואף פעם לא כל הלוח מוקשים.
// כדי לא לשנות את מבנה המסד, ההגדרות נשמרות בעמודות קיימות שאין להן שימוש בסוג הזה:
//   pool (הנקודות שהשורדים מתחלקים בהן) – בעמודה target · players (כמה מתמודדים) – ב-ask_option
//   turn_mode (order – סדר קבוע שנקבע בהגרלה בתחילת השאלה · random – הגרלה בכל תור) – ב-target_prime (1 = random)
// time_limit_sec: הזמן לכל תור.
const MINES_CELLS = 9;                 // משבצות על הלוח
const MINES_MIN_ANSWERS = MINES_CELLS; // לפחות לוח מלא
const MINES_MAX_ANSWERS = 60;
const MINES_PLAYERS = 4;
const MINES_PLAYERS_MIN = 2;
const MINES_PLAYERS_MAX = 12;
const MINES_TURN_MODES = ['order', 'random'];
const MINES_POOL = 200;
const MINES_POOL_MAX = 10000;
const MINES_TURN = 10;
const MINES_TURN_MIN = 5;
const MINES_TURN_MAX = 60;
const MINES_TEXT_MAX = 24;
const MINES_WHY_MAX = 80;
const SCALES = ['percent', 'log', 'linear'];
const MIN_OPTIONS = 2;
const MAX_OPTIONS = 4;   // בטלפון מקישים 1–4

function clean(v) { return String(v ?? '').trim(); }
const blank = (v) => v === null || v === undefined || clean(v) === '';

function parseOptions(json) {
  try {
    const arr = JSON.parse(json || '[]');
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

// תשובה עם מדיה → השדה media (עם הכתובת), ובלי – שום שדה
const optMediaOut = (m) => (m ? { media: { ...m, url: '/media/' + m.file } } : {});

const numOrNull = (v) => (v == null ? null : Number(v));

// ---------- מדיה מצורפת לשאלה ----------
// mode: before = שלב בפני עצמו לפני השאלה · with = יחד עם נוסח השאלה · after = שלב בפני עצמו אחרי החשיפה
const MEDIA_KINDS = ['image', 'video', 'audio'];
const MEDIA_MODES = ['before', 'with', 'after'];
const MEDIA_CAPTION_MAX = 140;
const MEDIA_FILE_RE = /^[a-f0-9]{16,40}\.[a-z0-9]{2,5}$/;
const DEFAULT_TIME = 15;        // זמן המענה כברירת מחדל (שניות)
const PRE_MAX = 120;            // זמן מרבי להצגת השאלה / האפשרויות לפני המענה (שניות)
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

// ---------- תמונה / אודיו / וידאו בתוך תשובה (שאלה אמריקאית) ----------
// נשמר בתוך התשובה עצמה: options = [{text, percent, media: {file, kind, dur}}]. התשובה יכולה להיות גם בלי טקסט.
// dur – אורך הקטע בשניות (אודיו / וידאו), נמדד בדפדפן בזמן ההעלאה: לפיו השרת מתזמן את הסבב של הצגת התשובות (optionTour)
const OPT_DUR_DEF = 10;
const OPT_DUR_MAX = 180;
function parseOptMedia(m) {
  if (!m || typeof m !== 'object' || !MEDIA_FILE_RE.test(String(m.file || ''))) return null;
  const kind = MEDIA_KINDS.includes(m.kind) ? m.kind : 'image';
  const d = Math.round(Number(m.dur) * 10) / 10;
  return { file: String(m.file), kind, ...(kind === 'image' ? {} : { dur: d > 0 ? Math.min(OPT_DUR_MAX, Math.max(0.5, d)) : OPT_DUR_DEF }) };
}
const isPlayable = (o) => Boolean(o && o.media && o.media.kind !== 'image');
// איך קוראים לתשובה בלי טקסט (דוחות, אקסל, טלפון)
const OPT_KIND_NAME = { image: 'תמונה', video: 'סרטון', audio: 'קטע' };
const optLabel = (o, i) => (o && o.text) || (o && o.media ? `${OPT_KIND_NAME[o.media.kind]} ${i + 1}` : '');

// הסבב של הצגת התשובות, כשיש תשובה עם אודיו / וידאו: התשובות מוצגות אחת אחת, וכל קטע מתנגן עד סופו.
// מחזיר { items: [{at, ms}], sec } (אלפיות השנייה מתחילת השלב), או null כשאין מה לנגן
const TOUR = { lead: 1000, still: 3000, gap: 1300, tail: 2500 };
function optionTour(options) {
  if (!Array.isArray(options) || !options.some(isPlayable)) return null;
  let at = TOUR.lead;
  const items = options.map((o) => {
    const ms = isPlayable(o) ? Math.round(o.media.dur * 1000) : TOUR.still;
    const x = { at, ms };
    at += ms + TOUR.gap;
    return x;
  });
  return { items, sec: Math.ceil((at + TOUR.tail) / 1000) };
}

// שורה מטבלת questions → Question לפי SPEC. שורה בסוג קבוצתי ישן (למשל מהארכיון) – כמו הסוג החדש
function toQuestion(row) {
  if (!row) return null;
  const lt = legacyType(row.type).type;
  const type = TYPES.includes(lt) ? lt : 'choice';
  const hasOptions = type === 'choice' || type === 'poll';
  const mines = type === 'mines';
  const num = type === 'number';
  const wd = type === 'word';
  const t = num || wd ? extraOptions(row.options) : null;
  return {
    id: row.id,
    text: row.text,
    type,
    category: row.category || '',
    difficulty: row.difficulty ?? 2,
    time_limit_sec: row.time_limit_sec ?? DEFAULT_TIME,
    show_sec: row.show_sec ?? null,         // זמן הצגת השאלה / האפשרויות לפני המענה (null = לפי המשחק)
    options_sec: hasOptions ? row.options_sec ?? null : null,
    options: hasOptions ? parseOptions(row.options).map((o) => ({
      text: String(o.text ?? ''),
      percent: type === 'poll' || o.percent == null ? null : Number(o.percent),
      ...optMediaOut(type === 'choice' ? parseOptMedia(o.media) : null),
    }))
      : mines ? parseOptions(row.options).map((o) => ({ text: String(o.text ?? ''), ok: Boolean(o.ok), why: String(o.why ?? '') }))
        : [],
    pool: mines ? row.target ?? MINES_POOL : null,
    players: mines ? (row.ask_option >= MINES_PLAYERS_MIN ? row.ask_option : MINES_PLAYERS) : null,
    turn_mode: mines ? (row.target_prime ? 'random' : 'order') : null,
    answer_value: num ? numOrNull(row.answer_value) : null,
    unit: num ? row.unit || '' : '',
    scale: num ? row.scale || 'percent' : null,
    tolerance: num ? numOrNull(row.tolerance) : null,
    ask_option: type === 'poll' ? row.ask_option || 1 : null,
    target: type === 'boom' ? numOrNull(row.target) : null,
    target_prime: type === 'boom' ? (row.target_prime ? 1 : 0) : 0,
    // שאלת מספר: טווח לרמז · שאלת מילה: המילה, המסיחים, קוד התשובה ומספר האותיות (בשאר הסוגים – null)
    range_min: num ? t.range_min : null,
    range_max: num ? t.range_max : null,
    word: wd ? t.word : null,
    decoys: wd ? t.decoys : null,
    code: wd ? t.code : null,
    length: wd ? teams.lettersOf(t.word).length : null,
    media: parseMedia(row.media),
    needs_edit: row.needs_edit ? 1 : 0,
    created_at: row.created_at,
  };
}

// שאלת מספר / מילה: השדות שלה מעמודת options (אובייקט אחד במערך, או מערך ריק)
function extraOptions(json) {
  const o = parseOptions(json)[0];
  const x = o && typeof o === 'object' && !Array.isArray(o) ? o : {};
  const int = (v) => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
  const min = int(x.range_min);
  const max = int(x.range_max);
  const range = min !== null && max !== null;
  return {
    range_min: range ? min : null,
    range_max: range ? max : null,
    word: String(x.word ?? ''),
    decoys: String(x.decoys ?? ''),
    code: String(x.code ?? ''),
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
// סוג קבוצתי ישן (team_number / team_word) מתקבל ומומר ל-number / word (האופן הקבוצתי – legacyType, כשמוסיפים למשחק)
function validate(input = {}) {
  let type = clean(input.type) === '' ? 'choice' : clean(input.type);
  if (type === 'scored') type = 'choice';
  const legacy = Boolean(LEGACY_TYPES[type]);
  if (legacy) type = LEGACY_TYPES[type];
  const rawOptions = Array.isArray(input.options) ? input.options : [];
  const hasOptions = type === 'choice' || type === 'poll';
  const mines = type === 'mines';
  const numWord = type === 'number' || type === 'word';
  const q = {
    text: clean(input.text),
    type,
    category: clean(input.category),
    difficulty: blank(input.difficulty) ? 2 : Number(input.difficulty),
    time_limit_sec: blank(input.time_limit_sec) ? (mines ? MINES_TURN : legacy ? TEAM_SEC : DEFAULT_TIME) : Number(input.time_limit_sec),
    show_sec: blank(input.show_sec) ? null : Number(input.show_sec),
    options_sec: blank(input.options_sec) || !hasOptions ? null : Number(input.options_sec),
    options: hasOptions ? rawOptions
      .map((o) => (o && typeof o === 'object' ? o : { text: o }))
      .map((o) => ({ ...o, media: type === 'choice' ? parseOptMedia(o.media) : null }))
      .filter((o) => clean(o.text) !== '' || o.media)
      .map((o) => ({ text: clean(o.text), percent: type === 'poll' ? null : parsePercent(o.percent), ...(o.media ? { media: o.media } : {}) })) : [],
    answer_value: null,
    unit: '',
    scale: 'percent',
    tolerance: null,
    ask_option: 1,
    target: null,
    target_prime: 0,
    pool: null,
    players: null,
    turn_mode: null,
    range_min: null,
    range_max: null,
    word: null,
    decoys: null,
    code: null,
    length: null,
    media: mines ? [] : parseMedia(input.media),   // בשדה מוקשים אין מדיה
    needs_edit: !mines && !blank(input.needs_edit) && parseBool(input.needs_edit) ? 1 : 0,
  };
  // שאלה שהלקוח צריך להשלים: מותר לשמור אותה בלי תשובות. משחק לא מתחיל כל עוד לא השלימו אותה (services/game.js – unfinished)
  const open = Boolean(q.needs_edit);
  const errors = [];
  {
    const given = (Array.isArray(input.media) ? input.media : input.media ? [input.media] : [])
      .filter((m) => m && typeof m === 'object' && m.file);
    if (!mines && given.length > q.media.length) errors.push('אחד מקובצי המדיה אינו תקין, או שיש שני קבצים לאותו מועד');
  }
  if (type === 'choice' && rawOptions.some((o) => o && typeof o === 'object' && o.media && o.media.file && !parseOptMedia(o.media))) {
    errors.push('הקובץ של אחת התשובות אינו תקין');
  }
  if (!q.text) errors.push(type === 'word' ? 'חסר נוסח השאלה (הרמז)' : 'חסר נוסח השאלה');
  if (!TYPES.includes(q.type)) errors.push('סוג השאלה חייב להיות אמריקאית, שאלת מספר, שאלת מילה, סקר, בום או שדה מוקשים');

  if (hasOptions && !(open && !q.options.length) && (q.options.length < MIN_OPTIONS || q.options.length > MAX_OPTIONS)) {
    errors.push(`לשאלה צריכות להיות בין ${MIN_OPTIONS} ל-${MAX_OPTIONS} תשובות`);
  }
  if (q.type === 'choice') {
    q.options.forEach((o, i) => {
      if (!Number.isInteger(o.percent) || o.percent < 0 || o.percent > 100) {
        errors.push(`האחוז של תשובה ${i + 1} חייב להיות מספר בין 0 ל-100`);
      }
    });
    if (!open && q.options.length && !q.options.some((o) => o.percent > 0)) {
      errors.push('לפחות לתשובה אחת צריך להיות אחוז גבוה מ-0');
    }
  }
  if (q.type === 'number') {
    q.answer_value = parseNumber(input.answer_value);
    q.unit = clean(input.unit);
    q.scale = blank(input.scale) ? 'percent' : clean(input.scale);
    q.tolerance = parseNumber(input.tolerance);
    if ((q.answer_value === null && !open) || Number.isNaN(q.answer_value)) errors.push('חסר ערך האמת (מספר)');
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
    validateRange(input, q, errors);
  }
  if (q.type === 'word' && open && blank(input.word)) Object.assign(q, { word: '', decoys: '', code: '', length: 0 });
  else if (q.type === 'word') validateWord(input, q, errors);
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
  if (mines) {
    // תשובות: מקבלים גם {text, ok}, גם {text, percent} (מעל 0 = נכונה) וגם טקסט בלבד (= נכונה). שורות ריקות – מדלגים
    q.options = rawOptions.map((o) => {
      const c = o && typeof o === 'object' ? o : { text: o };
      const ok = c.ok !== undefined ? parseBool(c.ok) : c.percent !== undefined ? (Number(c.percent) > 0 ? 1 : 0) : 1;
      return { text: clean(c.text), ok, why: ok ? '' : clean(c.why).replace(/\s+/g, ' ') };
    }).filter((c) => c.text);
    const nSafe = q.options.filter((c) => c.ok).length;
    const n = q.options.length;
    if (n < MINES_MIN_ANSWERS) errors.push(`בשדה מוקשים צריך לפחות ${MINES_MIN_ANSWERS} תשובות (לוח מלא) – יש ${n}`);
    if (n > MINES_MAX_ANSWERS) errors.push(`עד ${MINES_MAX_ANSWERS} תשובות בשאלה`);
    if (q.options.some((c) => c.text.length > MINES_TEXT_MAX)) errors.push(`הטקסט בכל תשובה – עד ${MINES_TEXT_MAX} תווים`);
    if (q.options.some((c) => c.why.length > MINES_WHY_MAX)) errors.push(`ההסבר למוקש – עד ${MINES_WHY_MAX} תווים`);
    // תשובות עם אותו טקסט – מותר (בטופס מוצגת אזהרה בלבד)
    if (n && nSafe < 1) errors.push('צריכה להיות לפחות תשובה נכונה אחת');
    if (n && nSafe === n) errors.push('צריך לפחות מוקש אחד');
    const pool = parseNumber(input.pool);
    q.pool = pool === null ? MINES_POOL : pool;
    if (!Number.isInteger(q.pool) || q.pool < 1 || q.pool > MINES_POOL_MAX) errors.push(`הנקודות לחלוקה חייבות להיות מספר שלם בין 1 ל-${MINES_POOL_MAX}`);
    const players = parseNumber(input.players);
    q.players = players === null ? MINES_PLAYERS : players;
    if (!Number.isInteger(q.players) || q.players < MINES_PLAYERS_MIN || q.players > MINES_PLAYERS_MAX) {
      errors.push(`מספר המתמודדים חייב להיות בין ${MINES_PLAYERS_MIN} ל-${MINES_PLAYERS_MAX}`);
    }
    q.turn_mode = blank(input.turn_mode) ? 'order' : clean(input.turn_mode);
    if (!MINES_TURN_MODES.includes(q.turn_mode)) errors.push('סדר התורות חייב להיות order (לפי הסדר) או random (הגרלה בכל תור)');
  }
  if (![1, 2, 3].includes(q.difficulty)) errors.push('רמת הקושי חייבת להיות 1, 2 או 3');
  if (mines) {
    if (!Number.isInteger(q.time_limit_sec) || q.time_limit_sec < MINES_TURN_MIN || q.time_limit_sec > MINES_TURN_MAX) {
      errors.push(`הזמן לכל תור חייב להיות בין ${MINES_TURN_MIN} ל-${MINES_TURN_MAX} שניות`);
    }
  } else if (numWord) {
    if (!Number.isInteger(q.time_limit_sec) || q.time_limit_sec < 5 || q.time_limit_sec > NUMWORD_SEC_MAX) {
      errors.push(`זמן המענה חייב להיות בין 5 ל-${NUMWORD_SEC_MAX} שניות`);
    }
  } else if (!Number.isInteger(q.time_limit_sec) || q.time_limit_sec < 5 || q.time_limit_sec > 120) {
    errors.push('זמן המענה חייב להיות בין 5 ל-120 שניות');
  }
  const preOk = (v) => v === null || (Number.isInteger(v) && v >= 0 && v <= PRE_MAX);
  if (!preOk(q.show_sec)) errors.push(`זמן הצגת השאלה חייב להיות בין 0 ל-${PRE_MAX} שניות`);
  if (!preOk(q.options_sec)) errors.push(`זמן הצגת האפשרויות חייב להיות בין 0 ל-${PRE_MAX} שניות`);
  return { q, errors };
}

// שאלת מספר: הטווח לרמז (לא חובה) – שני מספרים שלמים, הראשון קטן מהשני, וערך האמת בתוכו. ממלא את q ומוסיף שגיאות
function validateRange(input, q, errors) {
  const min = parseNumber(input.range_min);
  const max = parseNumber(input.range_max);
  if ((min === null) !== (max === null)) {
    errors.push('בטווח לרמז צריך למלא את שני הערכים (או להשאיר את שניהם ריקים)');
    return;
  }
  if (min === null) return;
  q.range_min = min;
  q.range_max = max;
  if (!Number.isSafeInteger(min) || !Number.isSafeInteger(max)) errors.push('הטווח לרמז – מספרים שלמים');
  else if (min >= max) errors.push('בטווח לרמז הערך הראשון חייב להיות קטן מהשני');
  else if (Number.isFinite(q.answer_value) && (q.answer_value < min || q.answer_value > max)) errors.push('ערך האמת חייב להיות בתוך הטווח שברמז');
}

// שאלת מילה: המילה, האותיות המסיחות וקוד התשובה (ראו למעלה). ממלא את q ומוסיף שגיאות
function validateWord(input, q, errors) {
  // באנגלית – אותיות גדולות (כמו על המקשים). עברית לא משתנה
  const word = clean(input.word).toUpperCase();
  const chars = [...word];
  q.word = word;
  if (!word) errors.push('חסרה המילה');
  else if (!chars.every(teams.isLetter)) errors.push('המילה – אותיות בלבד, בעברית או באנגלית (בלי רווחים, ניקוד, מספרים או סימנים)');
  else if (chars.some(teams.isHebrew) && chars.some(teams.isLatin)) errors.push('המילה – כולה בעברית או כולה באנגלית');
  else if (chars.length < teams.WORD_MIN || chars.length > teams.WORD_MAX) {
    errors.push(`המילה חייבת להיות ${teams.WORD_MIN} עד ${teams.WORD_MAX} אותיות`);
  }
  // מסיחים: מחרוזת (או מערך) של אותיות; רווחים ופסיקים – מדלגים. סופיות → הצורה הרגילה (כמו על האריח). כפילויות – פעם אחת
  const rawDecoys = (Array.isArray(input.decoys) ? input.decoys.join('') : String(input.decoys ?? '')).replace(/[\s,.;:/|\-–]+/g, '');
  const dchars = [...rawDecoys];
  const uniq = [...new Set(teams.lettersOf(word))];
  if (!dchars.every(teams.isLetter)) errors.push('האותיות המסיחות – אותיות בלבד (עברית או אנגלית)');
  const decoys = [...new Set(teams.lettersOf(rawDecoys))];
  q.decoys = decoys.join('');
  const inWord = decoys.filter((l) => uniq.includes(l));
  if (inWord.length) errors.push(`אות מסיחה לא יכולה להיות אות שבמילה (${inWord.join(', ')})`);
  const room = teams.TILES - uniq.length;
  if (decoys.length - inWord.length > room) {
    errors.push(`יותר מדי אותיות מסיחות – יש מקום ל-${room} (${teams.TILES} אריחים פחות ${uniq.length} האותיות השונות שבמילה)`);
  }
  // קוד התשובה (לא חובה): נבדק רק כשהמילה תקינה
  q.code = teams.cleanCode(input.code);
  const wordOk = word && chars.every(teams.isLetter) && chars.length >= teams.WORD_MIN && chars.length <= teams.WORD_MAX;
  const codeErr = wordOk ? teams.codeProblem(word, q.code) : '';
  if (codeErr) errors.push(codeErr);
  q.length = teams.lettersOf(word).length;
}

// עמודת options של שאלת מספר / מילה: מילה – [{word, decoys, code}]; מספר – [{range_min, range_max}], או [] בלי טווח
function extraJson(q) {
  if (q.type === 'word') return [{ word: q.word ?? '', decoys: q.decoys ?? '', code: q.code ?? '' }];
  return q.range_min != null && q.range_max != null ? [{ range_min: q.range_min, range_max: q.range_max }] : [];
}

const COLUMNS = ['text', 'type', 'options', 'category', 'difficulty', 'time_limit_sec',
  'answer_value', 'unit', 'scale', 'tolerance', 'ask_option', 'target', 'target_prime', 'media',
  'show_sec', 'options_sec', 'needs_edit'];
// בשדה מוקשים: ask_option = מספר המתמודדים, target = הנקודות לחלוקה, target_prime = הגרלה בכל תור (ראו למעלה).
// בשאלת מספר / מילה: options = השדות שלה (extraJson); בשאלת מילה answer_value = NULL ואין יחידה
const values = (q) => {
  const mines = q.type === 'mines';
  const numWord = q.type === 'number' || q.type === 'word';
  const wd = q.type === 'word';
  return [q.text, q.type, JSON.stringify(numWord ? extraJson(q) : q.options), q.category, q.difficulty, q.time_limit_sec,
    wd ? null : q.answer_value, wd ? '' : q.unit, q.scale || 'percent', q.tolerance,
    mines ? q.players ?? MINES_PLAYERS : q.ask_option || 1,
    mines ? q.pool ?? MINES_POOL : q.target,
    mines ? (q.turn_mode === 'random' ? 1 : 0) : q.target_prime ? 1 : 0,
    mediaJson(q.media), q.show_sec ?? null, q.options_sec ?? null, q.needs_edit ? 1 : 0];
};

// הערכים לעדכון של שורה קיימת (table: questions / idea_questions). בשאלת מספר / מילה שנשארת באותו סוג –
// שדות ישנים שב-options (למשל team_points, hit_bonus, burn_sec מהשאלה הקבוצתית) נשמרים, ורק השדות של הסוג מתעדכנים
const OWN_KEYS = ['range_min', 'range_max', 'word', 'decoys', 'code'];
function valuesFor(table, id, q) {
  const vals = values(q);
  if (q.type !== 'number' && q.type !== 'word') return vals;
  const row = db.prepare(`SELECT type, options FROM ${table === 'idea_questions' ? 'idea_questions' : 'questions'} WHERE id = ?`).get(Number(id));
  const old = row && legacyType(row.type).type === q.type ? parseOptions(row.options)[0] : null;
  if (!old || typeof old !== 'object' || Array.isArray(old)) return vals;
  const extra = Object.fromEntries(Object.entries(old).filter(([k]) => !OWN_KEYS.includes(k)));
  if (!Object.keys(extra).length) return vals;
  vals[2] = JSON.stringify([{ ...extra, ...(extraJson(q)[0] || {}) }]);
  return vals;
}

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
    .run(...valuesFor('questions', id, q), id).changes;
}

// ---------- שינוי סוג של שאלה שכבר שוחקה ----------
// המאגר כללי – כל שאלה אפשר לשנות בכל זמן. אבל משחק שכבר שיחק את השאלה (יש לה בו תשובות, או שהמשחק כבר עבר אותה)
// צריך להמשיך לראות אותה כפי ששוחקה: אחרת הדוח, התשובות והסבב השמור שלו לא מתאימים לסוג החדש.
// לכן לפני שינוי סוג / מספר תשובות נוצר העתק שמור של הגרסה הישנה (history_of = השאלה במאגר; לא מוצג במאגר),
// והמשחקים האלה – הפריט, התשובות והמצב השמור של הסבב (שדה מוקשים / קבוצתי) – עוברים אליו.
// השאלה במאגר נשארת עם אותו מזהה, ומשחקים שעוד לא הגיעו אליה מקבלים את הגרסה החדשה. באיפוס משחק לטיוטה
// הוא חוזר לגרסה שבמאגר (releasePlayed). שאלה שמוצגת עכשיו במשחק פעיל – לא (שגיאה עם status 409).
// נקרא בתוך טרנזקציה. מחזיר את מספר המשחקים שעברו להעתק
class QuestionError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}
const parseJson = (s) => { try { return s ? JSON.parse(s) : null; } catch { return null; } };

// המשחקים שהשאלה משובצת בהם, עם המקום שלה במשחק (idx – כמו index של items() ב-services/game.js)
const gamesOf = (id) => db.prepare(`SELECT g.id, g.name, g.status, g.current_q_index,
    (SELECT COUNT(*) FROM game_questions x WHERE x.game_id = g.id AND x.position < gq.position) AS idx
  FROM game_questions gq JOIN games g ON g.id = gq.game_id WHERE gq.question_id = ?`).all(id);
// משחק פעיל שהשאלה מוצגת בו ברגע זה (הפריט הנוכחי) – אז לא מחליפים אותה בשאלה אחרת. null = אין
const liveNow = (id) => gamesOf(id).find((g) => g.status === 'live' && g.idx === g.current_q_index) || null;

const inLive = (id) => gamesOf(id).some((g) => g.status === 'live');

// העברת ההפניות מהשאלה from לשאלה to: כל התשובות, הפריט במשחקים (gameIds; ברירת מחדל – בכל המשחקים),
// ומזהה השאלה שבמצב השמור של הסבבים (תוצאות קבוצתיות, לוח שדה המוקשים) של המשחקים האלה. נקרא בתוך טרנזקציה
function moveRefs(from, to, gameIds = null) {
  const ids = gameIds ?? db.prepare('SELECT game_id FROM game_questions WHERE question_id = ?').all(from).map((r) => r.game_id);
  db.prepare('UPDATE answers SET question_id = ? WHERE question_id = ?').run(to, from);
  const setItem = db.prepare('UPDATE game_questions SET question_id = ? WHERE game_id = ? AND question_id = ?');
  const setTeams = db.prepare('UPDATE games SET team_state = ? WHERE id = ?');
  const setMines = db.prepare('UPDATE chapters SET mines = ? WHERE id = ?');
  for (const gid of ids) {
    setItem.run(to, gid, from);
    const ts = parseJson(db.prepare('SELECT team_state FROM games WHERE id = ?').get(gid)?.team_state);
    if (ts) {
      let changed = false;
      for (const r of [ts.cur, ...Object.values(ts.rounds || {})]) if (r && r.qid === from) { r.qid = to; changed = true; }
      if (changed) setTeams.run(JSON.stringify(ts), gid);
    }
    for (const c of db.prepare('SELECT id, mines FROM chapters WHERE game_id = ? AND mines IS NOT NULL').all(gid)) {
      const st = parseJson(c.mines);
      if (st && st.qid === from) setMines.run(JSON.stringify({ ...st, qid: to }), c.id);
    }
  }
}

// גם במחיקה מהמאגר (routes/questions.js): המשחקים ששיחקו את השאלה עוברים להעתק השמור, והשאלה עצמה עוברת לארכיון.
// action – מה מנסים לעשות, להודעת השגיאה כשהשאלה מוצגת עכשיו במשחק פעיל
function keepPlayed(id, action = 'לשנות לה את הסוג') {
  const games = gamesOf(id).filter((g) => (g.status !== 'draft' && g.idx <= g.current_q_index)
    || db.prepare('SELECT 1 FROM answers WHERE game_id = ? AND question_id = ? LIMIT 1').get(g.id, id));
  const now = games.find((g) => g.status === 'live' && g.idx === g.current_q_index);
  if (now) throw new QuestionError(`השאלה מוצגת עכשיו במשחק "${now.name}". אפשר ${action} אחרי שהמשחק יעבור לשאלה הבאה`, 409);
  const answered = db.prepare('SELECT 1 FROM answers WHERE question_id = ? LIMIT 1').get(id);
  if (!games.length && !answered) return 0;

  // ההעתק: כל העמודות כמו שהן (גם הבעלים וזמן היצירה). העתק של העתק – מצביע לשאלה שבמאגר
  const cols = db.prepare('PRAGMA table_info(questions)').all().map((c) => c.name).filter((c) => c !== 'id' && c !== 'history_of');
  const copy = Number(db.prepare(`INSERT INTO questions (${cols.join(', ')}, history_of)
    SELECT ${cols.join(', ')}, COALESCE(history_of, id) FROM questions WHERE id = ?`).run(id).lastInsertRowid);
  // התשובות שייכות לגרסה ששוחקה – כולן עוברות; הפריט – רק במשחקים ששיחקו אותה
  moveRefs(id, copy, games.map((g) => g.id));
  return games.length;
}

// משחק שאופס לטיוטה: שאלות שהוחלפו בו בהעתק שמור (keepPlayed) חוזרות לגרסה שבמאגר – אם היא עדיין שם.
// נקרא בתוך הטרנזקציה של האיפוס, אחרי שהתוצאות נשמרו בריצה הקודמת ונמחקו
function releasePlayed(gameId) {
  const rows = db.prepare(`SELECT gq.question_id AS copy, c.history_of AS orig FROM game_questions gq
    JOIN questions c ON c.id = gq.question_id JOIN questions o ON o.id = c.history_of
    WHERE gq.game_id = ? AND o.history_of IS NULL`).all(gameId);
  const has = db.prepare('SELECT 1 FROM game_questions WHERE game_id = ? AND question_id = ?');
  const set = db.prepare('UPDATE game_questions SET question_id = ? WHERE game_id = ? AND question_id = ?');
  for (const r of rows) if (!has.get(gameId, r.orig)) set.run(r.orig, gameId, r.copy);
}

// ---------- עריכה מרוכזת (מאגר השאלות ורשימות הרעיונות) ----------
// set: { time_limit_sec?, difficulty?, category?, media_sec?, needs_edit? } – רק השדות שנשלחו משתנים (category: '' = הסרה)
// מחזיר { set: השדות לשינוי, error }
function parseBulk(input = {}) {
  const has = (k) => input[k] !== undefined && input[k] !== null && input[k] !== '';
  const set = {};
  const errors = [];
  if (has('time_limit_sec')) {
    const t = Number(input.time_limit_sec);
    if (!Number.isInteger(t) || t < 5 || t > 120) errors.push('זמן המענה חייב להיות בין 5 ל-120 שניות');
    else set.time_limit_sec = t;
  }
  if (has('difficulty')) {
    const d = Number(input.difficulty);
    if (![1, 2, 3].includes(d)) errors.push('רמת הקושי חייבת להיות 1, 2 או 3');
    else set.difficulty = d;
  }
  if (has('media_sec')) {
    const m = Number(input.media_sec);
    if (!Number.isInteger(m) || m < 0 || m > 120) errors.push('זמן הצגת התמונה חייב להיות בין 0 ל-120 שניות');
    else set.media_sec = m;
  }
  if (input.category !== undefined && input.category !== null) {
    const c = clean(input.category);
    if (c.length > 60) errors.push('שם הקטגוריה ארוך מדי');
    else set.category = c;
  }
  if (has('needs_edit')) set.needs_edit = parseBool(input.needs_edit) ? 1 : 0;
  if (!errors.length && !Object.keys(set).length) errors.push('לא נבחר מה לשנות');
  return { set, error: errors.join(' · ') };
}

// השאלה אחרי השינוי המרוכז. זמן מענה לא חל על שאלות בום (אין להן זמן כולל) ולא על שדה מוקשים (שם הזמן הוא לכל תור) –
// שתיהן נספרות ב-skipped_boom. שאלת מספר / מילה מקבלת את זמן המענה (בכל האופנים); media_sec – רק לתמונות
// needs_edit: שדה מוקשים ושאלה במשחק פעיל (locked) לא מסומנות, ומשאלה שאין בה עדיין תשובה הסימון לא יורד – נספרות ב-skipped_flag
function applyBulk(q, set, locked) {
  const next = { ...q };
  const skippedBoom = set.time_limit_sec !== undefined && (q.type === 'boom' || q.type === 'mines');
  if (set.time_limit_sec !== undefined && !skippedBoom) next.time_limit_sec = set.time_limit_sec;
  if (set.difficulty !== undefined) next.difficulty = set.difficulty;
  if (set.category !== undefined) next.category = set.category;
  if (set.media_sec !== undefined) next.media = (q.media || []).map((m) => (m.kind === 'image' ? { ...m, sec: set.media_sec } : m));
  let skippedFlag = false;
  if (set.needs_edit !== undefined && Boolean(set.needs_edit) !== Boolean(q.needs_edit)) {
    skippedFlag = set.needs_edit ? q.type === 'mines' || Boolean(locked) : validate({ ...next, needs_edit: 0 }).errors.length > 0;
    if (!skippedFlag) next.needs_edit = set.needs_edit;
  }
  return { next, skippedBoom, skippedFlag };
}

// עדכון מרוכז בטרנזקציה אחת (הכול או כלום).
// load(id) – השאלה, או null אם אסור / לא קיימת (מדלגים); save(id, q) – שמירה. locked(id) – השאלה במשחק פעיל. מחזיר { changed, skipped_boom, skipped_flag }
function bulkUpdate(ids, input, { load, save, locked = () => false }) {
  const list = [...new Set((Array.isArray(ids) ? ids : []).map(Number).filter((n) => Number.isInteger(n) && n > 0))];
  if (!list.length) throw Object.assign(new Error('לא נבחרו שאלות'), { status: 400 });
  const { set, error } = parseBulk(input || {});
  if (error) throw Object.assign(new Error(error), { status: 400 });
  let changed = 0;
  let skippedBoom = 0;
  let skippedFlag = 0;
  db.exec('BEGIN');
  try {
    for (const id of list) {
      const q = load(id);
      if (!q) continue;
      const { next, skippedBoom: skipped, skippedFlag: noFlag } = applyBulk(q, set, set.needs_edit && locked(id));
      if (skipped) skippedBoom++;
      if (noFlag) skippedFlag++;
      save(id, next);
      changed++;
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  return { changed, skipped_boom: skippedBoom, skipped_flag: skippedFlag };
}

module.exports = {
  TYPES, TEAM_TYPES, LEGACY_TYPES, MODES, TEAM_SEC, NUMWORD_SEC_MAX, SCALES, MIN_OPTIONS, MAX_OPTIONS, DEFAULT_TIME, MINES_CELLS, MINES_POOL, MEDIA_KINDS, MEDIA_MODES, BOOM_MAX, parseMedia, parseOptMedia, optionTour, optLabel, clean, parseOptions, parsePercent, parseNumber, parseBool,
  legacyType, modeOf, toQuestion, getQuestion, validate, insertQuestion, updateQuestion, ownerOf, COLUMNS, values, valuesFor, bulkUpdate,
  QuestionError, keepPlayed, releasePlayed, moveRefs, liveNow, inLive,
};
