import { useEffect, useMemo, useRef } from 'react';
import Avatar from '../components/Avatar.jsx';
import FitText from '../components/FitText.jsx';
import { bandOf, fmt, heatColor, nameVariants, unit01 } from './heat.js';
import { useNow, usePhase } from './hooks.js';
import { QuestionText, TopBar } from './parts.jsx';
import { sound } from './sound.js';
import { confetti } from './confetti.js';
import { SquadBadge, SquadBoomBoard, boomBoardRows } from './SquadBadge.jsx';
import '../styles/squads.css';

// ===== בום מילה – "המטרה" =====
// באמצע: משבצות המילה הסודית, וסביבן טבעות חום (רותח בפנים → קפוא בחוץ).
// כל שחקן גמר יושב על זווית קבועה משלו, ועם כל ניחוש מחליק פנימה (מתחמם) או החוצה (מתקרר).
// בצד: הרמז, לוח 3×3 של האותיות (אות לכל מקש), וכל כמה שניות אות מיותרת נעלמת.
// state.boom = { kind:'word', finalists, guesses:[{player_id, seq, value (האותיות), keys, heat, trend, at}], deadlines, winner_id,
//               length, tiles:[9], removed:{tile: at}, next_burn_at, word/ans (רק אחרי הפגיעה), bonus }

const GRACE = 3000;
// הפגיעה: המילה עולה למעלה, והמנצח/ת בזום מתחתיה (rem מראש המסך)
const WORD_UP_Y = 21;
const CHAMP_Y = 37;
const HIT = [700, 1500, 2600];
const ARROW = { warmer: '▲', colder: '▼', same: '●' };
const TREND = { warmer: 'התחמם', colder: 'התקרר', same: 'אותו דבר' };
// גבולות הטבעות (כמו מדרגות החום): רותח 90+ · חם 70+ · פושר 40+ · קר 15+ · קפוא
const RINGS = [
  { lo: 0.9, name: 'רותח', c: '#FF5A0A' }, { lo: 0.7, name: 'חם', c: '#FF8A1F' }, { lo: 0.4, name: 'פושר', c: '#F2C14E' },
  { lo: 0.15, name: 'קר', c: '#4FB3E8' }, { lo: 0, name: 'קפוא', c: '#2F6FD6' },
];

export default function WordBoomView({ state, left, serverNow, vp }) {
  const { question: q } = state;
  const boom = state.boom || { guesses: [], finalists: [] };
  const winnerId = boom.winner_id ?? null;
  const hit = winnerId != null;
  const hitPhase = usePhase(hit ? `whit:${winnerId}` : 'live', hit ? HIT : []);
  const tick = useNow(250, !hit);
  const now = serverNow ? serverNow() : tick;
  const guessSec = boom.guess_sec || state.game.settings?.boom_guess_sec || 10;
  const L = boom.length || 0;
  const squads = !!state.squads;

  const pmap = useMemo(() => new Map(state.players.map((p) => [p.id, p])), [state.players]);
  const finalists = (boom.finalists || []).map((id) => pmap.get(id)).filter(Boolean);
  const byPlayer = useMemo(() => {
    const m = new Map();
    [...boom.guesses].sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0) || (a.at ?? 0) - (b.at ?? 0)).forEach((g) => {
      if (!m.has(g.player_id)) m.set(g.player_id, []);
      m.get(g.player_id).push(g);
    });
    return m;
  }, [boom.guesses]);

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
  const posOf = (i, h) => {
    const s = h == null ? 1.1 : sOf(h);
    return { x: cx + RX * s * Math.cos(ang(i)), y: cy + RY * s * Math.sin(ang(i)) };
  };

  useWordCues(boom, winnerId, hitPhase, cx / W, cy / H);

  const winner = hit ? pmap.get(winnerId) : null;
  const tiles = boom.tiles || [];
  const removed = boom.removed || {};
  const ansSet = new Set(hit && hitPhase >= 1 ? boom.ans || [] : []);
  const wordLetters = hit && boom.word ? [...boom.word] : null;
  const burnLeft = boom.next_burn_at ? Math.max(0, Math.ceil((boom.next_burn_at - now) / 1000)) : null;

  const players = finalists.map((p, i) => {
    const list = byPlayer.get(p.id) || [];
    const last = list[list.length - 1];
    const h = last ? unit01(last.heat) ?? 0 : null;
    const isWin = p.id === winnerId;
    let { x, y } = posOf(i, isWin && hit ? 1 : h);
    let k = 1;
    if (isWin && hitPhase >= 3) { x = cx; y = CHAMP_Y * rem; k = Math.min(2, 9 / av); }
    // בחצי העליון – התגית מעל האייקון (החוצה, הרחק מהמילה)
    const up = Math.sin(ang(i)) < -0.25 && !(isWin && hitPhase >= 3);
    const color = h == null ? 'rgba(255,255,255,.4)' : heatColor(h * 100);
    const cls = ['wb-pl', up ? 'is-up' : '', h == null ? 'is-wait' : '', isWin && hitPhase >= 3 ? 'is-champ' : '',
      hit && !isWin && hitPhase >= 2 ? 'is-iced' : '', hit && !isWin && hitPhase >= 3 ? 'is-fall' : ''].join(' ');
    // שעון אישי
    let ring = null;
    const dl = boom.deadlines?.[p.id];
    if (!hit && dl != null) {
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
    const ghosts = hit ? [] : list.slice(-4, -1).map((g, j, arr) => {
      const gp = posOf(i, unit01(g.heat) ?? 0);
      return <i key={`${p.id}:${g.seq}`} className="wb-ghost" style={{ left: gp.x, top: gp.y, '--c': heatColor((unit01(g.heat) ?? 0) * 100), opacity: 0.25 + (0.45 * (j + 1)) / arr.length }} />;
    });
    return { p, i, x, y, k, color, cls, last, h, ring, ghosts, isWin };
  });

  const feed = [...boom.guesses].sort((a, b) => (b.at ?? 0) - (a.at ?? 0)).slice(0, 5);
  const rows = squads ? boomBoardRows(state, boom.guesses, boom.finalists || [], winnerId) : null;
  const sqRows = rows?.length || 0;
  const wsq = winner?.squad || null;

  return (
    <div className={`sx-q3 wb-stage ${hit ? 'is-hit' : ''} ${hit && hitPhase >= 3 ? 'is-final' : ''} ${dense || sqRows > 5 ? 'is-dense' : ''} ${dense ? 'is-crowd' : ''}`} style={{ '--av': `${av}rem` }}>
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
      {RINGS.map((r, j) => {
        const hiS = j === RINGS.length - 1 ? 1.04 : sOf(RINGS[j].lo);
        const loS = j === 0 ? s0 : sOf(RINGS[j - 1].lo);
        const s = (hiS + loS) / 2;
        return <span key={r.name} className="wb-ring-t" style={{ left: cx, top: cy - RY * s, '--c': r.c }}>{r.name}</span>;
      })}

      {/* המילה הסודית */}
      <div className="wb-word" style={{ left: cx, top: hit && hitPhase >= 3 ? WORD_UP_Y * rem : cy, '--sq': `${sq}rem` }}>
        <small>{wordLetters && hitPhase >= 1 ? 'המילה' : `המילה הסודית · ${L} אותיות`}</small>
        <div className="wb-word-sq" dir="rtl">
          {Array.from({ length: L }, (_, i) => {
            const ch = wordLetters && hitPhase >= 1 ? wordLetters[i] : null;
            return <span key={`${i}:${ch || '?'}`} className={ch ? 'is-on' : 'is-q'} style={{ '--i': i }}>{ch || '?'}</span>;
          })}
        </div>
        {wordLetters && hitPhase >= 1 && boom.ans && <span className="wb-word-keys" dir="rtl">מקישים <bdi dir="ltr">{boom.ans.map((a) => a + 1).join(' ')}</bdi></span>}
      </div>

      {/* השחקנים */}
      <div className="wb-field" aria-hidden>
        {players.map((x) => x.ghosts)}
        {players.map(({ p, x, y, k, color, cls, last, h, ring, isWin }) => {
          const tr = last?.trend;
          return (
            <div key={p.id} className={cls} style={{ transform: `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`, '--c': color, zIndex: isWin ? 8 : 4 }}>
              <div className="wb-pl-in" style={{ scale: String(k) }}>
                <span className="wb-pl-av">
                  <Avatar avatar={p.avatar || {}} name={p.name} className="sx-av" size={64} />
                  <SquadBadge squad={p.squad} mini={av < 5.5} />
                  {ring}
                  {last && <span key={`b${last.seq}`} className="sx-burst" style={{ '--c': color }} />}
                  {tr && !hit && <span className={`wb-pl-tr is-${tr}`}>{ARROW[tr]}</span>}
                  {isWin && hitPhase >= 3 && <span className="sx-champ-crown">👑</span>}
                </span>
                {!(isWin && hitPhase >= 3) && <FitText className="wb-pl-name" min={0.6} variants={nameVariants(p.name).slice(-2)} />}
                {!(isWin && hitPhase >= 3) && (last
                  ? (
                    <span className="wb-pl-tag" style={{ '--c': color }}>
                      <b dir="rtl">{last.value}</b>
                      {n <= 6 && <small>{h >= 1 ? 'פגיעה!' : bandOf(h * 100)?.name}{tr && n <= 4 ? ` · ${TREND[tr]}` : ''}</small>}
                    </span>
                  )
                  : <span className="wb-pl-tag is-none">ממתין…</span>)}
              </div>
            </div>
          );
        })}
      </div>

      {/* הפאנל: הרמז, לוח האותיות, הקבוצות / הניחושים האחרונים */}
      <aside className="sx-panel sx-panel-boom wb-panel">
        <QuestionText q={q} small />
        <div className="wb-pad-h">
          <span>מקישים את מספרי האותיות לפי הסדר</span>
          {burnLeft != null && !hit && <b key={boom.next_burn_at}>🔥 אות נעלמת בעוד {burnLeft}</b>}
        </div>
        <div className="wb-pad">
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
                const b = bandOf((unit01(g.heat) ?? 0) * 100);
                return (
                  <div key={`${g.player_id}:${g.seq}`} className="sx-feed-row" style={{ '--c': b?.color }}>
                    <span className="sx-feed-av"><Avatar avatar={p.avatar || {}} name={p.name} className="sx-av" size={48} /></span>
                    <FitText className="sx-feed-name" min={0.6} variants={nameVariants(p.name)} />
                    <b>{g.value}</b>
                    <span className="sx-feed-band">{b?.name}</span>
                    {g.trend && <span className={`sx-feed-tr ${g.trend === 'warmer' ? 'is-warm' : g.trend === 'colder' ? 'is-cold' : 'is-same'}`}>{ARROW[g.trend]}</span>}
                  </div>
                );
              })}
              {!feed.length && <div className="sx-feed-empty">ממתינים לניחוש הראשון…</div>}
            </div>
          )}
        {sqRows > 0 && sqRows <= 3 && feed.length > 0 && (
          <div className="wb-last">ניחוש אחרון: <b>{feed[0].value}</b> · {pmap.get(feed[0].player_id)?.name}</div>
        )}
      </aside>

      {hit && (
        <div className={`sx-hit ${hitPhase >= 3 ? 'is-zoom' : ''}`}>
          <div className="sx-hit-flash" />
          {hitPhase >= 1 && hitPhase < 3 && (
            <div className="sx-hit-head wb-hit-head">
              <div className="sx-hit-kicker">💥 פגיעה! 💥</div>
              <div className="sx-hit-num">{boom.word}</div>
            </div>
          )}
          {hitPhase >= 3 && winner && (
            <div className="sx-hit-name wb-hit-name" style={{ left: `${cx}px`, top: `${(CHAMP_Y + 5.6) * rem}px` }}>
              <b>{winner.name}</b>
              <span>
                ניחש/ה את המילה · ‎+{fmt(boom.bonus ?? 500)}
                {wsq && <> לקבוצת ה{wsq.name} {wsq.logo}</>}
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// צלילים: ניחוש חדש (התחמם / התקרר), אות שנעלמה, פגיעה
function useWordCues(boom, winnerId, hitPhase, fx, fy) {
  const seen = useRef(null);
  const burns = useRef(null);
  useEffect(() => {
    const keys = new Set(boom.guesses.map((g) => `${g.player_id}:${g.seq}`));
    if (seen.current && winnerId == null) {
      const fresh = boom.guesses.filter((g) => !seen.current.has(`${g.player_id}:${g.seq}`));
      const last = fresh[fresh.length - 1];
      if (last) {
        sound.play(last.trend === 'warmer' ? 'warmer' : last.trend === 'colder' ? 'colder' : 'blip');
        if (Number(last.heat) >= 0.9) setTimeout(() => sound.play('heartbeatHard'), 250);
      }
    }
    seen.current = keys;
  }, [boom.guesses, winnerId]);
  const nBurn = Object.keys(boom.removed || {}).length;
  useEffect(() => {
    if (burns.current != null && nBurn > burns.current && winnerId == null) sound.play('vanish');
    burns.current = nBurn;
  }, [nBurn, winnerId]);
  useEffect(() => {
    if (winnerId == null) return;
    if (hitPhase === 0) sound.play('boom');
    if (hitPhase === 1) { sound.play('reveal'); confetti({ x: fx, y: fy, count: 200, spread: 120, power: 22 }); }
    if (hitPhase === 2) sound.play('freeze');
    if (hitPhase === 3) { sound.play('fanfare'); confetti({ rain: true, count: 180 }); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [winnerId, hitPhase]);
}
