import { useEffect, useRef, useState } from 'react';

// בחירת קטגוריה מהרשימה הקיימת, או הקלדת קטגוריה חדשה. משמש בטופס השאלה, בעריכה המרובה ובטופס הרשימה.
// keep – תווית לאפשרות "בלי שינוי" (הערך שלה null); בלעדיה הערך הוא תמיד טקסט, וריק = ללא קטגוריה
const NEW_CAT = '__new__';
const KEEP = '__keep__';
export default function CategoryPicker({ value, categories, onChange, id, keep = '', maxLength = 60 }) {
  const list = categories || [];
  const [typing, setTyping] = useState(() => Boolean(value) && !list.includes(value));
  const focusNow = useRef(false);
  // קטגוריה שנטענה ואינה ברשימה (למשל מטיוטה) – מציגים אותה בשדה ההקלדה
  useEffect(() => {
    if (value && !list.includes(value)) setTyping(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  if (typing) {
    return (
      <span className="cat-pick">
        <input
          type="text" id={id} value={value || ''} maxLength={maxLength} placeholder="שם הקטגוריה החדשה" aria-label="שם הקטגוריה החדשה"
          ref={(el) => { if (el && focusNow.current) { el.focus(); focusNow.current = false; } }}
          onChange={(e) => onChange(keep && !e.target.value.trim() ? null : e.target.value)}
        />
        {list.length > 0 && (
          <button
            type="button" className="btn btn-ghost btn-sm"
            onClick={() => { const v = (value || '').trim(); setTyping(false); onChange(list.includes(v) ? v : keep ? null : ''); }}
          >מהרשימה</button>
        )}
      </span>
    );
  }
  return (
    <select
      id={id} value={keep && value === null ? KEEP : list.includes(value) ? value : ''}
      onChange={(e) => {
        const v = e.target.value;
        if (v === NEW_CAT) { focusNow.current = true; setTyping(true); onChange(keep ? null : ''); }
        else onChange(v === KEEP ? null : v);
      }}
    >
      {keep && <option value={KEEP}>{keep}</option>}
      <option value={NEW_CAT}>+ קטגוריה חדשה…</option>
      <option value="">ללא קטגוריה</option>
      {list.map((c) => <option key={c} value={c}>{c}</option>)}
    </select>
  );
}
