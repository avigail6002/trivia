import { useCallback, useLayoutEffect, useRef, useState } from 'react';

// שפת התנועה של האתר, במקום אחד: אותה עקומה ואותם זמנים קצרים בכל מקום.
// מי שביקש במכשיר "הפחתת תנועה" – הכול מתחלף מיד, בלי אנימציה.
const EASE = 'cubic-bezier(.22, .8, .25, 1)';
const still = () => typeof matchMedia !== 'function' || matchMedia('(prefers-reduced-motion: reduce)').matches;
const play = (el, frames, duration, more) => (still() || !el?.animate ? null : el.animate(frames, { duration, easing: EASE, ...more }));

// תוכן נכנס: dir 1 – פנימה (מגיע משמאל), ‎-1 – חזרה (מימין), 0 – הבלחה בלבד
const slideIn = (el, dir) => play(el, [{ opacity: 0, transform: `translateX(${-22 * dir}px)` }, { opacity: 1, transform: 'none' }], 300);

// אזור שנפתח ונסגר בהחלקה. בזמן הסגירה מוצג התוכן האחרון.
// ‎<Fold open={x}>…</Fold>‎, או ‎<Fold>{x && …}</Fold>‎. keep – התוכן נשאר בדף גם כשהוא סגור
export function Fold({ open, keep = false, children, ...rest }) {
  const on = open ?? Boolean(children);
  const box = useRef(null);
  const was = useRef(on);
  const height = useRef(null);   // הגובה ברגע שלחצו שוב באמצע תנועה
  const last = useRef(children);
  const [shown, setShown] = useState(on);
  if (on && !shown) setShown(true);

  useLayoutEffect(() => {
    if (was.current === on) return undefined;
    was.current = on;
    const el = box.current;
    const full = el?.offsetHeight || 0;
    const from = height.current ?? (on ? 0 : full);
    height.current = null;
    const move = play(el, [
      { height: `${from}px`, opacity: full ? from / full : 0 },
      { height: `${on ? full : 0}px`, opacity: on ? 1 : 0 },
    ], on ? 340 : 260);
    if (!move) { if (!on) setShown(false); return undefined; }
    el.style.overflow = 'hidden';
    let done = false;
    move.onfinish = () => { done = true; el.style.overflow = ''; if (!on) setShown(false); };
    return () => {
      if (done) return;
      height.current = el.offsetHeight;
      move.onfinish = null;
      move.cancel();
      el.style.overflow = '';
    };
  }, [on]);

  useLayoutEffect(() => { if (on) last.current = children; });

  if (!shown && !keep) return null;
  return <div {...rest} ref={box} className={`fold ${rest.className || ''}`} hidden={!shown} inert={!on}>{on || keep ? children : last.current}</div>;
}

// כניסה פנימה וחזרה באותו מקום (נושאים ← השאלות שבנושא). view – מה מוצג, depth – כמה עמוק.
// ברשימה נגללת: פנימה מתחילים מלמעלה, ובחזרה חוזרים למקום שבו עצרנו
export function useDrill(view, depth) {
  const ref = useRef(null);
  const prev = useRef({ view, depth });
  const tops = useRef(new Map());
  const attach = useCallback((el) => {
    ref.current = el;
    if (!el) return undefined;
    const keep = () => tops.current.set(prev.current.view, el.scrollTop);
    el.addEventListener('scroll', keep, { passive: true });
    return () => { ref.current = null; el.removeEventListener('scroll', keep); };
  }, []);
  useLayoutEffect(() => {
    const p = prev.current;
    if (p.view === view) return;
    prev.current = { view, depth };
    const el = ref.current;
    if (!el) return;
    el.scrollTop = depth < p.depth ? tops.current.get(view) || 0 : 0;
    slideIn(el, Math.sign(depth - p.depth));
  }, [view, depth]);
  return attach;
}

// פריטים שמחליפים מקום גולשים אליו במקום לקפוץ. קוראים ל-mark() רגע לפני השינוי.
// המיקום נמדד בתוך הרשימה של הפריט, ולכן גלילה בדף לא משפיעה
export function useGlide(selector) {
  const root = useRef(null);
  const before = useRef(null);
  const place = (el) => {
    const list = el.parentElement;
    return el.getBoundingClientRect().top - list.getBoundingClientRect().top + list.scrollTop;
  };
  const mark = () => {
    if (still() || !root.current) return;
    before.current = new Map([...root.current.querySelectorAll(selector)].map((el) => [el, place(el)]));
  };
  useLayoutEffect(() => {
    const was = before.current;
    if (!was || !root.current) return;
    before.current = null;
    const moves = [...root.current.querySelectorAll(selector)].map((el) => [el, was.get(el), place(el)]);
    for (const [el, a, b] of moves) {
      if (a == null) play(el, [{ opacity: 0 }, { opacity: 1 }], 300);
      else if (Math.abs(a - b) > 1) play(el, [{ transform: `translateY(${Math.max(-260, Math.min(260, a - b))}px)` }, { transform: 'none' }], 340);
    }
  });
  return { root, mark };
}

// לשוניות (‎.seg): הרקע הלבן והקו הצבעוני גולשים אל הבחירה החדשה, והתוכן שמתחת נכנס מאותו כיוון.
// התוכן נע רק במקום שסומן data-panes. האזנה אחת לכל האתר, גם ללשוניות שנטענות מחדש עם העמוד
export function installTabMotion() {
  const nameOf = (seg) => seg.getAttribute('aria-label') || seg.className;
  const read = (seg) => {
    const on = seg.querySelector(':scope > .on');
    return on && { on, at: [...seg.children].indexOf(on), x: on.offsetLeft, y: on.offsetTop, w: on.offsetWidth };
  };
  document.addEventListener('click', (e) => {
    const seg = e.target.closest?.('.seg');
    const was = seg && read(seg);
    if (!was || was.on.contains(e.target) || still()) return;
    const name = nameOf(seg);
    let tries = 0;
    const look = () => {
      const now = seg.isConnected ? seg : [...document.querySelectorAll('.seg')].find((x) => nameOf(x) === name);
      const is = now && read(now);
      if (!is || is.at === was.at) { if ((tries += 1) < 30) requestAnimationFrame(look); return; }
      const from = `translate(${was.x + was.w / 2 - is.x - is.w / 2}px, ${was.y - is.y}px) scaleX(${was.w / is.w})`;
      for (const pseudoElement of ['::before', '::after']) play(is.on, [{ transform: from }, { transform: 'none' }], 320, { pseudoElement });
      const head = now.closest('[data-panes]');
      for (let el = head?.nextElementSibling; el; el = el.nextElementSibling) if (el.tagName !== 'DIALOG') slideIn(el, Math.sign(is.at - was.at));
    };
    requestAnimationFrame(look);
  }, true);
}
