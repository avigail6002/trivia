import { useEffect, useMemo, useRef, useState } from 'react';
import { useNow, usePhase } from '../hooks.js';
import { OwnLogo } from '../parts.jsx';
import { sound } from '../sound.js';
import { fmtPts } from '../squads.js';
import { SQUAD_KIND } from '../SquadViews.jsx';
import { Columns, colsOf, faceSize } from './Columns.jsx';
import { Face, FullName, nameInside } from './EventFace.jsx';
import { EventReveal } from './EventAsk.jsx';
import { Say, Status } from './Race.jsx';
import { BoomCard } from './EventMoments.jsx';
import { Podium, Standings } from './EventFinale.jsx';
import EventRoster from './EventRoster.jsx';
import '../../styles/event.css';

// ===== המסך של משחק מורחב (מוסדות) =====
// עיצוב נפרד מהמשחק הרגיל: המסך מחולק לטורים, טור לכל קבוצה, והמקום שלה לא משתנה בשום שלב.
// הלוגיקה, הניקוד והשאלות – אותם נתונים שהשרת שולח. כאן רק הציור שלהם.
export const isEvent = (state) => !!state.squads?.list?.some((s) => s.own);

const NONE = [];
const LATE = [4200];
export default function EventStage({ state, serverNow, vp, phases }) {
  const sq = state.squad;
  // הנקודות של השאלה מצטרפות לסכום רק ברגע שהן נחשפות
  const lateKey = sq.view === 'reveal' && sq.late ? `late:${sq.no}` : null;
  const shown = usePhase(lateKey || 'none', lateKey ? LATE : NONE) >= 1;
  const list = useMemo(() => {
    const all = state.squads?.list || [];
    if (!lateKey || shown) return all;
    const got = new Map(sq.teams.map((t) => [t.key, t.points]));
    return all.map((s) => ({ ...s, total: s.total - (got.get(s.key) || 0) }));
  }, [state.squads, lateKey, shown, sq.teams]);
  const members = useMemo(() => {
    const m = new Map(list.map((s) => [s.key, []]));
    state.players.forEach((p) => { if (p.squad && m.has(p.squad.key)) m.get(p.squad.key).push(p); });
    return m;
  }, [state.players, list]);
  const g = colsOf(list.length, vp);
  const props = { state, sq, list, members, g, vp, serverNow, phases };   // phases – זמני השלבים, רק בהדמיה קצרה (OrgReel.jsx)
  let view = null;
  if (sq.view === 'roster') view = <EventRoster {...props} />;
  else if (sq.view === 'reveal') view = <EventReveal key={`r:${sq.no}`} {...props} />;
  else if (sq.view === 'table' || sq.view === 'end') view = <Standings key={`t:${sq.view}:${sq.no}`} {...props} />;
  else if (sq.view === 'pick') view = <PickScene key="pick" {...props} />;
  else if (sq.view === 'podium') view = <Podium key="podium" {...props} />;
  return (
    <div className={`ev-stage ev-v-${sq.view}`}>
      {sq.view === 'roster' && <Top state={state} sq={sq} list={list} />}
      {view}
    </div>
  );
}

// ---------- הרצועה העליונה ----------
function Top({ state, sq, list }) {
  const ch = state.chapter;
  const k = SQUAD_KIND[sq.kind];
  const title = {
    roster: !sq.joining ? 'הקבוצות של הערב' : !state.yemotPhone ? 'מי כבר איתנו?'
      : <span className="sq-dial">☎ <bdi dir="ltr">{state.yemotPhone}</bdi>{state.game.join_code && <> · קוד <bdi dir="ltr">{state.game.join_code}</bdi></>}</span>,
    reveal: 'מי הכי מדויקת?', table: 'טבלת הקבוצות', end: 'סוף הפרק', pick: 'עולים לגמר', podium: 'סוף הערב',
  }[sq.view];
  return (
    <header className="sx-top sq-top">
      <div className="sx-top-r">
        <div className="sx-qnum">
          {ch && <small>פרק {ch.number}</small>}
          {sq.no ? <><b>{sq.no}</b><span>/ {sq.of}</span></> : <b className="sx-qnum-boom">👥</b>}
        </div>
        <div className="sx-chips">
          <span className="sx-chip sq-chip">{list.length} קבוצות</span>
          {k && <span className="sx-chip">{k.icon} {k.label}</span>}
        </div>
        <OwnLogo className="is-top" />
      </div>
      <div className="sx-top-c">
        <div className="sq-title">{title}</div>
        {sq.joining && <div className="sq-title-sub">שם מואר = מחובר</div>}
      </div>
      <div className="sx-top-l">
        <div className="sq-top-note">{sq.joining
          ? <><b>{state.players.filter((p) => p.online !== false).length}</b> מחוברים{sq.waiting?.length > 0 && ` מתוך ${state.players.length + sq.waiting.length}`}</>
          : `${state.players.length} שחקנים`}</div>
      </div>
    </header>
  );
}

// ---------- בחירת הנציגים לגמר: כל נציג מופיע בטור של הקבוצה שלו, ונשאר בו גם בבום ----------
const PICK_SUB = {
  best: (x, part) => (part ? `מ-${part} הקבוצות המובילות עולה מי שצבר הכי הרבה נקודות בפרק` : x === 1 ? 'מכל קבוצה עולה מי שצבר הכי הרבה נקודות בפרק' : `מכל קבוצה עולים ${x} שצברו הכי הרבה נקודות בפרק`),
  draw: (x) => (x === 1 ? 'מכל קבוצה מגרילים שחקן אחד' : `מכל קבוצה מגרילים ${x} שחקנים`),
  list: () => 'המנחה בחר/ה מי עולה לגמר',
};
// קודם "בום!" על כל המסך, ורק אחריו הנציגים. מי שפותח את המסך באמצע רואה ישר את מה שקורה עכשיו
const CARD_OUT = 700;   // הכרטיס כבר נמוג, והנציגים עולים מאחוריו
function PickScene(props) {
  const { sq, state, serverNow } = props;
  const now = () => (serverNow ? serverNow() : Date.now());
  const [step, setStep] = useState(() => (now() >= sq.start_at - 1500 ? 2 : 0));
  useEffect(() => {
    if (step === 2) return undefined;
    const a = setTimeout(() => setStep(1), Math.max(0, sq.start_at - CARD_OUT - now()));
    const b = setTimeout(() => setStep(2), Math.max(0, sq.start_at - now()));
    return () => { clearTimeout(a); clearTimeout(b); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sq.start_at]);
  return (
    <>
      {step >= 1 && <Pick {...props} />}
      {step < 2 && <BoomCard state={state} kind={sq.kind} n={sq.finalists.length} />}
    </>
  );
}
const PICK = { first: 2200, span: 2600, row: 6400 };   // מתי הקבוצה הראשונה "נעצרת", על פני כמה זמן כולן, ומתי "עולים לבום"
function Pick({ state, sq, list, members, serverNow, g, phases }) {
  const T = phases || PICK;
  const tick = useNow(90);
  const el = (serverNow ? serverNow() : tick) - sq.start_at;
  const row = el >= T.row;
  const pmap = useMemo(() => new Map(state.players.map((p) => [p.id, p])), [state.players]);
  const teams = new Map(sq.teams.map((t) => [t.key, t]));
  const order = list.filter((s) => teams.has(s.key));
  const n = order.length;
  const at = new Map(order.map((s, i) => [s.key, T.first + i * (T.span / Math.max(1, n))]));   // מתי כל קבוצה "נעצרת"
  const settled = order.filter((s) => el >= at.get(s.key)).length;
  const lastSettled = useRef(0);
  const roll = Math.floor(el / 110);
  const lastRoll = useRef(roll);
  useEffect(() => { sound.play('drum'); }, []);
  useEffect(() => {
    if (sq.mode === 'draw' && !row && roll !== lastRoll.current && settled < n) sound.play('tick');
    lastRoll.current = roll;
  }, [roll, row, settled, n, sq.mode]);
  useEffect(() => {
    if (settled > lastSettled.current) sound.play('land');
    if (settled === n && lastSettled.current < n) setTimeout(() => sound.play('chime'), 200);
    lastSettled.current = settled;
  }, [settled, n]);
  useEffect(() => { if (row) sound.play('whoosh'); }, [row]);
  return (
    <>
      <Status state={state} />
      <div className="ev-panel is-said">{row ? <Say id="row">{sq.finalists.length} שחקנים עולים לבום!</Say>
        : <Say id="how" sub={sq.once ? 'מי שכבר היה בבום מפנה מקום לחבר' : null}>{PICK_SUB[sq.mode](sq.x, n < list.length ? n : 0)}</Say>}</div>
      <Columns
        list={list} g={g} className={`is-pick ${row ? 'is-row' : ''}`}
        cls={(s) => (!teams.has(s.key) ? 'is-none' : el >= at.get(s.key) ? 'is-done' : '')}
        fill={(s) => (teams.has(s.key) && el >= at.get(s.key) ? 1 : 0)}
        body={(s, i) => {
          const t = teams.get(s.key);
          if (!t) return null;
          const ms = (members.get(s.key) || []).filter((p) => !sq.skip?.includes(p.id));
          const done = el >= at.get(s.key);
          const av = faceSize(g.w, t.picked.length, g.rows > 1 ? 9 : 15);
          return (
            <div className="ev-reps" style={{ '--av': `${av}rem` }}>
              {t.picked.map((pid, j) => {
                let p = pmap.get(pid);
                if (!done && sq.mode === 'draw' && ms.length) p = ms[(roll * 7 + j * 3 + i * 5) % ms.length];
                if (!p) return null;
                const inside = av >= 6 && nameInside({ ...p, squad: s });
                return (
                  <div key={j} className={`ev-rep ${done ? 'is-in' : ''}`}>
                    <span className="ev-face"><Face p={{ ...p, squad: s }} inside={av >= 6} mini size={120} /></span>
                    {!inside && <FullName className="ev-rep-n" name={p.name} />}
                    {done && sq.mode === 'best' && t.scores && <small>{fmtPts(t.scores[j])} נק׳ בפרק</small>}
                    {done && sq.mode === 'list' && <small>✓ נבחר/ה</small>}
                  </div>
                );
              })}
            </div>
          );
        }}
      />
    </>
  );
}
