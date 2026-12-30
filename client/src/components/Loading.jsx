// המתנה לנתונים, בכל האתר: טבעת דקה בצבעים שלנו. היא מופיעה רק אם ההמתנה מורגשת (ההשהיה ב-classic.css),
// ולכן בטעינה מהירה לא מהבהב כלום. inline – קטנה, בתוך שורת טקסט
export default function Loading({ inline = false, label = 'טוען…' }) {
  return <span className={`loading ${inline ? 'is-inline' : ''}`} role="status"><i aria-hidden="true" /><span className="sr-only">{label}</span></span>;
}
