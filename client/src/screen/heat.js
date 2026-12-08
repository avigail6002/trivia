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

// פיזור דו-ממדי ללא חפיפות: כל פריט רוצה גובה (wy) ו"בית" אופקי (wx).
// השמה חמדנית: קודם שומרים על הגובה ומחפשים מקום פנוי לרוחב; רק אם השורה מלאה – זזים מעט בגובה.
// items: [{ key, wx, wy }] ; box: { x0, x1, y0, y1 } ; sep: { w, h } (מרחק מינימלי בין מרכזים)
export function spread(items, box, sep) {
  const placed = [];
  const clampX = (x) => Math.max(box.x0, Math.min(box.x1, x));
  const clampY = (y) => Math.max(box.y0, Math.min(box.y1, y));
  const free = (x, y) => placed.every((q) => Math.abs(q.x - x) >= sep.w || Math.abs(q.y - y) >= sep.h);
  const width = Math.max(1, box.x1 - box.x0);
  const stepX = Math.max(8, sep.w / 2);
  const nx = Math.ceil(width / stepX) + 1;
  const stepY = Math.max(6, sep.h / 2);
  const order = [...items].sort((a, b) => a.wy - b.wy || String(a.key).localeCompare(String(b.key)));
  for (const it of order) {
    const hx = clampX(it.wx);
    const hy = clampY(it.wy);
    let spot = null;
    for (let dy = 0; dy < 40 && !spot; dy++) {
      const offY = dy === 0 ? 0 : (dy % 2 ? -1 : 1) * Math.ceil(dy / 2) * stepY;
      const y = hy + offY;
      if (y < box.y0 - 0.5 || y > box.y1 + 0.5) continue;
      for (let k = 0; k < nx * 2 + 1; k++) {
        const offX = k === 0 ? 0 : (k % 2 ? 1 : -1) * Math.ceil(k / 2) * stepX;
        const x = hx + offX;
        if (x < box.x0 - 0.5 || x > box.x1 + 0.5) continue;
        if (free(x, y)) { spot = { x, y }; break; }
      }
    }
    if (!spot) spot = { x: hx, y: hy }; // אין מקום כלל – עדיף חפיפה מאשר להיעלם
    placed.push({ ...it, ...spot });
  }
  return new Map(placed.map((p) => [p.key, p]));
}

// סידור במגש: שורות ממורכזות, מלמטה למעלה
export function trayLayout(keys, box, step) {
  const perRow = Math.max(1, Math.floor((box.x1 - box.x0) / step.w) + 1);
  const out = new Map();
  keys.forEach((k, i) => {
    const row = Math.floor(i / perRow);
    const inRow = Math.min(perRow, keys.length - row * perRow);
    const col = i % perRow;
    const cx = (box.x0 + box.x1) / 2;
    out.set(k, { x: cx + (col - (inRow - 1) / 2) * step.w, y: box.y1 - row * step.h });
  });
  return out;
}

export const prefersReduced = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
