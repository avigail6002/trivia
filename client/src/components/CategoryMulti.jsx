import { useEffect, useLayoutEffect, useRef, useState } from 'react';

// סינון קטגוריות בבחירה מרובה. value: מערך הקטגוריות שנבחרו – מערך ריק = הכל (בלי סינון)
export default function CategoryMulti({ categories, value, onChange, className = '' }) {
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  const pop = useRef(null);
  const sel = value.filter((c) => categories.includes(c));
  const all = sel.length === 0 || sel.length === categories.length;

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
      const below = floor - b.bottom - 4;
      const above = b.top - roof - 4;
      const up = below < 240 && above > below;
      el.style.maxHeight = `${Math.min(380, up ? above : below)}px`;
      el.style.maxWidth = `${max - min}px`;
      const w = el.offsetWidth;
      const left = Math.min(Math.max(b.right - w, min), max - w);
      const top = up ? b.top - 4 - el.offsetHeight : b.bottom + 4;
      el.style.left = '0px'; el.style.top = '0px';
      const zero = el.getBoundingClientRect();
      el.style.left = `${left - zero.left}px`; el.style.top = `${top - zero.top}px`;
    };
    place();
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => { window.removeEventListener('scroll', place, true); window.removeEventListener('resize', place); };
  }, [open]);

  const toggle = (c) => {
    const base = all ? categories : sel;
    const next = base.includes(c) ? base.filter((x) => x !== c) : [...base, c];
    // כשכולן מסומנות (או שהורדו כולן) – זה שוב "הכל"
    onChange(next.length === categories.length ? [] : next);
  };

  const label = all ? 'כל הקטגוריות' : sel.length === 1 ? sel[0] : `${sel.length} קטגוריות`;

  return (
    <div className={`cat-multi ${className}`} ref={box}>
      <button type="button" className={`cat-multi-btn ${all ? '' : 'is-on'}`} aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span>{label}</span><svg className="cat-caret" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="#C4620A" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
      </button>
      {open && (
        <div className="cat-multi-pop" ref={pop} role="listbox" aria-multiselectable="true">
          <label className="cat-multi-all">
            <input type="checkbox" checked={all} onChange={() => onChange([])} />
            <b>הכל</b>
          </label>
          <div className="cat-multi-list">
            {categories.map((c) => (
              <div key={c} className="cat-multi-row">
                <label>
                  <input type="checkbox" checked={all || sel.includes(c)} onChange={() => toggle(c)} />
                  {c}
                </label>
                <button type="button" className="link-btn cat-only" title={`להציג רק את "${c}"`} onClick={() => onChange(categories.length === 1 ? [] : [c])}>רק זו</button>
              </div>
            ))}
            {!categories.length && <span className="hint">אין קטגוריות</span>}
          </div>
        </div>
      )}
    </div>
  );
}

// האם שאלה עוברת את סינון הקטגוריות
export const catMatch = (sel, q) => !sel.length || sel.includes(q.category);
