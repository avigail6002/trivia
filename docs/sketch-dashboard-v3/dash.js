'use strict';
{
const $ = (i) => document.getElementById(i), $$ = (s) => [...document.querySelectorAll(s)];
// ---------- הלהבות של ראש מסך המשחק (parts.jsx) ----------
const FLAME = 'M50 160 C22 160 6 140 8 112 C10 84 30 70 34 44 C36 30 32 18 28 8 C46 18 58 34 60 52 C64 40 70 32 78 26 C78 44 92 64 92 100 C92 136 76 160 50 160 Z';
const FLAMES = Array.from({ length: 7 }, (_, i) => ({ x: 6 + i * 14 + ((i * 37) % 6), w: 9 + ((i * 53) % 5), h: 50 + ((i * 71) % 48), d: 1 + ((i * 29) % 7) / 10, delay: -((i * 13) % 10) / 10 }));
$('fire').innerHTML = `<svg width="0" height="0" style="position:absolute"><defs><linearGradient id="fo" x1="0" y1="1" x2="0" y2="0"><stop stop-color="#FF4A00"/><stop offset=".55" stop-color="#FF6A00"/><stop offset="1" stop-color="#FF9A1F" stop-opacity=".2"/></linearGradient><linearGradient id="fm" x1="0" y1="1" x2="0" y2="0"><stop stop-color="#FF9A00"/><stop offset=".6" stop-color="#FFC21A"/><stop offset="1" stop-color="#FFE066" stop-opacity=".3"/></linearGradient><linearGradient id="fc" x1="0" y1="1" x2="0" y2="0"><stop stop-color="#fff"/><stop offset=".5" stop-color="#FFF3B0"/><stop offset="1" stop-color="#FFE066" stop-opacity="0"/></linearGradient></defs></svg>`
  + ['l', 'r'].map((s) => `<div class="fire ${s}">${FLAMES.map((f) => `<svg viewBox="0 0 100 160" preserveAspectRatio="none" style="left:${f.x}%;width:calc(var(--u)*${f.w});height:${f.h}%;animation-duration:${f.d}s;animation-delay:${f.delay}s">${['fo', 'fm', 'fc'].map((g) => `<path d="${FLAME}" fill="url(#${g})"/>`).join('')}</svg>`).join('')}</div>`).join('');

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
const DOTS = [['השאלה הראשונה', '#4FB3E8', 0, 90], ['שאלת מספר', '#8FC3B4', 20, 80], ['סקר', '#F2C14E', 40, 66], ['שדה מוקשים', '#FFA93A', 60, 50], ['ניחוש מילה', '#FF8A1F', 80, 32], ['בום!', '#FF5A0A', 100, 4]];
const TOPICS = { 'תנ״ך': [['כמה פרקים יש בספר תהלים?', '150'], ['כמה ימים ירד הגשם במבול?', '40'], ['בן כמה היה אברהם בברית המילה?', '99']], 'חגים': [['כמה כוסות שותים בליל הסדר?', '4'], ['כמה ימים סופרים בספירת העומר?', '49'], ['כמה מינים אוגדים בסוכות?', '4']], 'ארץ ישראל': [['איזה נהר מחבר בין הכנרת לים המלח?', 'הירדן'], ['לחופו של איזה ים שוכנת אילת?', 'ים סוף'], ['מהו המקום הנמוך ביותר ביבשה?', 'חוף ים המלח']], 'בעלי חיים': [['כמה רגליים יש לעכביש?', '8'], ['איזה עוף יודע לעוף לאחור?', 'קוליברי'], ['מהו בעל החיים הגבוה ביותר?', 'ג׳ירפה']] };

// ---------- מצב ----------
let who = 'new', game = 0, at = 0, topic = 'תנ״ך', typed = '', tm; const added = new Set();
const say = (t) => { $('toast').textContent = t; $('toast').classList.add('on'); clearTimeout(tm); tm = setTimeout(() => $('toast').classList.remove('on'), 3000); };
const link = (t, to) => `<button class="t" data-to="${to || t}">${t}</button>`;

function pitch() {
  $('pitch').innerHTML = who === 'new'
    ? `<h1>שלום ישראל, מה חוגגים?</h1><p class="lead">בחרו אירוע, ומשחק שלם כבר מחכה לכם. אחר כך משנים בו מה שרוצים.</p><div class="occ">${GAMES.map((g, i) => `<button data-g="${i}" aria-pressed="${i === game}">${g.name}<small>${g.sub}</small></button>`).join('')}</div><div class="act"><button class="b" data-take>לקחת את המשחק</button>${link('לבנות משחק מאפס', 'משחק חדש')}</div>`
    : `<h1>שבע ברכות למשפחת כהן</h1><p class="lead">שלום ישראל, המשחק שלכם מוכן: חמש שאלות, והבום בסוף. פתוח לעד 80 משתתפים.</p><div class="act"><button class="b" data-to="לוח המנחה">לפתיחת הערב</button>${link('עריכת השאלות', 'עריכת המשחק')}${link('מסך ההקרנה', 'מסך ההקרנה בחלון חדש')}<button class="t" data-invite>העתקת הזמנה למשתתפים</button></div>`;
}
function screen() {
  typed = ''; const s = $('scr'), it = at < 0 ? null : GAMES[game].items[at];
  $('under').textContent = at < 0 ? 'כך ייראה המסך כשהאורחים נכנסים. לחצו על שאלה במסלול כדי לנסות אותה.' : 'המסך הזה חי. נסו לענות, ואז המשיכו לשאלה הבאה במסלול.';
  if (!it) { s.innerHTML = '<div class="lobby"><h2>שבע ברכות למשפחת כהן</h2><dl><div><dt>מתקשרים למספר</dt><dd dir="ltr">077-2223344</dd></div><div><dt>ומקישים קוד</dt><dd>5050</dd></div></dl></div>'; } else {
    const head = `<p class="kind">${it.k}</p><h2>${it.q}</h2>`;
    s.innerHTML = head + (it.tiles ? `<div class="tiles">${it.tiles.map((t, i) => `<button data-tile="${i}">${t}</button>`).join('')}</div><p class="say" id="say">${it.w ? `הקישו ${it.w.length} אותיות לפי הסדר` : 'בחרו תשובה נכונה, והיזהרו ממוקש'}</p>`
      : it.o ? `<div class="opts">${it.o.map((o, i) => `<button data-o="${i}"><em>${i + 1}</em>${o}</button>`).join('')}</div><p class="say" id="say"></p>`
      : `<div class="gauge" style="--p:0%"><i></i></div><form class="gs" id="gs"><input id="gv" inputmode="numeric" maxlength="4" autocomplete="off" aria-label="הניחוש שלכם" placeholder="הניחוש שלכם"><button class="b">ניחוש</button></form><p class="say" id="say">כמה קרוב תגיעו?</p>`);
  }
  $$('#dots button').forEach((d, i) => d.setAttribute('aria-pressed', i === at)); $$('[data-g]').forEach((d, i) => d.setAttribute('aria-pressed', i === game));
}
const told = (p, t) => { const b = band(p); $('say').innerHTML = `<b style="--c:${b[2]}">${b[1]}, ${p}%.</b> ${t}`; };

function body() {
  const ideas = `<section class="ice"><div class="w"><h2>שאלות טובות, מוכנות לקחת</h2><p>מרשימות הרעיונות. מה שמוסיפים נכנס ישר למאגר שלכם.</p><div class="tabs">${Object.keys(TOPICS).map((t) => `<button data-topic="${t}" aria-pressed="${t === topic}">${t}</button>`).join('')}</div><ul class="qs">${TOPICS[topic].map(([q, a], i) => { const id = topic + i, on = added.has(id); return `<li><h3>${q}</h3><button class="t ans" data-ans="${a}">מה התשובה?</button><button class="add" data-add="${id}" ${on ? 'disabled' : ''}>${on ? 'במאגר שלכם' : 'הוספה למאגר'}</button></li>`; }).join('')}</ul><div class="foot"><span id="cnt">${added.size ? (added.size === 1 ? 'שאלה אחת נוספה למאגר שלכם.' : `${added.size} שאלות נוספו למאגר שלכם.`) : ''}</span>${link('לכל הרשימות', 'רשימות רעיונות')}</div></div></section>`;
  const reads = `<section><div class="w"><h2>רעיונות לערב מוצלח</h2><div class="reads">${[['איך כותבים שאלות שכולם נהנים מהן', 'הדרך לשאלה שגם הסבא וגם הנכד ירצו לענות עליה.'], ['טריוויה לשבע ברכות', 'המדריך המלא, מהשאלה הראשונה ועד הבום.'], ['40 שאלות עם תשובות', 'מוכנות למשחק משפחתי, עם כל התשובות.']].map(([h, p]) => `<button data-to="המאמר בבלוג">${h}<small>${p}</small></button>`).join('')}</div></div></section>`;
  $('main').innerHTML = who === 'new'
    ? `<section><div class="w"><h2>מכאן ועד הערב עצמו</h2><ol class="steps"><li style="--c:#4FB3E8"><h3>בוחרים ומשנים</h3><p>לוקחים משחק מוכן, מוסיפים שאלות על המשפחה, או בונים אחד משלכם. הבנייה בחינם.</p></li><li style="--c:#F2C14E"><h3>מפעילים</h3><p>עם כרטיס אירוע, מנוי חודשי או קוד קופון.</p><form class="code" id="cf"><input id="cp" aria-label="קוד קופון" placeholder="קוד קופון" autocomplete="off"><button class="b">הפעלה</button></form></li><li style="--c:#FF5A0A"><h3>משחקים</h3><p>פותחים את המסך מול כולם. המשתתפים מתקשרים, מקישים קוד, ומתחילים.</p></li></ol></div></section>${ideas}${reads}`
    : `<section><div class="w last"><div><h2>הערב הקודם: מסיבת סיום מסכת</h2><p>34 משתתפים, 18 שאלות, ומנצח אחד.</p><ol class="win"><li>יעקב לוי<span>12,480</span></li><li>שמעון ברגר<span>11,930</span></li><li>אהרן קליין<span>11,215</span></li></ol><div class="act">${link('לתוצאות המלאות', 'יומן ותוצאות')}${link('לשחק שוב', 'משחק חדש מאותו משחק')}</div></div><div><h3>כמה הצליחו בכל שאלה</h3><div class="bars">${[[88, 'הראשונה'], [71, 'מספר'], [64, 'חגים'], [52, 'מוקשים'], [37, 'מילה'], [9, 'בום']].map(([v, l]) => `<div>${v}%<i style="--v:${v * .72}%;--c:${v > 80 ? '#FF7A1F' : v > 60 ? '#FFA93A' : v > 45 ? '#F2C14E' : v > 20 ? '#4FB3E8' : '#2F6FD6'}"></i><small>${l}</small></div>`).join('')}</div></div></div></section>
      <section style="padding-top:0"><div class="w"><div class="head"><h2>המשחקים שלי</h2><button class="b" data-to="משחק חדש">משחק חדש</button></div><ul class="games">${[['שבע ברכות למשפחת כהן', 'מוכן, 6 שאלות', 'לוח המנחה'], ['ערב חנוכה בישיבה', 'טיוטה, 12 שאלות', 'המשך עריכה'], ['מסיבת סיום מסכת', 'הסתיים, 34 משתתפים', 'לתוצאות']].map(([h, p, a]) => `<li><h3>${h}</h3><p>${p}</p><div>${link(a, `${a}: ${h}`)}</div></li>`).join('')}</ul></div></section>${ideas}${reads}`;
}
function show(w) { who = w; game = 0; at = w === 'new' ? 0 : -1; $$('[data-s]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.s === w)); pitch(); screen(); body(); }

$('dots').innerHTML = DOTS.map(([n, c, x, y], i) => `<button data-d="${i}" style="right:${7 + x * .86}%;top:${y * .96 - 9}px;--c:${c}"><span>${n}</span></button>`).join('');
document.addEventListener('click', (e) => {
  const x = e.target.closest('button,nav a'); if (!x) return; const d = x.dataset, it = at < 0 ? null : GAMES[game].items[at];
  if (x.closest('nav')) { e.preventDefault(); say(`באתר זה יפתח: ${x.textContent}`); }
  if (x.id === 'menu') x.setAttribute('aria-expanded', $('nav').classList.toggle('on'));
  if (d.s) { show(d.s); history.replaceState(null, '', '#' + d.s); }
  if (d.g) { game = +d.g; at = 0; screen(); }
  if (d.d) { at = +d.d; screen(); }
  if ('take' in d) say(`באתר, ״${GAMES[game].name}״ יתווסף למשחקים שלכם ויפתח לעריכה`);
  if ('invite' in d) { const t = 'מוזמנים לשבע ברכות למשפחת כהן! מתקשרים ל-077-2223344 ומקישים 5050.'; (navigator.clipboard?.writeText(t) || Promise.reject()).then(() => say('ההזמנה הועתקה, עם מספר הטלפון והקוד'), () => say(t)); }
  if (d.to) say(`באתר זה יפתח: ${d.to}`);
  if (d.o) {
    if (it.a) { it.o.forEach((o, i) => { const p = near(o, it.a), b = band(p), el = $$('[data-o]')[i]; el.style.setProperty('--c', b[2]); el.insertAdjacentHTML('beforeend', `<i>${b[1]}</i><u style="--p:0%"></u>`); requestAnimationFrame(() => requestAnimationFrame(() => el.lastChild.style.setProperty('--p', p + '%'))); el.disabled = true; }); const p = near(it.o[+d.o], it.a); told(p, p === 100 ? 'בול! במשחק זה הניקוד המלא.' : 'גם מי שהיה קרוב מקבל נקודות.'); }
    else { $$('[data-o]').forEach((b) => { b.disabled = true; }); x.classList.add('hot'); x.style.cssText = 'background:#ffb347;color:#2b1100'; $('say').textContent = 'בסקר אין טעות. עכשיו מנחשים כמה בחרו כמוכם.'; }
  }
  if (d.tile) {
    const t = it.tiles[+d.tile]; x.disabled = true;
    if (it.w) { if (it.w[typed.length] === t) { typed += t; x.className = 'hot'; $('say').textContent = typed === it.w ? `${typed}. נכון, המילה נמצאה!` : typed; } else { typed = ''; $('say').textContent = 'קר. מתחילים את המילה מההתחלה.'; $$('[data-tile]').forEach((b) => { b.className = ''; b.disabled = false; }); } }
    else { const ok = it.g.includes(t); x.className = ok ? 'hot' : 'cold'; $('say').textContent = ok ? 'נכון! ממשיכים.' : 'מוקש. קפאתם, והתור עובר הלאה.'; if (!ok) $$('[data-tile]').forEach((b) => { b.disabled = true; }); }
  }
  if (d.topic) { topic = d.topic; body(); $$('[data-topic]').find((b) => b.dataset.topic === topic).focus({ preventScroll: true }); }
  if (d.ans) { x.textContent = d.ans; delete d.ans; }
  if (d.add) { added.add(d.add); x.disabled = true; x.textContent = 'במאגר שלכם'; $('cnt').textContent = added.size === 1 ? 'שאלה אחת נוספה למאגר שלכם.' : `${added.size} שאלות נוספו למאגר שלכם.`; }
});
document.addEventListener('submit', (e) => {
  e.preventDefault(); if (e.target.id === 'cf') return say('באתר הקוד ייבדק ויפעיל את המשחק');
  const v = parseInt($('gv').value, 10); if (!Number.isFinite(v)) return void ($('say').textContent = 'הקישו מספר.');
  const it = GAMES[game].items[at], p = near(v, it.a); document.querySelector('.gauge').style.setProperty('--p', p + '%'); told(p, p === 100 ? 'פגיעה! זה המספר.' : 'נסו להתקרב עוד.'); $('gv').select();
});
show(location.hash === '#back' ? 'back' : 'new');
}
