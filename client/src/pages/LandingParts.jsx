import { useId, useState } from 'react';
import Rich from '../components/Rich.jsx';

// החלקים המשותפים לדפי האתר (Landing.jsx, Institutions.jsx): כרטיסי יתרונות, שלבים ממוספרים ושאלה שנפתחת

// פריסת כרטיסי "למה 7-בום": מספר העמודות לפי מספר הכרטיסים, כך שאין שורה "שבורה"
// (6 → 3+3, 4 → 4 בשורה, 5 → 3+2 ממורכז). rem – כמה כרטיסים בשורה האחרונה (ממורכזים ב-CSS)
function featureGrid(n) {
  const cols = n <= 2 ? n : n % 4 === 0 && n % 3 !== 0 ? 4 : 3;
  return { cols, rem: n % cols, odd: n % 2 === 1 && n > 1 };
}

export function FeatureList({ c, items }) {
  const grid = featureGrid(items.length);
  return (
    <ul className="ln-features" data-cols={grid.cols} data-rem={grid.rem} data-odd={grid.odd || undefined}>
      {items.map((key) => (
        <li key={key} className="ln-feature" data-tone={c.tone(key) || undefined}>
          <h3>{c.t(key, 'title')}</h3>
          <p>{c.t(key, 'text')}</p>
        </li>
      ))}
    </ul>
  );
}

export function Steps({ c, items, as: H }) {
  return (
    <ol className="ln-steps">
      {items.map((key, i) => (
        <li key={key} className="ln-step">
          <span className="ln-step-n" aria-hidden="true">{i + 1}</span>
          <H>{c.t(key, 'title')}</H>
          <p>{c.t(key, 'text')}</p>
        </li>
      ))}
    </ol>
  );
}

// שאלה נפוצה: נפתחת ונסגרת בהחלקה רכה (גובה + שקיפות). כפתור עם aria-expanded – נגיש למקלדת ולקורא מסך.
// התשובה נמצאת בדף גם כשהיא סגורה – גם גוגל קורא אותה
export function FaqItem({ q, a, as: H = 'h2' }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className={`ln-faq-item ${open ? 'is-open' : ''}`}>
      <H className="ln-faq-q">
        <button type="button" aria-expanded={open} aria-controls={`${id}-a`} id={`${id}-q`} onClick={() => setOpen((o) => !o)}>
          <span>{q}</span>
          <span className="ln-faq-icon" aria-hidden="true" />
        </button>
      </H>
      <div className="ln-faq-a" id={`${id}-a`} role="region" aria-labelledby={`${id}-q`} inert={!open}>
        <div className="ln-faq-a-in"><p><Rich text={a} /></p></div>
      </div>
    </div>
  );
}
