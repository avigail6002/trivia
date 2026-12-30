import { useRef, useState } from 'react';
import useFloatingList from './useFloatingList.js';

// בחירת כמה תגיות מרשימה, עם אפשרות לתגית חדשה. value – התגיות שנבחרו
export default function TagPicker({ options, value, onChange, label, id }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const box = useRef(null);
  const pop = useRef(null);
  useFloatingList(open, setOpen, box, pop);
  const all = [...options, ...value.filter((t) => !options.includes(t))];
  const toggle = (t) => onChange(value.includes(t) ? value.filter((x) => x !== t) : [...value, t]);
  const add = () => {
    const t = text.replace(/\s+/g, ' ').trim();
    if (t && !value.includes(t)) onChange([...value, t]);
    setText('');
  };
  return (
    <div className="cat-multi tag-pick" ref={box}>
      <button type="button" id={id} className={`cat-multi-btn ${value.length ? '' : 'is-empty'}`} aria-haspopup="listbox" aria-expanded={open} aria-label={`${label}: ${value.join(', ') || 'לא נבחר'}`} onClick={() => setOpen((o) => !o)}>
        <span title={value.join(', ')}>{value.join(', ') || 'לא נבחר'}</span>
        <svg className="cat-caret" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="#C4620A" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
      </button>
      {open && (
        <div className="cat-multi-pop" popover="manual" ref={pop}>
          <div role="listbox" aria-label={label} aria-multiselectable="true">
            {all.map((t) => (
              <button key={t} type="button" role="option" aria-selected={value.includes(t)} className="cat-multi-opt" onClick={() => toggle(t)}>
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
                <span>{t}</span>
              </button>
            ))}
          </div>
          <div className="tag-new">
            <input type="text" value={text} maxLength={30} placeholder="תגית חדשה" aria-label="תגית חדשה" onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} />
            <button type="button" className="btn btn-outline btn-sm" disabled={!text.trim()} onClick={add}>הוספה</button>
          </div>
        </div>
      )}
    </div>
  );
}
