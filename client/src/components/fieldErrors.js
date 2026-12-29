// הודעות של שדות חובה / שדה לא תקין בעיצוב האתר, במקום הבועה של הדפדפן (שונה בכל דפדפן, ולפעמים באנגלית).
// מופעל פעם אחת לכל האתר (main.jsx): מאזין לאירוע invalid שהדפדפן שולח לפני שליחת טופס
const message = (el) => {
  const v = el.validity;
  if (v.valueMissing) return el.type === 'checkbox' ? 'צריך לסמן כדי להמשיך' : el.tagName === 'SELECT' ? 'צריך לבחור' : 'צריך למלא כאן';
  if (v.typeMismatch) return el.type === 'email' ? 'הכתובת לא נראית שלמה, למשל name@gmail.com' : 'הכתובת לא תקינה';
  if (v.tooShort) return `צריך לפחות ${el.minLength} תווים`;
  if (v.rangeUnderflow) return `המספר הקטן ביותר כאן הוא ${el.min}`;
  if (v.rangeOverflow) return `המספר הגדול ביותר כאן הוא ${el.max}`;
  if (v.badInput) return el.type === 'date' ? 'התאריך לא תקין' : 'צריך לכתוב כאן מספר';
  if (v.stepMismatch) return 'המספר לא מתאים כאן';
  return el.title || el.validationMessage || 'הערך לא תקין';
};

let n = 0;
function clear(el) {
  const note = el._fieldError;
  if (!note) return;
  note.remove();
  el._fieldError = null;
  el.removeAttribute('aria-invalid');
  el.removeAttribute('aria-errormessage');
}

function show(el) {
  clear(el);
  const note = document.createElement('small');
  note.className = 'fld-note';
  note.id = `field-error-${++n}`;
  note.textContent = message(el);
  el.setAttribute('aria-invalid', 'true');
  el.setAttribute('aria-errormessage', note.id);
  // תיבת סימון נמצאת בתוך התווית שלה – ההודעה אחרי כל השורה
  (el.type === 'checkbox' || el.type === 'radio' ? el.closest('label') || el : el).after(note);
  el._fieldError = note;
}

export function installFieldErrors() {
  let first = null;
  document.addEventListener('invalid', (e) => {
    const el = e.target;
    if (!el.validity || !el.offsetParent) return;   // שדה נסתר – ההתנהגות הרגילה של הדפדפן
    e.preventDefault();
    show(el);
    if (first) return;
    first = el;                                      // הפוקוס – לשדה הבעייתי הראשון בלבד
    setTimeout(() => { first.focus(); first.scrollIntoView({ block: 'center', behavior: 'smooth' }); first = null; });
  }, true);
  for (const type of ['input', 'change']) document.addEventListener(type, (e) => { if (e.target._fieldError) clear(e.target); }, true);
}
