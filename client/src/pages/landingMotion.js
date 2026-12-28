import { createStar } from './landingStar.js';

// דף הבית זז עם הגלילה (Landing.jsx קורא ל-startLandingMotion, רק בדף הבית).
// העיצוב עצמו לא משתנה: כל אלמנט מגיע למקום ולמראה הרגילים שלו, ומרגע שהגיע – הסגנונות שהוספנו נמחקים.
// הכול לפי מיקום הגלילה (לא לפי זמן), ולכן אפשר לגלול קדימה ואחורה. מי שביקש פחות תנועה במכשיר – מקבל את הדף הרגיל.
// - המסך של ההדמיה מזדקף; הכותרות נבנות מילה אחר מילה; כרטיסי השאלות נפרשים כמו חבילת קלפים;
//   "למה 7-בום" נחשף כמו בקו אש; "רוצים לדעת עוד" נפתח כמו תריס; הבלוג – כמו דפים שמתהפכים.
// - מלווה (landingStar.js): ה-💥 של הכותרת הראשית חי ובוער מרגע הטעינה. בגלילה הוא יוצא ממקומו, מצייר את הקו
//   שמתחת לכל כותרת, גדל בדרך – ועל כפתור ההרשמה: בום. (אין 💥 בכותרת שנערכה? הוא יוצא מתחת ללוגו.)

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const mix = (a, b, t) => a + (b - a) * t;
const out = (t) => 1 - (1 - t) ** 3;
const back = (t) => 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2;
const CLEAR = ['transform', 'opacity', 'transformOrigin', 'maskImage', 'webkitMaskImage', 'zIndex', 'willChange', 'transition', 'translate', 'scale'];

// המיקום בדף בלי הזזות (offsetTop לא מושפע מ-transform)
function place(el, root) {
  let x = 0, y = 0;
  for (let e = el; e && e !== root; e = e.offsetParent) { x += e.offsetLeft; y += e.offsetTop; }
  return { x, y, w: el.offsetWidth, h: el.offsetHeight };
}

// עקומה חלקה בין נקודות, בלי "לעבור" אותן (Fritsch–Carlson)
function curve(P, key) {
  const n = P.length, d = [], m = [];
  for (let i = 0; i < n - 1; i++) d.push((P[i + 1][key] - P[i][key]) / (P[i + 1].s - P[i].s));
  for (let i = 0; i < n; i++) m.push(i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]));
  return (s) => {
    if (s <= P[0].s) return P[0][key];
    if (s >= P[n - 1].s) return P[n - 1][key];
    let i = 0; while (s > P[i + 1].s) i++;
    const h = P[i + 1].s - P[i].s, t = (s - P[i].s) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * P[i][key] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * P[i + 1][key] + (t3 - t2) * h * m[i + 1];
  };
}

// פיצול טקסט למילים (הטקסט עצמו נשאר זהה לקוראי מסך: המילים והרווחים נשמרים כרגיל)
function words(el) {
  const text = el.textContent, spans = [];
  if (el.children.length) return null;
  el.textContent = '';
  text.split(/(\s+)/).forEach((w) => {
    if (!w.trim()) { el.append(w); return; }
    const s = document.createElement('span'); s.className = 'lm-w'; s.textContent = w; el.append(s); spans.push(s);
  });
  return { spans, undo: () => { if (spans[0]?.isConnected) el.textContent = text; } };
}

export function startLandingMotion(root) {
  if (!root || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return () => {};
  const $ = (q, el = root) => el.querySelector(q), $$ = (q, el = root) => [...el.querySelectorAll(q)];
  const undo = [], items = [], titles = [];
  let vh = 0, vw = 0, max = 0, cur = window.scrollY, starS = cur, last = 0, raf = 0, path = null, boomed = false, show = 1, hero = null, land = 0, lit = [], path0 = null, lived = false;
  root.classList.add('lm');

  // apply(e, p): p=0 לפני הכניסה, p=1 במקום. from/to – מתי בגלילה (חלק מגובה המסך, של ראש האלמנט)
  const item = (el, apply, opt = {}) => { if (el) items.push({ el, apply, from: 0.98, to: 0.6, late: 0, base: el, p: -1, ...opt }); };

  // ---- כותרות: מילה אחר מילה, מכחול קר לצבע הרגיל; הקו שמתחת מצויר כשהכוכב עובר ----
  $$('main .ln-h2').forEach((h) => {
    const w = words(h); if (!w) return;
    undo.push(w.undo);
    const n = w.spans.length;
    item(h, (el, p) => w.spans.forEach((s, i) => {
      const q = out(clamp(p * (1 + n * 0.22) - i * 0.22));
      s.style.cssText = q >= 1 ? '' : `opacity:${q};transform:translateY(${(1 - q) * 0.9}em) rotate(${(1 - q) * -7}deg);color:color-mix(in srgb,#4FB3E8 ${(1 - q) * 100}%,var(--ln-navy))`;
    }), { from: 0.98, to: 0.66 });
    titles.push({ el: h });
  });
  // ---- שורות ההסבר: נקראות מילה אחר מילה ----
  $$('main .ln-section .ln-lead').forEach((l) => {
    const w = words(l); if (!w) return;
    undo.push(w.undo);
    const n = w.spans.length;
    item(l, (el, p) => w.spans.forEach((s, i) => { const q = clamp(p * 1.5 * n / 3 - (i * 0.5 * n / 3 * 2) / n); s.style.opacity = q >= 1 ? '' : 0.12 + q * 0.88; }), { from: 0.95, to: 0.66 });
  });

  // ---- פתיחה: הלוגו והטקסט נפרדים לעומק, והמסך מזדקף ----
  const depth = [['.ln-hero-logo', 0.2], ['.ln-h1', 0.13], ['.ln-hero-sub', 0.075], ['.ln-hero .ln-cta', 0.035]].map(([q, k]) => [$(q), k]).filter(([el]) => el);
  const screen = $('.ln-hero .ln-reel-frame');
  $$('.ln-hero .ln-reel-shots li').forEach((li, i) => item(li, (el, p) => { const q = back(p); el.style.opacity = p; el.style.transform = `translateY(${(1 - q) * 26}px) scale(${mix(0.7, 1, q)})`; }, { from: 1, to: 0.84, late: i * 0.012 }));

  // ---- השאלות המיוחדות: חבילת קלפים שנפרשת ----
  const deck = $$('.ln-uniq-list > li');
  deck.forEach((li, i) => {
    const icon = $('.ln-uniq-icon', li), card = $('.ln-uniq-card', li);
    item(li, (el, p, m) => {
      const q = out(p), r = 1 - q, turn = deck.length > 1 ? i - (deck.length - 1) / 2 : 0;
      el.style.zIndex = String(10 - i);
      el.style.transform = m.row ? `translate(${m.dx * r}px,${r * 70 + Math.abs(turn) * r * 10}px) rotate(${-turn * 7 * r}deg)` : `translate(${(i % 2 ? -1 : 1) * r * vw * 0.5}px,${r * 40}px) rotate(${(i % 2 ? -1 : 1) * r * 9}deg)`;
      el.style.opacity = clamp(p * 5);
      const k = back(clamp((p - 0.55) / 0.45)); if (icon) icon.style.transform = p >= 1 ? '' : `scale(${mix(0.3, 1, k)}) rotate(${(1 - k) * 70}deg)`;
      card?.classList.toggle('lm-in', p >= 1);
    }, { from: 0.98, to: 0.5 });
  });
  $$('.ln-uniq-more, .ln-blog-more, .ln-final .ln-cta').forEach((e) => item(e, (el, p) => { const q = out(p); el.style.opacity = q; el.style.transform = `translateY(${(1 - q) * 34}px)`; }, { from: 0.98, to: 0.78 }));

  // ---- למה 7-בום: כל כרטיס נחשף מאחורי קו אש, מימין לשמאל ----
  $$('.ln-features > .ln-feature').forEach((li) => {
    const edge = document.createElement('i'); edge.className = 'lm-edge'; edge.setAttribute('aria-hidden', 'true'); li.append(edge); undo.push(() => edge.remove());
    item(li, (el, p, m) => {
      const x = mix(-14, 118, p), g = `linear-gradient(to left,#000 ${x - 12}%,transparent ${x + 6}%)`;
      el.style.webkitMaskImage = g; el.style.maskImage = g; el.style.transform = `translateX(${(1 - out(p)) * -36}px)`;
      edge.style.right = `${x - 8}%`; edge.style.opacity = p > 0 && p < 1 ? 1 : 0; void m;
    }, { from: 0.96, to: 0.6, col: 0.07 });
  });

  // ---- רוצים לדעת עוד: תריס שנפתח. הבלוג: דפים שמתהפכים ----
  $$('#more .ln-explore > li').forEach((li) => item(li, (el, p) => {
    const q = out(p); el.style.transformOrigin = '50% 0'; el.style.transform = `perspective(900px) translateY(${(1 - q) * 30}px) rotateX(${(1 - q) * -78}deg)`; el.style.opacity = clamp(p * 2.4);
  }, { from: 0.96, to: 0.58, col: 0.05 }));
  $$('#blog-teaser .ln-explore > li').forEach((li) => item(li, (el, p) => {
    const q = out(p); el.style.transformOrigin = '100% 50%'; el.style.transform = `perspective(1300px) rotateY(${(1 - q) * 82}deg)`; el.style.opacity = clamp(p * 2.4);
  }, { from: 0.96, to: 0.58, col: 0.06 }));

  const star = createStar(root);
  // ה-💥 שבכותרת: התו נשאר בטקסט ותופס את מקומו, והציור החי מוצג במקומו
  const h1 = $('.ln-h1'); let mark = null, born = 0;
  if (star && h1 && !h1.children.length && h1.textContent.includes('💥')) {
    const text = h1.textContent, at = text.indexOf('💥');
    mark = document.createElement('span'); mark.className = 'lm-mark'; mark.textContent = '💥';
    h1.textContent = ''; h1.append(text.slice(0, at), mark, text.slice(at + 2));
    undo.push(() => { if (mark.isConnected) h1.textContent = text; });
  }
  const button = $('.ln-final .ln-btn-primary') || $('.ln-final .ln-h2');

  // ---------- מדידה ----------
  function measure() {
    vh = window.innerHeight; vw = root.clientWidth; const top0 = root.getBoundingClientRect().top + window.scrollY;
    max = Math.max(0, document.documentElement.scrollHeight - vh);
    const P = (el) => { const r = place(el, root); return { ...r, y: r.y + top0 }; };
    const D = deck.map((li) => P(li)), rowY = D[0]?.y, row = D.length > 1 && D.every((r) => Math.abs(r.y - rowY) < 4);
    const cx = row ? (D[0].x + D[0].w / 2 + D[D.length - 1].x + D[D.length - 1].w / 2) / 2 : 0;
    for (const m of items) {
      const r = P(m.el), di = deck.indexOf(m.el);
      if (di >= 0) { m.row = row; m.dx = cx - (r.x + r.w / 2); }
      // כמה בשורה, מימין לשמאל: כל עמודה מתחילה קצת אחרי הקודמת
      const late = m.late + (m.col ? m.col * Math.round((vw - r.x - r.w) / Math.max(1, r.w)) : 0);
      m.s1 = Math.min(r.y - vh * (m.to - late), max - 4); m.s0 = Math.min(r.y - vh * (m.from - late), m.s1 - vh * 0.14); m.p = -1;
      if (m.s1 <= 0) { m.s0 = -2; m.s1 = -1; }
    }
    if (screen) { const r = P(screen); hero = { end: Math.max(120, r.y + r.h / 2 - vh / 2) }; }
    if (star) { star.size(); track(P); }
  }

  // המסלול של הכוכב: נקודות בדף, ומתי בגלילה מגיעים לכל אחת
  function track(P) {
    const wrap = P($('.ln-hero .ln-wrap')), side = Math.min(54, Math.max(4, (vw - wrap.w) / 2)), L = wrap.x - side * 0.62, R = wrap.x + wrap.w + side * 0.62;
    const pts = [], add = (x, y, f = 0.56) => pts.push({ s: y - vh * f, x, y });
    const home = mark && P(mark);
    if (home) { pts.push({ s: 0, x: home.x + home.w / 2, y: home.y + home.h / 2 }); path0 = home; }
    const logo = home ? null : $('.ln-hero-logo svg'), lg = logo && P(logo.parentElement), rect = logo?.getBoundingClientRect();
    if (lg) pts.push({ s: 0, x: lg.x + lg.w / 2 + rect.width * 0.246, y: lg.y + lg.h * 0.965 });
    const rf = screen && P(screen);
    if (rf) { pts.push({ s: vh * 0.1, x: R - (vw > 1200 ? 90 : 6), y: Math.min(rf.y - 60, vh * 0.62) }); add(rf.x + rf.w + (vw > 1200 ? 36 : 6), rf.y + rf.h * 0.45, 0.5); add(rf.x + rf.w * 0.9, rf.y + rf.h + 90, 0.6); }
    titles.forEach((t, i) => {
      const h = P(t.el), y = h.y + h.h - 2, c = h.x + h.w / 2, right = i % 2 === 0, half = 44; t.right = right;
      add(c + (right ? 1 : -1) * half, y, 0.62); t.s0 = pts[pts.length - 1].s;
      pts.push({ s: t.s0 + vh * 0.09, x: c + (right ? -1 : 1) * half, y: y + 1 }); t.s1 = t.s0 + vh * 0.09;
      if (i === titles.length - 1) return;
      const sec = t.el.closest('.ln-section'), list = $('ul', sec), r = list ? P(list) : h, g = right ? L : R;
      add(g, r.y + Math.min(70, r.h * 0.2), 0.56); add(g, r.y + r.h - 30, 0.5);
    });
    const b = P(button); land = Math.min(b.y + b.h / 2 - vh * 0.55, max - 6);
    pts.push({ s: land, x: b.x + b.w / 2, y: b.y + b.h / 2 });
    // סדר עולה תמיד, וכולן בתוך טווח הגלילה (בסוף הדף אין לאן להמשיך לגלול)
    for (let i = pts.length - 2, lim = land; i >= 0; i--) { lim -= vh * 0.05; pts[i].s = Math.min(pts[i].s, lim); lim = pts[i].s; }
    pts[0].s = 0; for (let i = 1; i < pts.length; i++) pts[i].s = Math.max(pts[i].s, pts[i - 1].s + 1);
    const N = titles.length; titles.forEach((t, i) => { if (i === N - 1) { t.s0 = pts[pts.length - 3].s; t.s1 = pts[pts.length - 2].s; } });
    path = { x: curve(pts, 'x'), y: curve(pts, 'y') };
    const heroEl = $('.ln-hero'); path.dark = heroEl ? heroEl.offsetTop + heroEl.offsetHeight : 0;
    lit = $$('.ln-uniq-card, .ln-feature, .ln-explore-card').map((el) => ({ el, ...P(el.closest('li')), v: 0 }));
  }

  // ---------- ציור ----------
  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016), y = window.scrollY; last = now;
    const prev = cur; cur += (y - cur) * (1 - Math.exp(-dt * 11)); if (Math.abs(y - cur) < 0.3) cur = y;
    if (cur !== prev || items.some((m) => m.p < 0)) {
      for (const m of items) {
        const p = m.forced ? 1 : clamp((cur - m.s0) / (m.s1 - m.s0)); if (p === m.p) continue;
        m.p = p; if (p < 1) m.el.style.transition = 'none';
        m.apply(m.el, p, m); if (p === 1) CLEAR.forEach((k) => { m.el.style[k] = ''; });
      }
      if (hero && screen) {
        const p = out(clamp(cur / hero.end)), r = 1 - p, small = vw < 700; screen.style.transform = r <= 0.001 ? '' : `perspective(1300px) translateY(${r * (small ? 6 : 14)}px) rotateX(${r * (small ? 13 : 19)}deg) scale(${1 - r * 0.07})`; screen.style.transformOrigin = '50% 100%';
        if (cur < vh * 1.4) depth.forEach(([el, k]) => { el.style.translate = cur > 1 ? `0 ${-cur * k}px` : ''; });
      }
    }
    if (!star || !path) return;
    const sPrev = starS; starS += (y - starS) * (1 - Math.exp(-dt * 6.5)); if (Math.abs(y - starS) < 0.3) starS = y;
    const X = path.x(starS), Y = path.y(starS), heat = clamp(starS / Math.max(1, land));
    if (!born && now > 0) born = now + 450;                       // הכותרת מגיעה, ואז ה-💥 נדלק
    const age = clamp((now - born) / 650), pop = age <= 0 ? 0 : 1 + 2.7 * (age - 1) ** 3 + 1.7 * (age - 1) ** 2;
    if (age > 0 && !lived) { lived = true; if (starS < vh * 0.3) star.burst(X, Y - y, 0.28); }
    titles.forEach((t) => { const q = clamp((starS - t.s0) / (t.s1 - t.s0)); if (q !== t.q) { t.q = q; t.el.style.setProperty('--lm-line', q); t.el.style.setProperty('--lm-org', t.right ? '100%' : '0%'); } });
    const arrive = starS >= land - 3;
    if (arrive && !boomed) { boomed = true; show = 0; star.burst(X, Y - y); button.classList.add('lm-boom'); }
    if (boomed && starS < land - vh * 0.12) { boomed = false; button.classList.remove('lm-boom'); }
    if (!boomed) show = Math.min(1, show + dt * 3);
    const near = clamp(1 - (land - starS) / (vh * 0.12)), beat = 1 + near * 0.35 + Math.sin(now / 420) * 0.02;
    star.draw(now, dt, { x: X, y: Y - y, heat, scale: mix(path0 ? star.fit(path0.w * 1.36) : 0.3, mix(0.6, 0.84, heat), clamp(starS / (vh * 0.3))) * beat * pop, show, dark: Y < path.dark ? 1 : 0, scrolled: y - (frame.y ?? y) });
    frame.y = y;
    // האור של הכוכב על הכרטיסים שהוא עובר לידם
    if (starS !== sPrev || lit.some((c) => c.v)) lit.forEach((c) => {
      const dx = Math.max(c.x - X, 0, X - c.x - c.w), dy = Math.max(c.y - Y, 0, Y - c.y - c.h), v = boomed ? 0 : Math.round(clamp(1 - Math.hypot(dx, dy) / 190) * 50) / 50; if (v === c.v) return;
      c.v = v; c.el.classList.toggle('lm-lit', v > 0); c.el.style.setProperty('--lm-v', v); c.el.style.setProperty('--lm-x', `${clamp((X - c.x) / c.w) * 100}%`); c.el.style.setProperty('--lm-y', `${clamp((Y - c.y) / c.h) * 100}%`); c.el.style.setProperty('--lm-c', '255,138,31');
    });
  }

  // מקלדת: אלמנט שקיבל פוקוס מוצג במלואו מיד
  const onFocus = (e) => items.forEach((m) => { if (m.el.contains(e.target)) { m.forced = true; m.p = -1; } });
  const ro = new ResizeObserver(() => measure());
  const vis = () => { cancelAnimationFrame(raf); if (!document.hidden) { last = performance.now(); raf = requestAnimationFrame(frame); } };
  root.addEventListener('focusin', onFocus); window.addEventListener('resize', measure); document.addEventListener('visibilitychange', vis);
  ro.observe($('main')); measure(); vis();

  return () => {
    cancelAnimationFrame(raf); ro.disconnect(); star?.remove(); root.classList.remove('lm');
    root.removeEventListener('focusin', onFocus); window.removeEventListener('resize', measure); document.removeEventListener('visibilitychange', vis);
    items.forEach((m) => CLEAR.forEach((k) => { m.el.style[k] = ''; })); depth.forEach(([el]) => { el.style.translate = ''; }); if (screen) screen.style.transform = '';
    lit.forEach((c) => c.el.classList.remove('lm-lit')); $$('.lm-in').forEach((e) => e.classList.remove('lm-in')); $$('.ln-uniq-icon').forEach((e) => { e.style.transform = ''; });
    titles.forEach((t) => t.el.style.removeProperty('--lm-line')); undo.forEach((f) => f());
  };
}
