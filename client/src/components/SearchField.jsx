// שדה חיפוש, ולידו (מחוץ לשדה) כמה נמצאו – בכל המקומות באתר. found – מספר התוצאות (מוצג רק כשכתוב משהו; undefined – עוד טוען)
export default function SearchField({ value, onChange, found, className = '', ...rest }) {
  const on = Boolean(value.trim()) && found != null;
  return (
    <span className={`search-field ${className}`}>
      <input type="search" value={value} onChange={(e) => onChange(e.target.value)} {...rest} />
      <span className="search-n" role="status">{on && (found === 0 ? 'לא נמצאו' : found === 1 ? 'נמצא 1' : `נמצאו ${found.toLocaleString('he-IL')}`)}</span>
    </span>
  );
}
