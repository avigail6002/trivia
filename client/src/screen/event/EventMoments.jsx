import { useEffect } from 'react';
import { isWordBoom } from '../parts.jsx';
import { sound } from '../sound.js';

// ===== הרגעים שתופסים את כל המסך במשחק מוסד: "בום!" והכרזת המנצחת. "הזמן נגמר" – אותו רגע של המשחק, מעוצב ב-event.css =====
const Count = () => <div className="sx-boom-count" aria-hidden>{[7, 6, 5, 4, 3, 2, 1].map((x, i) => <b key={x} style={{ '--i': i }}>{x}</b>)}</div>;

// "בום!" – הכרטיס המקורי של המשחק (ספירה, הבזק, סדקים), לפני שמציגים את הנציגים
const GOAL = { number: 'מצאו את המספר הסודי · מי שפוגע ראשון מביא את הבונוס לקבוצה', word: 'מצאו את המילה הסודית · מי שפוגע ראשון מביא את הבונוס לקבוצה', mines: 'תשובה נכונה ממשיכים · מוקש קופאים · השורדים מתחלקים בנקודות' };
export function BoomCard({ state, kind, n }) {
  const type = kind || (state.question?.type === 'mines' ? 'mines' : isWordBoom(state) ? 'word' : 'number');
  const mines = type === 'mines';
  useEffect(() => {
    sound.play('boomIntro');
    const t = setTimeout(() => sound.play('boomBlast'), 900);
    return () => clearTimeout(t);
  }, []);
  return (
    <div className={`sx-intro sx-intro-boom ev-bang ${mines ? 'mn-card' : ''}`}>
      {!mines && <Count />}
      <div className="sx-boom-flash" aria-hidden />
      {!mines && <div className="sx-boom-cracks" aria-hidden><i /><i /><i /><i /><i /><i /></div>}
      <div className="sx-intro-blast" aria-hidden><i /><i /><i /></div>
      <div className="sx-intro-in">
        <div className="sx-intro-kicker">{state.chapter?.boom_final === false ? 'דו־קרב בונוס' : 'הגמר'}</div>
        <div className={`sx-intro-mode ${mines ? 'mn-title' : 'sx-boomtxt'}`}>{mines ? '💣 שדה מוקשים' : type === 'word' ? 'בום מילה!' : 'בום!'}</div>
        <p className="sx-intro-sub">{n} נציגים · {GOAL[type]}</p>
      </div>
    </div>
  );
}

// המנצחת: אותו "בום" של המשחק, ובמקום המילה – שם הקבוצה
export function WinCard({ name, sub, color }) {
  useEffect(() => {
    sound.play('boomIntro');
    const t = [setTimeout(() => sound.play('boomBlast'), 900), setTimeout(() => sound.play('fanfare'), 1300)];
    return () => t.forEach(clearTimeout);
  }, []);
  return (
    <div className="sx-intro sx-intro-boom ev-bang is-win-card" style={{ '--sq': color }}>
      <Count />
      <div className="sx-boom-flash" aria-hidden />
      <div className="sx-boom-cracks" aria-hidden><i /><i /><i /><i /><i /><i /></div>
      <div className="sx-intro-blast" aria-hidden><i /><i /><i /></div>
      <div className="sx-intro-in">
        <div className="sx-intro-mode sx-boomtxt" style={{ '--len': [...name].length }}>{name}</div>
        <p className="sx-intro-sub">{sub}</p>
      </div>
    </div>
  );
}
