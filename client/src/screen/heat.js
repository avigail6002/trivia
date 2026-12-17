import { normalizeLetters, withFinal, wordSimilarity, wordTrend } from '../../../shared/wordScore.mjs';

// מדרגות הטמפרטורה ועזרים משותפים למסך ההקרנה (v3)
// 100% בדיוק = "אש" (רק עליו מסמנים V). 90–99 = רותח, בלי V
export const BANDS = [
  { key: 'fire', name: 'אש', lo: 100, hi: 100, color: '#FFB800' },
  { key: 'boiling', name: 'רותח', lo: 90, hi: 100, color: '#FF5A0A' },
  { key: 'hot', name: 'חם', lo: 70, hi: 90, color: '#FF8A1F' },
  { key: 'warm', name: 'פושר', lo: 40, hi: 70, color: '#F2C14E' },
  { key: 'cold', name: 'קר', lo: 15, hi: 40, color: '#4FB3E8' },
  { key: 'frozen', name: 'קפוא', lo: 0, hi: 15, color: '#2F6FD6' },
];

// p באחוזים (0–100)
export function bandOf(p) {
  if (p == null || Number.isNaN(Number(p))) return null;
  return BANDS.find((b) => p >= b.lo) || BANDS[BANDS.length - 1];
}

export const heatColor = (p) => bandOf(p)?.color ?? '#B8955A';

// "אש": דיוק מלא של 100% (0–1 או אחוזים)
export const isFire = (acc) => acc != null && Number(acc) >= 0.9999;

// דיוק/חום מהשרת הוא 0–1. ליתר ביטחון: ערך מעל 1 נחשב לאחוזים.
export function unit01(v) {
  if (v == null || Number.isNaN(Number(v))) return null;
  const n = Number(v);
  return Math.max(0, Math.min(1, n > 1 ? n / 100 : n));
}

// שלבים שבהם רץ שעון
export const TIMED = ['open', 'est_open'];

export const firstName = (n = '') => String(n).trim().split(/\s+/)[0] || '';

// גרסאות של שם להצגה מתחת לאייקון, מהארוכה לקצרה – מציגים את הארוכה שנכנסת (FitText variants).
// גם שני שחקנים באותו טלפון: "משה ויוסי כהן" / "משה כהן ויוסי לוי" / "משה & יוסי" / "משה, יוסי"
//   → השם המלא → "משה ויוסי" → "משה וי." → "משה" (רק כשאין ברירה)
// שחקן אחד: "אברהם פרידמן" → "אברהם פ." → "אברהם". בשם אוטומטי ("שחקן 1234") – רק השם השלם
const JOINERS = new Set(['ו', '&', '+', '/', ',', 'עם']);
const firstLetter = (w) => [...w].find((c) => /\p{L}/u.test(c)) || ''; // מדלגים על גרש / מקף בתחילת המילה

export function nameVariants(n = '') {
  const full = String(n).trim().replace(/\s+/g, ' ');
  const tokens = full.replace(/\s*([,&+/])\s*/g, ' $1 ').split(' ').filter(Boolean);
  if (tokens.length < 2 || /^\d+$/.test(tokens[tokens.length - 1])) return [full];
  // חלוקה לאנשים: מילת חיבור נפרדת ("ו", "&", ",") או מילה שמתחילה ב-ו ("ויוסי") פותחת שחקן חדש
  const persons = [];
  for (const t of tokens) {
    const cur = persons[persons.length - 1];
    if (JOINERS.has(t)) { if (cur?.words.length) persons.push({ conn: t, words: [] }); continue; }
    if (!cur) persons.push({ conn: null, words: [t] });
    else if (cur.words.length && t[0] === 'ו' && [...t.slice(1)].filter((c) => /\p{L}/u.test(c)).length >= 2) persons.push({ conn: '', words: [t] });
    else cur.words.push(t);
  }
  const people = persons.filter((p) => p.words.length);
  if (!people.length) return [full];
  const first = people[0].words[0];
  const join = (p, s) => (p.conn === '' ? ` ${s}` : p.conn === 'ו' ? ` ו${s}` : p.conn === ',' ? `, ${s}`
    : p.conn === '+' || p.conn === '/' ? `${p.conn}${s}` : ` ${p.conn} ${s}`);
  const out = [full];
  if (people.length === 1) {
    const words = people[0].words;
    const letter = firstLetter(words[words.length - 1]);
    if (words.length > 1 && letter) out.push(`${first} ${letter}.`);
  } else {
    const rest = people.slice(1);
    out.push(first + rest.map((p) => join(p, p.words[0])).join(''));
    // האות הראשונה של השם השני; כשה-ו צמודה ("ויוסי") – "וי."
    const ini = (p) => (p.conn === '' ? `ו${firstLetter(p.words[0].slice(1))}` : firstLetter(p.words[0]));
    out.push(first + rest.map((p) => join(p, `${ini(p)}.`)).join(''));
  }
  out.push(first);
  // כל גרסה קצרה מקודמתה (גרסה שלא קיצרה – מיותרת)
  const res = [];
  for (const v of out) if (!res.length || v.length < res[res.length - 1].length) res.push(v);
  return res;
}

// שם מקוצר: שם פרטי + האות הראשונה של שם המשפחה ("אברהם פ."), ובשני שחקנים – של השם השני ("משה וי.")
// בשם אוטומטי ("שחקן 1234") – השם השלם
export function shortName(n = '') {
  const v = nameVariants(n);
  return v.length > 1 ? v[v.length - 2] : v[0];
}

export const fmt = (n) => (n == null || Number.isNaN(Number(n)) ? '—' : Math.round(Number(n)).toLocaleString('en-US'));

// מספר פסאודו-אקראי יציב לפי מפתח (0..1)
export function hash01(key) {
  let h = 2166136261;
  for (const ch of String(key)) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); }
  h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15;
  return ((h >>> 0) % 100000) / 100000;
}

// גובה קו האש (rem מראש המסך) – קבוע בכל השאלות ובבום: מרכז האייקון עליו = 100%
export const FIRE_Y = 19.6;
export const FIRE_LABEL_W = 5.4; // מקום לשלט "100%" בקצה השמאלי של הקו (rem)

// הצבה לפי גובה קבוע, בלי חפיפות: כל פריט רוצה גובה (wy) ו"בית" אופקי (wx), והשדה מחולק לעמודות ברוחב sep.w.
// מהגבוה לנמוך: כל פריט מקבל את העמודה הפנויה הקרובה לבית שלו, בדיוק בגובה שלו. רק אם כל העמודות תפוסות
// הוא יורד מתחת לפריט שמעליו (בעמודה שבה הוא זז הכי מעט), ואם חסר מקום בתחתית – שורות שלמות עולות יחד.
// מובטח: מי שגבוה יותר לעולם לא יוצג נמוך יותר. זה קודם לכול – גם למניעת חפיפה.
// items: [{ key, wx, wy }] ; box: { x0, x1, y0, y1 } ; sep: { w, h } (מרחק מינימלי בין מרכזים)
// above – פריטים שכבר הוצבו מעל (Map כמו זה שחוזר מכאן, באותן עמודות): לא עולים עליהם
// מחזיר Map של key → { x, y }, ועליו shift: כמה הפריטים זזו מהגובה שלהם (px): הכי הרבה, ובממוצע
export function placeByHeight(items, box, sep, above = new Map()) {
  const width = Math.max(0, box.x1 - box.x0);
  const cols = Math.max(1, Math.floor(width / sep.w) + 1);
  const colX = (c) => (cols === 1 ? (box.x0 + box.x1) / 2 : box.x0 + (c / (cols - 1)) * width);
  const clampY = (y) => Math.max(box.y0, Math.min(box.y1, y));
  const n = items.length;
  const rows = Math.ceil(n / cols);
  const h = rows > 1 ? Math.min(sep.h, (box.y1 - box.y0) / (rows - 1)) : sep.h; // אין מקום לכל השורות – מצופפים
  // הגובה הפנוי הבא בכל עמודה
  const next = Array.from({ length: cols }, (_, c) =>
    [...above.values()].reduce((m, p) => (Math.abs(p.x - colX(c)) < 1 ? Math.max(m, p.y + sep.h) : m), box.y0));
  const out = new Map();
  let prev = null, max = 0, sum = 0;
  const order = [...items].sort((a, b) => a.wy - b.wy); // באותו גובה – לפי הסדר שבו התקבלו
  order.forEach((it, i) => {
    const wy = clampY(it.wy);
    const cap = box.y1 - Math.floor((n - 1 - i) / cols) * h; // הכי נמוך שמשאיר מקום לכל מי שמתחתיו
    let low = Math.min(wy, cap);
    // מי שלפניו נדחק למטה – עדיין רואים שהוא גבוה יותר
    if (prev) low = Math.max(low, prev.y, Math.min(cap, prev.y + Math.min(wy - prev.wy, 0.12 * h)));
    let best = null;
    next.forEach((free, c) => {
      const y = Math.max(low, free);
      const dx = Math.abs(colX(c) - it.wx);
      if (!best || y < best.y - 0.5 || (y < best.y + 0.5 && dx < best.dx)) best = { c, y, dx };
    });
    const y = Math.min(best.y, box.y1);
    next[best.c] = y + h;
    prev = { y, wy };
    out.set(it.key, { x: colX(best.c), y });
    max = Math.max(max, Math.abs(y - wy));
    sum += Math.abs(y - wy);
  });
  out.shift = { max, avg: n ? sum / n : 0 };
  return out;
}

export const prefersReduced = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

// ---------- שאלת מילה (docs/SPEC-modes.md §4, §5, §7) ----------
// הנרמול והניקוד – shared/wordScore.mjs (אותו קוד כמו בשרת); כאן רק עזרי תצוגה.
// אותיות סופיות: על המקשים – בצורתן הרגילה; במילה – האות האחרונה בצורתה הסופית. באנגלית – אותיות גדולות
export { normalizeLetters, withFinal, wordSimilarity, wordTrend };
const isLetterCh = (c) => /^[א-תA-Za-z]$/.test(c);
// האותיות של מילה כפי שמוצגות (עם הסופית)
export const wordLetters = (w) => [...String(w ?? '')].filter(isLetterCh);
const baseLetter = (c) => normalizeLetters(c)[0] ?? '';
// מילה / לוח באנגלית – משמאל לימין
export const isLatinWord = (x) => /[A-Za-z]/.test(Array.isArray(x) ? x.join('') : String(x ?? ''));
// המקשים (אינדקסים בלוח, 0–8) של המילה – null אם אות חסרה בלוח
export function keysOf(word, tiles) {
  if (!word || !Array.isArray(tiles) || !tiles.length) return null;
  const base = tiles.map(baseLetter);
  const keys = normalizeLetters(word).map((c) => base.indexOf(c));
  return keys.length && keys.every((k) => k >= 0) ? keys : null;
}
// רצף ספרות (1–9) → המילה שעל המקשים (האות האחרונה – סופית)
export function wordFromKeys(digits, tiles) {
  return withFinal([...String(digits ?? '')].map((d) => tiles?.[Number(d) - 1] ?? '?'));
}
// הניחוש להצגה: text מהשרת; אחרת value (בהדמיה – כבר אותיות; מהשרת – ספרות המקשים)
export function guessWord(g, tiles) {
  if (g?.text) return g.text;
  const v = g?.value;
  if (v == null || v === '') return '';
  return /^[1-9]+$/.test(String(v)) && Array.isArray(tiles) ? wordFromKeys(String(v), tiles) : String(v);
}
