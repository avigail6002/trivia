import { createContext, useCallback, useContext, useLayoutEffect, useRef } from 'react';
import { prefersReduced } from './heat.js';

// מנוע תעופה (FLIP) למסך ההקרנה.
// כל אלמנט עם data-flip="<מפתח>" נמדד אחרי כל רינדור. אם אותו מפתח היה במקום אחר ברינדור הקודם –
// הילד הראשון שלו "גולש" מהמיקום הקודם לחדש (Web Animations API). אלמנט חדש נכנס לפי data-flip-enter:
//   fly  – עף מתחתית המסך בקשת (הגעת תשובה)
//   pop  – מתנפח במקומו
//   none – מופיע כרגיל
// data-flip-delay = השהיה (ms), data-flip-arc = קפיצה בקשת גם בתזוזה רגילה.
// האלמנט החיצוני לעולם לא מונפש (רק הילד), ולכן המדידה תמיד מחזירה את המיקום הסופי.

const FlipCtx = createContext(() => {});
export const FlipProvider = FlipCtx.Provider;

// רכיבים עם state פנימי שמשנה מיקומים קוראים לזה כדי להריץ את המנוע אחרי הרינדור שלהם
export function useFlipSync() {
  const run = useContext(FlipCtx);
  useLayoutEffect(() => { run(); });
}

export function useFlipEngine(rootRef) {
  const prev = useRef(new Map());
  const win = useRef('');

  return useCallback(() => {
    const root = rootRef.current;
    if (!root) return;
    const reduce = prefersReduced();
    const vw = window.innerWidth, vh = window.innerHeight;
    const winKey = `${vw}x${vh}`;
    const resized = win.current && win.current !== winKey;
    win.current = winKey;
    const next = new Map();
    let flyIdx = 0;

    root.querySelectorAll('[data-flip]').forEach((el) => {
      const key = el.dataset.flip;
      const r = el.getBoundingClientRect();
      if (!r.width && !r.height) return;
      const rect = { x: r.left, y: r.top, w: r.width, h: r.height };
      next.set(key, rect);
      if (resized) return;
      const inner = el.firstElementChild;
      if (!inner || !inner.animate) return;
      const old = prev.current.get(key);
      const delay = reduce ? 0 : Number(el.dataset.flipDelay || 0);

      // מרכז + קנה מידה -> transform יחסי לפינה העליונה של המיקום הסופי (transform-origin: 0 0)
      const place = (cx, cy, k) =>
        `translate(${cx - rect.x - (k * rect.w) / 2}px, ${cy - rect.y - (k * rect.h) / 2}px) scale(${k})`;

      if (old) {
        if (Math.abs(old.x - rect.x) < 1 && Math.abs(old.y - rect.y) < 1 && Math.abs(old.w - rect.w) < 1) return;
        let from = old;
        // אם האלמנט עצמו באמצע תעופה – ממשיכים מהמקום שבו הוא נראה כרגע
        if (inner._sxAnim && inner._sxAnim.playState === 'running' && inner._sxEl === el) {
          const v = inner.getBoundingClientRect();
          if (v.width) from = { x: v.left, y: v.top, w: v.width, h: v.height };
        }
        inner._sxAnim?.cancel();
        const fc = { x: from.x + from.w / 2, y: from.y + from.h / 2 };
        const tc = { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 };
        const k0 = rect.w ? from.w / rect.w : 1;
        const dist = Math.hypot(tc.x - fc.x, tc.y - fc.y);
        const arc = !reduce && el.dataset.flipArc ? Math.min(240, 70 + dist * 0.3) : 0;
        const frames = arc
          ? [
            { transform: place(fc.x, fc.y, k0), easing: 'cubic-bezier(.2,.6,.4,1)' },
            { transform: place((fc.x + tc.x) / 2, Math.min(fc.y, tc.y) - arc, ((k0 + 1) / 2) * 1.18), offset: 0.5, easing: 'cubic-bezier(.6,0,.8,.4)' },
            { transform: 'none' },
          ]
          : [{ transform: place(fc.x, fc.y, k0) }, { transform: 'none' }];
        inner._sxEl = el;
        inner._sxAnim = inner.animate(frames, {
          duration: reduce ? 160 : Math.min(1300, 520 + dist * 0.4),
          delay,
          easing: arc ? 'linear' : 'cubic-bezier(.22,1,.36,1)',
          fill: 'backwards',
        });
        return;
      }

      const enter = el.dataset.flipEnter;
      if (!enter || enter === 'none') return;
      const tc = { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 };
      inner._sxEl = el;
      if (enter === 'fly' && !reduce) {
        const sx = vw * (0.3 + Math.random() * 0.4), sy = vh + 80;
        const mx = sx + (tc.x - sx) * 0.55, my = Math.min(tc.y, sy) - 180;
        inner._sxAnim = inner.animate([
          { transform: place(sx, sy, 2.4), opacity: 0 },
          { opacity: 1, offset: 0.12 },
          { transform: place(mx, my, 1.6), offset: 0.55 },
          { transform: place(tc.x, tc.y, 0.86), offset: 0.86 },
          { transform: 'none', opacity: 1 },
        ], { duration: 1050, delay: delay + flyIdx++ * 110, easing: 'cubic-bezier(.3,.7,.4,1)', fill: 'backwards' });
        inner._sxAnim.onfinish = () => {
          inner.classList.add('sx-landed');
          setTimeout(() => inner.classList.remove('sx-landed'), 700);
        };
      } else {
        inner._sxAnim = inner.animate([
          { transform: place(tc.x, tc.y, 0.2), opacity: 0 },
          { transform: place(tc.x, tc.y, 1.12), opacity: 1, offset: 0.65 },
          { transform: 'none', opacity: 1 },
        ], { duration: reduce ? 160 : 520, delay, easing: 'cubic-bezier(.3,.7,.4,1.2)', fill: 'backwards' });
      }
    });
    prev.current = next;
  }, [rootRef]);
}
