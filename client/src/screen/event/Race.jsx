import { CountUp, useBox } from '../hooks.js';
import { OwnLogo } from '../parts.jsx';
import { squadImg } from '../squads.js';
import { Beads } from './Beads.jsx';

// ===== המרוץ: עמודת אור לכל קבוצה, תמיד באותו מקום לאורך המסך =====
// בתוכה חרוז לכל חבר, ומתחתיה מספר אחד גדול וחלון קבוע עם שם הקבוצה. 100% = ממש מתחת ללוח שלמעלה

// השורה הדקה שבראש המסך: איפה אנחנו בערב
export function Status({ state, no, of, side }) {
  const ch = state.chapter;
  return (
    <div className="ev-status">
      <span>{ch && `פרק ${ch.number}`}{no ? <> · שאלה <b>{no}</b> מתוך {of}</> : null}</span>
      <OwnLogo className="is-top" />
      <span>{side}</span>
    </div>
  );
}

// המשפט הגדול: מה קרה עכשיו, במילים
export const Say = ({ id, children, sub }) => (
  <div className="ev-say" key={id}><b style={{ '--len': [...String(children)].length }}>{children}</b>{sub && <span>{sub}</span>}</div>
);

// לוח השאלה למעלה. הגובה שלו נמדד, והעמודות מתחילות ממש מתחתיו
export function useTop(vp) {
  const [ref, box] = useBox();
  return [ref, 4.6 + (box.h || 15 * vp.rem) / vp.rem + 1.4];
}

// החלון של הקבוצה: התמונה שהעלו (או הסימן), והשם. בלי תמונה – השם לבדו, גדול יותר
export const markOf = (s) => (s.file ? <img src={squadImg(s)} alt="" /> : s.logo && !/^\d+$/.test(String(s.logo)) ? <i>{s.logo}</i> : null);
// השמות של כל הקבוצות באותו גודל, לפי הארוך שבהם. רק שם ארוך במיוחד מוקטן לבדו. בטור צר התמונה מעל השם
export function nameSizes(list, cw) {
  const pic = list.some(markOf);
  const stack = pic && cw < 17;
  const fit = (s) => (cw - 1.6 - (pic && !stack ? 5.6 : 0)) / ([...s.name].length * 0.57);
  const all = Math.min(stack ? 2.7 : 3.6, ...list.filter((s) => [...s.name].length <= 11).map(fit));
  return { stack, of: (s) => `${Math.max(1.2, Math.min(all, fit(s))).toFixed(2)}rem` };
}
export function SquadPlate({ s }) {
  const mark = markOf(s);
  return <footer className={`ev-plate ${mark ? '' : 'is-nameonly'}`}>{mark}<b>{s.name}</b></footer>;
}

// המידות: הטור תופס כחצי מהמקום של הקבוצה, ומתחתיו המספר וחלון השם
const NUM = 9.6;
const dims = (g, vp, top) => {
  const two = g.rows > 1;
  const h = (vp.h / vp.rem - top - 3.2 - (two ? 1.4 : 0)) / g.rows - (two ? 7.6 : NUM + 7.2);
  return { w: g.w * 0.54, lane: g.w * 0.96, h: Math.max(4, h), beads: !two };
};

// level – 0 עד 1 · num – המספר הגדול שמתחת לטור · note – מה הוא אומר · beads(s, מידות) – החרוזים של חברי הקבוצה
export function Race({ list, g, vp, top, className = '', level, num, note, cls, beads }) {
  const m = dims(g, vp, top);
  const names = nameSizes(list, g.w);
  return (
    <div className={`ev-race ${g.w >= 12 ? 'is-wide' : 'is-mid'} ${g.rows > 1 ? 'is-two' : ''} ${names.stack ? 'is-stack' : ''} ${className}`} style={{ '--per': g.per, '--gap': `${g.gap}rem`, '--cw': `${g.w.toFixed(2)}rem`, '--h': `${m.h.toFixed(2)}rem`, top: `${top.toFixed(2)}rem` }}>
      {list.map((s, i) => {
        const set = m.beads && beads?.(s, m);
        const v = Math.max(0, Math.min(1, (set ? set.fill : level(s, i)) || 0));
        return (
          <section key={s.key} className={`ev-lane ${v > 0 ? '' : 'is-zero'} ${cls?.(s, i) || ''}`} style={{ '--sq': s.color, '--i': i, '--v': v, '--name': names.of(s) }}>
            <div className="ev-track"><i className="ev-tube" /><div className="ev-beam" />{set && <Beads set={set} />}</div>
            <div className="ev-val"><b>{num?.(s, i)}</b><small>{note?.(s, i)}</small></div>
            <SquadPlate s={s} />
          </section>
        );
      })}
    </div>
  );
}

export const Points = ({ to }) => <><i>+</i><CountUp to={to} dur={1300} /></>;
