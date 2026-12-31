import { hash01 } from '../heat.js';

// ===== חרוז לכל חבר בקבוצה =====
// תמיד בתוך הטור של הקבוצה. בזמן המענה – בשורות מסודרות, ובחשיפה – מרחפים לפי הדיוק
// כמה חרוזים בשורה, כך שכל הקבוצה ממלאת בדיוק את הטור (w×h ב-rem)
export function gridOf(n, w, h) {
  let best = { cols: 1, step: 0 };
  for (let cols = 1; cols <= Math.max(1, n); cols++) {
    const step = Math.min(w / cols, h / Math.ceil(n / cols));
    if (step > best.step) best = { cols, step };
  }
  const rows = Math.ceil(n / best.cols);
  return { ...best, rows, dx: Math.min(w / best.cols, best.step * 1.25), dy: h / rows, r: Math.min(best.step * 0.8, 2.3) };
}
const slot = (i, g) => ({ x: ((i % g.cols) - (g.cols - 1) / 2) * g.dx, y: (Math.floor(i / g.cols) + 0.5) * g.dy });

const top = (n, g, h) => Math.min(1, (Math.ceil(n / g.cols) * g.dy) / h);   // הטור נגמר בדיוק עם השורה האחרונה שדולקת

// שלב המענה: נדלקים מלמטה למעלה
export function answering(n, lit, w, h) {
  const g = gridOf(n, w, h);
  return { r: g.r, fill: top(lit, g, h), list: Array.from({ length: n }, (_, i) => ({ id: i, ...slot(i, g), cls: i < lit ? 'is-on' : 'is-off' })) };
}
// ---------- חשיפה: החרוזים מרחפים בתוך הטור, כל אחד בגובה הדיוק שלו ----------
// ככה רואים את הקבוצה כולה: מי למעלה, מי למטה, והטור מתמלא עד הממוצע שביניהם
const LAYERS = 4;   // כל שכבה מתנדנדת בקצב משלה – ריחוף עדין בלי להניע מאות חרוזים בנפרד
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// הגובה הוא הנתון; מי שבאותו גובה זזים הצידה ומעט למעלה או למטה, עד שאף אחד לא מכסה את חברו
function spread(items, r, w, h) {
  const d = r * 1.14, x1 = w / 2 - r * 0.78, y0 = r * 0.85, y1 = h - r * 0.85;
  const ps = items.map((m) => {
    const y = y0 + m.to * (y1 - y0);
    return { id: m.id, want: y, lo: y0 + hash01(`l${m.id}`) * r * 0.7, hi: y1 - hash01(`l${m.id}`) * r * 0.7, y: y + (hash01(`y${m.id}`) - 0.5) * r * 2, x: (hash01(`x${m.id}`) * 2 - 1) * x1 };
  });
  for (let k = 0; k < 220; k++) {
    for (let a = 0; a < ps.length; a++) for (let b = a + 1; b < ps.length; b++) {
      const p = ps[a], q = ps[b];
      const dy = q.y - p.y; if (dy >= d || dy <= -d) continue;
      const dx = q.x - p.x || 0.01; const l = Math.hypot(dx, dy); if (l >= d) continue;
      const f = ((d - l) / l) * 0.5;
      p.x -= dx * f; q.x += dx * f; p.y -= dy * f; q.y += dy * f;
    }
    const pull = k < 60 ? 0.06 : k < 110 ? 0.015 : 0;
    ps.forEach((p) => { p.y = clamp(p.y + (p.want - p.y) * pull, p.lo, p.hi); p.x = clamp(p.x, -x1, x1); });
  }
  return new Map(ps.map((p) => [p.id, p]));
}

const memo = new WeakMap();
function places(members, w, h) {
  const key = `${w.toFixed(1)}:${h.toFixed(1)}`;
  const old = memo.get(members);
  if (old?.key === key) return old;
  const r = Math.min(1.75, Math.sqrt((w * h) / Math.max(1, members.length)) * 0.6);
  const v = {
    key, r,
    rest: spread(members.map((m) => ({ id: m.id, to: 0.02 + 0.2 * hash01(`r${m.id}`) })), r, w, h),   // לפני החשיפה: כולם מחכים למטה
    at: spread(members.map((m) => ({ id: m.id, to: m.acc || 0 })), r, w, h),
    right: members.filter((m) => m.acc === 1).sort((a, b) => hash01(`o${a.id}`) - hash01(`o${b.id}`)).map((m) => m.id),
  };
  memo.set(members, v);
  return v;
}

// lit – כמה מהצודקים כבר עלו במרוץ; all – כולם כבר בגובה שלהם; fill – גובה הטור
export function floating(members, { lit, all, fill }, w, h) {
  const v = places(members, w, h);
  const up = new Set(v.right.slice(0, lit));
  return {
    r: v.r, fill, float: true,
    list: members.map((m) => {
      const there = all || up.has(m.id);
      const p = (there ? v.at : v.rest).get(m.id);
      return { id: m.id, x: p.x, y: p.y, cls: !there ? 'is-wait' : m.acc > 0 ? 'is-up' : 'is-low', on: Math.round((0.5 + 0.5 * (m.acc || 0) ** 2) * 100) / 100 };
    }),
  };
}

const Bead = (b) => <i key={b.id} className={b.cls} style={{ translate: `${b.x.toFixed(2)}rem ${(-b.y).toFixed(2)}rem`, '--on': b.on }} />;
export function Beads({ set }) {
  const layers = set.float ? Array.from({ length: LAYERS }, (_, k) => set.list.filter((_, i) => i % LAYERS === k)) : [set.list];
  return layers.map((list, k) => <div key={k} className={`ev-beads ${set.float ? `is-float is-l${k}` : ''}`} style={{ '--r': `${set.r.toFixed(2)}rem` }} aria-hidden>{list.map(Bead)}</div>);
}
