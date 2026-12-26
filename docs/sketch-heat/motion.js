{
// ניתוב ותנועה. כל התנועה של דף נוצרת בתוך gsap.context ונמחקת כשעוזבים אותו
gsap.registerPlugin(ScrollTrigger, Flip);
gsap.defaults({ ease: 'power3.out', duration: .5 });
ScrollTrigger.config({ ignoreMobileResize: true });
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const HEX = { ice: '#D9F2FF', frozen: '#86B6FF', cold: '#6FCDF6', warm: '#FFD25A', hot: '#FF9F43', boil: '#FF6F31' };
const main = $('#main'), top = $('#top'), wipe = $('#wipe');
let ctx, cur, target, special = 'boom', off = [], trans;
const PIN = 2.8;
const on = (el, ev, fn, o) => { el.addEventListener(ev, fn, o); off.push(() => el.removeEventListener(ev, fn, o)); };

const ctxOff = (f) => off.push(f);

// ---------- מסגרת ----------
function chrome(id) {
  const p = P[id], app = p.g === 1, act = p.nav || id;
  top.style.setProperty('--navbg', app ? '#fff' : id === 'special' ? HEX[SPECIAL[special].bg] : HEX[p.bg]);
  top.classList.remove('open', 'instory');
  top.innerHTML = `<div><a class="logo" href="#${app ? 'games' : 'home'}" aria-label="7-בום, לדף הראשי">${LOGO}</a><button class="key sm" id="burger" aria-expanded="false" aria-controls="nav">תפריט</button><nav id="nav" aria-label="ראשי">${m(app ? APPNAV : NAV, ([k, t]) => `<a href="#${k}" ${k === act ? 'aria-current="page"' : ''}>${t}</a>`)}</nav>${app ? go('home', 'יציאה', 'sm ghost') : go('login', 'כניסה', 'sm login') + go('signup', 'הרשמה', 'sm ink')}</div>`;
  $('#burger').onclick = (e) => e.currentTarget.setAttribute('aria-expanded', top.classList.toggle('open'));
  $('#foot').innerHTML = `<div class="in"><nav aria-label="תחתון">${m([['home', 'דף הבית'], ['blog', 'בלוג'], ['contact', 'צור קשר'], ['faq', 'שאלות נפוצות'], ['terms', 'תנאי שימוש'], ['privacy', 'מדיניות פרטיות'], ['accessibility', 'הצהרת נגישות']], ([k, t]) => `<a href="#${k}">${t}</a>`)}</nav><small>© 2026 7-בום. כל הזכויות שמורות.</small></div>`;
  $('#foot').hidden = app;
  $$('#map a').forEach((a) => a.toggleAttribute('aria-current', a.hash === '#' + id));
}
function render(id, y = 0) {
  ctx?.revert(); off.forEach((f) => f()); off = [];
  cur = id;
  const p = P[id];
  main.innerHTML = p.g === 1 && !p.raw ? `<div class="app"><div class="in">${p.html()}</div></div>` : p.html();
  document.title = `${p.t} | 7-בום מקרח לאש`;
  chrome(id);
  scrollTo(0, 0);
  ctx = gsap.context(() => { INIT[id]?.(); if (id === 'signup') draft(); common(); if (!P[id].g) navColor(); });
  if (y) { ScrollTrigger.refresh(); scrollTo(0, y); ScrollTrigger.update(); }
}
// קריאת התקנון באמצע ההרשמה לא מוחקת את מה שכבר מולא (בזיכרון הדף בלבד)
const DRAFT = {};
function draft() { $$('main form input').forEach((i) => { const k = i.type === 'checkbox' ? 'checked' : 'value'; if (i.id in DRAFT) i[k] = DRAFT[i.id]; on(i, k === 'checked' ? 'change' : 'input', () => { DRAFT[i.id] = i[k]; }); }); }
// חזרה אחורה מחזירה למקום שבו עצרנו: המיקום נשמר לכל רשומה בהיסטוריה
try { history.scrollRestoration = 'manual'; } catch {}
let st0;
const keep = () => { clearTimeout(st0); if (cur === target) try { history.replaceState({ y: scrollY }, ''); } catch {} };
addEventListener('scroll', () => { clearTimeout(st0); st0 = setTimeout(keep, 120); }, { passive: true });
document.addEventListener('click', (e) => e.target.closest('a[href^="#"]') && keep(), true);
// מעבר בין דפים ציבוריים: גל בצבע הטמפרטורה של הדף הבא. בין מסכי עבודה – החלפה מיידית עם דהייה קצרה
function go2(id, instant, y = 0) {
  if (!P[id]) id = 'home';
  target = id; trans?.kill();
  // חזרנו לדף שעדיין מוצג, לפני שהגל כיסה אותו: הגל פשוט יורד בחזרה
  if (id === cur) { trans = gsap.to(wipe, { yPercent: 112, duration: .22, onComplete: () => gsap.set(wipe, { autoAlpha: 0 }) }); return; }
  if (instant || calm.matches) { gsap.set(wipe, { autoAlpha: 0 }); render(id, y); if (!instant) main.focus({ preventScroll: true }); return; }
  if (P[id].g === 1 && P[cur]?.g === 1) { gsap.set(wipe, { autoAlpha: 0 }); render(id, y); main.focus({ preventScroll: true }); trans = gsap.fromTo(main, { opacity: 0 }, { opacity: 1, duration: .16, ease: 'none', clearProps: 'opacity' }); return; }
  gsap.set(main, { clearProps: 'opacity' });
  const c = P[id].g === 1 ? HEX.boil : id === 'special' ? HEX[SPECIAL[special].bg] : HEX[P[id].bg];
  wipe.innerHTML = wave; wipe.style.background = c; $('svg', wipe).style.fill = c;
  trans = gsap.timeline()
    .set(wipe, { autoAlpha: 1, yPercent: 112 })
    .to(wipe, { yPercent: 0, duration: .32, ease: 'power3.inOut' })
    .add(() => { render(id, y); main.focus({ preventScroll: true }); })
    .to(wipe, { yPercent: -122, duration: .4, ease: 'power3.inOut' }, '+=.04')
    .set(wipe, { autoAlpha: 0 });
}
addEventListener('hashchange', () => { clearTimeout(st0); const id = location.hash.slice(1) || 'home'; if (id !== 'main' && id !== target) go2(id, false, history.state?.y || 0); });
// חלון אישור והודעה עם ביטול
function ask(title, text, ok, fn) {
  const d = document.createElement('dialog');
  d.innerHTML = `<h2 style="font-size:28px">${title}</h2><p>${text}</p><div class="row"><button class="key ink" value="1">${ok}</button><button class="key" style="background:#f3eff2" autofocus>ביטול</button></div>`;
  document.body.append(d); d.onclick = (e) => { const b = e.target.closest('button'); if (b) { d.close(); if (b.value) fn(); } }; d.onclose = () => d.remove(); d.showModal();
}
let tt;
function toast(text, undo) {
  const t = $('#toast'); t.innerHTML = `<span>${text}</span>${undo ? '<button class="key sm">ביטול</button>' : ''}`; t.classList.add('on');
  clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), 6000);
  if (undo) $('button', t).onclick = () => { undo(); t.classList.remove('on'); };
}
document.addEventListener('click', (e) => {
  const sp = e.target.closest('[data-sp]'); if (sp) special = sp.dataset.sp;
  const one = e.target.closest('[data-one]'); if (one) $$('[data-one]', one.parentElement).forEach((b) => b.setAttribute('aria-pressed', b === one));
  if (!e.target.closest('#map')) closeMap();
});
// טפסים: שגיאה ליד השדה, מיקוד בשגיאה הראשונה, ומצב שליחה
const errOf = (i) => {
  if (i.type === 'checkbox') return i.required && !i.checked ? 'צריך לאשר את התנאים כדי להירשם' : '';
  const v = i.value.trim();
  if (!v) return i.required ? 'השדה הזה חובה' : '';
  if (i.type === 'email' && !/^\S+@\S+\.\S+$/.test(v)) return 'הכתובת לא נראית תקינה. לדוגמה: name@mail.com';
  if (i.minLength > 0 && v.length < i.minLength) return `צריך לפחות ${i.minLength} תווים`;
  if (i.dataset.same && v !== document.getElementById(i.dataset.same).value) return 'שתי הסיסמאות לא זהות';
  return '';
};
const mark = (i) => {
  const t = errOf(i), box = i.closest('label'), id = i.id + '-err'; document.getElementById(id)?.remove();
  i.toggleAttribute('aria-invalid', false); i.removeAttribute('aria-describedby');
  if (t) { i.setAttribute('aria-invalid', 'true'); i.setAttribute('aria-describedby', id); const s = document.createElement('span'); s.id = id; s.className = 'err'; s.textContent = t; box.matches('.check') ? box.after(s) : box.append(s); }
  return !t;
};
document.addEventListener('input', (e) => { if (e.target.getAttribute('aria-invalid')) mark(e.target); });
document.addEventListener('submit', (e) => {
  e.preventDefault(); const f = e.target, bad = $$('input,textarea', f).filter((i) => !mark(i));
  if (bad.length) { bad[0].focus(); return; }
  const b = $('button.go', f), was = b.textContent; $('.srv', f)?.remove();
  if (!navigator.onLine) { b.insertAdjacentHTML('beforebegin', '<p class="err srv" role="alert">אין חיבור לרשת. מה שכתבתם נשמר, נסו שוב בעוד רגע.</p>'); return; }
  b.disabled = true; b.textContent = 'רק רגע…';
  setTimeout(() => { if (!f.isConnected) return; b.disabled = false; b.textContent = was;
    if (f.dataset.to) location.hash = f.dataset.to; else { f.innerHTML = `<h2 tabindex="-1">${f.dataset.fake}</h2><p class="lead">${f.dataset.msg || 'קיבלנו את הפנייה ונחזור אליכם בהקדם למייל.'}</p><p>${go('home', 'לדף הבית')}</p>`; $('h2', f).focus(); } }, 600);
});
document.addEventListener('click', (e) => { const g = e.target.closest('[data-goto]'); if (g) location.hash = g.dataset.goto; });

// ---------- לכל הדפים: להבות חיות, וכניסה אחת לכל קבוצה ----------
function common() {
  if (calm.matches) return;
  $$('.flames svg, .field .fl svg').forEach((f, i) => gsap.fromTo(f, { scaleY: .82 }, { scaleY: 1.08, transformOrigin: '50% 100%', duration: .5 + (i * 37 % 5) / 10, ease: 'sine.inOut', repeat: -1, yoyo: true, delay: -i * .21, scrollTrigger: { trigger: f.parentElement, start: 'top bottom', end: 'bottom top', toggleActions: 'play pause resume pause' } }));
  // הכותרת מובילה, השאר מצטרפים עם רווחים מתקצרים. התוכן תמיד קריא: זזים, לא נעלמים
  $$('.four, .why, .posts, .packs').forEach((g) => gsap.from(g.querySelectorAll(g.matches('.posts') ? 'a' : ':scope > *'), { y: 46, duration: .7, stagger: { amount: .26, ease: 'power2.out' }, scrollTrigger: { trigger: g, start: 'top 88%', once: true }, clearProps: 'transform' }));
}

// הראש תמיד בצבע השדה שמתחתיו
function navColor() {
  $$('.band, .story, .auth', main).forEach((b) => ScrollTrigger.create({ trigger: b, start: 'top 72px', end: b.matches('.story') ? () => '+=' + (innerHeight * PIN + b.offsetHeight) : 'bottom 72px', onToggle: (t) => {
    if (b.matches('.story')) top.classList.toggle('instory', t.isActive);
    if (t.isActive) top.style.setProperty('--navbg', b.matches('.story') ? getComputedStyle(b).backgroundColor : b.closest('#spbg') ? HEX[SPECIAL[special].bg] : b.matches('.auth') ? '#fff' : getComputedStyle(b).backgroundColor);
    else if (t.direction < 0 && b.matches('.story')) top.style.setProperty('--navbg', HEX.ice);
  } }));
}

// ---------- דף הבית ----------
const INIT = {
  home() { hero(); story(); if (!calm.matches) gsap.fromTo('#tug i', { scaleX: .34 }, { scaleX: .66, ease: 'none', scrollTrigger: { trigger: '#tug', start: 'top bottom', end: 'top 25%', scrub: .5 } }); },
  how() {
    if (calm.matches) return;
    gsap.fromTo('#cord', { clipPath: 'inset(0% 0% 92% 0%)' }, { clipPath: 'inset(0% 0% 0% 0%)', ease: 'none', scrollTrigger: { trigger: '.steps', start: 'top 65%', end: 'bottom 80%', scrub: .5 } });
    $$('.scene').forEach((s) => gsap.from(s, { y: 60, rotation: -2, duration: .8, scrollTrigger: { trigger: s, start: 'top 86%', once: true } }));
  },
  special() { $$('[data-tab]').forEach((b) => on(b, 'click', () => tab(b.dataset.tab))); on($('.tabs'), 'keydown', (e) => { const d = { ArrowLeft: 1, ArrowRight: -1 }[e.key]; if (!d) return; const t = $$('[data-tab]'), n = t[(t.indexOf(document.activeElement) + d + 4) % 4]; n.focus(); tab(n.dataset.tab); }); tab(special, true); },
  pricing, faq, bank, editor, host,
  ideas() { $$('[data-take]').forEach((b) => on(b, 'click', () => { b.textContent = 'נוסף'; b.disabled = true; })); },
};

function hero() {
  const SECRET = 150, st = { h: 12 };
  let last = 0, typed = '', sent = '', prev = null, won = null;
  const lvl = $('#lvl'), ice = $('#cicles'), fl = $('#hflames'), out = $('#typed'), quick = calm.matches ? 0 : 1;
  gsap.set(fl, { yPercent: 105 });
  // הדף הוא המדחום: המפלס עולה, הנטיפים נמסים, ומעל 90 נדלקות להבות
  const heat = (h) => {
    const c = bandOf(h)[2];
    gsap.to(st, { h, duration: .9 * quick, ease: 'power3.inOut', overwrite: true });
    gsap.to(lvl, { yPercent: h >= 100 ? -5 : (98 - h) / 1.12, backgroundColor: c, color: c, duration: .9 * quick, ease: 'power3.inOut', overwrite: true });
    gsap.to(ice, { scaleY: Math.max(.04, 1.05 - h / 95), duration: 1.1 * quick, ease: 'power2.inOut', overwrite: true });
    gsap.to(fl, { yPercent: h >= 90 ? 0 : 105, duration: .7 * quick, overwrite: true });
    if (quick && h > 35 && h > last) gsap.timeline({ defaults: { overwrite: true } }).set('#drop', { y: 40, opacity: 1, scaleY: .7 }).to('#drop', { y: () => $('#hero').offsetHeight * .9, scaleY: 1.2, duration: .8, ease: 'power2.in' }).set('#drop', { opacity: 0 });
    fl.classList.toggle('max', h >= 100); gsap.to(ice, { autoAlpha: h >= 100 ? 0 : 1, duration: .4 * quick });
    last = h;
    gsap.to(top, { '--navbg': h >= 99 ? HEX.warm : HEX.ice, duration: .3 * quick });
  };
  gsap.set(lvl, { y: 0, yPercent: 77, backgroundColor: HEX.frozen, color: HEX.frozen });
  if (quick) gsap.from(lvl, { yPercent: 106, duration: 1.2 });
  const show = () => { out.textContent = typed || sent || '_'; };
  const send = () => {
    if (!typed) { $('#trend').textContent = 'הקישו קודם מספר'; return; }
    const g = +typed, d = Math.abs(g - SECRET), p = d ? Math.min(99, Math.max(2, Math.round(100 * (1 - d / SECRET)))) : 100, b = bandOf(p);
    $('#heatword').textContent = b[1];
    $('#trend').textContent = prev == null ? `${p}%` : p > prev ? 'התחממתם' : p < prev ? 'התקררתם' : 'אותו דבר';
    const li = document.createElement('li'); li.innerHTML = `<i style="background:${b[2]}"></i>${g} · ${b[1]}`;
    const list = $('#tries'); list.prepend(li); while (list.children.length > 5) list.lastChild.remove();
    if (quick) gsap.from(li, { scale: .9, opacity: 0, duration: .25 });
    prev = p; sent = typed; typed = ''; show(); heat(p);
    if (p === 100) boom();
  };
  const face = $('#hero > .in');
  const boom = () => {
    const w = $('#boomword'); face.inert = true;
    $('#boomword .row').scrollIntoView({ block: 'nearest', behavior: quick ? 'smooth' : 'auto' });
    won = gsap.timeline({ delay: .55 * quick });
    if (!quick) { won.set(w, { autoAlpha: 1, clipPath: 'none' }).add(() => $('#boomword a').focus({ preventScroll: true })); return; }
    won.to('#phone', { x: 5, duration: .05, repeat: 7, yoyo: true, ease: 'none' })
      .set(w, { visibility: 'visible' })
      .fromTo(w, { clipPath: 'circle(0% at 28% 60%)' }, { clipPath: 'circle(150% at 28% 60%)', duration: .7, ease: 'power2.inOut' }, 'hit')
      .fromTo('.bit', { x: 0, y: 0, opacity: 1, scale: 1, rotation: 0 }, { x: () => gsap.utils.random(-innerWidth * .5, innerWidth * .7), y: () => gsap.utils.random(-420, 320), rotation: () => gsap.utils.random(-260, 260), scale: () => gsap.utils.random(1, 2.6), duration: 1.1, ease: 'power3.out' }, 'hit')
      .to('.bit', { opacity: 0, duration: .35, ease: 'none' }, 'hit+=.7')
      .fromTo('#boomword b', { scale: .7 }, { scale: 1, duration: .9, ease: 'elastic.out(1,.45)' }, 'hit+=.22')
      .add(() => $('#boomword a').focus({ preventScroll: true }));
  };
  on($('#again'), 'click', () => { won?.kill(); face.inert = false; $('#phone [data-k]').focus({ preventScroll: true }); gsap.set('#phone', { x: 0 }); gsap.set('.bit', { opacity: 0 }); gsap.to('#boomword', { clipPath: 'circle(0% at 28% 60%)', duration: .4 * quick, ease: 'power3.inOut', onComplete: () => gsap.set('#boomword', { visibility: 'hidden' }) }); prev = null; sent = ''; show(); $('#tries').innerHTML = ''; $('#heatword').textContent = 'קפוא'; $('#trend').textContent = 'הקישו מספר ואז #'; heat(12); });
  const press = (k) => {
    if (k === '#') return send();
    if (k === '*') { if (typed) typed = typed.slice(0, -1); else sent = ''; }
    else if (typed.length === 4) { $('#trend').textContent = 'עד 4 ספרות'; return; }
    else { typed += k; if (typed.length === 1) $('#trend').textContent = 'ואז #'; }
    show();
  };
  $$('#phone [data-k]').forEach((b) => on(b, 'click', () => press(b.dataset.k)));
  on(document, 'keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || face.inert || scrollY > innerHeight * .7 || $('dialog[open]')) return;
    const inPad = e.target.closest('.pad');
    if (/^\d$/.test(e.key)) press(e.key); else if (e.key === 'Backspace') press('*'); else if (e.key === '#' || (e.key === 'Enter' && (inPad || !e.target.closest('a,button')))) { e.preventDefault(); press('#'); }
  });
}

// ערב אחד, מקפוא עד בום: ציר זמן אחד שמחובר לגלילה
function story() {
  const sec = $('#story'), f = $('#field'), pl = $$('.pl', f), beats = $$('.beat', sec), N = pl.length;
  const heatOf = (i) => [.96, .2, .92, .97, .55, .08, .85, .6, .94, .3, .74, .12, .9, .5, .1, .8, .34, .64, .88, .16, .45, .7, .06, .58][i];
  const W = () => f.clientWidth, H = () => f.clientHeight;
  const colX = (i) => W() * (.07 + (W() < 520 ? .68 : .8) * ((i * 7) % N) / (N - 1));
  const crowd = (i) => ({ x: W() * (.12 + .76 * (i % 8) / 7), y: H() * (.36 + .15 * Math.floor(i / 8)) });
  const low = (i) => ({ x: W() * (.12 + .76 * (i % 12) / 11), y: H() * (.74 + .1 * Math.floor(i / 12)) });
  const hot = (i) => ({ x: colX(i), y: H() * (.86 - .72 * heatOf(i)) });
  if (calm.matches) { sec.classList.add('still'); pl.forEach((p, i) => gsap.set(p, { ...hot(i), '--fz': heatOf(i) < .4 ? .8 : 0 })); gsap.set('.q,.dial,.digits', { autoAlpha: 0 }); return; }
  gsap.set(beats.slice(1), { autoAlpha: 0, y: 40 });
  gsap.set(['.field .q', '.field .digits', '.scale'], { autoAlpha: 0 });
  gsap.set('.sea', { yPercent: 62 }); gsap.set('.field .fl', { yPercent: -104 });
  gsap.set(pl, { x: (i) => crowd(i).x, y: (i) => crowd(i).y });
  const dots = $$('.dots i', sec); dots[0].classList.add('on');
  const tl = gsap.timeline({ defaults: { ease: 'power2.inOut', duration: 1 }, scrollTrigger: { trigger: sec, start: () => `top ${top.offsetHeight}`, end: () => '+=' + innerHeight * PIN, pin: '.stick', scrub: .6, invalidateOnRefresh: true }, onUpdate() { const t = this.time(), n = [0, 1.8, 4, 6.5, 8.9].filter((x) => t >= x).length - 1; dots.forEach((d, i) => d.classList.toggle('on', i === n)); if (top.classList.contains('instory')) top.style.setProperty('--navbg', getComputedStyle(sec).backgroundColor); } });
  const say = (n, at) => tl.to(beats[n - 1], { autoAlpha: 0, y: -30, duration: .34, ease: 'power2.out' }, at).to(beats[n], { autoAlpha: 1, y: 0, duration: .5, ease: 'power2.out' }, at + .36);
  const bg = (c, at) => tl.to(sec, { backgroundColor: c, ease: 'none' }, at);
  // 1: הטלפונים עולים
  tl.from(pl.slice(8), { scale: .5, opacity: 0, duration: .5, stagger: { amount: .7, from: 'random' }, ease: 'power2.out' }, 0);
  // 2: שאלה
  say(1, 1.5); tl.to('.dial', { autoAlpha: 0, duration: .3 }, 1.5).to(pl, { x: (i) => low(i).x, y: (i) => low(i).y, stagger: { amount: .25 } }, 1.5).to('.field .q', { autoAlpha: 1, duration: .5 }, 2.1); bg('#FFF3CF', 1.5);
  // 3: כל אחד עולה לפי החום שלו
  say(2, 3.7); tl.to('.field .q', { autoAlpha: 0, duration: .3 }, 3.7).to('.scale', { autoAlpha: 1, duration: .4 }, 4).to('.field .fl', { yPercent: 0 }, 3.9).to(pl, { x: (i) => hot(i).x, y: (i) => hot(i).y, duration: 1.4, stagger: (i) => heatOf(i) * .35, ease: 'power3.out' }, 4); bg(HEX.warm, 3.7);
  // 4: הקרח עולה, והרחוקים שוקעים וקופאים
  const cold = pl.filter((_, i) => heatOf(i) < .4), rest = pl.filter((_, i) => heatOf(i) >= .4);
  say(3, 6.2); tl.to('.sea', { yPercent: 0, duration: 1.2 }, 6.2).to(cold, { '--fz': .62, y: '+=' + 14, duration: .7, stagger: .05 }, 6.6); bg(HEX.hot, 6.2);
  // 5: גמר ובום
  const fin = [pl[0], pl[3]];
  say(4, 8.6); tl.to([...rest.filter((p) => !fin.includes(p)), ...cold], { autoAlpha: 0, duration: .5 }, 8.6).to('.sea', { yPercent: 70 }, 8.6).to('.scale', { autoAlpha: 0, duration: .3 }, 8.6)
    .to(fin, { x: (i) => W() * (i ? .22 : .78), y: () => H() * .72, scale: 2, duration: 1.1 }, 8.7)
    .fromTo('.field .digits', { autoAlpha: 0 }, { autoAlpha: 1, duration: .3 }, 9.1)
    .from('.field .digits span', { rotationX: -90, transformPerspective: 600, duration: .6, stagger: .35, ease: 'back.out(1.7)' }, 9.2)
    .to('.field', { backgroundColor: '#FFC21A', duration: .35, ease: 'power4.in' }, 10.5)
    .to('.field .digits span', { scale: 1.06, duration: .4, ease: 'back.out(3)' }, 10.7).to('.field .digits span', { backgroundColor: '#FF6F31', duration: .2, ease: 'none' }, 10.7).to(fin[0], { scale: 3, duration: .5, ease: 'back.out(2)' }, 10.7).to(fin[1], { autoAlpha: 0, duration: .3 }, 10.7); bg(HEX.boil, 8.6);
  tl.to({}, { duration: .8 });
  f.style.color = '#fff';
  document.fonts?.ready.then(() => ScrollTrigger.refresh());
}

// ---------- השאלות המיוחדות: ארבע הדגמות, והשלבים נדלקים יחד איתן ----------
let dtl;
function tab(k, first) {
  special = k; const s = SPECIAL[k];
  $$('[data-tab]').forEach((b) => { b.setAttribute('aria-selected', b.dataset.tab === k); b.tabIndex = b.dataset.tab === k ? 0 : -1; });
  dtl?.kill();
  const d = $('#demo');
  d.setAttribute('aria-labelledby', 'tab-' + k);
  d.innerHTML = `<div class="stage" aria-hidden="true">${s.stage}</div><div><h2>${s.name}</h2><p class="lead">${s.text}</p><ol>${m(s.s, (t, i) => `<li><button data-s="${i}">${t}</button></li>`)}</ol><p style="margin-top:14px"><button class="key sm" id="pause">עצירת ההדגמה</button></p></div>`;
  const c = HEX[s.bg];
  gsap.to(['#spbg'], { backgroundColor: c, duration: first || calm.matches ? 0 : .35, ease: 'none', overwrite: true }); top.style.setProperty('--navbg', c);
  const btn = $$('[data-s]', d); let lit = -1;
  const light = (n) => { if (n !== lit) { lit = n; btn.forEach((b, i) => b.toggleAttribute('aria-current', i === n)); } };
  const build = () => {
    dtl = gsap.timeline({ repeat: -1, repeatDelay: 1.6, paused: true, defaults: { duration: .45 }, onUpdate() { const t = this.time(); light(Math.max(0, [0, 1, 2, 3].filter((i) => t >= this.labels['s' + i]).length - 1)); } });
    DEMO[k](dtl, $('.stage', d));
  };
  if (first) build(); else ctx.add(build);
  light(0);
  const pause = $('#pause'), lab = () => { pause.textContent = dtl.paused() ? 'המשך ההדגמה' : 'עצירת ההדגמה'; };
  if (calm.matches) dtl.time(dtl.labels.s3 + 2).pause(); else dtl.play(0);
  lab();
  pause.onclick = () => { dtl.paused(!dtl.paused()); lab(); };
  btn.forEach((b) => b.onclick = () => { calm.matches ? dtl.pause(dtl.labels['s' + b.dataset.s] + 1.8) : dtl.play('s' + b.dataset.s); lab(); });
}
const txt = (tl, el, v, at, color) => tl.set(el, { textContent: v, ...(color ? { color } : {}) }, at).fromTo(el, { scale: .9 }, { scale: 1, duration: .3, ease: 'back.out(2)', immediateRender: false }, at);
const DEMO = {
  boom(tl, s) {
    const D = $$('.digits span', s), w = $('.word', s), th = $('.thermo i', s);
    tl.addLabel('s0', 0).set(D, { textContent: '?', backgroundColor: '#fff' }, 0).set(th, { scaleX: 0 }, 0).set(w, { textContent: 'המספר הסודי מחכה', color: '#fff' }, 0).from(D, { y: 60, opacity: 0, stagger: .09, duration: .6 }, .1);
    const guess = (at, who, n, word, p, c) => { txt(tl, w, `${who}: ${n} · ${word}`, at, c); tl.to(th, { scaleX: p, duration: .8, ease: 'power3.inOut' }, at); };
    tl.addLabel('s1', 2.2); guess(2.3, 'יוסף', 120, 'קפוא', .1, '#A9C8FF'); guess(3.9, 'מרים', 500, 'פושר', .52, '#FFD25A');
    tl.addLabel('s2', 5.6); guess(5.7, 'יוסף', 800, 'התחמם', .82, '#FF9F43'); guess(7.2, 'מרים', 940, 'רותח', .96, '#FF8A57');
    tl.addLabel('s3', 8.9); tl.to(th, { scaleX: 1, duration: .3 }, 9);
    [9, 6, 9].forEach((n, i) => tl.to(D[i], { rotationX: 90, transformPerspective: 500, duration: .14, ease: 'power2.in' }, 9 + i * .22).set(D[i], { textContent: n, backgroundColor: '#FFC21A' }, 9.14 + i * .22).to(D[i], { rotationX: 0, duration: .3, ease: 'back.out(2)' }, 9.14 + i * .22));
    txt(tl, w, 'בום! יוסף פגע ב-969', 9.9, '#FFC21A'); tl.to(D, { y: -10, duration: .18, yoyo: true, repeat: 1, stagger: .05 }, 9.95).to({}, { duration: 1.6 });
  },
  mines(tl, s) {
    const C = $$('.mboard div', s), who = $('.who', s);
    tl.addLabel('s0', 0).set(C, { backgroundColor: '#fff' }, 0).set(who, { textContent: 'מגרילים תורות' }, 0).from(C, { y: 30, opacity: 0, stagger: { amount: .35, from: 'start' } }, .1);
    const ok = (i, at, n) => tl.set(who, { textContent: `התור של ${n}` }, at - .7).to(C[i], { y: 5, duration: .1 }, at).to(C[i], { y: 0, backgroundColor: '#FFC21A', duration: .3 }, at + .1);
    tl.addLabel('s1', 2); ok(0, 2.9, 'חנה'); ok(2, 4.3, 'נתן');
    tl.addLabel('s2', 5.5).set(who, { textContent: 'התור של אליהו' }, 5.5).to(C[3], { x: 5, duration: .05, repeat: 7, yoyo: true, ease: 'none' }, 6.3).to(C[3], { backgroundColor: '#8FD3FF', x: 0, duration: .3 }, 6.7).set(who, { textContent: 'מוקש! אליהו קפא' }, 6.7);
    tl.addLabel('s3', 8.6).to([C[4], C[6], C[8]], { backgroundColor: '#FFC21A', duration: .3, stagger: .35 }, 8.7).set(who, { textContent: 'חנה ונתן שרדו: 100 נקודות לכל אחד' }, 9.9).to({}, { duration: 1.8 }, 10);
  },
  teams(tl, s) {
    const f = $('.say2.f span', s), i = $('.say2.i span', s), t = $('.tug i', s), q = $('.ttl', s);
    tl.addLabel('s0', 0).set([f, i], { textContent: '—' }, 0).set(q, { opacity: 0 }, 0).fromTo(t, { scaleX: 0 }, { scaleX: .5, duration: .9, ease: 'power3.inOut' }, .1);
    tl.addLabel('s1', 2).to(q, { opacity: 1 }, 2); txt(tl, f, 'קר', 3); txt(tl, i, 'חם', 3.3); tl.to(t, { scaleX: .47, duration: .5 }, 3.1);
    tl.addLabel('s2', 4.6); txt(tl, f, 'חם', 4.7); tl.to(t, { scaleX: .62, duration: .6 }, 4.7); txt(tl, i, 'קר', 5.8); tl.to(t, { scaleX: .44, duration: .6 }, 5.8); txt(tl, f, 'רותח', 6.9); tl.to(t, { scaleX: .7, duration: .6 }, 6.9);
    tl.addLabel('s3', 8.4); txt(tl, f, '15. פגיעה!', 8.6); txt(tl, i, 'הסבב לאש', 8.6); tl.to(t, { scaleX: 1, duration: .8, ease: 'power4.inOut' }, 8.6).to({}, { duration: 1.8 });
  },
  word(tl, s) {
    const C = $$('.mboard div', s), who = $('.who', s), md = $('.made', s);
    tl.addLabel('s0', 0).set(md, { textContent: '_ _ _ _' }, 0).set(who, { textContent: 'רמז' }, 0).set(C, { backgroundColor: '#fff', autoAlpha: 1 }, 0).from(C, { y: 30, opacity: 0, stagger: { amount: .35 } }, .1);
    const tap = (i, at) => tl.to(C[i], { y: 5, duration: .1, yoyo: true, repeat: 1 }, at);
    tl.addLabel('s1', 2); [2, 5, 4, 0].forEach((i, k) => tap(i, 2.2 + k * .3)); tl.set(md, { textContent: 'גרלת' }, 3.4).set(who, { textContent: 'קבוצת האש: חם' }, 3.6);
    tl.addLabel('s2', 5).set(who, { textContent: 'האש שורפת אות' }, 5.1).to(C[8], { autoAlpha: 0, scale: .8, duration: .4 }, 5.2).to(C[1], { autoAlpha: 0, scale: .8, duration: .4 }, 6.4);
    tl.addLabel('s3', 7.6); [2, 6, 4, 0].forEach((i, k) => tl.to(C[i], { backgroundColor: '#FFC21A', duration: .2 }, 7.8 + k * .3).set(md, { textContent: ['ג _ _ _', 'ג ח _ _', 'ג ח ל _', 'ג ח ל ת'][k] }, 7.8 + k * .3)); tl.set(who, { textContent: 'פגיעה! הסבב לאש' }, 9.1).to({}, { duration: 1.8 });
  },
};

function pricing() {
  const r = $('#ppl'), o = $('#pplout'), pick = $('#pick'); let last;
  const up = () => { const n = +r.value, p = PLANS.find((x) => n <= x[1]); o.textContent = n; if (p === last) return; last = p;
    pick.innerHTML = `<h2>${p[0]}</h2><p class="price n" style="margin:10px 0 4px">${p[2]} ₪</p><p>עד ${p[1]} משתתפים, ${p[3]}. משחקים כל חודש? המנוי החודשי ב-39 ₪.</p>${go('account', 'בחירה בחבילה', 'go big')}`;
    if (!calm.matches) gsap.from('#pick .price', { y: 14, opacity: 0, duration: .28, overwrite: true }); };
  on(r, 'input', up); up();
}
function faq() {
  $$('.q1 button').forEach((b) => on(b, 'click', () => {
    const o = b.getAttribute('aria-expanded') !== 'true', a = document.getElementById(b.getAttribute('aria-controls'));
    b.setAttribute('aria-expanded', o); a.inert = !o;
    gsap.to(a, { height: o ? 'auto' : 0, duration: calm.matches ? 0 : o ? .32 : .22, ease: 'power3.out', overwrite: true, onComplete: () => ScrollTrigger.refresh() });
  }));
}
function bank() {
  const rows = $$('#qs li');
  $$('#filters button').forEach((b) => on(b, 'click', () => {
    $$('#filters button').forEach((x) => x.setAttribute('aria-pressed', x === b));
    const s = Flip.getState(rows); rows.forEach((r) => r.style.setProperty('display', b.dataset.f && r.dataset.t !== b.dataset.f ? 'none' : 'grid', 'important'));
    if (!calm.matches) Flip.from(s, { duration: .26, ease: 'power3.out', onEnter: (e) => gsap.fromTo(e, { opacity: 0 }, { opacity: 1, duration: .2 }) });
  }));
}
function editor() {
  const saved = $('#saved'), root = $('.ed > div');
  const dirty = () => { saved.textContent = 'יש שינויים שלא נשמרו'; $$('.chap', root).forEach((c) => { $('.cnt', c).textContent = `${$$('.item', c).length} שאלות`; const w = $('.warn', c), ok = $('[data-type=boom],[data-type=mines]', c); if (ok) w?.remove(); else if (!w) c.insertAdjacentHTML('beforeend', NOBOOM); }); };
  const flip = (els, change) => { const s = Flip.getState(els); change(); if (!calm.matches) Flip.from(s, { duration: .26, ease: 'power3.inOut' }); dirty(); };
  const edit = (li) => { const b = $('b', li), i = document.createElement('input'); i.value = b.textContent; i.setAttribute('aria-label', 'נוסח השאלה'); b.replaceWith(i); i.focus(); i.select(); let done;
    const end = () => { if (done) return; done = 1; b.textContent = i.value.trim() || b.textContent; i.replaceWith(b); dirty(); }; i.onblur = end; i.onkeydown = (e) => { if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); end(); $('[data-ed]', li).focus(); } }; };
  const add = (ol, t, q) => { ol.insertAdjacentHTML('beforeend', itemRow([t, q])); const li = ol.lastElementChild; if (!calm.matches) gsap.from(li, { y: 14, opacity: 0, duration: .22 }); dirty(); return li; };
  on(root, 'click', (e) => {
    const b = e.target.closest('button'), li = e.target.closest('li'); if (!b) return;
    if (b.dataset.mv) { const sib = b.dataset.mv < 0 ? li.previousElementSibling : li.nextElementSibling; if (sib) flip([li, sib], () => { b.dataset.mv < 0 ? sib.before(li) : sib.after(li); b.focus(); }); }
    else if ('ed' in b.dataset) edit(li);
    else if ('del' in b.dataset) { const ol = li.parentElement, nx = li.nextElementSibling, rest = $$('.item', root); flip(rest.filter((x) => x !== li), () => li.remove()); ($('.acts button', nx || ol) || $('#save')).focus(); toast('השאלה נמחקה', () => { flip($$('.item', root), () => nx ? nx.before(li) : ol.append(li)); }); }
    else if ('addboom' in b.dataset) edit(add($('ol', b.closest('.chap')), 'boom', 'כמה שנים חי מתושלח?'));
  });
  $$('[data-add]').forEach((b) => on(b, 'click', () => { const li = add($$('ol', root).at(-1), b.dataset.add, 'שאלה חדשה'); li.scrollIntoView({ block: 'center' }); edit(li); }));
  on($('#save'), 'click', () => { saved.textContent = 'הכול שמור'; toast('המשחק נשמר'); });
  on($('#lobby'), 'click', () => { const w = $$('.warn', root).map((x) => $('h2', x.closest('.chap')).textContent), open = () => { location.hash = 'host'; };
    if (w.length) ask('לפתוח בלי שאלת בום?', `חסרה שאלת בום: ${w.join(', ')}. בלעדיה הפרק יסתיים בלי הכרעה. אפשר להוסיף אותה עכשיו.`, 'לפתוח בכל זאת', open); else open(); });
}
// הקונסולה: החדר מתחמם ככל שהשעון רץ. מקש ראשי אחד מוביל את הערב.
// הגנות: לחיצה כפולה לא מדלגת על שלב, סגירה לפני שכולם ענו דורשת לחיצה שנייה, והקפאה תמיד זמינה
function host() {
  const key = $('#mainkey'), fz = $('#fz'), note = $('#hnote'), clock = $('#clock'), board = $('#board'), room = $('#host'), A = $$('.answers li'), q = calm.matches ? 0 : 1, ALL = 48;
  const start = [...board.children].map((li) => [li, $('.n', li).textContent]);
  let step = 0, run, lock = 0, armed, frozen = false; const t = { v: 20, n: 0 };
  const label = (x) => { key.textContent = x; key.classList.remove('ask'); clearTimeout(armed); armed = 0; };
  const paint = () => { clock.textContent = Math.ceil(t.v); const n = Math.round(t.n); if (!armed && !frozen) note.textContent = `השעון רץ. ${n} מתוך ${ALL} ענו.`; };
  const close = () => { run.pause(); step = 2; lock = Date.now() + 700; label('חשיפת התשובה'); fz.disabled = true; note.textContent = `המענה נסגר. ${Math.round(t.n)} מתוך ${ALL} ענו.`; };
  const freeze = () => { if (step !== 1) return; frozen = !frozen; run.paused(frozen); fz.setAttribute('aria-pressed', frozen); fz.textContent = frozen ? 'המשך' : 'הקפאה'; room.classList.toggle('ice-on', frozen); key.disabled = frozen; if (frozen) { label('סגירת המענה'); note.textContent = 'המשחק קפוא. השעון עומד, והשחקנים מחכים על הקו.'; } else paint(); };
  const reset = () => { step = 0; frozen = false; key.disabled = false; fz.textContent = 'הקפאה'; fz.setAttribute('aria-pressed', false); room.classList.remove('ice-on'); run?.kill(); t.v = 20; t.n = 0; clock.textContent = 20; fz.disabled = true; label('פתיחה למענה'); note.textContent = 'השאלה מוצגת על המסך. 48 שחקנים מחכים.'; gsap.to(room, { backgroundColor: '#EAF6FD', duration: .5 * q });
    A.forEach((li) => { gsap.to($('i', li), { scaleX: 0, duration: .25 * q }); $('em', li).textContent = ''; }); const s = Flip.getState(board.children); start.forEach(([li, p]) => { $('.n', li).textContent = p; li.classList.remove('out'); board.append(li); }); if (q) Flip.from(s, { duration: .4 }); };
  const press = () => {
    if (Date.now() < lock || frozen) return;
    if (step === 1 && t.n < ALL - .5 && !armed) { key.classList.add('ask'); key.textContent = 'לסגור עכשיו? לחצו שוב'; note.textContent = `רק ${Math.round(t.n)} מתוך ${ALL} ענו.`; lock = Date.now() + 450; armed = setTimeout(() => { armed = 0; if (step === 1) label('סגירת המענה'); }, 3500); return; }
    lock = Date.now() + 700;
    if (step === 0) { step = 1; label('סגירת המענה'); fz.disabled = false; run?.kill();
      run = gsap.timeline({ onComplete: close, onUpdate: paint }).to(t, { v: 0, duration: 20, ease: 'none' }, 0).to(t, { n: ALL, duration: 17, ease: 'power1.out' }, .8).fromTo(room, { backgroundColor: '#EAF6FD' }, { keyframes: { backgroundColor: ['#EAF6FD', '#FFF3CF', '#FFD25A', '#FF9F43'], ease: 'none' }, duration: 20, ease: 'none' }, 0);
    } else if (step === 1) close();
    else if (step === 2) { step = 3; label('השאלה הבאה'); const n = Math.round(t.n), share = A.map((li) => Math.floor(li.dataset.n / ALL * n)); share[1] += n - share.reduce((a, b) => a + b, 0); note.textContent = `${share[1]} פגעו בדיוק. שני המקומות האחרונים קפאו ויצאו מהפרק.`;
      A.forEach((li, i) => { gsap.to($('i', li), { scaleX: share[i] / Math.max(1, share[1]), duration: .6 * q, ease: 'power3.inOut', delay: i * .04 * q }); $('em', li).textContent = `${share[i]} ענו`; });
      const plus = { 'יוסף': 60, 'מרים': 195, 'נתן': 20, 'חנה': 190, 'אליהו': 198, 'לאה': 10, 'פנחס': 185 }, s = Flip.getState(board.children);
      start.map(([li, p]) => [li, +p.replace(/,/g, '') + plus[li.dataset.id]]).sort((a, b) => b[1] - a[1]).forEach(([li, p], i) => { $('.n', li).textContent = p.toLocaleString(); li.classList.toggle('out', i > 4); board.append(li); });
      if (q) Flip.from(s, { duration: .5, ease: 'power3.inOut', stagger: .03 });
    } else reset();
  };
  fz.disabled = true;
  on(key, 'click', press); on(fz, 'click', (e) => { freeze(); if (e.detail && !frozen) key.focus({ preventScroll: true }); }); // אחרי עכבר, רווח חוזר להיות השלב הבא
  on(document, 'keydown', (e) => { if (e.repeat || $('dialog[open]') || e.target.closest('input,select,textarea,summary,a')) return; if (e.key === ' ' && !e.target.closest('button')) { e.preventDefault(); press(); } else if (e.code === 'KeyF') { e.preventDefault(); freeze(); } });
  $$('[data-ask]').forEach((b) => on(b, 'click', () => { const [h, p, o] = b.dataset.ask.split('|'); ask(h + '?', p, o, () => { if (h === 'סיום הערב') location.hash = 'games'; else { reset(); toast(h === 'איפוס נקודות' ? 'הנקודות אופסו' : 'המשחק חזר להתחלה'); } }); }));
  on($('#jump'), 'change', (e) => { const v = e.target.value; e.target.value = ''; if (v) ask('לעבור לשאלה?', `${v}. התשובות לשאלה הנוכחית יימחקו.`, 'כן, לעבור', () => { reset(); toast(`מוכנה לפתיחה: ${v}`); }); });
  ctxOff(() => { clearTimeout(armed); run?.kill(); });
}

// ---------- מפת הסקיצה ----------
const map = $('#map');
map.innerHTML = `<div id="maplist">${m([[0, 'האתר הציבורי'], [1, 'האזור האישי והניהול']], ([g, h]) => `<h3>${h}</h3><ul>${m(Object.entries(P).filter(([, p]) => p.g === g), ([k, p]) => `<li><a href="#${k}">${p.t}</a></li>`)}</ul>`)}<p style="font-size:15px;margin-top:12px">סקיצה: שמות, משחקים ומספרים באזור האישי הם לדוגמה.</p></div><button class="key sm" aria-expanded="false" aria-controls="maplist">כל המסכים</button>`;
const mb = $('#map > button');
function closeMap() { map.classList.remove('open'); mb.setAttribute('aria-expanded', false); }
mb.onclick = () => mb.setAttribute('aria-expanded', map.classList.toggle('open'));
map.addEventListener('click', (e) => e.target.closest('a') && closeMap());
addEventListener('keydown', (e) => { if (e.key === 'Escape') { closeMap(); if (top.classList.contains('open')) { top.classList.remove('open'); $('#burger').setAttribute('aria-expanded', false); $('#burger').focus(); } } });

go2(location.hash.slice(1) || 'home', true);
}
