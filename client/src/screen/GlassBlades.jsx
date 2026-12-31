import { useLayoutEffect, useRef } from 'react';

// סמן ההדחה במראה הערפילי: זכוכית חלבית מעוצבת שעולה מלמטה, לא סימטרית. כמה סקיצות לבחירה (‎?blade=).
// לכל סקיצה שתי שכבות: אחורית (מאחורי השחקנים) וקדמית, שמכסה את המודחים ומטשטשת אותם.
// יחידות הציור: rem. y=0 הוא קו ההדחה, למעלה שלילי
const HEAD = 15;

const rng = (seed) => () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const mix = (a, b, t) => a + (b - a) * t;
const clamp = (v) => Math.max(0, Math.min(1, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
function noise(x, y) {
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  return mix(mix(hash(i, j), hash(i + 1, j), a), mix(hash(i, j + 1), hash(i + 1, j + 1), a), b);
}
const soft = (x, y) => noise(x, y) * 0.78 + noise(x * 2.1 + 7, y * 2.1 + 3) * 0.22;
// קו הרקיע: שתי פסגות שונות, גבוהה משמאל לאמצע-ימין ונמוכה בצד השני (u: 0–1)
const hump = (u, c, w) => Math.exp(-(((u - c) / w) ** 2));
const skyline = (u) => 9.5 * hump(u, 0.77, 0.12) + 5.5 * hump(u, 0.13, 0.09) + 2.2 * hump(u, 0.46, 0.1);

// ציור לפי נקודות: f(x, y, u) מחזירה [r, g, b, alpha 0–1]
function pixels(ctx, W, H, step, f) {
  const n = Math.ceil(W / step), m = Math.ceil((H + HEAD) / step);
  const c = document.createElement('canvas'); c.width = n; c.height = m;
  const g = c.getContext('2d'), img = g.createImageData(n, m);
  for (let j = 0, k = 0; j < m; j++) for (let i = 0; i < n; i++, k += 4) {
    const p = f(i * step, j * step - HEAD, (i * step) / W);
    img.data[k] = p[0]; img.data[k + 1] = p[1]; img.data[k + 2] = p[2]; img.data[k + 3] = 255 * clamp(p[3]);
  }
  g.putImageData(img, 0, 0);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(c, 0, -HEAD, n * step, m * step);
}
const area = (ctx, W, H, edge) => {
  ctx.beginPath(); ctx.moveTo(0, H);
  for (let x = 0; x <= W + 0.1; x += 0.2) ctx.lineTo(x, edge(x));
  ctx.lineTo(W, H); ctx.closePath();
};

// קצה קרוע: סחיפה ארוכה ולא אחידה, ועליה שיניים קטנות של שבר טבעי. rough – כמה מחוספס
const torn = (x, seed, amp, rough) => {
  const slow = (soft(x * 0.045 + seed, seed * 3.1) - 0.5) * 2 * amp;
  const chip = (noise(x * 0.42 + seed * 5, seed) - 0.5) * 1.1 + (noise(x * 1.15 + seed * 9, seed + 4) - 0.5) * 0.55 + (noise(x * 3.1, seed + 8) - 0.5) * 0.24 + (noise(x * 7.5, seed + 12) - 0.5) * 0.1;
  return slow + chip * rough * mix(0.45, 1.25, noise(x * 0.13 + seed, seed + 20));   // יש קטעים חלקים ויש שבורים
};

const KINDS = {
  // כפור: לוח אחד של זכוכית. הקצה שבור וטבעי, הכפור צפוף לידו ונמס פנימה בשרכים עדינים, ומעליו אד קר
  frost({ back, front, mask, W, H }) {
    const EDGE = [], DEEP = [], q = 0.05;
    for (let i = 0; i * q <= W + 1; i++) {
      const x = i * q, u = x / W;
      EDGE[i] = 0.9 * (0.5 - u) + torn(x, 3, 0.75, 0.62);
      DEEP[i] = 0.8 + 3.4 * soft(x * 0.11 + 2, 6) ** 1.6 + 1.5 * hump(u, 0.22, 0.1) + 1.1 * hump(u, 0.83, 0.07);
    }
    const at = (A, x) => A[Math.min(A.length - 1, Math.max(0, Math.round(x / q)))];
    // שרכי כפור: סיבים דקים שיורדים מהקצה, מתעקלים מעט ונמסים. בלי קווי מתאר סגורים, שנראים כמו שיש
    const fern = (x, y, d) => {
      const w = (soft(x * 0.35 + 3, y * 0.2) - 0.5) * 3.2, s = x + w * smooth(0, 5, d);
      return smooth(0.55, 0.95, noise(s * 5.2, d * 0.32 + 5)) * 0.6 + smooth(0.6, 0.95, noise(s * 11, d * 0.55 + 9)) * 0.5;
    };
    pixels(back, W, H, 0.12, (x, y) => {
      const up = at(EDGE, x) - y; if (up < -3) return [220, 236, 255, 0];
      const v = soft(x * 0.16 + 5, y * 0.24 + 1), k = Math.max(0, up);
      return [226, 239, 255, 0.46 * smooth(0.18, 0.85, v) * Math.exp(-k / (1.1 + 2.6 * v)) * smooth(-3, 0.4, up)];
    });
    pixels(mask, W, H, 0.05, (x, y) => [0, 0, 0, smooth(-0.03, 0.05, y - at(EDGE, x))]);
    pixels(front, W, H, 0.05, (x, y, u) => {
      const d = y - at(EDGE, x); if (d < -0.02) return [255, 255, 255, 0];
      const L = at(DEEP, x), near = Math.exp(-d / L), g = 0.75 + 0.5 * noise(x * 13, y * 13);
      const light = 0.07 * smooth(0.35, 0.8, soft(x * 0.05 + y * 0.05 + 3, y * 0.03 + 2)) * smooth(0, 6, d);   // משטח אור רחב בעומק הזכוכית
      const a = 0.9 * Math.exp(-d / 0.06) + 0.5 * near * near * g + 0.34 * fern(x, y, d) * Math.exp(-d / (L * 1.5)) + light;
      return [mix(222, 250, near), mix(236, 253, near), 255, a * (0.82 + 0.18 * Math.cos((u - 0.3) * 5))];
    });
    // עובי הלוח: שפה שנייה, עמומה, שמלווה את הקצה מלמטה – כך רואים שזה גוש ולא קו
    front.lineJoin = 'round'; front.beginPath();
    for (let x = 0; x <= W; x += 0.15) front.lineTo(x, at(EDGE, x) + 0.85 + 0.5 * soft(x * 0.2 + 7, 3) + 0.16 * (noise(x * 1.7, 5) - 0.5));
    front.lineWidth = 0.07; front.strokeStyle = 'rgba(236,247,255,.42)'; front.stroke();
    // סדקים: קווי שבר דקים ומסתעפים שיורדים מהקצה, ומשטח שבור לצד כל אחד תופס מעט אור
    const r = rng(41);
    const crack = (x, y, ang, len, wd, depth) => {
      const pts = [[x, y]]; let a = ang, left = len;
      while (left > 0) {
        const st = Math.min(left, 0.7 + 1.9 * r()); a += (r() - 0.5) * 0.85; a += (ang - a) * 0.35;
        x += Math.sin(a) * st; y += Math.cos(a) * st; pts.push([x, y]); left -= st;
        if (depth < 2 && left > 1.5 && r() < 0.42) crack(x, y, a + (r() < 0.5 ? -1 : 1) * (0.5 + 0.55 * r()), left * (0.35 + 0.3 * r()), wd * 0.62, depth + 1);
      }
      const [x0, y0] = pts[0], [x1, y1] = pts[pts.length - 1];
      const fade = (al) => { const l = front.createLinearGradient(x0, y0, x1, y1); l.addColorStop(0, `rgba(244,250,255,${al})`); l.addColorStop(0.55, `rgba(214,234,255,${al * 0.55})`); l.addColorStop(1, 'rgba(200,226,255,0)'); return l; };
      const path = (dx) => { front.beginPath(); pts.forEach(([px, py]) => front.lineTo(px + dx, py)); };
      if (depth === 0) { path(0); for (let i = pts.length - 1; i >= 0; i--) front.lineTo(pts[i][0] + 1.5 * (1 - i / pts.length) + 0.25, pts[i][1] + 0.2); front.closePath(); front.fillStyle = fade(0.17); front.fill(); }
      path(0.09); front.lineWidth = wd * 1.5; front.strokeStyle = 'rgba(20,48,92,.30)'; front.stroke();
      path(0); front.lineWidth = wd; front.strokeStyle = fade(depth ? 0.6 : 0.85); front.stroke();
    };
    for (const [u, len, ang] of [[0.07, 9, 0.35], [0.21, 5, -0.4], [0.345, 14, 0.12], [0.49, 6.5, 0.5], [0.63, 11, -0.28], [0.77, 5, 0.3], [0.885, 9.5, -0.42]]) crack(u * W, at(EDGE, u * W), ang, len, 0.095, 0);
  },

  // שבר קרח: קצה טבעי, קרוע ולא אחיד, עם פס קרח צפוף שעוביו משתנה, ומתחתיו שכבות זכוכית חלבית
  shelf({ back, front, mask, W, H }) {
    const EDGE = [], LOW = [], B1 = [], B2 = [], S1 = [], S2 = [], q = 0.05;
    for (let i = 0; i * q <= W + 1; i++) {
      const x = i * q, u = x / W;
      EDGE[i] = torn(x, 3, 0.7, 0.95) - 0.1;
      LOW[i] = EDGE[i] + Math.max(0.28, 1.55 + 1.9 * (soft(x * 0.075 + 4, 9) - 0.45) * 2 + torn(x, 17, 0.2, 1.7));
      B1[i] = -0.9 - 3.4 * smooth(0.35, 0.8, u) * (1 - 0.5 * smooth(0.86, 1, u)) - 1.3 * smooth(0.3, 0.04, u) + torn(x, 7, 0.9, 1.25);
      B2[i] = -0.35 - 1.5 * smooth(0.5, 0.9, u) - 2.3 * smooth(0.42, 0.1, u) + torn(x, 13, 0.8, 1.1);
      S1[i] = 5.4 + 2.6 * u + torn(x, 23, 1.6, 1.2); S2[i] = 11.5 - 3.4 * u + torn(x, 31, 2, 1.3);
    }
    const at = (A, x) => A[Math.min(A.length - 1, Math.max(0, Math.round(x / q)))];
    const grain = (x, y) => noise(x * 9, y * 9) * 0.5 + noise(x * 21, y * 21) * 0.5;
    pixels(back, W, H, 0.05, (x, y) => {
      const d1 = y - at(B1, x), d2 = y - at(B2, x); let a = 0;
      if (d1 > 0) a = (0.30 * Math.exp(-d1 / 3.2) + 0.55 * Math.exp(-d1 / 0.1)) * (0.8 + 0.35 * grain(x, y));
      if (d2 > 0) a += (0.34 * Math.exp(-d2 / 2.4) + 0.6 * Math.exp(-d2 / 0.09)) * (0.8 + 0.35 * grain(x + 9, y)) * (1 - a);
      const t = smooth(-6, 0, y);
      return [mix(255, 220, t), mix(238, 238, t), mix(226, 255, t), a * (1 - smooth(1, 6, y))];
    });
    pixels(mask, W, H, 0.05, (x, y) => [0, 0, 0, smooth(-0.03, 0.03, y - at(EDGE, x))]);
    pixels(front, W, H, 0.05, (x, y) => {
      const d = y - at(EDGE, x); if (d < 0) return [255, 255, 255, 0];
      const low = y - at(LOW, x), g = grain(x, y);
      let c = [240, 247, 255], a = 0.85 * Math.exp(-d / 0.07);
      if (low < 0) {                                   // פס הקרח הצפוף: בועות אוויר ונקבים קטנים
        const pit = smooth(0.74, 0.86, noise(x * 3.3 + 5, y * 3.3)) * 0.5, bub = smooth(0.8, 0.9, noise(x * 5.1, y * 5.1 + 7));
        a = Math.max(a, 0.5 + 0.2 * (g - 0.5) * 2 - pit * 0.42 + bub * 0.32 + 0.16 * Math.exp(low / 0.12)); c = [mix(233, 250, bub), mix(243, 252, bub), 255];
      } else {                                         // צל רך מתחת לשבר, ושכבות עמוקות יותר
        a = Math.max(a, 0.05 * g);
        for (const L of [S1, S2]) { const e = y - at(L, x); if (e > 0) a += (0.13 * Math.exp(-e / 2.6) + 0.2 * Math.exp(-e / 0.09)) * (0.75 + 0.5 * g); }
        const sh = 0.34 * Math.exp(-low / 0.55); if (sh > a) return [38, 74, 122, sh];
      }
      return [...c, a];
    });
  },

  // צעיפי משי: קפלי זכוכית דקים ושקופים שחוצים זה את זה
  silk({ back, front, mask, W, H }) {
    const V = Array.from({ length: 11 }, (_, i) => ({ p: hash(i, 1) * 6.3, q: hash(i, 2) * 6.3, a: mix(0.5, 1.15, hash(i, 3)), s: (hash(i, 4) - 0.5) * 5, f: mix(0.7, 1.7, hash(i, 5)), k: mix(3, 10, hash(i, 6)), w: i % 3 === 0 }));
    const top = (v, u) => -(skyline(u + v.s * 0.012) * v.a) + 1.3 * Math.sin(u * 6.3 * v.f + v.p) + 0.6 * Math.sin(u * 15 * v.f + v.q) + v.s * 0.35 + 0.8;
    pixels(back, W, H, 0.07, (x, y, u) => {
      let a = 0, warm = 0;
      for (const v of V) {
        const d = y - top(v, u);
        if (d < 0) continue;
        const fold = 0.65 + 0.35 * Math.sin(u * 22 * v.f + v.p + d * 0.25);
        a += (0.2 * Math.exp(-d / v.k * 1.6) * fold + 0.5 * Math.exp(-d / 0.16)) * (1 - a);
        if (v.w) warm += 0.12 * Math.exp(-d / 3);
      }
      const t = smooth(-9, 1, y);
      return [mix(255, 214, t), mix(232, 234, t) + warm * 10, mix(214, 255, t), a * (1 - smooth(1, 8, y))];
    });
    const edge = (x) => 0.7 * Math.sin((x / W) * 9 + 0.6) + 0.35 * Math.sin((x / W) * 21) - 0.3;
    area(mask, W, H, edge); mask.fill();
    pixels(front, W, H, 0.08, (x, y, u) => {
      let a = 0; const e = edge(x);
      if (y < e) return [255, 255, 255, 0];
      a += 0.75 * Math.exp(-(y - e) / 0.13);
      for (let i = 0; i < 6; i++) { const v = V[i], d = y - (e + 1.4 + i * 2.6 + 1.5 * Math.sin(u * 5 * v.f + v.p) + 0.8 * Math.sin(u * 13 + v.q)); if (d > 0) a += 0.09 * Math.exp(-d / 2.4) + 0.13 * Math.exp(-d / 0.12); }
      return [240, 248, 255, a];
    });
  },

  // אגת: שכבות דקות וזורמות, כמו פרוסת אבן אגת מוארת מאחור
  agate({ back, front, mask, W, H }) {
    const warp = (x, y) => { const a = soft(x * 0.05 + 3, y * 0.06), b = soft(x * 0.05 + 9, y * 0.07 + 5); return soft(x * 0.045 + a * 1.9, y * 0.07 + b * 1.6); };
    const field = (x, y, u) => y + skyline(u) * 0.9 + (warp(x, y) - 0.5) * 12;
    const bands = (f) => {
      const n = f * 1.25 + 0.6 * noise(f * 0.8, 4), i = Math.floor(n), t = n - i, tone = hash(i, 8);
      return { tone, line: Math.exp(-t / 0.1) + Math.exp(-(1 - t) / 0.05) * 0.5, i };
    };
    pixels(back, W, H, 0.07, (x, y, u) => {
      const f = field(x, y, u);
      if (f < -0.05) return [255, 255, 255, 0];
      const b = bands(f), t = smooth(-8, 2, y), edge = Math.exp(-Math.max(0, f) / 0.14);
      return [mix(255, 200, t), mix(226, 226, t), mix(205, 255, t), (0.07 + 0.26 * b.tone + 0.22 * b.line) * smooth(-0.05, 0.05, f) + 0.6 * edge];
    });
    const inFront = (x, y, u) => y + 0.6 + (warp(x + 30, y) - 0.5) * 5;
    pixels(mask, W, H, 0.08, (x, y, u) => [0, 0, 0, smooth(-0.06, 0.06, inFront(x, y, u))]);
    pixels(front, W, H, 0.08, (x, y, u) => {
      const f = inFront(x, y, u); if (f < -0.05) return [255, 255, 255, 0];
      const b = bands(y * 0.42 + (warp(x, y) - 0.5) * 11 + 40), fade = 1 - smooth(4, 20, y) * 0.65;
      return [236, 246, 255, (0.13 * b.tone + 0.13 * b.line) * fade + 0.7 * Math.exp(-Math.max(0, f) / 0.12)];
    });
  },

  // פסיפס: חלוקי זכוכית שנצמדים זה לזה, וככל שעולים הם מתפזרים ונעלמים
  mosaic({ back, front, mask, W, H }) {
    const S = 3.3;
    const cell = (x, y) => {
      const gx = Math.floor(x / S), gy = Math.floor(y / S); let d1 = 99, d2 = 99, c = null;
      for (let j = gy - 1; j <= gy + 1; j++) for (let i = gx - 1; i <= gx + 1; i++) {
        const cx = (i + 0.12 + 0.76 * hash(i, j + 50)) * S, cy = (j + 0.12 + 0.76 * hash(i + 70, j)) * S, d = Math.hypot(x - cx, y - cy);
        if (d < d1) { d2 = d1; d1 = d; c = [i, j, cx, cy]; } else if (d < d2) d2 = d;
      }
      return { gap: d2 - d1, c };
    };
    const seen = (c, part) => {
      const h = hash(c[0] + 5, c[1] + 9);
      if (part === 'front') return c[3] > 0.6 + (h - 0.5) * 1.6 ? 1 : 0;
      const over = -c[3] - skyline(c[2] / W) * 1.0;          // כמה מעל קו הרקיע
      return over < -1.5 ? 1 : h > smooth(-1.5, 3.2, over) * 1.1 ? 1 - smooth(-1.5, 3.4, over) * 0.75 : 0;
    };
    const paint = (part, k) => (x, y) => {
      const { gap, c } = cell(x, y), on = seen(c, part);
      if (!on) return [255, 255, 255, 0];
      const body = smooth(0.14, 0.24, gap), rim = body * Math.exp(-(gap - 0.2) / 0.16), tone = hash(c[0] + 2, c[1] + 31);
      const lit = clamp(0.5 - ((x - c[2]) * -0.35 + (y - c[3]) * 0.6) / S), t = smooth(-9, 1, y);
      return [mix(255, 208, t), mix(230, 232, t), mix(210, 255, t), on * body * k * (0.1 + 0.26 * tone + 0.3 * lit * lit + 0.55 * rim * (0.35 + lit))];
    };
    pixels(back, W, H, 0.065, (x, y) => (y > 3 ? [0, 0, 0, 0] : paint('back', 0.95)(x, y)));
    pixels(mask, W, H, 0.08, (x, y) => { const { gap, c } = cell(x, y); return [0, 0, 0, seen(c, 'front') * (y > 2.5 ? 1 : smooth(0.06, 0.18, gap))]; });
    pixels(front, W, H, 0.07, (x, y) => paint('front', 0.5 * (1 - smooth(1, 16, y) * 0.75))(x, y));
  },

  // זכוכית מפוספסת: צינורות זכוכית מעוגלים ברוחב ובגובה משתנים
  reeds({ back, front, mask, W, H }) {
    const r = rng(29);
    const tube = (g, x, w, top, a) => {
      const l = g.createLinearGradient(x, 0, x + w, 0);
      [[0, 0.10], [0.1, 0.55], [0.2, 0.20], [0.55, 0.08], [0.82, 0.30], [0.93, 0.62], [1, 0.12]].forEach(([p, o]) => l.addColorStop(p, `rgba(${p > 0.6 ? '255,240,228' : '226,241,255'},${o * a})`));
      g.fillStyle = l; g.beginPath(); g.roundRect(x, top, w, H - top + 4, [w / 2, w / 2, 0, 0]); g.fill();
      g.lineWidth = 0.09; const s = g.createLinearGradient(0, top, 0, top + w * 1.6); s.addColorStop(0, `rgba(255,255,255,${a})`); s.addColorStop(1, 'rgba(255,255,255,0)'); g.strokeStyle = s; g.stroke();
    };
    for (let row = 0; row < 2; row++) for (let x = -r() * 1.5; x < W;) {
      const w = mix(1.6, 4.4, r() ** 1.5), u = (x + w / 2) / W;
      tube(back, x, w, -(skyline(u) * mix(0.55, 1.15, r()) + r() * 2.6) + (row ? 0.6 : -0.4), row ? 0.8 : 0.5); x += w + (row ? 0.08 : 0.3);
    }
    for (let x = -0.4; x < W;) {
      const w = mix(2.2, 5.4, r()), top = mix(-1.1, 0.9, r());
      tube(front, x, w, top, 0.42); mask.beginPath(); mask.roundRect(x, top, w + 0.02, H - top + 4, [w / 2, w / 2, 0, 0]); mask.fill(); x += w;
    }
  },

};
// מסגרת כפור שצומחת משולי המסך (מסך ההקפאה). אותו חומר כמו סמן ההדחה
export function FrostFrame() {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const c = ref.current, n = 640, m = 360, g = c.getContext('2d'), img = g.createImageData(n, m);
    c.width = n; c.height = m;
    for (let j = 0, k = 0; j < m; j++) for (let i = 0; i < n; i++, k += 4) {
      const x = i / 10, y = j / 10, d = Math.min(x, 64 - x, y * 1.15, (36 - y) * 0.95);
      const L = 1.1 + 7.5 * soft(x * 0.09 + 4, y * 0.1 + 8) ** 2.2, w = (soft(x * 0.25, y * 0.25 + 3) - 0.5) * 5;
      const near = Math.exp(-d / L), f = smooth(0.5, 0.95, noise(x * 2.4 + w, y * 2.4 - w)) * 0.55 + smooth(0.55, 0.95, noise(x * 5 - w, y * 5 + w)) * 0.45;
      img.data[k] = 226; img.data[k + 1] = 240; img.data[k + 2] = 255; img.data[k + 3] = 255 * clamp(0.62 * near * near + 0.5 * f * near);
    }
    g.putImageData(img, 0, 0);
  }, []);
  return <canvas ref={ref} className="ms-frost" aria-hidden />;
}
export const BLADES = Object.keys(KINDS);
const kindOf = () => { try { const k = new URLSearchParams(window.location.search).get('blade'); return KINDS[k] ? k : 'frost'; } catch { return 'frost'; } };

export default function GlassBlades({ up, left, top, width: w, height, rem }) {
  const back = useRef(null), front = useRef(null), glass = useRef(null);
  const y0 = top - HEAD * rem, h = height - y0, kind = kindOf();
  const ok = w > 50 && h > 50;
  useLayoutEffect(() => {
    if (!ok) return;
    const dpr = Math.min(1.5, window.devicePixelRatio || 1);
    const open = (c) => { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); const g = c.getContext('2d'); g.setTransform(rem * dpr, 0, 0, rem * dpr, 0, HEAD * rem * dpr); g.lineCap = 'round'; return g; };
    const m = document.createElement('canvas');
    KINDS[kind]({ back: open(back.current), front: open(front.current), mask: open(m), W: w / rem, H: h / rem - HEAD });
    const url = `url(${m.toDataURL()})`;
    glass.current.style.maskImage = url; glass.current.style.webkitMaskImage = url;
  }, [ok, kind, Math.round(w), Math.round(h), rem]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!ok) return null;
  const box = { left, top: y0, width: w, height: h };
  return (
    <>
      <div className="ms-blades is-back" style={box}><canvas ref={back} className={`ms-rise ${up ? 'is-up' : ''}`} style={{ '--t': '0s' }} /></div>
      <div className="ms-blades is-front" style={box}>
        <div className={`ms-rise ms-front ${up ? 'is-up' : ''}`} style={{ '--t': kind === 'frost' ? '0s' : '.25s' }}><div ref={glass} className="ms-front-glass" /><canvas ref={front} /></div>
      </div>
    </>
  );
}
