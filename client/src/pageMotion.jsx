import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Routes, useLocation, useNavigationType } from 'react-router';
import { NavTypeContext } from './navType.js';
import { LANDING_PAGES } from './pages/Landing.jsx';

// מעבר בין דפי האתר הציבוריים: הסרגל נשאר במקום והדף החדש מתגלה ברכות מעל הקודם (View Transitions).
// לאזור האישי ולניהול יש מעבר משלהם (page-anim ב-classic.css), ולפרסומת הצד – promoMove.js.
// דפדפן בלי תמיכה, "הפחתת תנועה", או חזרה אחורה – הדף מתחלף מיד. העיצוב: ‎.is-page-move ב-landing.css
const PAGES = new Set(['/', '/blog', '/login', '/signup', '/forgot', '/terms', '/privacy', '/accessibility', ...LANDING_PAGES.map((p) => p.path)]);
const isPublic = (path) => PAGES.has(path) || path.startsWith('/blog/');
const root = document.documentElement;
const WAIT = 350;   // כמה זמן מותר לחכות לתוכן של הדף החדש לפני שמתחילים בכל זאת

const canMove = (from, to, type) => type === 'PUSH' && from.pathname !== to.pathname && isPublic(from.pathname) && isPublic(to.pathname)
  && typeof document.startViewTransition === 'function' && !document.hidden && !root.classList.contains('is-promo-move')
  && !matchMedia('(prefers-reduced-motion: reduce)').matches;

// מאמר בבלוג: התמונה שבכרטיס גדלה והופכת לתמונה שבראש המאמר. רק כשרואים אותה על המסך
const seen = (el) => { const r = el?.getBoundingClientRect(); return r && r.width > 0 && r.bottom > 0 && r.top < innerHeight; };
const cardImage = (path) => (path.startsWith('/blog/')
  ? [...document.querySelectorAll('.ln-blog-card')].find((c) => c.querySelector('a')?.getAttribute('href') === path)?.querySelector('.ln-blog-thumb') : null);

export default function PageRoutes({ children }) {
  const location = useLocation();
  const type = useNavigationType();
  const [shown, setShown] = useState(location);
  const latest = useRef(location);
  latest.current = location;
  const moving = shown !== location && canMove(shown, location, type);
  const view = moving ? shown : location;

  useLayoutEffect(() => {
    if (shown === location) return;
    if (!moving) { setShown(location); return; }
    const from = cardImage(location.pathname);
    let cover = null;
    if (seen(from)) from.style.viewTransitionName = 'page-cover';
    root.classList.add('is-page-move');
    const done = () => {
      if (from) from.style.viewTransitionName = '';
      if (cover) cover.style.viewTransitionName = '';
      root.classList.remove('is-page-move');
    };
    const move = document.startViewTransition(async () => {
      flushSync(() => setShown(latest.current));
      const until = performance.now() + WAIT;
      while (document.querySelector('main .loading') && performance.now() < until) await new Promise((r) => { setTimeout(r, 16); });
      if (from) {
        from.style.viewTransitionName = '';
        cover = document.querySelector('.ln-blog-cover img');
        if (cover) { await Promise.race([cover.decode?.().catch(() => {}), new Promise((r) => { setTimeout(r, 150); })]); if (seen(cover)) cover.style.viewTransitionName = 'page-cover'; }
      }
    });
    move.ready.catch(() => {});
    move.updateCallbackDone.catch(() => setShown(latest.current));
    move.finished.then(done, done);
  }, [location]);   // eslint-disable-line react-hooks/exhaustive-deps

  useBackScroll(location, type);
  return <NavTypeContext value={type}><Routes location={view}>{children}</Routes></NavTypeContext>;
}

// חזרה אחורה באתר הציבורי: אל המקום שבו עצרו. התוכן יכול להגיע רגע אחרי הדף, ולכן מנסים עד שהדף ארוך מספיק
const tops = new Map();
function useBackScroll(location, type) {
  useEffect(() => {
    if (!isPublic(location.pathname)) return undefined;
    const key = location.key;
    const keep = () => { if (window.location.pathname === location.pathname) tops.set(key, window.scrollY); };
    let raf = 0;
    const top = type === 'POP' ? tops.get(key) : 0;
    if (top) {
      const until = performance.now() + 1200;
      const go = () => {
        window.scrollTo(0, top);
        if (Math.abs(window.scrollY - top) > 2 && performance.now() < until) raf = requestAnimationFrame(go);
      };
      go();
    }
    const stop = () => cancelAnimationFrame(raf);
    window.addEventListener('scroll', keep, { passive: true });
    window.addEventListener('wheel', stop, { passive: true });
    window.addEventListener('touchstart', stop, { passive: true });
    return () => { stop(); window.removeEventListener('scroll', keep); window.removeEventListener('wheel', stop); window.removeEventListener('touchstart', stop); };
  }, [location, type]);
}
