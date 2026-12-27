{
// הסיפור. כל מערכה (scene) מחזירה לכל גולה מקום, גודל וחום לפי ההתקדמות שלה בגלילה (p, 0 עד 1).
// בין מערכה למערכה הגולות מתגלגלות מהמצב האחרון של זו למצב הראשון של הבאה.
const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const mix = (a, b, k) => a + (b - a) * k;
const seg = (p, a, b) => clamp((p - a) / (b - a));
const io = (k) => (k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2);
const out = (k) => 1 - (1 - k) ** 3;
const rnd = (i, s = 0) => { const x = Math.sin(i * 127.1 + s * 311.7) * 43758.5453; return x - Math.floor(x); };
const N = 100;
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'];
const set = (el, html) => { if (el.dataset.v !== html) { el.dataset.v = html; el.textContent = html; } };
const pick = (list, i) => list.forEach((el, k) => el.classList.toggle('on', k === i));

// ---------- מה שנבנה בקוד ----------
$('#keys').innerHTML = KEYS.map((k) => `<span>${k}</span>`).join('');
const MINES = ['גפן', 'אתרוג', 'תאנה', 'הדס', 'זית', 'ערבה', 'רימון', 'שקד', 'לולב'];
const LETTERS = ['ד', 'מ', 'ר', 'ח', 'ל', 'ש', 'ה', 'ב', 'פ'];
$('#wells').innerHTML = MINES.map(() => '<span></span>').join('');
$('#slots').innerHTML = '<b></b>'.repeat(5);
$('#pad').innerHTML = [...KEYS.slice(0, 9), 'del', '0', 'go'].map((k) => (k === 'go' ? '<button type="button" class="go" data-k="go">נחשו</button>' : k === 'del' ? '<button type="button" class="del" data-k="del" aria-label="מחיקה">מחק</button>' : `<button type="button" data-k="${k}">${k}</button>`)).join('');

// ---------- מדידות ----------
let W = 0, H = 0, wide = true;
const G = {};   // מקומות בתוך הבמה, בקואורדינטות של המסך כשהבמה נעוצה
const place = (el, stage) => { const a = el.getBoundingClientRect(), s = stage.getBoundingClientRect(); return { x: a.left - s.left + a.width / 2, y: a.top - s.top + a.height / 2, r: a.width / 2, w: a.width, h: a.height }; };
const live = (el) => { const a = el.getBoundingClientRect(); return { x: a.left + a.width / 2, y: a.top + a.height / 2, r: a.width / 2 }; };
const el = { lcd: $('#lcd'), keys: $$('#keys span'), cols: $('#cols'), lanes: $$('#cols div'), wells: $$('#wells span'), tray: $('#wells'), trayq: $$('#trayq span'), slots: $$('#slots b'), slotRow: $('#slots'), swap: $$('#swap > div'), num: $('#num'), word: $('#word'), guess: $('.guess'), ask: $('.ask'), under: $('.under'), bang: $('#bang'), caps: $$('#caps > div'), forms: $('#forms'), table: $('.table'), show: $('.show'), rows: $$('.lists a'), peek: $('#peek h2'), end: $('[data-spot=end]') };

const CODE = [3, 7, 0, 6], CODE_TEXT = '4815';   // אינדקסים של המקשים 4 8 1 5
CODE.splice(0, 4, 3, 7, 0, 4);
const SPLIT = [3, 5, 14, 6];                      // כמה גולות נוחתות בכל תשובה
const LANE = SPLIT.flatMap((n, c) => Array.from({ length: n }, (_, k) => ({ c, k })));
LANE.sort((a, b) => a.k / SPLIT[a.c] - b.k / SPLIT[b.c]);
// גולה 0 היא שלנו: נוחתת אחרונה, בתשובה הנכונה
{ const i = LANE.findIndex((l) => l.c === 2 && l.k === 13); LANE.unshift(...LANE.splice(i, 1)); }

const off = (b, i) => ({ ...b, r: 0, a: 0, i });
const ball = (x, y, r, t, o = {}) => ({ x, y, r, t, a: 1, top: 0, lift: 0, crack: 0, ...o });
const only = (b) => { const l = [b]; for (let i = 1; i < N; i++) l.push(off(b)); return l; };
// מעבר בין תחנות: pts של {x,y}, p לאורך כולן, קפיצה קטנה בין מקש למקש
function hop(pts, p, r, high) {
  const f = clamp(p) * (pts.length - 1), i = Math.min(Math.floor(f), pts.length - 2), k = f - i;
  const m = io(seg(k, 0.32, 1)), a = pts[i], b = pts[i + 1];
  return { x: mix(a.x, b.x, m), y: mix(a.y, b.y, m) - Math.sin(m * Math.PI) * r * high, lift: Math.sin(m * Math.PI) * high, at: k < 0.36 ? i : k > 0.93 ? i + 1 : -1, last: k > 0.93 ? i + 1 : i };
}

// ---------- המערכות ----------
const GUESS = [[0, 120, 'קפוא', 0.04], [0.16, 340, 'קר', 0.16], [0.32, 610, 'פושר', 0.42], [0.48, 840, 'חם', 0.66], [0.62, 951, 'רותח', 0.9], [0.76, 969, 'רותח', 1]];
let guessT = null, played = false;
const scenes = [
  { id: 'hero', at(p) { const g = G.hero; return only(ball(g.x, g.y - g.r * 0.04, g.r * 0.93, 0.02, { crack: Math.max(0.02, p * 0.62) })); } },

  { id: 'phone', at(p) {
    const k = G.keys, c = CODE.map((i) => k[i]), r = k[0].r * 0.92;
    const start = { x: c[0].x, y: c[0].y }, h = hop([start, ...c.slice(1)], seg(p, 0.06, 0.86), r, 1.3);
    return only(ball(h.x, h.y, r, 0.06 + p * 0.1, { top: 1, lift: h.lift, crack: 0.5, at: h.at, last: h.last }));
  }, dom(p, s) {
    const b = s[0]; el.keys.forEach((e, i) => e.classList.toggle('down', b.at >= 0 && CODE[b.at] === i && p > 0.02));
    set(el.lcd, CODE_TEXT.slice(0, p > 0.03 ? b.last + 1 : 0));
  } },

  { id: 'answer', at(p) {
    const L = G.lanes, r = Math.min(L[0].w / 4.6, L[0].h / 17), done = seg(p, 0.74, 0.88), res = [];
    for (let i = 0; i < N; i++) {
      if (i >= LANE.length) { res.push(off(res[0])); continue; }
      const { c, k } = LANE[i], l = L[c], t0 = i ? 0.02 + (i / LANE.length) * 0.44 : 0.52, f = seg(p, t0, t0 + 0.15);
      const x = l.x + (k % 2 ? 1 : -1) * r * 1.03, y1 = l.y + l.h / 2 - r - 52 - Math.floor(k / 2) * r * 2.03;
      const fall = f * f, y0 = G.lanesTop - r * 3;
      const t = c === 2 ? mix(0.12, 1, done) : mix(0.12, 0.02, done);
      res.push(ball(x, mix(y0, y1, fall), r, t, { top: 0.55, lift: (1 - fall) * 2, a: seg(mix(y0, y1, fall), G.lanesTop - r * 1.5, G.lanesTop + r * 1.5) }));
    }
    return res;
  }, dom(p) { el.cols.classList.toggle('done', p > 0.8); } },

  { id: 'mines', at(p) {
    const w = G.wells, r = w[0].r * 0.8, A = [1, 3, 5, 6], B = [1, 5, 8, 3, 6];
    if (p < 0.5) {
      const h = hop(A.map((i) => w[i]), seg(p, 0.03, 0.36), r, 0.9), frozen = seg(p, 0.36, 0.42);
      return only(ball(h.x, h.y, r, mix(0.2 + 0.2 * Math.min(h.last, 2), 0, frozen), { top: 1, lift: h.lift, crack: frozen * 0.7, last: h.last }));
    }
    const h = hop([w[6], ...B.map((i) => w[i])], seg(p, 0.5, 0.92), r, 0.9);
    return only(ball(h.x, h.y, r, mix(0.02, 0.4, seg(p, 0.55, 0.92)), { top: 1, lift: h.lift, crack: 0.7 * (1 - seg(p, 0.55, 0.7)), last: h.last }));
  }, dom(p, s) {
    const word = p >= 0.5, n = s[0].last, A = [1, 3, 5, 6], B = [1, 5, 8, 3, 6];
    pick(el.swap, word ? 1 : 0); pick(el.trayq, word ? 1 : 0); el.tray.classList.toggle('letters', word); el.slotRow.style.opacity = word ? 1 : 0;
    el.wells.forEach((e, i) => { set(e, word ? LETTERS[i] : MINES[i]); const a = A.indexOf(i), b = B.indexOf(i);
      e.classList.toggle('hot', word ? b >= 0 && b < n : a >= 0 && a <= n && a < 3 && p > 0.02); e.classList.toggle('cold', !word && a === 3 && n >= 3 && p > 0.35); });
    el.slots.forEach((e, i) => set(e, word && i < n ? 'משפחה'[i] : ''));
  } },

  { id: 'boom', at(p) {
    const g = G.boom, i = GUESS.findLastIndex((x) => p >= x[0]), a = GUESS[i], b = GUESS[i + 1] || a, k = b === a ? 0 : seg(p, mix(a[0], b[0], 0.55), b[0]);
    const t = mix(a[3], b[3], k), burst = out(seg(p, 0.79, 1)), hum = p > 0.62 && p < 0.79 ? Math.sin(p * 900) * seg(p, 0.62, 0.79) * 3 : 0;
    const r = g.r * mix(0.62, 1, seg(p, 0, 0.76)) * 0.96, res = [];
    for (let j = 0; j < N; j++) {
      if (!burst) { res.push(j ? off({ x: g.x, y: g.y, t: 1, top: 0, lift: 0, crack: 0 }) : ball(g.x + hum, g.y, r, t)); continue; }
      const an = j * 2.39996, d = Math.sqrt((j + 0.5) / N) * Math.hypot(W, H) * 0.56, sz = mix(0.10, 0.34, rnd(j) ** 3) * (wide ? 1 : 1.15);
      res.push(ball(g.x + Math.cos(an) * d * burst, mix(g.y, H * 0.5, burst) + Math.sin(an) * d * burst * 0.8, mix(j ? r * 0.25 : r, G.boomR * sz, burst), 1 - rnd(j, 3) * 0.06, { top: 1, lift: 0.6 + sz * 3, a: j ? seg(burst, 0, 0.08) : 1 }));
    }
    return res;
  }, dom(p) {
    const f = GUESS.findLastIndex((x) => p >= x[0]), a = GUESS[f], b = GUESS[f + 1] || a, k = b === a ? 0 : out(seg(p, mix(a[0], b[0], 0.55), b[0]));
    set(el.num, String(Math.round(mix(a[1], b[1], k)))); set(el.word, k > 0.6 ? b[2] : a[2]);
    el.word.style.color = (k > 0.6 ? b : a)[3] > 0.6 ? 'var(--fire)' : (k > 0.6 ? b : a)[3] < 0.3 ? 'var(--ice)' : 'var(--ink)';
    const gone = p > 0.79; for (const e of [el.guess, el.ask, el.under]) e.style.opacity = gone ? 0 : 1;
  } },

  { id: 'who', at(p) {
    const f = p * 4, i = Math.min(3, Math.floor(f)), k = i < 3 ? seg(f - i, 0.62, 1) : 0, A = G.form[i], B = G.form[Math.min(3, i + 1)];
    return A.map((a, j) => { const m = io(clamp(k * 1.35 - rnd(j, 5) * 0.35)), b = B[j]; return ball(mix(a.x, b.x, m), mix(a.y, b.y, m), mix(a.r, b.r, m), mix(a.t, b.t, m), { top: 1, lift: Math.sin(m * Math.PI) * 0.7, a: mix(a.a, b.a, m) }); });
  }, dom(p) {
    const f = p * 4, i = clamp(Math.floor(f + 0.2), 0, 3); pick(el.caps, i); el.table.style.opacity = i === 2 ? 1 : 0; el.show.style.opacity = i === 0 ? 1 : 0;
  } },

  { id: 'play', at() { const g = G.play; return only(ball(g.x, g.y - g.r * 0.06, g.r * 0.9, guessT ?? 0.05, { crack: played ? 0 : 0.2 })); } },

  { id: 'peek', flow: true, at() {
    const row = hovered || null, h = live(row || el.peek), R = Math.min(26, W * 0.06);
    if (row) { const a = row.getBoundingClientRect(); return only(ball(a.right - R * 0.9 + (row.matches(':hover') ? 54 : 0), a.top + a.height / 2, R * 0.86, 0.85, { top: 1 })); }
    const a = el.peek.getBoundingClientRect(); return only(ball(wide ? W - G.pad - G.peekW - R * 2.1 : W - G.pad - G.peekW - R * 1.6, a.bottom - R * 1.12, R, 0.7));
  } },

  { id: 'end', flow: true, at() { const g = live(el.end); return only(ball(g.x, g.y, g.r * 0.94, 1)); } },
];
scenes.forEach((s) => { s.el = $('#' + s.id); s.stage = s.el.querySelector('.stage') || s.el; });
let hovered = null;
el.rows.forEach((a) => { const on = () => { hovered = a; wake(); }, no = () => { hovered = null; wake(); }; a.addEventListener('pointerenter', (e) => e.pointerType === 'mouse' && on()); a.addEventListener('pointerleave', no); a.addEventListener('focus', () => a.matches(':focus-visible') && on()); a.addEventListener('blur', no); });

// הצורות של "מי משחק": אולם, שתי קבוצות, שולחן, זוג
function formations() {
  const f = place(el.forms, el.forms.closest('.stage')), cx = f.x, cy = f.y, h = f.h, w = f.w, F = [[], [], [], []];
  const tall = h > w * 1.05, rows = tall ? [7, 8, 9, 10, 10, 11, 11, 11, 11, 12] : [10, 13, 15, 18, 21, 23], most = rows.at(-1), span = Math.min(w * 0.98, h * 2.1), step = Math.min(h * 0.86 / rows.length, span / 14), r0 = Math.min(step * 0.40, span / most * 0.44), rh = Math.min(h * 0.80 / rows.length, r0 * 4.6);
  rows.forEach((n, y) => { for (let i = 0; i < n; i++) { const u = (i / (n - 1) - 0.5) * 2, wd = span / 2 * mix(tall ? 0.62 : 0.5, 0.97, y / (rows.length - 1)); F[0].push({ x: cx + u * wd, y: cy - h / 2 + h * 0.13 + y * rh - u * u * h * 0.055 + r0, r: r0, t: 0.55 + 0.45 * rnd(F[0].length, 2), a: 1 }); } });
  const away = (j) => { const a = rnd(j, 9) * Math.PI * 2, R = Math.hypot(W, H) * 0.62; return { x: W / 2 + Math.cos(a) * R, y: H / 2 + Math.sin(a) * R, r: r0, t: 0.8, a: 1 }; };
  const rg = tall ? Math.min(w / 9.6, h / 19.5) : Math.min(h / 9.4, w / 17), side = (j) => (j % 2 ? -1 : 1), gap = Math.min(w * 0.25, h * 0.62);
  const hex = []; [3, 4, 3, 2].forEach((n, y) => { for (let i = 0; i < n; i++) hex.push([(i - (n - 1) / 2) * 2.12, (y - 1.4) * 1.86]); });
  const rf = Math.min(h * 0.095, w * 0.085), rt = el.table.offsetWidth / 2 + rf * 1.25, rc = Math.min(h * 0.27, w * 0.2);
  for (let j = 0; j < N; j++) {
    F[1].push(j < 24 ? { x: cx + (tall ? 0 : side(j) * gap) + hex[j >> 1][0] * rg, y: cy + (tall ? side(j) * h * 0.24 : 0) + hex[j >> 1][1] * rg, r: rg, t: j % 2 ? 0.02 : 1, a: 1 } : away(j));
    F[2].push(j < 8 ? { x: cx + Math.cos(j / 8 * Math.PI * 2 + 0.39) * rt, y: cy + Math.sin(j / 8 * Math.PI * 2 + 0.39) * rt * 0.98, r: rf, t: [0.9, 0.1, 0.7, 0.45, 1, 0.25, 0.8, 0.5][j], a: 1 } : away(j));
    F[3].push(j < 2 ? { x: cx + (j ? -1 : 1) * rc * 1.04, y: cy, r: rc, t: j ? 0.04 : 0.96, a: 1 } : away(j));
  }
  G.form = F;
}
function measure() {
  W = document.documentElement.clientWidth; H = $('#hero .stage').offsetHeight; wide = W > 860;
  Marbles.resize();
  const st = (id) => $(`#${id} .stage`);
  for (const id of ['hero', 'boom', 'play']) G[id] = place($(`[data-spot=${id}]`), st(id));
  G.boom.r = Math.min(G.boom.w, G.boom.h) / 2; G.boomR = Math.min(W, H) * 0.42;
  G.keys = el.keys.map((e) => place(e, st('phone'))); G.lanes = el.lanes.map((e) => place(e, st('answer'))); G.lanesTop = G.lanes[0].y - G.lanes[0].h / 2;
  G.wells = el.wells.map((e) => place(e, st('mines')));
  const rg = document.createRange(); rg.selectNodeContents(el.peek); G.peekW = rg.getBoundingClientRect().width; G.pad = W - el.peek.getBoundingClientRect().right;
  formations();
  const y = scrollY;
  scenes.forEach((s) => { const a = s.el.getBoundingClientRect(); s.a = a.top + y; s.b = s.a + a.height - H; if (s.flow) { s.a -= H * 0.45; s.b = Math.max(s.a + 1, a.top + y + a.height - H * 0.9); } });
  scenes[0].a = 0; const last = scenes.at(-1), max = document.documentElement.scrollHeight - innerHeight; last.a = Math.min(last.a, max - 2);
  wake();
}

// ---------- הלולאה: עובדת רק כשמשהו זז ----------
const bs = Array.from({ length: N }, () => ({ x: 0, y: 0, r: 0, t: 0, a: 0, top: 0, lift: 0, crack: 0, q: [0.12, 0.35, 0.1, 0.92] }));
let sy = scrollY, raf = 0, prev = 0, still = 0, slow = 0, first = true, party = 0;
const mouse = [0, 0], mt = [0, 0], spin = [0, 0];
const ROOM = [[0, [241, 245, 249]], [0.5, [249, 248, 246]], [1, [255, 246, 233]]];
let warm = 0, shown = -1;
function roll(b, dx, dy, r) {   // dx, dy במסך. הגולה מתגלגלת בכיוון התנועה
  const d = Math.hypot(dx, dy); if (d < 0.01 || r < 0.5) return;
  const an = Math.min(d / r, 0.5) / 2, s = Math.sin(an) / d, x = dy * s, y = dx * s, w = Math.cos(an), q = b.q;
  const o = [w * q[0] + x * q[3] + y * q[2], w * q[1] + y * q[3] - x * q[2], w * q[2] + x * q[1] - y * q[0], w * q[3] - x * q[0] - y * q[1]], l = Math.hypot(...o); b.q = o.map((v) => v / l);
}
function target(s) {
  let i = scenes.findLastIndex((x) => s >= x.a); if (i < 0) i = 0;
  const A = scenes[i], B = scenes[i + 1];
  if (!B || s <= A.b) return { list: A.at(seg(s, A.a, A.b)), i, k: 0 };
  const k = seg(s, A.b, B.a), a = A.at(1), b = B.at(0);
  if (calm.matches) { const v = k < 0.5 ? a : b, f = Math.abs(k * 2 - 1); return { list: v.map((o) => ({ ...o, a: o.a * f })), i, k }; }
  const live1 = a.map((o, j) => { const c = b[j], m = io(clamp(k * (j ? 1.25 : 1) - (j ? rnd(j, 7) * 0.25 : 0)));
    return { x: mix(o.x, c.x, m), y: mix(o.y, c.y, m), r: mix(o.r, c.r, m), t: mix(o.t, c.t, m), a: mix(o.a, c.a, m), top: mix(o.top, c.top, m), lift: mix(o.lift, c.lift, m) + Math.sin(m * Math.PI) * 0.5, crack: mix(o.crack, c.crack, m) }; });
  return { list: live1, i, k };
}
function frame(now) {
  raf = 0; const dt = Math.min(0.05, (now - prev) / 1000 || 0.016); prev = now;
  if (dt > 0.03) { if (++slow > 14) { slow = 0; if (Marbles.slower()) still = 0; } } else slow = Math.max(0, slow - 0.25);
  const ease = (c) => (calm.matches || first ? 1 : 1 - Math.exp(-dt * c));
  const y = scrollY; sy += (y - sy) * ease(13); if (Math.abs(y - sy) < 0.3) sy = y;
  mouse[0] += (mt[0] - mouse[0]) * ease(6); mouse[1] += (mt[1] - mouse[1]) * ease(6);
  const { list, i, k } = target(sy); let move = Math.abs(y - sy) + Math.abs(mt[0] - mouse[0]) + Math.abs(mt[1] - mouse[1]);
  // בתוך "תורכם" ובהצצה הגולה מגיבה ולא נגללת, ולכן היא נעה לשם בקפיץ רך
  const springy = ['play', 'peek'].includes(scenes[i].id) || party > 0;
  for (let j = 0; j < N; j++) {
    const b = bs[j], g = list[j], px = b.x, py = b.y, kx = springy ? ease(10) : 1, kt = springy ? ease(4) : 1;
    b.x += (g.x - b.x) * kx; b.y += (g.y - b.y) * kx; b.r += (g.r - b.r) * kx; b.t += (g.t - b.t) * kt;
    b.a = g.a; b.top = g.top; b.lift = g.lift; b.crack = g.crack;
    if (springy) move += Math.abs(g.x - b.x) + Math.abs(g.t - b.t) * 50;
    if (!first && b.a > 0) roll(b, b.x - px, b.y - py, b.r);
  }
  if (Math.hypot(...spin) > 0.2) { roll(bs[0], spin[0], spin[1], bs[0].r); spin[0] *= 0.94; spin[1] *= 0.94; move += 1; }
  if (party > 0) { party = Math.max(0, party - dt / 1.5); move += 1; const c = bs[0], q = 1 - party; for (let j = 1; j < 46; j++) { const an = j * 2.4, d = out(q) * H * (0.35 + rnd(j) * 0.55); Object.assign(bs[j], { x: c.x + Math.cos(an) * d, y: c.y + Math.sin(an) * d * 0.8 + q * q * H * 0.5, r: c.r * (0.05 + rnd(j, 4) * 0.1), t: 1, a: clamp(party * 4), top: 1, lift: 2 }); } }
  // החדר מתחמם
  const heat = clamp(sy / Math.max(1, scenes.at(-1).a)); if (Math.abs(heat - warm) > 0.002 || first) { warm = heat; const z = warm < 0.5 ? 0 : 1, m = (warm - ROOM[z][0]) * 2, c = ROOM[z][1].map((v, n) => Math.round(mix(v, ROOM[z + 1][1][n], m))); room = c; document.documentElement.style.setProperty('--room', `rgb(${c})`); }
  scenes.forEach((s, n) => { if (s.dom && (Math.abs(n - i) < 2 || first)) { const p = seg(sy, s.a, s.b); if (s.p !== p) { s.p = p; s.dom(p, s.at(p)); } } });
  // "בום!" מעל הכול: נכנס עם ההתפוצצות ונעלם כשהגולות מתחילות להסתדר באולם
  const bp = scenes[i].id === 'boom' ? seg(sy, scenes[i].a, scenes[i].b) : 0, on = bp > 0.79 ? 1 - seg(k, 0.12, 0.4) : 0;
  el.bang.style.opacity = on; if (on) el.bang.style.transform = `scale(${calm.matches ? 1 : mix(0.7, 1, out(seg(bp, 0.79, 0.88)))})`;
  Marbles.draw(bs, room.map((v) => v / 255), mouse); first = false;
  still = move > 0.4 ? 0 : still + 1; if (still < 3) wake(true);
}
let room = ROOM[0][1];
function wake(keep) { if (keep !== true) still = 0; if (!raf) raf = requestAnimationFrame(frame); }
addEventListener('scroll', wake, { passive: true });
let rw = 0; addEventListener('resize', () => { clearTimeout(rw); rw = setTimeout(measure, 80); });
addEventListener('pointermove', (e) => {
  if (e.pointerType === 'mouse') { mt[0] = (e.clientX / W) * 2 - 1; mt[1] = (e.clientY / H) * 2 - 1; }
  const b = bs[0]; if (b.r > 60 && Math.hypot(e.clientX - b.x, e.clientY - b.y) < b.r) { spin[0] = clamp(spin[0] + e.movementX * 0.3, -40, 40); spin[1] = clamp(spin[1] + e.movementY * 0.3, -40, 40); }
  if (!calm.matches) wake();
}, { passive: true });

// ---------- תורכם ----------
let secret = 1 + Math.floor(Math.random() * 100), typed = '', tries = 0;
const sayN = $('#say b'), sayT = $('#say span');
function tell(n, t) { sayN.textContent = n; sayT.textContent = t; }
function press(k) {
  if (k === 'del') { typed = typed.slice(0, -1); tell(typed || '?', 'הקישו מספר ולחצו נחשו'); return; }
  if (k !== 'go') { const v = String(Number((typed.length > 2 ? '' : typed) + k)); typed = Number(v) > 100 ? k : v; if (typed === '0') typed = ''; tell(typed || '?', 'לחצו נחשו'); return; }
  if (!typed) { tell('?', 'קודם מקישים מספר בין 1 ל-100'); return; }
  const n = Number(typed), d = Math.abs(n - secret); typed = ''; tries++; played = true;
  if (!d) { guessT = 1; tell(n, `בום! ${tries === 1 ? 'בניחוש ראשון' : `ב-${tries} ניחושים`}. הקישו שוב למספר חדש`); if (!calm.matches) party = 1; secret = 1 + Math.floor(Math.random() * 100); tries = 0; }
  else { const s = [[3, 'רותח', 0.93], [8, 'חם', 0.72], [18, 'פושר', 0.45], [35, 'קר', 0.2], [100, 'קפוא', 0.02]].find((x) => d <= x[0]); guessT = s[2]; tell(n, `${s[1]}. נסו שוב`); }
  wake();
}
$('#pad').addEventListener('click', (e) => { const k = e.target.closest('button')?.dataset.k; if (k) press(k); });
addEventListener('keydown', (e) => {
  const c = scenes.findIndex((s) => s.id === 'play'), s = scenes[c]; if (sy < s.a - H * 0.3 || sy > s.b + H * 0.3 || e.ctrlKey || e.metaKey || e.altKey) return;
  if (/^\d$/.test(e.key)) press(e.key); else if (e.key === 'Backspace') press('del'); else if (e.key === 'Enter' && !e.target.closest('a,button')) press('go');
});

measure(); document.fonts?.ready.then(measure); addEventListener('load', measure);
}
