import { useEffect, useLayoutEffect, useRef, useState } from 'react';

// סינון קטגוריות: הכול מסומן, ומורידים את מי שלא רוצים. לחיצה על "כל הקטגוריות" כשהכול מסומן מנקה, ואז בוחרים רק את מי שרוצים.
// value: { not, list } – not=true: הכול חוץ מהרשימה (כולל שאלות בלי קטגוריה), not=false: רק מה שברשימה
export const ALL_CATS = { not: true, list: [] };
const NONE = { not: false, list: [] };
export const catMatch = ({ not, list }, q) => list.includes(q.category) !== not;

export default function CategoryMulti({ categories, value, onChange, className = '' }) {
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  const pop = useRef(null);
  const { not } = value;
  const sel = value.list.filter((c) => categories.includes(c));
  const all = not && !sel.length;
  const none = !not && !sel.length;

  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); } };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', esc, true);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc, true); };
  }, [open]);

  // הרשימה צפה מעל הדף ולא נחתכת: נפתחת מהצד הפנוי, ובתוך חלון קופץ נשארת בגבולות החלון.
  // left/top נמדדים ומתוקנים אחרי הציור – בחלון עם אנימציה נקודת האפס היא של החלון ולא של המסך
  useLayoutEffect(() => {
    if (!open) return undefined;
    const place = (e) => {
      if (e && pop.current?.contains(e.target)) return;   // גלילה בתוך הרשימה עצמה
      const el = pop.current;
      const b = box.current?.getBoundingClientRect();
      if (!el || !b) return;
      const dlg = box.current.closest('dialog')?.getBoundingClientRect();
      const min = Math.max(0, dlg?.left ?? 0) + 8;
      const max = Math.min(window.innerWidth, dlg?.right ?? Infinity) - 8;
      const floor = Math.min(window.innerHeight, dlg?.bottom ?? Infinity) - 8;
      const roof = Math.max(0, dlg?.top ?? 0) + 8;
      const below = floor - b.bottom - 6;
      const above = b.top - roof - 6;
      const up = below < 240 && above > below;
      el.style.maxHeight = `${Math.min(420, up ? above : below)}px`;
      el.style.maxWidth = `${max - min}px`;
      el.style.minWidth = `${Math.min(b.width, max - min)}px`;
      const w = el.offsetWidth;
      const left = Math.min(Math.max(b.right - w, min), max - w);
      const top = up ? b.top - 6 - el.offsetHeight : b.bottom + 6;
      el.style.left = '0px'; el.style.top = '0px';
      const zero = el.getBoundingClientRect();
      el.style.left = `${left - zero.left}px`; el.style.top = `${top - zero.top}px`;
    };
    place();
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => { window.removeEventListener('scroll', place, true); window.removeEventListener('resize', place); };
  }, [open]);

  // הרשימה נסגרה בלי שום בחירה – חוזרים להכול, ולא משאירים מסך ריק
  useEffect(() => { if (!open && none) onChange(ALL_CATS); }, [open, none, onChange]);

  const toggle = (c) => {
    const next = sel.includes(c) ? sel.filter((x) => x !== c) : [...sel, c];
    onChange(next.length === categories.length ? (not ? NONE : ALL_CATS) : { not, list: next });
  };

  // חיצים, Home ו-End ברשימה – כמו בכל רשימת בחירה
  const keys = (e) => {
    const list = [...pop.current.querySelectorAll('[role=option]')];
    const at = list.indexOf(document.activeElement);
    const to = { ArrowDown: Math.min(at + 1, list.length - 1), ArrowUp: Math.max(at - 1, 0), Home: 0, End: list.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    list[to].focus();
  };
  const row = (key, text, on, onClick) => (
    <button key={key} type="button" role="option" aria-selected={on} className={`cat-multi-opt ${not && key !== '*' ? 'is-not' : ''}`} onClick={onClick}>
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
      <span>{text}</span>
    </button>
  );

  const label = all ? 'כל הקטגוריות' : !sel.length ? 'בחירת קטגוריות' : `${not ? 'בלי ' : ''}${sel.length === 1 ? sel[0] : `${sel.length} קטגוריות`}`;

  return (
    <div className={`cat-multi ${className}`} ref={box}>
      <button type="button" className={`cat-multi-btn ${all ? '' : 'is-on'}`} aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => { if (open && e.key === 'ArrowDown') { e.preventDefault(); pop.current?.querySelector('[role=option]')?.focus(); } }}>
        <span>{label}</span><svg className="cat-caret" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="#C4620A" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
      </button>
      {open && (
        <div className="cat-multi-pop" ref={pop} role="listbox" aria-label="קטגוריות" aria-multiselectable="true" onKeyDown={keys}>
          {row('*', 'כל הקטגוריות', all, () => onChange(all ? NONE : ALL_CATS))}
          {categories.map((c) => row(c, c, sel.includes(c) !== not, () => toggle(c)))}
          {!categories.length && <span className="hint">אין קטגוריות</span>}
        </div>
      )}
    </div>
  );
}
