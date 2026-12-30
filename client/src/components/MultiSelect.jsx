import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react';

// כל מסנן באתר שיש בו "הכול": הכול מסומן, ומורידים את מי שלא רוצים. לחיצה על "הכול" כשהכול מסומן מנקה, ואז בוחרים רק את מי שרוצים.
// value: { not, list } – not=true: הכול חוץ מהרשימה (כולל ערכים שלא מופיעים ברשימה, למשל בלי קטגוריה), not=false: רק מה שברשימה.
// options: [ערך] או [{ value, label, group }]; all – הטקסט כשהכול מסומן; many – "קטגוריות" (בלי 2 קטגוריות)
export const ALL = { not: true, list: [] };
const NONE = { not: false, list: [] };
export const only = (...list) => ({ not: false, list });
export const isAll = ({ not, list }) => not && !list.length;
export const isOnly = ({ not, list }, v) => !not && list.length === 1 && list[0] === v;
export const multiMatch = ({ not, list }, v) => list.includes(v) !== not;
export const optionsOf = (labels) => Object.entries(labels).map(([value, label]) => ({ value, label }));
// הערך כפרמטר בכתובת (בשרת: services/multi.js)
export const multiParam = ({ not, list }) => (isAll({ not, list }) ? '' : `${not ? '!' : ''}${list.map((x) => encodeURIComponent(x).replace(/!/g, '%21')).join(',') || ','}`);

export default function MultiSelect({ options, value, onChange, all: allText, many, pair = false, disabled = false, className = '' }) {
  const [open, setOpen] = useState(false);
  const items = options.map((o) => (typeof o === 'string' ? { value: o, label: o } : o));
  const box = useRef(null);
  const pop = useRef(null);
  const { not } = value;
  const sel = value.list.filter((c) => items.some((o) => o.value === c));
  const all = not && !sel.length;
  const none = !not && !sel.length;

  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setOpen(false); } };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', esc, true);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc, true); };
  }, [open]);

  // הרשימה צפה מעל הכול, גם מעל חלון קופץ ומחוץ לגבולותיו (popover), ולכן לא נחתכת כשהחלון מתכווץ. נפתחת לצד הפנוי במסך.
  // בדפדפן ישן בלי popover – נשארת בגבולות החלון.
  // left/top נמדדים ומתוקנים אחרי הציור – בחלון עם אנימציה נקודת האפס היא של החלון ולא של המסך
  useLayoutEffect(() => {
    if (!open) return undefined;
    const free = Boolean(pop.current?.showPopover);
    if (free) pop.current.showPopover();
    const dialog = box.current?.closest('dialog');
    const place = (e) => {
      if (e?.target && pop.current?.contains(e.target)) return;   // גלילה בתוך הרשימה עצמה
      const el = pop.current;
      const b = box.current?.getBoundingClientRect();
      if (!el || !b) return;
      const dlg = free ? null : dialog?.getBoundingClientRect();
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
    // הסינון משנה את גובה החלון, והכפתור זז איתו
    const watch = new ResizeObserver(() => place());
    if (dialog) watch.observe(dialog);
    return () => { window.removeEventListener('scroll', place, true); window.removeEventListener('resize', place); watch.disconnect(); };
  }, [open]);

  // הרשימה נסגרה בלי שום בחירה – חוזרים להכול, ולא משאירים מסך ריק
  useEffect(() => { if (!open && none) onChange(ALL); }, [open, none, onChange]);

  const toggle = (c) => {
    const next = sel.includes(c) ? sel.filter((x) => x !== c) : [...sel, c];
    onChange(next.length === items.length ? (not ? NONE : ALL) : { not, list: next });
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
    <button key={key} type="button" role="option" aria-selected={on} className={`cat-multi-opt ${key === '*' ? 'is-all' : ''}`} onClick={onClick}>
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
      <span>{text}</span>
    </button>
  );

  // הטקסט על הכפתור לפי מה שמסומן, ולא לפי הדרך שבה הגיעו לזה: רוב הרשימה מסומנת – "בלי X", מיעוט – מה שנבחר.
  // pair – שתי אפשרויות ואין אחרות: "בלי" אחת מהן הוא פשוט השנייה
  const on = items.filter((o) => sel.includes(o.value) !== not);
  const off = items.filter((o) => !on.includes(o));
  const without = off.length < on.length || (not && on.length === 1 && !pair && off.length === 1);
  const named = without ? off : on;
  const label = all ? allText : none ? `בחירת ${many}` : `${without ? 'בלי ' : ''}${named.length === 1 ? named[0].label : `${named.length} ${many}`}`;

  return (
    <div className={`cat-multi ${className}`} ref={box}>
      <button type="button" className={`cat-multi-btn ${all ? '' : 'is-on'}`} disabled={disabled} aria-haspopup="listbox" aria-expanded={open} aria-label={`סינון: ${label}`} onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => { if (open && e.key === 'ArrowDown') { e.preventDefault(); pop.current?.querySelector('[role=option]')?.focus(); } }}>
        <span>{label}</span><svg className="cat-caret" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="#C4620A" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
      </button>
      {open && (
        <div className="cat-multi-pop" popover="manual" ref={pop} role="listbox" aria-label={many} aria-multiselectable="true" onKeyDown={keys}>
          {row('*', allText, all, () => onChange(all ? NONE : ALL))}
          {items.map((o, i) => (
            <Fragment key={o.value}>
              {o.group && o.group !== items[i - 1]?.group && <span className="cat-multi-group">{o.group}</span>}
              {row(o.value, o.label, sel.includes(o.value) !== not, () => toggle(o.value))}
            </Fragment>
          ))}
          {!items.length && <span className="hint">אין {many}</span>}
        </div>
      )}
    </div>
  );
}
