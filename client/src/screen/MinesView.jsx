import { squadName, squadMark } from './squads.js';
import { useEffect, useRef, useState } from 'react';
import Avatar from '../components/Avatar.jsx';
import { OwnLogo, QuestionText } from './parts.jsx';
import { sound } from './sound.js';
import { confetti } from './confetti.js';
import { SquadBadge, SquadLogo } from './SquadBadge.jsx';
import { TeamBadge } from './teamBadge.jsx';
import '../styles/mines.css';

// ===== "שדה מוקשים" במשחק החי (סוג של שאלת בום) =====
// כל המצב מגיע מהשרת (state.mines – ראו minesSnap ב-services/game.js), כולל הזמנים של כל רגע:
// הלוח נכנס (board_at), הגרלת הסדר, "רולטה" לפני תור בהגרלה (draw_from → turn_at), ההקשה האחרונה (last.at)
// והחשיפה שלה, וסוף הלוח (end_at). המסך רק מחשב מה להציג עכשיו לפי שעון השרת – כך כל המסכים מתואמים,
// והשרת מחכה לאנימציות (TIMING) לפני שהוא נותן את התור הבא לטלפון.
// העיצוב – כמו בהדמיה (MinesDemo.jsx): תשובה נכונה בוערת 🔥, מוקש מקפיא ❄.

const GRACE = 3000;   // השרת מוסיף 3 שניות חסד לדדליין – הטבעת מציגה את זמן התור של הטלפון
const DEF_TIMING = { board: 2600, orderPad: 1300, orderStep: 320, draw: 2600, gap: 700, press: 1400, safe: 1700, mine: 3200, clear: 2600 };
export const pts = (x) => Math.round(Number(x) || 0).toLocaleString('he-IL');
const firstName = (p) => (p?.squad?.own ? p.name : String(p?.name || '').split(' ')[0]);   // במשחק של מוסד – השם המלא
const riskColor = (r) => (r < 0.2 ? '#B8F1FF' : r < 0.35 ? '#7FD6FF' : r < 0.5 ? '#3EC5FF' : '#1A5CFF');
const MODE = { order: { icon: '🔢', label: 'תורות לפי הסדר' }, random: { icon: '🎲', label: 'הגרלה בכל תור' } };

// מה מוצג עכשיו: pre (עוד לפני הלוח – כרטיס / הגרלת השחקנים) · board · order · draw · gap · turn · press · reveal · clear · result
export function minesPhase(m, now) {
  const T = { ...DEF_TIMING, ...(m.timing || {}) };
  if (m.result) return 'result';
  if (now < m.board_at) return 'pre';
  if (now < m.board_at + T.board) return 'board';
  const orderEnd = m.board_at + T.board + T.orderPad * 2 + m.players.length * T.orderStep;
  if (m.mode === 'order' && !m.log.length && now < orderEnd) return 'order';
  const L = m.last;
  if (L) {
    const pressEnd = L.timeout ? L.at : L.at + T.press;
    if (now < pressEnd) return 'press';
    if (now < pressEnd + (L.ok ? T.safe : T.mine)) return 'reveal';
  }
  if (m.end_at != null) return 'clear';
  if (m.cur == null) return 'gap';
  if (m.draw_from != null && now < m.turn_at) return now >= m.draw_from ? 'draw' : 'gap';
  return now >= m.turn_at ? 'turn' : 'gap';
}

// "רולטה": מי מואר עכשיו – מאט לקראת הסוף ונעצר על מי שנבחר
function drawLitOf(m, now) {
  const E = m.eligible || [];
  if (E.length < 2 || m.draw_from == null) return m.cur;
  const hold = 650;
  const span = Math.max(1, m.turn_at - m.draw_from - hold);
  const x = Math.min(1, Math.max(0, (now - m.draw_from) / span));
  if (x >= 1) return m.cur;
  const steps = 15;
  const i = Math.floor(steps * (1 - (1 - x) ** 2));
  const off = Math.abs(Math.floor(m.draw_from / 97)) % E.length;
  return E[(i + off) % E.length];
}

// גודל האייקונים בשורת המתמודדים לפי מספרם
function rowSize(n) {
  const slot = Math.min(13, 69 / Math.max(1, n));
  return { slot, av: Math.min(7, slot * 0.64) };
}

// שעון שמתקדם רק כשהמשחק לא מוקפא
function useMinesNow(serverNow, paused) {
  const [, tick] = useState(0);
  const frozen = useRef(null);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 100);
    return () => clearInterval(t);
  }, []);
  if (paused) { if (frozen.current == null) frozen.current = serverNow(); return frozen.current; }
  frozen.current = null;
  return serverNow();
}

// כל מה שמחושב ומושמע בשדה המוקשים – משותף למסך הרגיל ולמסך האירוע (event/EventMines.jsx)
export function useMines({ state, serverNow, finale = false }) {
  const m = state.mines;
  const now = useMinesNow(serverNow, state.paused);
  const stageRef = useRef(null);
  const ph = m ? (finale && m.result ? 'result' : minesPhase(m, now)) : 'pre';
  const T = { ...DEF_TIMING, ...(m?.timing || {}) };
  const pmap = new Map(state.players.map((p) => [p.id, p]));
  // משחק עם קבוצות (אש נגד קרח): הקבוצה של כל מתמודד – mines.teams (ואם אין – players[i].team)
  const P = (pid) => {
    const p = pmap.get(pid) || { id: pid, name: '', avatar: {} };
    const team = m?.teams?.[pid] ?? p.team ?? null;
    return team === (p.team ?? null) ? p : { ...p, team };
  };

  // ---- צלילים ואפקטים: פעם אחת לכל אירוע (לפי השלב ומספר החשיפות) ----
  const evKey = m ? `${state.chapter?.number}:${state.index}:${ph}:${m.log.length}` : null;
  const lit = m && ph === 'draw' ? drawLitOf(m, now) : null;
  useEffect(() => {
    if (!m || !evKey) return undefined;
    const timers = [];
    const later = (ms, fn) => timers.push(setTimeout(fn, ms));
    const L = m.last;
    if (ph === 'board') sound.play('whoosh');
    if (ph === 'order') {
      sound.play('drum');
      m.players.forEach((_, i) => later(T.orderPad + i * T.orderStep, () => sound.play('tick')));
      later(T.orderPad + m.players.length * T.orderStep + 200, () => sound.play('chime'));
    }
    if (ph === 'turn') sound.play(m.mode === 'random' ? 'land' : 'blip');
    if (ph === 'press') { sound.play('pop'); sound.tension(null); later(400, () => sound.play('heartbeat')); }
    if (ph === 'reveal' && L) {
      sound.tension(null);
      if (L.ok) { sound.play('ignite'); later(350, () => sound.play('points')); }
      else {
        sound.play(L.timeout ? 'timeup' : 'boom');
        later(180, () => sound.play('freeze'));
        if (!L.timeout) later(700, () => sound.play('shatter'));
        stageRef.current?.animate?.(
          [{ translate: '0 0' }, { translate: '-1.2rem .5rem' }, { translate: '1rem -.6rem' }, { translate: '-.6rem .3rem' }, { translate: '.4rem 0' }, { translate: '0 0' }],
          { duration: 600, easing: 'ease-out' },
        );
      }
    }
    if (ph === 'clear') { sound.tension(null); sound.play('reveal'); }
    if (ph === 'result' && m.result) {
      sound.tension(null);
      const n = m.result.survivors.length;
      if (!n) { sound.play('freeze'); later(400, () => sound.play('fall')); }
      else {
        sound.play(n === 1 ? 'fanfare' : 'chime');
        later(700, () => sound.play('points'));
        confetti({ x: 0.5, y: 0.42, count: n === 1 ? 220 : 140 });
        if (n === 1) later(700, () => confetti({ rain: true, count: 140 }));
      }
    }
    return () => timers.forEach(clearTimeout);
  }, [evKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (lit != null) sound.play('tick'); }, [lit]);

  // ---- הזמן של התור: עד הדדליין שקבע הטלפון (בלי החסד), ולא יותר מזמן התור ----
  const turnMs = (m?.sec || 10) * 1000;
  const end = m && m.deadline ? m.deadline - GRACE : m && m.turn_at ? m.turn_at + turnMs : null;
  const left = ph === 'turn' && end != null ? Math.max(0, Math.min(turnMs, end - now)) : null;
  const leftSec = left == null ? null : Math.ceil(left / 1000);
  useEffect(() => {
    if (leftSec == null || state.paused) return;
    sound.tension(0.25 + 0.75 * (1 - left / turnMs));
    if (leftSec <= 5 && leftSec > 0) sound.play('count');
  }, [leftSec, state.paused]); // eslint-disable-line react-hooks/exhaustive-deps
  // בהקפאה – כמו בשאר המשחק: שכבת המתח נעצרת (וחוזרת בשנייה הבאה של התור אחרי ההמשך)
  useEffect(() => { if (state.paused) sound.tension(null); }, [state.paused]);
  useEffect(() => () => sound.tension(null), []);

  if (!m) return null;

  const L = m.last;
  const showing = (ph === 'press' || ph === 'reveal') && L && L.slot != null ? L : null;   // המשבצת שנלחצה – עם התשובה הישנה
  const revealEnd = L ? (L.timeout ? L.at : L.at + T.press) + (L.ok ? T.safe : T.mine) : 0;
  const fresh = L && L.slot != null && L.fresh && !showing && now < revealEnd + 1500 ? L.slot : null;
  const started = ph !== 'pre';
  const ended = ph === 'clear' || ph === 'result';
  const turnPid = ph === 'turn' || ph === 'gap' ? m.cur : showing || ph === 'reveal' ? L?.pid : null;
  const tot = m.totals || { safe: 0, mines: 0, safe_found: 0, mines_found: 0 };
  const tiles = m.board.map((c, k) => (showing && showing.slot === k ? { text: showing.text, ok: showing.ok, why: showing.why, shown: true } : c));
  // כמה פעמים כל משבצת התחלפה – מפתח המשבצת (ולא הטקסט: יכולות להיות שתי תשובות עם אותו טקסט)
  const gen = Array.from({ length: m.board.length }, (_, k) => m.log.filter((e) => e.slot === k).length);
  // מדחום הסכנה – רק כשהמסך יודע מה על הלוח (במנחה / בסוף). אחרת: לפי מה שנשאר במאגר
  const leftSafe = tot.safe - tot.safe_found;
  const leftMines = tot.mines - tot.mines_found;
  const risk = leftSafe + leftMines ? leftMines / (leftSafe + leftMines) : 0;
  const mode = MODE[m.mode] || MODE.order;
  const eligible = ph === 'draw' && m.eligible ? new Set(m.eligible) : null;
  const outOf = (pid) => [...m.log].reverse().find((e) => e.pid === pid && !e.ok) || null;
  const won = (pid) => ph === 'result' && m.result?.survivors.includes(pid);
  return { m, now, stageRef, ph, T, P, lit, turnMs, left, leftSec, L, showing, fresh, started, ended, turnPid, tot, tiles, gen, leftSafe, leftMines, risk, mode, eligible, outOf, won };
}

export default function MinesView({ state, serverNow, finale = false }) {
  const x = useMines({ state, serverNow, finale });
  if (!x) return null;
  const { m, stageRef, ph, T, P, lit, turnMs, left, leftSec, L, started, ended, turnPid, tot, leftSafe, leftMines, risk, mode, eligible, outOf, won } = x;
  const { slot: rowSlot, av } = rowSize(m.players.length || 1);

  return (
    <div className={`mn-stage mn-ph-${ph}`} ref={stageRef} style={{ '--temp': started ? Math.max(0.12, Math.min(0.9, 0.85 - risk)) : 0.5 }}>
      <header className="sx-top is-boom mn-top">
        <div className="sx-top-r">
          <div className="sx-qnum">
            {state.chapter && <small>פרק {state.chapter.number}</small>}
            <b className="sx-qnum-boom">💣</b>
          </div>
          <div className="sx-chips">
            <span className="sx-chip sx-chip-type is-mines">שדה מוקשים</span>
            <span className="sx-chip">{m.final ? 'הגמר' : 'דו־קרב בונוס'}</span>
          </div>
          <OwnLogo className="is-top" />
        </div>
        <div className="sx-top-c">
          {started && (
            <div className="sx-funnel is-boom">
              <div className="sx-funnel-l">
                <span>שורדים</span><b key={m.alive.length} className="sx-bump">{m.alive.length}</b>
                <span>מתוך {m.players.length}</span>
                <span className="sx-funnel-sep">·</span>
                <span>{mode.icon} {mode.label}</span>
              </div>
              <div className="sx-funnel-dots mn-dots">
                {m.players.map((pid) => <i key={pid} className={m.alive.includes(pid) ? 'is-done' : 'is-ice'} />)}
              </div>
            </div>
          )}
        </div>
        <div className="sx-top-l">
          {started && (
            <div className="sx-count mn-count">
              <div className="sx-count-line"><span>נמצאו</span><b key={tot.safe_found} className="sx-bump">{tot.safe_found}</b><span>מתוך {tot.safe} נכונות</span></div>
              <div className="sx-count-bar"><i style={{ width: `${(tot.safe_found / Math.max(1, tot.safe)) * 100}%` }} /></div>
            </div>
          )}
          {left != null && (
            <div className={`sx-ring mn-ring ${leftSec <= 3 ? 'is-urgent' : ''}`}>
              <svg viewBox="0 0 100 100" aria-hidden>
                <circle className="sx-ring-bg" cx="50" cy="50" r="44" />
                <circle className="sx-ring-fg" cx="50" cy="50" r="44" pathLength="1" style={{ strokeDashoffset: 1 - left / turnMs }} />
              </svg>
              <b key={leftSec}>{leftSec}</b>
            </div>
          )}
        </div>
      </header>

      {/* מדחום הסכנה: כמה מהתשובות שנשארו הן מוקשים */}
      {started && !ended && (
        <div className="mn-thermo" style={{ '--risk': risk, '--rc': riskColor(risk) }}>
          <span className="mn-thermo-h">סכנת<br />קפיאה</span>
          <span className="mn-thermo-tube"><i /></span>
          <b key={Math.round(risk * 100)}>{Math.round(risk * 100)}%</b>
          <small>{leftMines} מוקשים<br />עוד בשדה</small>
        </div>
      )}

      {started && ph !== 'board' && <MinesBoard x={x} />}

      <Caption m={m} ph={ph} P={P} lit={lit} leftSafe={leftSafe} />

      {/* המתמודדים */}
      {started && ph !== 'board' && (
        <div className="mn-row" style={{ '--slot': `${rowSlot}rem`, '--av': `${av}rem` }}>
          {m.players.map((pid, i) => {
            const p = P(pid);
            const o = m.alive.includes(pid) ? null : outOf(pid);
            const active = pid === turnPid && !o;
            const cls = ['mn-tok', active ? 'is-turn' : '', !m.alive.includes(pid) ? 'is-out' : '', lit === pid ? 'is-lit' : '',
              eligible && !eligible.has(pid) && m.alive.includes(pid) ? 'is-wait' : '', won(pid) ? 'is-win' : ''].join(' ');
            const frac = active && left != null ? left / turnMs : 0;
            return (
              <div key={pid} className={cls} style={{ '--d': `${i * 50}ms` }}>
                <div className="mn-tok-av">
                  <Avatar avatar={p.avatar || {}} name={p.name} className="sx-av" size={64} />
                  <SquadBadge squad={p.squad} mini /><TeamBadge team={p.team} mini />
                  {active && left != null && (
                    <>
                      <svg className={`sx-cd ${leftSec <= 3 ? 'is-low' : ''}`} viewBox="0 0 100 100" aria-hidden>
                        <circle className="sx-cd-bg" cx="50" cy="50" r="47" />
                        <circle className="sx-cd-fg" cx="50" cy="50" r="47" pathLength="1" style={{ strokeDashoffset: 1 - frac }} />
                      </svg>
                      <span className={`sx-cd-n ${leftSec <= 3 ? 'is-low' : ''}`}>{leftSec}</span>
                    </>
                  )}
                  {m.mode === 'random'
                    ? (m.turns?.[pid] ? <span className="mn-tok-badge" title="כמה פעמים היה בתור">×{m.turns[pid]}</span> : null)
                    : <span className="mn-tok-badge">{i + 1}</span>}
                </div>
                <span className="sx-ft-name">{firstName(p)}</span>
                {!m.alive.includes(pid) ? <span className="sx-ft-tag mn-tag-ice">{o?.timeout ? '⏱ קפא' : '❄ קפא'}</span>
                  : won(pid) ? <span className="sx-ft-tag is-fire"><b dir="ltr">+{pts(m.result.share)}</b></span> : null}
              </div>
            );
          })}
        </div>
      )}

      {/* פאנל הצד: השאלה ויומן החשיפות */}
      <aside className="sx-panel sx-panel-boom mn-panel">
        {started && state.question ? <QuestionText q={state.question} /> : <div className="mn-panel-wait">שדה מוקשים</div>}
        {started && (
          <div className="mn-pools">
            <div className="mn-pool is-fire">
              <span>🔥 נכונות</span>
              <i><em style={{ width: `${(tot.safe_found / Math.max(1, tot.safe)) * 100}%` }} /></i>
              <b>{tot.safe_found}/{tot.safe}</b>
            </div>
            <div className="mn-pool is-ice">
              <span>❄ מוקשים</span>
              <i><em style={{ width: `${(tot.mines_found / Math.max(1, tot.mines)) * 100}%` }} /></i>
              <b>{tot.mines_found}/{tot.mines}</b>
            </div>
          </div>
        )}
        {started && state.squads && <SquadSurvivors m={m} P={P} list={state.squads.list} />}
        {started && (
          <div className="mn-log">
            <div className="mn-log-h">נחשפו <span>· {m.deck_left} עוד במאגר</span></div>
            <ol>
              {/* החשיפה האחרונה נכנסת ליומן רק כשהיא נחשפת במסך (לא בזמן ש"רועדת") */}
              {m.log.map((e, i) => ({ e, key: i + 1 })).filter(({ e }) => !(ph === 'press' && e === m.log[m.log.length - 1] && L && !L.timeout))
                .reverse().map(({ e, key }) => (
                  <li key={key} className={e.ok ? 'is-fire' : 'is-ice'}>
                    <span className="mn-log-av"><Avatar avatar={P(e.pid).avatar || {}} name={P(e.pid).name} className="sx-av" size={30} /></span>
                    <span className="mn-log-t">
                      <b>{e.timeout ? 'לא הקיש בזמן' : e.text}</b>
                      <small>{firstName(P(e.pid))}{!e.ok && e.why ? ` · ${e.why}` : ''}</small>
                    </span>
                    <span className="mn-log-p">{e.ok ? 'אש' : 'קפא'}</span>
                  </li>
                ))}
            </ol>
            {!m.log.length && <p className="mn-log-empty">כל תשובה שתיחשף תירשם כאן</p>}
          </div>
        )}
        {started && <div className="mn-panel-pool">🏆 <b>{pts(m.points)}</b> נקודות יתחלקו בין השורדים</div>}
      </aside>

      {ph === 'board' && <QuestionCard m={m} q={state.question} mode={mode} tot={tot} />}
      {ph === 'order' && <OrderDraw m={m} P={P} T={T} />}
      {ph === 'result' && m.result && <Result result={m.result} points={m.points} final={m.final} P={P} />}
    </div>
  );
}

// ---- משחק קבוצות: כמה שורדים נשארו לכל קבוצה ----
function SquadSurvivors({ m, P, list }) {
  const rows = list.map((s) => {
    const ids = m.players.filter((pid) => P(pid).squad?.key === s.key);
    return { s, n: ids.length, alive: ids.filter((pid) => m.alive.includes(pid)).length };
  }).filter((r) => r.n > 0);
  return (
    <div className="sq-mines-board">
      {rows.map(({ s, n, alive }) => (
        <span key={s.key} className={alive ? '' : 'is-dead'} style={{ '--sq': s.color }}>
          <SquadLogo squad={s} />
          {n > 1 ? <>{alive}/{n}</> : alive ? '🔥' : '❄'}
        </span>
      ))}
    </div>
  );
}

// הלוח: 9 משבצות, בסידור של מקשי הטלפון
export function MinesBoard({ x }) {
  const { tiles, ph, ended, fresh, gen, P, L } = x;
  return (
    <div className="mn-board">
      {tiles.map((c, k) => {
        if (!c) return <div key={`e${k}`} className="mn-tile is-empty"><span className="mn-key">{k + 1}</span></div>;
        const isShown = Boolean(c.shown);
        const picking = isShown && ph === 'press';
        const blaze = isShown && ph === 'reveal';
        const endShow = ended && !isShown && typeof c.ok === 'boolean';
        const cls = [
          'mn-tile',
          picking ? 'is-picking' : '',
          blaze && c.ok ? 'is-fire' : '',
          blaze && !c.ok ? 'is-ice' : '',
          endShow ? (c.ok ? 'is-fire-shown' : 'is-ice-shown') : '',
          fresh === k ? 'is-fresh' : '',
        ].join(' ');
        return (
          <div key={`${k}:${gen[k]}:${isShown ? 1 : 0}`} className={cls} style={{ '--i': k }}>
            <span className="mn-key">{k + 1}</span>
            <span className="mn-tile-t"><bdi>{c.text}</bdi></span>
            {blaze && <span className="mn-tile-by">{c.ok ? '🔥' : '❄'} {firstName(P(L.pid))}</span>}
            {blaze && c.ok && <span className="mn-blast" aria-hidden><b /><i /><i /><i /><i /><i /><i /></span>}
            {blaze && !c.ok && <span className="mn-shards" aria-hidden>{Array.from({ length: 12 }, (_, j) => <i key={j} style={{ '--a': `${j * 30 + 8}deg` }} />)}</span>}
          </div>
        );
      })}
    </div>
  );
}

// ---- שורת ההסבר מתחת ללוח ----
export function Caption({ m, ph, P, lit, leftSafe }) {
  let body = null;
  let tone = '';
  const name = (pid) => <b>{firstName(P(pid))}</b>;
  const L = m.last;
  if (ph === 'draw') {
    const waiting = m.alive.length - (m.eligible?.length || m.alive.length);
    tone = 'draw';
    body = <>🎲 מגרילים מי עונה עכשיו{lit != null && <> · {name(lit)}</>}{waiting > 0 && <small>{waiting} ממתינים – כבר היו בתור יותר מאחרים</small>}</>;
  } else if ((ph === 'turn' || ph === 'gap') && m.cur != null) {
    tone = 'turn';
    body = m.alive.length === 1
      ? <>{name(m.cur)} לבד בשדה – אם ימצא את כל התשובות הנכונות, כל {pts(m.points)} הנקודות שלו!</>
      : <>📞 התור של {name(m.cur)} · מקישים ספרה 1–9</>;
  } else if (ph === 'press' && L) {
    tone = 'turn';
    body = <>📞 {name(L.pid)} הקיש <b dir="ltr">{L.slot + 1}</b>…</>;
  } else if (ph === 'reveal' && L) {
    if (L.ok) { tone = 'fire'; body = <>🔥 {name(L.pid)} – {L.text}. בוער! תשובה נכונה</>; }
    else if (L.timeout) { tone = 'ice'; body = <>⏱ {name(L.pid)} לא הקיש בזמן – קפא</>; }
    else { tone = 'ice'; body = <>❄ {name(L.pid)} עלה על מוקש: <b>{L.text}</b>{L.why && <small>{L.why}</small>}</>; }
  } else if (ph === 'clear') {
    tone = m.alive.length ? 'fire' : 'ice';
    body = !m.alive.length ? <>❄ כולם קפאו – אין שורדים</>
      : leftSafe === 0 ? <>🔥 כל התשובות הנכונות נמצאו!</>
        : <>❄ כל המוקשים התפוצצו – אין יותר סכנה</>;
  }
  if (!body) return null;
  return <div className={`mn-caption is-${tone}`} key={`${ph}:${m.log.length}:${tone}`}>{body}</div>;
}

export function QuestionCard({ m, q, mode, tot }) {
  return (
    <div className="sx-intro sx-intro-boom is-persist mn-qcard">
      <div className="sx-intro-in">
        <div className="sx-intro-kicker">{m.players.length} מתמודדים · {mode.icon} {mode.label}</div>
        {q && <QuestionText q={q} />}
        <p className="sx-intro-sub">🔥 {tot.safe} תשובות נכונות · ❄ {tot.mines} מוקשים · 🏆 {pts(m.points)} נקודות לשורדים</p>
      </div>
    </div>
  );
}

// הגרלת סדר התורות בתחילת השאלה
function OrderDraw({ m, P, T }) {
  return (
    <div className="sx-intro sx-intro-boom is-persist mn-orderdraw">
      <div className="sx-intro-in">
        <div className="sx-intro-kicker">🎲 הגרלת סדר התורות</div>
        <div className="mn-order">
          {m.players.map((pid, i) => (
            <div key={pid} className="mn-order-p" style={{ '--d': `${T.orderPad + i * T.orderStep}ms` }}>
              <span className="mn-order-n">{i + 1}</span>
              <span className="sq-avw"><Avatar avatar={P(pid).avatar || {}} name={P(pid).name} className="sx-av" size={80} /><SquadBadge squad={P(pid).squad} mini /><TeamBadge team={P(pid).team} mini /></span>
              <b>{firstName(P(pid))}</b>
            </div>
          ))}
        </div>
        <p className="sx-intro-sub">הסדר נשמר עד סוף השאלה</p>
      </div>
    </div>
  );
}

// סוף השדה: השורדים בגדול, וכמה כל אחד קיבל. במכריע פרק – כולם מנצחי הפרק
function Result({ result, points, final, P }) {
  const { survivors, share } = result;
  const n = survivors.length;
  if (!n) {
    return (
      <div className="mn-result is-none">
        <div className="mn-frostwall" aria-hidden />
        <div className="sx-intro-kicker">אין שורדים</div>
        <h2 className="mn-result-title">כולם קפאו</h2>
        <p className="mn-result-sub">{pts(points)} הנקודות נשארות בשדה</p>
      </div>
    );
  }
  const size = n === 1 ? 'one' : n <= 3 ? 'few' : n <= 6 ? 'some' : 'many';
  const kicker = final ? (n === 1 ? 'מנצח/ת הפרק' : `${n} מנצחי הפרק`) : (n === 1 ? 'שורד יחיד' : `${n} שורדים`);
  return (
    <div className={`mn-result is-${size}`}>
      <div className="mn-rays" aria-hidden />
      <div className="sx-intro-kicker">{kicker}</div>
      <h2 className="mn-result-title">{n === 1 ? `כל ${pts(points)} הנקודות – שלו!` : `מתחלקים ב-${pts(points)} נקודות`}</h2>
      <div className="mn-result-row">
        {survivors.map((pid, i) => (
          <div key={pid} className="mn-result-p" style={{ '--d': `${0.3 + i * 0.15}s` }}>
            {(n === 1 || final) && <span className="mn-crown">👑</span>}
            <span className="sq-avw"><Avatar avatar={P(pid).avatar || {}} name={P(pid).name} className="sx-av" size={120} /><SquadBadge squad={P(pid).squad} /><TeamBadge team={P(pid).team} /></span>
            <b>{P(pid).name}</b>
            <span className="mn-result-pts" dir="ltr">+{pts(share)}</span>
            {P(pid).squad && <small className="sq-mres-team">ל{squadName(P(pid).squad)} {squadMark(P(pid).squad)}</small>}
          </div>
        ))}
      </div>
    </div>
  );
}
