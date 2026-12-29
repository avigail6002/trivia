import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import Avatar from '../components/Avatar.jsx';
import FitText from '../components/FitText.jsx';
import { useFlipSync } from './flip.js';
import { CountUp } from './hooks.js';
import { confetti, fadeConfetti } from './confetti.js';
import { sound } from './sound.js';
import { fmt } from './heat.js';
import { Logo, Token } from './parts.jsx';
import { TeamBadge } from './teamBadge.jsx';
import { SquadBadge } from './SquadBadge.jsx';
import { TeamChapterEnd } from './TeamView.jsx';
import { CONFETTI, teamWinner } from './fireice.jsx';
import { RealBack } from './RealScene.jsx';

// דירוג הערב: נקודות הערב, ובשוויון ניצחונות בפרקים. אם השרת שלח rank – הוא קובע.
export function eveningOrder(players) {
  return [...players]
    .filter((p) => p.status !== 'spectator' || (p.evening_score ?? 0) > 0)
    .sort((a, b) => (a.rank ?? 999) - (b.rank ?? 999)
      || (b.evening_score ?? 0) - (a.evening_score ?? 0)
      || (b.chapter_wins ?? 0) - (a.chapter_wins ?? 0));
}

// ---------- לובי ----------
// גודל האייקונים בלובי: מתחילים לפי מספר המשתתפים, ואם עדיין לא נכנס – מקטינים (ובסוף מסתירים שמות)
const LOBBY_STEPS = [['xxl', true], ['xl', true], ['lg', true], ['md', true], ['sm', true], ['xs', true], ['xs', false]];
function useLobbyFit(n) {
  const ref = useRef(null);
  const start = n <= 16 ? 0 : n <= 20 ? 1 : n <= 33 ? 2 : n <= 42 ? 3 : n <= 60 ? 4 : 5;
  const [step, setStep] = useState(start);
  const cur = Math.max(step, start);
  useLayoutEffect(() => {
    // משתתף יצא / התאפס – מתחילים שוב מהגודל הטבעי
    if (step > start && n <= 1) { setStep(start); return; }
    const el = ref.current;
    if (el && el.scrollHeight > el.clientHeight + 2 && cur < LOBBY_STEPS.length - 1) setStep(cur + 1);
  });
  useEffect(() => {
    const onResize = () => setStep(0);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return { ref, size: LOBBY_STEPS[cur][0], names: LOBBY_STEPS[cur][1] };
}

export function Lobby({ state }) {
  useFlipSync();
  const { game, players } = state;
  const code = String(game.join_code ?? '');
  const n = players.length;
  const fit = useLobbyFit(n);
  return (
    <div className="sx-lobby">
      <div className="sx-lobby-head">
        <Logo />
        <h1 className="sx-lobby-name">{game.name}</h1>
      </div>
      <div className="sx-join">
        <div className="sx-join-step">
          <span className="sx-join-n">1</span>
          <div>
            <small>התקשרו לקו המשחק</small>
            <b dir="ltr" className="sx-phone">{state.yemotPhone || '—'}</b>
          </div>
        </div>
        <div className="sx-join-arrow">←</div>
        <div className="sx-join-step sx-join-code">
          <span className="sx-join-n">2</span>
          <div>
            <small>הקישו את קוד המשחק</small>
            <div className="sx-code" dir="ltr">
              {/* משחק נעול (לפני תשלום / קופון) – השרת לא שולח את הקוד */}
              {code ? [...code].map((d, i) => <span key={i} style={{ '--i': i }}>{d}</span>) : <span aria-label="הקוד ייחשף בפתיחת הלובי">🔒</span>}
            </div>
          </div>
        </div>
      </div>
      <div className="sx-lobby-count"><b key={n} className="sx-bump">{n}</b> {n === 1 ? 'משתתף הצטרף' : 'משתתפים הצטרפו'}</div>
      <div className="sx-bubbles" ref={fit.ref}>
        {players.map((p, i) => (
          <Token key={p.id} p={p} size={fit.size} enter="pop" name={fit.names} style={{ '--d': `${(i * 0.37) % 3}s` }} className="sx-bob" />
        ))}
        {!n && <div className="sx-lobby-empty">ממתינים למשתתף הראשון…</div>}
      </div>
    </div>
  );
}

// ---------- טבלת הערב ----------
export function EveningBoard({ players, title = 'טבלת הערב', sub, highlight, overlay }) {
  useFlipSync();
  const rows = eveningOrder(players).slice(0, 10);
  return (
    <div className={`sx-lb ${overlay ? 'is-overlay' : ''}`}>
      <RealBack kind="lake" />
      <div className="sx-lb-panel">
        <h2 className="sx-lb-title"><span>✦</span> {title} <span>✦</span></h2>
        {sub && <div className="sx-lb-sub">{sub}</div>}
        <div className="sx-lb-cols"><span>מקום</span><span /><span>שם</span><span>ניצחונות בפרקים</span><span>נקודות הערב</span></div>
        <ol className="sx-lb-list">
          {rows.map((p, i) => {
            const rank = p.rank ?? i + 1;
            const wins = p.chapter_wins ?? 0;
            return (
              <li key={p.id} className="sx-lb-row" data-flip={`lb:${p.id}`} data-flip-enter="pop" data-flip-delay={i * 80}>
                <div className={`sx-lb-in ${rank <= 3 ? `is-r${rank}` : ''} ${p.id === highlight ? 'is-hl' : ''}`}>
                  <span className="sx-lb-rank">{rank}</span>
                  <span className="sx-lb-av"><Avatar avatar={p.avatar || {}} name={p.name} className="sx-av" size={48} /><TeamBadge team={p.team} mini /><SquadBadge squad={p.squad} mini /></span>
                  <FitText className="sx-lb-name" min={0.55}>{p.name}{p.id === highlight && <em className="sx-lb-tag">👑 ניצח/ה בפרק</em>}</FitText>
                  <span className="sx-lb-wins">{wins > 0 ? (wins <= 4 ? '👑'.repeat(wins) : `👑 ×${wins}`) : <i>—</i>}</span>
                  <span className="sx-lb-score"><CountUp to={p.evening_score ?? 0} /></span>
                </div>
              </li>
            );
          })}
        </ol>
        {!rows.length && <p className="sx-lb-empty">אין עדיין משתתפים</p>}
      </div>
    </div>
  );
}

// ---------- סוף פרק: חגיגת המנצח, ואז טבלת הערב ----------
const CELEBRATE_MS = 8500;
export function ChapterEnd({ state }) {
  const { chapter } = state;
  const winnerId = chapter?.winner_id ?? state.boom?.winner_id ?? null;
  const winner = state.players.find((p) => p.id === winnerId) || null;
  // שדה מוקשים שהכריע את הפרק: כל השורדים מנצחים (winners – המנצח הראשי ראשון)
  const winners = (chapter?.winners?.length ? chapter.winners : winnerId != null ? [winnerId] : [])
    .map((id) => state.players.find((p) => p.id === id)).filter(Boolean);
  const mines = state.question?.type === 'mines' ? state.mines : null;
  // פרק של שאלות קבוצתיות בלבד (אין מנצח אישי): חגיגת הקבוצה המובילה – מאזן אש מול קרח – ואז טבלת הערב
  const teamOnly = !winner && !!chapter?.team_only && !!state.teams;
  const teamWin = !teamOnly ? null : teamWinner(state.teams);   // לפי הנקודות (שוויון – לפי הסבבים)
  const colors = teamWin ? CONFETTI[teamWin] : undefined;
  const [board, setBoard] = useState(!winner && !teamOnly);
  useEffect(() => {
    if (!winner && !teamOnly) return undefined;
    const ts = [
      setTimeout(() => { sound.play('fanfare'); confetti({ x: 0.5, y: 0.4, count: 220, spread: 110, power: 21, colors }); }, 500),
      setTimeout(() => confetti({ rain: true, count: 220, colors }), 1100),
      setTimeout(() => confetti({ x: 0.15, y: 0.75, count: 90, spread: 50, colors }), 2300),
      setTimeout(() => confetti({ x: 0.85, y: 0.75, count: 90, spread: 50, colors }), 2500),
      setTimeout(() => { fadeConfetti(); setBoard(true); sound.play('swoosh'); }, CELEBRATE_MS),
    ];
    return () => ts.forEach(clearTimeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [winnerId, teamOnly]);

  if (board || state.showLeaderboard || (!winner && !teamOnly)) {
    return <EveningBoard players={state.players} sub={chapter ? `אחרי פרק ${chapter.number}` : null} highlight={winnerId} />;
  }
  if (teamOnly) return <TeamChapterEnd state={state} />;
  const target = state.boom?.target ?? state.question?.target ?? null;
  if (winners.length > 1) {
    return (
      <div className="sx-champ is-many">
      <RealBack kind="fire" />
        <div className="sx-champ-rays" aria-hidden />
        <div className="sx-champ-in">
          <div className="sx-champ-kicker">מנצחי פרק {chapter?.number ?? ''}</div>
          <div className="sx-champ-crown2">👑</div>
          <div className={`sx-champ-many ${winners.length > 4 ? 'is-small' : ''}`}>
            {winners.map((p, i) => (
              <div key={p.id} className="sx-champ-one" style={{ '--d': `${0.4 + i * 0.15}s` }}>
                <span className="sx-champ-av"><Avatar avatar={p.avatar || {}} name={p.name} className="sx-av" size={48} /><TeamBadge team={p.team} mini /><SquadBadge squad={p.squad} mini /></span>
                <FitText as="b" className="sx-champ-mname" min={0.6}>{p.name}</FitText>
              </div>
            ))}
          </div>
          <div className="sx-champ-chips">
            <span>💣 שרדו בשדה המוקשים</span>
            {mines?.result && <span>לכל אחד <b dir="ltr">+{fmt(mines.result.share)}</b></span>}
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className="sx-champ">
      <RealBack kind="fire" />
      <div className="sx-champ-rays" aria-hidden />
      <div className="sx-champ-in">
        <div className="sx-champ-kicker">מנצח/ת פרק {chapter?.number ?? ''}</div>
        <div className="sx-champ-crown2">👑</div>
        <span className="sx-champ-av"><Avatar avatar={winner.avatar || {}} name={winner.name} className="sx-av" size={48} /><TeamBadge team={winner.team} mini /><SquadBadge squad={winner.squad} mini /></span>
        <h1 className="sx-champ-name">{winner.name}</h1>
        <div className="sx-champ-chips">
          {target != null && <span>המספר הסודי <b dir="ltr">{target}</b></span>}
          {state.boom?.kind === 'word' && state.boom.word && <span>המילה <b>{state.boom.word}</b></span>}
          {mines
            ? (mines.result && <span>💣 שרד/ה בשדה המוקשים <b dir="ltr">+{fmt(mines.result.share)}</b></span>)
            : <span>בונוס בום <b dir="ltr">+{fmt(state.boom?.bonus ?? state.game.settings?.boom_bonus ?? 500)}</b></span>}
          {(winner.chapter_wins ?? 0) > 0 && <span>ניצחונות הערב <b>{winner.chapter_wins}</b></span>}
        </div>
      </div>
    </div>
  );
}

// ---------- סוף הערב: בימת המנצחים ----------
export function Podium({ state }) {
  const top = eveningOrder(state.players);
  const [first, second, third] = top;
  useEffect(() => {
    const ts = [
      setTimeout(() => sound.play('drum'), 200),
      setTimeout(() => { sound.play('fanfare'); confetti({ rain: true, sides: true, count: 200 }); }, 2700),
      setTimeout(() => confetti({ x: 0.5, y: 0.42, count: 120, spread: 100, power: 20 }), 2900),
      setTimeout(() => confetti({ x: 0.08, y: 0.7, count: 70, spread: 40 }), 4200),
      setTimeout(() => confetti({ x: 0.92, y: 0.7, count: 70, spread: 40 }), 4400),
    ];
    return () => ts.forEach(clearTimeout);
  }, []);
  const place = (p) => (p === first ? 1 : p === second ? 2 : 3);
  const wins = (p) => ((p.chapter_wins ?? 0) > 0 ? ` · 👑 ${p.chapter_wins}` : '');
  return (
    <div className="sx-pod">
      <div className="sx-pod-head">
        <Logo small />
        <div className="sx-pod-kicker">✦ {state.game.name} ✦</div>
        <h1>מנצחי הערב</h1>
      </div>
      <div className="sx-pod-stage">
        {[second, first, third].map((p) => p && (
          <div key={p.id} className={`sx-pod-col sx-pod-${place(p)}`}>
            <div className="sx-pod-who">
              {place(p) === 1 && <div className="sx-pod-crown">👑</div>}
              <span className="sx-pod-av"><Avatar avatar={p.avatar || {}} name={p.name} className="sx-av" size={48} /><TeamBadge team={p.team} mini /><SquadBadge squad={p.squad} mini /></span>
              <FitText as="div" className="sx-pod-name" min={0.5}>{p.name}</FitText>
              <div className="sx-pod-score">{fmt(p.evening_score)} נק׳{wins(p)}</div>
            </div>
            <div className="sx-pod-block"><span>{place(p)}</span></div>
          </div>
        ))}
      </div>
      {top.length > 3 && (
        <div className="sx-pod-rest">
          {top.slice(3, 9).map((p, i) => (
            <div key={p.id} className="sx-pod-chip" style={{ '--i': i }}>
              <b>{p.rank ?? i + 4}</b>
              <span className="sx-pod-chip-av"><Avatar avatar={p.avatar || {}} name={p.name} className="sx-av" size={48} /><TeamBadge team={p.team} mini /><SquadBadge squad={p.squad} mini /></span>
              <span>{p.name}</span>
              <em>{fmt(p.evening_score)}</em>
            </div>
          ))}
        </div>
      )}
      {!top.length && <p className="sx-lb-empty">לא היו משתתפים</p>}
    </div>
  );
}
