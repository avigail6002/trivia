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
// הוא יורד מתחת לפריט שמעליו (בעמודה שבה הוא זז הכי מעט) – כך מי שגבוה יותר לעולם לא יוצג נמוך יותר.
// items: [{ key, wx, wy }] ; box: { x0, x1, y0, y1 } ; sep: { w, h } (מרחק מינימלי בין מרכזים)
// above – פריטים שכבר הוצבו מעל (Map כמו זה שחוזר מכאן, באותן עמודות): לא עולים עליהם
// מחזיר Map של key → { x, y }, ועליו shift: כמה הפריטים זזו מהגובה שלהם (px): הכי הרבה, ובממוצע
export function placeByHeight(items, box, sep, above = new Map()) {
  const width = Math.max(0, box.x1 - box.x0);
  const cols = Math.max(1, Math.floor(width / sep.w) + 1);
  const colX = (c) => (cols === 1 ? (box.x0 + box.x1) / 2 : box.x0 + (c / (cols - 1)) * width);
  const columns = Array.from({ length: cols }, () => []);
  const floor = columns.map((_, c) => [...above.values()].reduce((m, p) => (Math.abs(p.x - colX(c)) < 1 ? Math.max(m, p.y + sep.h) : m), box.y0));
  const clampY = (y) => Math.max(box.y0, Math.min(box.y1, y));
  const order = [...items].sort((a, b) => a.wy - b.wy); // באותו גובה – לפי הסדר שבו התקבלו
  for (const it of order) {
    const wy = clampY(it.wy);
    let best = null;
    columns.forEach((col, c) => {
      const y = Math.max(wy, col.length ? col[col.length - 1].y + sep.h : floor[c]);
      const dx = Math.abs(colX(c) - it.wx);
      if (!best || y < best.y - 0.5 || (y < best.y + 0.5 && dx < best.dx)) best = { c, y, dx };
    });
    columns[best.c].push({ key: it.key, wy, y: best.y });
  }
  const out = new Map();
  let max = 0, sum = 0;
  columns.forEach((col, c) => {
    // עמודה שגולשת מתחתית השדה: דוחפים אותה למעלה; ואם אין בה מקום לכולם – מצופפים
    const h = col.length > 1 ? Math.min(sep.h, Math.max(0, box.y1 - floor[c]) / (col.length - 1)) : sep.h;
    for (let i = col.length - 1, y = box.y1; i >= 0; i--, y -= h) col[i].y = Math.min(col[i].y, y);
    for (let i = 0, y = Math.min(box.y1, floor[c]); i < col.length; i++, y += h) col[i].y = Math.max(col[i].y, y);
    col.forEach((p) => {
      const d = Math.abs(p.y - p.wy);
      max = Math.max(max, d);
      sum += d;
      out.set(p.key, { x: colX(c), y: p.y });
    });
  });
  out.shift = { max, avg: items.length ? sum / items.length : 0 };
  return out;
}

export const prefersReduced = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
