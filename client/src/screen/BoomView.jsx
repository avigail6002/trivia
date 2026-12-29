import { useEffect, useMemo, useRef } from 'react';
import Avatar from '../components/Avatar.jsx';
import FitText from '../components/FitText.jsx';
import Field from './Field.jsx';
import { FIRE_LABEL_W, FIRE_Y, bandOf, fmt, heatColor, nameVariants, unit01 } from './heat.js';
import { useNow, usePhase } from './hooks.js';
import { FireLine, GalleryStrip, QuestionText, TopBar } from './parts.jsx';
import { GAL_W, PANEL_W, TOP, galleryItems, useGallery } from './QuestionView.jsx';
import { sound } from './sound.js';
import { confetti } from './confetti.js';
import { RealBalls, RealBlast, useBalls } from './RealScene.jsx';
import { SquadBoomBoard, boomBoardRows } from './SquadBadge.jsx';

const GRACE = 3000; // השרת מוסיף 3 שניות חסד לדדליין (SPEC §14.5) – הטבעת מציגה את 10 השניות של הטלפון
const TREND = { warmer: { t: 'התחמם', a: '▲', c: 'is-warm' }, colder: { t: 'התקרר', a: '▼', c: 'is-cold' }, same: { t: 'אותו דבר', a: '●', c: 'is-same' } };

// קו האש = פגיעה בול, ורק היא עליו. כל ניחוש אחר – בגובה יחסי לקרבה שלו, עד ממש מתחת לקו
const NEAR_TOP = 0.95;
// הפגיעה: 0 – בום, 1 – המספר נחשף, 2 – השאר קופאים, 3 – נופלים והמנצח בזום
const HIT_SCHEDULE = [700, 1500, 2600];

// הניחוש הכי קרוב של השחקן עד כה (בשוויון – המאוחר)
const closestOf = (list) => list.reduce((b, g) => (!b || (unit01(g.heat) ?? 0) >= (unit01(b.heat) ?? 0) ? g : b), null);

// שאלת הבום: כל שחקן גמר מרחף בגובה החום של הניחוש האחרון שלו, עם שעון אישי של 10 שניות
// hitSchedule – זמני שלבי הפגיעה (ההדמיה של דף הבית מקצרת אותם)
export default function BoomView({ state, left, serverNow, vp, finale, hitSchedule = HIT_SCHEDULE }) {
  const { question: q } = state;
  const boom = state.boom || { guesses: [], deadlines: {}, out: [], winner_id: null };
  const guessSec = state.game.settings?.boom_guess_sec || 10;
  const winnerId = boom.winner_id ?? (finale ? state.chapter?.winner_id ?? null : null);
  const target = boom.target ?? q?.target ?? null;
  // מספר הריבועים = מספר הספרות של המספר הסודי (השרת שולח רק את האורך, לא את המספר)
  const digits = state.boom_digits ?? (target != null ? String(Math.abs(target)).length : 4);
  const hit = winnerId != null;
  const hitPhase = usePhase(hit ? `hit:${winnerId}` : 'live', hit ? hitSchedule : []);
  const now = useNow(250, !hit);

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
  boom.out.forEach((id) => ids.add(id));
  if (winnerId != null) ids.add(winnerId);
  // משחק קבוצות: לפי הסדר של שחקני הגמר (מקובצים לפי קבוצה); אחרת – לפי id
  const fOrder = state.squads ? new Map((boom.finalists || []).map((id, i) => [id, i])) : null;
  const finalists = [...ids].map((id) => pmap.get(id)).filter(Boolean).sort((a, b) => (fOrder
    ? (fOrder.get(a.id) ?? 999) - (fOrder.get(b.id) ?? 999)
    : String(a.id).localeCompare(String(b.id))));
  // יצאו על זמן: ברשימת out, או שחקן גמר שכבר לא פעיל (לפני שיש מנצח)
  const outSet = new Set(boom.out);
  if (!hit) finalists.forEach((p) => { if (p.status !== 'active') outSet.add(p.id); });
  const exact = hit && target != null && boom.guesses.some((g) => g.player_id === winnerId && Number(g.value) === Number(target));

  const real = useBalls();
  const squads = !!state.squads;   // משחק קבוצות: בלי יציע, ולוח הקבוצות בפאנל
  const galAll = useGallery(state, ids);
  const gal = squads ? { show: false, list: [] } : galAll;
  const { rem, w: W, h: H } = vp;
  const top = TOP * rem;
  const galW = gal.show ? GAL_W * rem : 0;
  const n = finalists.length;
  const av = n <= 3 ? 11 : n <= 4 ? 9.4 : n <= 6 ? 8.2 : n <= 8 ? 6.4 : n <= 10 ? 5.2 : n <= 12 ? 4.4 : 3.5;
  const avPx = av * rem;
  const x0 = galW + (3 + FIRE_LABEL_W) * rem + avPx / 2, x1 = W - PANEL_W * rem - 3 * rem - avPx / 2;
  // הניחושים הקודמים: ליד השחקן (במספרים) רק כשיש רווח בין השחקנים. כשצפוף – רק הניחוש הכי קרוב, בתגית שלו
  const slot = (x1 - x0) / Math.max(1, n) / rem; // הרוחב שיש לכל שחקן (rem)
  const ghostText = slot >= av + 7;
  const narrow = slot < 7.6; // 9–10 שחקנים: אין מקום לכיתוב מלא בתגית
  const tagFit = ghostText ? null : { '--slot': `${slot.toFixed(2)}rem`, '--len': Math.max(digits, ...boom.guesses.map((g) => String(g.value).length)) };
  const bestH = ghostText ? 0 : 6; // המקום לניחוש הכי קרוב בתחתית התגית (rem)
  const box = { x0, x1, y0: FIRE_Y * rem, y1: H - avPx * 0.65 - (10.4 + bestH) * rem };
  const yOf = (v) => box.y0 + (1 - (v >= 1 ? 1 : v * NEAR_TOP)) * (box.y1 - box.y0);
  const xOf = (i) => box.x0 + ((i + 0.5) / Math.max(1, n)) * (box.x1 - box.x0);

  useBoomCues(boom, winnerId, hitPhase, finalists, xOf, yOf, W, H);

  const items = [];
  const trails = [];
  const ghosts = [];
  const balls = [];
  let winnerPos = null;
  finalists.forEach((p, i) => {
    const list = byPlayer.get(p.id) || [];
    const last = list[list.length - 1];
    const prev = list[list.length - 2];
    const heat = unit01(last?.heat) ?? 0;
    const x = xOf(i);
    const y = yOf(heat);
    const color = heatColor(heat * 100);
    const isWinner = p.id === winnerId;
    const isOut = outSet.has(p.id) || (hit && !isWinner);
    if (isWinner) winnerPos = { x, y };
    let cls = 'is-boom';
    if (isOut && (!hit || hitPhase >= 2)) cls += ' is-iced';
    if (isOut && (!hit ? true : hitPhase >= 3)) cls += hit ? ' is-fall' : ' is-out';
    if (isWinner && hitPhase >= 3) cls += ' is-champ';
    // שעון אישי
    let ring = null;
    const dl = boom.deadlines?.[p.id];
    if (!hit && !isOut && dl != null) {
      const remain = Number(dl) - GRACE - (serverNow ? serverNow() : now);
      const frac = Math.max(0, Math.min(1, remain / (guessSec * 1000)));
      const secs = Math.max(0, Math.min(guessSec, Math.ceil(remain / 1000)));
      ring = (
        <>
          <svg className={`sx-cd ${secs <= 3 ? 'is-low' : ''}`} viewBox="0 0 100 100" aria-hidden>
            <circle className="sx-cd-bg" cx="50" cy="50" r="47" />
            <circle className="sx-cd-fg" cx="50" cy="50" r="47" pathLength="1" style={{ strokeDashoffset: 1 - frac }} />
          </svg>
          <span className={`sx-cd-n ${secs <= 3 ? 'is-low' : ''}`}>{secs}</span>
        </>
      );
    }
    const tr = last?.trend ? TREND[last.trend] : null;
    const best = ghostText ? null : closestOf(list);
    const tag = last
      ? (
        <span className="sx-ft-tag is-guess" style={{ '--c': color, ...tagFit }}>
          <b dir="ltr">{last.value}</b>
          <small className={tr?.c || ''}>{tr ? (narrow ? tr.a : `${tr.a} ${tr.t}`) : bandOf(heat * 100)?.name}</small>
          {best && best !== last && (
            <span className="sx-ft-best" style={{ '--c': heatColor((unit01(best.heat) ?? 0) * 100) }}>
              הכי קרוב <b dir="ltr">{best.value}</b>
            </span>
          )}
        </span>
      )
      : <span className="sx-ft-tag is-none" style={tagFit}>{isOut ? 'נגמר הזמן' : slot >= 15 ? 'ממתין לניחוש…' : narrow ? 'ממתין' : 'ממתין…'}</span>;
    const extra = (
      <>
        {ring}
        {last && <span key={`b${last.seq}`} className="sx-burst" style={{ '--c': color }} />}
        {isWinner && hitPhase >= 3 && <span className="sx-champ-crown">👑</span>}
      </>
    );
    if (real) balls.push({ p, heat, iced: isOut && (!hit || hitPhase >= 2), hide: isWinner && exact && hitPhase < 3 && hitPhase >= 1 });
    let px = x, py = y, k = 1;
    if (isWinner && hitPhase >= 3) { px = (galW + W - PANEL_W * rem) / 2; py = H * 0.6; k = 13 / av; }
    const champ = isWinner && hitPhase >= 3; // בזום: השם והבונוס מוצגים בגדול מתחת
    // משחק עם קבוצות (אש נגד קרח): תג הקבוצה על כל שחקן גמר (boom.teams)
    const team = boom.teams?.[p.id] ?? p.team ?? null;
    items.push({ p: team !== (p.team ?? null) ? { ...p, team } : p, x: px, y: py, av, k, cls, z: isWinner ? 6 : 4, dur: champ ? 1300 : 900, extra, tag: champ ? null : tag, name: !champ, nw: slot - 0.4 });

    if (last && prev && !hit) {
      const y0 = yOf(unit01(prev.heat) ?? 0);
      if (Math.abs(y0 - y) > 2) {
        trails.push(<i key={`t${p.id}:${last.seq}`} className={`sx-trail ${y < y0 ? 'is-up' : 'is-down'}`} style={{ left: x, top: Math.min(y, y0), height: Math.abs(y0 - y), '--c': color, width: avPx * 0.55 }} />);
      }
    }
    if (ghostText && !(hit && hitPhase >= 2)) {
      list.slice(-6, -1).forEach((g, j, arr) => {
        const hy = yOf(unit01(g.heat) ?? 0);
        ghosts.push(
          <span key={`g${p.id}:${g.seq}`} className="sx-ghost" style={{ left: x + avPx / 2 + 1.6 * rem, top: hy, '--c': heatColor((unit01(g.heat) ?? 0) * 100), opacity: 0.3 + (0.5 * (j + 1)) / arr.length }}>
            <i />{g.value}
          </span>,
        );
      });
    }
  });
  if (gal.show) galleryItems(gal.list, vp, top).forEach((g) => items.push({ ...g, badge: null, tag: null }));

  const feed = [...boom.guesses].sort((a, b) => (b.at ?? 0) - (a.at ?? 0) || (b.seq ?? 0) - (a.seq ?? 0)).slice(0, 7);
  // משחק קבוצות: לוח "הקבוצות בגמר" במקום רשימת הניחושים
  const sqRows = squads ? boomBoardRows(state, boom.guesses, finalists.map((p) => p.id), winnerId) : null;
  if (sqRows) sqRows.forEach((r) => { r.out = outSet; r.dead = !hit && r.players.every((p) => outSet.has(p.id)); });
  const winner = winnerId != null ? pmap.get(winnerId) : null;
  // ניצחון בלי פגיעה (השאר הודחו / המנחה סגרה): הניחוש הקרוב ביותר של המנצח
  const closest = hit && !exact && target != null
    ? boom.guesses.filter((g) => g.player_id === winnerId)
      .reduce((b, g) => (!b || Math.abs(g.value - target) < Math.abs(b.value - target) ? g : b), null)
    : null;

  return (
    <div className={`sx-q3 sx-boom3 ${hit ? 'is-hit' : ''}`}>
      <TopBar state={state} left={left} serverNow={serverNow} phase={0} />
      {gal.show && <GalleryStrip n={gal.list.length} />}
      <aside className="sx-panel sx-panel-boom">
        <QuestionText q={q} small />
        {boom.drawn && <div className="sx-drawn">🎲 שחקני הגמר נבחרו בהגרלה</div>}
        <div className="sx-secret">
          <small>המספר הסודי · {digits} ספרות</small>
          <div className={`sx-secret-d ${digits > 6 ? 'is-long' : ''}`} dir="ltr">
            {(target != null && hit && hitPhase >= 1 ? String(target).padStart(digits, '0') : '?'.repeat(digits)).split('').map((d, i) => (
              <span key={`${d}${i}`} className={d === '?' ? 'is-q' : 'is-on'} style={{ '--i': i }}>{d}</span>
            ))}
          </div>
        </div>
        {sqRows ? <SquadBoomBoard rows={sqRows} /> : (
        <div className="sx-feed">
          {feed.map((g) => {
            const p = pmap.get(g.player_id);
            if (!p) return null;
            const b = bandOf((unit01(g.heat) ?? 0) * 100);
            const tr = g.trend ? TREND[g.trend] : null;
            return (
              <div key={`${g.player_id}:${g.seq}`} className="sx-feed-row" style={{ '--c': b?.color }}>
                <span className="sx-feed-av"><Avatar avatar={p.avatar || {}} name={p.name} className="sx-av" size={48} /></span>
                <FitText className="sx-feed-name" min={0.6} variants={nameVariants(p.name)} />
                <b dir="ltr">{g.value}</b>
                <span className="sx-feed-band">{b?.name}</span>
                {tr && <span className={`sx-feed-tr ${tr.c}`}>{tr.a}</span>}
              </div>
            );
          })}
          {!feed.length && <div className="sx-feed-empty">ממתינים לניחוש הראשון…</div>}
        </div>
        )}
      </aside>

      <Field items={items}>
        {!(hit && hitPhase >= 3) && <FireLine left={galW} />}
        {hit && hitPhase >= 3 && <div className="sx-hit-dim" />}
        {trails}
        {real && <RealBalls balls={balls} />}
        {ghosts}
      </Field>

      {hit && (
        <div className={`sx-hit ${hitPhase >= 3 ? 'is-zoom' : ''}`}>
          {real && exact && winnerPos && <RealBlast x={winnerPos.x} y={winnerPos.y} />}
          {winnerPos && !(real && exact) && (
            <div className="sx-hit-blast" style={{ left: winnerPos.x, top: winnerPos.y }}>
              <i /><i /><i /><b />
            </div>
          )}
          <div className="sx-hit-flash" />
          {hitPhase >= 1 && (
            <div className={`sx-hit-head ${exact ? '' : 'is-miss'}`}>
              <div className="sx-hit-kicker">{exact ? '💥 פגיעה! 💥' : '💥 הבום הוכרע – בלי פגיעה מדויקת 💥'}</div>
              <div className="sx-hit-num" dir="ltr">{target ?? '?'.repeat(digits)}</div>
              {!exact && closest && (
                <div className="sx-hit-sub">המספר הסודי: <b dir="ltr">{target}</b> · הניחוש הקרוב של {winner?.name}: <b dir="ltr">{closest.value}</b></div>
              )}
            </div>
          )}
          {hitPhase >= 3 && winner && (
            <div className="sx-hit-name" style={{ left: `${(galW + W - PANEL_W * rem) / 2}px` }}>
              <b>{winner.name}</b>
              <span>
                {squads ? 'פגע/ה בבום' : boom.final === false ? 'ניצח/ה בבום' : 'מנצח/ת בפרק'} · ‎+{fmt(boom.bonus ?? state.game.settings?.boom_bonus ?? 500)}
                {squads && winner.squad && <> לקבוצת ה{winner.squad.name} {winner.squad.logo}</>}
              </span>
              {boom.final === false && state.stage === 'boom_end' && state.next_item?.same_chapter && <small className="sx-hit-more">הפרק ממשיך – כולם חוזרים לשחק</small>}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// צלילים ואפקטים: ניחוש חדש (התחמם/התקרר), יציאה על זמן, פגיעה
function useBoomCues(boom, winnerId, hitPhase, finalists, xOf, yOf, W, H) {
  const seen = useRef(null);
  const outSeen = useRef(null);
  useEffect(() => {
    const keys = new Set(boom.guesses.map((g) => `${g.player_id}:${g.seq}`));
    if (seen.current) {
      const fresh = boom.guesses.filter((g) => !seen.current.has(`${g.player_id}:${g.seq}`));
      const last = fresh[fresh.length - 1];
      if (last && winnerId == null) {
        sound.play(last.trend === 'warmer' ? 'warmer' : last.trend === 'colder' ? 'colder' : 'blip');
        // ממש ליד המספר – הלב מתחיל לדפוק
        if (Number(last.heat) >= 0.98) setTimeout(() => sound.play('heartbeatHard'), 250);
      }
    }
    seen.current = keys;
  }, [boom.guesses, winnerId]);
  useEffect(() => {
    if (outSeen.current && boom.out.some((id) => !outSeen.current.has(id)) && winnerId == null) sound.play('freeze');
    outSeen.current = new Set(boom.out);
  }, [boom.out, winnerId]);
  useEffect(() => {
    if (winnerId == null) return;
    if (hitPhase === 0) sound.play('boom');
    if (hitPhase === 1) {
      const i = finalists.findIndex((p) => p.id === winnerId);
      const x = i >= 0 ? xOf(i) / W : 0.5;
      const y = i >= 0 ? yOf(1) / H : 0.3;
      confetti({ x, y, count: 200, spread: 120, power: 22 });
    }
    if (hitPhase === 2) sound.play('freeze');
    if (hitPhase === 3) { sound.play('fanfare'); confetti({ rain: true, count: 180 }); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [winnerId, hitPhase]);
}
