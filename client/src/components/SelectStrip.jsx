// הפס שבראש טבלה עם סימון שורות. הוא תמיד במקום ובאותו גובה: בלי סימון – כמה שורות יש, ועם סימון – הפעולות על מה שמסומן.
// כך שום דבר לא קופץ לדף כשמסמנים
export default function SelectStrip({ count, label, idle, hint = '', onClear, children }) {
  return (
    <div className={`sel-strip ${count ? 'is-on' : ''}`} role="region" aria-label="פעולות על המסומנים">
      <b aria-live="polite">{count ? label : idle}</b>
      {count ? children : hint && <span className="sel-hint">{hint}</span>}
      {count > 0 && <button type="button" className="btn btn-ghost btn-sm sel-clear" onClick={onClear}>ביטול הסימון</button>}
    </div>
  );
}
