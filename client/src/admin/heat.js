// קבועים ונוסחאות משותפים למערכת הניהול (לפי docs/SPEC-v3.md)
// הנוסחאות כאן משמשות לתצוגה מקדימה בלבד – החישוב המחייב נעשה בשרת (services/scoring.js)

// 100% בדיוק = "אש" (רק עליו V). 90–99 = רותח
export const BANDS = [
  { min: 100, name: 'אש', color: '#FFB800', ink: '#2A1600' },
  { min: 90, name: 'רותח', color: '#FF5A0A', ink: '#fff' },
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
  mines: { label: 'שדה מוקשים', icon: '💣', desc: 'מאגר של נכונות ומוקשים · 9 על הלוח, כמו מקשי הטלפון' },
};
// הסוגים "הרגילים" (גם ברשימות הרעיונות, שעדיין בלי "שדה מוקשים")
export const TYPE_ORDER = ['choice', 'number', 'poll', 'boom'];
// הסוגים שאפשר לשבץ במשחק: גם "שדה מוקשים" – סוג של שאלת בום
export const GAME_TYPES = [...TYPE_ORDER, 'mines'];
// הסוגים במאגר השאלות
export const BANK_TYPES = GAME_TYPES;

// ---------- שדה מוקשים ----------
// מאגר של 9–60 תשובות (נכונות + מוקשים). על הלוח 9 בכל רגע (מקשים 1–9); כל תשובה שנחשפת מתחלפת באחרת מהמאגר,
// ואף פעם לא כל הלוח מוקשים. השורדים מתחלקים ב-POOL נקודות; אין שורדים – אף אחד לא זוכה
export const MINES = {
  CELLS: 9, MIN_ANSWERS: 9, MAX_ANSWERS: 60, POOL: 200, POOL_MAX: 10000, TURN_SEC: 10, MIN_TURN: 5, MAX_TURN: 60,
  TEXT_MAX: 24, WHY_MAX: 80, PLAYERS: 4, MIN_PLAYERS: 2, MAX_PLAYERS: 12,
};
// סדר התורות
export const MINES_TURNS = {
  order: { label: 'לפי הסדר', icon: '↻', desc: 'הסדר נקבע בהגרלה בתחילת השאלה ונשמר עד הסוף. משחק מסודר.' },
  random: { label: 'הגרלה בכל תור', icon: '🎲', desc: 'לפני כל תור מגרילים מי עונה – יותר לחץ ומתח. אף אחד לא מקבל תור שלישי לפני שכולם היו פעם אחת.' },
};
export const minesShare = (pool, survivors) => (survivors > 0 ? pool / survivors : 0);
// קישור להדמיה של שאלה (גם לפני שנשמרה): q = { text, options: [{text, ok, why}], pool, time_limit_sec, players, turn_mode }
export function minesDemoUrl(q) {
  const data = {
    q: q.text || '',
    cells: (q.options || []).filter((c) => String(c.text || '').trim()).map((c) => ({ t: c.text.trim(), ok: Boolean(c.ok), why: c.why || '' })),
    pool: Number(q.pool) || MINES.POOL,
    sec: Number(q.time_limit_sec) || MINES.TURN_SEC,
    players: Number(q.players) || MINES.PLAYERS,
    turns: q.turn_mode === 'random' ? 'random' : 'order',
  };
  return `/screen/demo-mines#q=${encodeURIComponent(JSON.stringify(data))}`;
}
// תאימות לנתונים ישנים: scored → choice
export const typeOf = (t) => (t === 'scored' || !t ? 'choice' : t);
export const isBoom = (q) => typeOf(q?.type) === 'boom';
// שאלה "מסוג בום": בום, או שדה מוקשים (משחקים בה שחקני הגמר, באותו מקום בפרק)
export const isBoomKind = (t) => { const x = typeOf(t); return x === 'boom' || x === 'mines'; };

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

// ניקוד (§4): 1000 נקודות – 85% דיוק ו-15% מהירות
export const MAX_POINTS = 1000;
const ACC_SHARE = 0.85;
const SPEED_SHARE = 0.15;

// מהירות (0–1): עד 2 שניות – מלאה, ויורדת עד 0 בסוף הזמן
export function speedOf(ms, limitSec = 20) {
  if (ms <= 2000) return 1;
  const limit = limitSec * 1000;
  return limit <= 2000 ? 0 : clamp01((limit - ms) / (limit - 2000));
}

export function pointsFor(acc, speed = 0, exactBonus = 200) {
  if (!(acc > 0)) return 0;
  return MAX_POINTS * (ACC_SHARE * acc + SPEED_SHARE * speed) + (acc === 1 ? exactBonus : 0);
}

// כמה מודחים בשאלה (§5)
export function elimQuota(n, r, finalists = 2) {
  if (!r || n <= finalists) return 0;
  return Math.max(0, Math.min(n - finalists, Math.round((n - finalists) / r)));
}

// חום בבום (§6): יחסי למרחק מהתשובה, ביחס לתשובה עצמה. 0 = רחוק ממנה כגודלה (0, או כפול ממנה ומעלה)
export function boomHeat(guess, target) {
  const t = Math.abs(target);
  return clamp01(1 - Math.abs(guess - t) / (t || 9));
}

export const DEFAULT_SETTINGS = { eliminated_mode: 'out', exact_bonus: 200, boom_bonus: 500, boom_guess_sec: 10, finalists: 2 };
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
