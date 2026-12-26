{
// מסך המשחק: כל שחקן הוא כדור חי עם סמל משלו. הכללים מהמסך הקיים נשמרים: הגובה הוא החום, והקרח עולה רק בהדחה.
const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), mix = (a, b, k) => a + (b - a) * k;
const step = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };
const wob = (i, k) => Math.sin(i * 12.9898 + k * 78.233) * .5;
const txt = (el, v) => { if (el.textContent !== String(v)) el.textContent = v; };

// ---------- שחקנים (שמות לדוגמה), לפי א-ב כדי שיהיה קל למצוא ----------
const FIRST = 'אברהם אהרן אליהו אליעזר אלחנן אפרים אריה אשר בנימין ברוך גדליה גרשון דב דוד זאב זכריה זלמן חיים חנוך חנניה טוביה יהודה יהושע יוסף יחיאל יעקב יצחק ירמיה ישעיה ישראל לוי מאיר מיכאל מנחם מרדכי משה נחום נחמן נתן עזרא עקיבא פנחס צבי שאול שלמה שמואל שמעון שמחה'.split(' ');
// שורות החשיפה: כמה בשורה, גובה, ורמת החום (0 אש, 1 פושר, 2 קר, 3 קפוא)
const CROWD = {
  48: { rows: [[9, 206, 0], [9, 324, 0], [8, 442, 0], [10, 560, 1], [6, 678, 2], [6, 790, 3]], gap: 112, r: 32, ice: 618, out: 12, seat: [16, 98.8, 1541, 560, 122, 37], hall: [8, 98, 763, 92, 101], hallR: 31 },
  100: { rows: [[13, 202, 0], [13, 286, 0], [13, 370, 0], [13, 454, 0], [10, 538, 1], [10, 622, 1], [14, 706, 2], [14, 790, 3]], gap: 77, r: 25, ice: 660, out: 28, seat: [20, 78, 1541, 521, 77, 22], hall: [10, 79, 776, 72, 64], hallR: 19 },
};
let N, NAMES, who, mixOrder, RANK, ANSWER, L, dense, FINAL, FIRE, ICE, MP;
function people(n) {
  N = n; L = CROWD[n]; dense = n > 60;
  // שם שחוזר מקבל אות ראשונה של שם המשפחה, כדי שאיש לא יתבלבל
  const all = Array.from({ length: n }, (_, i) => { const f = FIRST[i % 48], twin = n > 48 && (i % 48) + 48 < n || i >= 48; return { f, n: twin ? `${f} ${'כלברפשגוהט'[(i * 3 + (i / 48 | 0) * 4) % 10]}.` : f }; }).sort((a, b) => a.n.localeCompare(b.n, 'he'));
  NAMES = all.map((p) => p.n); who = (f) => all.findIndex((p) => p.f === f);
  mixOrder = NAMES.map((_, i) => (i * 29 + 7) % N); RANK = NAMES.map((_, i) => (i * 31 + 11) % N); ANSWER = NAMES.map((_, i) => (i * 19 + 5) % N);
  FINAL = ['נתן', 'דוד', 'יוסף', 'שמעון', 'לוי'].map(who); MP = ['אברהם', 'שלמה', 'מאיר', 'צבי'].map(who);
  FIRE = ['משה', 'אהרן', 'דוד', 'יצחק', 'מאיר', 'שאול', 'ברוך', 'צבי'].map(who); ICE = ['יעקב', 'לוי', 'נחום', 'אריה', 'חיים', 'פנחס', 'זאב', 'שלמה'].map(who);
}
people(48);
function height(i) {
  let k = RANK[i], r = 0, a = 0; while (k >= a + L.rows[r][0]) a += L.rows[r++][0];
  const [n, y, band] = L.rows[r], gap = Math.min(L.gap, 1030 / (n - .001));
  return { x: 552 + (k - a - (n - 1) / 2) * gap, y, band, pts: [1200 - k * 3, 640 - (k - N * .54) * 5, 352 - (k - N * .74) * 5, 118 - (k - N * .86) * 5].map(Math.round)[band] };
}

// ---------- שאלת הבום ----------
const SECRET = 150, T0 = 5;
const GUESS = [[.4, 0, 40], [1.2, 2, 90], [2, 1, 20], [2.8, 4, 230], [3.7, 3, 110], [4.9, 0, 120], [6, 1, 70], [7, 2, 60], [8, 4, 190], [9, 3, 135], [10.2, 0, 144], [11.4, 1, 105], [12.4, 2, 125], [13.6, 0, 150]].map(([t, f, v]) => [t + T0, f, v]);
const heat = (g) => Math.max(0, 1 - Math.abs(g - SECRET) / SECRET), of = (f, s) => GUESS.filter((g) => g[1] === f && s > g[0]);
const boomY = (h) => (h >= 1 ? 150 : mix(715, 235, h * h));
const word = (h) => (h >= .9 ? 'רותח' : h >= .7 ? 'חם' : h >= .4 ? 'פושר' : h >= .15 ? 'קר' : 'קפוא');
$('#ghosts').innerHTML = GUESS.map((g) => `<span>${g[2]}</span>`).join('');

// ---------- אש נגד קרח ----------
// רגע, קבוצה, שחקן, חום הניחוש, המילה (בקרח הפוך), ומיקום הגבול אחרי הניחוש
const TG = [[1, 0, 0, .3, 'קר', 760], [1.9, 1, 1, .35, 'חם', 800], [2.8, 0, 2, .55, 'פושר', 720], [3.7, 1, 4, .6, 'פושר', 790], [4.6, 0, 5, .78, 'חם', 690], [5.6, 1, 0, .82, 'קר', 860], [6.5, 0, 7, .92, 'רותח', 730], [7.4, 1, 6, .8, 'קר', 760], [8.4, 0, 1, .85, 'חם', 740], [9.8, 1, 3, 1, 'פגיעה', 2300]];

// ---------- שדה מוקשים ----------
const TILES = ['ראובן', 'דן', 'יהודה', 'יוסף', 'לוי', 'גד', 'זבולון', 'אשר', 'יששכר'];
const TURNS = [[3.4, 0, 0, 1], [6.2, 4, 1, 1], [9, 3, 2, 0], [11.8, 6, 3, 1], [14.4, 8, 0, 1]];
const tile = (i) => ({ x: 860 - (i % 3) * 270, y: 178 + Math.floor(i / 3) * 184 });
$('#board').innerHTML = TILES.map((t, i) => `<b style="left:${tile(i).x}px;top:${tile(i).y}px"><small>${i + 1}</small>${t}</b>`).join('');

// ---------- הרגעים ----------
const hide = { a: 0 };
// w מחזיר את הכדורים הגדולים: האש, הקרח, וכמה חם באוויר
const SUN = { x: 560, y: -1290, r: 1400, t: 1, n: 5, g: 420 }, ICEB = { x: 560, y: 2430, r: 1600, t: 0, n: 5, g: 240 };
const FLD = { fire: SUN, ice: ICEB, air: .5 };
const WARM = { רותח: 1, חם: .75, פושר: .5, קר: .25, קפוא: 0 };   // הכדור תמיד תואם למילה שמתחתיו
const HEAT = [1, .5, .33, .06];
const S = [
  { id: 'lobby', name: 'לובי', dur: 13, where: 'שבע ברכות לזיוי ומוישי', left: () => '', w: (s) => ({ fire: { x: 420, y: 1330, r: 590, t: mix(.1, .62, clamp(s / 11)), n: 2.2, g: 300 }, air: .15 }),
    p: (i, s) => { const k = mixOrder[i], gap = 10.5 / N, at = .6 + k * gap, on = s > at, fresh = s < at + (k === N - 1 ? 1.6 : gap); const [n, px, x, y, py] = L.hall, sway = calm.matches ? 0 : Math.sin(clock * .8 + i * 2.1) * 3;
      return { x: on && !fresh ? x - (k % n) * px : 1470, y: on && !fresh ? y + Math.floor(k / n) * py + sway : 670, r: fresh ? 64 : L.hallR, t: fresh ? .5 : .12, a: on ? 1 : 0, born: { x: 1470, y: 670, r: 40 }, noname: fresh }; },
    ui: (s) => { const n = clamp(Math.floor((s - .6) / (10.5 / N)) + 1, 0, N), i = mixOrder.indexOf(n - 1); txt($('#joined'), n); txt($('#hname'), i < 0 ? 'מחכים לכם' : `ברוך הבא, ${NAMES[i]}`); } },
  { id: 'ask', name: 'שאלה', dur: 13, where: 'פרק 1, שאלה 1 מתוך 3', left: () => `נשארו ${N}, עוד 2 שאלות עד הבום`,
    w: (s) => ({ fire: { x: 176, y: 352, r: 112, t: mix(.1, .95, clamp(s / 11.5)) }, air: .6 * clamp(s / 11) }),
    p: (i, s) => { const at = 1.1 + ANSWER[i] * 9.84 / N, on = s > at, up = on && s < at + .22, [n, px, x, y, py, r] = L.seat; return { x: x - (i % n) * px, y: y + Math.floor(i / n) * py - (up ? (dense ? 4 : 16) : 0), r: up ? r * (dense ? 1.18 : 1.3) : r, bold: 1, t: on ? (s < at + .7 ? 1 : .64) : .05, l: on ? 1.1 : .5, ck: on ? 1 : 0, ev: on ? 'ok' : '' }; },
    ui: (s) => { txt($('#sec'), Math.max(0, Math.ceil(15 * (1 - s / 11.5)))); const n = clamp(Math.floor((s - 1.1) / (9.84 / N)) + 1, 0, N); txt($('#answered'), n === N ? 'כולם ענו' : `נקלטו ${n} מתוך ${N}`); } },
  { id: 'reveal', name: 'חשיפה', dur: 9, field: 1, where: 'פרק 1', left: () => `נשארו ${N}`, w: () => FLD,
    p: (i, s) => { const h = height(i), go = s > 1.6 + wob(i, 3) * .7 + (h.band ? 0 : .8); return { x: h.x, y: go ? h.y : 760 + wob(i, 1) * 90, r: L.r, plate: 1, t: go ? HEAT[h.band] : .64, tag: go && !dense ? h.pts.toLocaleString('en') : '', cold: h.band > 1, ev: go && !h.band ? 'ok' : '' }; },
    ui: (s) => { $$('#res li').forEach((li, i) => li.classList.toggle('hit', i === 1 && s > 1.4)); txt($('#rn'), s > 1.4 ? dense ? 'ככל שהתשובה קרובה יותר, הסמל שלך עולה גבוה יותר.' : 'ככל שהתשובה קרובה יותר, עולים גבוה יותר. מתחת לשם: הניקוד.' : 'והתשובה הנכונה היא...'); } },
  { id: 'ice', name: 'הדחה', dur: 9.5, field: 1, where: 'פרק 1', left: (s) => `נשארו ${s > 5.4 ? N - L.out : N}`,
    w: (s) => ({ ...FLD, ice: { ...ICEB, y: L.ice + 1612 + 212 * (1 - step(.8, 5.2, s)), a: .8 }, over: 1 }),
    p: (i, s) => { const h = height(i), f = h.band > 1 && s > (h.band === 3 ? 2.1 : 4.1); return { x: h.x, y: h.y + (f ? 8 : 0), r: L.r, plate: 1, t: f ? 0 : HEAT[h.band], l: f ? 1.25 : 1, tag: dense ? '' : h.pts.toLocaleString('en'), cold: h.band > 1, ev: f ? 'ice' : '' }; },
    ui: (s) => { txt($('#icet'), s > 5.4 ? `${L.out} קפאו` : 'הקרח עולה'); txt($('#icep'), s > 5.4 ? 'הם יוצאים מהפרק הזה, וחוזרים לשחק בפרק הבא. כל השאר ממשיכים.' : 'הנמוכים ביותר בשאלה הזאת קופאים ויוצאים מהפרק.'); } },
  { id: 'teams', name: 'אש נגד קרח', dur: 14.5, where: 'סבב 3 מתוך 3', left: (s) => (s > 9.8 ? 'האש 1, הקרח 2' : 'האש 1, הקרח 1'),
    w: (s) => { const g = TG.filter((k) => s > k[0]).pop(), e = g?.[3] === 1, x = g ? g[5] : 780; const lead = (x - 780) / 100;
      return e ? { fire: { x: 1750, y: 1330, r: 420, t: .8, n: 2.4, g: 340 }, ice: { x: 800, y: 560, r: 1250, t: 0, n: 3, g: 340, l: .5 }, air: 0, slow: 1 }
        : { fire: { x: 1440, y: 1310, r: 560 - lead * 90, t: 1, n: 2.4, g: 340 }, ice: { x: 160, y: 1310, r: 560 + lead * 90, t: 0, n: 2.4, g: 340 }, air: .4 }; },
    p: (i, s) => { const f = FIRE.indexOf(i), c = ICE.indexOf(i), k = f < 0 ? c : f; if (k < 0) return hide; const t = f < 0 ? 1 : 0, g = TG.filter((q) => q[1] === t && q[2] === k && s > q[0]).pop(), end = s > 9.8, just = g && s - g[0] < .5;
      return { x: (t ? 74 : 1220) + (3 - k % 4) * 102, y: 430 + Math.floor(k / 4) * 150, r: just ? 48 : g?.[3] === 1 ? 46 : 38, tag: g ? g[4] : end ? '' : 'טרם ענה', cold: t, t: end || !g ? 0 : WARM[g[4]] ?? 0, l: !g ? .45 : end ? (t ? 1.5 : .7) : 1.1, ck: g && !(end && !t) ? 1 : 0, pale: !g, ev: g ? g[4] + (t ? 'c' : '') : '', chill: t }; },
    ui: (s) => { const g = TG.filter((k) => s > k[0]).pop(), e = g?.[3] === 1; $$('#tsec b').forEach((b, i) => txt(b, e ? '969'[i] : '?')); $('#tsec').className = 'secret cold' + (e ? ' open' : '');
      txt($('#tn'), e ? 'אריה פגע בול. הקרח לוקח את הסבב.' : g ? `${NAMES[(g[1] ? ICE : FIRE)[g[2]]]} מקבוצת ${g[1] ? 'הקרח' : 'האש'}: ${g[4]}` : 'כל ניחוש קרוב דוחף את הגבול לצד השני.'); $('#thow').style.opacity = e ? 0 : 1; } },
  { id: 'mines', name: 'שדה מוקשים', dur: 16.5, field: 1, where: 'פרק 2, הגמר', left: (s) => (s > 9 ? 'שורדים 3' : 'שורדים 4'), w: () => ({ fire: { ...SUN, y: -1345 }, ice: { ...ICEB, y: 2492 }, air: .4 }),
    m: (i, s) => { const t = TURNS.find((k) => k[1] === i), on = t && s > t[0]; return { ...tile(i), r: on ? 88 : 80, t: on && t[3] ? .95 : 0, l: on ? (t[3] ? .95 : 1.5) : .4 }; },
    p: (i, s) => { const k = MP.indexOf(i); if (k < 0) return hide; const nx = TURNS.find((t) => s < t[0] + 1.5), mine = nx?.[2] === k, land = mine && s > nx[0] - .35, hit = mine && s > nx[0], out = k === 2 && s > 9, st = nx ? (TURNS[TURNS.indexOf(nx) - 1]?.[0] ?? -1.5) + 1.5 : 0;
      const t = land && tile(nx[1]); return { x: t ? t.x - 78 : 860 - k * 180, y: t ? t.y + 58 : 748, r: t ? 36 : mine ? 54 : 42, t: out ? 0 : mine ? .8 : .5, l: out ? .8 : 1, ring: mine && !land ? 1 - (s - st) / 6 : 0, noname: !!t, big: !t, dimName: out ? .7 : 1, sub: out ? 'קפא' : mine ? 'בוחר עכשיו' : '', cold: out, ev: hit ? (nx[3] ? 'ok' + nx[0] : 'ice') : '' }; },
    ui: (s) => { 
      const t = TURNS.filter((k) => s > k[0]).pop(), nx = TURNS.find((k) => s <= k[0]), fresh = t && s - t[0] < 1.5, n = NAMES[MP[(fresh ? t : nx || t)[2]]];
      txt($('#mn'), fresh ? (t[3] ? `${TILES[t[1]]}, נכון! ${n} ממשיך.` : `${TILES[t[1]]} הוא מוקש. ${n} קופא ויוצא.`) : nx ? `התור של ${n}. מקישים 1 עד 9, ותשובה שגויה היא מוקש.` : 'נשארה עוד תשובה נכונה אחת.');
      txt($('#mt'), `נמצאו ${TURNS.filter((k) => k[3] && s > k[0]).length} מתוך 5 נכונות`); } },
  { id: 'boom', name: 'שאלת הבום', dur: 20, field: 1, where: 'פרק 1, הגמר', left: () => '5 בגמר', w: () => FLD,
    p: (i, s) => { const f = FINAL.indexOf(i); if (f < 0) return hide; const G = of(f, s), g = G[G.length - 1], pv = G[G.length - 2], h = g ? heat(g[2]) : 0, up = pv ? h > heat(pv[2]) : null, st = g ? g[0] : T0 - .5;
      const demo = s < T0 - .8 && f === 0 ? step(1, 2, s) * (1 - step(2.9, 3.7, s)) : 0;
      return { x: 130 + f * 205, y: demo ? mix(735, 300, demo) : boomY(h) + (g ? 0 : 0), r: 60, big: 1, val: g ? g[2] : '', sub: g ? (h === 1 ? 'בול!' : up === null ? word(h) : up ? 'התחמם' : 'התקרר') : s > T0 - .8 ? 'ממתין לניחוש' : '', cold: g && (up === false || (up === null && h < .4)), t: g ? (h > .9 ? 1 : mix(.05, .78, h)) : mix(.06, .95, demo), ring: s > T0 - .5 && h < 1 ? 1 - (s - st) / 8 : 0, ev: g ? `${up === false ? 'dn' : 'up'}${g[0]}` : '', trail: 1 }; },
    ui: (s) => { const hit = s > GUESS[13][0]; $$('#bsec b').forEach((b, i) => txt(b, hit ? '150'[i] : '?')); $('#bsec').className = 'secret small' + (hit ? ' open' : '');
      const l = GUESS.filter((g) => s > g[0]).pop(); txt($('#bn'), hit ? 'נתן פגע בול!' : s < T0 - .8 ? 'מקישים ניחוש וסולמית. קרוב לתשובה? הסמל עולה אל האש. רחוק? הוא שוקע אל הקרח.' : l ? 'הטבעת סביב הסמל היא הזמן לניחוש הבא. מי שלא מקיש בזמן, יוצא.' : 'מתחילים. הראשון שפוגע בול, מנצח.');
      $$('#ghosts span').forEach((el, k) => { const g = GUESS[k], G = of(g[1], s), y = boomY(heat(g[2])), c = P[FINAL[g[1]]].c.y; el.style.opacity = !hit && G[G.length - 2] === g && (y < c - 85 || y > c + 200) ? .85 : 0; el.style.transform = `translate(${130 + g[1] * 205 + 40}px,${boomY(heat(g[2])) - 17}px)`; el.style.color = heat(g[2]) > .55 ? '#FFCB80' : '#A9DBFA'; });; } },
  { id: 'win', name: 'בום', dur: 11, where: '', left: () => '', w: (s) => (s < 2.9 && !calm.matches ? { fire: { x: 800, y: 440, r: 1300, t: 1, n: 1.6, b: .8 }, air: 1, fast: 1 } : { fire: { x: 800, y: 1400, r: 640, t: 1, n: 1.6 }, air: 1 }),
    p: (i, s) => (i === FINAL[0] && (s > 3.3 || calm.matches) ? { x: 800, y: 262, r: 132, t: 1, noname: 1, born: { x: 800, y: 262, r: 40 } } : hide),
    ui: (s) => { const e = calm.matches ? 0 : step(.45, .75, s) * (1 - step(2.7, 3.1, s)), w = calm.matches ? 1 : step(3.7, 4.5, s); $('#bang').style.cssText = `opacity:${e};transform:scale(${mix(.94, 1, e)})`; $('#winner').style.cssText = `opacity:${w};transform:translateY(${(1 - w) * 14}px)`; } },
];

// ---------- הסמלים ----------
const RC = 2 * Math.PI * 74, base = { x: 800, y: 450, r: 60, t: 0, l: 1, a: 1, b: 0, n: 1 };
let P = [];
function seats() {
  $('#players').innerHTML = NAMES.map((n, i) => `<div class="tk"><div class="pic"><svg class="tm" viewBox="0 0 160 160"><circle cx="80" cy="80" r="74"/><circle cx="80" cy="80" r="74" stroke-dasharray="${RC}"/></svg><svg class="ic" viewBox="0 0 256 256">${ICONS[(i * 7) % ICONS.length]}</svg></div><i class="ck"></i><div class="lb"></div></div>`).join('');
  P = $$('.tk').map((el, i) => ({ i, el, pic: el.querySelector('.pic'), ic: el.querySelector('.ic'), tm: el.querySelector('.tm'), arc: el.querySelector('.tm circle+circle'), ck: el.querySelector('.ck'), lb: el.querySelector('.lb'), c: { x: 1470, y: 670, r: 33, t: 0, l: 1, a: 0, ck: 0, d: 1, i: i * 1.37 + 1.7 }, v: { x: 0, y: 0, r: 0 }, ev: '', h: '' }));
}
seats();
// הכדורים הגדולים והלוח: נעים ברכות, בלי קפיץ
const big = [{ k: 'fire', c: null, i: 0 }, { k: 'ice', c: null, i: .4 }], board = TILES.map((_, i) => ({ c: null, i: i * 1.3 + 40 }));
function glide(o, g, e, instant) {
  const G = g ? { ...base, ...g } : null; if (G && !G.g) G.g = G.r;
  if (!o.c) { if (!G) return; o.c = { ...G, a: instant ? 1 : 0, i: o.i }; }
  if (!G) { o.c.a = instant ? 0 : mix(o.c.a, 0, 1 - (1 - e) ** 2.5); return; }
  if (instant || o.c.a < .02) Object.assign(o.c, G, { a: instant ? G.a : .02 });
  for (const k of ['x', 'y', 't', 'l', 'a', 'b', 'n']) o.c[k] = mix(o.c[k], G[k], e);
  for (const k of ['r', 'g']) o.c[k] = Math.exp(mix(Math.log(o.c[k]), Math.log(G[k]), e));   // קצב שינוי אחיד לעין
}

// ---------- גיצים ורסיסי קרח ----------
const fx = $('#fx'), g2 = fx.getContext('2d'); let bits = [];
function burst(x, y, n, ice, pow = 1) { if (!calm.matches) for (let k = 0; k < n && bits.length < 420; k++) { const a = Math.random() * 6.283, v = (60 + Math.random() * 230) * pow; bits.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - (ice ? 0 : 60), l: 0, m: .45 + Math.random() * .6, s: 1.2 + Math.random() * 2, ice }); } }
function drawBits(dt) {
  g2.setTransform(1, 0, 0, 1, 0, 0); g2.clearRect(0, 0, fx.width, fx.height); if (!bits.length) return;
  g2.setTransform(K * D, 0, 0, K * D, ox * D, oy * D); g2.lineCap = 'round';
  bits = bits.filter((b) => (b.l += dt) < b.m);
  for (const b of bits) { b.vy += (b.ice ? 620 : 130) * dt; const f = Math.exp(-dt * (b.ice ? 1.2 : 2.4)); b.vx *= f; b.vy *= f; b.x += b.vx * dt; b.y += b.vy * dt; const k = 1 - b.l / b.m;
    g2.strokeStyle = b.ice ? `rgba(205,235,252,${k * .9})` : `rgba(255,${120 + 110 * k | 0},${40 + 80 * k | 0},${k})`; g2.lineWidth = b.s; g2.beginPath(); g2.moveTo(b.x, b.y); g2.lineTo(b.x - b.vx * .035, b.y - b.vy * .035); g2.stroke(); }
}

// ---------- לולאה ----------
let cur = 0, s = 0, clock = 0, playing = !calm.matches, D = 1, K = 1, ox = 0, oy = 0, q = 1, slow = 0, prev = 0, air = 0, fresh = true;
function size() {
  const b = $('#screen').getBoundingClientRect(); K = Math.min(b.width / 1600, b.height / 900); ox = (b.width - 1600 * K) / 2; oy = (b.height - 900 * K) / 2;
  D = Math.min(devicePixelRatio || 1, 1.5, 1920 / b.width); World.size(b.width, b.height, D * q, ox, oy, K); fx.width = Math.round(b.width * D); fx.height = Math.round(b.height * D);
  $('#stage').style.transform = `translate(${ox}px,${oy}px) scale(${K})`;
}
const css = (el, k, v) => { if (el[k] !== v) { el[k] = v; el.style[k[0] === '_' ? k.slice(1) : k] = v; } };
function player(o, c, dt) {
  const g = c.p(o.i, s), C = o.c, snap = calm.matches, off = g.a === 0;
  if (!off && C.a < .02) { const b = g.born || g; Object.assign(C, { x: b.x, y: b.y, r: b.r ?? g.r, t: g.t || 0, l: g.l ?? 1, ck: 0 }); Object.assign(o.v, { x: 0, y: 0, r: 0 }); o.ev = g.ev || ''; }
  if (off) { C.a = snap ? 0 : mix(C.a, 0, 1 - Math.exp(-dt * 12)); }
  else {
    if (snap) Object.assign(C, { x: g.x, y: g.y, r: g.r, a: 1, t: g.t || 0, l: g.l ?? 1, ck: g.ck || 0, d: g.dimName ?? 1 });
    else {
      // קפיץ עם מעט חיים; צעדים קטנים כדי שיישאר יציב גם במחשב איטי
      for (let t = dt; t > 1e-4; t -= 1 / 120) { const h = Math.min(t, 1 / 120); for (const k of ['x', 'y', 'r']) { const w = k === 'r' ? 17 : 8.5; o.v[k] += (w * w * (g[k] - C[k]) - 2 * .82 * w * o.v[k]) * h; C[k] += o.v[k] * h; } }
      const e = 1 - Math.exp(-dt * 7); for (const [k, t] of [['a', 1], ['t', g.t || 0], ['l', g.l ?? 1], ['ck', g.ck || 0], ['d', g.dimName ?? 1]]) C[k] = mix(C[k], t, e);
    }
    if ((g.ev || '') !== o.ev) { o.ev = g.ev || ''; if (o.ev && !fresh) { const ice = /ice|dn|c$/.test(o.ev); burst(C.x, C.y, ice ? 14 : c.id === 'boom' ? 26 : 12, ice, C.r / 40); } }
    if (g.trail && Math.abs(o.v.y) > 90 && Math.random() < .8) burst(C.x + (Math.random() - .5) * C.r, C.y + C.r * .6 * Math.sign(-o.v.y), 1, o.v.y > 0, .25);
  }
  css(o.el, '_opacity', C.a < .01 ? '0' : C.a.toFixed(2)); css(o.el, '_visibility', C.a < .01 ? 'hidden' : 'visible'); if (C.a < .01) return;
  o.el.style.transform = `translate(${C.x.toFixed(1)}px,${C.y.toFixed(1)}px)`; o.pic.style.transform = `scale(${(C.r / 64).toFixed(3)})`;
  css(o.ic, '_opacity', (g.pale ? .6 : 1).toFixed(2)); css(o.ck, '_opacity', C.ck.toFixed(2));
  o.ck.style.transform = `translate(${(C.r * .74).toFixed(1)}px,${(-C.r * .74).toFixed(1)}px) scale(${((dense ? .72 : 1) * (.6 + .4 * C.ck)).toFixed(2)})`;
  css(o.tm, '_display', g.ring > 0 ? 'block' : 'none'); if (g.ring > 0) { o.arc.style.strokeDashoffset = RC * (1 - clamp(g.ring)); css(o.arc, '_stroke', g.ring < .3 ? '#FF6A3A' : '#FFB648'); }
  o.lb.style.transform = `translateY(${(C.r + (g.big ? 16 : 5)).toFixed(1)}px)`; css(o.lb, '_opacity', (g.noname || off ? 0 : C.d).toFixed(2));
  if (!off) { const t = g.tag || g.sub, h = `${NAMES[o.i]}${g.val !== undefined && g.val !== '' ? `<b>${g.val}</b>` : ''}${t ? `<small${g.cold ? ' class="c"' : ''}>${t}</small>` : ''}`; if (o.h !== h) o.lb.innerHTML = o.h = h; o.lb.className = `lb${g.big ? ' big' : ''}${g.plate ? ' plate' : ''}${g.bold && !dense ? ' bold' : ''}${dense && !g.big && !g.pale && !g.tag ? ' tiny' : ''}`; }
}
function frame(now) {
  const dt = Math.min(.05, (now - prev) / 1000 || .016); prev = now;
  slow = clamp(slow + (dt > .026 ? 1 : -1), 0, 40); if (slow === 40 && q > .4) { q *= .78; slow = 0; size(); }   // מחשב איטי: מורידים את רזולוציית הרקע בלבד
  if (!calm.matches) clock += dt;
  if (playing) { s += dt; if (s > S[cur].dur) go(cur + 1); }
  const c = S[cur], g = c.w(s), e = calm.matches ? 1 : 1 - Math.exp(-dt * (g.fast ? 8 : g.slow ? 2.2 : 3.4));
  big.forEach((o) => glide(o, g[o.k], e, calm.matches)); board.forEach((o, i) => glide(o, c.m && c.m(i, s), 1 - Math.exp(-dt * 6), calm.matches)); air = mix(air, g.air, calm.matches ? 1 : 1 - Math.exp(-dt * 1.5));
  P.forEach((o) => player(o, c, dt)); fresh = false;
  const front = P.map((o) => o.c), [F, I] = big.map((o) => o.c), tiles = board.map((o) => o.c);
  World.draw((g.over ? [F, ...front, I] : [F, I, ...tiles, ...front]).filter(Boolean), air, clock + 12);
  drawBits(dt); c.ui(s); txt($('#where'), c.where); txt($('#left'), c.left(s));
  requestAnimationFrame(frame);
}

// ---------- שליטה ----------
$('#tabs').innerHTML = S.map((c, i) => `<button data-i="${i}">${c.name}</button>`).join('');
function go(i) {
  cur = (i + S.length) % S.length; s = playing ? 0 : S[cur].dur * .8; fresh = true;
  $$('section').forEach((e) => e.classList.toggle('on', e.dataset.s === S[cur].id));
  const c = $('#screen').classList; c.toggle('over', S[cur].id === 'win'); c.toggle('field', !!S[cur].field); c.toggle('lobby', S[cur].id === 'lobby');
  $$('#tabs button').forEach((b, k) => b.toggleAttribute('aria-current', k === cur));
}
const toggle = () => { playing = !playing; $('#play').textContent = playing ? 'השהיה' : 'הפעלה'; };
$('#tabs').onclick = (e) => { const b = e.target.closest('button'); if (b) go(+b.dataset.i); };
$('#next').onclick = () => go(cur + 1); $('#prev').onclick = () => go(cur - 1); $('#play').onclick = toggle;
$('#crowd').onclick = () => { people(N === 48 ? 100 : 48); seats(); $('#crowd').textContent = N === 48 ? 'עם 100 שחקנים' : 'עם 48 שחקנים'; go(cur < 4 ? cur : 1); };
$('#full').onclick = () => { const f = document.fullscreenElement ? document.exitFullscreen() : $('#screen').requestFullscreen?.(); f?.catch?.(() => {}); };
addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft') go(cur + 1); else if (e.key === 'ArrowRight') go(cur - 1); else if (e.key === ' ' && e.target.tagName !== 'BUTTON') { e.preventDefault(); toggle(); } });
new ResizeObserver(size).observe($('#screen'));
if (!playing) $('#play').textContent = 'הפעלה';
size(); go(0); requestAnimationFrame(frame);
// לבדיקות בלבד
window.__game = { set: (i, t) => { playing = true; go(i); s = t; playing = false; }, scenes: S.map((c) => c.id) };
}
