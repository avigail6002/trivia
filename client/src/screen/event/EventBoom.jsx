import { useLayoutEffect, useMemo, useState } from 'react';
import { bandOf, fmt, guessWord, heatColor, isLatinWord, keysOf, unit01, wordLetters } from '../heat.js';
import { useNow, usePhase } from '../hooks.js';
import Field from '../Field.jsx';
import { FireLine, HeatWord, OwnLogo, QuestionText } from '../parts.jsx';
import { useBoomCues } from '../BoomView.jsx';
import { useWordCues } from '../WordBoomView.jsx';
import { squadName } from '../squads.js';
import { nameSizes } from './Race.jsx';
import { Columns, PER_ROW, colsOf } from './Columns.jsx';
import { Face, FullName } from './EventFace.jsx';
import { IceBalls, IceBlast } from './IceBall.jsx';

// ===== הבום במשחק מוסד: העיצוב של הבום הרגיל, והמקום של כל קבוצה קבוע =====
// אותם נתונים ואותם זמנים כמו בבום הרגיל
const GRACE = 3000;
const HIT = [700, 1500, 2600, 4300];
const TREND = { warmer: ['▲', 'התחמם', 'is-warm'], colder: ['▼', 'התקרר', 'is-cold'], same: ['●', 'אותו דבר', 'is-same'] };
const heatOf = (g) => unit01(g?.heat) ?? 0;

function useBoomData(state, finale) {
  const boom = state.boom || { guesses: [], finalists: [], deadlines: {}, out: [] };
  const winnerId = boom.winner_id ?? (finale ? state.chapter?.winner_id ?? null : null);
  const pmap = useMemo(() => new Map(state.players.map((p) => [p.id, p])), [state.players]);
  const byPlayer = useMemo(() => {
    const m = new Map();
    [...boom.guesses].sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0) || (a.at ?? 0) - (b.at ?? 0)).forEach((g) => {
      if (!m.has(g.player_id)) m.set(g.player_id, []);
      m.get(g.player_id).push(g);
    });
    return m;
  }, [boom.guesses]);
  const ids = new Set(boom.finalists?.length ? boom.finalists : state.players.filter((p) => p.status === 'active').map((p) => p.id));
  byPlayer.forEach((_, id) => ids.add(id));
  (boom.out || []).forEach((id) => ids.add(id));
  if (winnerId != null) ids.add(winnerId);
  const finalists = [...ids].map((id) => pmap.get(id)).filter(Boolean);
  const hit = winnerId != null;
  const outSet = new Set(boom.out || []);
  if (!hit) finalists.forEach((p) => { if (p.status && p.status !== 'active') outSet.add(p.id); });
  return { boom, winnerId, hit, byPlayer, finalists, outSet, winner: hit ? pmap.get(winnerId) : null };
}

// ---- השדה: הבום המקורי (קו האש, המרחפים, השובל והתגיות), אלא שכל נציג נשאר מעל החלון של הקבוצה שלו ----
// עד 16 קבוצות – כולן, כל אחת במקומה. מעל זה – הקבוצות שיש להן נציג, לפי אותו סדר
const LINE_Y = 7.6;     // קו האש (rem): כמעט בראש המסך, וכל הגובה שמתחתיו הוא של העלייה והירידה
const SIDE = 27.4;      // הלוח של השאלה מימין, עם הרווח שלידו
const NEAR_TOP = 0.95;
const SNUG = 0.7;       // הרווח (rem) בין הכיתוב של הנציג, כשהוא הכי למטה, לחלון של הקבוצה
// כמה מקום תופס בפועל מה שמתחת לכדור (השם והתגית). מודדים, כי שם יכול להיות בשורה או בשתיים,
// והתגית של "ממתין" נמוכה מהתגית של ניחוש. כך הנציגים יושבים צמוד לחלונות, ולא נשאר שטח ריק
const below = (ft) => {
  const tag = ft.querySelector('.sx-ft-tag');
  const face = ft.querySelector('.sx-tok-av');
  if (!tag || !face) return 0;
  const topIn = (el) => { let y = 0; for (let e = el; e && e !== ft; e = e.offsetParent) { if (!ft.contains(e)) break; y += e.offsetTop; } return y; };
  return topIn(tag) + tag.offsetHeight - topIn(face) - face.offsetHeight / 2;
};
function useRoom(rem) {
  const [room, setRoom] = useState({ wait: 0, guess: 0, foot: 0 });
  useLayoutEffect(() => {
    const stage = document.querySelector('.ev-v-boom');
    if (!stage) return;
    const max = (sel) => Math.max(0, ...[...stage.querySelectorAll('.sx-ft.is-boom')].filter((x) => x.querySelector(sel)).map(below)) / rem;
    const feet = [...stage.querySelectorAll('.ev-foot')].map((x) => x.getBoundingClientRect().top);
    const box = stage.getBoundingClientRect();
    const next = { wait: max('.sx-ft-tag.is-none') || room.wait, guess: max('.sx-ft-tag.is-guess') || room.guess, foot: feet.length ? (box.bottom - Math.min(...feet)) / rem : room.foot };
    if (Object.keys(next).some((k) => Math.abs(next[k] - room[k]) > 0.15)) setRoom(next);
  });
  return room;
}
function useField(state, finalists, vp) {
  const all = state.squads.list;
  const list = all.length > PER_ROW ? all.filter((s) => finalists.some((p) => p.squad?.key === s.key)) : all;
  const g = colsOf(Math.max(1, list.length), vp, SIDE);
  const { rem, w: W, h: H } = vp;
  const mates = (p) => finalists.filter((x) => x.squad?.key === p.squad?.key);
  const most = Math.max(1, ...finalists.map((p) => mates(p).length));
  const av = Math.min(9.6, (g.w * 0.66) / Math.min(most, 1.6));
  const xOf = (p) => {
    const i = list.findIndex((s) => s.key === p?.squad?.key);
    if (i < 0) return (W - SIDE * rem) / 2;
    const m = mates(p);
    return W - (1.6 + SIDE + i * (g.w + g.gap) + ((m.indexOf(p) + 0.5) / m.length) * g.w) * rem;
  };
  const room = useRoom(rem);
  const foot = room.foot || 3.8 + (nameSizes(list, g.w).stack || g.w < 12 ? 9.6 : 8);
  const lowest = (need) => H - (foot + SNUG + need) * rem;
  const wait = room.wait || 8.9 + av * 0.5;
  const y1 = lowest(room.guess || wait + 3.6);   // הניחוש הכי רחוק
  const yOf = (v) => LINE_Y * rem + (1 - (v >= 1 ? 1 : v * NEAR_TOP)) * (y1 - LINE_Y * rem);
  return { list, g, av, xOf, yOf, yWait: Math.max(y1, lowest(wait)), slot: g.w / most, mid: (W - SIDE * rem) / 2 };
}

function BoomField({ serverNow, now, d, f, vp, phase, decided, guessSec, labelOf, lenOf, exactOf, exactHit }) {
  const { boom, winnerId, hit, byPlayer, finalists, outSet } = d;
  const { list, g, av, xOf, yOf, yWait, slot } = f;
  const { rem, w: W, h: H } = vp;
  const [flat, setFlat] = useState(false);   // מחשב בלי תלת-ממד: עיגול רגיל במקום הכדור
  const narrow = slot < 9;
  const len = Math.max(3, ...boom.guesses.map(lenOf));
  const trails = [];
  const items = finalists.map((p) => {
    const guesses = byPlayer.get(p.id) || [];
    const last = guesses[guesses.length - 1];
    const prev = guesses[guesses.length - 2];
    const isWin = p.id === winnerId;
    const isOut = outSet.has(p.id);
    const h = isWin && hit ? 1 : heatOf(last);
    const x = xOf(p);
    const y = last || (isWin && hit) ? yOf(h) : yWait;
    const champ = isWin && phase >= 3;
    const color = heatColor(h * 100);
    const mine = { '--sq': p.squad?.color };
    let cls = 'is-boom';
    if (!isWin && (decided ? phase >= 2 : isOut)) cls += ' is-iced';
    if (!isWin && (decided ? phase >= 3 : isOut)) cls += decided ? ' is-fall' : ' is-out';
    if (champ) cls += ' is-champ';
    let ring = null;
    const dl = boom.deadlines?.[p.id];
    if (!decided && !isOut && dl != null) {
      const remain = Number(dl) - GRACE - (serverNow ? serverNow() : now);
      const secs = Math.max(0, Math.min(guessSec, Math.ceil(remain / 1000)));
      ring = (
        <>
          <svg className={`sx-cd ${secs <= 3 ? 'is-low' : ''}`} viewBox="0 0 100 100" aria-hidden style={mine}>
            <circle className="sx-cd-bg" cx="50" cy="50" r="47" />
            <circle className="sx-cd-fg" cx="50" cy="50" r="47" pathLength="1" style={{ strokeDashoffset: 1 - Math.max(0, Math.min(1, remain / (guessSec * 1000))) }} />
          </svg>
          <span className={`sx-cd-n ${secs <= 3 ? 'is-low' : ''}`}>{secs}</span>
        </>
      );
    }
    if (last && prev && !decided) {
      const y0 = yOf(heatOf(prev));
      if (Math.abs(y0 - y) > 2) trails.push(<i key={`t${p.id}:${last.seq}`} className={`sx-trail ${y < y0 ? 'is-up' : 'is-down'}`} style={{ left: x, top: Math.min(y, y0), height: Math.abs(y0 - y), '--c': color, width: av * rem * 0.55 }} />);
    }
    const tr = TREND[last?.trend];
    const fit = { '--slot': `${slot.toFixed(2)}rem`, '--len': len };
    const tag = champ ? null : (
      <>
        <FullName className="ev-rep-n" name={p.name} />
        {last ? (
          <span className="sx-ft-tag is-guess" style={{ '--c': color, ...fit }}>
            <b>{labelOf(last)}</b>
            <small className={tr?.[2] || ''}>{exactOf(last) ? 'פגיעה!' : tr ? (narrow ? tr[0] : `${tr[0]} ${tr[1]}`) : bandOf(h * 100)?.name}</small>
          </span>
        ) : <span className="sx-ft-tag is-none" style={fit}>{isOut ? 'נגמר הזמן' : narrow ? 'ממתין' : 'ממתין לניחוש…'}</span>}
      </>
    );
    const extra = (
      <>
        {ring}
        {last && <span key={`b${last.seq}`} className="sx-burst" style={{ '--c': color }} />}
        {champ && <span className="sx-champ-crown">👑</span>}
      </>
    );
    return { p, x, y: champ ? H * 0.53 : y, av, k: champ ? Math.min(12, g.w * 0.9) / av : 1, cls, z: isWin ? 6 : 4, dur: champ ? 1300 : 900, extra, tag, name: false, hide: decided && !isWin && phase >= 4, heat: h, iced: cls.includes('is-iced'), face: flat ? <Face p={p} inside={false} mini size={120} /> : <span className="sx-av ev-ball" data-ball={p.id} style={{ '--sq': p.squad?.color }} /> };
  });
  const has = (s) => finalists.some((p) => p.squad?.key === s.key);
  const won = (s) => hit && phase >= 3 && d.winner?.squad?.key === s.key;
  const win = hit ? { x: xOf(d.winner), y: yOf(1) } : null;
  return (
    <>
      <Columns list={list} g={g} className="is-boom" cls={(s) => (won(s) ? 'is-top' : !has(s) ? 'is-none' : hit && phase >= 3 ? 'is-lost' : '')}
        foot={(s) => (won(s) ? <em className="ev-plus">+{fmt(d.share)}</em> : !has(s) ? 'אין נציג בגמר' : null)} />
      <Field items={items}>
        {!(hit && phase >= 3) && <FireLine left={0} />}
        {trails}
        {!flat && <IceBalls balls={items} onFail={() => setFlat(true)} />}
      </Field>
      {win && phase < 3 && !flat && exactHit && <div className="sx-hit"><IceBlast x={win.x} y={win.y} /></div>}
      {win && (flat || !exactHit) && <div className="sx-hit is-under"><div className="sx-hit-blast" style={{ left: win.x, top: win.y }}><i /><i /><i /><b /></div></div>}
    </>
  );
}

// הלוח שמימין: מה משחקים, השאלה, ומה מחפשים. ברגע הפגיעה הוא מתחלף בתשובה
function Side({ state, title, children, hit }) {   // hit – מה שמוצג במקום המספר / המילה הסודית
  return (
    <aside className="ev-card">
      <header><span>{state.chapter && <small>פרק {state.chapter.number}</small>}<b>💥 {title}</b></span><OwnLogo className="is-top" /></header>
      <QuestionText q={state.question} />{hit || children}
    </aside>
  );
}

// ההכרזה: כמו בבום הרגיל. השם כבר בתוך העיגול, לכן מתחתיו רק מה קרה (השם נוסף כשאין לו מקום בעיגול)
const HitHead = ({ exact, big, sub }) => (
  <div className={`sx-hit-head ${exact ? '' : 'is-miss'}`}>
    <div className="sx-hit-kicker">{exact ? '💥 פגיעה! 💥' : 'הבום הוכרע, בלי פגיעה מדויקת'}</div>
    <div className="sx-hit-num" style={{ '--len': [...String(big ?? '')].length }} dir="auto">{big}</div>
    {sub && <div className="sx-hit-sub">{sub}</div>}
  </div>
);
function Hit({ d, f, vp, phase, how, more }) {
  const { rem, w: W } = vp;
  const x = Math.max(16 * rem, Math.min(W - (SIDE + 16) * rem, f.xOf(d.winner)));
  return (
    <div className={`sx-hit ${phase >= 3 ? 'is-zoom' : ''}`}>
      <div className="sx-hit-flash" />
      {phase >= 3 && d.winner && (
        <div className="sx-hit-name" style={{ left: x }}>
          <b>{d.winner.name}</b>
          <span>{how} · ‎+{fmt(d.share)}</span>
          {more && <small className="sx-hit-more">הפרק ממשיך – כולם חוזרים לשחק</small>}
        </div>
      )}
    </div>
  );
}

export function EventNumberBoom({ state, serverNow, vp, finale }) {
  const { question: q } = state;
  const d = useBoomData(state, finale);
  const { boom, winnerId, hit, finalists } = d;
  const f = useField(state, finalists, vp);
  const target = boom.target ?? q?.target ?? null;
  const digits = state.boom_digits ?? (target != null ? String(Math.abs(target)).length : 4);
  const phase = usePhase(hit ? `hit:${winnerId}` : 'live', hit ? HIT : []);
  const now = useNow(250, !hit);
  d.share = boom.bonus ?? state.game.settings?.boom_bonus ?? 500;
  const exact = hit && target != null && boom.guesses.some((g) => g.player_id === winnerId && Number(g.value) === Number(target));
  const closest = hit && !exact && target != null
    ? boom.guesses.filter((g) => g.player_id === winnerId).reduce((b, g) => (!b || Math.abs(g.value - target) < Math.abs(b.value - target) ? g : b), null) : null;
  useBoomCues(boom, winnerId, phase, finalists, (i) => f.xOf(finalists[i]), f.yOf, vp.w, vp.h);
  return (
    <div className={`ev-stage ev-v-boom ${hit && phase >= 1 ? 'is-hit' : ''}`}>
      <Side state={state} title="שאלת בום" hit={hit && phase >= 1 && <HitHead exact={exact} big={target ?? '?'.repeat(digits)} sub={closest && <>הניחוש הקרוב: <b dir="ltr">{closest.value}</b></>} />}>
        <div className="sx-secret">
          <small>המספר הסודי, {digits} ספרות</small>
          <div className={`sx-secret-d ${digits > 6 ? 'is-long' : ''}`} dir="ltr">
            {(target != null && hit && phase >= 1 ? String(target).padStart(digits, '0') : '?'.repeat(digits)).split('').map((x, i) => (
              <span key={`${x}${i}`} className={x === '?' ? 'is-q' : 'is-on'} style={{ '--i': i }}>{x}</span>
            ))}
          </div>
        </div>
      </Side>
      <BoomField {...{ serverNow, now, d, f, vp, phase }} decided={hit} guessSec={state.game.settings?.boom_guess_sec || 10} lenOf={(g) => String(g.value).length}
        labelOf={(g) => <bdi dir="ltr">{g.value}</bdi>} exactOf={(g) => target != null && Number(g.value) === Number(target)} exactHit={exact} />
      {hit && <Hit {...{ d, f, vp, phase }} how={exact ? 'פגע/ה בבום' : 'ניצח/ה בבום'}
        more={boom.final === false && state.stage === 'boom_end' && state.next_item?.same_chapter} />}
    </div>
  );
}

export function EventWordBoom({ state, serverNow, vp }) {
  const d = useBoomData(state, false);
  const { boom, winnerId, hit, finalists, outSet, byPlayer } = d;
  const f = useField(state, finalists, vp);
  const now = useNow(250, !hit);
  const tiles = boom.board?.tiles || boom.tiles || [];
  const word = boom.word || null;
  const L = boom.board?.length ?? boom.length ?? wordLetters(word).length ?? 0;
  const latin = boom.board?.latin ?? isLatinWord(tiles);
  const isExact = (g) => !!g && (g.percent === 100 || heatOf(g) >= 0.9999);
  const pctOf = (g) => (isExact(g) ? 100 : g?.percent ?? Math.min(99, Math.round(heatOf(g) * 100)));
  const textOf = (g) => guessWord(g, tiles);
  const failed = !hit && (state.stage === 'boom_end' || (finalists.length > 0 && finalists.every((p) => outSet.has(p.id))));
  const decided = hit || failed;
  const phase = usePhase(decided ? `whit:${winnerId ?? 'none'}` : 'live', decided ? HIT : []);
  const won = hit ? byPlayer.get(winnerId) || [] : [];
  const exact = hit && won.some(isExact);   // מי שנשאר אחרון בלי לפגוע מנצח, אבל זו לא "פגיעה"
  const closest = hit && !exact ? won.reduce((b, g) => (!b || heatOf(g) >= heatOf(b) ? g : b), null) : null;
  const shown = decided && phase >= 1 && word ? wordLetters(word) : null;
  const ans = new Set(shown ? boom.ans || keysOf(word, tiles) || [] : []);
  d.share = boom.bonus ?? 500;
  useWordCues(boom, winnerId, failed, phase, f.xOf(d.winner) / vp.w, 0.4);
  return (
    <div className={`ev-stage ev-v-boom is-word ${hit && phase >= 1 ? 'is-hit' : ''}`}>
      <Side state={state} title="בום מילה" hit={hit && phase >= 1 && <HitHead exact={exact} big={word} sub={closest && <>הניחוש הקרוב: <HeatWord text={textOf(closest)} pct={pctOf(closest)} /></>} />}>
        <div className="sx-secret">
          <small>המילה הסודית, {L} אותיות</small>
          <div className={`sx-secret-d ${L > 5 ? 'is-long' : 'is-mid'}`} dir={latin ? 'ltr' : 'rtl'}>
            {Array.from({ length: L }, (_, i) => { const ch = shown?.[i]; return <span key={`${i}:${ch || '?'}`} className={ch ? 'is-on' : 'is-q'} style={{ '--i': i }}>{ch || '?'}</span>; })}
          </div>
        </div>
        {/* הלוח כמו מקשי הטלפון: האות ומעליה המקש שלה */}
        <div className="ev-pad" dir="ltr">
          {tiles.map((t, k) => <span key={k} className={`${boom.removed?.[k] != null ? 'is-gone' : ''} ${ans.has(k) ? 'is-word' : ''}`}><small>{k + 1}</small><b>{t}</b></span>)}
        </div>
      </Side>
      <BoomField {...{ serverNow, now, d, f, vp, phase, decided }} guessSec={boom.guess_sec || state.game.settings?.boom_guess_sec || 10} lenOf={() => L}
        labelOf={(g) => <HeatWord text={textOf(g)} pct={pctOf(g)} />} exactOf={isExact} exactHit={exact} />
      {hit && <Hit {...{ d, f, vp, phase }} how={exact ? 'ניחש/ה את המילה' : 'ניצח/ה בבום'}
        more={boom.final === false && state.stage === 'boom_end'} />}
      {failed && (
        <div className="sx-hit wb-fail" style={{ '--mid': `${f.mid}px` }}>
          <div className="wb-frost-flash" />
          {phase >= 1 && (
            <div className="sx-hit-head is-fail">
              <div className="sx-hit-kicker">❄ אף אחד לא פיצח את המילה ❄</div>
              <div className="sx-hit-sub">{finalists.length > 0 && finalists.every((p) => outSet.has(p.id)) ? 'כל שחקני הגמר יצאו על זמן' : 'הבום נגמר בלי מנצח'}</div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
