import { Fragment, useContext, useEffect, useState } from 'react';
import FilterMenu, { InBar, MenuRow } from './FilterMenu.jsx';

// כל מסנן באתר שיש בו "הכול": הכול מסומן, ומורידים את מי שלא רוצים. לחיצה על "הכול" כשהכול מסומן מנקה, ואז בוחרים רק את מי שרוצים.
// value: { not, list } – not=true: הכול חוץ מהרשימה (כולל ערכים שלא מופיעים ברשימה, למשל בלי קטגוריה), not=false: רק מה שברשימה.
// name – מה מסננים, כפי שכתוב בשורת החיפוש כשהכול מסומן (ברירת המחדל: many).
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

export default function MultiSelect({ options, value, onChange, all: allText, many, name = many, pair = false, disabled = false, className = '' }) {
  const [open, setOpen] = useState(false);
  const items = options.map((o) => (typeof o === 'string' ? { value: o, label: o } : o));
  const inBar = useContext(InBar);
  const { not } = value;
  const sel = value.list.filter((c) => items.some((o) => o.value === c));
  const all = not && !sel.length;
  const none = !not && !sel.length;

  // הרשימה נסגרה בלי שום בחירה – חוזרים להכול, ולא משאירים מסך ריק
  useEffect(() => { if (!open && none) onChange(ALL); }, [open, none, onChange]);

  const toggle = (c) => {
    const next = sel.includes(c) ? sel.filter((x) => x !== c) : [...sel, c];
    onChange(next.length === items.length ? (not ? NONE : ALL) : { not, list: next });
  };

  // הטקסט על הכפתור לפי מה שמסומן, ולא לפי הדרך שבה הגיעו לזה: רוב הרשימה מסומנת – "בלי X", מיעוט – מה שנבחר.
  // pair – שתי אפשרויות ואין אחרות: "בלי" אחת מהן הוא פשוט השנייה
  const on = items.filter((o) => sel.includes(o.value) !== not);
  const off = items.filter((o) => !on.includes(o));
  const without = off.length < on.length || (not && on.length === 1 && !pair && off.length === 1);
  const named = without ? off : on;
  const label = all ? allText : none ? `בחירת ${many}` : `${without ? 'בלי ' : ''}${named.length === 1 ? named[0].label : `${named.length} ${many}`}`;

  return (
    <FilterMenu text={all && inBar ? name : label} label={`סינון: ${label}`} listLabel={many} on={!all} disabled={disabled} className={className} multi onOpen={setOpen}>
      {() => (
        <>
          <MenuRow all on={all} onClick={() => onChange(all ? NONE : ALL)}>{allText}</MenuRow>
          {items.map((o, i) => (
            <Fragment key={o.value}>
              {o.group && o.group !== items[i - 1]?.group && <span className="cat-multi-group">{o.group}</span>}
              <MenuRow on={sel.includes(o.value) !== not} onClick={() => toggle(o.value)}>{o.label}</MenuRow>
            </Fragment>
          ))}
          {!items.length && <span className="hint">אין {many}</span>}
        </>
      )}
    </FilterMenu>
  );
}
