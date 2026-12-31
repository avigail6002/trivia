import { useEffect, useMemo, useRef } from 'react';
import { hash01, heatColor } from '../heat.js';
import { CountUp, useNow, usePhase } from '../hooks.js';
import { OwnLogo } from '../parts.jsx';
import { sound } from '../sound.js';
import { confetti } from '../confetti.js';
import { fmtPts, squadName } from '../squads.js';
import { RevealHead, SQUAD_KIND } from '../SquadViews.jsx';
import { Columns, colsOf, faceSize } from './Columns.jsx';
import { Face, FullName, nameInside } from './EventFace.jsx';
import EventRoster from './EventRoster.jsx';
import '../../styles/event.css';

// ===== המסך של משחק מורחב (מוסדות) =====
// עיצוב נפרד מהמשחק הרגיל: המסך מחולק לטורים, טור לכל קבוצה, והמקום שלה לא משתנה בשום שלב.
// הלוגיקה, הניקוד והשאלות – אותם נתונים שהשרת שולח. כאן רק הציור שלהם.
export const isEvent = (state) => !!state.squads?.list?.some((s) => s.own);

const NONE = [];
const LATE = [4200];
export default function EventStage({ state, serverNow, vp }) {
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
  const props = { state, sq, list, members, g, vp, serverNow };
  let view = null;
  if (sq.view === 'roster') view = <EventRoster {...props} />;
  else if (sq.view === 'reveal') view = <Reveal key={`r:${sq.no}`} {...props} />;
  else if (sq.view === 'table' || sq.view === 'end') view = <Table key={`t:${sq.view}:${sq.no}`} {...props} />;
  else if (sq.view === 'pick') view = <Pick key="pick" {...props} />;
  else if (sq.view === 'podium') view = <Podium key="podium" {...props} />;
  return (
    <div className={`ev-stage ev-v-${sq.view}`}>
      <Top state={state} sq={sq} list={list} />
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

// ---------- בזמן שאלה: הטורים מאחורי השאלה, וכל טור מתמלא לפי כמה שענו ----------
export function EventAnswer({ state, vp, quiet }) {
  const list = state.squads.list;
  const f = (s) => (s.present ? Math.min(1, s.answered / s.present) : 0);
  return (
    <Columns
      list={list} g={colsOf(list.length, vp)} className={`is-answer ${quiet ? 'is-quiet' : ''}`}
      fill={(s) => (quiet ? 0 : f(s))} cls={(s) => (!quiet && f(s) >= 1 ? 'is-full' : '')}
      foot={(s) => (quiet ? null : <><b key={s.answered} className="sx-bump">{s.answered}</b> מתוך {s.present}</>)}
    />
  );
}

// ---------- חשיפה: כל טור מתמלא לפי הדיוק הממוצע, ולמעלה – הנקודות שהקבוצה קיבלה ----------
const REVEAL = [500, 2300, 3900, 5700];
function Reveal({ sq, list, members, g }) {
  const phase = usePhase(`rev:${sq.no}`, REVEAL);
  const teams = new Map(sq.teams.map((t) => [t.key, t]));
  const best = Math.max(0, ...sq.teams.map((t) => t.points));
  useEffect(() => { const s = ['reveal', 'swoosh', 'whoosh', 'points', 'crown'][phase]; if (s) sound.play(s); }, [phase]);
  const roomy = g.rows === 1;
  return (
    <>
      <RevealHead sq={sq} phase={phase} />
      <Columns
        list={list} g={g} className="is-reveal"
        fill={(s) => (phase >= 2 ? teams.get(s.key)?.avg || 0 : 0)}
        cls={(s) => (phase >= 4 && best > 0 && teams.get(s.key)?.points === best ? 'is-top' : '')}
        foot={(s) => { const t = teams.get(s.key); return t ? `ענו ${t.answered} מ-${t.members.length}` : null; }}
        body={(s) => {
          const t = teams.get(s.key);
          if (!t) return null;
          return (
            <>
              <div className="ev-res">
                <b className={phase >= 3 ? 'is-on' : ''}>{phase >= 3 ? <>+<CountUp to={t.points} dur={1100} /></> : ' '}</b>
                <small>{phase >= 2 ? `דיוק ${Math.round(t.avg * 100)}%` : ' '}</small>
              </div>
              {roomy && (sq.kind === 'choice' && t.split
                ? <Split split={t.split} options={sq.q.options} on={phase >= 1} />
                : <Dots t={t} ids={members.get(s.key) || []} on={phase >= 1} />)}
            </>
          );
        }}
      />
    </>
  );
}

// אמריקאית: כמה מהקבוצה בחרו בכל תשובה
function Split({ split, options = [], on }) {
  const max = Math.max(1, ...split);
  return (
    <div className="ev-split">
      {split.map((c, i) => (
        <span key={i} className={options[i]?.percent >= 100 ? 'is-ok' : ''}>
          <em>{i + 1}</em><i><u style={{ width: on ? `${(c / max) * 100}%` : 0 }} /></i><b>{c}</b>
        </span>
      ))}
    </div>
  );
}

// סקר, מספר ומילה: נקודה לכל שחקן, בגובה הדיוק שלו
function Dots({ t, ids, on }) {
  const acc = new Map(t.members.map((m) => [m.id, m.acc]));
  return (
    <div className="ev-dots" aria-hidden>
      {ids.filter((p) => acc.get(p.id) != null).map((p, j) => (
        <i key={p.id} style={{ bottom: `${(on ? acc.get(p.id) : 0) * 100}%`, left: `${6 + hash01(p.id) * 88}%`, '--c': heatColor(acc.get(p.id) * 100), transitionDelay: `${Math.min(900, j * 18)}ms` }} />
      ))}
    </div>
  );
}

// ---------- טבלת הערב: הגובה הוא הנקודות. הטורים לא זזים, רק המקום בדירוג מתחלף ----------
const rankOf = (list, val) => {
  const order = [...list].sort((a, b) => val(b) - val(a) || a.i - b.i);
  return new Map(order.map((s, i) => [s.key, i + 1]));
};
const TABLE = [700, 2000, 3400];
function Table({ state, sq, list, g }) {
  const phase = usePhase(`tb:${sq.view}:${sq.no}`, TABLE);
  const rows = new Map(sq.rows.map((r) => [r.key, r]));
  const before = rankOf(list, (s) => rows.get(s.key)?.before ?? 0);
  const after = rankOf(list, (s) => rows.get(s.key)?.after ?? 0);
  const max = Math.max(1, ...sq.rows.map((r) => r.after));
  const hero = sq.hero;
  const heroP = hero ? state.players.find((p) => p.id === hero.id) : null;
  useEffect(() => {
    if (phase === 0) sound.play(hero ? 'chapter' : 'swoosh');
    if (phase === 1) sound.play('points');
    if (phase === 2) sound.play('whoosh');
    if (phase === 3) sound.play('crown');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);
  useEffect(() => {
    if (!hero) return undefined;
    const t = setTimeout(() => confetti({ x: 0.5, y: 0.25, count: 160 }), 300);
    return () => clearTimeout(t);
  }, [hero]);
  const val = (s) => rows.get(s.key)?.[phase >= 1 ? 'after' : 'before'] ?? 0;
  return (
    <>
      <div className="ev-strip is-line">
        {hero && heroP ? <span><b>{heroP.name}</b> {hero.label}, ‎+{fmtPts(hero.bonus)} ל{squadName(heroP.squad)}</span>
          : <>{sq.title && <b>{sq.title}</b>}{sq.sub && <span>{sq.sub}</span>}</>}
      </div>
      <Columns
        list={list} g={g} className="is-table"
        fill={(s) => val(s) / max}
        cls={(s) => (phase >= 3 && after.get(s.key) === 1 && val(s) > 0 ? 'is-top' : '')}
        foot={(s) => { const d = (rows.get(s.key)?.after ?? 0) - (rows.get(s.key)?.before ?? 0); return d > 0 && phase >= 1 ? <em className="ev-plus">+{fmtPts(d)}</em> : null; }}
        body={(s) => {
          const r = (phase >= 2 ? after : before).get(s.key);
          return (
            <>
              <span className="ev-val"><CountUp to={val(s)} dur={1100} /></span>
              <span key={r} className="ev-rank"><small>מקום</small>{r}</span>
              {heroP?.squad?.key === s.key && g.rows === 1 && <span className="ev-hero"><span className="ev-face"><Face p={heroP} mini size={120} /></span></span>}
            </>
          );
        }}
      />
    </>
  );
}

// ---------- סוף הערב: אותם טורים. השלישי, השני והראשון נחשפים בזה אחר זה ----------
function Podium({ sq, list, members, g }) {
  const phase = usePhase('podium', [600, 1600, 2600, 3800]);
  const rank = rankOf(list, (s) => s.total);
  const max = Math.max(1, ...list.map((s) => s.total));
  const first = list.find((s) => rank.get(s.key) === 1);
  useEffect(() => {
    if (phase === 1 && list.length > 2) sound.play('pop');
    if (phase === 2) sound.play('points');
    if (phase === 3) { sound.play('fanfare'); confetti({ x: 0.5, y: 0.35, count: 220, spread: 120 }); setTimeout(() => confetti({ rain: true, count: 180 }), 700); }
  }, [phase, list.length]);
  // 3, 2, 1 – ומהמקום הרביעי והלאה מוצגים מיד
  const on = (s) => { const r = rank.get(s.key); return r > 3 || phase >= 4 - r; };
  return (
    <>
      <div className="ev-strip is-line is-win">{phase >= 3 && first && <b>🏆 {sq.title || `${squadName(first)} ניצחה בערב!`}</b>}</div>
      <Columns
        list={list} g={g} className="is-table is-podium"
        fill={(s) => (on(s) ? s.total / max : 0)}
        cls={(s) => `${on(s) ? 'is-on' : 'is-off'} is-r${rank.get(s.key)} ${phase >= 3 && s === first ? 'is-top' : ''}`}
        foot={(s) => `${(members.get(s.key) || []).length} שחקנים`}
        body={(s) => on(s) && (
          <>
            <span className="ev-val">{fmtPts(s.total)}</span>
            <span className="ev-rank"><small>מקום</small>{rank.get(s.key)}</span>
          </>
        )}
      />
    </>
  );
}

// ---------- בחירת הנציגים לגמר: כל נציג מופיע בטור של הקבוצה שלו, ונשאר בו גם בבום ----------
const PICK_SUB = {
  best: (x, part) => (part ? `מ-${part} הקבוצות המובילות עולה מי שצבר הכי הרבה נקודות בפרק` : x === 1 ? 'מכל קבוצה עולה מי שצבר הכי הרבה נקודות בפרק' : `מכל קבוצה עולים ${x} שצברו הכי הרבה נקודות בפרק`),
  draw: (x) => (x === 1 ? 'מכל קבוצה מגרילים שחקן אחד' : `מכל קבוצה מגרילים ${x} שחקנים`),
  list: () => 'המנחה בחר/ה מי עולה לגמר',
};
const PICK_ROW_AT = 6400;
function Pick({ state, sq, list, members, serverNow, g }) {
  const tick = useNow(90);
  const el = (serverNow ? serverNow() : tick) - sq.start_at;
  const row = el >= PICK_ROW_AT;
  const pmap = useMemo(() => new Map(state.players.map((p) => [p.id, p])), [state.players]);
  const teams = new Map(sq.teams.map((t) => [t.key, t]));
  const order = list.filter((s) => teams.has(s.key));
  const n = order.length;
  const at = new Map(order.map((s, i) => [s.key, 2200 + i * (2600 / Math.max(1, n))]));   // מתי כל קבוצה "נעצרת"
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
  useEffect(() => { if (row) sound.play('boomIntro'); }, [row]);
  return (
    <>
      <div className="ev-strip is-line">{row ? <b key="row" className="sx-bump">💥 {sq.finalists.length} שחקנים עולים לגמר</b> : <span>{PICK_SUB[sq.mode](sq.x, n < list.length ? n : 0)}</span>}</div>
      <Columns
        list={list} g={g} className={`is-pick ${row ? 'is-row' : ''}`}
        cls={(s) => (!teams.has(s.key) ? 'is-none' : el >= at.get(s.key) ? 'is-done' : '')}
        fill={(s) => (teams.has(s.key) && el >= at.get(s.key) ? 1 : 0)}
        body={(s, i) => {
          const t = teams.get(s.key);
          if (!t) return null;
          const ms = members.get(s.key) || [];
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
