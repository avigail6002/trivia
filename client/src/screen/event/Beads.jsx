// ===== חרוז לכל חבר בקבוצה =====
// החרוזים לא מרחפים: לכל אחד יש מקום מסודר בתוך הטור. דולק – הצליח, גחלת כבויה – פספס. ככה כל הקבוצה רואה כמה מהם היו שם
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
// חשיפה: מי שהצליח עומד למטה. lit – כמה כבר נדלקו במרוץ; done – המרוץ נגמר, והשאר כבים;
// near – (מספר, סקר, מילה) כל חרוז בבהירות לפי כמה שהיה קרוב, והטור עולה לממוצע
export function results(members, { lit, done, near, avg }, w, h) {
  const g = gridOf(members.length, w, h);
  const order = [...members].sort((a, b) => (b.acc ?? -1) - (a.acc ?? -1) || a.id - b.id);
  const list = order.map((m, i) => ({
    id: m.id, ...slot(i, g),
    cls: near && m.acc > 0 ? 'is-near' : i < lit ? 'is-on' : !done ? 'is-wait' : m.acc > 0 ? 'is-near' : 'is-off',
    on: Math.round((0.16 + 0.6 * (m.acc || 0) ** 2) * 100) / 100,
  }));
  return { r: g.r, fill: near ? avg : top(lit, g, h), list };
}

export function Beads({ set }) {
  return (
    <div className="ev-beads" style={{ '--r': `${set.r.toFixed(2)}rem` }} aria-hidden>
      {set.list.map((b) => <i key={b.id} className={b.cls} style={{ translate: `${b.x.toFixed(2)}rem ${(-b.y).toFixed(2)}rem`, '--on': b.on }} />)}
    </div>
  );
}
