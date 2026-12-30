import { useEffect, useState } from 'react';

// המתנה לנתונים, בכל האתר: טבעת דקה בצבעים שלנו. היא מופיעה רק אם ההמתנה מורגשת (ההשהיה ב-classic.css),
// ולכן בטעינה מהירה לא מהבהב כלום. inline – קטנה, בתוך שורת טקסט.
// טעינה שנתקעה או נכשלה: אחרי 12 שניות מוצע לרענן, במקום טבעת שמסתובבת בלי סוף
export default function Loading({ inline = false, label = 'טוען…' }) {
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (inline) return undefined;
    const t = setTimeout(() => setLate(true), 12000);
    return () => clearTimeout(t);
  }, [inline]);
  return (
    <span className={`loading ${inline ? 'is-inline' : ''}`}>
      <span role="status"><i aria-hidden="true" /><span className="sr-only">{label}</span></span>
      {late && <span className="loading-late">זה לוקח יותר מהרגיל. <button type="button" className="link-btn" onClick={() => window.location.reload()}>רענון הדף</button></span>}
    </span>
  );
}
