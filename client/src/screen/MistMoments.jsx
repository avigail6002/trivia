import { FrostFrame } from './GlassBlades.jsx';
import { Logo } from './parts.jsx';

// הרגעים שממלאים את כל המסך במראה הערפילי. הרקע עצמו משתתף: mistOf ב-ScreenStage.jsx

// "הזמן נגמר": האור נסוג, קו של אור מתקצר לנקודה וכבה, והכיתוב עומד לבדו
export function MistTimeUp({ text }) {
  return (
    <div className="ms-end" aria-hidden>
      <div className="ms-end-band" />
      <div className="ms-end-in"><b>{text}</b><i /></div>
    </div>
  );
}

// הקפאה: הערפל נעצר, המשחק מתפוגג, ומעט כפור נח על שולי המסך
export function MistPause() {
  return (
    <div className="sx-paused ms-pause">
      <FrostFrame />
      <div className="ms-pause-in"><Logo small /><b>הפסקה קצרה</b><small>השעון עצר, תכף ממשיכים</small></div>
    </div>
  );
}
