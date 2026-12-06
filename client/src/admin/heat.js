// קבועים ונוסחאות משותפים למערכת הניהול (לפי docs/SPEC-v3.md)
// הנוסחאות כאן משמשות לתצוגה מקדימה בלבד – החישוב המחייב נעשה בשרת (services/scoring.js)

// 100% בדיוק = "אש" (רק עליו V). 90–99 = רותח
export const BANDS = [
  { min: 100, name: 'אש', color: '#E8121B', ink: '#fff' },
  { min: 90, name: 'רותח', color: '#FF3B1F', ink: '#fff' },
  { min: 70, name: 'חם', color: '#FF8A1F', ink: '#fff' },
  { min: 40, name: 'פושר', color: '#F2C14E', ink: '#3a2a00' },
  { min: 15, name: 'קר', color: '#4FB3E8', ink: '#06283d' },
  { min: 0, name: 'קפוא', color: '#2F6FD6', ink: '#fff' },
];

// percent: 0–100
export function bandOf(percent) {
  const p = Number(percent) || 0;
  return BANDS.find((b) => p >= b.min) || BANDS[BANDS.length - 1];
}
// acc / heat: 0–1
export const bandOfAcc = (acc) => bandOf((Number(acc) || 0) * 100);

// ---------- סוגי שאלות (§2) ----------
export const QTYPES = {
  choice: { label: 'אמריקאית', icon: '🎯', desc: '2–4 תשובות, לכל תשובה אחוז קרבה' },
  number: { label: 'מספרית', icon: '🔢', desc: 'מקישים מספר וסולמית · הדיוק לפי המרחק מהאמת' },
  poll: { label: 'סקר', icon: '📊', desc: 'מצביעים, ואז מעריכים כמה אחוז בחרו בתשובה מסוימת' },
  boom: { label: 'בום', icon: '💥', desc: 'מספר סודי (4 ספרות או יותר) · מסיים את הפרק' },
};
export const TYPE_ORDER = ['choice', 'number', 'poll', 'boom'];
// תאימות לנתונים ישנים: scored → choice
export const typeOf = (t) => (t === 'scored' || !t ? 'choice' : t);
export const isBoom = (q) => typeOf(q?.type) === 'boom';

// ---------- סולמות לשאלה מספרית (§3) ----------
export const SCALES = {
  percent: {
    label: 'אחוז קרבה', def: 100, tolLabel: 'אחוז טעות שבו הדיוק מגיע ל-0 (T)', tolUnit: '%',
    explain: 'כל שחקן מנוקד לפי כמה אחוזים הוא רחוק מהתשובה. עם T=100%, מי שטעה בכפליים או יותר מקבל 0. מתאים לרוב השאלות.',
  },
  log: {
    label: 'יחסי (לוגריתמי)', def: 10, tolLabel: 'פי כמה צריך לטעות כדי לקבל 0 (K)', tolUnit: 'פי',
    explain: 'לכמויות שנעות בין סדרי גודל – אוכלוסייה, מרחק, מחיר. טעות "פי 2" שווה בכל גודל. עם K=10, מי שטעה פי 10 מקבל 0.',
  },
  linear: {
    label: 'ליניארי', def: null, tolLabel: 'טווח – המרחק שבו הדיוק מגיע ל-0', tolUnit: 'יחידות',
    explain: 'לטווח סגור – שנה, גיל, אחוזים. כל יחידה של טעות מורידה אותו דבר. חובה לקבוע טווח (למשל 50 שנה).',
  },
};

const clamp01 = (x) => Math.max(0, Math.min(1, x));

// דיוק בשאלה מספרית. מחזיר 0–1, או null אם אי אפשר לחשב
export function numberAccuracy({ answer_value, scale = 'percent', tolerance }, guess) {
  const t = Number(answer_value);
  const g = Number(guess);
  if (answer_value === '' || answer_value == null || Number.isNaN(t) || guess === '' || guess == null || Number.isNaN(g)) return null;
  const tol = tolerance === '' || tolerance == null ? null : Number(tolerance);
  if (scale === 'log') {
    const K = tol || SCALES.log.def;
    if (g <= 0 || t <= 0 || K <= 1) return 0;
    return clamp01(1 - Math.abs(Math.log(g / t)) / Math.log(K));
  }
  if (scale === 'linear' || (scale === 'percent' && t === 0)) {
    const range = tol;
    if (!range || range <= 0) return null;
    return clamp01(1 - Math.abs(g - t) / range);
  }
  const T = tol || SCALES.percent.def;
  return clamp01(1 - Math.abs(g - t) / (Math.abs(t) * (T / 100)));
}

// מכפיל מהירות (§4)
export function speedMult(ms, limitSec = 20) {
  if (ms <= 2000) return 1.5;
  const limit = limitSec * 1000;
  return 1 + 0.3 * Math.max(0, limit - ms) / Math.max(1, limit - 2000);
}

export function pointsFor(acc, mult = 1, exactBonus = 200) {
  return 1000 * acc * acc * mult + (acc === 1 ? exactBonus : 0);
}

// כמה מודחים בשאלה (§5)
export function elimQuota(n, r, finalists = 2) {
  if (!r || n <= finalists) return 0;
  return Math.max(0, Math.min(n - finalists, Math.round((n - finalists) / r)));
}

// חום בבום (§6)
export function boomHeat(guess, target) {
  const span = Math.abs(target) > 9000 ? Math.log(Math.abs(target)) : Math.log(9000);
  return clamp01(1 - Math.log(1 + Math.abs(guess - target)) / span);
}

export const DEFAULT_SETTINGS = { eliminated_mode: 'gallery', exact_bonus: 200, boom_bonus: 500, boom_guess_sec: 10, finalists: 2 };
export const ELIM_PER_CHAPTER = 6;

export const fmt = (x) => (x == null || Number.isNaN(Number(x)) ? '—' : Math.round(Number(x)).toLocaleString('he-IL'));
export const fmtNum = (x) => (x == null || x === '' ? '—' : Number(x).toLocaleString('he-IL', { maximumFractionDigits: 4 }));
export const pct = (acc) => (acc == null ? '—' : `${Math.round(Number(acc) * 100)}%`);

export function isPrime(n) {
  if (!Number.isInteger(n) || n < 2) return false;
  for (let i = 2; i * i <= n; i += 1) if (n % i === 0) return false;
  return true;
}

export const DIFFICULTY = { 1: 'קל', 2: 'בינוני', 3: 'קשה' };
export const STATUS = { draft: 'טיוטה', live: 'פעיל', ended: 'הסתיים' };

// אפשרויות ממוינות מהחם לקר (לשאלות אמריקאיות)
export function hottestFirst(options = []) {
  return options
    .map((o, i) => ({ ...o, n: o.n ?? i + 1 }))
    .sort((a, b) => (Number(b.percent) || 0) - (Number(a.percent) || 0));
}
