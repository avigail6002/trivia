// ===== אפקטים של הדמיית "אש נגד קרח" (/screen/demo-fireice) =====
// Canvas שקוף מעל רקע המשחק (sx-bg + אש וקרח בפינות) ומתחת לכל הרכיבים – רק דברים שזזים:
// · כל ניחוש = יריה קטנה מהאייקון של השחקן אל היעד (המספר הסודי / לוח האותיות): כדור אש או רסיס קרח.
// · אות מיותרת שנעלמת: נשרפת לאפר / מתנפצת לרסיסים.
// · ניצחון בסבב: גלי הדף מהיעד, וקיר להבות (אש) או סופת פתיתים וכפור מסתעף (קרח).
// הקואורדינטות ב-rem של הבמה (120×67.5, ממורכזת במסך), כמו שאר רכיבי המסך.

export const STAGE_W = 120;
export const STAGE_H = 67.5;
// לוח האותיות (סבב מילה): מרכז, גודל משבצת ומרווח – משותף לרכיב ולאפקטים
export const GRID = { x: 60, y: 49.3, tw: 11.6, th: 7.2, gap: 1.1 };

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const rnd = (a, b) => a + Math.random() * (b - a);
const TAU = Math.PI * 2;

// ---- ספרייטים של זוהר (מצוירים פעם אחת) ----
function glow(stops, size = 96) {
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  stops.forEach(([o, col]) => gr.addColorStop(o, col));
  g.fillStyle = gr;
  g.fillRect(0, 0, size, size);
  return c;
}
function makeSprites() {
  return {
    fire: glow([[0, 'rgba(255,250,225,1)'], [0.16, 'rgba(255,214,120,.95)'], [0.42, 'rgba(255,112,22,.55)'], [1, 'rgba(255,60,0,0)']]),
    ember: glow([[0, 'rgba(255,205,130,1)'], [0.3, 'rgba(255,96,22,.62)'], [1, 'rgba(190,28,0,0)']]),
    flame: glow([[0, 'rgba(255,240,185,.9)'], [0.25, 'rgba(255,170,52,.72)'], [0.6, 'rgba(226,58,10,.32)'], [1, 'rgba(110,10,0,0)']]),
    ice: glow([[0, 'rgba(255,255,255,1)'], [0.18, 'rgba(205,242,255,.9)'], [0.48, 'rgba(92,190,255,.45)'], [1, 'rgba(40,120,255,0)']]),
  };
}

const LIGHT = { spark: 1, ember: 1, flake: 1, flame: 1 };

export class FireIceFX {
  constructor(canvas) {
    this.c = canvas;
    this.ctx = canvas.getContext('2d');
    this.spr = makeSprites();
    this.frostC = document.createElement('canvas');
    this.frostCtx = this.frostC.getContext('2d');
    this.time = 0;
    this.parts = []; this.shots = []; this.waves = [];
    this.win = null; this.frost = null; this.frostAlpha = 0;
    this.target = { x: 60, y: 35.5, hw: 11, hh: 4 };
    this.resize();
  }

  resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.dpr = dpr;
    this.W = window.innerWidth; this.H = window.innerHeight;
    this.c.width = Math.round(this.W * dpr); this.c.height = Math.round(this.H * dpr);
    this.rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    this.ox = (this.W - STAGE_W * this.rem) / 2;
    this.oy = (this.H - STAGE_H * this.rem) / 2;
    this.frostC.width = this.c.width; this.frostC.height = this.c.height;
    if (this.frost) this.frost.drawn = 0;   // הקנבס התאפס – מציירים את הכפור מחדש
  }

  px(x) { return this.ox + x * this.rem; }
  py(y) { return this.oy + y * this.rem; }

  // היעד של היריות: { x, y, hw, hh } – מרכז וחצי רוחב / גובה (rem)
  setTarget(t) { this.target = t; }

  // ניקוי בין סבבים
  reset() {
    this.shots = []; this.waves = [];
    this.win = null; this.frost = null;
    this.parts = [];
  }

  // ---------- חלקיקים ----------
  add(p) {
    if (this.parts.length > 1400) return;
    p.max = p.life;
    this.parts.push(p);
  }

  updParts(dt) {
    const arr = this.parts;
    let j = 0;
    for (const p of arr) {
      p.life -= dt;
      if (p.life <= 0) continue;
      const dr = 1 - (p.drag || 0) * dt;
      p.vx *= dr;
      p.vy = p.vy * dr + (p.g || 0) * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.vr) p.rot += p.vr * dt;
      if (p.grow) p.size = Math.max(0.5, p.size + p.grow * dt);
      arr[j++] = p;
    }
    arr.length = j;
  }

  drawOne(p) {
    const { ctx, spr } = this;
    const fin = p.fin ? clamp((p.max - p.life) / p.fin, 0, 1) : 1;
    const a = clamp(p.life / p.max, 0, 1) * fin * (p.alpha ?? 1);
    if (a <= 0.003) return;
    ctx.globalAlpha = a;
    const s = p.size;
    switch (p.kind) {
      case 'spark': ctx.drawImage(spr.fire, p.x - s, p.y - s, s * 2, s * 2); break;
      case 'ember': ctx.drawImage(spr.ember, p.x - s, p.y - s, s * 2, s * 2); break;
      case 'flake': ctx.drawImage(spr.ice, p.x - s, p.y - s, s * 2, s * 2); break;
      case 'flame': ctx.drawImage(spr.flame, p.x - s, p.y - s, s * 2, s * 2); break;
      case 'shard': {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot || 0);
        ctx.beginPath();
        ctx.moveTo(-s, -s * 0.4); ctx.lineTo(s, 0); ctx.lineTo(-s * 0.3, s * 0.6); ctx.closePath();
        ctx.fillStyle = 'rgba(210,240,255,.6)';
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.strokeStyle = 'rgba(255,255,255,.9)';
        ctx.stroke();
        ctx.restore();
        break;
      }
      case 'ash': ctx.fillStyle = 'rgb(46,34,32)'; ctx.fillRect(p.x - s / 2, p.y - s / 2, s, s); break;
      default:
    }
  }

  drawParts() {
    const { ctx } = this;
    for (const p of this.parts) if (!LIGHT[p.kind]) this.drawOne(p);
    ctx.globalCompositeOperation = 'lighter';
    for (const p of this.parts) if (LIGHT[p.kind]) this.drawOne(p);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
  }

  // ---------- יריות ----------
  // from: מרכז האייקון (rem). נוחתת בקצה היעד שפונה לקבוצה; פגיעה מדויקת – במרכזו
  shoot({ team, from, heat, exact, onLand }) {
    const t = this.target;
    const side = team === 'fire' ? 1 : -1;
    const tx = exact ? t.x : t.x + side * t.hw * rnd(0.82, 1.02);
    const ty = exact ? t.y : t.y + rnd(-t.hh, t.hh) * 0.85;
    const x0 = from.x;
    const y0 = from.y;
    this.shots.push({
      team, heat: clamp(heat, 0, 1), exact, onLand,
      x0, y0, x1: tx, y1: ty, cx: (x0 + tx) / 2, cy: Math.min(y0, ty) - rnd(3, 8),
      t: 0, dur: rnd(0.6, 0.8) * (exact ? 1.25 : 1), ang: team === 'fire' ? Math.PI : 0,
    });
  }

  updShots(dt) {
    const R = this.rem;
    for (const s of this.shots) {
      s.t += dt;
      const u = clamp(s.t / s.dur, 0, 1);
      const a = (1 - u) * (1 - u);
      const b = 2 * (1 - u) * u;
      const c = u * u;
      const px = this.px(a * s.x0 + b * s.cx + c * s.x1);
      const py = this.py(a * s.y0 + b * s.cy + c * s.y1);
      if (s.cur) s.ang = Math.atan2(py - s.cur[1], px - s.cur[0]);
      s.cur = [px, py];
      if (s.team === 'fire') {
        for (let k = 0; k < 2; k++) {
          this.add({ kind: Math.random() < 0.6 ? 'spark' : 'ember', x: px + rnd(-3, 3), y: py + rnd(-3, 3), vx: rnd(-40, 40), vy: rnd(-50, 20), life: rnd(0.2, 0.45), size: rnd(0.25, 0.5) * R, drag: 2, g: -40 });
        }
      } else {
        this.add({ kind: 'flake', x: px + rnd(-3, 3), y: py + rnd(-3, 3), vx: rnd(-30, 30), vy: rnd(-20, 30), life: rnd(0.25, 0.5), size: rnd(0.2, 0.38) * R, drag: 2, g: 30 });
      }
      if (u >= 1) { s.done = true; this.impact(s); }
    }
    this.shots = this.shots.filter((s) => !s.done);
  }

  impact(s) {
    const R = this.rem;
    const px = this.px(s.x1);
    const py = this.py(s.y1);
    const fire = s.team === 'fire';
    const n = s.exact ? 60 : 6 + Math.round(s.heat * 10);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU;
      const sp = rnd(40, s.exact ? 520 : 160);
      this.add({
        kind: fire ? (Math.random() < 0.7 ? 'spark' : 'ember') : (Math.random() < 0.5 ? 'flake' : 'shard'),
        x: px, y: py, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: rnd(0.25, 0.7), size: rnd(0.22, 0.5) * R,
        drag: 2.4, g: fire ? -60 : 180, rot: rnd(0, 6), vr: rnd(-8, 8),
      });
    }
    s.onLand?.();
  }

  drawShots() {
    const { ctx, spr } = this;
    const R = this.rem;
    for (const s of this.shots) {
      const [px, py] = s.cur || [this.px(s.x0), this.py(s.y0)];
      ctx.globalCompositeOperation = 'lighter';
      if (s.team === 'fire') {
        const size = (0.9 + 0.6 * s.heat) * R * (s.exact ? 1.6 : 1);
        ctx.globalAlpha = 1;
        ctx.drawImage(spr.fire, px - size, py - size, size * 2, size * 2);
      } else {
        const gsz = (1 + 0.5 * s.heat) * R * (s.exact ? 1.6 : 1);
        ctx.globalAlpha = 0.8;
        ctx.drawImage(spr.ice, px - gsz, py - gsz, gsz * 2, gsz * 2);
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1;
        const L = (0.9 + 0.4 * s.heat) * R * (s.exact ? 1.5 : 1);
        const w = 0.32 * R * (s.exact ? 1.4 : 1);
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(s.ang);
        ctx.beginPath();
        ctx.moveTo(L, 0); ctx.lineTo(0, w); ctx.lineTo(-L * 0.9, 0); ctx.lineTo(0, -w); ctx.closePath();
        ctx.fillStyle = 'rgba(238,251,255,.96)';
        ctx.fill();
        ctx.lineWidth = Math.max(1, 0.08 * R);
        ctx.strokeStyle = 'rgba(110,205,255,.95)';
        ctx.stroke();
        ctx.restore();
      }
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
  }

  // ---------- היעלמות אות מיותרת: נשרפת לאפר / מתנפצת ----------
  tileFx(team, x, y) {
    const R = this.rem;
    const px = this.px(x);
    const py = this.py(y);
    const hw = (GRID.tw / 2) * 0.85;
    const hh = (GRID.th / 2) * 0.85;
    if (team === 'fire') {
      for (let i = 0; i < 46; i++) {
        const ash = Math.random() < 0.4;
        this.add({
          kind: ash ? 'ash' : Math.random() < 0.5 ? 'spark' : 'ember', x: px + rnd(-hw, hw) * R, y: py + rnd(-hh, hh) * R,
          vx: rnd(-50, 50), vy: -rnd(50, 200), life: rnd(0.7, 1.5), size: (ash ? rnd(0.18, 0.36) : rnd(0.28, 0.6)) * R, drag: 0.8, g: ash ? -10 : -40,
        });
      }
      for (let i = 0; i < 8; i++) {
        this.add({ kind: 'flame', x: px + rnd(-hw, hw) * R, y: py + rnd(0, hh) * R, vx: rnd(-20, 20), vy: -rnd(60, 150), life: rnd(0.6, 1), size: rnd(1.8, 3) * R, grow: -R * 1.5, drag: 0.4 });
      }
    } else {
      for (let i = 0; i < 26; i++) {
        this.add({
          kind: 'shard', x: px + rnd(-hw, hw) * R, y: py + rnd(-hh, hh) * R, vx: rnd(-200, 200), vy: rnd(-260, -40),
          life: rnd(0.8, 1.4), size: rnd(0.45, 1) * R, g: 950, drag: 0.3, rot: rnd(0, 6), vr: rnd(-10, 10),
        });
      }
      for (let i = 0; i < 18; i++) {
        const a = Math.random() * TAU;
        const sp = rnd(60, 240);
        this.add({ kind: 'flake', x: px, y: py, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: rnd(0.5, 1), size: rnd(0.28, 0.5) * R, drag: 2.2, g: 60 });
      }
    }
  }

  // ---------- ניצחון בסבב ----------
  winFx(team) {
    const t = this.target;
    const R = this.rem;
    const cx = this.px(t.x);
    const cy = this.py(t.y);
    this.win = { team, t: 0 };
    this.waves.push({ born: this.time, delay: 0, team }, { born: this.time, delay: 0.28, team });
    if (team === 'fire') {
      for (let i = 0; i < 130; i++) {
        const a = Math.random() * TAU;
        const sp = rnd(120, 820);
        this.add({ kind: Math.random() < 0.6 ? 'spark' : 'ember', x: cx, y: cy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: rnd(0.6, 1.4), size: rnd(0.3, 0.8) * R, drag: 1.6, g: -40 });
      }
    } else {
      this.startFrost(t.x, t.y);
      for (let i = 0; i < 110; i++) {
        const a = Math.random() * TAU;
        const sp = rnd(120, 760);
        this.add({ kind: Math.random() < 0.6 ? 'flake' : 'shard', x: cx, y: cy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: rnd(0.6, 1.4), size: rnd(0.3, 0.75) * R, drag: 1.8, g: 120, rot: rnd(0, 6), vr: rnd(-8, 8) });
      }
    }
  }

  updWin(dt) {
    const w = this.win;
    w.t += dt;
    const { W, H, rem: R } = this;
    const spawn = (rate, fn) => {
      const n = dt * rate;
      const c = Math.floor(n) + (Math.random() < n % 1 ? 1 : 0);
      for (let i = 0; i < c; i++) fn();
    };
    if (w.team === 'fire' && w.t < 2.8) {
      // קיר להבות שעולה מתחתית המסך ונסחף מימין (צד האש) לשמאל
      const xMin = W * clamp(1 - w.t / 1.2, 0, 1);
      spawn(90, () => this.add({ kind: 'flame', x: rnd(xMin, W), y: H + rnd(0, 40), vx: rnd(-20, 20), vy: -rnd(160, 360), life: rnd(0.9, 1.7), size: rnd(2, 4.8) * R, grow: -R * 1.6, drag: 0.3, alpha: 0.7 }));
    }
    if (w.team === 'ice' && w.t < 2.4) {
      // סופת פתיתים שנסחפת משמאל (צד הקרח) לימין
      const xMax = W * clamp(w.t / 1.2, 0, 1);
      spawn(80, () => this.add({ kind: 'flake', x: rnd(0, xMax), y: rnd(0, H), vx: rnd(60, 180), vy: rnd(20, 70), life: rnd(1.1, 2.2), size: rnd(0.25, 0.65) * R, drag: 0.3, fin: 0.2 }));
    }
  }

  drawWaves() {
    const { ctx } = this;
    const t = this.target;
    const R = this.rem;
    const cx = this.px(t.x);
    const cy = this.py(t.y);
    ctx.globalCompositeOperation = 'lighter';
    this.waves = this.waves.filter((w) => this.time - w.born - w.delay < 1.9);
    for (const w of this.waves) {
      const tt = this.time - w.born - w.delay;
      if (tt < 0) continue;
      const a = clamp(1 - tt / 1.8, 0, 1);
      ctx.globalAlpha = 1;
      ctx.lineWidth = (0.5 + 2 * a) * R;
      ctx.strokeStyle = w.team === 'fire' ? `rgba(255,170,60,${a * 0.75})` : `rgba(184,241,255,${a * 0.75})`;
      ctx.beginPath();
      ctx.arc(cx, cy, tt * 70 * R, 0, TAU);
      ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
  }

  // ---------- כפור מסתעף (ניצחון הקרח) – בקווים דקים, כמו הכפור בפינות המסך ----------
  startFrost(x, y) {
    const segs = [];
    const speed = 42;   // rem לשנייה
    const step = 1.3;
    const grow = (sx, sy, ang, len, depth, t0, w) => {
      const n = Math.max(2, Math.round(len / step));
      let px = sx;
      let py = sy;
      let t = t0;
      let a = ang;
      for (let i = 0; i < n; i++) {
        a += rnd(-0.16, 0.16);
        a += (ang - a) * 0.3;
        const nx = px + Math.cos(a) * step;
        const ny = py + Math.sin(a) * step;
        segs.push({ x0: px, y0: py, x1: nx, y1: ny, t, w: w * (1 - (i / n) * 0.6) });
        if (depth < 2 && i > 1 && i < n - 2 && Math.random() < 0.28) {
          const side = Math.random() < 0.5 ? 1 : -1;
          grow(nx, ny, a + (side * Math.PI) / 3, len * rnd(0.22, 0.4) * (1 - (i / n) * 0.5), depth + 1, t, w * 0.62);
        }
        px = nx; py = ny; t += step / speed;
      }
    };
    const rot = rnd(0, Math.PI / 3);
    for (let k = 0; k < 6; k++) grow(x, y, rot + (k * Math.PI) / 3, 42, 0, 0, 0.2);
    // כפור שמטפס פנימה מהשוליים, כמו על חלון
    for (let k = 0; k < 10; k++) {
      const side = k % 4;
      const sx = side === 0 ? 0 : side === 1 ? STAGE_W : rnd(0, STAGE_W);
      const sy = side === 2 ? 0 : side === 3 ? STAGE_H : rnd(0, STAGE_H);
      const ang = Math.atan2(STAGE_H / 2 - sy, STAGE_W / 2 - sx) + rnd(-0.6, 0.6);
      grow(sx, sy, ang, rnd(14, 26), 1, rnd(0.3, 0.9), 0.18);
    }
    segs.sort((a, b) => a.t - b.t);
    this.frost = { segs, t: 0, drawn: 0 };
    this.frostAlpha = 1;
    this.frostCtx.setTransform(1, 0, 0, 1, 0, 0);
    this.frostCtx.clearRect(0, 0, this.frostC.width, this.frostC.height);
  }

  growFrost(dt) {
    const fr = this.frost;
    fr.t += dt;
    const fc = this.frostCtx;
    const R = this.rem;
    if (fr.drawn === 0) { fc.setTransform(1, 0, 0, 1, 0, 0); fc.clearRect(0, 0, this.frostC.width, this.frostC.height); }
    fc.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    fc.lineCap = 'round';
    let i = fr.drawn;
    while (i < fr.segs.length && fr.segs[i].t <= fr.t) {
      const s = fr.segs[i++];
      fc.beginPath(); fc.moveTo(this.px(s.x0), this.py(s.y0)); fc.lineTo(this.px(s.x1), this.py(s.y1));
      fc.lineWidth = s.w * R * 3;
      fc.strokeStyle = 'rgba(110,190,255,.12)';
      fc.stroke();
      fc.lineWidth = Math.max(1, s.w * R);
      fc.strokeStyle = 'rgba(230,250,255,.62)';
      fc.stroke();
    }
    fr.drawn = i;
  }

  drawFrost() {
    if (this.frostAlpha <= 0) return;
    const { ctx } = this;
    ctx.globalAlpha = this.frostAlpha;
    ctx.drawImage(this.frostC, 0, 0, this.W, this.H);
    ctx.globalAlpha = 1;
  }

  // ---------- פריים ----------
  // draw=false – רק מקדמים את הזמן (קפיצה קדימה)
  frame(dt, draw = true) {
    const { ctx } = this;
    this.time += dt;
    if (dt > 0) {
      this.updShots(dt);
      this.updParts(dt);
      if (this.win) this.updWin(dt);
      if (this.frost) {
        this.growFrost(dt);
        // אחרי שהכפור התפשט הוא נרגע לשכבה עדינה, כדי שהלוח והניחושים יישארו קריאים
        const last = this.frost.segs.length ? this.frost.segs[this.frost.segs.length - 1].t : 0;
        if (this.frost.t > last + 0.8) this.frostAlpha = Math.max(0.42, this.frostAlpha - dt * 0.6);
      } else if (this.frostAlpha > 0) this.frostAlpha = Math.max(0, this.frostAlpha - dt * 1.2);
    }
    if (!draw) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.c.width, this.c.height);
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    this.drawFrost();
    this.drawWaves();
    this.drawShots();
    this.drawParts();
  }
}
