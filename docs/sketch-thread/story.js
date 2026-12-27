{
// הסיפור: מאה חוטים, חוט לכל משתתף. כל מערכה (scene) ממלאת את המקום של כל נקודה בכל חוט לפי ההתקדמות שלה בגלילה (p, 0 עד 1),
// ובין מערכה למערכה החוטים זורמים מהצורה האחרונה של זו לצורה הראשונה של הבאה.
const { N, M } = Silk;
const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const TAU = Math.PI * 2, { sin, cos, min, max, floor, hypot, PI } = Math;
const clamp = (x, a = 0, b = 1) => min(b, max(a, x));
const mix = (a, b, k) => a + (b - a) * k;
const seg = (p, a, b) => clamp((p - a) / (b - a));
const ss = (a, b, x) => { const k = seg(x, a, b); return k * k * (3 - 2 * k); };
const io = (k) => (k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2);
const out = (k) => 1 - (1 - k) ** 3;
const rnd = (i, s = 0) => { const x = sin(i * 127.1 + s * 311.7) * 43758.5453; return x - floor(x); };
const set = (el, t) => { if (el.dataset.v !== t) { el.dataset.v = t; el.textContent = t; } };
const pick = (list, i) => list.forEach((el, k) => el.classList.toggle('on', k === i));

const MINES = ['גפן', 'אתרוג', 'תאנה', 'הדס', 'זית', 'ערבה', 'רימון', 'שקד', 'לולב'], LETTERS = ['ד', 'מ', 'ר', 'ח', 'ל', 'ש', 'ה', 'ב', 'פ'];
const PATH_A = [1, 3, 5, 6], PATH_B = [6, 1, 5, 8, 3, 6];
$('#wells').innerHTML = MINES.map((_, i) => `<span><small>${i + 1}</small><em style="font-style:normal"></em></span>`).join('');
$('#slots').innerHTML = '<b></b>'.repeat(5);
$('#pad').innerHTML = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'del', '0', 'go'].map((k) => (k === 'go' ? '<button type="button" class="go" data-k="go">נחשו</button>' : k === 'del' ? '<button type="button" class="del" data-k="del" aria-label="מחיקה">מחק</button>' : `<button type="button" data-k="${k}">${k}</button>`)).join('');
const el = { code: $$('.code b'), cols: $('#cols'), lanes: $$('#cols div'), wells: $$('#wells span'), em: $$('#wells em'), cta: $('.hero .cta'), tray: $('#wells'), trayq: $$('#trayq span'), slots: $$('#slots b'), slotRow: $('#slots'), swap: $$('#swap > div'), num: $('#num'), word: $('#word'), guess: $('.guess'), ask: $('.ask'), under: $('.under'), bang: $('#bang'), caps: $$('#caps > div'), forms: $('#forms'), show: $('.show'), rows: $$('.lists a'), peek: $('#peek h2'), end: $('[data-spot=end]'), bar: $('#bar') };

// ---------- כלים לציור צורות ----------
const shape = () => ({ P: new Float32Array(N * M * 5), h: new Float32Array(N) });
const put = (s, j, i, x, y, z, w, t) => { const o = (j * M + i) * 5, P = s.P; P[o] = x; P[o + 1] = y; P[o + 2] = z; P[o + 3] = w; P[o + 4] = t; };
// עקומה חלקה דרך נקודות, דגומה במרחקים שווים. knots – איפה כל נקודה נמצאת על העקומה (0 עד 1)
function curve(pts, soft = 0, n = 400) {
  const q = [], seglen = [0], K = pts.length - 1, at = (i) => pts[clamp(i, 0, K)];
  for (let i = 0; i < K; i++) for (let s = 0; s < 40; s++) { const t = s / 40, [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)], f = soft ? (k) => ((1 - t) ** 3 * a[k] + (3 * t ** 3 - 6 * t * t + 4) * b[k] + (-3 * t ** 3 + 3 * t * t + 3 * t + 1) * c[k] + t ** 3 * d[k]) / 6 : (k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t); q.push([f(0), f(1)]); }
  q.push(pts[K]); for (let i = 1; i < q.length; i++) seglen.push(seglen[i - 1] + hypot(q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1]));
  const L = seglen.at(-1) || 1, X = new Float32Array(n + 1), Y = new Float32Array(n + 1); let k = 0;
  for (let i = 0; i <= n; i++) { const d = L * i / n; while (k < q.length - 2 && seglen[k + 1] < d) k++; const f = clamp((d - seglen[k]) / ((seglen[k + 1] - seglen[k]) || 1)); X[i] = mix(q[k][0], q[k + 1][0], f); Y[i] = mix(q[k][1], q[k + 1][1], f); }
  const r = [0, 0, 0, 0];
  return { L, knots: pts.map((_, i) => seglen[i * 40] / L), at(u) { const f = clamp(u) * n, i = min(floor(f), n - 1), g = f - i; r[0] = mix(X[i], X[i + 1], g); r[1] = mix(Y[i], Y[i + 1], g); const m = soft ? 10 : 3, a = max(0, i - m), b = min(n, i + m + 1), dx = X[b] - X[a], dy = Y[b] - Y[a], l = hypot(dx, dy) || 1; r[2] = -dy / l; r[3] = dx / l; return r; } };
}
// סרט: מאה חוטים זה לצד זה לאורך עקומה, עם פיתול בעומק
function band(s, c, o) {
  const u0 = o.from ?? 0, u1 = o.to ?? 1;
  for (let i = 0; i < M; i++) {
    const u = mix(u0, u1, i / (M - 1)), [x, y, nx, ny] = c.at(u), wd = o.W(u), z0 = o.z ? o.z(u) : 0, lw = max(o.lw ?? 1.15, wd / N * 1.5);
    for (let j = 0; j < N; j++) { const v = j / (N - 1) - 0.5, f = o.phi(u, v), d = v * wd, a = d * cos(f); put(s, j, i, x + nx * a, y + ny * a, z0 + d * sin(f), lw, o.t(u, v)); }
  }
  s.h.fill(0); return s;
}
// חבלים: מאה החוטים מתחלקים ל-n חבלים, כל אחד שזור
function cords(s, n, path, R, lw, tf, head) {
  for (let j = 0; j < N; j++) {
    const g = j % n, k = floor(j / n), m = Math.ceil((N - g) / n), a0 = k / m * TAU, rr = m > 1 ? R * (k === 0 && m > 6 ? 0.2 : 1) : 0;
    for (let i = 0; i < M; i++) { const u = i / (M - 1), [x, y, z] = path(g, u), a = a0 + u * 16, taper = ss(0, 0.05, u); const e = path(g, min(1, u + 0.01)), b = path(g, max(0, u - 0.01)), dx = e[0] - b[0], dy = e[1] - b[1], l = hypot(dx, dy) || 1; put(s, j, i, x - dy / l * cos(a) * rr, y + dx / l * cos(a) * rr, (z || 0) + sin(a) * rr, lw * taper, tf(g, u)); }
    s.h[j] = j < n ? head : 0;
  }
  return s;
}

// ---------- מדידות וצורות קבועות ----------
let W = 0, H = 0, wide = true, time = 0;
const G = {}, F = {};
const place = (e, st) => { const a = e.getBoundingClientRect(), s = st.getBoundingClientRect(); return { x: a.left - s.left + a.width / 2, y: a.top - s.top + a.height / 2, w: a.width, h: a.height, r: min(a.width, a.height) / 2 }; };
const live = (e) => { const a = e.getBoundingClientRect(); return { x: a.left + a.width / 2, y: a.top + a.height / 2, w: a.width, h: a.height, r: min(a.width, a.height) / 2, b: a.bottom, l: a.left, R: a.right }; };

const SPLIT = [12, 20, 46, 22], LANE = SPLIT.flatMap((n, c) => Array.from({ length: n }, (_, k) => ({ c, k })));
function buildAnswer() {
  const L = G.lanes, sc = G.screen, cell = min(L[0].w / 6.4, (sc.h - 170) / 9.5), base = L[0].y - L[0].h / 2 - cell * 0.9;
  G.seats = LANE.map(({ c, k }) => ({ c, x: L[c].x + (k % 6 - 2.5) * cell, y: base - floor(k / 6) * cell })); G.cell = cell; G.trunk = { x: sc.x, y: sc.y - sc.h / 2 + G.q };
}
function buildForms() {
  const f = place(el.forms, el.forms.closest('.stage')), cx = f.x, cy = f.y, w = f.w, h = f.h, top = cy - h / 2, sh = place(el.show, el.forms.closest('.stage')), tall = h > w * 1.05;
  // 100: מהמסך אל כל מושב באולם
  const rows = tall ? [7, 8, 9, 10, 10, 11, 11, 11, 11, 12] : [10, 13, 15, 18, 21, 23], y0 = sh.y + sh.h / 2, span = min(w * 0.96, h * 2.2), dy = min((h - sh.h) * 0.8 / rows.length, 58), seats = [];
  rows.forEach((n, y) => { for (let i = 0; i < n; i++) { const v = (i / (n - 1) - 0.5) * 2, wd = span / 2 * mix(tall ? 0.6 : 0.46, 1, y / (rows.length - 1)); seats.push([cx + v * wd, y0 + (h - sh.h) * 0.2 + y * dy - v * v * dy * 0.9]); } });
  const hr = min(dy * 0.17, span / rows.at(-1) * 0.2, 7), A = shape();
  seats.forEach(([x, y], j) => { const sx = cx + (x - cx) / span * sh.w * 0.8; for (let i = 0; i < M; i++) { const u = i / (M - 1), e = u * u * (3 - 2 * u); put(A, j, i, mix(sx, x, e * mix(1, 0.75 + 0.25 * u, 1)), mix(y0 + 4, y, mix(u, u ** 0.8, 0.6)), -j * 0.5, 1.5, mix(0.30, 0.62 + 0.38 * rnd(j, 2), u)); } A.h[j] = hr; });
  // 24: שני מחנות
  const B = shape(), rg = min(h * 0.045, w * 0.026, 16), gx = tall ? w * 0.16 : min(w * 0.12, 130), hh = h * 0.8;
  cords(B, 24, (g, u) => { const sd = g % 2 ? 1 : -1, k = floor(g / 2), row = k % 6, col = floor(k / 6), v = row / 5 - 0.5, ex = cx + sd * (gx + col * rg * 3.6 - cos(v * PI) * gx * 0.45), ey = cy + v * hh + (col ? hh / 12 : 0), sx = sd > 0 ? W * 1.06 : -W * 0.06, sy2 = cy + v * h * 0.25 + sd * h * (tall ? 0.22 : -0.30), e = ss(0, 1, u); return [mix(sx, ex, u), mix(sy2, ey, e) + sin(u * PI * 2) * h * 0.05 * sd, k * 3]; }, 2.1, 2.6, (g, u) => (g % 2 ? mix(0.18, 0.0, u) : mix(0.82, 1, u)), rg);
  // 8: סביב שולחן, והחוטים נארגים למפה במרכז
  const Cc = shape(), R = min(h * 0.44, w * 0.42), heat = [0.95, 0.1, 0.7, 0.16, 1, 0.2, 0.85, 0.5];
  cords(Cc, 8, (g, u) => { const e = ss(0.5, 1, u), a = g / 8 * TAU + 0.39 - (1 - e) * 0.55 - (1 - min(1, u / 0.62)) * 2.1, r = R * mix(0.56 + 0.035 * sin(u * 11 + g * PI), 1, e); return [cx + cos(a) * r * (tall ? 1 : 1.18), cy + sin(a) * r * 0.94, sin(u * 11 + g * PI) * 16 * (1 - e) + e * 30]; }, 5, 3.4, (g, u) => mix(0.62, heat[g], ss(0.1, 0.8, u)), min(R * 0.13, 30));
  // 2: שני חבלים שזורים זה בזה
  const Dd = shape(), ax = min(w * 0.30, 330), tw = tall ? 1 : 1.5;
  cords(Dd, 2, (g, u) => { const sd = g ? 1 : -1, x = mix(sd > 0 ? W * 1.05 : -W * 0.05, cx - sd * ax, u), q = (x - cx) / ax, env = 0.35 + 0.65 * ss(1.9, 0.2, Math.abs(q)); return [x, cy + sd * cos(q * PI * tw) * h * (tall ? 0.15 : 0.24) * env * (0.75 + 0.25 * q * sd), cos(q * PI * tw + PI / 2) * 60 * sd + ss(0.86, 0.95, u) * 90]; }, min(13, w * 0.022), 3.4, (g, u) => (g ? mix(0.30, 0.02, u) : mix(0.62, 1, u)), min(h * 0.085, 40));
  F.who = [A, B, Cc, Dd];
}
function measure() {
  W = document.documentElement.clientWidth; H = $('#hero .stage').offsetHeight; wide = W > 860 || W > H * 1.6;
  Silk.resize(); const st = (id) => $(`#${id} .stage`), sp = (id) => $(`[data-spot=${id}]`);
  for (const id of ['phone', 'boom', 'play']) G[id] = place(sp(id), st(id));
  G.screen = place($('#screen'), st('answer')); G.lanes = el.lanes.map((e) => place(e, st('answer'))); G.q = place($('#screen .q'), st('answer')).h + 34;
  G.wells = el.wells.map((e) => place(e, st('mines')));
  const ct = place(el.cta, st('hero')), X = (a) => a.map(([x, y]) => [x * W, y * H]), low = (ct.y + ct.h / 2 + min(W, H) * 0.17) / H, Xm = (a) => X(a.map(([x, y]) => [x, low + (y - 0.545) * (1 - low) / 0.42]));
  F.hero = curve(wide ? X([[-0.10, 0.70], [0.03, 0.36], [0.20, 0.17], [0.38, 0.25], [0.44, 0.55], [0.28, 0.80], [0.085, 0.66], [0.15, 0.37], [0.35, 0.36], [0.475, 0.70], [0.40, 1.16]]) : Xm([[-0.15, 0.78], [0.10, 0.60], [0.45, 0.545], [0.80, 0.63], [0.78, 0.80], [0.45, 0.85], [0.28, 0.74], [0.50, 0.66], [0.92, 0.78], [1.18, 1.02]]), 1);
  // השפופרת, והחוט המסולסל שיוצא ממנה
  { const g = G.phone, r = min(g.r * 0.95, g.w * 0.62), an = -0.5, rot = ([x, y]) => [g.x + (x * cos(an) - y * sin(an)) * r - (wide ? 0 : 0), g.y - r * 0.06 + (x * sin(an) + y * cos(an)) * r];
    const body = [[0.40, -0.78], [0.18, -0.78], [-0.02, -0.76], [-0.22, -0.60], [-0.31, -0.28], [-0.31, 0.16], [-0.22, 0.48], [-0.02, 0.64], [0.18, 0.66], [0.40, 0.66]].map(rot); F.hand = curve(body); G.hr = r;
    const e = body.at(-1); F.cord = curve([e, [e[0] + r * 0.18, e[1] + r * 0.16], [e[0] + r * 0.02, H * 0.97], [e[0] - r * 0.55, H * 1.12]]); }
  F.a = curve(PATH_A.map((i) => [G.wells[i].x, G.wells[i].y])); F.b = curve(PATH_B.map((i) => [G.wells[i].x, G.wells[i].y]));
  F.seven = curve([[-0.62, -0.28], [-0.62, -0.50], [-0.56, -0.68], [-0.36, -0.68], [-0.05, -0.62], [0.28, -0.66], [0.60, -0.70], [0.66, -0.66], [0.58, -0.44], [0.36, -0.08], [0.16, 0.28], [0.05, 0.60], [0.02, 0.95]], 1);
  const rg = document.createRange(); rg.selectNodeContents(el.peek); G.peekW = rg.getBoundingClientRect().width;
  buildAnswer(); buildForms();
  const y = scrollY; scenes.forEach((s) => { const a = s.el.getBoundingClientRect(); s.a = a.top + y; s.top = s.a; s.b = s.a + a.height - H; s.p = -1; if (s.id === 'peek') { s.a -= H * 0.25; s.b = max(s.a + 1, a.bottom + y - H * 0.42); } if (s.id === 'end') s.a -= H * 0.10; });
  const mx = document.documentElement.scrollHeight - innerHeight, l = scenes.at(-1); l.a = min(l.a, mx - 2); l.b = mx; first = true; wake();
}

// ---------- המערכות ----------
const GUESS = [[0, 120, 'קפוא', 0.03], [0.16, 340, 'קר', 0.2], [0.32, 610, 'פושר', 0.5], [0.48, 840, 'חם', 0.74], [0.62, 951, 'רותח', 0.92], [0.76, 969, 'רותח', 1]];
let guessT = null, party = 0, hovered = null, heatNow = 0.05, first = true;
// התפוצצות: כל חוט נורה לכיוון משלו
function burst(s, cx, cy, R, k, t = 1) {
  for (let j = 0; j < N; j++) { const an = j * 2.39996 + 0.2, r1 = R * (0.16 + 0.30 * rnd(j, 6)) * k, r2 = R * (0.42 + 0.72 * rnd(j, 7)) * k, bend = (rnd(j, 8) - 0.5) * 0.35, e = ss(0, 0.5, k);
    for (let i = 0; i < M; i++) { const u = i / (M - 1), o = (j * M + i) * 5, P = s.P, r = mix(r1, r2, u), a = an + bend * u * u, x = cx + cos(a) * r, y = cy + sin(a) * r; P[o] = mix(P[o], x, e); P[o + 1] = mix(P[o + 1], y, e); P[o + 2] = mix(P[o + 2], j, e); P[o + 3] = mix(P[o + 3], mix(1, 5.5, u) * (0.7 + 0.6 * rnd(j, 4)), e); P[o + 4] = mix(P[o + 4], t - 0.4 * (1 - u) * rnd(j, 5), e); }
    s.h[j] = mix(s.h[j], 5 + 9 * rnd(j, 4) ** 2, e); }
}
const twistB = (u, v) => u * 26 + v * 2.2;
const scenes = [
  { id: 'hero', alive: 1, at(p, s) { const q = min(W, H), k = wide ? 1 : 0.8, ph = time * 0.22 + p * 1.3; return band(s, F.hero, { W: (u) => q * k * (0.05 + 0.40 * sin(PI * clamp(u * 1.02)) ** 1.5 * (1 - 0.35 * ss(0.38, 0.5, u) * ss(0.74, 0.62, u)) * (0.72 + 0.28 * sin(u * 9 + 1))), phi: (u, v) => 1.15 * sin(u * 7.2 + ph) + v * (1.5 + 0.7 * sin(u * 5 - ph * 0.7)) + 0.35, z: (u) => sin(u * 8.2 + 0.4) * 150, t: (u, v) => clamp(0.02 + 0.30 * ss(0.05, 0.55, u) + 0.16 * (v + 0.5) + 0.72 * ss(0.62, 1, u + v * 0.12)) }); } },

  { id: 'phone', at(p, s) {
    const r = G.hr, hot = 0.05 + p * 0.12, cut = 0.36, turns = M > 130 ? 8 : 6;
    for (let i = 0; i < M; i++) { const u = i / (M - 1), a = u < cut ? F.hand.at(u / cut) : F.cord.at((u - cut) / (1 - cut)), [x, y, nx, ny] = a, h = u / cut;
      const cup = max(ss(0.24, 0.10, h), ss(0.76, 0.90, h)), wd = u < cut ? r * mix(0.30, 0.60, cup) * Math.sqrt(max(0.004, 1 - (1 - min(1, h / 0.10, (1 - h) / 0.10)) ** 3.5)) : r * 0.05, q = u < cut ? 0 : (u - cut) / (1 - cut), co = ss(0, 0.12, q) * r * 0.12, th = q * TAU * turns, z = u < cut ? 40 : sin(th) * 40;
      for (let j = 0; j < N; j++) { const v = j / (N - 1) - 0.5, f = u < cut ? v * 1.9 * mix(0.9, 1, cup) : q * 30, d = u < cut ? v * wd * cos(f) : cos(v * TAU) * wd * 0.6; put(s, j, i, x + nx * d + nx * cos(th) * co - ny * sin(th) * co * 0.75, y + ny * d + ny * cos(th) * co + nx * sin(th) * co * 0.75, u < cut ? z - Math.abs(v) * wd * 0.8 + v * 3 : z + sin(v * TAU) * wd * 0.6, max(1.2, wd / N * 1.7), clamp(hot + 0.20 * (0.5 + v) + (u > cut ? 0.12 : 0))); } }
    s.h.fill(0); return s;
  }, dom(p) { const n = floor(seg(p, 0.08, 0.72) * 4.01); el.code.forEach((e, i) => { set(e, i < n ? '4815'[i] : ''); e.classList.toggle('in', i < n); }); } },

  { id: 'answer', at(p, s) {
    const t0 = G.trunk, done = ss(0.72, 0.88, p), r = G.cell * 0.34;
    for (let j = 0; j < N; j++) { const jj = (j * 37) % N, a = G.seats[jj], g = io(seg(p, rnd(j, 1) * 0.34, 0.28 + rnd(j, 1) * 0.34)), v = j / (N - 1) - 0.5, ok = a.c === 2, t = mix(0.14, ok ? 1 : 0.03, done), mid = t0.y + (a.y - t0.y) * 0.42, sx = t0.x + v * G.cell * 5;
      for (let i = 0; i < M; i++) { const u = i / (M - 1) * g, e = ss(0, 0.78, u); put(s, j, i, mix(sx, a.x, e), mix(t0.y, a.y, u), a.c * 6 - j * 0.02, ok ? mix(1.7, 2.3, done) : mix(1.7, 1.3, done), clamp(t + (ok ? -0.22 * done * (1 - u) : 0.05 * (1 - u)))); }
      s.h[j] = r * ss(0, 0.3, g); }
    return s;
  }, dom(p) { el.cols.classList.toggle('done', p > 0.78); } },

  { id: 'mines', at(p, s) {
    const w = G.wells[0].r, wd = w * 0.42, word = p >= 0.47;
    const K = word ? F.b.knots : F.a.knots, n = K.length - 1, f = word ? seg(p, 0.5, 0.92) * n : seg(p, 0.03, 0.36) * n, i = min(floor(f), n - 1), to = mix(K[i], K[i + 1], io(f - i));
    this.last = f - i > 0.85 ? i + 1 : i; const frozen = word ? 0 : ss(0.35, 0.41, p), from = word ? to * ss(0.5, 0.62, p) * (to > K[1] ? K[1] / to : 0) : ss(0.42, 0.47, p) * to;
    const heat = word ? mix(0.05, 0.75, seg(p, 0.55, 0.92)) : mix(0.35 + 0.18 * min(this.last, 2), 0.02, frozen);
    return band(s, word ? F.b : F.a, { from: min(from, to - 0.002), to: max(to, 0.004), W: () => wd, lw: 1.6, phi: twistB, t: (u, v) => clamp(heat + v * 0.18) });
  }, dom(p) {
    const word = p >= 0.47, n = this.last;
    pick(el.swap, word ? 1 : 0); pick(el.trayq, word ? 1 : 0); el.tray.classList.toggle('letters', word); el.slotRow.style.opacity = word ? 1 : 0;
    el.wells.forEach((e, i) => { set(el.em[i], word ? LETTERS[i] : MINES[i]); const a = PATH_A.indexOf(i), b = PATH_B.lastIndexOf(i);
      e.classList.toggle('hot', word ? b > 0 && b <= n : a >= 0 && a <= n && a < 3 && p > 0.02); e.classList.toggle('cold', !word && a === 3 && p > 0.35); });
    el.slots.forEach((e, i) => { const f = word && i < n; set(e, f ? 'משפחה'[i] : ''); e.classList.toggle('in', f); });
  } },

  { id: 'boom', at(p, s) {
    const g = G.boom, i = GUESS.findLastIndex((x) => p >= x[0]), a = GUESS[i], b = GUESS[i + 1] || a, k = b === a ? 0 : seg(p, mix(a[0], b[0], 0.55), b[0]), heat = mix(a[3], b[3], k), tight = seg(p, 0, 0.78);
    const R = g.r * mix(0.80, 0.98, tight), rot = p * 7 + time * 0.15;
    for (let j = 0; j < N; j++) { const q = j / (N - 1), a0 = q * 1.5 + rot * 1.1, len = mix(3.4, 6.6, tight) * (0.86 + 0.28 * q);
      for (let m = 0; m < M; m++) { const u = m / (M - 1), th = a0 + u * len, lob = 1 + 0.10 * sin(2 * th + 0.8 - rot * 0.5) + 0.07 * sin(3 * th - 1.2 + q * 2), fold = 0.5 + 0.5 * sin(u * len * 1.1 + rot * 0.6), r = R * (0.80 + (q - 0.5) * mix(0.13, 0.42, fold)) * lob; put(s, j, m, g.x + cos(th) * r * 1.03, g.y + sin(th) * r * 0.97, sin(u * len * 1.1 + q * 2.4) * 70 + (q - 0.5) * 60, R / 100 * mix(0.5, 0.75, fold) * ss(0, 0.10, u) * ss(1, 0.90, u), clamp(heat + (q - 0.5) * 0.22 * (1 - Math.abs(heat - 0.5)) - 0.05 * sin(th))); }
      s.h[j] = 0; }
    const bk = out(seg(p, 0.79, 0.97)); if (bk) burst(s, mix(g.x, W / 2, bk), mix(g.y, H / 2, bk), hypot(W, H) * 0.56, bk);
    return s;
  }, dom(p) {
    const f = GUESS.findLastIndex((x) => p >= x[0]), a = GUESS[f], b = GUESS[f + 1] || a, k = b === a ? 0 : out(seg(p, mix(a[0], b[0], 0.55), b[0])), z = k > 0.6 ? b : a;
    set(el.num, String(Math.round(mix(a[1], b[1], k)))); set(el.word, z[2]); el.word.style.color = z[3] > 0.6 ? 'var(--fire)' : z[3] < 0.3 ? 'var(--ice)' : 'var(--ink)';
    for (const e of [el.guess, el.ask, el.under]) e.style.opacity = p > 0.79 ? 0 : 1;
  } },

  { id: 'who', at(p, s) {
    const f = p * 3.65, i = min(3, floor(f)), k = i < 3 ? seg(f - i, 0.52, 1) : 0; return k ? blend(s, F.who[i], F.who[i + 1], k) : copy(s, F.who[i]);
  }, dom(p) { const i = clamp(floor(p * 3.65 + 0.25), 0, 3); pick(el.caps, i); el.show.style.opacity = i === 0 && p * 3.65 < 0.6 ? 1 : 0; } },

  { id: 'play', alive: 1, at(p, s) {
    const g = G.play, t = heatNow, A = g.h * mix(0.07, 0.36, t), sp = time * mix(0.35, 1.5, t), x0 = -60, x1 = wide ? g.x + g.w * 0.62 : W + 40;
    for (let j = 0; j < N; j++) { const v = j / (N - 1) - 0.5; for (let i = 0; i < M; i++) { const u = i / (M - 1), env = ss(1, 0.7, u), th = u * 8.5 - sp + v * mix(1.2, 3.4, t); put(s, j, i, mix(x0, x1, u) + v * 14, g.y + env * (sin(th) * A * (0.72 + 0.28 * cos(v * 5 + u * 3)) + v * g.h * mix(0.16, 0.36, t)) + v * 10, cos(th) * 80, mix(2, 2.8, t) * ss(1, 0.94, u), clamp(t + v * 0.22 + 0.08 * sin(th))); } s.h[j] = 0; }
    if (party > 0) burst(s, g.x, g.y, wide ? min(H * 0.62, g.w * 1.15) : H * 0.62, sin(PI * min(1, (1 - party) * 1.02)) ** 0.6);
    return s;
  } },

  { id: 'peek', live: 1, at(p, s) {
    const a = hovered ? live(hovered) : live(el.peek), R = a.R, L = hovered ? a.l : a.R - G.peekW, y = a.b + (hovered ? 0 : 16), wd = hovered ? 6 : 13;
    for (let i = 0; i < M; i++) { const u = i / (M - 1), x = mix(R, L, u); for (let j = 0; j < N; j++) { const v = j / (N - 1) - 0.5, f = u * 20 + v; put(s, j, i, x, y + sin(u * 7) * (hovered ? 0 : 3) + v * wd * cos(f), v * wd * sin(f), 1.4 * ss(0, 0.03, u) * ss(1, 0.93, u), clamp(mix(0.05, 1, u) + v * 0.1)); } }
    s.h.fill(0); return s;
  } },

  { id: 'end', alive: 1, live: 1, at(p, s) {
    const g = live(el.end), r = min(g.w * 0.66, g.h * 0.60), c = F.seven, ph = time * 0.35;
    for (let i = 0; i < M; i++) { const u = i / (M - 1), [x, y, nx, ny] = c.at(u), wd = r * (0.10 + 0.34 * ss(0, 0.16, u) * mix(1, 0.34, ss(0.28, 0.45, u) * ss(0.68, 0.52, u))) * mix(1, 0.30, ss(0.66, 1, u)) * Math.sqrt(max(0.004, 1 - (1 - min(1, u / 0.05, (1 - u) / 0.05)) ** 2));
      for (let j = 0; j < N; j++) { const v = j / (N - 1) - 0.5, f = 0.55 * sin(u * 6 + ph) + v * (1.3 + 0.5 * sin(u * 8 - ph)), d = v * wd * cos(f); put(s, j, i, g.x + x * r + nx * d, g.y - r * 0.05 + y * r + ny * d, v * wd * sin(f) + u * 60, max(1.3, wd / N * 1.7), clamp(mix(1, 0.02, ss(0.45, 1, u + v * 0.12)) - 0.10 * (v + 0.5) + 0)); } }
    s.h.fill(0); return s;
  } },
];
scenes.forEach((s) => { s.el = $('#' + s.id); s.p = -1; });
el.rows.forEach((a) => { const on = () => { hovered = a; wake(); }, no = () => { hovered = null; wake(); }; a.addEventListener('pointerenter', (e) => e.pointerType === 'mouse' && on()); a.addEventListener('pointerleave', no); a.addEventListener('focus', () => a.matches(':focus-visible') && on()); a.addEventListener('blur', no); });

function copy(s, a) { s.P.set(a.P); s.h.set(a.h); return s; }
// מעבר בין שתי צורות: כל חוט יוצא בזמן שלו, והקצה מוביל את השאר
function blend(s, a, b, k) {
  const P = s.P, A = a.P, B = b.P;
  for (let j = 0; j < N; j++) { const d = rnd(j, 7) * 0.22; for (let i = 0; i < M; i++) { const m = io(clamp(k * 1.5 - d - (1 - i / (M - 1)) * 0.28)), o = (j * M + i) * 5, bow = sin(m * PI) * (rnd(j, 11) - 0.5) * H * 0.10; P[o] = mix(A[o], B[o], m) + bow; P[o + 1] = mix(A[o + 1], B[o + 1], m) + bow * 0.6; P[o + 2] = mix(A[o + 2], B[o + 2], m); P[o + 3] = mix(A[o + 3], B[o + 3], m); P[o + 4] = mix(A[o + 4], B[o + 4], m); } s.h[j] = mix(a.h[j], b.h[j], io(clamp(k * 1.5 - d))); }
  return s;
}

// בזמן מעבר כל צורה נגללת יחד עם הבמה שלה, כדי שהחוטים לא יתנתקו מהמסך או מהמקשים
function shift(s, d) { if (d) for (let o = 1; o < s.P.length; o += 5) s.P[o] += d; }

// ---------- הלולאה: עובדת רק כשמשהו זז ----------
const S1 = shape(), S2 = shape(), OUT = { P: Silk.P, h: Silk.heads };
let sy = scrollY, raf = 0, prev = 0, slow = 0, lag = null;
const mouse = [0, 0], mt = [0, 0], ROOM = [[241, 245, 249], [249, 248, 246], [255, 246, 233]];
let warm = -1;
function frame(now) {
  raf = 0; const gap = now - prev, dt = clamp(gap / 1000, 0.001, 0.05); prev = now;
  if (gap > 27 && gap < 400) { if (++slow > 16) { slow = 0; Silk.slower(); } } else slow = max(0, slow - 0.3);
  const ease = (c) => (calm.matches || first ? 1 : 1 - Math.exp(-dt * c)); const rest = clamp((16000 - (now - touched)) / 2500); if (!calm.matches) time += dt * rest;
  const y = scrollY; sy += (y - sy) * ease(11); if (Math.abs(y - sy) < 0.3) sy = y;
  mouse[0] += (mt[0] - mouse[0]) * ease(5); mouse[1] += (mt[1] - mouse[1]) * ease(5);
  let i = max(0, scenes.findLastIndex((x) => sy >= x.a)); const A = scenes[i], B = scenes[i + 1], tr = B && sy > A.b, k = tr ? seg(sy, A.b, B.a) : 0;
  const wantT = guessT ?? 0.05; heatNow += (wantT - heatNow) * ease(3.2); party = max(0, party - dt / 2.2);
  if (!tr) { A.at(seg(sy, A.a, A.b), OUT); } else if (calm.matches) { (k < 0.5 ? A : B).at(k < 0.5 ? 1 : 0, OUT); } else { A.at(1, S1); B.at(0, S2); shift(S1, A.live ? 0 : A.b - sy); shift(S2, B.live ? 0 : B.top - sy); blend(OUT, S1, S2, k); }
  // בהצצה לבלוג החוט עובר ברכות משורה לשורה
  if (A.id === 'peek' && !tr) { if (lag && !first) { const e = ease(12); let mv = 0; for (let n = 0; n < lag.length; n++) { const d = OUT.P[n] - lag[n]; if (n % 997 === 0) mv += Math.abs(d); lag[n] += d * e; } OUT.P.set(lag); if (mv > 1) wake(); } else lag = Float32Array.from(OUT.P); } else lag = null;
  const heat = clamp(sy / max(1, scenes.at(-1).a)); if (Math.abs(heat - warm) > 0.003 || first) { warm = heat; const z = heat < 0.5 ? 0 : 1, c = ROOM[z].map((v, n) => Math.round(mix(v, ROOM[z + 1][n], heat * 2 - z))); document.documentElement.style.setProperty('--room', `rgb(${c})`); }
  scenes.forEach((s, n) => { if (!s.dom || (Math.abs(n - i) > 1 && !first)) return; const p = seg(sy, s.a, s.b); if (s.p !== p) { s.p = p; if (s.id === 'mines') s.at(p, S1); s.dom(p); } });
  const bp = A.id === 'boom' ? seg(sy, A.a, A.b) : 0, on = bp > 0.81 ? 1 - seg(k, 0.10, 0.35) : 0; el.bang.style.opacity = on; if (on) el.bang.style.transform = `scale(${calm.matches ? 1 : mix(0.78, 1, out(seg(bp, 0.81, 0.90)))})`;
  el.bar.classList.toggle('top', sy < H * 0.5);
  Silk.draw(mouse); first = false;
  const moving = Math.abs(y - sy) + (Math.abs(mt[0] - mouse[0]) + Math.abs(mt[1] - mouse[1])) * 60 + Math.abs(wantT - heatNow) * 100 > 0.4 || party > 0;
  if (moving || (!calm.matches && rest > 0 && !document.hidden && (A.alive || (B && k > 0 && B.alive)))) wake();
}
let touched = performance.now(); const stir = () => { touched = performance.now(); wake(); };
function wake() { if (!raf) raf = requestAnimationFrame(frame); }
addEventListener('scroll', stir, { passive: true }); document.addEventListener('visibilitychange', stir);
let rw = 0, lastW = 0; addEventListener('resize', () => { clearTimeout(rw); rw = setTimeout(() => { if (innerWidth !== lastW || matchMedia('(hover: hover)').matches) { lastW = innerWidth; measure(); } else { Silk.resize(); wake(); } }, 80); });
addEventListener('pointermove', (e) => { if (e.pointerType !== 'mouse' || calm.matches) return; mt[0] = (e.clientX / W) * 2 - 1; mt[1] = (e.clientY / H) * 2 - 1; stir(); }, { passive: true });

const burger = $('.burger'), menu = $('#menu'), openMenu = (o, focus) => { const was = menu.classList.contains('open'); menu.classList.toggle('open', o); burger.setAttribute('aria-expanded', o); if (o) menu.querySelector('a').focus({ preventScroll: true }); else if (was && focus) burger.focus(); };
menu.addEventListener('focusout', (e) => { if (e.relatedTarget && !menu.contains(e.relatedTarget) && e.relatedTarget !== burger) openMenu(false); });
burger.addEventListener('click', () => openMenu(!menu.classList.contains('open'))); menu.addEventListener('click', () => openMenu(false));
addEventListener('pointerdown', (e) => { if (!e.target.closest('#bar')) openMenu(false); });

// ---------- תורכם ----------
let secret = 1 + floor(Math.random() * 100), typed = '', tries = 0;
const sayN = $('#say b'), sayT = $('#say span'), win = $('#win'), askLine = $('#ask'), won = (o) => { win.hidden = !o; askLine.style.visibility = o ? 'hidden' : ''; };
let byKey = false;
function tell(n, t) { sayN.textContent = n; sayT.textContent = t; }
function press(k) {
  if (k === 'del') { typed = typed.slice(0, -1); tell(typed || '?', 'הקישו מספר ולחצו נחשו'); return; }
  if (k !== 'go') { const v = String(Number(typed + k)); if (Number(v) > 100) { tell(typed, 'רק עד 100. לחצו נחשו או מחק'); return; } typed = v === '0' ? '' : v; const again = guessT === 1; if (again) { guessT = null; won(false); wake(); } tell(typed || '?', again ? 'מספר חדש. לחצו נחשו' : 'לחצו נחשו'); return; }
  if (!typed) { tell('?', 'קודם מקישים מספר בין 1 ל-100'); return; }
  const n = Number(typed), d = Math.abs(n - secret); typed = ''; tries++;
  if (!d) { guessT = 1; tell(n, `בום! ${tries === 1 ? 'בניחוש ראשון' : `אחרי ${tries} ניחושים`}`); won(true); if (!calm.matches) party = 1; secret = 1 + floor(Math.random() * 100); tries = 0; }
  else { const s = [[3, 'רותח', 0.93], [8, 'חם', 0.75], [18, 'פושר', 0.5], [35, 'קר', 0.24], [100, 'קפוא', 0.02]].find((x) => d <= x[0]); guessT = s[2]; tell(n, `${s[1]}. נסו שוב`); }
  stir();
}
$('#pad').addEventListener('click', (e) => { const k = e.target.closest('button')?.dataset.k; if (k) { byKey = false; press(k); } });
addEventListener('keydown', (e) => {
  if (e.key === 'Escape') openMenu(false, true);
  const s = scenes.find((x) => x.id === 'play'); if (sy < s.a - H * 0.3 || sy > s.b + H * 0.3 || e.ctrlKey || e.metaKey || e.altKey) return;
  if (/^\d$/.test(e.key)) { byKey = true; press(e.key); } else if (e.key === 'Backspace') press('del'); else if (e.key === 'Enter' && typed && !e.target.closest('a') && (byKey || !e.target.closest('button'))) { e.preventDefault(); press('go'); }
});

lastW = innerWidth; measure(); document.fonts?.ready.then(measure); addEventListener('load', measure);
}
