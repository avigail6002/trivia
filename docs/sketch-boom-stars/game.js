'use strict';
{
const $ = (q) => document.querySelector(q), clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), mix = (a, b, k) => a + (b - a) * k;
const step = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const settle = (t) => (t <= 0 ? 0 : 1 - Math.exp(-t * 3.4) * Math.cos(t * 3.1));   // תנועה כבדה, עם נשימה קטנה בסוף
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- הסיבוב: כמו היום. מספר סודי, רמז רק של חם וקר, מי שפוגע ראשון מנצח ---------- */
const NAMES = ['נתן', 'משה', 'יעקב', 'דוד'], SECRET = 613, WIN = 2;
const heat = (g) => (g === SECRET ? 1 : clamp(1 - Math.abs(g - SECRET) / 430, .04, .97));
const GUESS = [[4.2, 0, 300], [6.2, 1, 900], [8.2, 3, 480], [10.2, 2, 750], [12.4, 0, 520], [14.2, 1, 985], [16, 3, 560], [17.8, 2, 380], [19.6, 0, 690], [21.2, 1, 700], [22.8, 3, 600], [24.2, 2, 655], [25.6, 0, 580], [27, 3, 620], [29.4, 2, SECRET]];
const HIT = GUESS.at(-1)[0], GATHER = HIT + 1.1, BANG = HIT + 3.3, END = BANG + 9;
const BANDS = [[1, 'בול!', '#ffd98a'], [.9, 'רותח', '#ff8a4a'], [.7, 'חם', '#ffab5c'], [.4, 'פושר', '#f2d07a'], [.15, 'קר', '#84cbf0'], [0, 'קפוא', '#8db6f4']];
const bandOf = (h) => BANDS.find((b) => h >= b[0]);

const names = $('#names'), el = NAMES.map((n) => { const d = document.createElement('div'); d.innerHTML = '<b></b><p></p><small></small>'; d.firstChild.textContent = n; names.append(d); return d; });
$('#win h2').textContent = NAMES[WIN];

/* ---------- במה ---------- */
const screen = $('#screen'), stage = $('#stage'), fx = $('#fx'), cx = fx.getContext('2d');
let W = 1600, H = 900, K = 1, ox = 0, oy = 0, D = 1, quality = 1;
function size() {
  const w = screen.clientWidth, h = screen.clientHeight, tall = h > w * .95; screen.classList.toggle('tall', tall);
  W = tall ? 800 : 1600; K = tall ? w / W : Math.min(w / 1600, h / 900); if (tall) { H = h / K; W = 800; } else { W = w / K; H = h / K; }
  ox = 0; oy = 0; D = Math.min(devicePixelRatio || 1, w > 1200 ? 1 : 2) * quality; Stars.size(w, h, D, ox, oy, K, W, H);
  fx.width = w * D; fx.height = h * D; stage.style.cssText = `width:${W}px;height:${H}px;transform:scale(${K})`;
}
const tallNow = () => screen.classList.contains('tall');
const col = (i) => W * (1 - (i + .5) / 4) * .94 + W * .03;
const levels = () => (tallNow() ? { r: 82, top: H * .27, low: H * .66, floor: H * .86 } : { r: 118, top: 262, low: H - 330, floor: H - 118 });

/* ---------- מצב הכוכבים ברגע s ---------- */
function star(i, s) {
  const mine = GUESS.filter((g) => g[1] === i && g[0] <= s), g = mine.at(-1), prev = mine.at(-2), L = levels();
  const h = g ? heat(g[2]) : 0, h0 = prev ? heat(prev[2]) : 0, k = g ? settle((s - g[0]) * 1.15) : 0;
  const pos = g ? mix(h0, h, k) : 0, temp = g ? mix(h0, h, step(0, 1.3, s - g[0])) : 0;
  const yOf = (v) => mix(L.low, L.top, v ** 1.9);
  let x = col(i), y = yOf(clamp(pos, -.05, 1.03)) + (calm ? 0 : Math.sin(s * .9 + i * 1.9) * 5), r = L.r, t = temp ** 1.45 * .95, b = 0, x2 = 0, a = 1;
  const best = mine.length > 1 ? mine.reduce((m, q) => (heat(q[2]) > heat(m[2]) ? q : m)) : null;
  // אחרי הפגיעה: השלושה כבים ויורדים, הרביעי בא למרכז ומתכווץ
  const cx0 = W / 2, cy0 = tallNow() ? H * .42 : H * .41, e = s - GATHER;
  if (e > 0) {
    if (i !== WIN) { const q = step(0, 1.7, e + (i % 2) * .15); y = mix(y, L.floor - r * .93, q); t = mix(t, .1, step(0, 1.5, e)); x = mix(x, cx0 + (tallNow() ? [.36, 0, 0, -.36] : [.40, .235, 0, -.33])[i] * W, step(.2, 2, e)); }
    else {
      const q = step(0, 1.5, e); x = mix(x, cx0, q); y = mix(y, cy0, q); t = mix(t, 1, step(0, 1, e)); const sq = step(.9, 2.15, e);
      r *= mix(1, 1.35, q) * (1 - sq * .36); x2 = sq * (.75 + .25 * Math.sin(s * 34)); if (!calm) { x += Math.sin(s * 71) * sq * 3.2; y += Math.cos(s * 83) * sq * 3.2; }
    }
  }
  const z = s - BANG;
  if (z > 0 && i === WIN) { b = 1; x2 = 0; const g2 = 1 - Math.exp(-z * 1.6); r = mix(L.r * .8, tallNow() ? 190 : 205, g2); a = step(.75, 2.1, z); y = mix(cy0, tallNow() ? H * .38 : H * .37, step(1, 3, z)); t = 1; }
  return { i, x, y, r, t, b, x2, a, g, prev, best, h, light: 0, tint: [1, .3, .06] };
}

/* ---------- חלקיקים: גיצים, קרום שמתקלף, אבק כפור ---------- */
const bits = [], rnd = (a, b) => a + Math.random() * (b - a);
const add = (k, x, y, vx, vy, life, s) => { if (bits.length < 900) bits.push({ k, x, y, px: x, py: y, vx, vy, life, max: life, s, a: rnd(0, 7), va: rnd(-6, 6), p: Array.from({ length: 6 }, () => rnd(.55, 1)) }); };
function explode(x, y) {
  const m = Math.hypot(W, H);
  for (let i = 0; i < 90; i++) { const a = rnd(0, 6.283), v = rnd(.12, 1) * m * .85; add('rock', x + Math.cos(a) * v * .07, y + Math.sin(a) * v * .07, Math.cos(a) * v, Math.sin(a) * v - m * .1, rnd(1.6, 3.4), rnd(4, 25) * (Math.random() < .15 ? 1.8 : 1)); }
  for (let i = 0; i < 330; i++) { const a = rnd(0, 6.283), v = rnd(.05, 1.1) * m * .8; add('ember', x, y, Math.cos(a) * v, Math.sin(a) * v - m * .06, rnd(1.4, 5), rnd(1, 3.6)); }
}
function drawBits(dt, floor) {
  cx.setTransform(1, 0, 0, 1, 0, 0); cx.clearRect(0, 0, fx.width, fx.height); cx.setTransform(K * D, 0, 0, K * D, 0, 0);
  for (let i = bits.length; i--;) {
    const p = bits[i]; p.life -= dt; if (p.life <= 0) { bits.splice(i, 1); continue; } const k = p.life / p.max; p.px = p.x; p.py = p.y;
    const drag = p.k === 'rock' ? .7 : 1.5; p.vx *= 1 - drag * dt; p.vy *= 1 - drag * dt; p.vy += (p.k === 'rock' ? 520 : p.k === 'frost' ? 60 : p.max > 1.3 && k < .75 ? 46 : -30) * dt; if (p.k === 'ember') p.vx += Math.sin((p.a += dt * 3)) * 50 * dt;
    p.x += p.vx * dt; p.y += p.vy * dt; if (p.y > floor && p.k !== 'frost') { p.y = floor; p.vy *= p.k === 'rock' ? -.28 : 0; p.vx *= .5; p.va *= .4; }
    if (p.k === 'rock') {
      p.a += p.va * dt; cx.save(); cx.globalCompositeOperation = 'source-over'; cx.globalAlpha = Math.min(1, k * 4); cx.translate(p.x, p.y); cx.rotate(p.a); cx.beginPath(); p.p.forEach((q, j) => cx.lineTo(Math.cos(j * 1.047) * p.s * q, Math.sin(j * 1.047) * p.s * q * .8)); cx.closePath();
      const hot = clamp(k * 1.7 - .5), g = cx.createRadialGradient(p.s * .3, p.s * .3, 0, 0, 0, p.s); g.addColorStop(0, `rgb(${mix(30, 255, hot) | 0},${mix(26, 176, hot) | 0},${mix(25, 70, hot) | 0})`); g.addColorStop(1, `rgb(${mix(17, 170, hot) | 0},${mix(15, 40, hot) | 0},${mix(15, 6, hot) | 0})`); cx.fillStyle = g; cx.fill(); cx.restore();
    } else if (p.k === 'frost') { cx.globalCompositeOperation = 'lighter'; cx.fillStyle = `rgba(190,222,245,${.34 * k})`; cx.beginPath(); cx.arc(p.x, p.y, p.s, 0, 7); cx.fill(); }
    else {
      cx.globalCompositeOperation = 'lighter'; const c = `${255},${70 + 150 * k | 0},${16 + 80 * k * k | 0}`, sp = Math.hypot(p.vx, p.vy); cx.strokeStyle = `rgba(${c},${Math.min(1, k * 2.4)})`; cx.lineWidth = p.s; cx.lineCap = 'round'; cx.beginPath(); const l = Math.min(.05, 26 / (sp + 1)); cx.moveTo(p.x - p.vx * l, p.y - p.vy * l); cx.lineTo(p.x, p.y + .1); cx.stroke();
      cx.fillStyle = `rgba(${c},${.1 * k})`; cx.beginPath(); cx.arc(p.x, p.y, p.s * 4, 0, 7); cx.fill();
    }
  }
  cx.globalAlpha = 1;
}

/* ---------- צליל (כבוי עד שמבקשים) ---------- */
let ac = null, out = null, snd = false;
function tone(f, f2, d, v, type = 'sine') { if (!snd) return; const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime; o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f2, t + d); g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(v, t + .03); g.gain.exponentialRampToValueAtTime(.0001, t + d); o.connect(g).connect(out); o.start(); o.stop(t + d); }
function rush(f, f2, d, v) { if (!snd) return; const n = ac.sampleRate * d | 0, b = ac.createBuffer(1, n, ac.sampleRate), c = b.getChannelData(0); for (let i = 0; i < n; i++) c[i] = Math.random() * 2 - 1; const s = ac.createBufferSource(), l = ac.createBiquadFilter(), g = ac.createGain(), t = ac.currentTime; s.buffer = b; l.type = 'lowpass'; l.frequency.setValueAtTime(f, t); l.frequency.exponentialRampToValueAtTime(f2, t + d); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.0001, t + d); s.connect(l).connect(g).connect(out); s.start(); }

/* ---------- הלולאה ---------- */
let s = 0, last = 0, playing = true, speed = 1, slow = 0, shake = 0, seen = -1;
const put = (n, v) => { if (n._t !== v) { n._t = v; n.textContent = v; } };
function cues(a, b) {
  GUESS.forEach((g) => { if (g[0] > a && g[0] <= b) { const h = heat(g[2]), before = GUESS.filter((q) => q[1] === g[1] && q[0] < g[0]).at(-1), up = !before || h >= heat(before[2]), o = star(g[1], g[0]);
    for (let i = 0; i < (up ? 14 + h * 26 : 26); i++) { const an = rnd(0, 6.28), R = o.r * .95; if (up && h > .3) add(i % 5 ? 'ember' : 'rock', o.x + Math.cos(an) * R, o.y + Math.sin(an) * R, Math.cos(an) * rnd(20, 130), Math.sin(an) * rnd(20, 90), rnd(.7, 1.8), i % 5 ? rnd(1, 2.4) : rnd(3, 7)); else add('frost', o.x + Math.cos(an) * R, o.y + Math.sin(an) * R, rnd(-25, 25), rnd(5, 60), rnd(1, 2.4), rnd(1, 3)); }
    tone(90 + h * 260, up ? 110 + h * 420 : 70 + h * 120, .55, .16, 'triangle'); $('#say').textContent = `${NAMES[g[1]]} ניחש ${g[2]}, ${bandOf(h)[1]}`; } });
  if (a < GATHER + .7 && b >= GATHER + .7) { tone(55, 420, 1.45, .18, 'sawtooth'); rush(200, 4200, 1.45, .1); }
  if (a < BANG && b >= BANG) { const o = star(WIN, BANG); explode(o.x, o.y); shake = 1; tone(130, 26, 2.2, .8); rush(6500, 70, 3.2, .75); $('#say').textContent = `בום! ${NAMES[WIN]} פגע בול`; }
}
function frame(now) {
  const real = Math.min(.05, (now - last) / 1000 || .016); last = now; let dt = playing ? real * speed : 0;
  const from = s; s += dt; if (s > END) { s = 0; bits.length = 0; seen = -1; } else if (dt) cues(from, s);
  paint(dt); 
  slow = real >= .045 ? slow + 1 : Math.max(0, slow - .4); if (slow > 50 && quality > .5 && !document.hidden && !window.__still) { quality *= .8; slow = 0; size(); }
  if (!window.__still) requestAnimationFrame(frame);
}
function paint(dt) {
  const L = levels(), st = NAMES.map((_, i) => star(i, s)), z = s - BANG, e = s - GATHER, w = st[WIN];
  const flash = z > 0 ? 3.2 * Math.exp(-z * .8) + 1.15 : 0;
  st.forEach((o) => { const hot = step(.3, 1, o.t); o.light = hot * hot * .9 + o.x2 * 1.2 + (z > 0 && o.i === WIN ? flash : 0); o.tint = [1, mix(.17, .4, hot), mix(.03, .1, hot)]; });
  st.forEach((o) => { let vx = 0, vy = 0, q = 0; for (const p of st) if (p !== o && p.light > .05) { const dx = p.x - o.x, dy = o.y - p.y, d = Math.hypot(dx, dy), f = p.light * (p.r / d) ** 1.3; vx += dx / d * f; vy += dy / d * f; q += f; } const m = Math.hypot(vx, vy) || 1; o.ql = [vx / m, vy / m, Math.min(q, 1.4), 0]; });
  const top = Math.max(...st.map((o) => o.t)), hush = e > 0 ? 1 - step(.3, 2.1, e) * .72 * (z > 0 ? 0 : 1) : 1;
  Stars.draw(st, { s: calm ? 5 : s, warm: z > 0 ? 1 : step(.4, 1, top), dim: hush, floor: L.floor, last: e > 0 ? WIN : -1, blast: z > 0 && z < 3.3 ? { x: W / 2, y: tallNow() ? H * .42 : H * .41, a: z } : null, calm: calm ? 1 : 0 });
  if (dt && !calm) { for (const o of st) if (o.a > .3 && Math.random() < dt * (step(.55, 1, o.t) * 9 + o.b * 24)) add('ember', o.x + rnd(-.7, .7) * o.r, o.y - o.r * rnd(.3, .9), rnd(-25, 25), rnd(-110, -30), rnd(.8, 1.3), rnd(.8, 2)); }
  drawBits(dt, L.floor + 34);
  st.forEach((o, i) => {
    const d = el[i], n = o.g, age = n ? s - n[0] : 0, b = n && bandOf(o.h), gone = z > 0 || (i === WIN && e > .1), show = step(1.1 + i * .3, 1.9 + i * .3, s) * (i === WIN ? 1 - step(0, .5, e) : 1 - step(-.3, .1, z));
    d.style.opacity = gone && i === WIN ? show : show; d.style.transform = `translate(${o.x.toFixed(1)}px,${(o.y + o.r + (tallNow() ? 12 : 10)).toFixed(1)}px)`;
    if (e > .3 && i !== WIN) d.style.opacity = show * (1 - step(.3, 1, e));
    const key = n ? n[2] + '|' + s.toFixed(0) * 0 : ''; const p = d.children[1]; if (p._k !== key) { p._k = key; p.replaceChildren(); if (n) { p.append(String(n[2])); const w2 = document.createElement('i'); w2.textContent = b[1]; w2.style.color = b[2]; p.append(w2); } }
    p.style.opacity = n ? step(0, .25, age) : 0; put(d.children[2], o.best && o.best !== n ? `הכי קרוב ${o.best[2]}` : '');
  });
  $('#open').style.opacity = step(.5, 1.3, s) * (1 - step(3.1, 3.8, s)); $('#ask').style.opacity = step(3.2, 4, s) * (1 - step(1.2, 1.9, e));
  const hit = s >= HIT + .15; $('#secret').classList.toggle('hit', hit); [...$('#secret').children].forEach((q, i) => put(q, hit ? String(SECRET)[i] : '?'));
  const bg = $('#bang'), q = step(.16, .42, z) * (1 - step(1.75, 2.35, z)); bg.style.opacity = q; bg.style.transform = `scale(${calm ? 1 : mix(.72, 1.06, 1 - Math.exp(-Math.max(0, z) * 2.6))})`;
  const wn = $('#win'), q2 = step(2.5, 3.4, z); wn.style.opacity = q2; wn.style.top = `${w.y + w.r + (tallNow() ? 60 : 34)}px`;
  shake = Math.max(0, shake - dt * 1.3); const m = calm ? 0 : shake ** 2 * 15; $('#gl').style.transform = m > .2 ? `translate(${rnd(-m, m)}px,${rnd(-m, m)}px) scale(1.03)` : '';
}

/* ---------- כפתורים ---------- */
const play = (v) => { playing = v; put($('#play'), v ? 'השהיה' : 'המשך'); };
$('#play').onclick = () => play(!playing); $('#again').onclick = () => { s = 0; bits.length = 0; play(true); };
$('#next').onclick = () => { const marks = [...GUESS.map((g) => g[0]), BANG]; const n = marks.find((m) => m > s + .06); bits.length = 0; s = n ? n - .05 : 0; play(true); };
document.querySelectorAll('[data-v]').forEach((b) => { b.onclick = () => { speed = +b.dataset.v; document.querySelectorAll('[data-v]').forEach((c) => c.setAttribute('aria-pressed', c === b)); }; });
$('#sound').onclick = (ev) => { if (!ac) { ac = new AudioContext(); out = ac.createDynamicsCompressor(); out.connect(ac.destination); } ac.resume(); snd = !snd; ev.target.setAttribute('aria-pressed', snd); };
$('#full').onclick = () => (document.fullscreenElement ? document.exitFullscreen() : screen.requestFullscreen?.());
if (!screen.requestFullscreen) $('#full').hidden = true;
new ResizeObserver(size).observe(screen); size();
// לבדיקה: להעמיד את ההדגמה ברגע מסוים
window.__at = (t) => { window.__still = true; playing = false; bits.length = 0; const a = Math.max(0, t - 1.6); s = a; for (let q = a; q < t; q += 1 / 30) { cues(q, q + 1 / 30); s = q + 1 / 30; if (q + 2 / 30 < t) { drawBits(1 / 30, levels().floor + 34); shake = Math.max(0, shake - .05); } } paint(1 / 60); };
requestAnimationFrame(frame);
}
