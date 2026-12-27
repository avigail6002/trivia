{
// כל מסך הוא פונקציה של הזמן: אפשר לעצור, לקפוץ ולחזור, והתמונה תמיד זהה.
const $ = (s, r = document) => r.querySelector(s), clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), mix = (a, b, k) => a + (b - a) * k;
const st = (a, b, t) => { const k = clamp((t - a) / (b - a)); return k * k * (3 - 2 * k); };
const back = (a, b, t) => { const k = clamp((t - a) / (b - a)) - 1; return 1 + 2.2 * k * k * k + 1.2 * k * k; };
const rnd = (i) => { const x = Math.sin(i * 127.1 + 3.7) * 43758.547; return x - Math.floor(x); };
const P = [['אברהם פרידמן', '#3f77b5'], ['חיים אדלר', '#4b8f5a'], ['נחום קליין', '#5a4aa3'], ['יצחק ברגר', '#1f8f8a'], ['דוד רוזן', '#b9803a'], ['משה כהן', '#c25a34'], ['שמואל גולדברג', '#2b9bc4'], ['אליהו שפירא', '#a83f63'], ['יעקב לוי', '#7a5a3a'], ['מנחם וייס', '#5b7590']].map(([name, c], i) => ({ i, name, first: name.split(' ')[0], c }));
const BAND = [[100, 'אש', '#ffcf4a'], [90, 'רותח', '#ff7a35'], [70, 'חם', '#ffa552'], [40, 'פושר', '#f2cc6e'], [15, 'קר', '#8fd0f5'], [0, 'קפוא', '#a9c6ff']], band = (p) => BAND.find((b) => p >= b[0]);
const cold = (p) => (p >= 90 ? BAND[5] : p >= 70 ? BAND[4] : p >= 40 ? BAND[3] : p >= 15 ? BAND[2] : BAND[1]);   // קבוצת הקרח מחפשת קור
const pl = (i, cls = '') => `<div class="pl ${cls}" data-p="${i}" style="--c:${P[i].c}"><div class="av"><img src="img/p${i}.webp" alt=""></div><svg class="ice" viewBox="0 0 132 132"><circle cx="66" cy="66" r="61" fill="rgba(120,190,245,.55)" stroke="#e9f8ff" stroke-width="6"/><path d="M12 48l34 14 8-40M46 62l10 34-30 18M56 96l36 22M46 62l40-10 34 24M86 52l6-42" fill="none" stroke="#fff" stroke-width="3" opacity=".9"/></svg><img class="cr" src="img/crown.webp" alt=""><i class="ok"><svg viewBox="0 0 24 24"><path d="M5 13l5 5L19 7"/></svg></i><div class="nm"></div></div>`;
const FUSE = 'M424 20C390 4 372 30 338 18S290 6 254 18s-50 10-84 0-50-10-84 2-42 4-56-2';
const fuse = '<svg viewBox="0 0 430 34" aria-hidden="true"><path d="' + FUSE + '" fill="none" stroke="#00000088" stroke-width="11" stroke-linecap="round"/><path class="dn" d="' + FUSE + '" fill="none" stroke="#6a5a55" stroke-width="5" stroke-linecap="round"/><path class="up" pathLength="1" d="' + FUSE + '" fill="none" stroke="#ecc987" stroke-width="6"/><g class="kn"></g><g transform="translate(14 17)"><circle r="15" fill="#ff7a1f"/><circle r="10" fill="#ffc04a"/><circle r="5" fill="#fff3d0"/></g><g class="sp"><circle r="12" fill="#ff8a2a" opacity=".5"/><circle r="6" fill="#fff0c0"/></g></svg>';
const bar = (r, m, l) => `<header class="bar"><div class="r"><img src="img/logo.svg" alt="7-בום">${r}</div><div class="m">${m}</div><div class="l">${l}<div class="ring"><svg viewBox="0 0 96 96"><circle cx="48" cy="48" r="43"/><circle cx="48" cy="48" r="43" pathLength="1" stroke-dasharray="1"/></svg><span class="n"></span></div><div class="dial">קוד <b>5050</b><br><bdi dir="ltr">077-2223344</bdi></div></div></header>`;

// ---------- הנתונים ----------
const OPT = [[1, '24', 100], [2, '22', 70], [3, '39', 40], [4, '12', 10]], KX = [1572, 1164, 756, 348], KY = 462, KW = 178, KH = 150, SHOW = [17.4, 15.9, 14.9, 13.9];
const ANS = { 0: [0, 4.3, 1181], 1: [1, 5.6, 715], 2: [0, 6.8, 1160], 3: [1, 6.9, 704], 4: [2, 7.3, 446], 5: [0, 8, 1150], 6: [1, 9.2, 685], 7: [0, 9.5, 1137], 8: [0, 9.6, 1137], 9: [3, 12.9, 144] };
const RATE = 1.55, OPEN = 3, CLOSE = OPEN + 15 / RATE, answeredAt = (i) => OPEN + ANS[i][1] / RATE;
const SEAT = {}; OPT.forEach((o, k) => { const l = P.filter((p) => ANS[p.i][0] === k); l.forEach((p, j) => { const top = Math.min(3, l.length), row = j < 3 ? 0 : 1, n = row ? l.length - 3 : top, c = row ? j - 3 : j; SEAT[p.i] = [KX[k] + ((n - 1) / 2 - c) * 134, 732 + row * 190]; }); });
const FIRE = [5, 8, 0, 7], ICE = [6, 3, 4, 2], SPOT = {}; FIRE.forEach((p, i) => { SPOT[p] = [i % 2 ? 1790 : 1590, 470 + (i >> 1) * 250]; }); ICE.forEach((p, i) => { SPOT[p] = [i % 2 ? 130 : 330, 470 + (i >> 1) * 250]; });
const TRY = [[3, 5, 35], [4.2, 3, 42], [5.3, 6, 58], [6.6, 8, 64], [7.7, 4, 78], [9, 0, 52], [10.1, 7, 83], [11.4, 2, 88], [13, 8, 91], [14.4, 3, 96], [16, 5, 94], [17.3, 6, 90], [18.8, 0, 98], [21, 8, 100]], HIT = 21;
const best = (team, t) => { let b = 0; TRY.forEach(([s, p, v]) => { if (team.includes(p)) b = Math.max(b, mix(0, v, st(s + .5, s + 1.4, t))); }); return b; };
const FIN = [5, 1, 6, 0], LX = [1740, 1500, 420, 180], LY = 540, GUESS = [[3, 0, 90], [4.4, 1, 200], [5.8, 2, 120], [7.1, 3, 250], [8.4, 0, 135], [9.7, 1, 170], [11, 2, 160], [12.3, 3, 148], [13.5, 0, 155], [14.7, 1, 149], [17.2, 2, 150]], NOVA = 17.9;
const near = (g) => Math.round(100 * (1 - Math.abs(g - 150) / 150));

// ---------- המסכים ----------
const fact = (a, b) => `<span>${a}<b>${b}</b></span>`;
const SC = [
{ id: 'ask', tab: 'שאלה אמריקאית', dur: 28, html: bar('<span><small>פרק 2</small> <b class="big">1</b> מתוך 4</span><span class="chip" style="background:#ffb648;color:#33120a">אמריקאית</span><span class="chip" style="background:#5c1226">תנ״ך</span>', `<div class="fuse"><span class="lf"></span>${fuse}</div>`, '<span class="cnt"></span>')
  + `<h1 class="q">כמה ספרים יש בתנ״ך?</h1>${OPT.map(([k, v]) => `<div class="key"><span class="d">${k}</span><span class="v n">${v}</span><span class="w"></span></div>`).join('')}<p class="hint" style="top:958px;margin:0">מקישים עכשיו ספרה אחת</p>${P.map((p) => pl(p.i)).join('')}<div class="out" style="top:972px;left:552px">הודחו: דוד רוזן, מנחם וייס</div>` },
{ id: 'duel', tab: 'אש נגד קרח', dur: 28, html: bar('<span><small>סבב</small> <b class="big">1</b> מתוך 3</span><span class="chip" style="background:linear-gradient(90deg,#8fd8ff,#ffa43a);color:#1a1016">מספר קבוצתי</span>', '<span class="score"><span class="f">האש <b class="sf">0</b></span>&ensp;:&ensp;<span class="c"><b>0</b> הקרח</span></span>', '<span class="cnt"></span>')
  + `<h1 class="q">בן כמה היה מתושלח כשמת?</h1><p class="sub" style="margin:0"></p><div class="side f"><h2>קבוצת האש</h2><p></p><div class="gauge"><i></i></div></div><div class="side c"><h2>קבוצת הקרח</h2><p></p><div class="gauge"><i></i></div></div><div class="digits"><span>?</span><span>?</span><span>?</span></div><div class="feed">${TRY.map(([, p, v]) => { const f = FIRE.includes(p), b = f ? band(v) : cold(v); return `<div class="row" style="--c:${P[p].c};--b:${f ? '#ff8a2a' : '#6cc4ff'};--t:${b[2]}"><span><img src="img/p${p}.webp" alt=""></span>${P[p].name}<em>${v === 100 ? 'פגיעה!' : b[1]}</em></div>`; }).join('')}</div>${[...FIRE, ...ICE].map((i) => pl(i)).join('')}` },
{ id: 'boom', tab: 'בום', dur: 28, html: bar('<span><small>פרק 2</small></span><span class="chip" style="background:#e5262e">שאלת הבום</span><span class="chip" style="background:#33303a">הגמר</span>', `<div class="fuse"><span class="lf">נשארו <b>4</b> בגמר</span>${fuse}</div>`, '<span class="cnt"></span>')
  + `<h1 class="q">כמה פרקים יש בספר תהילים?</h1>${FIN.map(() => '<div class="lane"><div class="tube"><i></i></div><div class="g n"></div></div>').join('')}<div class="digits"><span>?</span><span>?</span><span>?</span></div>${FIN.map((i) => pl(i)).join('')}<div class="bang">בום!</div><div class="win"><p class="t">המנצח בפרק 2</p><h1>שמואל גולדברג</h1><div class="facts">${fact('המספר הסודי', '150')}${fact('בונוס בום', '500+')}${fact('ניצחונות הערב', '1')}</div></div>` },
];
$('#ui').innerHTML = SC.map((s) => `<section class="${s.id}" data-s="${s.id}">${s.html}</section>`).join('');
SC.forEach((s) => { s.el = $(`[data-s="${s.id}"]`); s.pl = {}; s.el.querySelectorAll('.pl').forEach((e) => { s.pl[e.dataset.p] = { e, nm: $('.nm', e), ok: $('.ok', e), ice: $('.ice', e), cr: $('.cr', e) }; }); });
const html = (e, v) => { if (e._v !== v) { e._v = v; e.innerHTML = v; } };
const op = (e, v) => { e.style.opacity = v; };
const put = (p, x, y, s = 1, o = 1) => { p.e.style.transform = `translate(${x}px,${y}px) scale(${s})`; p.e.style.opacity = o; };
const ring = (el, k, txt) => { const c = el.querySelectorAll('.ring circle')[1]; c.style.strokeDashoffset = 1 - k; html($('.ring .n', el), txt); };
function burn(el, k, knots) {
  const up = $('.up', el), sp = $('.sp', el); up.style.strokeDasharray = `0 ${k} 1`; const L = up.getTotalLength(), a = up.getPointAtLength(L * k); sp.setAttribute('transform', `translate(${a.x} ${a.y}) scale(${1 + .18 * Math.sin(T * 17)})`); sp.style.opacity = k < .985 ? 1 : 0;
  const g = $('.kn', el); if (!g._d) { g._d = true; g.innerHTML = [1, 2, 3, 4].map((i) => { const q = up.getPointAtLength(L * i * .2); return `<circle cx="${q.x}" cy="${q.y}" r="8" stroke="#3a1a12" stroke-width="3"/>`; }).join(''); } [...g.children].forEach((c, i) => c.setAttribute('fill', i < knots ? '#6a5a55' : '#ffdf9c'));
}

// ---------- ציור ----------
const cv = $('#gl'), gl = cv.getContext('webgl', { alpha: false, antialias: false, powerPreference: 'high-performance' }), PR = {};
function setup() { for (const k in PR) delete PR[k]; gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); }
function world(id, set) {
  if (!gl || gl.isContextLost()) return;
  let p = PR[id];
  if (!p) {
    const mk = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) console.error(id, gl.getShaderInfoLog(o)); return o; }, pr = gl.createProgram();
    gl.attachShader(pr, mk(gl.VERTEX_SHADER, 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}')); gl.attachShader(pr, mk(gl.FRAGMENT_SHADER, LIB + WORLDS[id].s)); gl.bindAttribLocation(pr, 0, 'a'); gl.linkProgram(pr);
    p = PR[id] = { pr, u: Object.fromEntries(['uRes', 'uS', ...WORLDS[id].u].map((k) => [k, gl.getUniformLocation(pr, k)])) };
  }
  gl.viewport(0, 0, cv.width, cv.height); gl.useProgram(p.pr); gl.uniform2f(p.u.uRes, cv.width, cv.height); gl.uniform1f(p.u.uS, 12 + T); set(p.u); gl.drawArrays(gl.TRIANGLES, 0, 3);
}
const fx = $('#fx').getContext('2d');
function comet(a, b, k, col, bend = -120) {   // ניצוץ שעף מהשחקן אל היעד
  if (k <= 0 || k >= 1) return; const at = (q) => { const e = q * q * (3 - 2 * q); return [mix(a[0], b[0], e), mix(a[1], b[1], e) + Math.sin(q * Math.PI) * bend]; };
  for (let i = 0; i < 22; i++) { const q = k - i * .016; if (q < 0) break; const [x, y] = at(q); fx.globalAlpha = (1 - i / 22) * .8; fx.fillStyle = i < 3 ? '#fff6dc' : col; fx.beginPath(); fx.arc(x, y, 13 * (1 - i / 24), 0, 7); fx.fill(); } fx.globalAlpha = 1;
}
function burst(x, y, k, col, n = 26, R = 190) { if (k <= 0 || k >= 1) return; fx.fillStyle = col; for (let i = 0; i < n; i++) { const a = rnd(i + 1) * 6.283, d = R * (.35 + .65 * rnd(i + 50)) * (1 - (1 - k) ** 3); fx.globalAlpha = (1 - k) ** 1.4; fx.beginPath(); fx.arc(x + Math.cos(a) * d, y + Math.sin(a) * d + 90 * k * k, 7 * (1 - k * .6) * (.5 + rnd(i + 90)), 0, 7); fx.fill(); } fx.globalAlpha = 1; }
function rise(t, n, x0, x1, y0, h, col, sz = 5) { fx.fillStyle = col; for (let i = 0; i < n; i++) { const k = (t * (.12 + .16 * rnd(i)) + rnd(i + 20)) % 1; fx.globalAlpha = Math.sin(k * Math.PI) * .85; fx.beginPath(); fx.arc(mix(x0, x1, rnd(i + 40)) + Math.sin(t * 1.3 + i * 2) * 26, y0 - h * k, sz * (.35 + rnd(i + 70)), 0, 7); fx.fill(); } fx.globalAlpha = 1; }

// ---------- השאלה ----------
function ask(t, s) {
  const over = t > CLOSE, sp = P.filter((p) => answeredAt(p.i) <= t).length, left = clamp(15 - (t - OPEN) * RATE, 0, 15), gone = st(22.4, 23.4, t), go = st(CLOSE + .5, CLOSE + 1.3, t);
  html($('.cnt', s.el), t < CLOSE + .4 ? `ענו <b class="big">${sp}</b> מתוך 10` : 'חשיפה'); ring(s.el, t < OPEN ? 1 : left / 15, t < CLOSE + 9 && t > CLOSE ? '0' : t > CLOSE ? '' : String(Math.ceil(left)));
  html($('.lf', s.el), `נשארו <b>${gone > .5 ? 8 : 10}</b>, עוד <b>${t > 19.6 ? 3 : 4}</b> שאלות עד הבום`); burn(s.el, mix(.04, .2, st(19.2, 21, t)), t > 20.6 ? 1 : 0);
  const q = $('.q', s.el); op(q, st(.2, .9, t)); q.style.transform = `translateY(${mix(-40, 0, back(.2, 1, t))}px)`;
  const K = [], M = [];
  s.el.querySelectorAll('.key').forEach((e, k) => {
    const a = .9 + k * .22, on = back(a, a + .8, t), rv = st(SHOW[k], SHOW[k] + 1.1, t), H = OPT[k][2], y = KY + mix(420, 0, on), pr = OPT[k][2] === 100 ? Math.max(0, Math.sin(clamp((t - SHOW[0]) / .5) * Math.PI)) : 0;
    const tap = pr;
    K.push(KX[k], y, KW, KH); M.push(H / 100, rv, tap, clamp(on)); e.style.transform = `translate(${KX[k]}px,${y + tap * 14}px)`; op(e, st(a, a + .3, t));
    e.className = 'key' + (rv > .45 ? (H > 15 ? ' hot' : ' ice') : ''); const w = $('.w', e); html(w, `${band(H)[1]} ${H}%`); op(w, st(SHOW[k] + .5, SHOW[k] + .9, t));
  });
  world('ask', (u) => { gl.uniform4fv(u.uK, K); gl.uniform4fv(u.uM, M); gl.uniform1f(u.uL, 1); });
  P.forEach((p) => {
    const o = s.pl[p.i], at = answeredAt(p.i), x0 = 1770 - p.i * 180, hop = Math.sin(clamp((t - at) / .5) * Math.PI) * 46, inn = back(1.6 + p.i * .07, 2.2 + p.i * .07, t), a = ANS[p.i], rv = SHOW[a[0]] + .8, bad = a[2] < 500, fz = bad ? st(20.4, 21.2, t) : 0, dn = bad ? st(22.2, 23.6, t) : 0;
    const arc = Math.sin(go * Math.PI) * 60; put(o, mix(x0, SEAT[p.i][0], go), mix(mix(1200, 846, inn), SEAT[p.i][1], go) - hop - arc + dn * 460, mix(1, .9, go), 1 - dn);
    o.ok.style.transform = `scale(${t < CLOSE + .5 ? back(at, at + .35, t) * (t >= at ? 1 : 0) : 1 - go})`; o.e.classList.toggle('lit', a[0] === 0 && t > SHOW[0] + .4); op(o.ice, fz);
    const pts = Math.round(a[2] * st(rv, rv + .8, t)).toLocaleString('en-US'); html(o.nm, go < .5 ? p.name.replace(/ (\S)\S*$/, ' $1׳') : p.first + (t > rv ? `<i>${pts}</i><small>${a[1].toFixed(1)} שניות</small>` : ''));
  });
  op($('.hint', s.el), st(OPEN - .4, OPEN, t) * (1 - st(CLOSE, CLOSE + .3, t))); const out = $('.out', s.el); op(out, st(21, 21.5, t)); out.style.transform = `scale(${mix(.8, 1, back(21, 21.6, t))})`;
  if (t > SHOW[0]) rise(t, 34, KX[0] - 240, KX[0] + 240, 640, 620, '#ffb347');
  burst(KX[0], KY, (t - SHOW[0] - .2) / 1.4, '#ffc45c', 46, 420); if (t > 13.9) rise(t * -.5 + 90, 14, KX[3] - 200, KX[3] + 200, 620, -260, '#dff3ff', 4);
}

// ---------- אש נגד קרח ----------
function duel(t, s) {
  const f = best(FIRE, t), c = best(ICE, t), won = st(HIT + .5, HIT + 2.6, t); let shove = 0; TRY.forEach(([a, p]) => { shove += (FIRE.includes(p) ? -1 : 1) * .022 * Math.sin(clamp((t - a - .5) / .8) * Math.PI); });
  const F = mix(clamp(.5 + (c - f) * .0052 + shove, .37, .63), -.24, won);
  world('duel', (u) => { gl.uniform1f(u.uF, F); gl.uniform1f(u.uH, won); gl.uniform1f(u.uW, Math.sin(won * Math.PI)); });
  const done = TRY.filter((x) => t >= x[0] + .5), who = new Set(done.map((x) => x[1])).size;
  html($('.cnt', s.el), `ניחשו <b class="big">${who}</b> מתוך 8`); const sec = Math.max(0, Math.round(90 - (Math.min(t, HIT) - 1.5) * 2.4)); ring(s.el, clamp(sec / 90), String(Math.min(90, sec))); html($('.sf', s.el), t > HIT + 1.6 ? '1' : '0');
  const q = $('.q', s.el); op(q, st(.2, .9, t)); q.style.transform = `scale(${mix(1.25, 1, st(.2, 1, t))})`;
  html($('.sub', s.el), t > HIT + .5 ? 'פגיעה! האש לוקחת את הסבב' : 'המספר הסודי: 3 ספרות. מקישים שוב ושוב, עד שמישהו פוגע');
  [['.f', f, band], ['.c', c, cold]].forEach(([k, v, b]) => { const e = $('.side' + k, s.el); html($('p', e), v < 1 ? (k === '.f' ? 'מחפשים את החום' : 'מחפשים את הקור') : `הכי קרוב: ${v > 99.5 ? 'פגיעה' : b(v)[1]}, ${Math.round(v)}%`); $('.gauge i', e).style.transform = `scaleX(${v / 100})`; if (k === '.c') op(e, 1 - won * .75); });
  const dg = $('.digits', s.el); [...dg.children].forEach((e, i) => { const k = st(HIT + .5 + i * .22, HIT + 1 + i * .22, t); html(e, k > .5 ? '969'[i] : '?'); e.style.transform = `scaleY(${Math.abs(Math.cos(k * Math.PI)) || .01})`; }); dg.classList.toggle('won', t > HIT + 1);
  const rows = s.el.querySelectorAll('.row'); let pos = 0; TRY.forEach((x, i) => { pos += t >= x[0] + .5 ? st(x[0] + .5, x[0] + .9, t) : 0; }); rows.forEach((e, i) => { const d = pos - 1 - i, vis = i < pos + .001 ? clamp(d + 1) * (1 - clamp(d - 3)) : 0; op(e, vis); e.style.transform = `translateY(${d * 84}px) scale(${i === 13 ? 1 + .06 * Math.sin(clamp((t - HIT - .5) / .6) * Math.PI) : 1})`; });
  [...FIRE, ...ICE].forEach((i, j) => {
    const o = s.pl[i], fi = FIRE.includes(i), mine = TRY.filter((x) => x[1] === i && t >= x[0] + .5), l = mine.at(-1), pv = mine.at(-2), b = l && (fi ? band(l[2]) : cold(l[2])), inn = back(.6 + j * .08, 1.3 + j * .08, t), lunge = TRY.filter((x) => x[1] === i).reduce((a, x) => a + Math.sin(clamp((t - x[0]) / .5) * Math.PI), 0);
    const w = i === 8 ? won : 0; put(o, mix(fi ? 2150 : -230, SPOT[i][0], inn) + lunge * (fi ? -34 : 34), SPOT[i][1] + (fi ? 0 : won * 30), 1 + lunge * .1 + w * .12, fi ? 1 : 1 - won * .5); op(o.ice, 0); op(o.cr, i === 8 ? st(HIT + 1.4, HIT + 1.9, t) : 0); o.cr.style.transform = `translateY(${i === 8 ? mix(-90, 0, back(HIT + 1.4, HIT + 2, t)) : 0}px)`;
    o.e.classList.toggle('lit', i === 8 && t > HIT + .5); o.e.style.setProperty('--t', b ? b[2] : '#ddd'); html(o.nm, `${P[i].first}<br><small>${!l ? 'ממתינים' : l[2] === 100 ? 'פגיעה!' : b[1] + (pv ? (l[2] > pv[2] ? ', התקרבות' : ', התרחקות') : '')}</small>`);
  });
  TRY.forEach(([a, p]) => { const fi = FIRE.includes(p), X = F * 1920; comet(SPOT[p], [X, SPOT[p][1] - 40], (t - a) / .6, fi ? '#ff8a2a' : '#7fcaff'); burst(X, SPOT[p][1] - 40, (t - a - .55) / .9, fi ? '#ffb95c' : '#d7f1ff', 20, 150); });
  rise(t, 46, Math.max(0, F * 1920), 1920, 1080, 1000, '#ffb14a', 5); rise(-t * .7 + 90, 26, 0, Math.max(0, F * 1920 - 40), 1060, 1000, '#e6f6ff', 4);
}

// ---------- בום ----------
function boom(t, s) {
  const N = t - NOVA, live = N <= 0, done = GUESS.filter((x) => t >= x[0] + .55), hush = st(15.7, 16.6, t) * (1 - st(17.7, 17.9, t)); let hb = 0, pu = 0; GUESS.forEach(([a, , g]) => { hb = Math.max(hb, near(g) * st(a + .5, a + 1.1, t)); pu += Math.sin(clamp((t - a - .5) / .7) * Math.PI) * near(g) / 100; });
  const bt = .16 + .82 * (hb / 100) ** 2.6, sk = live ? st(16.6, NOVA, t) * 9 : 0, cx = 960 + Math.sin(t * 71) * sk, cy = 572 + Math.cos(t * 83) * sk, R = mix(0, mix(178, 214, bt), back(.3, 1.6, t)) * (1 + .03 * pu - .16 * st(17.3, NOVA, t)), win = st(2.7, 3.5, N);
  world('boom', (u) => { gl.uniform2f(u.uC, cx, cy); gl.uniform1f(u.uR, live ? Math.max(1, R) : 178); gl.uniform1f(u.uT, live ? bt : 1); gl.uniform1f(u.uN, Math.max(0, N)); gl.uniform1f(u.uD, win); gl.uniform1f(u.uP, clamp(pu * .6 + st(16.8, NOVA, t))); });
  html($('.cnt', s.el), `ניחושים <b class="big">${done.length}</b>`); const sec = Math.ceil(10 - ((Math.max(0, t - 3) * .8) % 10)); ring(s.el, live ? sec / 10 : 0, live ? String(sec) : ''); burn(s.el, mix(.8, 1, st(.5, 15, t)), 4);
  const fade = live ? 1 - hush * .55 : 0, q = $('.q', s.el); op(q, st(.2, .9, t) * fade); op($('.bar', s.el), live ? 1 : win);
  s.el.querySelectorAll('.lane').forEach((e, i) => { const my = done.filter((x) => x[1] === i), l = my.at(-1), pv = my.at(-2); e.style.transform = `translate(${LX[i]}px,${LY}px)`; op(e, st(.8 + i * .12, 1.4 + i * .12, t) * fade); let v = 0; GUESS.forEach(([a, k, g]) => { if (k === i) v = mix(v, near(g), st(a + .55, a + 1.2, t)); }); e._h = v; $('.tube i', e).style.transform = `scaleY(${.04 + .96 * v / 100})`; const g = $('.g', e); g.style.setProperty('--t', l ? band(near(l[2]))[2] : '#aaa'); html(g, l ? `${l[2]}<small>${band(near(l[2]))[1]}${pv ? (near(l[2]) > near(pv[2]) ? ', התחמם' : ', התקרר') : ''}</small>` : '<small>ממתינים</small>');
    const p = FIN[i], o = s.pl[p], y = LY + mix(170, -190, v / 100); op(o.ice, 0); html(o.nm, P[p].first);
    if (live) { put(o, LX[i], y, back(.8 + i * .12, 1.5 + i * .12, t), st(.8, 1.2, t) * (1 - hush * (i === 2 ? 0 : .6))); op(o.cr, 0); o.nm.style.opacity = 1; o.e.classList.remove('lit'); }
    else { const w = i === 2; put(o, w ? mix(LX[i], 960, st(1.9, 2.9, N)) : LX[i], w ? 560 : y, w ? mix(1, 2.2, back(2, 3, N)) : 1, w ? st(1.9, 2.3, N) : 0); o.nm.style.opacity = 0; op(o.cr, w ? st(3.2, 3.6, N) : 0); o.cr.style.transform = `translateY(${mix(-110, 0, back(3.2, 3.9, N))}px)`; o.e.classList.toggle('lit', w); }
  });
  const dg = $('.digits', s.el); op(dg, live ? st(1, 1.6, t) * fade : 0);
  const b = $('.bang', s.el); op(b, live ? 0 : st(.12, .3, N) * (1 - st(1.7, 2.2, N))); b.style.transform = `scale(${mix(.35, 1, back(.1, .7, N)) + clamp(N) * .1})`; b.style.visibility = live ? 'hidden' : '';
  const w = $('.win', s.el); op(w, win); w.style.transform = `translateY(${mix(50, 0, win)}px)`;
  GUESS.forEach(([a, i, g]) => { if (live) { comet([LX[i], LY + 60], [cx, cy], (t - a) / .7, band(near(g))[2], -150); burst(cx, cy, (t - a - .6) / 1, band(near(g))[2], 24, 330); } });
  if (N > 2.9) for (let i = 0; i < 130; i++) { const k = (N - 2.9) * (.13 + .1 * rnd(i)) + rnd(i + 9) * .25 - .2; if (k < 0 || k > 1) continue; fx.save(); fx.globalAlpha = 1 - st(.85, 1, k); fx.translate(rnd(i + 30) * 1920 + Math.sin(N * 1.6 + i) * 40, k * 1180 - 50); fx.rotate(N * (2 + 3 * rnd(i + 60)) + i); fx.scale(1, Math.cos(N * 5 + i)); fx.fillStyle = ['#ffd15c', '#ff7a2a', '#7fcaff', '#fff1cf', '#d8344a'][i % 5]; fx.fillRect(-9, -6, 18, 12); fx.restore(); }
}
const DRAW = { ask, duel, boom };

// ---------- ניגון ----------
let cur = 0, T = 0, on = true, last = 0, q = 1, avg = 16, test = false; const calm = matchMedia('(prefers-reduced-motion: reduce)').matches; if (calm) { on = false; T = 19.5; }
$('#tabs').innerHTML = SC.map((s, i) => `<button type="button" data-i="${i}">${s.tab}</button>`).join('');
const seek = $('#seek'), play = $('#play');
function go(i, t = 0) { cur = i; T = t; SC.forEach((s, k) => s.el.classList.toggle('on', k === i)); [...$('#tabs').children].forEach((b, k) => b.setAttribute('aria-pressed', k === i)); paint(); }
function paint() { const s = SC[cur]; fx.setTransform(1, 0, 0, 1, 0, 0); fx.clearRect(0, 0, 1920, 1080); DRAW[s.id](T, s); seek.value = T / s.dur * 1000; play.textContent = on ? 'השהיה' : 'ניגון'; }
function size() {
  const m = $('main'), w = m.clientWidth, h = m.clientHeight, k = Math.min(w / 1920, h / 1080); $('#fit').style.cssText = `width:${1920 * k}px;height:${1080 * k}px`; $('#stage').style.transform = `scale(${k})`;
  const f = Math.min(1, k * Math.min(devicePixelRatio || 1, 2) , 1600 / 1920) * q; cv.width = Math.round(1920 * f); cv.height = Math.round(1080 * f); $('#fx').width = 1920; $('#fx').height = 1080; paint();
}
function frame(now) { const dt = Math.min(100, now - last); last = now; if (test) return; requestAnimationFrame(frame); if (!on || document.hidden) return; avg += (dt - avg) * .05; if (avg > 32 && q > .45) { q *= .8; avg = 18; size(); } T += dt / 1000; if (T >= SC[cur].dur) return go((cur + 1) % SC.length); paint(); }
$('#tabs').onclick = (e) => { const b = e.target.closest('button'); if (b) { on = !calm; go(+b.dataset.i, calm ? 19.5 : 0); } };
const toggle = () => { on = !on; paint(); }; play.onclick = toggle; $('#stage').onclick = toggle;
seek.oninput = () => { on = false; T = seek.value / 1000 * SC[cur].dur; paint(); };
$('#full').onclick = () => { const r = document.documentElement; if (document.fullscreenElement) document.exitFullscreen(); else r.requestFullscreen?.().catch(() => {}); };
addEventListener('keydown', (e) => { if (e.key === ' ' && e.target.tagName !== 'BUTTON') { e.preventDefault(); toggle(); } });
addEventListener('resize', size); if (gl) { setup(); cv.addEventListener('webglcontextlost', (e) => e.preventDefault()); cv.addEventListener('webglcontextrestored', () => { setup(); paint(); }); }
go(0, T); size(); document.fonts.ready.then(paint); requestAnimationFrame(frame);
window.__worlds = { show(i, t) { test = true; on = false; go(i, t); } };
}
