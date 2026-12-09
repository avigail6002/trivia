import { useEffect, useRef, useState } from 'react';
import Avatar from '../components/Avatar.jsx';
import { sound } from './sound.js';
import { useViewport } from './hooks.js';
import '../styles/draw-show.css';

// סצנת הגרלה לפני הבום (כרגע רק בהדמיה /screen/demo-draw):
// כל שמות המועמדים על המסך, "אור" רץ ביניהם מהר ומאט, נעצר על המוגרל הראשון, שוב רץ ונעצר על השני –
// ואז שני המוגרלים קופצים למרכז בגדול, ובסוף עוברים לבום.
// props: players – המועמדים להגרלה, drawn – המזהים שהוגרלו (לפי הסדר), from – תיאור המאגר, onDone – בסיום
const SPIN_1 = 1100;   // ריצה עד המוגרל הראשון (מ״ש)
const SPIN_2 = 750;    // ריצה עד השני
const LOCK_PAUSE = 260;
const REVEAL_HOLD = 2600;

// סידור בשורות מאוזנות לפי מספר המועמדים: כמה עמודות, ומידת כרטיס שממלאת את השטח בלי לגלוש.
// כרטיס = "גלולה" ביחס רוחב:גובה של כ-3.6, ושורות כמעט שוות (השורה האחרונה ממורכזת)
const CARD_RATIO = 3.6;
function gridFor(n, vp) {
  const W = vp.w * 0.92;
  const H = vp.h * 0.62;          // מתחת לכותרת
  const gap = Math.max(6, Math.min(22, vp.w * 0.012));
  let best = { cols: 1, w: 0, h: 0 };
  for (let cols = 1; cols <= Math.max(1, n); cols++) {
    const rows = Math.ceil(n / cols);
    if (cols > 1 && Math.ceil(n / (cols - 1)) === rows) continue;   // אותו מספר שורות – עדיף פחות עמודות (שורות מלאות יותר)
    const w = Math.min((W - gap * (cols - 1)) / cols, ((H - gap * (rows - 1)) / rows) * CARD_RATIO);
    if (w > best.w) best = { cols, w, h: w / CARD_RATIO };
  }
  const h = Math.min(best.h, vp.h * 0.16);                          // מעט שחקנים – לא כרטיסי ענק
  return { cols: best.cols, w: h * CARD_RATIO, h, gap };
}

export default function DrawShow({ players, drawn, from = 'מכל השחקנים', onDone }) {
  const [cursor, setCursor] = useState(-1);     // אינדקס הכרטיס המואר
  const [locked, setLocked] = useState([]);     // מזהים שכבר "ננעלו"
  const [reveal, setReveal] = useState(false);
  const done = useRef(onDone);
  done.current = onDone;
  const vp = useViewport();

  // האנימציה נקבעת פעם אחת, לפי המועמדים ברגע הפתיחה (עדכוני מסך באמצע לא מתחילים אותה מחדש)
  useEffect(() => {
    const timers = [];
    const at = (ms, fn) => timers.push(setTimeout(fn, ms));
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const idx = (id) => players.findIndex((p) => p.id === id);

    // רצף קפיצות אקראיות שמאט לקראת הסוף ונוחת על target
    const spin = (start, dur, target, exclude) => {
      let t = 0;
      let last = -1;
      let gap = 45;
      const pool = players.map((_, i) => i).filter((i) => !exclude.includes(players[i].id));
      while (t + gap < dur) {
        let i;
        do { i = pool[Math.floor(Math.random() * pool.length)]; } while (pool.length > 1 && i === last);
        last = i;
        const ii = i;
        at(start + t, () => { setCursor(ii); sound.play('tick'); });
        t += gap;
        gap = 45 + 230 * Math.pow(t / dur, 2.2);   // מאיץ → מאט
      }
      at(start + dur, () => { setCursor(idx(target)); sound.play('tickHi'); });
      return start + dur;
    };

    let t = 350;
    if (!reduce) {
      drawn.forEach((id, k) => {
        const end = spin(t, k === 0 ? SPIN_1 : SPIN_2, id, drawn.slice(0, k));
        at(end + LOCK_PAUSE, () => { setLocked((l) => [...l, id]); sound.play('drum'); });
        t = end + LOCK_PAUSE + 200;
      });
    } else {
      at(t, () => setLocked(drawn));
    }
    at(t + 250, () => { setCursor(-1); setReveal(true); sound.play('whoosh'); });
    drawn.forEach((_, k) => at(t + 450 + k * 260, () => sound.play('pop')));
    at(t + 450 + drawn.length * 260, () => sound.play('crown'));
    at(t + 450 + drawn.length * 260 + REVEAL_HOLD, () => done.current?.());
    return () => timers.forEach(clearTimeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const n = players.length;
  const grid = gridFor(n, vp);
  const winners = drawn.map((id) => players.find((p) => p.id === id)).filter(Boolean);

  return (
    <div className={`dr-root ${reveal ? 'is-reveal' : ''}`} role="status" aria-live="polite">
      <div className="dr-glow" aria-hidden />
      <header className="dr-head">
        <div className="dr-kicker">🎲 הגרלה לבום</div>
        <div className="dr-sub">מגרילים <b>{drawn.length}</b> מתוך <b>{n}</b> שחקנים{from ? ` · ${from}` : ''}</div>
      </header>

      <div className="dr-grid" style={{ '--cols': grid.cols, '--cw': `${grid.w}px`, '--ch': `${grid.h}px`, '--gap': `${grid.gap}px` }}>
        {players.map((p, i) => {
          const isLocked = locked.includes(p.id);
          const cls = ['dr-card', i === cursor ? 'is-on' : '', isLocked ? 'is-locked' : '', locked.length === drawn.length && !isLocked ? 'is-dim' : ''].join(' ');
          return (
            <div key={p.id} className={cls}>
              <Avatar avatar={p.avatar || {}} name={p.name} className="dr-av" size={64} />
              <span className="dr-name">{p.name}</span>
            </div>
          );
        })}
      </div>

      {reveal && (
        <div className="dr-reveal">
          <div className="dr-reveal-k">עולים לבום!</div>
          <div className="dr-winners" style={{ '--wn': Math.max(2, winners.length) }}>
            {winners.map((p, k) => (
              <div key={p.id} className="dr-win" style={{ '--k': k }}>
                <Avatar avatar={p.avatar || {}} name={p.name} className="dr-win-av" size={200} />
                <b className="dr-win-name">{p.name}</b>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
