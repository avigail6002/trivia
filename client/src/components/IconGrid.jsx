import { useEffect, useRef } from 'react';
import PlayerIcon from './PlayerIcon.jsx';
import ICONS from '../../../shared/icons.json';

export const iconOf = (text) => ICONS.find((ic) => ic.e === text) || null;

// בחירת אייקון לשחקן. המספר שליד כל אייקון הוא המספר שמופיע במסך ההקרנה.
// taken – אייקונים תפוסים (לא מוצגים), own – האייקון של השחקן עצמו (מוצג תמיד), focus – לגלול לכאן בפתיחה
export default function IconGrid({ value, own = '', taken, focus = false, onPick }) {
  const ref = useRef(null);
  useEffect(() => { if (focus) ref.current?.scrollIntoView({ block: 'center' }); }, []); // eslint-disable-line

  const shown = ICONS.filter((ic) => ic.e === own || !taken.has(ic.e));
  if (!shown.length) return <p className="hint">כל האייקונים תפוסים.</p>;
  return (
    <div className="icon-pick" role="group" aria-label="בחירת אייקון" ref={ref}>
      {shown.map((ic) => {
        const on = ic.e === value;
        return (
          <button
            type="button" key={ic.n} className={on ? 'on' : ''} aria-pressed={on} aria-label={`אייקון ${ic.n} ${ic.e}`} title={`אייקון ${ic.n}`}
            onClick={() => onPick(ic)}
          ><small>{ic.n}</small><PlayerIcon icon={ic.e} /></button>
        );
      })}
    </div>
  );
}
