import { useEffect, useMemo, useRef, useState } from 'react';
import Avatar from '../components/Avatar.jsx';
import { sound } from './sound.js';
import { confetti } from './confetti.js';
import { useOnce, usePreClock } from './hooks.js';
import { GoFlash, KeyHint, PreDock, PreRing, PreTicker, hasPreTimer } from './PreView.jsx';
import { FireIceFX } from './fireiceFx.js';
import {
  CONFETTI, FiCaption, FiFinal, FiPlayer, FiResult, FiScore, FiTopBar, NumberCenter, RoundCard, TEAM, TeamBadge, TeamPanel, WordBoard, isLatinText,
  bandLevel, bandToast, burnToast, clamp, hitCaption, keysHint, roundRules, shotFrom, targetFor, teamLayout, tilePos,
} from './fireice.jsx';

// ===== "אש נגד קרח" במשחק החי (שאלות קבוצתיות: team_number / team_word) =====
// כל המצב מגיע מהשרת (state.team, state.teams, players[i].team – ראו docs/SPEC-teams.md חלק ב'),
// כולל הזמנים: תחילת הסבב וסופו (start_at / end_at), העלמת אותיות (removed[tile].at), כל ניחוש (log[i].at)
// והכרעה (result.at). המסך רק מחשב מה להציג עכשיו לפי שעון השרת – כך כל המסכים מתואמים.
// העיצוב והאפקטים – כמו בהדמיה (FireIceDemo.jsx), מאותם רכיבים (fireice.jsx). הניחושים עצמם לא מוצגים – רק החום.
// שלבים: teams (האולם מתחלק / הגרלה) → show (כרטיס הסבב) → team (הסבב החי) → team_end (פגיעה → תוצאה → ניצחון בערב)
// overlay – "מסך הקבוצות" שהמנחה מציגה בכל רגע (teams.show), למשל בלובי.

const HIT_MS = 3400;      // הבזק הפגיעה לפני מסך התוצאה
const RESULT_MS = 6000;   // תוצאת הסבב לפני מסך הניצחון (בפריט הקבוצתי האחרון)
const TOAST_MS = 2800;
const POP_MS = 2600;      // בועת השם בניחוש (ברשת הצפופה)
// הגרלת הקבוצות: ענן במרכז, ואז כל שחקן עף לעמודה שלו
const DRAW = { cloud: 1600, fly: 700, spread: 3600, step: 240, fresh: 12000 };
const EMPTY_TEAMS = { mode: 'auto', counts: { fire: 0, ice: 0, none: 0 }, score: { fire: 0, ice: 0 }, rounds: [], total: 0, played: 0, show: false, drawn_at: null };

const byId = (a, b) => (typeof a.id === 'number' && typeof b.id === 'number' ? a.id - b.id : String(a.id).localeCompare(String(b.id)));
const heatOf = (b) => Number(b?.heat) || 0;
const hash01 = (id) => {
  let h = 2166136261;
  for (const ch of String(id)) h = Math.imul(h ^ ch.codePointAt(0), 16777619);
  return ((h >>> 0) % 10007) / 10007;
};

// מה מוצג עכשיו: teams · card · play · hit · result · final
export function teamPhase(state, now) {
  const { stage, team: t } = state;
  if (stage === 'teams') return 'teams';
  if (stage === 'show') return 'card';
  if (stage === 'team') return 'play';
  if (stage === 'team_end') {
    const at = t?.result?.at;
    if (at == null) return 'result';
    const el = now - at;
    if (el < HIT_MS) return 'hit';
    if (t.final && el >= HIT_MS + RESULT_MS) return 'final';
    return 'result';
  }
  return 'teams';
}

// מי מובילה בסבב (‎-1 קרח … 1 אש) – לרקע: חום בצד האש, קור בצד הקרח
export function teamLead(state) {
  const t = state.team;
  if (!t || !['team', 'team_end'].includes(state.stage)) return 0;
  return clamp((heatOf(t.best?.fire) - heatOf(t.best?.ice)) * 3, -1, 1);
}

// שעון שרת שמתעדכן כל 100ms (בהקפאה serverNow עומד – והכול עומד איתו)
function useServerTick(serverNow, ms = 100) {
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), ms);
    return () => clearInterval(t);
  }, [ms]);
  return serverNow();
}

export default function TeamView({ state, serverNow, overlay = false }) {
  const t = state.team;
  const teams = state.teams || EMPTY_TEAMS;
  const now = useServerTick(serverNow);
  const phase = overlay || !t ? 'teams' : teamPhase(state, now);
  const kind = t?.kind === 'word' ? 'word' : 'number';
  const idx = t?.index ?? state.index;
  const res = t?.result || null;
  const inRound = phase !== 'teams' && !!t;
  const playing = phase === 'play';
  const decided = !!res && (phase === 'hit' || phase === 'result' || phase === 'final');

  // ---- מי בעמודות: בזמן סבב – המשתתפים בו; במסך הקבוצות – כל מי שיש לו קבוצה ----
  const roster = useMemo(() => {
    const ids = inRound && (t.players.length || Object.keys(t.last).length)
      ? new Set([...t.players.map(String), ...Object.keys(t.last)]) : null;
    const out = { fire: [], ice: [], none: [] };
    for (const p of state.players) {
      if (p.team === 'fire' || p.team === 'ice') { if (!ids || ids.has(String(p.id))) out[p.team].push(p); }
      else if (!inRound && p.status !== 'spectator') out.none.push(p);
    }
    out.fire.sort(byId);
    out.ice.sort(byId);
    return out;
  }, [state.players, inRound, t]);
  const pmap = useMemo(() => new Map(state.players.map((p) => [String(p.id), p])), [state.players]);
  const P = (pid) => pmap.get(String(pid)) || null;
  const lay = teamLayout(Math.max(roster.fire.length, roster.ice.length, 1));
  const posMap = useMemo(() => {
    const m = new Map();
    ['fire', 'ice'].forEach((team) => roster[team].forEach((p, slot) => m.set(String(p.id), { team, slot, pos: lay.pos(team, slot) })));
    return m;
  }, [roster, lay]);

  // ---- זמן הסבב ----
  const span = t?.start_at != null && t?.end_at != null ? Math.max(1000, t.end_at - t.start_at) : (t?.sec || 90) * 1000;
  const leftMs = playing && t?.end_at != null ? Math.max(0, t.end_at - now) : null;
  const sec = leftMs != null ? Math.ceil(leftMs / 1000) : null;
  const frac = leftMs != null ? clamp(leftMs / span, 0, 1) : 1;
  // בהקפאה – כמו בשאר המשחק: בלי צבעי הלחץ של הטיימר, בלי פתיל ובלי ספירה גדולה (השעון עומד מתחת לשכבת ההקפאה)
  const paused = !!state.paused;
  const tLevel = sec == null || paused ? '' : sec <= 5 ? 'sx-t-crit' : frac <= 0.25 ? 'sx-t-hot' : frac <= 0.5 ? 'sx-t-warm' : 'sx-t-calm';
  const urgent = sec != null && sec <= 5 && !paused;
  const bestFire = heatOf(t?.best?.fire);
  const bestIce = heatOf(t?.best?.ice);

  // ---- אפקטים (Canvas) וצלילים רציפים: לולאה אחת לכל חיי הסצנה ----
  const canvasRef = useRef(null);
  const fxRef = useRef(null);
  const live = useRef({});
  live.current = { phase, paused: !!state.paused, close: Math.max(bestFire, bestIce), endAt: t?.end_at ?? 0, serverNow };
  useEffect(() => {
    const fx = new FireIceFX(canvasRef.current);
    fxRef.current = fx;
    const onResize = () => fx.resize();
    window.addEventListener('resize', onResize);
    let raf = 0;
    let lastP = performance.now();
    let lastBeat = 0;
    let lastCount = null;
    let lastTension = 0;
    const loop = (ts) => {
      const L = live.current;
      const dt = L.paused ? 0 : Math.min(0.05, Math.max(0, (ts - lastP) / 1000));
      lastP = ts;
      fx.frame(dt);
      const on = L.phase === 'play' && !L.paused;
      if (on) {
        const v = L.serverNow();
        // ממש קרוב – הלב דופק; 5 השניות האחרונות – ספירה
        if (L.close >= 0.9 && v - lastBeat > 1150) { lastBeat = v; sound.play('heartbeat'); }
        const s = Math.ceil((L.endAt - v) / 1000);
        if (s <= 5 && s > 0 && s !== lastCount) { lastCount = s; sound.play('count'); }
      }
      if (ts - lastTension > 500) { lastTension = ts; sound.tension(on ? 0.15 + 0.7 * L.close : null); }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', onResize); sound.tension(null); };
  }, []);

  // ---- אירועים: מעברי שלב, ניחושים חדשים (יריות), קבוצה שמתחממת, אות שנעלמת ----
  const [toast, setToast] = useState(null);
  const [goKey, setGoKey] = useState(null);
  const seen = useRef({ idx: undefined, phase: null, keys: null, removed: null, lvl: null, exactShot: false });
  useEffect(() => {
    const fx = fxRef.current;
    const S = seen.current;
    const sameItem = S.idx === idx;
    const later = (ms, fn) => setTimeout(fn, ms);
    if (!sameItem) {
      fx?.reset();
      if (t) fx?.setTarget(targetFor(kind, t.digits || String(t.answer ?? '').length || 4));
      S.exactShot = false;
    }
    // מעבר שלב שקרה עכשיו (לא בטעינת המסך באמצע)
    const was = S.phase;
    const changed = was != null && (was !== phase || !sameItem);
    if (changed) {
      if (phase === 'teams') sound.play(teams.mode === 'draw' && !overlay ? 'drum' : 'whoosh');
      if (phase === 'card') { sound.play('whoosh'); later(250, () => sound.play('open')); }
      if (phase === 'play' && was === 'card') { sound.play('go'); setGoKey(`${idx}`); later(2000, () => setGoKey(null)); }
      if (phase === 'hit' && res) {
        if (res.timeout || !res.team) {
          sound.play('timeup');
          if (res.team) { fx?.winFx(res.team); later(200, () => sound.play(res.team === 'fire' ? 'ignite' : 'freeze')); }
        }
      }
      if (phase === 'result') sound.play('fanfare');
      if (phase === 'final') {
        const sc = teams.score;
        const win = sc.fire > sc.ice ? 'fire' : sc.ice > sc.fire ? 'ice' : null;
        if (win) fx?.winFx(win);
        later(400, () => confetti({ x: 0.5, y: 0.35, count: 220, colors: win ? CONFETTI[win] : undefined }));
        sound.play('crown');
        later(500, () => sound.play('fanfare'));
      }
    }
    // ניחושים חדשים: יריה מהאייקון של השחקן אל המספר הסודי / לוח האותיות
    const log = t?.log || [];
    const keys = new Set(log.map((e) => `${e.pid}:${e.seq}`));
    if (sameItem && S.keys && fx) {
      const fresh = log.filter((e) => !S.keys.has(`${e.pid}:${e.seq}`)).slice(-10);
      for (const e of fresh) {
        const at = posMap.get(String(e.pid));
        const team = e.team || at?.team;
        if (!team) continue;
        const from = at ? shotFrom(team, at.pos) : { x: team === 'fire' ? 104 : 16, y: 40 };
        if (e.exact) S.exactShot = true;
        fx.shoot({
          team, from, heat: Number(e.heat) || 0, exact: !!e.exact,
          onLand: e.exact ? () => {
            fx.winFx(team);
            sound.play('boom');
            sound.play(team === 'fire' ? 'ignite' : 'freeze');
            if (team === 'ice') later(250, () => sound.play('shatter'));
          } : undefined,
        });
        if (e.exact) sound.play('swoosh');
      }
    }
    // פגיעה שלא ראינו את היריה שלה (נכנסנו באמצע) – לפחות הפיצוץ
    if (changed && phase === 'hit' && res && !res.timeout && res.team && !S.exactShot) {
      fx?.winFx(res.team);
      sound.play('boom');
    }
    S.keys = keys;
    // קבוצה שמתחממת / רותחת (לפי הניחוש הכי קרוב שלה)
    const lvl = { fire: bandLevel(bestFire), ice: bandLevel(bestIce) };
    if (sameItem && S.lvl && phase === 'play') {
      for (const team of ['fire', 'ice']) {
        if (lvl[team] > S.lvl[team] && lvl[team] > 0) {
          setToast({ text: bandToast(team, lvl[team]), team, at: performance.now() });
          sound.play(team === 'fire' ? 'warmer' : 'colder');
        }
      }
    }
    S.lvl = lvl;
    // אות מיותרת שנעלמה (מילה)
    const removed = t?.removed || {};
    if (sameItem && S.removed && fx) {
      for (const k of Object.keys(removed)) {
        if (S.removed.has(k)) continue;
        const by = removed[k]?.by === 'ice' ? 'ice' : 'fire';
        const tp = tilePos(Number(k));
        fx.tileFx(by, tp.x, tp.y);
        sound.play(by === 'fire' ? 'ignite' : 'shatter');
        setToast({ text: burnToast(by, t.tiles?.[k] ?? ''), team: by, at: performance.now() });
      }
    }
    S.removed = new Set(Object.keys(removed));
    S.idx = idx;
    S.phase = phase;
  });

  // ---- הגרלת הקבוצות (מצב "גורל", או "הגרלה עכשיו" של המנחה): מתי היא התחילה ביחס לעכשיו – נקבע פעם אחת לכל הגרלה.
  // הגרלה טרייה: כל שחקן נבנה מחדש (מפתח לפי ההגרלה) – מופיע בענן במרכז ועף לעמודה של הקבוצה שלו
  const drawnAt = teams.drawn_at ?? null;
  const drawOff = useOnce(`${drawnAt}`, () => (drawnAt != null ? serverNow() - drawnAt : Infinity));
  const nAll = roster.fire.length + roster.ice.length;
  const drawStep = Math.min(DRAW.step, DRAW.spread / Math.max(1, nAll));
  const drawLen = DRAW.cloud + nAll * drawStep + DRAW.fly + 600;
  const drawAnim = drawnAt != null && drawOff < DRAW.fresh;
  const drawing = phase === 'teams' && drawAnim && drawOff < drawLen;

  // ---- שחקנים ----
  const order = useMemo(() => {
    // סדר ההופעה: לסירוגין אש / קרח (כמו "האולם מתחלק"); בהגרלה – סדר אקראי קבוע לכל הגרלה
    const list = [];
    const n = Math.max(roster.fire.length, roster.ice.length);
    for (let i = 0; i < n; i++) { if (roster.fire[i]) list.push(roster.fire[i]); if (roster.ice[i]) list.push(roster.ice[i]); }
    if (drawAnim) list.sort((a, b) => hash01(`${a.id}:${drawnAt}`) - hash01(`${b.id}:${drawnAt}`));
    return new Map(list.map((p, i) => [String(p.id), i]));
  }, [roster, drawAnim, drawnAt]);
  const cloud = useMemo(() => cloudLayout(nAll, lay.av), [nAll, lay.av]);
  const pops = new Set();
  if (lay.tier === 'dense' && t && (playing || phase === 'hit')) {
    for (const e of t.log) if (now - (e.at ?? 0) < POP_MS) pops.add(String(e.pid));
  }
  const joinStep = Math.min(0.22, 2.6 / Math.max(1, nAll));
  const players = [];
  for (const team of ['fire', 'ice']) {
    roster[team].forEach((p) => {
      const key = String(p.id);
      const { pos } = posMap.get(key);
      const o = order.get(key) ?? 0;
      const last = inRound ? t.last[p.id] || null : null;
      const style = { '--jd': `${(0.3 + o * joinStep).toFixed(2)}s` };
      let cls = '';
      if (drawAnim) {
        // הערכים קבועים לכל ההגרלה – כדי שהאנימציות לא יתחילו מחדש
        const c = cloud.pos(o);
        const fd = DRAW.cloud + o * drawStep - drawOff;
        cls = `is-drawn${drawing ? ' is-drawing' : ''}`;
        Object.assign(style, {
          '--jd': `${((o * 0.012) - drawOff / 1000).toFixed(2)}s`, '--x0': `${c.x}rem`, '--y0': `${c.y}rem`, '--k0': (cloud.av / pos.av).toFixed(3),
          '--fd': `${(fd / 1000).toFixed(2)}s`, '--fn': Math.max(1, Math.round(Math.max(0, fd) / 300)),
        });
      }
      players.push(
        <FiPlayer
          key={drawAnim ? `${key}:d${drawnAt}` : key} p={p} team={team} pos={pos} w={lay.w} tier={lay.tier} cls={cls} style={style}
          last={last} burst={!!last && now - (last.at ?? 0) < 900} waiting={playing}
          star={decided && res.pid != null && String(res.pid) === key} lost={decided && !!res.team && res.team !== team}
          pop={pops.has(key)}
        />,
      );
    });
  }

  // ---- הרצועה העליונה ----
  const rounds = [...(teams.rounds || [])].sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
  const total = Math.max(teams.total || 0, rounds.length, inRound ? 1 : 0);
  const roundNo = inRound ? rounds.filter((r) => r.index < idx).length + 1 : Math.min(total, (teams.played || 0) + 1);
  const dots = Array.from({ length: total }, (_, i) => {
    const r = rounds[i];
    if (r) return r.team || 'none';
    return i === roundNo - 1 && (phase === 'card' || playing) ? 'cur' : null;
  });
  const clock = usePreClock(state.pre, serverNow);
  let ring = null;
  if (playing) ring = { live: true, sec, frac };
  else if ((phase === 'hit' || phase === 'result') && res) ring = { done: true, icon: res.timeout ? '⏱' : '✦', label: res.timeout ? 'הזמן נגמר' : 'פגיעה!' };
  else if (phase === 'final') ring = { done: true, icon: '🏆', label: 'הערב הקבוצתי' };
  else if (phase === 'card') ring = { idle: Math.round(span / 1000) };
  else if (phase === 'teams' && state.pre && !overlay && state.stage === 'teams') ring = { node: <PreRing clock={clock} /> };
  const typeLabel = phase === 'teams' ? 'חלוקה לקבוצות' : kind === 'word' ? 'מילה קבוצתית' : 'מספר קבוצתי';
  const count = t && (playing || phase === 'hit') ? { n: t.guessed ?? Object.keys(t.last).length, of: Math.max(t.players.length, roster.fire.length + roster.ice.length) } : null;

  const q = state.question;
  const qText = q?.text || '';
  const qLen = qText.length;
  const lead = teamLead(state);
  const showCenter = inRound && (playing || phase === 'hit' || phase === 'result' || phase === 'final');
  const tst = toast && performance.now() - toast.at < TOAST_MS ? toast : null;

  return (
    <div className={`fi-live fi-ph-${phase} ${tLevel}${urgent ? ' sx-urgent' : ''}`} style={{ '--lead': lead.toFixed(3) }}>
      <canvas ref={canvasRef} className="fi-canvas" aria-hidden />
      {urgent && <div className="sx-vignette fi-vig-pulse" aria-hidden />}
      {playing && !paused && <div className="sx-fuse fi-fuse" aria-hidden><i style={{ width: `${(frac * 100).toFixed(2)}%` }} /></div>}
      {urgent && sec > 0 && <div className="sx-bigcount" key={`bc${sec}`} aria-hidden>{sec}</div>}

      <div className={`fi-stage fi-lay-${lay.tier}`}>
        <FiTopBar
          roundNo={phase === 'teams' && !inRound ? teams.played || 0 : roundNo} total={total || null}
          qLabel={phase === 'teams' && !inRound ? 'סבבים' : 'סבב'}
          typeLabel={typeLabel} score={teams.score} dots={dots} count={count} ring={ring}
        />
        {phase === 'teams' ? (
          <>
            <TeamPanel team="fire" info={`${roster.fire.length} שחקנים`} />
            <TeamPanel team="ice" info={`${roster.ice.length} שחקנים`} />
          </>
        ) : (
          <>
            <TeamPanel team="fire" best={showCenter ? bestFire : 0} n={lay.tier !== 'big' ? roster.fire.length : null} />
            <TeamPanel team="ice" best={showCenter ? bestIce : 0} n={lay.tier !== 'big' ? roster.ice.length : null} />
          </>
        )}

        {players}

        {showCenter && (
          <>
            <div className={`fi-qbox${qLen > 150 ? ' is-l4' : qLen > 100 ? ' is-l3' : qLen > 56 ? ' is-l2' : ''}`} key={`q${idx}`}>
              <h1 className="sx-qtext" dir="auto">{qText}</h1>
            </div>
            {phase === 'hit' && res ? (
              <FiCaption key="hit" big tone={res.team || undefined}>{hitCaption(res, P(res.pid)?.name)}</FiCaption>
            ) : playing ? (
              tst ? <FiCaption key={`t${tst.at}`} tone={tst.team}>{tst.text}</FiCaption> : (
                <FiCaption key="keys" live>
                  מקישים עכשיו:{' '}{keysHint(kind, { min: t.range?.min, max: t.range?.max, length: t.length })}
                </FiCaption>
              )
            ) : null}
            {kind === 'number' ? (
              <NumberCenter
                key={`n${idx}`} digits={t.digits || 1} answer={decided ? t.answer ?? null : null} unit={t.unit}
                feed={[...t.log].slice(-4).reverse().map((e) => ({ ...e, key: `${e.pid}:${e.seq}`, team: e.team || P(e.pid)?.team || 'fire', p: P(e.pid) }))}
              />
            ) : (
              <WordBoard
                key={`b${idx}`} tiles={t.tiles} removed={t.removed} length={t.length || [...(t.word || '')].length}
                letters={t.word ? [...t.word] : null} ans={t.ans} done={decided} reveal={!!(t.word && t.ans)} delay={res?.timeout ? 0.3 : 0.9}
              />
            )}
          </>
        )}

        {phase === 'teams' && <SplitCenter teams={teams} overlay={overlay} drawing={drawing} drawEnd={(drawLen - drawOff) / 1000} waiting={roster.none} />}
        {phase === 'card' && t && <TeamRoundCard t={t} q={q} kind={kind} roundNo={roundNo} />}
        {/* הטיימר של כרטיס הסבב – אותה גלולה בתחתית כמו בשאר השאלות (טבעת + אזהרה + "עוד רגע – מקישים!") */}
        {phase === 'card' && t && hasPreTimer(state) && <PreDock key={`pre${idx}`} state={state} serverNow={serverNow} />}
        {phase === 'result' && res && <TeamResult t={t} res={res} kind={kind} roundNo={roundNo} P={P} score={teams.score} />}
        {phase === 'final' && (
          <FiFinal
            team={teams.score.fire > teams.score.ice ? 'fire' : teams.score.ice > teams.score.fire ? 'ice' : null}
            kicker={`הערב הקבוצתי · אחרי ${total} ${total === 1 ? 'סבב' : 'סבבים'}`} score={teams.score}
            members={state.players.filter((p) => p.team === (teams.score.fire > teams.score.ice ? 'fire' : 'ice')).sort(byId)}
          />
        )}
      </div>

      {phase === 'hit' && res && <div className={`fi-flash is-${res.team || 'fire'}`} key={`fl${idx}`} aria-hidden />}
      {(phase === 'card' || (phase === 'teams' && !overlay)) && state.pre?.ends_at != null && !state.paused && (
        <PreTicker key={`${idx}:${state.stage}`} pre={state.pre} serverNow={serverNow} />
      )}
      {goKey && <GoFlash key={goKey} />}
    </div>
  );
}

// ענן ההגרלה: כל השחקנים במרכז המסך, בין שתי העמודות
function cloudLayout(n, avMax) {
  const W = 54;
  const H = 30;
  const N = Math.max(1, n);
  let best = { cols: 1, cell: 0 };
  for (let cols = 1; cols <= N; cols++) {
    const rows = Math.ceil(N / cols);
    const cell = Math.min(W / cols, H / rows);
    if (cell > best.cell) best = { cols, cell };
  }
  const { cols, cell } = best;
  const rows = Math.ceil(N / cols);
  const av = Math.min(avMax, cell * 0.78, 6.4);
  return {
    av,
    pos(i) {
      const r = Math.floor(i / cols);
      const inRow = r === rows - 1 ? N - r * cols : cols;
      const c = i % cols;
      return { x: 60 + ((inRow - 1) / 2 - c) * cell, y: 32 + H / 2 - ((rows - 1) / 2 - r) * cell - (H - rows * cell) / 2 + 1 };
    },
  };
}

// ---- "האולם מתחלק לשתי קבוצות" (או הגרלה): במרכז, בין העמודות ----
function SplitCenter({ teams, overlay, drawing, drawEnd, waiting }) {
  const total = teams.total || 0;
  const how = teams.mode === 'draw' ? ' – בהגרלה' : teams.mode === 'manual' ? ' – לפי המנחה' : ' – לסירוגין, לפי סדר ההצטרפות';
  return (
    <div className={`fi-intro fi-split${drawing ? ' is-draw' : ''}`} style={{ '--rd': `${Math.max(0, drawEnd).toFixed(2)}s` }}>
      <div className="fi-split-head">
        <div className="sx-intro-kicker">{drawing ? '🎲 הגרלת הקבוצות' : overlay ? 'הקבוצות של הערב' : 'שאלה קבוצתית'}</div>
        <div className="fi-title">
          <span className="fi-t-fire">אש</span> <span className="fi-t-mid">נגד</span> <span className="fi-t-ice">קרח</span>
        </div>
      </div>
      <ul className="fi-rules">
        <li style={{ '--i': 0 }}>האולם מתחלק ל<b>שתי קבוצות</b>{how}</li>
        <li style={{ '--i': 1 }} className="is-fire">🔥 <b>קבוצת האש</b> מחפשת חום · מתקרבים? שומעים <q>רותח! התחממת</q></li>
        <li style={{ '--i': 2 }} className="is-ice">❄ <b>קבוצת הקרח</b> מחפשת קור · מתקרבים? שומעים <q>קפוא! התקררת</q></li>
        <li style={{ '--i': 3 }}>
          <b>פגיעה מדויקת</b> לוקחת את הסבב{total > 1 ? <> · {total} סבבים – <b>הקבוצה עם יותר סבבים</b> מנצחת</> : null}
        </li>
      </ul>
      {waiting.length > 0 && (
        <div className="fi-waiting">
          <span>ממתינים לשיבוץ</span>
          {waiting.slice(0, 16).map((p) => (
            <span key={p.id} className="fi-waiting-av"><Avatar avatar={p.avatar || {}} name={p.name} className="sx-av" size={40} /></span>
          ))}
          {waiting.length > 16 && <b>+{waiting.length - 16}</b>}
        </div>
      )}
    </div>
  );
}

// ---- כרטיס הסבב (שלב show): השאלה / הרמז + איך מקישים. הטיימר – בגלולה שבתחתית (PreDock), כמו בשאר המשחק ----
function TeamRoundCard({ t, q, kind, roundNo }) {
  const num = kind === 'number';
  return (
    <RoundCard
      kicker={<>סבב {roundNo} · {num ? `מספר קבוצתי${t.unit ? ` · ${t.unit}` : ''}` : `מילה קבוצתית · ${t.length} אותיות`}</>}
      qid={`c${t.index}`} text={q?.text || ''}
      rules={roundRules(kind, { min: t.range?.min, max: t.range?.max, length: t.length, burnSec: t.burn_sec })}
      footer={<KeyHint stage="show" className="fi-wait" what={keysHint(kind, { min: t.range?.min, max: t.range?.max, length: t.length })} />}
    />
  );
}

// ---- תוצאת הסבב ----
function TeamResult({ t, res, kind, roundNo, P, score }) {
  const p = res.pid != null ? P(res.pid) : null;
  const num = kind === 'number';
  const chars = num ? (t.answer != null ? String(t.answer).split('') : null) : (t.word ? [...t.word] : null);
  const pts = (x) => Math.round(Number(x) || 0).toLocaleString('he-IL');
  return (
    <FiResult
      team={res.team}
      kicker={<>סבב {roundNo} · {res.timeout ? '⏱ נגמר הזמן' : '💥 פגיעה!'}</>}
      answer={chars && { label: num ? `המספר הסודי${t.unit ? ` (${t.unit})` : ''}` : 'המילה', chars, dir: num || isLatinText(chars) ? 'ltr' : 'rtl' }}
      person={p && {
        p,
        line: res.timeout
          ? <>היה הכי קרוב{res.value != null && res.value !== '' ? <>: <bdi>{res.value}</bdi></> : null} · {Math.floor((Number(res.heat) || 0) * 100)}%</>
          : num ? 'פגע בדיוק במספר' : 'פיצח את המילה',
      }}
      extra={res.team && (Number(res.points) > 0 || Number(res.bonus) > 0) ? (
        <>
          {Number(res.points) > 0 && <span><b dir="ltr">+{pts(res.points)}</b> לכל מי שניחש ב{TEAM[res.team].name}</span>}
          {!res.timeout && Number(res.bonus) > 0 && p && <span><b dir="ltr">+{pts(res.bonus)}</b> בונוס פגיעה ל{p.name}</span>}
        </>
      ) : null}
      score={score}
    />
  );
}

// ---- סוף פרק שיש בו רק שאלות קבוצתיות: תוצאת הקבוצות (במקום "מנצח בפרק") ----
export function TeamChapterEnd({ state }) {
  const teams = state.teams || EMPTY_TEAMS;
  const { score } = teams;
  const lead = score.fire > score.ice ? 'fire' : score.ice > score.fire ? 'ice' : null;
  const done = teams.total > 0 && teams.played >= teams.total;
  const rounds = [...(teams.rounds || [])].sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
  const P = (pid) => state.players.find((p) => String(p.id) === String(pid)) || null;
  const ch = state.chapter;
  return (
    <div className={`fi-result fi-chend is-${lead || 'tie'}`}>
      <div className="fi-rays" aria-hidden />
      {lead === 'ice' && <div className="fi-frostwall" aria-hidden />}
      <div className="sx-intro-kicker">סוף פרק {ch?.number ?? ''}{ch?.title ? ` · ${ch.title}` : ''}</div>
      <h2 className="fi-result-title">
        {lead ? <>{TEAM[lead].ic} {TEAM[lead].name} {done ? 'ניצחה בערב הקבוצתי!' : 'מובילה!'}</> : <>🔥 תיקו בין הקבוצות ❄</>}
      </h2>
      <FiScore score={score} />
      {rounds.length > 0 && (
        <div className="fi-chend-rounds">
          {rounds.map((r, i) => {
            const p = r.pid != null ? P(r.pid) : null;
            return (
              <span key={r.index ?? i} className={`fi-chend-r is-${r.team || 'none'}`} style={{ '--i': i }}>
                <small>סבב {i + 1}</small>
                <b>{r.team ? TEAM[r.team].ic : '—'}</b>
                {p && <span className="fi-chend-av"><Avatar avatar={p.avatar || {}} name={p.name} className="sx-av" size={40} /><TeamBadge team={p.team} mini /></span>}
                <em>{!r.team ? 'בלי הכרעה' : r.timeout ? 'הכי קרוב' : 'פגיעה'}</em>
              </span>
            );
          })}
        </div>
      )}
      <p className="fi-final-tie">{done ? `אחרי ${teams.total} סבבים` : `עוד ${Math.max(0, teams.total - teams.played)} סבבים בהמשך הערב`} · הנקודות כבר בטבלת הערב</p>
    </div>
  );
}
