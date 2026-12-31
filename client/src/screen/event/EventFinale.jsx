import { useEffect, useMemo } from 'react';
import { CountUp, usePhase } from '../hooks.js';
import { confetti } from '../confetti.js';
import { sound } from '../sound.js';
import { fmtPts, squadName } from '../squads.js';
import { WinCard } from './EventMoments.jsx';
import { Say, Status, markOf } from './Race.jsx';

// ===== מי מובילה ומי ניצחה: טבלת הערב והפודיום של סוף המשחק =====

// מהגבוה לנמוך. שוות בנקודות – אותו מקום
const ranked = (list, val) => {
  const order = [...list].sort((a, b) => val(b) - val(a) || a.i - b.i);
  return order.map((s, at) => ({ s, at, rank: 1 + list.filter((x) => val(x) > val(s)).length }));
};

// ---------- טבלת הערב: שורה לכל קבוצה, הראשונה למעלה וגדולה. הנקודות נוספות, ואז השורות מחליפות מקומות ----------
const STEPS = [900, 2300, 3700];
export function Standings({ state, sq, list, vp }) {
  const phase = usePhase(`tb:${sq.view}:${sq.no}`, STEPS);
  const all = useMemo(() => list.map((s, i) => ({ ...s, i })), [list]);
  const rows = useMemo(() => new Map(sq.rows.map((r) => [r.key, r])), [sq.rows]);
  const old = (s) => rows.get(s.key)?.before ?? 0;
  const now = (s) => rows.get(s.key)?.after ?? 0;
  const before = useMemo(() => ranked(all, old), [all, rows]);   // eslint-disable-line react-hooks/exhaustive-deps
  const after = useMemo(() => ranked(all, now), [all, rows]);    // eslint-disable-line react-hooks/exhaustive-deps
  const fresh = before.every((x) => old(x.s) === 0);             // תחילת הערב: אין עדיין מקומות להחליף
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
  const val = phase >= 1 ? now : old;
  const place = new Map((phase >= 2 || fresh ? after : before).map((x) => [x.s.key, x]));
  const max = Math.max(1, ...sq.rows.map((r) => r.after));
  const was = new Map(before.map((x) => [x.s.key, x.rank]));
  const [one, two] = after;
  const tie = two && now(one.s) === now(two.s);
  const lead = two ? now(one.s) - now(two.s) : 0;
  const top = after.filter((x) => x.rank === 1).map((x) => x.s.name);
  const done = phase >= 3 && now(one.s) > 0;
  const news = tie ? (top.length > 2 ? 'תיקו בצמרת!' : `תיקו בראש! ${top.join(' ו')}`)
    : !fresh && was.get(one.s.key) !== 1 ? `מהפך! ${squadName(one.s)} עולה לראש!` : `${squadName(one.s)} מובילה!`;
  // טור אחד עד 8 קבוצות; יותר מזה – שניים או שלושה טורים של שורות
  const n = all.length, cols = n <= 8 ? 1 : n <= 18 ? 2 : 3, per = Math.ceil(n / cols);
  const H = vp.h / vp.rem - 20.4 - 3.8, gap = per > 6 ? 0.7 : 1;
  const big = cols === 1 ? 1.4 : 1;   // המקום הראשון גבוה יותר
  const h = Math.min(8.4, (H - gap * (per - 1)) / (per - 1 + big));
  return (
    <>
      <Status state={state} no={sq.no} of={sq.of} />
      <div className="ev-panel is-said">
        {done ? <Say id="news" sub={tie ? <><b>{fmtPts(now(one.s))}</b> נקודות</> : <>{lead * 20 < now(one.s) && 'רק '}<b>{fmtPts(lead)}</b> נקודות לפני {squadName(two.s)}</>}>{news}</Say>
          : hero && heroP ? <Say id="hero" sub={<>{hero.label}, <b dir="ltr">+{fmtPts(hero.bonus)}</b> ל{squadName(heroP.squad)}</>}>{heroP.name}</Say>
            : <Say id="t">{sq.view === 'end' ? `סוף פרק ${state.chapter?.number ?? ''}` : 'מי מובילה הערב?'}</Say>}
      </div>
      <div className={`ev-rank ${done ? 'is-done' : ''} ${cols > 1 ? 'is-many' : ''}`} style={{ '--cols': cols, '--h': `${h.toFixed(2)}rem` }}>
        {all.map((s) => {
          const { at, rank } = place.get(s.key);
          const row = at % per, first = cols === 1 && at === 0;
          const y = cols === 1 ? (at === 0 ? 0 : h * big + gap + (at - 1) * (h + gap)) : row * (h + gap);
          const up = !fresh && phase >= 2 ? was.get(s.key) - rank : 0;
          const more = now(s) - old(s);
          return (
            <section key={s.key} className={`ev-rk ${rank === 1 ? 'is-1' : ''}`} style={{ '--sq': s.color, '--col': Math.floor(at / per), '--y': `${y.toFixed(2)}rem`, '--rh': `${(first ? h * big : h).toFixed(2)}rem`, '--v': Math.max(0, val(s) / max), '--i': at }}>
              <i className="ev-rk-bar" />
              <b className="ev-rk-n">{rank}</b>
              {markOf(s)}
              <strong>{s.name}</strong>
              {up > 0 && <em>▲ {up}</em>}
              <span>{more > 0 && phase >= 1 && phase < 3 && <small dir="ltr">+{fmtPts(more)}</small>}<CountUp to={val(s)} dur={1100} /></span>
            </section>
          );
        })}
      </div>
    </>
  );
}

// ---------- סוף הערב: מקום שלישי, מקום שני, רגע של מתח – ואז "בום" עם שם המנצחת על כל המסך, והפודיום ----------
const THIRD = 1, SECOND = 2, HUSH = 3, FIRE = 4, FINAL = 5;
export function Podium({ state, sq, list }) {
  const all = useMemo(() => list.map((s, i) => ({ ...s, i })), [list]);
  const order = ranked(all, (s) => s.total);
  const n = order.length;
  const phase = usePhase('podium', n > 2 ? [900, 3900, 6900, 9000, 11900] : [0, 900, 3900, 6000, 8900]);
  const wins = order.filter((x) => x.rank === 1);
  const tie = wins.length > 1;
  const first = order[0];
  const names = wins.map((x) => x.s.name);
  useEffect(() => {
    if (phase === THIRD && n > 2) sound.play('land');
    if (phase === SECOND) sound.play('points');
    if (phase === HUSH) sound.play('drum');
    if (phase === FINAL) { confetti({ x: 0.5, y: 0.35, count: 220, spread: 120 }); setTimeout(() => confetti({ rain: true, count: 180 }), 700); }
  }, [phase, n]);
  const on = (at) => (at === 0 ? phase >= FINAL : at === 1 ? phase >= SECOND : phase >= THIRD);
  const say = (x) => <Say id={`p${x.at}`} sub={<><b>{fmtPts(x.s.total)}</b> נקודות</>}>{`מקום ${x.rank === 1 ? 'ראשון' : x.rank === 2 ? 'שני' : 'שלישי'}: ${x.s.name}`}</Say>;
  return (
    <div className={`ev-pod ${phase === HUSH || phase === FIRE ? 'is-hush' : ''} ${phase >= FINAL ? 'is-won' : ''}`} style={{ '--win': first?.s.color }}>
      <Status state={state} />
      <div className={`ev-panel is-said ${phase >= FINAL ? 'is-win' : ''}`}>
        {phase >= FINAL ? <Say id="win">{sq.title || (tie ? (names.length > 2 ? 'תיקו בצמרת!' : `תיקו! ${names.join(' ו')}`) : `${squadName(first.s)} ניצחה בערב!`)}</Say>
          : phase >= HUSH ? <Say id="who">ובמקום הראשון…</Say>
            : phase === SECOND && n > 1 ? say(order[1])
              : phase === THIRD && n > 2 ? say(order[2])
                : <Say id="start">התוצאות של הערב</Say>}
      </div>
      <div className={`ev-steps ${n < 3 ? 'is-duo' : ''} ${n > 18 ? 'is-high' : ''}`}>
        {[1, 0, 2].map((at) => {
          const x = order[at];
          if (!x) return null;
          return (
            <section key={x.s.key} className={`ev-step is-p${at + 1} ${on(at) ? 'is-on' : ''}`} style={{ '--sq': x.s.color, '--len': [...x.s.name].length }}>
              <div className="ev-step-who">
                {at === 0 && <i className="ev-crown">👑</i>}
                {markOf(x.s)}
                <strong>{x.s.name}</strong>
                <span>{fmtPts(x.s.total)} <small>נקודות</small></span>
              </div>
              <div className="ev-step-box"><b>{on(at) ? x.rank : '?'}</b></div>
            </section>
          );
        })}
      </div>
      {n > 3 && (
        <div className={`ev-rest ${n > 9 ? 'is-many' : ''} ${n > 18 ? 'is-tiny' : ''}`}>
          {order.slice(3).map((x) => <span key={x.s.key} style={{ '--sq': x.s.color }}><b>{x.rank}</b>{markOf(x.s)}<strong>{x.s.name}</strong><em>{fmtPts(x.s.total)}</em></span>)}
        </div>
      )}
      {phase >= FIRE && <WinCard name={tie ? 'תיקו!' : first.s.name} sub={tie ? (names.length > 2 ? 'כמה קבוצות במקום הראשון' : names.join(' ו')) : 'מקום ראשון!'} color={first.s.color} />}
    </div>
  );
}
