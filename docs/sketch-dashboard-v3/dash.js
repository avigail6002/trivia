'use strict';
{
const $ = (i) => document.getElementById(i), $$ = (s) => [...document.querySelectorAll(s)];
// תמונה אחת של הווילון האמיתי לכל המסכים המוקטנים: אש, קרח, וחצי-חצי
const still = (front) => { const c = document.createElement('canvas'); c.style.cssText = 'position:fixed;inset:0 auto auto 0;width:800px;height:420px;visibility:hidden'; document.body.append(c); const k = Curtain(c, { px: () => 250, rem: () => 12 }); const url = k.shot({ front, dip: .15, cover: 0 }); k.stop(); c.remove(); return url; };
const STILL = [still(1.3), still(-.3), still(.5)];
// ---------- מדרגות החום של המשחק (heat.js) ----------
const BANDS = [[100, 'אש', '#FFB800'], [90, 'רותח', '#FF7A3A'], [70, 'חם', '#FF8A1F'], [40, 'פושר', '#F2C14E'], [15, 'קר', '#4FB3E8'], [0, 'קפוא', '#7FA8F0']];
const band = (p) => BANDS.find((b) => p >= b[0]);
const near = (v, a) => (v === a ? 100 : Math.min(99, Math.max(0, Math.round(100 * (1 - Math.abs(v - a) / a)))));

// ---------- משחקים מוכנים לדוגמה ----------
const ch = (q, o, a) => ({ k: 'אמריקאית', q, o, a }), nu = (q, a) => ({ k: 'שאלת מספר', q, a }), po = (q, o) => ({ k: 'סקר', q, o }), mi = (q, g, b) => ({ k: 'שדה מוקשים', q, g, tiles: [g[0], b[0], g[1], g[2], b[1], b[2], g[3], b[3], g[4]] }), wo = (q, w, l) => ({ k: 'ניחוש מילה', q: `הרמז: ${q}`, w, tiles: [...l] }), bo = (a) => ({ k: 'בום!', q: 'המערכת בחרה מספר סודי בן ארבע ספרות. מצאו אותו.', a });
const GAMES = [
  ['שבע ברכות', 'שמחה, משפחה ותנ״ך', [ch('כמה זקנים ישבו בשער כשבועז קנה את השדה?', [7, 10, 12, 70], 10), nu('בן כמה היה יצחק כשנשא את רבקה?', 40), po('מה הכי חשוב בסעודה טובה?', ['האוכל', 'השירה', 'דברי התורה', 'החברה']), mi('מי נמנה עם שבעת האושפיזין?', ['אברהם', 'משה', 'יצחק', 'דוד', 'אהרן'], ['נח', 'גדעון', 'שמואל', 'יהושע']), wo('יושבים, אוכלים ושרים בה', 'סעודה', 'מסרעולדבה'), bo(3816)]],
  ['בר מצווה', 'תורה, מצוות וחגים', [ch('כמה פרשיות יש בתפילין?', [3, 4, 5, 7], 4), nu('כמה שנים מלך דוד המלך?', 40), po('מה הכי מרגש בבר מצווה?', ['העלייה לתורה', 'הדרשה', 'הסעודה', 'המשפחה']), mi('אילו מהם חומשי תורה?', ['בראשית', 'שמות', 'ויקרא', 'במדבר', 'דברים'], ['משלי', 'יהושע', 'איוב', 'תהלים']), wo('קוראים בו בשבת בבוקר', 'חומש', 'רחלוקמתשב'.slice(0, 9)), bo(6130)]],
  ['מסיבת חנוכה', 'נרות, נסים ולביבות', [ch('כמה נרות מדליקים בכל ימי החנוכה, כולל השמש?', [36, 40, 44, 48], 44), nu('כמה נשיאים הקריבו בחנוכת המשכן?', 12), po('מה הכי טעים בחנוכה?', ['סופגנייה', 'לביבה', 'מטבעות שוקולד', 'הכול']), mi('מה קשור לחנוכה?', ['סביבון', 'נרות', 'שמן', 'לביבה', 'חנוכייה'], ['שופר', 'סוכה', 'מצה', 'לולב']), wo('הספיק ליום אחד ודלק שמונה', 'שמן', 'רשלמבןותק'), bo(2408)]],
  ['ערב משפחתי', 'לכל הגילאים, מקל ועד מאתגר', [ch('כמה שבטים היו לעם ישראל?', [7, 10, 12, 13], 12), nu('כמה שנים חי מתושלח?', 969), po('מה הכי טעים בסעודת שבת?', ['חמין', 'קוגל', 'דגים', 'סלטים']), mi('מה משבעת המינים?', ['חיטה', 'גפן', 'תאנה', 'רימון', 'זית'], ['תפוז', 'שקד', 'אגוז', 'אבטיח']), wo('הכי כיף לשחק איתה', 'משפחה', 'רמלשפבחוה'), bo(5920)]],
  ['כיתה וקבוצה', 'ידע כללי ותנ״ך', [ch('כמה ספרים יש בתנ״ך?', [18, 22, 24, 30], 24), nu('בן כמה היה משה רבנו בפטירתו?', 120), po('מה ההפסקה המושלמת?', ['כדור', 'שיחה עם חברים', 'אוכל', 'ספר טוב']), mi('מי מהם שפט את ישראל?', ['גדעון', 'שמשון', 'יפתח', 'אהוד', 'שמואל'], ['יונה', 'דוד', 'אליהו', 'דניאל']), wo('יש בו דפים וסיפורים', 'ספר', 'לסבמפוקרת'), bo(7241)]],
].map(([name, sub, items]) => ({ name, sub, items }));
const HOW = { 'אמריקאית': 'גם תשובה קרובה מקבלת נקודות.', 'שאלת מספר': 'מקישים מספר. ככל שקרוב יותר, חם יותר.', 'סקר': 'קודם מצביעים, ואז מעריכים כמה בחרו כמוכם.', 'שדה מוקשים': 'תשובה נכונה, ממשיכים. מוקש אחד, וקופאים.', 'ניחוש מילה': 'בונים את המילה מהאותיות שעל המסך, לפי הסדר.', 'בום!': 'שחקני הגמר מנחשים בתורות. הפוגע הראשון מנצח.' };
const DOTS = [['השאלה הראשונה', 'פתיחה', '#4FB3E8'], ['שאלת מספר', 'מספר', '#8FC3B4'], ['סקר', 'סקר', '#F2C14E'], ['שדה מוקשים', 'מוקשים', '#FFA93A'], ['ניחוש מילה', 'מילה', '#FF8A1F'], ['בום!', 'בום!', '#FF5A0A']];
const FINAL = [['שמעון ברגר', 9200], ['אהרן קליין', 7100], ['יעקב לוי', 5000], ['שמעון ברגר', 4400]];
const TOPICS = { 'תנ״ך': [['כמה פרקים יש בספר תהלים?', ['120', '150', '180'], 1], ['כמה ימים ירד הגשם במבול?', ['7', '30', '40'], 2], ['בן כמה היה אברהם בברית המילה?', ['99', '75', '120'], 0]], 'חגים': [['כמה ימים סופרים בספירת העומר?', ['40', '49', '50'], 1], ['כמה כוסות שותים בליל הסדר?', ['4', '3', '7'], 0], ['כמה מינים נוטלים בסוכות?', ['3', '7', '4'], 2]], 'ארץ ישראל': [['איזה נהר מחבר בין הכנרת לים המלח?', ['הירקון', 'הירדן', 'הקישון'], 1], ['לחופו של איזה ים שוכנת אילת?', ['ים סוף', 'ים המלח', 'הים התיכון'], 0], ['מהו המקום הנמוך ביותר ביבשה?', ['הכנרת', 'הערבה', 'חוף ים המלח'], 2]], 'בעלי חיים': [['כמה רגליים יש לעכביש?', ['6', '8', '10'], 1], ['איזה עוף יודע לעוף לאחור?', ['קוליברי', 'נשר', 'דוכיפת'], 0], ['מהו בעל החיים הגבוה ביותר?', ['פיל', 'גמל', 'ג׳ירפה'], 2]] };

// מסכי משחק מצוירים, מוקטנים
const tx = (x, y, s, t, f = '#fff6ea', w = 700) => `<text x="${x}" y="${y}" font-size="${s}" fill="${f}" font-weight="${w}" text-anchor="middle" font-family="Assistant,Arial">${t}</text>`;
const MINI = {
  opts: () => tx(160, 74, 19, 'כמה שבטים היו לעם ישראל?') + [['12', '#FFB800', 130], ['10', '#FF8A1F', 104], ['13', '#FF8A1F', 118], ['7', '#F2C14E', 74]].map(([t, c, l], i) => { const x = i % 2 ? 22 : 166, y = 94 + (i / 2 | 0) * 44; return `<rect x="${x}" y="${y}" width="132" height="36" rx="8" fill="#223553"/><rect x="${x + 132 - l}" y="${y + 32}" width="${l}" height="4" fill="${c}"/>${tx(x + 66, y + 23, 17, t)}`; }).join(''),
  mines: () => ['חיטה', 'תפוז', 'גפן', 'תאנה', 'שקד', 'אגוז', 'רימון', 'אבטיח', 'זית'].map((t, i) => { const k = [1, 0, 1, 0, 2, 0, 1, 0, 0][i], x = 214 - i % 3 * 96, y = 58 + (i / 3 | 0) * 42; return `<rect x="${x}" y="${y}" width="88" height="35" rx="8" fill="${['#223553', '#FFB23A', '#A9DBF7'][k]}"/>${tx(x + 44, y + 23, 16, t, k ? '#1d1a22' : '#fff')}`; }).join(''),
  boom: () => [3, 8, 1, 6].map((n, i) => `<rect x="${62 + i * 51}" y="66" width="44" height="54" rx="8" fill="#FFC454"/>${tx(84 + i * 51, 104, 33, n, '#2b1100', 800)}`).join('') + tx(160, 160, 26, 'בום!', '#FFD98A', 800),
  lobby: () => tx(160, 92, 21, 'שבע ברכות למשפחת כהן') + tx(160, 146, 40, '5050', '#FFC454', 800),
  win: () => [['2', 46, 62, '#CFE0EC'], ['1', 123, 92, '#FFC454'], ['3', 200, 44, '#E9A467']].map(([t, x, h, c]) => `<rect x="${x}" y="${190 - h}" width="74" height="${h}" rx="6" fill="${c}"/>${tx(x + 37, 190 - h + 32, 26, t, '#2b1100', 800)}`).join(''),
};
const mini = (k, warm, cold) => `<svg class="mini" viewBox="0 0 320 190" aria-hidden="true"><rect width="320" height="190" fill="${warm ? '#3a140b' : '#14233a'}"/><image href="${STILL[warm ? 0 : cold ? 1 : 2]}" width="320" height="168" y="-28" style="mix-blend-mode:screen"/>${MINI[k]()}</svg>`;
const podium = (tag) => `<div class="podium">${tag ? `<span class="tag">${tag}</span>` : ''}<img class="fl" src="${STILL[0]}" alt=""><div class="pod"><div>שמעון ברגר<span>11,930</span><i style="--v:9vh;--a:#E4EFF6;--z:#8FB2C8">2</i></div><div>יעקב לוי<span>12,480</span><i style="--v:15vh;--a:#FFE08A;--z:#F59A23">1</i></div><div>אהרן קליין<span>11,215</span><i style="--v:6vh;--a:#F3BF8B;--z:#B9672C">3</i></div></div></div>`;

// ---------- מצב ----------
let who = 'new', game = 0, at = 0, topic = 'תנ״ך', rq = 0, typed = '', found = 0, tm, run = 0, sweep = null; const added = new Set();
const fire = Curtain($('fire'), { px: (W) => (W < 700 ? 190 : 270) });
const say = (t) => { $('toast').textContent = t; $('toast').classList.add('on'); clearTimeout(tm); tm = setTimeout(() => $('toast').classList.remove('on'), 3000); };
const link = (t, to) => `<button class="t" data-to="${to || t}">${t}</button>`, wait = (ms) => new Promise((r) => setTimeout(r, ms));

function pitch() {
  const el = $('pitch'); el.className = 'pitch ' + who;
  el.innerHTML = who === 'new'
    ? `<h1>שלום ישראל, מה חוגגים?</h1><p class="lead">האורחים מתקשרים, עונים במקשים, והתוצאות עולות על המסך המשותף.</p><div class="occ" role="group" aria-label="בחירת אירוע">${GAMES.map((g, i) => `<button data-g="${i}">${g.name}<small>${g.sub}</small></button>`).join('')}</div><div class="act"><button class="b" data-take id="take"></button>${link('לבנות משחק מאפס', 'משחק חדש')}<p class="note">הבנייה בחינם. כשמוכנים לשחק, פונים אלינו ומקבלים קוד הפעלה במחיר סמלי. ${link('למחירים', 'דף המחירים')} <button class="t" data-coupon>יש לי קופון</button></p></div>`
    : `<h1>שבע ברכות למשפחת כהן</h1><p class="lead">שלום ישראל, המשחק שלכם מוכן: שש שאלות, והאחרונה היא הבום. פתוח לעד 80 משתתפים.</p><div class="act"><button class="b" data-to="לוח המנחה">לפתיחת הערב</button><button class="b sec" data-invite>העתקת הזמנה</button></div><div class="act">${link('עריכת השאלות', 'עריכת המשחק')}${link('מסך ההקרנה', 'מסך ההקרנה בחלון חדש')}</div>`;
}
function dots() {
  const L = [...(who === 'back' ? [['מסך הכניסה', 'כניסה', '#8FB8FF', -1]] : []), ...DOTS.map((d, i) => [...d, i])], Y = (x) => 92 - 84 * (x ** 1.25);
  $('dots').innerHTML = L.map(([n, s, c, i], k) => { const x = k / (L.length - 1); return `<button data-d="${i}" style="right:${7 + x * 86}%;top:${Y(x) * .96 - 9}px;--c:${c}"><span class="lg">${n}</span><span class="sh">${s}</span></button>`; }).join('');
  let p = ''; for (let k = 0; k <= 20; k++) p += `${k ? 'L' : 'M'}${1000 - k * 50} ${Y(k / 20).toFixed(1)}`; document.querySelector('#curve path').setAttribute('d', p);
}
const next = () => { const t = $('res'); if (t.querySelector('.nx')) return; t.insertAdjacentHTML('beforeend', '<button class="b nx" data-next>לשאלה הבאה</button>'); };
function screen() {
  run++; sweep?.stop(); sweep = null; typed = ''; found = 0; const s = $('scr'), it = at < 0 ? null : GAMES[game].items[at], boom = it?.k === 'בום!';
  s.className = 'scr' + (boom ? ' boom' : ''); s.style.removeProperty('--c');
  $('under').textContent = at < 0 ? 'כך ייראה המסך כשהאורחים נכנסים. אפשר לנסות כל שאלה במסלול.' : who === 'new' ? `טעימה מהמשחק ״${GAMES[game].name}״. אפשר לענות ממש כאן.` : 'כך תיראה השאלה על המסך. אפשר לענות ממש כאן.';
  if (!it) s.innerHTML = '<div class="lobby"><h2>שבע ברכות למשפחת כהן</h2><dl><div><dt>מספר הטלפון</dt><dd dir="ltr">077-2223344</dd></div><div><dt>קוד המשחק</dt><dd>5050</dd></div></dl></div>';
  else {
    const res = (t) => `<div class="res" id="res"><p class="say" id="say" role="status">${t || ''}</p></div>`;
    s.innerHTML = `<p class="kind">${it.k}<span>שאלה ${at + 1} מתוך 6</span></p><h2>${boom ? 'מצאו את המספר הסודי' : it.q}</h2><p class="how">${HOW[it.k]}</p>` + (boom
      ? `<div class="secret" id="secret" aria-hidden="true"><b>?</b><b>?</b><b>?</b><b>?</b></div><p class="turn" id="turn" role="status"></p><form class="gs" id="gs"><input id="gv" inputmode="numeric" maxlength="4" autocomplete="off" aria-label="ארבע ספרות" placeholder="ארבע ספרות"><button class="b sec">ניחוש</button><button type="button" class="b" data-final>לראות את הגמר</button></form>`
      : it.tiles ? `<div class="tiles">${it.tiles.map((t, i) => `<button data-tile="${i}">${t}</button>`).join('')}</div>${res(it.w ? `${it.w.length} אותיות` : '')}`
      : it.o ? `<div class="opts">${it.o.map((o, i) => `<button data-o="${i}"><em>${i + 1}</em>${o}</button>`).join('')}</div>${res()}`
      : `<div class="gauge" style="--p:0%"><i></i></div><form class="gs" id="gs"><input id="gv" inputmode="numeric" maxlength="4" autocomplete="off" aria-label="הניחוש שלכם" placeholder="הניחוש שלכם"><button class="b">ניחוש</button></form>${res()}`);
  }
  $$('#dots button').forEach((d) => d.setAttribute('aria-pressed', +d.dataset.d === at)); $$('[data-g]').forEach((d, i) => d.setAttribute('aria-pressed', i === game));
  if ($('take')) $('take').textContent = `להתחיל עם ״${GAMES[game].name}״`;
  fire.set({ front: at < 0 ? .62 : .62 + at * .12 });
}
const lock = () => $$('[data-tile],[data-o]').forEach((b) => { b.disabled = true; });
const told = (p, t) => { const b = band(p); $('say').innerHTML = `<b style="--c:${b[2]}">${b[1]}.</b> ${t}`; };
// תור אחד בגמר: הספרות מתחלפות, והמסך נצבע לפי החום
function guess(name, v, a) { const p = near(v, a), b = band(p); [...$('secret').children].forEach((d, i) => { d.textContent = String(v).padStart(4, '0')[i]; }); $('scr').style.setProperty('--c', b[2]); $('turn').innerHTML = `${name}: <b style="--c:${b[2]}">${b[1]}</b>`; return p; }
async function boom(name, v) {
  const id = run, s = $('scr'); guess(name, v, v); $('gs')?.remove(); await wait(CALM ? 0 : 500); if (id !== run) return;
  s.insertAdjacentHTML('beforeend', `<canvas id="sweep" aria-hidden="true"></canvas><div class="hit" id="hit"><strong>בום!</strong><p>${name === 'אתם' ? 'פגעתם ראשונים' : `${name} פגע ראשון`} במספר ${v}</p>${who === 'new' ? '<button class="b" data-take>להתחיל עם המשחק הזה</button>' : '<button class="b" data-to="לוח המנחה">לפתיחת הערב</button>'}<button class="t" data-d="0">לשחק שוב מההתחלה</button></div>`);
  sweep = Curtain($('sweep'), { px: (W, H) => H * .55, rem: (W) => W / 74 }); sweep.set({ front: 1.3, dip: .7, cover: CALM ? 0 : 1 }); $('sweep').style.opacity = 1;
  // מחכים שהווילון באמת יכסה את המסך, גם במכשיר איטי
  for (let n = 0; n < 40 && !CALM && sweep.cover < .96; n++) { await wait(80); if (id !== run) return; }
  await wait(CALM ? 0 : 260); if (id !== run) return; $('hit').style.opacity = 1; sweep.set({ cover: 0 }); fire.set({ front: 1.3 });
}
async function final() {
  const id = run, a = GAMES[game].items[at].a, k = [1.95, 1.55, 1.24, .91]; $('gs').remove();
  for (let i = 0; i < 4; i++) { guess(FINAL[i][0], Math.round(a * k[i] / 100) * 100, a); await wait(CALM ? 700 : 1150); if (id !== run) return; }
  boom('יעקב לוי', a);
}
function riddle() {
  const [q, o, a] = TOPICS[topic][rq], id = topic + rq, on = added.has(id); void a;
  $('rid').innerHTML = `<h3>${q}</h3><div class="pick">${o.map((t, i) => `<button data-r="${i}">${t}</button>`).join('')}</div><div class="res"><p id="rs" role="status"></p><button class="b dark" data-add="${id}" ${on ? 'disabled' : ''}>${on ? 'נשמרה בשאלות שלי' : 'לשמור לשאלות שלי'}</button><button class="t" data-rn>חידה אחרת</button></div>`;
  $$('[data-topic]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.topic === topic));
}
function body() {
  const ideas = `<section class="ice"><div class="w rid"><h2>חידה קטנה בינתיים?</h2><p>מצאתם שאלה יפה? שומרים אותה ומשבצים במשחק.</p><div class="tabs">${Object.keys(TOPICS).map((t) => `<button data-topic="${t}">${t}</button>`).join('')}</div><div id="rid"></div>${link('לכל רשימות הרעיונות', 'רשימות רעיונות')}</div></section>`;
  const reads = `<section><div class="w"><h2>רעיונות לערב מוצלח</h2><div class="reads">${[['opts', 'איך כותבים שאלות שכולם נהנים מהן', 'הדרך לשאלה שגם הסבא וגם הנכד ירצו לענות עליה.'], ['boom', 'טריוויה לשבע ברכות', 'המדריך המלא, מהשאלה הראשונה ועד הבום.', 1], ['mines', '40 שאלות עם תשובות', 'מוכנות למשחק משפחתי, עם כל התשובות.']].map(([m, h, p, w]) => `<button data-to="המאמר בבלוג">${mini(m, w)}${h}<small>${p}</small></button>`).join('')}</div></div></section>`;
  $('main').innerHTML = who === 'new'
    ? `<section><div class="w eve">${podium('דוגמה')}<div><h2>ככה נגמר ערב טוב</h2><ol class="steps"><li style="--c:#2F7FC4"><div><h3>בוחרים ומשנים</h3><p>לוקחים משחק מוכן ומוסיפים שאלות על המשפחה.</p></div></li><li style="--c:#FFB938;--k:#2b1100"><div><h3>פותחים את המסך</h3><p>מחשב ומקרן מול כולם, וקוד אחד לכל המשתתפים.</p></div></li><li style="--c:#D9480F"><div><h3>משחקים עד הבום</h3><p>הניקוד מתעדכן אחרי כל שאלה, ובסוף יש מנצח.</p></div></li></ol></div></div></section>${ideas}${reads}`
    : `<section><div class="w"><div class="head"><h2>המשחקים שלי</h2><button class="b" data-to="משחק חדש">משחק חדש</button></div><ul class="games">${[['lobby', 'שבע ברכות למשפחת כהן', 'מוכן, 6 שאלות', 'ללוח המנחה', '#B23A00', 1], ['opts', 'ערב חנוכה בישיבה', 'טיוטה, 12 שאלות', 'להמשך עריכה', '#1F6AA8', 0, 1], ['win', 'מסיבת סיום מסכת', 'הסתיים, 34 משתתפים', 'לתוצאות', '#2C6E49', 1]].map(([m, h, p, a, c, w, z]) => `<li style="--c:${c}">${mini(m, w, z)}<h3>${h}</h3><p>${p}</p>${link(a, `${a}: ${h}`)}</li>`).join('')}</ul></div></section>
      <section style="padding-top:0"><div class="w eve">${podium()}<div><h2>הערב הקודם: מסיבת סיום מסכת</h2><p>34 משתתפים שיחקו, ויעקב לוי לקח את המקום הראשון.</p><ol class="win" start="4"><li>4. מנחם וייס<span>10,860</span></li><li>5. דוד פרידמן<span>10,470</span></li><li>6. נתן רוזן<span>9,940</span></li></ol><div class="act">${link('לתוצאות המלאות', 'יומן ותוצאות')}${link('לשחק את המשחק שוב', 'איפוס המשחק לריצה חדשה')}</div></div></div></section>${ideas}${reads}`;
  riddle();
}
function show(w) { who = w; game = 0; at = w === 'new' ? 0 : -1; $$('[data-s]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.s === w)); pitch(); dots(); screen(); body(); }

document.addEventListener('click', (e) => {
  const x = e.target.closest('button,nav a'); if (!x) return; const d = x.dataset, it = at < 0 ? null : GAMES[game].items[at];
  if (x.closest('nav')) { e.preventDefault(); say(`באתר זה יפתח: ${x.textContent}`); }
  if (x.id === 'menu') x.setAttribute('aria-expanded', $('nav').classList.toggle('on'));
  if (d.s) { show(d.s); history.replaceState(null, '', '#' + d.s); }
  if (d.g) { game = +d.g; at = 0; screen(); x.scrollIntoView({ block: 'nearest', inline: 'center', behavior: CALM ? 'auto' : 'smooth' }); }
  if (d.d) { at = +d.d; screen(); }
  if ('next' in d) { at++; screen(); }
  if ('final' in d) final();
  if ('take' in d) say(`באתר, ״${GAMES[game].name}״ יתווסף למשחקים שלכם וייפתח לעריכה`);
  if ('coupon' in d && !$('cf')) { x.closest('.act').insertAdjacentHTML('beforeend', '<form class="code" id="cf"><input id="cp" aria-label="קוד קופון" placeholder="קוד קופון" autocomplete="off"><button class="b">הפעלה</button></form>'); $('cp').focus(); }
  if ('invite' in d) { const t = 'מוזמנים לשבע ברכות למשפחת כהן! מתקשרים ל-077-2223344 ומקישים 5050.'; (navigator.clipboard?.writeText(t) || Promise.reject()).then(() => say('ההזמנה הועתקה, עם המספר והקוד'), () => say(t)); }
  if (d.to) say(`באתר זה יפתח: ${d.to}`);
  if (d.o) {
    lock();
    if (it.a) { x.classList.add('mine'); it.o.forEach((o, i) => { const p = near(o, it.a), b = band(p), el = $$('[data-o]')[i]; el.style.setProperty('--c', b[2]); el.insertAdjacentHTML('beforeend', `<i>${b[1]}</i><u style="--p:0%"></u>`); requestAnimationFrame(() => requestAnimationFrame(() => el.lastChild.style.setProperty('--p', p + '%'))); }); const p = near(it.o[+d.o], it.a); told(p, p === 100 ? 'בול! הניקוד המלא.' : p < 40 ? `רחוק הפעם. התשובה: ${it.a}` : `קרוב! התשובה: ${it.a}`); }
    else { x.classList.add('hot'); $('say').textContent = 'בסקר אין טעות. עכשיו מעריכים כמה בחרו כמוכם.'; }
    next();
  }
  if (d.tile) {
    const t = it.tiles[+d.tile]; x.disabled = true;
    if (it.w) {
      if (it.w[typed.length] === t) { typed += t; x.className = 'hot'; const ok = typed === it.w; $('say').textContent = ok ? `${it.w}. נכון, מצאתם!` : typed; if (ok) { lock(); next(); } }
      else { typed = ''; $('say').textContent = 'קר. מתחילים את המילה מההתחלה.'; $$('[data-tile]').forEach((b) => { b.className = ''; b.disabled = false; }); next(); }
    } else {
      const ok = it.g.includes(t); x.className = ok ? 'hot' : 'cold'; if (ok) found++;
      if (!ok || found === it.g.length) lock(); $('say').textContent = !ok ? `מוקש! ${t} לא ברשימה, וקפאתם.` : found === it.g.length ? 'כל הכבוד, מצאתם את כל התשובות!' : `נכון! נמצאו ${found} מתוך ${it.g.length}.`; next();
    }
  }
  if (d.topic) { topic = d.topic; rq = 0; riddle(); }
  if ('rn' in d) { rq++; if (rq > 2) { rq = 0; const K = Object.keys(TOPICS); topic = K[(K.indexOf(topic) + 1) % K.length]; } riddle(); }
  if (d.r) { const [, o, a] = TOPICS[topic][rq]; $$('[data-r]').forEach((b, i) => { b.disabled = true; if (i === a) b.className = 'hot'; else if (i === +d.r) b.className = 'cold'; }); $('rs').textContent = +d.r === a ? 'נכון!' : `כמעט. התשובה: ${o[a]}`; }
  if (d.add) { added.add(d.add); x.disabled = true; x.textContent = 'נשמרה בשאלות שלי'; say(added.size === 1 ? 'שאלה אחת נשמרה אצלכם' : `${added.size} שאלות נשמרו אצלכם`); }
});
document.addEventListener('submit', (e) => {
  e.preventDefault(); if (e.target.id === 'cf') return say('באתר הקוד ייבדק ויפעיל את המשחק');
  const raw = $('gv').value.trim(), v = parseInt(raw, 10), it = GAMES[game].items[at], bm = it.k === 'בום!'; const msg = bm ? $('turn') : $('say');
  if (!/^\d+$/.test(raw) || (bm && raw.length !== 4)) return void (msg.textContent = bm ? 'מקישים ארבע ספרות' : 'מקישים מספר');
  if (bm) { if (v === it.a) return void boom('אתם', v); guess('הניחוש שלכם', v, it.a); return void $('gv').select(); }
  const p = near(v, it.a); document.querySelector('.gauge').style.setProperty('--p', p + '%');
  if (p === 100) { told(p, 'פגיעה! זה המספר.'); $('gv').disabled = true; e.target.querySelector('button').disabled = true; } else { told(p, p < 40 ? `רחוק הפעם. התשובה: ${it.a}` : 'מתקרבים. נסו עוד ניחוש.'); $('gv').select(); }
  next();
});
show(location.hash === '#back' ? 'back' : 'new');
}
