import { Children, Fragment, isValidElement } from 'react';
import FilterMenu, { InBar, MenuRow } from './FilterMenu.jsx';

// שורת החיפוש והסינון של כל האתר: פס לבן אחד – החיפוש, ואחריו המסננים. מתחתיו כמה נמצאו, ניקוי, ומיון (sort).
// במחשב הכול בשורה אחת; כשהמקום צר המסננים יורדים לשורה משלהם (is-two – יותר משלושה מסננים, יורדים קצת קודם).
// value / onChange – טקסט החיפוש (בלי onChange – רק מסננים). on – יש סינון פעיל, onClear – ניקוי של הכול. plain – בתוך חלון או כרטיס
const flat = (kids) => Children.toArray(kids).flatMap((k) => (isValidElement(k) && k.type === Fragment ? flat(k.props.children) : [k]));
const foundText = (n) => (n === 0 ? 'לא נמצאו' : n === 1 ? 'נמצא 1' : `נמצאו ${n.toLocaleString('he-IL')}`);

export default function FilterBar({ value = '', onChange, placeholder, label = placeholder, id, found, on = false, onClear, sort, plain = false, className = '', children }) {
  const filters = flat(children);
  const active = on || Boolean(value.trim());
  return (
    <div className={`find ${plain ? 'is-plain' : ''} ${className}`} role="search">
      <div className={`find-bar ${filters.length > 3 ? 'is-two' : ''} ${onChange ? '' : 'no-text'}`}>
        {onChange && (
          <label className="find-text">
            <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4.5 4.5" /></svg>
            <input type="search" id={id} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={label} />
          </label>
        )}
        {filters.length > 0 && <InBar.Provider value><div className="find-filters">{filters}</div></InBar.Provider>}
      </div>
      <div className="find-foot">
        <span role="status">{active && found != null ? foundText(found) : ''}</span>
        {active && <button type="button" className="find-clear" onClick={() => { onChange?.(''); onClear?.(); }}>ניקוי הסינון</button>}
        {sort && <InBar.Provider value><div className="find-sort">{sort}</div></InBar.Provider>}
      </div>
    </div>
  );
}

// בחירה אחת מרשימה. options: [{ value, label, icon, count }] · all – השורה של "הכול" (הערך שלה ''), total – כמה יש בסך הכול · name – מה מסננים
export function FilterPick({ name, options, value, onChange, all, total, on = Boolean(value), prefix = '' }) {
  const cur = options.find((o) => o.value === value);
  const text = cur ? `${prefix}${cur.label}` : name;
  return (
    <FilterMenu text={text} label={`${name}: ${cur ? cur.label : all}`} listLabel={name} on={on}>
      {(close) => {
        const pick = (v) => { onChange(v); close(); };
        return (
          <>
            {all && <MenuRow all on={!cur} count={total} onClick={() => pick('')}>{all}</MenuRow>}
            {options.map((o) => <MenuRow key={o.value} on={o.value === value} icon={o.icon} count={o.count} disabled={o.count === 0 && o.value !== value} onClick={() => pick(o.value)}>{o.label}</MenuRow>)}
          </>
        );
      }}
    </FilterMenu>
  );
}

// מסנן של כן / לא
export const FilterToggle = ({ on, onChange, count, disabled, title, children }) => (
  <button type="button" disabled={disabled && !on} className={`find-btn ${on ? 'is-on' : ''}`} aria-pressed={on} title={title} onClick={() => onChange(!on)}><i className="find-check" aria-hidden="true"><svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg></i><span>{children}</span>{count != null && <small>{count}</small>}</button>
);

// מיון: לא מסנן, ולכן בסוף השורה שמתחת ולא מתנקה
export const SortPick = ({ options, value, onChange }) => <FilterPick name="מיון" prefix="מיון: " options={options} value={value} onChange={onChange} on={false} />;

// ---- תאריכים ----
const day = (back = 0) => { const d = new Date(); d.setDate(d.getDate() - back); return d.toLocaleDateString('sv-SE'); };
const short = (s) => { const [y, m, d] = s.split('-'); return `${+d}.${+m}${y === day().slice(0, 4) ? '' : `.${y}`}`; };

// טווח תאריכים: from / to כ-YYYY-MM-DD (ריק = בלי גבול)
export function DateFilter({ from, to, onChange }) {
  const quick = [['היום', day()], ['7 הימים האחרונים', day(7)], ['30 הימים האחרונים', day(30)], ['מתחילת החודש', `${day().slice(0, 8)}01`]].filter(([, d], i, a) => a.findIndex((x) => x[1] === d) === i);
  const cur = !to && quick.find(([, d]) => d === from);
  const text = cur ? cur[0] : from && to ? `${short(from)} עד ${short(to)}` : from ? `מ-${short(from)}` : to ? `עד ${short(to)}` : 'תאריך';
  return (
    <FilterMenu text={text} label={`תאריך: ${from || to ? text : 'כל התאריכים'}`} listLabel="תאריך" role="dialog" on={Boolean(from || to)}>
      {(close) => {
        const pick = (a) => { onChange({ from: a, to: '' }); close(); };
        return (
          <>
            <div role="listbox" aria-label="טווח מוכן">
              <MenuRow all on={!from && !to} onClick={() => pick('')}>כל התאריכים</MenuRow>
              {quick.map(([l, d]) => <MenuRow key={l} on={cur?.[0] === l} onClick={() => pick(d)}>{l}</MenuRow>)}
            </div>
            <div className="find-dates">
              <label>מתאריך<input type="date" value={from} max={to || undefined} onChange={(e) => onChange({ from: e.target.value, to })} /></label>
              <label>עד<input type="date" value={to} min={from || undefined} onChange={(e) => onChange({ from, to: e.target.value })} /></label>
            </div>
          </>
        );
      }}
    </FilterMenu>
  );
}

// חודש (YYYY-MM): שנתיים אחורה
export function MonthFilter({ value, onChange, name = 'חודש' }) {
  const now = new Date();
  const months = Array.from({ length: 24 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    return { value: d.toLocaleDateString('sv-SE').slice(0, 7), label: d.toLocaleDateString('he-IL', { month: 'long', year: 'numeric' }) };
  });
  return <FilterPick name={name} all="כל החודשים" options={months} value={value} onChange={onChange} />;
}
