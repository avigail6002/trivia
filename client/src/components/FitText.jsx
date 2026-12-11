import { createElement, useLayoutEffect, useRef, useState } from 'react';

// טקסט בשורה אחת שמקטין את הגופן שלו (עד min מהגודל המקורי) כדי להיכנס במלואו,
// לפני שמגיעים לחיתוך עם "…". אם גם בגודל המינימלי לא נכנס – נחתך, והבועה הכללית
// (overflowTip) מציגה את הטקסט המלא במעבר עכבר.
// variants: גרסאות של הטקסט מהארוכה לקצרה (למשל שם מלא → "משה וי." → "משה"). מוצגת הארוכה
// שנכנסת בלי להקטין מתחת ל-prefer; אם אין כזו – הלפני-אחרונה (עד min), והאחרונה רק אם גם היא לא נכנסת.
// fitKey: ערך שכשהוא משתנה – מודדים מחדש (למשל רוחב מרבי שנקבע במשתנה CSS ולא משנה את גודל האלמנט)
export default function FitText({ as = 'span', className = '', min = 0.62, prefer = 0.75, variants, fitKey, children, ...rest }) {
  const ref = useRef(null);
  const list = variants?.length > 1 ? variants : null;
  const listKey = list ? list.join('\u0001') : '';
  const [pick, setPick] = useState({ key: listKey, i: 0 });
  const idx = list && pick.key === listKey ? Math.min(pick.i, list.length - 1) : 0;
  const content = list ? list[idx] : variants?.length === 1 ? variants[0] : children;
  const text = typeof content === 'string' || typeof content === 'number' ? String(content) : null;

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    // רוחב האלמנט וההורה אחרי ההתאמה האחרונה – שינוי גודל שנגרם מההתאמה עצמה לא מפעיל התאמה חוזרת
    const sig = () => `${el.clientWidth}:${el.parentElement?.clientWidth ?? 0}`;
    // כמה צריך להקטין כדי להיכנס (1 – נכנס). בלי הריפוד – הוא לא קטן יחד עם הגופן
    const zoom = () => {
      const cs = getComputedStyle(el);
      const pad = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
      const w = parseFloat(cs.width);
      if (w > 0) {
        // מדידה מדויקת: clientWidth / scrollWidth מעוגלים לפיקסל שלם, וחריגה של חצי פיקסל כבר מציגה "…"
        const frame = pad + (parseFloat(cs.borderLeftWidth) || 0) + (parseFloat(cs.borderRightWidth) || 0);
        const outer = cs.boxSizing === 'border-box' ? w : w + frame;
        const k = el.getBoundingClientRect().width / outer || 1; // הקטנה (scale) של אחד ההורים – משפיעה על המלבנים
        const range = document.createRange();
        range.selectNodeContents(el);
        const need = range.getBoundingClientRect().width / k;
        const avail = outer - frame;
        return need <= avail + 0.05 ? 1 : Math.max(0, avail) / need;
      }
      const cw = el.clientWidth; // אלמנט בתוך שורה (width: auto)
      if (!cw || el.scrollWidth <= cw + 1) return 1;
      return Math.max(0, cw - pad) / Math.max(1, el.scrollWidth - pad);
    };
    let last = '';
    const fit = () => {
      if (sig() === last) return;
      el.style.fontSize = '';
      if (list) {
        const shown = el.textContent;
        const z = list.map((t) => { el.textContent = t; return zoom(); });
        el.textContent = shown; // React מנהל את הטקסט – מחזירים לפני שהוא שם לב
        const n = list.length;
        let k = z.slice(0, n - 1).findIndex((v) => v >= prefer);
        if (k < 0) k = z[n - 2] >= min ? n - 2 : n - 1;
        if (k !== idx) { setPick({ key: listKey, i: k }); return; } // רינדור מחדש – והאפקט ירוץ שוב עם הטקסט החדש
      }
      const z = zoom();
      if (z < 1) {
        const base = parseFloat(getComputedStyle(el).fontSize) || 16;
        el.style.fontSize = `${base * Math.max(min, z * 0.98)}px`;
      }
      last = sig();
    };
    fit();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(fit) : null;
    ro?.observe(el);
    if (el.parentElement) ro?.observe(el.parentElement); // ההורה גדל/קטן (למשל גודל האייקון) – אולי נכנסת גרסה אחרת
    // גופן שנטען אחרי המדידה משנה את רוחב הטקסט בלי לשנות את גודל האלמנט (כשהוא ברוחב המרבי)
    let alive = true;
    const refit = () => { if (alive) { last = ''; fit(); } };
    if (document.fonts?.status === 'loading') document.fonts.ready.then(refit);
    document.fonts?.addEventListener?.('loadingdone', refit);
    return () => { alive = false; ro?.disconnect(); document.fonts?.removeEventListener?.('loadingdone', refit); };
  }, [text, min, prefer, listKey, idx, fitKey, children]);

  const title = list && idx > 0 ? list[0] : rest.title;
  return createElement(as, { ...rest, title, ref, className: `fit-text ${className}`.trim() }, content);
}
