import { OwnLogo, QuestionText } from '../parts.jsx';
import { Caption, MinesBoard, pts, useMines } from '../MinesView.jsx';
import { squadName } from '../squads.js';
import { Columns, PER_ROW, colsOf, faceSize } from './Columns.jsx';
import { Face, FullName, nameInside } from './EventFace.jsx';

// ===== שדה מוקשים במשחק מוסד: הלוח באמצע, וכל נציג עומד בטור של הקבוצה שלו =====
export default function EventMines({ state, serverNow, vp, finale }) {
  const x = useMines({ state, serverNow, finale });
  if (!x) return null;
  const { m, stageRef, ph, T, P, lit, turnMs, left, leftSec, L, started, turnPid, tot, leftSafe, now, ended, mode, eligible, outOf, won } = x;
  const all = state.squads.list;
  const mine = (s) => m.players.filter((pid) => P(pid).squad?.key === s.key);
  const list = all.length > PER_ROW ? all.filter((s) => mine(s).length) : all;
  const g = colsOf(Math.max(1, list.length), vp);
  const result = ph === 'result' && m.result;
  const sv = result ? m.result.survivors : [];
  // השאלה והתשובות נחשפות רק אחרי הנציגים והגרלת הסדר, שנייה לפני התור הראשון
  const asked = m.log.length > 0 || ended || (m.turn_at != null && ph !== 'board' && ph !== 'order' && now >= m.turn_at - 1000);
  const alive = (s) => mine(s).some((pid) => m.alive.includes(pid));
  return (
    <div className={`mn-stage ev-stage ev-v-mines mn-ph-${ph}`} ref={stageRef}>
      <header className="sx-top is-boom mn-top">
        <div className="sx-top-r">
          <div className="sx-qnum">{state.chapter && <small>פרק {state.chapter.number}</small>}<b className="sx-qnum-boom">💣</b></div>
          <div className="sx-chips"><span className="sx-chip sx-chip-type is-mines">שדה מוקשים</span><span className="sx-chip">{m.final ? 'הגמר' : 'דו־קרב בונוס'}</span></div>
          <OwnLogo className="is-top" />
        </div>
        <div className="sx-top-c">
          {started && (
            <div className="sx-funnel is-boom">
              <div className="sx-funnel-l"><span>שורדים</span><b key={m.alive.length} className="sx-bump">{m.alive.length}</b><span>מתוך {m.players.length}</span><span className="sx-funnel-sep">·</span><span>{mode.icon} {mode.label}</span></div>
              <div className="sx-funnel-dots mn-dots">{m.players.map((pid) => <i key={pid} className={m.alive.includes(pid) ? 'is-done' : 'is-ice'} />)}</div>
            </div>
          )}
        </div>
        <div className="sx-top-l">
          {left != null && (
            <div className={`sx-ring mn-ring ${leftSec <= 3 ? 'is-urgent' : ''}`}>
              <svg viewBox="0 0 100 100" aria-hidden><circle className="sx-ring-bg" cx="50" cy="50" r="44" /><circle className="sx-ring-fg" cx="50" cy="50" r="44" pathLength="1" style={{ strokeDashoffset: 1 - left / turnMs }} /></svg>
              <b key={leftSec}>{leftSec}</b>
            </div>
          )}
        </div>
      </header>

      <Columns
        list={list} g={g} className={`is-mines ${result ? 'is-result' : ''}`}
        fill={(s) => (result && sv.some((pid) => P(pid).squad?.key === s.key) ? 1 : 0)}
        cls={(s) => { const r = mine(s); return !r.length ? 'is-none' : result ? (sv.some((pid) => r.includes(pid)) ? 'is-top' : 'is-lost') : r.includes(turnPid) && alive(s) ? 'is-turn' : alive(s) ? '' : 'is-lost'; }}
        foot={(s) => { const r = mine(s); const w = sv.filter((pid) => r.includes(pid)).length; return w ? <em className="ev-plus">+{pts(m.result.share * w)}</em> : !r.length ? 'אין נציג בגמר' : null; }}
        body={(s) => {
          const r = mine(s);
          if (!r.length || !started) return null;
          const av = faceSize(g.w, r.length, result ? 13 : 8.6);
          return (
            <div className="ev-reps" style={{ '--av': `${av.toFixed(2)}rem` }}>
              {r.map((pid) => {
                const p = P(pid);
                const on = m.alive.includes(pid);
                const active = pid === turnPid && on;
                const i = m.players.indexOf(pid);
                return (
                  <div key={pid} className={`ev-rep mn-tok ${active ? 'is-turn' : ''} ${on ? '' : 'is-out'} ${lit === pid ? 'is-lit' : ''} ${eligible && !eligible.has(pid) && on ? 'is-wait' : ''} ${won(pid) ? 'is-win' : ''}`}>
                    <span className="ev-face">
                      <Face p={p} inside={av >= 6} mini size={120} />
                      {active && left != null && <><svg className={`sx-cd ${leftSec <= 3 ? 'is-low' : ''}`} viewBox="0 0 100 100" aria-hidden><circle className="sx-cd-bg" cx="50" cy="50" r="47" /><circle className="sx-cd-fg" cx="50" cy="50" r="47" pathLength="1" style={{ strokeDashoffset: 1 - left / turnMs }} /></svg><span className={`sx-cd-n ${leftSec <= 3 ? 'is-low' : ''}`}>{leftSec}</span></>}
                      {m.mode === 'random' ? (m.turns?.[pid] ? <span className="mn-tok-badge">×{m.turns[pid]}</span> : null)
                        : <span className="mn-tok-badge ev-turn-n" style={ph === 'board' ? { visibility: 'hidden' } : ph === 'order' ? { animationDelay: `${T.orderPad + i * T.orderStep}ms` } : { animation: 'none' }}>{i + 1}</span>}
                      {won(pid) && <span className="sx-champ-crown">👑</span>}
                    </span>
                    {!(av >= 6 && nameInside(p)) && <FullName className="ev-rep-n" name={p.name} />}
                    {!on && <small className="ev-frozen" title="קפא">{outOf(pid)?.timeout ? '⏱' : '❄'}</small>}
                  </div>
                );
              })}
            </div>
          );
        }}
      />

      {started && !result && (
        <>
          <aside className="ev-side is-q">{asked && state.question ? <QuestionText q={state.question} small /> : <span className="ev-soon">השאלה מיד</span>}</aside>
          <MinesBoard x={asked ? x : { ...x, tiles: x.tiles.map(() => null) }} />
          <aside className="ev-side is-pools">
            <div className="ev-pool is-fire"><small>נמצאו נכונות</small><b>{tot.safe_found}<i>/{tot.safe}</i></b></div>
            <div className="ev-pool is-ice"><small>התגלו מוקשים</small><b>{tot.mines_found}<i>/{tot.mines}</i></b></div>
            <p>{pts(m.points)} נקודות יתחלקו בין השורדים</p>
          </aside>
          {ph === 'board' ? <div className="mn-caption is-draw">{m.players.length} נציגים עולים לשדה</div>
            : ph === 'order' ? <div className="mn-caption is-draw">🎲 מגרילים את סדר התורות</div> : <Caption m={m} ph={ph} P={P} lit={lit} leftSafe={leftSafe} />}
        </>
      )}
      {result && (
        <div className={`ev-verdict ${sv.length ? '' : 'is-ice'}`}>
          {!sv.length ? <><b>כולם קפאו</b><span>{pts(m.points)} הנקודות נשארות בשדה</span></>
            : sv.length === 1 ? <><b>{P(sv[0]).name}</b><span>שורד יחיד · ‎+{pts(m.result.share)} ל{squadName(P(sv[0]).squad)}</span></>
              : <><b>{sv.length} שורדים</b><span>כל אחד מביא ‎+{pts(m.result.share)} לקבוצה שלו</span></>}
        </div>
      )}
    </div>
  );
}
