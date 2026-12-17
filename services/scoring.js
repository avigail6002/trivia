// חישוב דיוק, ניקוד, חום בבום ומכסת הדחה – docs/SPEC-v3.md סעיפים 3, 4, 5, 6 ו-14.3, docs/SPEC-modes.md סעיף 5
//
// דיוק (0..1):
//   choice           percent / 100
//   number percent   max(0, 1 − |g − t| / (|t| × T/100))      T ברירת מחדל 100. t=0 → ליניארי עם טווח T
//   number log       max(0, 1 − |ln(g / t)| / ln(K))          K ברירת מחדל 10. g, t באותו סימן (שניהם שליליים → |g|/|t|);
//                                                             סימנים שונים או 0 → 0 (אלא אם g=t)
//   number linear    max(0, 1 − |g − t| / range)
//   poll (הערכה)     ליניארי, טווח 50, מול אחוז המצביעים בפועל ל-ask_option
//   word             (h + 0.5·p) / max(n, m) – shared/wordScore.mjs. הניחוש = ספרות 1–9 על לוח 9 האותיות (decodeWord)
//   boom (מספר)      max(0, 1 − |g − t| / |t|)                t=0 → טווח 9
// ניקוד: 1000 × (85% × דיוק + 15% × מהירות) + (דיוק = 1 ? בונוס_פגיעה : 0) – נשמר ללא עיגול. דיוק 0 → 0 נקודות
// מהירות (0..1): עד 2000ms → 1, אחר כך max(0, limit − ms) / (limit − 2000)
// בחשיפה: accuracyFirst – מי שדייק יותר לעולם לא מקבל פחות ממי שדייק פחות וענה מהר יותר

const { accuracyFirst } = require('../shared/accuracyFirst.mjs');
const { normalizeLetters, withFinal, wordSimilarity, wordTrend } = require('../shared/wordScore.mjs');

const FAST_MS = 2000;
const MAX_POINTS = 1000;
const ACC_SHARE = 0.85;
const SPEED_SHARE = 0.15;
const CORRECT_FROM = 0.9;
const POLL_RANGE = 50;
const DEFAULT_EXACT_BONUS = 200;
const DEFAULT_TOLERANCE = { percent: 100, log: 10 };

// מדרגות הטמפרטורה – משותף לשרת, למסך ולטלפון (min באחוזים)
// 100% בדיוק = "אש" (רק עליו מסמנים V). 90–99 = רותח, בלי V
const BANDS = [
  { min: 100, name: 'אש', color: '#FF1F1F' },
  { min: 90, name: 'רותח', color: '#FF3B1F' },
  { min: 70, name: 'חם', color: '#FF8A1F' },
  { min: 40, name: 'פושר', color: '#F2C14E' },
  { min: 15, name: 'קר', color: '#4FB3E8' },
  { min: 0, name: 'קפוא', color: '#2F6FD6' },
];

// מדרגה לפי אחוז (0..100)
function band(percent) {
  const p = Number(percent) || 0;
  return BANDS.find((b) => p >= b.min) || BANDS[BANDS.length - 1];
}

// מדרגה לפי דיוק/חום (0..1)
const bandOf = (acc) => band((Number(acc) || 0) * 100);

const clamp01 = (x) => Math.min(1, Math.max(0, x));

function toleranceOf(q) {
  const tol = q.tolerance == null || q.tolerance === '' ? null : Number(q.tolerance);
  if (Number.isFinite(tol) && tol > 0) return tol;
  return DEFAULT_TOLERANCE[q.scale || 'percent'] ?? null;
}

function linear(g, t, range) {
  if (!(range > 0)) return g === t ? 1 : 0;
  return clamp01(1 - Math.abs(g - t) / range);
}

function numberAccuracy(q, g) {
  const t = Number(q.answer_value);
  if (!Number.isFinite(t) || !Number.isFinite(g)) return 0;
  const scale = q.scale || 'percent';
  const tol = toleranceOf(q);
  if (scale === 'log') {
    if (g === t) return 1;
    if (!((g > 0 && t > 0) || (g < 0 && t < 0))) return 0;   // שניהם שליליים: g / t = |g| / |t|
    const k = tol > 1 ? tol : DEFAULT_TOLERANCE.log;
    return clamp01(1 - Math.abs(Math.log(g / t)) / Math.log(k));
  }
  if (scale === 'linear') return linear(g, t, tol);
  // percent (ברירת מחדל). ערך אמת 0: אי אפשר לחשב אחוזים – ליניארי עם טווח T
  const T = tol || DEFAULT_TOLERANCE.percent;
  if (t === 0) return linear(g, t, T);
  return clamp01(1 - Math.abs(g - t) / (Math.abs(t) * T / 100));
}

// שאלת מילה: board = { tiles: 9 אותיות (מקשים 1–9), letters: אותיות התשובה (בסיסיות) }.
// digits – טקסט / מספר של בדיוק letters.length ספרות, כל ספרה 1–9 על אריח לא ריק. אחרת null.
// מחזיר { digits, letters (של הניחוש), text (עם סופית) }
function decodeWord(board, digits) {
  if (!board || !Array.isArray(board.tiles) || !Array.isArray(board.letters) || !board.letters.length) return null;
  const s = typeof digits === 'number' ? (Number.isSafeInteger(digits) && digits > 0 ? String(digits) : '')
    : typeof digits === 'string' ? digits.trim() : '';
  if (s.length !== board.letters.length || !/^[1-9]+$/.test(s)) return null;
  const letters = [];
  for (const d of s) {
    const l = normalizeLetters(board.tiles[Number(d) - 1])[0];
    if (!l) return null;
    letters.push(l);
  }
  return { digits: s, letters, text: withFinal(letters) };
}

// הניקוד של הקשת מילה: { digits, letters, text, score, percent, exact, hits, nears, marks, n, m } או null אם ההקשה לא תקינה
function wordScore(board, digits) {
  const d = decodeWord(board, digits);
  return d ? { ...d, ...wordSimilarity(d.letters, board.letters) } : null;
}

// accuracy(question, value, pollPercent?)
//   choice: value = הספרה שהוקשה (1..n)
//   number: value = המספר
//   word:   value = הספרות שהוקשו (מול question.board)
//   poll:   value = ההערכה (אחוז), pollPercent = אחוז המצביעים בפועל ל-ask_option
//   boom:   value = הניחוש (החום מול question.target)
function accuracy(q, value, pollPercent) {
  if (!q) return 0;
  const v = Number(value);
  switch (q.type) {
    case 'choice': {
      const opt = Array.isArray(q.options) ? q.options[v - 1] : null;
      return opt && opt.percent != null ? clamp01(Number(opt.percent) / 100) : 0;
    }
    case 'number':
      return numberAccuracy(q, v);
    case 'poll':
      return Number.isFinite(v) ? linear(v, Number(pollPercent) || 0, POLL_RANGE) : 0;
    case 'word':
      return q.board ? (wordScore(q.board, value)?.score ?? 0) : 0;
    case 'boom':
      return q.target == null ? 0 : boomHeat(v, q.target);
    default:
      return 0;
  }
}

// מהירות (0..1). ms = זמן התגובה, limitSec = מגבלת הזמן בשניות
function speed(ms, limitSec) {
  const t = Math.max(0, Number(ms) || 0);
  if (t <= FAST_MS) return 1;
  const limit = Math.max(0, Number(limitSec) || 0) * 1000;
  if (limit <= FAST_MS) return 0;
  return clamp01((limit - t) / (limit - FAST_MS));
}

// נקודות לשאלה (REAL, ללא עיגול). תשובה שגויה לגמרי לא מזכה בנקודות מהירות
function points(acc, ms, limitSec, exactBonus = DEFAULT_EXACT_BONUS) {
  const a = clamp01(Number(acc) || 0);
  if (a === 0) return 0;
  return MAX_POINTS * (ACC_SHARE * a + SPEED_SHARE * speed(ms, limitSec)) + (a === 1 ? Number(exactBonus) || 0 : 0);
}

const isCorrect = (acc) => Number(acc) >= CORRECT_FROM;

// חום בבום: יחסי (ליניארי) למרחק מהתשובה, ביחס לתשובה עצמה. 1 = פגיעה, 0 = רחוק ממנה כגודלה (0, או כפול ממנה ומעלה).
// כך הגובה במסך פרופורציוני: יעד 2700, ניחוש 400 ← כ-15% (שביעית). כל ניחוש קרוב יותר תמיד חם יותר
function boomHeat(guess, target) {
  const g = Number(guess);
  const t = Number(target);
  if (!Number.isFinite(g) || !Number.isFinite(t)) return 0;
  const span = Math.abs(t) || 9;   // יעד 0: אין גודל להשוות אליו – הסקאלה של ספרה אחת
  return clamp01(1 - Math.abs(g - t) / span);
}

// מגמה בבום – לפי המרחק עצמו ולא לפי החום: מעבר לכפול מהיעד החום כבר 0, ועדיין רואים התקרבות / התרחקות
function boomTrend(prevGuess, guess, target) {
  if (prevGuess == null) return null;
  const t = Number(target);
  return trend(-Math.abs(Number(prevGuess) - t), -Math.abs(Number(guess) - t));
}

// השוואה לניחוש הקודם
function trend(prevHeat, heat) {
  if (prevHeat == null) return null;
  if (heat > prevHeat) return 'warmer';
  if (heat < prevHeat) return 'colder';
  return 'same';
}

// כמה מודחים בשאלה: round((n − finalists) / r), לא יותר מ-n − finalists ולא פחות מ-0
function elimQuota(n, r, finalists = 2) {
  const spare = Math.max(0, (Number(n) || 0) - finalists);
  if (!spare) return 0;
  const left = Math.max(1, Number(r) || 0);
  return Math.min(spare, Math.max(0, Math.round(spare / left)));
}

function isPrime(n) {
  if (!Number.isInteger(n) || n < 2) return false;
  if (n % 2 === 0) return n === 2;
  for (let d = 3; d * d <= n; d += 2) if (n % d === 0) return false;
  return true;
}

// הגרלת יעד לבום: 1000..9999 (ראשוני בלבד אם prime)
function drawTarget(prime = false, rnd = Math.random) {
  for (;;) {
    const n = 1000 + Math.floor(rnd() * 9000);
    if (!prime || isPrime(n)) return n;
  }
}

module.exports = {
  BANDS, band, bandOf, accuracy, speed, points, accuracyFirst, isCorrect, boomHeat, boomTrend, trend, elimQuota,
  isPrime, drawTarget, toleranceOf, decodeWord, wordScore, wordSimilarity, wordTrend, normalizeLetters,
  FAST_MS, MAX_POINTS, ACC_SHARE, SPEED_SHARE, CORRECT_FROM, POLL_RANGE, DEFAULT_EXACT_BONUS,
};
