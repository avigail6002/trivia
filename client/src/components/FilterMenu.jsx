import { createContext, useContext, useRef, useState } from 'react';
import useFloatingList from './useFloatingList.js';

// בתוך שורת החיפוש (FilterBar.jsx) הכפתורים בלי מסגרת, והטקסט שלהם קצר
export const InBar = createContext(false);

const Tick = () => <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>;

// שורה ברשימה: V לנבחר, ובצד – כמה יש (count)
export function MenuRow({ on, all = false, icon, count, disabled, onClick, children }) {
  return (
    <button type="button" role="option" aria-selected={on} disabled={disabled} className={`cat-multi-opt ${all ? 'is-all' : ''}`} onClick={onClick}>
      <Tick />
      <span>{icon && <i aria-hidden="true">{icon}</i>}{children}</span>
      {count != null && <small>{count}</small>}
    </button>
  );
}

// כפתור שפותח רשימה. text – מה שכתוב עליו, label – לקורא מסך, on – יש סינון פעיל. children – פונקציה שמקבלת close
export default function FilterMenu({ text, label = text, on = false, disabled = false, className = '', role = 'listbox', listLabel, multi = false, onOpen, children }) {
  const inBar = useContext(InBar);
  const [open, setOpenNow] = useState(false);
  const box = useRef(null);
  const pop = useRef(null);
  const setOpen = (v) => { setOpenNow(v); onOpen?.(v); };
  // סגירה מתוך הרשימה (Esc או בחירה) מחזירה את המיקוד לכפתור
  const close = (v = false) => {
    if (pop.current?.contains(document.activeElement)) box.current?.querySelector('button')?.focus();
    setOpen(v);
  };
  const closeRef = useRef(close);
  closeRef.current = close;
  const [shut] = useState(() => (v) => closeRef.current(v));
  useFloatingList(open, shut, box, pop);

  // חיצים, Home ו-End ברשימה – כמו בכל רשימת בחירה
  const keys = (e) => {
    const list = [...pop.current.querySelectorAll('[role=option]:enabled')];
    const at = list.indexOf(document.activeElement);
    if (at < 0) return;
    const to = { ArrowDown: Math.min(at + 1, list.length - 1), ArrowUp: Math.max(at - 1, 0), Home: 0, End: list.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    list[to].focus();
  };
  return (
    <div className={`cat-multi ${className}`} ref={box}>
      <button type="button" className={`${inBar ? 'find-btn' : 'cat-multi-btn'} ${on ? 'is-on' : ''}`} disabled={disabled} aria-haspopup={role} aria-expanded={open} aria-label={label} onClick={() => setOpen(!open)}
        onKeyDown={(e) => { if (open && e.key === 'ArrowDown') { e.preventDefault(); pop.current?.querySelector('[role=option]:enabled')?.focus(); } }}>
        <span>{text}</span><svg className="cat-caret" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="#C4620A" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
      </button>
      {open && (
        <div className="cat-multi-pop" popover="manual" ref={pop} role={role} aria-label={listLabel || label} aria-multiselectable={multi || undefined} onKeyDown={keys}>
          {children(close)}
        </div>
      )}
    </div>
  );
}
