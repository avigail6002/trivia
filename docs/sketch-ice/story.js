// סרטים שהגלילה מריצה. כל רצף הוא תמונות מרונדרות, והקנבס מציג את המקום הנכון ומשלים בין שתי תמונות סמוכות.
const $ = (q, r = document) => r.querySelector(q), $$ = (q, r = document) => [...r.querySelectorAll(q)];
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), mix = (a, b, t) => a + (b - a) * t, seg = (x, a, b) => clamp((x - a) / (b - a)), smooth = (a, b, x) => { const t = seg(x, a, b); return t * t * (3 - 2 * t); };
document.documentElement.classList.add('js');
const calm = matchMedia('(prefers-reduced-motion: reduce)');
let W = innerWidth, H = innerHeight, dirty = true, raf = 0, prev = 0;

// ---------- טעינה: קודם שלד דליל, ואחר כך כל השאר ----------
const store = {};
function load(name) {
  if (store[name]) return store[name];
  const F = FRAMES[name], s = store[name] = { ...F, img: F.n.map(() => null) };
  const part = (k, then) => { const e = document.createElement('script'); e.src = `p/${name}-${k}.js`; e.async = true; e.onload = then; document.head.append(e); }; part('a', () => part('b'));
  s.snap = { film: (n) => n >= 68 && n <= 100, crowd: () => true }[name]; return s;
}
window.GOT = async (name, list) => { const s = store[name]; for (const [i, b] of list) { const im = new Image(); im.src = `data:image/webp;base64,${b}`; try { await im.decode(); s.img[i] = im; wake(); } catch {} } };
const near = (s, i) => { for (let d = 0; d < s.img.length; d++) { if (s.img[i - d]) return i - d; if (s.img[i + d]) return i + d; } return -1; };
const rgb = (c) => `rgb(${c.map(Math.round)})`;
// מצייר זמן t (0 עד 1) של רצף, ומחזיר את צבע השוליים שלו
function draw(cv, s, t, place, loop) {
  const c = cv.ctx ??= cv.getContext('2d', { alpha: false }), dpr = Math.min(devicePixelRatio || 1, 1.75), w = Math.round(cv.clientWidth * dpr), h = Math.round(cv.clientHeight * dpr); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  const v = s.n[0] + t * (s.n.at(-1) - s.n[0]); let i = s.n.findLastIndex((x) => x <= v); i = clamp(i, 0, s.n.length - 1); const j = loop ? (i + 1) % s.n.length : Math.min(i + 1, s.n.length - 1); let g = j === i ? 0 : clamp((v - s.n[i]) / (Math.max(1, s.n[j] - s.n[i])));
  if (!loop) g = s.snap?.(s.n[i]) ? (g < .5 ? 0 : 1) : smooth(.3, .7, g); let a = i, b = j; if (!s.img[i] || !s.img[j]) { a = b = near(s, g > .5 ? j : i); g = 0; } const col = s.edge[i].map((x, k) => mix(x, s.edge[j][k], g)); c.globalAlpha = 1; c.fillStyle = rgb(col); c.fillRect(0, 0, w, h); if (a < 0) return col;
  const k = place.s * dpr, iw = s.w * k, ih = s.h * k, x = place.x * dpr - iw / 2, y = place.y * dpr - ih / 2; c.imageSmoothingQuality = 'high'; c.drawImage(s.img[a], x, y, iw, ih); if (g > .02) { c.globalAlpha = g; c.drawImage(s.img[b], x, y, iw, ih); c.globalAlpha = 1; }
  // שוליים רכים כשהתמונה לא מכסה את כל הבמה
  const fade = (x0, y0, x1, y1, rx, ry, rw, rh) => { const q = c.createLinearGradient(x0, y0, x1, y1), z = col.map(Math.round); q.addColorStop(0, `rgba(${z},1)`); q.addColorStop(.35, `rgba(${z},.75)`); q.addColorStop(1, `rgba(${z},0)`); c.fillStyle = q; c.fillRect(rx, ry, rw, rh); }, m = .2;
  if (x > 1) fade(x, 0, x + iw * m, 0, x - 2, y - 2, iw * m + 2, ih + 4); if (x + iw < w - 1) fade(x + iw, 0, x + iw * (1 - m), 0, x + iw * (1 - m), y - 2, iw * m + 2, ih + 4);
  if (y > 1) fade(0, y, 0, y + ih * m, x - 2, y - 2, iw + 4, ih * m + 2); if (y + ih < h - 1) fade(0, y + ih, 0, y + ih * (1 - m), x - 2, y + ih * (1 - m), iw + 4, ih * m + 2);
  return col;
}
const cover = (s, x = .5, y = .5) => ({ s: Math.max(W / s.w, H / s.h), x: W * x, y: H * y });
const tall = () => W <= 860 && H > W, flat = () => H <= 480 && W > H, low = () => H < 700 && W > 860 && !flat();

// ---------- סצנות ----------
const acts = $$('.act').map((el) => ({ el, id: el.id, cv: $('canvas', el), beats: $$('.beat', el), sm: null }));
const tags = $('#tags'), tagP = $$('p', tags), counts = $$('#counts > div'); let hot = null, playT = .3, fire = 0, boomAt = 0;
const HOLD = .93;
const paint = {
  film(a, p, now) {
    const s = load('film'), t = clamp(p / HOLD), big = smooth(.04, .20, t); let q = cover(s); const T = tall();
    if (T) { const s0 = W / 500, s1 = Math.max(H / s.h, W / 620); q = { s: mix(Math.min(s0 * .88, H * .55 / s.h, (H - 345) / s.h * 1.28), mix(s0, s1, smooth(.5, .62, t)), big), x: W / 2, y: H * mix(H < 700 ? .765 : .72, mix(.45, .46, big), big) }; }
    else if (flat()) q = { s: q.s * mix(.86, 1, big), x: W * mix(.26, .5, big), y: H * mix(.56, .5, big) };
    else q = { s: mix(low() ? H * .68 / s.h : q.s * .74, q.s, big), x: W / 2, y: H * mix(low() ? .76 : .735, .5, big) };
    // הסיפור זז לצד השני של הטקסט
    if (!T) q.x += W * (-.19 * smooth(.11, .18, t) * (1 - smooth(.30, .37, t)) + .19 * smooth(.32, .39, t) * (1 - smooth(.53, .59, t)));
    q.y -= H * .05 * smooth(.76, .92, t);
    if (t >= 1 && FRAMES.burn) { const b = load('burn'); if (near(b, 0) >= 0) { a.live = 1; return draw(a.cv, b, loop(now), q, 1); } } a.live = 0;
    return draw(a.cv, s, t, q);
  },
  phone(a, p) { const s = load('phone'), T = tall(), k = (T ? H * .66 : H * 1.02) / s.h; return draw(a.cv, s, clamp(p / .85), { s: k, x: T ? W / 2 : W * (flat() ? .24 : .29), y: T ? H * .69 : H * .51 }); },
  answer(a, p) {
    const s = load('bars'), T = tall(), k = T ? W / 900 : Math.min(H / s.h * (flat() ? .74 : .83), W / 800), q = { s: k, x: W / 2, y: H * (T ? .62 : flat() ? .60 : .605) }, t = clamp(p / .85), c = draw(a.cv, s, t, q), key = [k, q.y, W, t > .2, t > .75].join();
    if (key !== a.key) { a.key = key; tags.classList.toggle('on', t > .2); tags.classList.toggle('done', t > .75); }
    // מיקום המספרים מתחת לעמודים, לפי אותה מצלמה
    const cam = [mix(-1.6, .5, smooth(0, 1, t)), -10.2, 2.1], f = 60 / 24; tagP.forEach((e, i) => { const X = project([(i - 1.5) * 1.22, -.4, -.18], cam, [0, 0, 1.12], f); e.style.left = `${q.x + X[0] * s.h * k}px`; e.style.top = `${q.y - X[1] * s.h * k + 4}px`; }); return c;
  },
  who(a, p) { const s = load('crowd'), T = tall(), st = [0, 1 / 3, 2 / 3, 1], n = clamp(Math.floor(p * 4), 0, 3), l = p * 4 - n, t = n === 3 ? 1 : mix(st[n], st[n + 1], smooth(.42, .94, l)); const m = clamp(Math.floor(p * 4 + .04), 0, 3); if (a.key !== m) { a.key = m; counts.forEach((e, i) => e.classList.toggle('on', i === m)); }
    const c = cover(s); return draw(a.cv, s, t, T ? { s: mix(W / 800, W / 860, t), x: W / 2, y: H * .66 } : { s: c.s * (flat() ? .72 : low() ? .8 : .92), x: W * (flat() ? .29 : .5), y: H * (flat() ? .5 : low() ? .7 : .655) }); },
  play(a, p, now) {
    const s = load('film'), T = tall(), c = cover(s), q = T ? { s: Math.min(W / 820, H / 1700, (H - 460) / 480), x: W * .5, y: H * (H < 700 ? .5 : .48) } : { s: c.s * (flat() ? .8 : .92), x: W * (flat() ? .17 : .30), y: H * .5 };
    if (playT >= 1 && FRAMES.burn) { const b = load('burn'); if (near(b, 0) >= 0) { a.live = 1; return draw(a.cv, b, loop(now), q, 1); } } a.live = 0; return draw(a.cv, s, playT, q);
  },
  end(a, p, now) { if (!FRAMES.burn) return draw(a.cv, load('film'), 1, cover(load('film'))); const s = load('burn'), T = tall(), c = cover(s); a.live = 1; return draw(a.cv, s, loop(now), T ? { s: Math.min(W / 560, H * .56 / s.h), x: W / 2, y: H * (H < 700 ? .33 : .365) } : { s: c.s * (low() ? .66 : .72), x: W * (flat() ? .22 : .5), y: H * (flat() ? .55 : low() ? .35 : .365) }, 1); },
};
const loop = (now) => (calm.matches ? .3 : (now / 3000) % 1);
function project(P, C, A, f) { const sub = (a, b) => a.map((x, i) => x - b[i]), nrm = (a) => { const l = Math.hypot(...a); return a.map((x) => x / l); }, x = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], d = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; const F = nrm(sub(A, C)), R = nrm(x(F, [0, 0, 1])), U = x(R, F), v = sub(P, C), z = d(v, F); return [d(v, R) / z * f, d(v, U) / z * f]; }

function measure() { W = document.documentElement.clientWidth; H = $('.stage').clientHeight; for (const a of acts) { const r = a.el.getBoundingClientRect(); a.top = r.top + scrollY; a.h = r.height; a.run = Math.max(0, r.height - H); a.key = null; } for (const s of lights) { const r = s.el.getBoundingClientRect(); s.top = r.top + scrollY; s.h = r.height; } dirty = true; wake(); }
const lights = $$('.light').map((el) => ({ el })), bar = $('#bar');
function frame(now) {
  raf = 0; const dt = clamp((now - prev) / 1000, .001, .05); prev = now; const y = scrollY; let more = false;
  if (hot !== null) { if (boomAt) { playT = Math.min(1, playT + dt / 2.1); if (playT < 1) more = true; else boomAt = 0; } else if (playT < 1 && Math.abs(hot - playT) > .001) { playT += (hot - playT) * (calm.matches ? 1 : 1 - Math.exp(-dt * 3.5)); more = true; } }
  let lit = lights.some((s) => y + 30 >= s.top && y + 76 < s.top + s.h);
  for (const a of acts) {
    const on = y + H > a.top - 4 && y < a.top + a.h + 4; if (!on) { if (y + H * 3 > a.top && y < a.top + a.h) load({ answer: 'bars', who: 'crowd', play: 'film', end: 'burn' }[a.id] || a.id); a.sm = null; continue; }
    const p = a.run ? clamp((y - a.top) / a.run) : 0; a.sm = a.sm === null || calm.matches ? p : a.sm + (p - a.sm) * (1 - Math.exp(-dt * 12)); if (Math.abs(a.sm - p) < .0004) a.sm = p; else more = true;
    const c = paint[a.id](a, a.sm, now); a.el.style.backgroundColor = rgb(c); if (a.id === 'film') { document.documentElement.style.backgroundColor = rgb(c); if (y < a.top + a.h - 40) lit = lit || c[0] > 150; }
    for (const b of a.beats) { const t = a.sm / (a.id === 'film' ? HOLD : 1), v = t >= +b.dataset.from && t < +b.dataset.to; if (b.v !== v || b.pv !== (t >= +b.dataset.to)) { b.v = v; b.pv = t >= +b.dataset.to; b.classList.toggle('on', v); b.classList.toggle('past', b.pv); } }
    if (a.live && !calm.matches && !document.hidden) more = true;
  }
  bar.classList.toggle('lit', lit); if (more) wake();
}
function wake() { if (!raf) raf = requestAnimationFrame(frame); }
addEventListener('scroll', wake, { passive: true }); document.addEventListener('visibilitychange', wake);
let rt = 0, lastW = innerWidth; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(measure, innerWidth === lastW && !matchMedia('(hover: hover)').matches ? 300 : 60); lastW = innerWidth; });

// ---------- תפריט ----------
const burger = $('.burger'), menu = $('#menu'), openMenu = (o, focus) => { const was = menu.classList.contains('open'); menu.classList.toggle('open', o); burger.setAttribute('aria-expanded', o); if (o) menu.querySelector('a').focus({ preventScroll: true }); else if (was && focus) burger.focus(); };
burger.addEventListener('click', () => openMenu(!menu.classList.contains('open'))); menu.addEventListener('click', () => openMenu(false)); addEventListener('pointerdown', (e) => { if (!e.target.closest('#bar')) openMenu(false); });
menu.addEventListener('focusout', (e) => { if (e.relatedTarget && !menu.contains(e.relatedTarget) && e.relatedTarget !== burger) openMenu(false); });

// ---------- הכרטיסים מתעוררים כשמגיעים אליהם ----------
const wait = (ms) => new Promise((r) => setTimeout(r, calm.matches ? 0 : ms)), word = (d) => [[1, 'בום!'], [12, 'רותח'], [60, 'חם'], [200, 'פושר'], [450, 'קר'], [1e4, 'קפוא']].find((x) => d < x[0])[1];
const show = {
  async 't-boom'(e) { const n = $('#mnum'), b = $('#mbar'), w = $('#mword'); for (const v of [120, 400, 700, 850, 940, 962, 969]) { const d = 969 - v, h = clamp(1 - d / 900) ** 1.6; n.textContent = v; w.textContent = word(d); b.style.transition = 'transform .7s cubic-bezier(.22,1,.36,1)'; b.style.transform = `scaleX(${Math.max(.08, h)})`; e.style.setProperty('--h', h); await wait(v > 930 ? 950 : 650); } },
  async 't-mines'(e) { for (const k of [1, 2, 3, 4]) { await wait(520); $(`[data-n="${k}"]`, e).classList.add('lit'); } await wait(900); $('[data-x]', e).classList.add('ice'); },
  async 't-word'(e) { for (const [i, b] of $$('b', e).entries()) { b.style.setProperty('--i', i); await wait(420); b.classList.add('lit'); } },
  async 't-duel'(e) { const f = $('.field', e); for (const w of [42, 57, 36, 63, 50]) { await wait(1000); f.style.setProperty('--w', w + '%'); } },
};
const io = new IntersectionObserver((l) => l.forEach((x) => { if (x.isIntersecting) { x.target.classList.add('in'); show[x.target.id]?.(x.target); io.unobserve(x.target); } }), { threshold: .35 }); $$('.reveal').forEach((e) => io.observe(e));

// ---------- תורכם ----------
$('#pad').innerHTML = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button type="button" data-k="${n}">${n}</button>`).join('') + '<button type="button" class="del" data-k="del">מחק</button><button type="button" data-k="0">0</button><button type="button" class="go" data-k="go">נחשו</button>';
let secret = 1 + Math.floor(Math.random() * 100), typed = '', tries = 0, over = false, byKey = false; const sayN = $('#say b'), sayT = $('#say span'), tell = (n, t) => { sayN.textContent = n; sayT.textContent = t; }, won = (o) => { over = o; $('#win').hidden = !o; $('#ask').style.visibility = o ? 'hidden' : ''; };
function press(k) {
  if (k === 'del') { typed = typed.slice(0, -1); return tell(typed || '?', 'הקישו מספר ולחצו נחשו'); }
  if (k !== 'go') { const v = String(Number(typed + k)); if (+v > 100) return tell(typed, 'רק עד 100. לחצו נחשו או מחק'); typed = v === '0' ? '' : v; const again = over; if (again) { won(false); boomAt = 0; playT = .99; hot = .3; wake(); } return tell(typed || '?', again ? 'מספר חדש. לחצו נחשו' : 'לחצו נחשו'); }
  if (!typed) return tell('?', 'קודם מקישים מספר בין 1 ל-100');
  const n = +typed, d = Math.abs(n - secret); typed = ''; tries++;
  if (!d) { tell(n, `בום! ${tries === 1 ? 'בניחוש ראשון' : `אחרי ${tries} ניחושים`}`); won(true); hot = 1; boomAt = 1; playT = calm.matches ? 1 : Math.max(playT, .57); secret = 1 + Math.floor(Math.random() * 100); tries = 0; }
  else { const s = [[3, 'רותח', .59], [8, 'חם', .52], [18, 'פושר', .45], [35, 'קר', .37], [100, 'קפוא', .27]].find((x) => d <= x[0]); hot = s[2]; tell(n, `${s[1]}. נסו שוב`); } wake();
}
$('#pad').addEventListener('click', (e) => { const k = e.target.closest('button')?.dataset.k; if (k) { byKey = false; press(k); } });
addEventListener('keydown', (e) => {
  if (e.key === 'Escape') openMenu(false, true); const a = acts.find((x) => x.id === 'play'); if (Math.abs(scrollY - a.top) > H * .5 || e.ctrlKey || e.metaKey || e.altKey) return;
  if (/^\d$/.test(e.key)) { byKey = true; press(e.key); } else if (e.key === 'Backspace') press('del'); else if (e.key === 'Enter' && typed && !e.target.closest('a') && (byKey || !e.target.closest('button'))) { e.preventDefault(); press('go'); }
});
if (calm.matches) $$('.act').forEach((e) => { if (+e.style.getPropertyValue('--len') > 1) e.style.setProperty('--len', 1.6); });
measure(); document.fonts?.ready.then(measure); addEventListener('load', measure);
