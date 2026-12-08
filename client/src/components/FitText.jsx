import { createElement, useLayoutEffect, useRef } from 'react';

// טקסט בשורה אחת שמקטין את הגופן שלו (עד min מהגודל המקורי) כדי להיכנס במלואו,
// לפני שמגיעים לחיתוך עם "…". אם גם בגודל המינימלי לא נכנס – נחתך, והבועה הכללית
// (overflowTip) מציגה את הטקסט המלא במעבר עכבר.
export default function FitText({ as = 'span', className = '', min = 0.62, children, ...rest }) {
  const ref = useRef(null);
  const text = typeof children === 'string' || typeof children === 'number' ? String(children) : null;

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    let last = -1;
    const fit = () => {
      const w = el.clientWidth;
      if (w === last) return;
      last = w;
      el.style.fontSize = '';
      if (!w || el.scrollWidth <= w + 1) return;
      const base = parseFloat(getComputedStyle(el).fontSize) || 16;
      const z = Math.max(min, (w / el.scrollWidth) * 0.98);
      el.style.fontSize = `${base * z}px`;
    };
    fit();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(fit) : null;
    ro?.observe(el);
    return () => ro?.disconnect();
  }, [text, min, children]);

  return createElement(as, { ...rest, ref, className: `fit-text ${className}`.trim() }, children);
}
