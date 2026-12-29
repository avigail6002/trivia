import { useEffect, useRef } from 'react';

// הרגע של התשובה בשאלת הטעימה (pages/Promo.jsx): אש שפורצת מהתשובה הנכונה, או קרח שמטפס מהקצוות. קנבס אחד מעל הכרטיס, קישוט בלבד.
// fx: { ok, hit: מלבן התשובה הנכונה, at: מלבן התשובה שנלחצה } – ביחס לכרטיס. null – כלום
const FIRE_MS = 2300;
const ICE_MS = 1500;

// כתם אור רך, מצויר פעם אחת לכל צבע
const glows = {};
function glow(rgb) {
  if (glows[rgb]) return glows[rgb];
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, `rgba(${rgb},1)`); r.addColorStop(0.35, `rgba(${rgb},.45)`); r.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  glows[rgb] = c;
  return c;
}

// גביש כפור: ענף עם ענפי משנה ב-60 מעלות. מחזיר קטעים עם זמן התחלה, כדי שיצמח
function crystal(x, y, angle, len, depth, t0, out) {
  const steps = Math.max(3, Math.round(len / 9));
  let [cx, cy] = [x, y];
  for (let i = 0; i < steps; i++) {
    const a = angle + (Math.random() - 0.5) * 0.12;
    const nx = cx + Math.cos(a) * (len / steps);
    const ny = cy + Math.sin(a) * (len / steps);
    const t = t0 + (i / steps) * 0.45;
    out.push([cx, cy, nx, ny, t, (depth + 1) * 0.55 * (1 - (i / steps) * 0.6)]);
    if (depth > 0 && i > 0) {
      const l = len * (0.42 - (i / steps) * 0.28);
      crystal(nx, ny, angle + Math.PI / 3, l, depth - 1, t, out);
      crystal(nx, ny, angle - Math.PI / 3, l, depth - 1, t, out);
    }
    [cx, cy] = [nx, ny];
  }
}

export default function FireIce({ fx }) {
  const ref = useRef(null);
  useEffect(() => {
    const cv = ref.current;
    if (!fx || !cv) return undefined;
    const box = cv.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const [W, H] = [box.width, box.height];
    cv.width = W * dpr; cv.height = H * dpr;
    const g = cv.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const { hit, at } = fx;
    const parts = [];
    const lines = [];
    if (!fx.ok) {
      // מהפינות ומהשוליים פנימה, וגם מהתשובה שקפאה
      const reach = Math.min(120, W * 0.24);
      for (const [x, y, a] of [[0, 0, 0.7], [W, 0, Math.PI - 0.7], [0, H, -0.7], [W, H, Math.PI + 0.7]]) for (const d of [-0.42, 0, 0.42]) crystal(x, y, a + d, reach * (1 - Math.abs(d) * 0.7), 2, Math.random() * 0.15, lines);
      for (let i = 0; i < 5; i++) { crystal(0, H * (0.2 + i * 0.15), (Math.random() - 0.5) * 0.6, reach * 0.42, 1, 0.1 + Math.random() * 0.2, lines); crystal(W, H * (0.2 + i * 0.15), Math.PI + (Math.random() - 0.5) * 0.6, reach * 0.42, 1, 0.1 + Math.random() * 0.2, lines); }
    }
    const start = performance.now();
    let last = start;
    let raf = 0;
    const flame = (n) => {
      for (let i = 0; i < n; i++) {
        const life = 0.45 + Math.random() * 0.75;
        parts.push({ x: hit.x + Math.random() * hit.w, y: hit.y + hit.h * (0.35 + Math.random() * 0.6), vx: (Math.random() - 0.5) * 26, vy: -60 - Math.random() * 130, r: 13 + Math.random() * 22, life, max: life, k: 'f' });
      }
    };
    const spark = (n, force = 1) => {
      for (let i = 0; i < n; i++) {
        const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.7;
        const v = (150 + Math.random() * 330) * force;
        const life = 0.7 + Math.random() * 1.1;
        parts.push({ x: hit.x + hit.w * (0.25 + Math.random() * 0.5), y: hit.y + hit.h / 2, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: 1.1 + Math.random() * 1.7, life, max: life, k: 's' });
      }
    };
    if (fx.ok && !still) { spark(64); flame(34); }

    const frame = (now) => {
      const t = now - start;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      g.clearRect(0, 0, W, H);
      if (!fx.ok) {
        const p = still ? 1 : Math.min(1, t / ICE_MS);
        const e = 1 - (1 - p) ** 2;
        // אד קר בשוליים, ומעליו הגבישים
        const m = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.72);
        m.addColorStop(0, 'rgba(150,215,255,0)'); m.addColorStop(1, `rgba(170,225,255,${0.24 * e})`);
        g.fillStyle = m; g.fillRect(0, 0, W, H);
        g.lineCap = 'round'; g.shadowColor = 'rgba(150,220,255,.9)'; g.shadowBlur = 5;
        for (const [x1, y1, x2, y2, at0, w] of lines) {
          const k = Math.min(1, Math.max(0, (e * 1.25 - at0) / 0.12));
          if (!k) continue;
          g.strokeStyle = `rgba(232,248,255,${0.62 * k})`; g.lineWidth = w;
          g.beginPath(); g.moveTo(x1, y1); g.lineTo(x1 + (x2 - x1) * k, y1 + (y2 - y1) * k); g.stroke();
        }
        g.shadowBlur = 0;
        // נשיפת קור מהתשובה שנלחצה
        if (p < 0.55 && !still) {
          const q = p / 0.55;
          g.globalAlpha = (1 - q) * 0.75;
          const r = at.w * (0.5 + q * 0.75);
          g.drawImage(glow('190,232,255'), at.x + at.w / 2 - r, at.y + at.h / 2 - r * 0.6, r * 2, r * 1.2);
          g.globalAlpha = 1;
        }
        if (p < 1) raf = requestAnimationFrame(frame);
        return;
      }
      if (still) return;
      g.globalCompositeOperation = 'lighter';
      const q = t / FIRE_MS;
      if (q < 0.55) flame(q < 0.3 ? 4 : 2);
      if (q < 0.4 && Math.random() < 0.5) spark(2, 0.6);
      if (q < 0.22) {
        const r = hit.w * (0.5 + q * 5);
        g.globalAlpha = 1 - q / 0.22;
        g.drawImage(glow('255,190,90'), hit.x + hit.w / 2 - r, hit.y + hit.h / 2 - r * 0.7, r * 2, r * 1.4);
      }
      for (let i = parts.length - 1; i >= 0; i--) {
        const b = parts[i];
        b.life -= dt;
        if (b.life <= 0) { parts.splice(i, 1); continue; }
        const a = b.life / b.max;
        if (b.k === 'f') {
          b.x += (b.vx + Math.sin(now / 110 + b.y / 17) * 22) * dt; b.y += b.vy * dt;
          const r = b.r * (0.35 + a * 0.75);
          g.globalAlpha = a * 0.42;
          g.drawImage(glow(a > 0.7 ? '255,226,130' : a > 0.38 ? '255,138,31' : '226,44,10'), b.x - r, b.y - r * 1.35, r * 2, r * 2.7);
        } else {
          b.vy += 430 * dt; b.vx *= 0.985;
          const [ox, oy] = [b.x, b.y];
          b.x += b.vx * dt; b.y += b.vy * dt;
          g.globalAlpha = Math.min(1, a * 1.6);
          g.strokeStyle = a > 0.5 ? '#FFE9A8' : '#FF9A2E'; g.lineWidth = b.r; g.lineCap = 'round';
          g.beginPath(); g.moveTo(ox - b.vx * 0.012, oy - b.vy * 0.012); g.lineTo(b.x, b.y); g.stroke();
        }
      }
      g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
      if (t < FIRE_MS || parts.length) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [fx]);
  return fx ? <canvas ref={ref} className={`pr-fx ${fx.ok ? '' : 'is-frost'}`} aria-hidden="true" /> : null;
}
