// דף הבית זז עם הגלילה (Landing.jsx קורא ל-startLandingMotion, רק בדף הבית).
// העיצוב עצמו לא משתנה: כל אלמנט מגיע למקום ולמראה הרגילים שלו, ומרגע שהגיע – הסגנונות שהוספנו נמחקים.
// הכניסה מתקדמת עם הגלילה, ומרגע שאלמנט נפתח הוא נשאר פתוח: בגלילה חזרה למעלה רק עומק הפתיחה (הלוגו והטקסט) זז בחזרה. מי שביקש פחות תנועה במכשיר – מקבל את הדף הרגיל.
// - המסך של ההדמיה מזדקף; הכותרות נבנות מילה אחר מילה; כרטיסי השאלות נפרשים כמו חבילת קלפים;
//   "למה 7-בום" נחשף כמו בקו אש; "רוצים לדעת עוד" נפתח כמו תריס; הבלוג – כמו דפים שמתהפכים.

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const mix = (a, b, t) => a + (b - a) * t;
const out = (t) => 1 - (1 - t) ** 3;
const back = (t) => 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2;
const opened = new WeakSet();   // מה שכבר נפתח, גם אם התנועה מופעלת מחדש (הבלוג מגיע באיחור)
const CLEAR = ['transform', 'opacity', 'transformOrigin', 'maskImage', 'webkitMaskImage', 'zIndex', 'willChange', 'transition', 'translate', 'scale'];

// המיקום בדף בלי הזזות (offsetTop לא מושפע מ-transform)
function place(el, root) {
  let x = 0, y = 0;
  for (let e = el; e && e !== root; e = e.offsetParent) { x += e.offsetLeft; y += e.offsetTop; }
  return { x, y, w: el.offsetWidth, h: el.offsetHeight };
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
  let vh = 0, vw = 0, max = 0, cur = window.scrollY, last = 0, raf = 0, hero = null, up = 0;
  root.classList.add('lm');

  // apply(e, p): p=0 לפני הכניסה, p=1 במקום. from/to – מתי בגלילה (חלק מגובה המסך, של ראש האלמנט)
  const item = (el, apply, opt = {}) => { if (el) items.push({ el, apply, from: 0.98, to: 0.6, late: 0, base: el, p: -1, best: opened.has(el) ? 1 : 0, ...opt }); };

  // ---- כותרות: מילה אחר מילה, מכחול קר לצבע הרגיל; הקו שמתחת נמתח אחרי המילים ----
  $$('main .ln-h2').forEach((h) => {
    const w = words(h); if (!w) return;
    undo.push(w.undo);
    const n = w.spans.length;
    item(h, (el, p) => { el.style.setProperty('--lm-line', out(clamp((p - 0.45) / 0.55))); w.spans.forEach((s, i) => {
      const q = out(clamp(p * (1 + n * 0.22) - i * 0.22));
      s.style.cssText = q >= 1 ? '' : `opacity:${q};transform:translateY(${(1 - q) * 0.9}em) rotate(${(1 - q) * -7}deg);color:color-mix(in srgb,#4FB3E8 ${(1 - q) * 100}%,var(--ln-navy))`;
    }); }, { from: 0.98, to: 0.66 });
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
      if (p >= 1 && !opened.has(li)) card?.classList.add('lm-in');
    }, { from: 0.98, to: 0.5 });
  });
  $$('.ln-uniq-more, .ln-blog-more, .ln-final .ln-cta').forEach((e) => item(e, (el, p) => { const q = out(p); el.style.opacity = q; el.style.transform = `translateY(${(1 - q) * 34}px)`; }, { from: 0.98, to: 0.78 }));

  // ---- שורת המשחקים המוכנים ----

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
  }

  // ---------- ציור ----------
  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016), y = window.scrollY; last = now;
    const prev = cur; cur += (y - cur) * (1 - Math.exp(-dt * 11)); if (Math.abs(y - cur) < 0.3) cur = y;
    if (cur !== prev || items.some((m) => m.p < 0 || (m.best >= 0.5 && m.best < 1))) {
      for (const m of items) {
        // לא חוזרים אחורה; ומחצי הדרך האלמנט משלים לבד, כדי שלא יישאר חצי פתוח
        if (m.forced) m.best = 1;
        else if (m.best < 1) { m.best = Math.max(m.best, clamp((cur - m.s0) / (m.s1 - m.s0))); if (m.best >= 0.5) m.best = Math.min(1, m.best + dt / 0.6); }
        const p = m.best; if (p === m.p) continue;
        m.p = p; if (p < 1) m.el.style.transition = 'none';
        m.apply(m.el, p, m); if (p === 1) { opened.add(m.el); CLEAR.forEach((k) => { m.el.style[k] = ''; }); }
      }
      if (hero && screen) {
        up = Math.max(up, clamp(cur / hero.end)); if (up >= 1) opened.add(screen); const p = opened.has(screen) ? 1 : out(up), r = 1 - p, small = vw < 700; screen.style.transform = r <= 0.001 ? '' : `perspective(1300px) translateY(${r * (small ? 6 : 14)}px) rotateX(${r * (small ? 13 : 19)}deg) scale(${1 - r * 0.07})`; screen.style.transformOrigin = '50% 100%';
        if (cur < vh * 1.4) depth.forEach(([el, k]) => { el.style.translate = cur > 1 ? `0 ${-cur * k}px` : ''; });
      }
    }
  }

  // מקלדת: אלמנט שקיבל פוקוס מוצג במלואו מיד
  const onFocus = (e) => items.forEach((m) => { if (m.el.contains(e.target)) { m.forced = true; m.p = -1; } });
  const ro = new ResizeObserver(() => measure());
  const vis = () => { cancelAnimationFrame(raf); if (!document.hidden) { last = performance.now(); raf = requestAnimationFrame(frame); } };
  root.addEventListener('focusin', onFocus); window.addEventListener('resize', measure); document.addEventListener('visibilitychange', vis);
  ro.observe($('main')); measure(); vis();

  return () => {
    cancelAnimationFrame(raf); ro.disconnect(); root.classList.remove('lm');
    root.removeEventListener('focusin', onFocus); window.removeEventListener('resize', measure); document.removeEventListener('visibilitychange', vis);
    items.forEach((m) => CLEAR.forEach((k) => { m.el.style[k] = ''; })); depth.forEach(([el]) => { el.style.translate = ''; }); if (screen) screen.style.transform = '';
    $$('.lm-in').forEach((e) => e.classList.remove('lm-in')); $$('.ln-uniq-icon').forEach((e) => { e.style.transform = ''; });
    titles.forEach((t) => t.el.style.removeProperty('--lm-line')); undo.forEach((f) => f());
  };
}
