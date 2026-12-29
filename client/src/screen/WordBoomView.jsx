import { useEffect, useMemo, useRef } from 'react';
import Avatar from '../components/Avatar.jsx';
import FitText from '../components/FitText.jsx';
import { bandOf, fmt, guessWord, heatColor, isLatinWord, keysOf, nameVariants, unit01, wordLetters } from './heat.js';
import { useNow, usePhase } from './hooks.js';
import { HeatWord, QuestionText, TopBar } from './parts.jsx';
import { sound } from './sound.js';
import { confetti } from './confetti.js';
import { SquadBadge, SquadBoomBoard, boomBoardRows } from './SquadBadge.jsx';
import { TeamBadge } from './teamBadge.jsx';
import '../styles/squads.css';
import { RealBalls, RealBlast, useBalls } from './RealScene.jsx';

// ===== בום מילה – "המטרה": מהקרח אל האש =====
// באמצע: משבצות המילה הסודית, וסביבן טבעות חום (רותח בפנים → קפוא בחוץ).
// כל שחקן גמר יושב על זווית קבועה משלו, ועם כל ניחוש מחליק פנימה (מתחמם) או החוצה (מתקרר) – לעומת הניחוש הקודם שלו.
// רחוק = קפוא (כפור על האייקון), קרוב = בוער; "כמעט!" – פעימה חזקה. בתגית – המילה שניחש, עם סימון לכל אות.
// בצד: הרמז ולוח 3×3 של האותיות (אות לכל מקש).
// state.boom (docs/SPEC-modes.md §7) = { kind:'word', finalists, out, deadlines, winner_id, guess_sec, bonus, teams?,
//   board:{ tiles:[9], length, latin }, guesses:[{ player_id, seq, text, marks, heat, trend, at }], word (רק בסיום) }
// ההדמיות שולחות את הצורה הישנה: tiles / length / removed / next_burn_at / ans, ו-value = המילה – גם היא נתמכת.

const GRACE = 3000;
// הפגיעה: המילה עולה למעלה, והמנצח/ת בזום מתחתיה (rem מראש המסך)
const WORD_UP_Y = 21;
const CHAMP_Y = 37;
// ההכרעה: 0 – פגיעה / כפור, 1 – המילה נחשפת, 2 – השאר קופאים, 3 – נופלים והמנצח/ת בזום
const HIT = [700, 1500, 2600];
const ARROW = { warmer: '▲', colder: '▼', same: '●' };
const TREND = { warmer: 'התחמם', colder: 'התקרר', same: 'אותו דבר' };
// גבולות הטבעות (כמו מדרגות החום): רותח 90+ · חם 70+ · פושר 40+ · קר 15+ · קפוא
const RINGS = [
  { lo: 0.9, name: 'רותח', c: '#FF5A0A' }, { lo: 0.7, name: 'חם', c: '#FF8A1F' }, { lo: 0.4, name: 'פושר', c: '#F2C14E' },
  { lo: 0.15, name: 'קר', c: '#4FB3E8' }, { lo: 0, name: 'קפוא', c: '#2F6FD6' },
];

const heatOf = (g) => unit01(g?.heat) ?? 0;
const isExact = (g) => !!g && (g.percent === 100 || heatOf(g) >= 0.9999);
// האחוז שמוצג: 100 רק בפגיעה מדויקת
const pctOf = (g) => (isExact(g) ? 100 : g?.percent ?? Math.min(99, Math.round(heatOf(g) * 100)));
// "הטמפרטורה" של שחקן לפי הניחוש האחרון: קפוא → קר → פושר → חם → רותח (כמעט) → אש (פגיעה)
const tempOf = (h, exact) => (exact ? 'fire' : h >= 0.9 ? 'boil' : h >= 0.7 ? 'hot' : h >= 0.4 ? 'warm' : h >= 0.15 ? 'cold' : 'frozen');

export default function WordBoomView({ state, left, serverNow, vp }) {
  const real = useBalls();
  const { question: q } = state;
  const boom = state.boom || { guesses: [], finalists: [], out: [] };
  const winnerId = boom.winner_id ?? null;
  const hit = winnerId != null;
  const tick = useNow(250, !hit);
  const now = serverNow ? serverNow() : tick;
  const guessSec = boom.guess_sec || state.game.settings?.boom_guess_sec || 10;
  const squads = !!state.squads;

  // הלוח: מהשרת (board) או מההדמיה (tiles / length)
  const tiles = boom.board?.tiles || boom.tiles || [];
  const word = boom.word || null;
  const L = boom.board?.length ?? boom.length ?? wordLetters(word).length ?? 0;
  const latin = boom.board?.latin ?? isLatinWord(tiles);
  const textOf = (g) => guessWord(g, tiles);

  const pmap = useMemo(() => new Map(state.players.map((p) => [p.id, p])), [state.players]);
  const finalists = (boom.finalists || []).map((id) => pmap.get(id)).filter(Boolean);
  const teamOf = (p) => boom.teams?.[p.id] ?? p.team ?? null;
  const byPlayer = useMemo(() => {
    const m = new Map();
    [...boom.guesses].sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0) || (a.at ?? 0) - (b.at ?? 0)).forEach((g) => {
      if (!m.has(g.player_id)) m.set(g.player_id, []);
      m.get(g.player_id).push(g);
    });
    return m;
  }, [boom.guesses]);

  // יצאו על זמן: ברשימת out, או שחקן גמר שכבר לא פעיל (לפני ההכרעה)
  const outSet = new Set(boom.out || []);
  if (!hit) finalists.forEach((p) => { if (p.status && p.status !== 'active') outSet.add(p.id); });
  // אף אחד לא פיצח: הבום נגמר בלי מנצח, או שכולם יצאו על זמן
  const failed = !hit && (state.stage === 'boom_end' || (finalists.length > 0 && finalists.every((p) => outSet.has(p.id))));
  const decided = hit || failed;
  const hitPhase = usePhase(decided ? `whit:${winnerId ?? 'none'}` : 'live', decided ? HIT : []);
  const winList = hit ? byPlayer.get(winnerId) || [] : [];
  const exact = hit && (winList.some(isExact) || !winList.length);
  const closest = hit && !exact ? winList.reduce((b, g) => (!b || heatOf(g) >= heatOf(b) ? g : b), null) : null;

  // ---- הגאומטריה (px) ----
  const { rem, w: W, h: H } = vp;
  const n = Math.max(1, finalists.length);
  const av = n <= 3 ? 7.4 : n <= 5 ? 6.4 : n <= 8 ? 5.4 : n <= 12 ? 4.4 : 3.8;
  const dense = n > 8;
  const avPx = av * rem;
  const x0 = 1.6 * rem;
  const x1 = W - 39.2 * rem;
  const y0 = 12.2 * rem;
  const y1 = H - 1.2 * rem;
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const RX = (x1 - x0) / 2 - avPx * 0.55 - 3.4 * rem;
  const RY = (y1 - y0) / 2 - avPx * 0.55 - 3 * rem;
  const sq = Math.min(5.8, Math.max(3.2, ((RX * 0.56) / rem - (L - 1) * 0.6) / Math.max(1, L)));
  const wordW = (L * sq + (L - 1) * 0.6) * rem;
  // צפוף – המסלול הפנימי רחב יותר, כדי שהחמים לא יידחסו סביב המילה
  const s0 = Math.min(0.5, Math.max(dense ? 0.44 : 0.3, (wordW / 2 + 2.4 * rem) / RX));
  const sOf = (h) => s0 + (1 - h) * (1 - s0);
  const ang = (i) => -Math.PI / 2 + ((i + 0.5) * 2 * Math.PI) / n;
  // מרווח מהמילה לפי הזווית: גם השחקן הכי חם לא מכסה את המשבצות
  const hw = wordW / 2 + avPx / 2 + 0.8 * rem;
  const hh = (sq * 0.56 + 2.8) * rem + avPx / 2;
  const sMinOf = (i) => Math.min(0.75, Math.max(s0, Math.min(hw / (RX * Math.abs(Math.cos(ang(i))) || 1e-6), hh / (RY * Math.abs(Math.sin(ang(i))) || 1e-6))));
  const posOf = (i, h) => {
    const s = h == null ? 1.1 : Math.max(sOf(h), sMinOf(i));
    return { x: cx + RX * s * Math.cos(ang(i)), y: cy + RY * s * Math.sin(ang(i)) };
  };

  useWordCues(boom, winnerId, failed, hitPhase, cx / W, cy / H);

  const winner = hit ? pmap.get(winnerId) : null;
  const removed = boom.removed || {};
  const ans = boom.ans || keysOf(word, tiles) || [];
  const ansSet = new Set(decided && hitPhase >= 1 ? ans : []);
  const shown = decided && hitPhase >= 1 && word ? wordLetters(word) : null;
  const burnLeft = boom.next_burn_at ? Math.max(0, Math.ceil((boom.next_burn_at - now) / 1000)) : null;
  const champ = hit && hitPhase >= 3;

  const players = finalists.map((p, i) => {
    const list = byPlayer.get(p.id) || [];
    const last = list[list.length - 1];
    const h = last ? heatOf(last) : null;
    const isWin = p.id === winnerId;
    const isOut = outSet.has(p.id);
    const lastExact = isExact(last);
    let { x, y } = posOf(i, isWin && hit ? 1 : h);
    let k = 1;
    if (isWin && champ) { x = cx; y = CHAMP_Y * rem; k = Math.min(2, 9 / av); }
    // בחצי העליון – התגית מעל האייקון (החוצה, הרחק מהמילה)
    const up = Math.sin(ang(i)) < -0.25 && !(isWin && champ);
    const color = h == null ? 'rgba(255,255,255,.4)' : lastExact ? '#FFD23F' : heatColor(h * 100);
    const iced = (isOut && !decided) || (decided && !isWin && hitPhase >= 2);
    const cls = ['wb-pl', up ? 'is-up' : '', h == null ? 'is-wait' : `is-t-${tempOf(h, lastExact)}`, isWin && champ ? 'is-champ' : '',
      iced ? 'is-iced' : '', isOut && !decided ? 'is-out' : '', hit && !isWin && hitPhase >= 3 ? 'is-fall' : ''].join(' ');
    // שעון אישי
    let ring = null;
    const dl = boom.deadlines?.[p.id];
    if (!decided && !isOut && dl != null) {
      const remain = Number(dl) - GRACE - now;
      const frac = Math.max(0, Math.min(1, remain / (guessSec * 1000)));
      const secs = Math.max(0, Math.min(guessSec, Math.ceil(remain / 1000)));
      ring = (
        <>
          <svg className={`sx-cd ${secs <= 3 ? 'is-low' : ''}`} viewBox="0 0 100 100" aria-hidden>
            <circle className="sx-cd-bg" cx="50" cy="50" r="47" />
            <circle className="sx-cd-fg" cx="50" cy="50" r="47" pathLength="1" style={{ strokeDashoffset: 1 - frac }} />
          </svg>
          {av >= 5 && <span className={`sx-cd-n ${secs <= 3 ? 'is-low' : ''}`}>{secs}</span>}
        </>
      );
    }
    const ghosts = decided ? [] : list.slice(-4, -1).map((g, j, arr) => {
      const gp = posOf(i, heatOf(g));
      return <i key={`${p.id}:${g.seq}`} className="wb-ghost" style={{ left: gp.x, top: gp.y, '--c': heatColor(heatOf(g) * 100), opacity: 0.25 + (0.45 * (j + 1)) / arr.length }} />;
    });
    return { p, x, y, k, color, cls, last, h, lastExact, ring, ghosts, isWin, isOut };
  });

  const feed = [...boom.guesses].sort((a, b) => (b.at ?? 0) - (a.at ?? 0) || (b.seq ?? 0) - (a.seq ?? 0)).slice(0, 5);
  const rows = squads ? boomBoardRows(state, boom.guesses, boom.finalists || [], winnerId) : null;
  const sqRows = rows?.length || 0;
  const wsq = winner?.squad || null;

  return (
    <div className={`sx-q3 wb-stage ${hit ? 'is-hit' : ''} ${failed ? 'is-fail' : ''} ${champ ? 'is-final' : ''} ${dense || sqRows > 5 ? 'is-dense' : ''} ${dense ? 'is-crowd' : ''}`} style={{ '--av': `${av}rem` }}>
      <TopBar state={state} left={left} serverNow={serverNow} phase={0} />

      {/* הטבעות */}
      <svg className="wb-rings" width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden>
        <defs>
          <radialGradient id="wbCore" cx="50%" cy="50%" r="50%">
            <stop offset="0" stopColor="#FFD27A" stopOpacity=".55" />
            <stop offset="1" stopColor="#FF5A0A" stopOpacity=".18" />
          </radialGradient>
        </defs>
        {[...RINGS].reverse().map((r, j, arr) => {
          const hi = j === 0 ? 1.04 : sOf(arr[j - 1].lo);
          return (
            <ellipse
              key={r.name} cx={cx} cy={cy} rx={RX * hi} ry={RY * hi}
              fill={r.c} fillOpacity={0.07 + j * 0.035} stroke={r.c} strokeOpacity=".55" strokeWidth={rem * 0.14} strokeDasharray={`${rem * 0.6} ${rem * 0.5}`}
            />
          );
        })}
        <ellipse cx={cx} cy={cy} rx={RX * s0} ry={RY * s0} fill="url(#wbCore)" stroke="#FFE27A" strokeOpacity=".8" strokeWidth={rem * 0.2} />
      </svg>
      {/* מקרא החום – מעל הטבעות, במקום תוויות שנדחסות סביב המילה */}
      <div className="wb-legend" style={{ left: cx, top: Math.max(y0 + 1.4 * rem, cy - RY * 1.04 - 2.2 * rem) }} aria-hidden>
        {[...RINGS].reverse().map((r) => <span key={r.name} style={{ '--c': r.c }}>{r.name}</span>)}
      </div>

      {/* המילה הסודית */}
      <div className={`wb-word ${failed && shown ? 'is-ice' : ''}`} style={{ left: cx, top: champ ? WORD_UP_Y * rem : cy, '--sq': `${sq}rem` }}>
        <small>{shown ? 'המילה' : `המילה הסודית · ${L} אותיות`}</small>
        <div className="wb-word-sq" dir={latin ? 'ltr' : 'rtl'}>
          {Array.from({ length: L }, (_, i) => {
            const ch = shown ? shown[i] : null;
            return <span key={`${i}:${ch || '?'}`} className={ch ? 'is-on' : 'is-q'} style={{ '--i': i }}>{ch || '?'}</span>;
          })}
        </div>
        {shown && ans.length > 0 && <span className="wb-word-keys" dir="rtl">מקישים <bdi dir="ltr">{ans.map((a) => a + 1).join(' ')}</bdi></span>}
      </div>

      {/* השחקנים */}
      <div className="wb-field" aria-hidden>
        {real && <RealBalls balls={players.map((x) => ({ p: x.p, heat: x.lastExact || (x.isWin && hitPhase >= 1) ? 1 : x.h ?? 0, iced: (x.isOut && !decided) || (decided && !x.isWin && hitPhase >= 2) }))} />}
        {real && hit && exact && players.filter((x) => x.isWin).map((x) => <RealBlast key="blast" x={x.x} y={x.y} />)}
        {players.map((x) => x.ghosts)}
        {players.map(({ p, x, y, k, color, cls, last, h, lastExact, ring, isWin, isOut }) => {
          const tr = last?.trend;
          const isChamp = isWin && champ;
          const txt = last ? textOf(last) : '';
          const near = !decided && h != null && h >= 0.9 && !lastExact;
          return (
            <div key={p.id} data-pid={p.id} className={cls} style={{ transform: `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`, '--c': color, zIndex: isWin ? 8 : 4 }}>
              <div className="wb-pl-in" style={{ scale: String(k) }}>
                <span className="wb-pl-av">
                  <Avatar avatar={p.avatar || {}} name={p.name} className="sx-av" size={64} />
                  <TeamBadge team={teamOf(p)} mini={av < 5.5} />
                  <SquadBadge squad={p.squad} mini={av < 5.5} />
                  {ring}
                  {last && <span key={`b${last.seq}`} className="sx-burst" style={{ '--c': color }} />}
                  {last && tr && !decided && tr !== 'same' && <span key={`f${last.seq}`} className={`wb-fx is-${tr}`} />}
                  {near && <span key={`n${last.seq}`} className="wb-near">כמעט!</span>}
                  {tr && !decided && <span className={`wb-pl-tr is-${tr}`}>{ARROW[tr]}</span>}
                  {isChamp && <span className="sx-champ-crown">👑</span>}
                </span>
                {!isChamp && <FitText className="wb-pl-name" min={0.6} variants={nameVariants(p.name).slice(-2)} />}
                {!isChamp && !(decided && !isWin && hitPhase >= 2) && (last
                  ? (
                    <span className="wb-pl-tag" style={{ '--c': color }}>
                      <b className="wb-pl-w">{txt}</b>
                      {n <= 6 && (
                        <small>
                          {lastExact ? 'פגיעה!' : isOut && !decided ? 'נגמר הזמן' : `${bandOf(h * 100)?.name} · ${pctOf(last)}%`}
                          {tr && n <= 4 && !lastExact && !isOut ? ` · ${TREND[tr]}` : ''}
                        </small>
                      )}
                    </span>
                  )
                  : <span className="wb-pl-tag is-none">{isOut ? 'נגמר הזמן' : 'ממתין…'}</span>)}
              </div>
            </div>
          );
        })}
      </div>

      {/* הפאנל: הרמז, לוח האותיות, הקבוצות / הניחושים האחרונים */}
      <aside className="sx-panel sx-panel-boom wb-panel">
        <QuestionText q={q} small />
        <div className="wb-pad-h">
          <span>מקישים את מספרי האותיות לפי הסדר · {L} ספרות</span>
          {burnLeft != null && !decided && <b key={boom.next_burn_at}>🔥 אות נעלמת בעוד {burnLeft}</b>}
        </div>
        <div className="wb-pad" dir="ltr">
          {tiles.map((t, k) => {
            const gone = removed[k] != null;
            return (
              <div key={k} className={`wb-tile ${gone ? 'is-gone' : ''} ${ansSet.has(k) ? 'is-word' : ''}`}>
                <span className="wb-tile-k">{k + 1}</span>
                <b>{t}</b>
                {gone && <i className="wb-tile-burn" aria-hidden>🔥</i>}
              </div>
            );
          })}
        </div>
        {squads ? <SquadBoomBoard rows={rows} />
          : (
            <div className="sx-feed wb-feed">
              {feed.map((g) => {
                const p = pmap.get(g.player_id);
                if (!p) return null;
                const b = bandOf(heatOf(g) * 100);
                return (
                  <div key={`${g.player_id}:${g.seq}`} className="sx-feed-row" style={{ '--c': isExact(g) ? '#FFD23F' : b?.color }}>
                    <span className="sx-feed-av"><Avatar avatar={p.avatar || {}} name={p.name} className="sx-av" size={48} /></span>
                    <FitText className="sx-feed-name" min={0.6} variants={nameVariants(p.name)} />
                    <HeatWord text={textOf(g)} pct={isExact(g) ? 100 : pctOf(g)} className="wb-feed-w" />
                    <span className="sx-feed-band">{isExact(g) ? 'פגיעה' : `${pctOf(g)}%`}</span>
                    {g.trend && <span className={`sx-feed-tr ${g.trend === 'warmer' ? 'is-warm' : g.trend === 'colder' ? 'is-cold' : 'is-same'}`}>{ARROW[g.trend]}</span>}
                  </div>
                );
              })}
              {!feed.length && <div className="sx-feed-empty">ממתינים לניחוש הראשון…</div>}
            </div>
          )}
        {sqRows > 0 && sqRows <= 3 && feed.length > 0 && (
          <div className="wb-last">ניחוש אחרון: <b>{textOf(feed[0])}</b> · {pmap.get(feed[0].player_id)?.name}</div>
        )}
      </aside>

      {hit && (
        <div className={`sx-hit ${champ ? 'is-zoom' : ''}`}>
          <div className="sx-hit-flash" />
          {hitPhase >= 1 && hitPhase < 3 && (
            <div className={`sx-hit-head wb-hit-head ${exact ? '' : 'is-miss'}`}>
              <div className="sx-hit-kicker">{exact ? '💥 פגיעה! 💥' : '💥 הבום הוכרע – בלי פגיעה מדויקת 💥'}</div>
              {word && <div className="sx-hit-num">{word}</div>}
              {closest && (
                <div className="sx-hit-sub wb-hit-sub">
                  הניחוש הקרוב של {winner?.name}: <HeatWord text={textOf(closest)} pct={pctOf(closest)} />
                </div>
              )}
            </div>
          )}
          {champ && winner && (
            <div className="sx-hit-name wb-hit-name" style={{ left: `${cx}px`, top: `${(CHAMP_Y + 5.6) * rem}px` }}>
              <b>{winner.name}</b>
              <span>
                {exact ? 'ניחש/ה את המילה' : boom.final === false ? 'ניצח/ה בבום' : 'מנצח/ת בפרק'} · ‎+{fmt(boom.bonus ?? 500)}
                {wsq && <> לקבוצת ה{wsq.name} {wsq.logo}</>}
              </span>
              {boom.final === false && state.stage === 'boom_end' && <small className="sx-hit-more">הפרק ממשיך – כולם חוזרים לשחק</small>}
            </div>
          )}
        </div>
      )}
      {failed && (
        <div className="sx-hit wb-fail">
          <div className="wb-frost-flash" />
          {hitPhase >= 1 && (
            <div className="sx-hit-head wb-hit-head is-fail">
              <div className="sx-hit-kicker">❄ אף אחד לא פיצח את המילה ❄</div>
              <div className="sx-hit-sub">{finalists.length && finalists.every((p) => outSet.has(p.id)) ? 'כל שחקני הגמר יצאו על זמן' : 'הבום נגמר בלי מנצח'}</div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// צלילים: ניחוש חדש (התחמם / התקרר / כמעט), יציאה על זמן, אות שנעלמה (בהדמיה), פגיעה / כפור
function useWordCues(boom, winnerId, failed, hitPhase, fx, fy) {
  const seen = useRef(null);
  const burns = useRef(null);
  const outSeen = useRef(null);
  const decided = winnerId != null || failed;
  useEffect(() => {
    const keys = new Set(boom.guesses.map((g) => `${g.player_id}:${g.seq}`));
    if (seen.current && !decided) {
      const fresh = boom.guesses.filter((g) => !seen.current.has(`${g.player_id}:${g.seq}`));
      const last = fresh[fresh.length - 1];
      if (last) {
        sound.play(last.trend === 'warmer' ? 'warmer' : last.trend === 'colder' ? 'colder' : 'blip');
        if (heatOf(last) >= 0.9) setTimeout(() => sound.play('heartbeatHard'), 250);
      }
    }
    seen.current = keys;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boom.guesses, decided]);
  const outs = boom.out || [];
  useEffect(() => {
    if (outSeen.current && outs.some((id) => !outSeen.current.has(id)) && !decided) sound.play('freeze');
    outSeen.current = new Set(outs);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [outs.length, decided]);
  const nBurn = Object.keys(boom.removed || {}).length;
  useEffect(() => {
    if (burns.current != null && nBurn > burns.current && !decided) sound.play('vanish');
    burns.current = nBurn;
  }, [nBurn, decided]);
  useEffect(() => {
    if (!decided) return;
    if (failed) {
      if (hitPhase === 0) sound.play('timeup');
      if (hitPhase === 1) sound.play('freeze');
      if (hitPhase === 2) sound.play('shatter');
      return;
    }
    if (hitPhase === 0) sound.play('boom');
    if (hitPhase === 1) { sound.play('reveal'); confetti({ x: fx, y: fy, count: 200, spread: 120, power: 22 }); }
    if (hitPhase === 2) sound.play('freeze');
    if (hitPhase === 3) { sound.play('fanfare'); confetti({ rain: true, count: 180 }); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [winnerId, failed, hitPhase]);
}
