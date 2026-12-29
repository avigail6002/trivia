import { useRef } from 'react';
import Avatar from '../components/Avatar.jsx';
import FitText from '../components/FitText.jsx';
import { useAutoFit } from './hooks.js';
import { nameVariants } from './heat.js';
import { OwnLogo, QuestionText } from './parts.jsx';
import { GRID } from './fireiceFx.js';
import { TeamBadge } from './teamBadge.jsx';
import '../styles/fireice.css';
import { RealBack } from './RealScene.jsx';

export { TeamBadge };

// ===== "אש נגד קרח" – רכיבים משותפים להדמיה (FireIceDemo.jsx) ולמשחק החי (TeamView.jsx) =====
// הכול במידות rem של במת המסך (120×67.5, ממורכזת), כמו ב-fireiceFx.js. הקבוצות: אש בימין, קרח בשמאל.
// הרכיבים כאן "טיפשים": מקבלים את מה להציג (בלי סימולציה ובלי snapshot), כדי ששני המסכים ייראו אותו דבר.

export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

// ---- הקבוצות ----
export const TEAM = {
  fire: { name: 'קבוצת האש', short: 'האש', ic: '🔥', seek: 'מחפשים חום' },
  ice: { name: 'קבוצת הקרח', short: 'הקרח', ic: '❄', seek: 'מחפשים קור' },
};
export const TEAM_TYPES = ['team_number', 'team_word'];
export const isTeamType = (t) => TEAM_TYPES.includes(t);
export const CONFETTI = {
  fire: ['#FFF1C9', '#FFD23F', '#FF9A1F', '#FF5A0A', '#F7F3EA'],
  ice: ['#FFFFFF', '#B8F1FF', '#3EC5FF', '#1A5CFF', '#F7F3EA'],
};

// ---- המשוב בטלפון: באש מחפשים חום, בקרח – קור ----
const LOS = [0.9, 0.7, 0.4, 0.15, 0];
const BANDS = { fire: ['רותח', 'חם', 'פושר', 'קר', 'קפוא'], ice: ['קפוא', 'קר', 'פושר', 'חם', 'רותח'] };
export const bandWord = (team, h) => BANDS[team === 'ice' ? 'ice' : 'fire'][Math.max(0, LOS.findIndex((lo) => (Number(h) || 0) >= lo))];
// צבע לפי המילה ששומעים (שפת הצבעים של המשחק: רותח = כתום, קפוא = כחול)
export const WORD_COLOR = { 'רותח': '#FF5A0A', 'חם': '#FF8A1F', 'פושר': '#F2C14E', 'קר': '#4FB3E8', 'קפוא': '#2F6FD6' };
export const HIT_COLOR = '#FFD23F';
// המגמה: בהדמיה מספר (1 / -1 / 0), מהשרת מילה אובייקטיבית (warmer = מתקרבים)
export function trendNum(trend) {
  if (trend == null) return null;
  if (typeof trend === 'number') return trend;
  return trend === 'warmer' ? 1 : trend === 'colder' ? -1 : 0;
}
// החץ = מה ששומעים: "התחממת" ▲ / "התקררת" ▼ (בקרח – מתקרבים זה "התקררת")
export function tempArrow(team, trend) {
  const t = trendNum(trend);
  if (t == null) return null;
  if (t === 0) return { a: '●', c: 'is-same' };
  const warmer = team === 'fire' ? t > 0 : t < 0;
  return warmer ? { a: '▲', c: 'is-warm' } : { a: '▼', c: 'is-cold' };
}
// רמת "החום" של הקבוצה לצורך ההודעות (מתחממת / רותחת)
export const bandLevel = (h) => ((Number(h) || 0) >= 0.9 ? 2 : (Number(h) || 0) >= 0.7 ? 1 : 0);
export const bandToast = (team, lvl) => (team === 'fire'
  ? (lvl === 2 ? '🔥 קבוצת האש רותחת!' : '🔥 קבוצת האש מתחממת')
  : (lvl === 2 ? '❄ קבוצת הקרח קפואה!' : '❄ קבוצת הקרח מתקררת'));
export const burnToast = (by, letter) => (by === 'fire' ? `🔥 האש שרפה את האות ${letter}` : `❄ הקרח ניפץ את האות ${letter}`);

// ---- מילים: אותיות סופיות נכתבות על האריח בצורתן הרגילה ----
const FINAL_TO_BASE = { 'ם': 'מ', 'ן': 'נ', 'ץ': 'צ', 'ף': 'פ', 'ך': 'כ' };
const BASE_TO_FINAL = { 'מ': 'ם', 'נ': 'ן', 'צ': 'ץ', 'פ': 'ף', 'כ': 'ך' };
export const baseOf = (ch) => FINAL_TO_BASE[ch] || String(ch).toUpperCase();   // אנגלית – אות גדולה (כמו על המקש)
// מילה באנגלית: המשבצות משמאל לימין (letters / tiles – מערך אותיות או טקסט)
export const isLatinText = (x) => /[A-Za-z]/.test(Array.isArray(x) ? x.join('') : String(x ?? ''));
export const withFinal = (letters) => letters.map((l, i) => (i === letters.length - 1 && BASE_TO_FINAL[l]) || l);

// ================= פריסה =================
// משבצות המספר הסודי (כמו בבום)
export const DIG = { w: 6.8, h: 8.2, gap: 0.7, y: 35.5 };
// משבצות המילה: האות הראשונה מימין (מילה באנגלית – משמאל: ltr)
export const SLOT = { w: 6, h: 7.4, pitch: 6.8, y: 31.9 };
export const slotPos = (i, L, ltr = false) => ({ x: 60 + (ltr ? i - (L - 1) / 2 : (L - 1) / 2 - i) * SLOT.pitch, y: SLOT.y });
export function tilePos(i) {
  const col = i % 3;
  const row = Math.floor(i / 3);
  return { x: GRID.x + (col - 1) * (GRID.tw + GRID.gap), y: GRID.y + (row - 1) * (GRID.th + GRID.gap) };
}
// לאן נוחתות היריות: המספר הסודי / לוח האותיות
export function targetFor(kind, digits = 4) {
  if (kind === 'word') return { x: GRID.x, y: GRID.y, hw: (3 * GRID.tw + 2 * GRID.gap) / 2, hh: (3 * GRID.th + 2 * GRID.gap) / 2 };
  const n = Math.max(1, digits);
  return { x: 60, y: DIG.y, hw: (n * DIG.w + (n - 1) * DIG.gap) / 2 + 0.4, hh: DIG.h / 2 };
}

// עמודת כל קבוצה: מתחת לראש העמודה (12.4–22) ועד תחתית המסך. הראשון בכל שורה – בצד החיצוני של המסך
const COL = { y0: 22.4, h: 44, w: 27.4, fireX: 91, iceX: 1.6 };
// עד 8 בקבוצה – כמו בהדמיה: שתי עמודות משנה, אייקונים גדולים עם שם ותגית
const AV_BY_ROWS = { 1: 7.4, 2: 7.4, 3: 6.4, 4: 4.2 };
// גודל ומיקום לכל שחקן לפי מספר השחקנים בקבוצה הגדולה (שתי הקבוצות באותו גודל):
// big ≤ 8 – גדולים עם שם · mid ≤ 20 – קטנים עם שם · dense – רשת צפופה בלי שמות (השם עולה רק בניחוש)
export function teamLayout(n) {
  const N = Math.max(1, n);
  if (N <= 8) {
    const rows = Math.ceil(N / 2);
    const av = AV_BY_ROWS[rows] ?? 6;
    const pitch = Math.min(av + 7.4, COL.h / rows);   // אייקון + שם + תגית + רווח, כולל סמל הקבוצה שבולט מעל האייקון שבשורה הבאה
    const y0 = COL.y0 + (COL.h - rows * pitch) / 2;
    return {
      tier: 'big', av, w: 12.4, cols: 2,
      pos(team, slot) {
        const outer = slot % 2 === 0;
        const x = team === 'fire' ? (outer ? 111.4 : 98.6) : (outer ? 8.6 : 21.4);
        return { x, y: y0 + av / 2 + Math.floor(slot / 2) * pitch, av };
      },
    };
  }
  const dense = N > 20;
  let best = null;
  for (let cols = dense ? 4 : 3; cols <= (dense ? 9 : 4); cols++) {
    const rows = Math.ceil(N / cols);
    const cw = COL.w / cols;
    const ch = COL.h / rows;
    // עם שם ותגית: האייקון + שתי שורות טקסט; בלי שמות – רק האייקון
    const av = dense ? Math.min(cw, ch) * 0.74 : Math.min(cw * 0.6, ch - 4.9);
    if (!best || av > best.av + 0.01) best = { cols, rows, cw, ch, av };
  }
  const { cols, rows, cw, ch, av } = best;
  const used = rows * ch;
  const y0 = COL.y0 + (COL.h - used) / 2;
  return {
    tier: dense ? 'dense' : 'mid', av, w: cw, cols,
    pos(team, slot) {
      const c = slot % cols;
      const r = Math.floor(slot / cols);
      const x = team === 'fire' ? COL.fireX + COL.w - (c + 0.5) * cw : COL.iceX + (c + 0.5) * cw;
      const y = dense ? y0 + (r + 0.5) * ch : y0 + r * ch + 0.5 + av / 2;
      return { x, y, av };
    },
  };
}
// היריה יוצאת מהצד של האייקון שפונה למרכז
export const shotFrom = (team, pos) => ({ x: pos.x + (team === 'fire' ? -1 : 1) * (pos.av / 2 + 0.3), y: pos.y });

// ================= רכיבים =================

// ---- הרצועה העליונה – כמו במשחק: סבב, סוג, התוצאה בין הקבוצות, ומי ניחש + טיימר ----
// dots: לכל סבב 'fire' | 'ice' | 'none' | 'cur' | null · count: { n, of } · ring: { live, sec, frac } | { done, timeout, label } | { idle } | null
export function FiTopBar({ roundNo, total, typeLabel, chip = 'אש נגד קרח', score, dots, note, count, ring, qLabel = 'סבב' }) {
  let ringEl = null;
  if (ring?.live) {
    ringEl = (
      <div className={`sx-ring fi-ring${ring.sec <= 5 ? ' is-urgent' : ''}`}>
        <svg viewBox="0 0 100 100" aria-hidden>
          <circle className="sx-ring-bg" cx="50" cy="50" r="44" />
          <circle className="sx-ring-fg" cx="50" cy="50" r="44" pathLength="1" style={{ strokeDashoffset: 1 - ring.frac }} />
        </svg>
        <b key={ring.sec}>{ring.sec}</b>
      </div>
    );
  } else if (ring?.done) {
    ringEl = <div className="sx-ring sx-ring-done is-rev"><span>{ring.icon}</span><small>{ring.label}</small></div>;
  } else if (ring?.idle != null) {
    ringEl = (
      <div className="sx-ring fi-ring">
        <svg viewBox="0 0 100 100" aria-hidden><circle className="sx-ring-bg" cx="50" cy="50" r="44" /><circle className="sx-ring-fg" cx="50" cy="50" r="44" pathLength="1" style={{ strokeDashoffset: 0 }} /></svg>
        <b>{ring.idle}</b>
      </div>
    );
  } else if (ring?.node) ringEl = ring.node;
  return (
    <header className="sx-top fi-top">
      <div className="sx-top-r">
        <div className="sx-qnum"><small>{qLabel}</small><b>{roundNo}</b>{total != null && <span>/ {total}</span>}</div>
        <div className="sx-chips">
          <span className="sx-chip sx-chip-type fi-chip">{chip}</span>
          {typeLabel && <span className="sx-chip">{typeLabel}</span>}
        </div>
        <OwnLogo className="is-top" />
      </div>
      <div className="sx-top-c">
        <div className="sx-funnel fi-tally">
          <div className="sx-funnel-l">
            <span className="fi-c-fire">🔥 האש</span>
            <b key={`f${score.fire}`} className="sx-bump fi-c-fire">{score.fire}</b>
            <span className="sx-funnel-sep">:</span>
            <b key={`i${score.ice}`} className="sx-bump fi-c-ice">{score.ice}</b>
            <span className="fi-c-ice">הקרח ❄</span>
          </div>
          {(dots?.length > 0 || note) && (
            <div className="sx-funnel-dots fi-dots">
              {(dots || []).map((d, i) => <i key={i} className={d ? `is-${d}` : ''} />)}
              {note && <em>{note}</em>}
            </div>
          )}
        </div>
      </div>
      <div className="sx-top-l">
        {count && (
          <div className="sx-count">
            <div className="sx-count-line"><span>ניחשו</span><b key={count.n} className="sx-bump">{count.n}</b><span>מתוך {count.of}</span></div>
            <div className="sx-count-bar"><i style={{ width: `${count.of ? (count.n / count.of) * 100 : 0}%` }} /></div>
          </div>
        )}
        {ringEl}
      </div>
    </header>
  );
}

// ---- ראש העמודה של כל קבוצה: שם, מה מחפשים, והניחוש הכי קרוב שלה (או שורת מידע, למשל כמה שחקנים) ----
// ניחוש קבוצתי (single – ניחוש אחד לשחקן): בזמן הסבב – progress: { n, of } ("ענו X מתוך Y", בלי חום);
// בסיום – avg: { avg, max } – ממוצע הנקודות של הקבוצה, על פס מהקרח אל האש
export function TeamPanel({ team, best = 0, n, info, progress, avg }) {
  const word = best > 0 ? bandWord(team, best) : null;
  return (
    <div className={`fi-team is-${team}`}>
      <div className="fi-team-h">
        <span aria-hidden>{TEAM[team].ic}</span>
        <b>{TEAM[team].name}</b>
        {n != null && <i className="fi-team-n" key={n}>{n}</i>}
        <em>{progress || avg ? 'ניחוש אחד' : TEAM[team].seek}</em>
      </div>
      {avg ? (
        <>
          <div className="fi-team-best">
            <span>ממוצע הקבוצה</span>
            <b key={avg.avg}><bdi>{Math.round(Number(avg.avg) || 0).toLocaleString('en-US')}</bdi></b>
          </div>
          <AvgBar avg={avg.avg} max={avg.max} />
        </>
      ) : progress ? (
        <>
          <div className="fi-team-best">
            <span>ענו</span>
            <b><bdi key={progress.n} className="sx-bump">{progress.n}</bdi> <small>מתוך {progress.of}</small></b>
          </div>
          <div className="fi-team-bar"><i style={{ width: `${progress.of ? Math.min(100, (progress.n / progress.of) * 100) : 0}%` }} /></div>
        </>
      ) : info != null ? (
        <div className="fi-team-best is-info"><span>{info}</span></div>
      ) : (
        <>
          <div className="fi-team-best">
            <span>הכי קרוב</span>
            {word
              ? <b><i style={{ '--c': WORD_COLOR[word] }}>{word}</i> · <bdi>{Math.floor(best * 100)}%</bdi></b>
              : <b className="is-none">—</b>}
          </div>
          <div className="fi-team-bar"><i style={{ width: `${best * 100}%` }} /></div>
        </>
      )}
    </div>
  );
}

// ממוצע הקבוצה על פס "מהקרח אל האש" (0 – קפוא בשמאל, max – בוער בימין)
export function AvgBar({ avg, max = 1000, big = false }) {
  const p = clamp((Number(avg) || 0) / Math.max(1, Number(max) || 1000), 0, 1);
  return <div className={`fi-avgbar${big ? ' is-big' : ''}`} aria-hidden><i style={{ '--p': `${(p * 100).toFixed(1)}%` }} /></div>;
}

// ---- שחקן בעמודת הקבוצה: אייקון, שם, ומה שהוא שמע בטלפון בניחוש האחרון ----
// last: { heat, trend, exact, at } · burst – הניחוש עכשיו נכנס · guess – הניחוש עצמו (רק בהדמיה) ·
// waiting – "ממתין…" · tier: big / mid / dense (בצפוף: בלי שם ותגית; pop – בועה קצרה עם השם בזמן ניחוש)
// note – תגית מוכנה במקום מילת החום (ניחוש קבוצתי: "✓ ניחש" בזמן הסבב, האחוז והנקודות בסיום)
export function FiPlayer({ p, team, pos, w, tier = 'big', last, burst, guess, waiting, star, lost, cls = '', style, pop, note }) {
  const word = last ? (last.exact ? 'פגיעה!' : bandWord(team, last.heat)) : null;
  const color = last ? (last.exact ? HIT_COLOR : WORD_COLOR[word]) : null;
  const arrow = last && !last.exact ? tempArrow(team, last.trend) : null;
  const named = tier !== 'dense';
  return (
    <div
      className={`fi-pl is-${team} fi-t-${tier}${star ? ' is-star' : ''}${lost ? ' is-lost' : ''}${last && !named ? ' has-band' : ''} ${cls}`}
      style={{ left: `${pos.x}rem`, top: `${pos.y}rem`, '--av': `${pos.av}rem`, '--w': `${w ?? 12.4}rem`, '--c': color || undefined, ...style }}
    >
      <span className="fi-pl-av">
        <Avatar avatar={p.avatar || {}} name={p.name} className="sx-av" size={80} />
        <TeamBadge team={team} />
        {burst && last && <span key={`b${last.at}`} className="sx-burst" style={{ '--c': color }} />}
        {star && <span className="fi-crown" aria-hidden>👑</span>}
        {!named && arrow && <span key={`a${last.at}`} className={`fi-pl-arrow ${arrow.c}`} aria-hidden>{arrow.a}</span>}
      </span>
      {named && <FitText className="sx-ft-name" min={0.7} variants={nameVariants(p.name)} fitKey={w} />}
      {named && (note != null ? note : last ? (
        <span key={`t${last.at}`} className={`sx-ft-tag fi-tag${last.exact ? ' is-fire' : ''}`} style={{ '--c': color }}>
          <b>{word}</b>
          {arrow && <small className={arrow.c}>{arrow.a}</small>}
          {guess != null && !last.exact && <em dir="ltr">{guess}</em>}
        </span>
      ) : waiting ? <span className="sx-ft-tag is-none fi-tag">ממתין…</span> : null)}
      {pop && last && (
        <span key={`p${last.at}`} className="fi-pop" style={{ '--c': color }}>
          <b>{nameVariants(p.name).slice(-2)[0]}</b>
          <span>{word}{arrow && <small className={arrow.c}> {arrow.a}</small>}</span>
        </span>
      )}
    </div>
  );
}

// ---- מה קורה עכשיו (מתחת לשאלה): "מקישים עכשיו", הודעה קצרה, או מי לקח את הסבב ----
export function FiCaption({ tone, big, live, children }) {
  return (
    <div className={`fi-cap${live ? ' sx-keyhint is-live' : ''}${big ? ' is-big' : ''}${tone ? ` is-${tone}` : ''}`}>
      {live && <i aria-hidden />}
      {children}
    </div>
  );
}
// "מקישים עכשיו": מספר – בטווח (אם יש) ואחריו סולמית; מילה – כמה ספרות לפי סדר האותיות. single – ניחוש אחד לשחקן
export function keysHint(kind, { min, max, length, single } = {}) {
  const once = single ? <> · <b className="fi-once">ניחוש אחד</b></> : null;
  if (kind === 'word') return <>{length} ספרות – לפי סדר האותיות{once}</>;
  if (min != null && max != null) return <>מספר בין {min} ל-{max} ואחריו <b>#</b>{once}</>;
  return <>מספר ואחריו <b>#</b>{once}</>;
}
// ניחוש קבוצתי: מי לקחה את הסבב (לפי הממוצע)
export function singleCaption(res) {
  const end = res.timeout ? '⏱ נגמר הזמן · ' : '✓ כולם ניחשו · ';
  if (!res.team) return <>{end}🔥 <b>תיקו</b> – אותו ממוצע ❄</>;
  return <>{end}{TEAM[res.team].ic} <b>{TEAM[res.team].name}</b> – הממוצע הגבוה יותר!</>;
}
// הסבב הוכרע: פגיעה / נגמר הזמן
export function hitCaption(res, name) {
  if (!res.team) return <>⏱ נגמר הזמן – אף אחד לא ניחש</>;
  return res.timeout
    ? <>⏱ נגמר הזמן – <b>{TEAM[res.team].name}</b> הייתה הכי קרובה</>
    : <>{TEAM[res.team].ic} <b>{name}</b> פגע בול! {TEAM[res.team].name} לוקחת את הסבב</>;
}

// ---- סבב מספר: המספר הסודי (כמו בבום) ופיד הניחושים האחרונים ----
// feed: [{ key, team, p, heat, trend, exact, g? }] – מהחדש לישן
export function NumberCenter({ digits, answer, unit, feed }) {
  const n = answer != null ? String(answer).length : digits;
  const chars = answer != null ? String(answer).split('') : Array.from({ length: n }, () => null);
  const reveal = answer != null;
  return (
    <>
      <div className="fi-secret">
        <small>המספר הסודי · {n} ספרות{unit ? ` · ${unit}` : ''}</small>
        <div className={`sx-secret-d${n > 6 ? ' is-long' : ''}`} dir="ltr">
          {chars.map((d, i) => (
            <span key={`${reveal ? d : 'q'}${i}`} className={reveal ? 'is-on' : 'is-q'} style={{ '--i': i }}>{reveal ? d : '?'}</span>
          ))}
        </div>
      </div>
      {feed && <div className="fi-feed">
        {feed.map((e) => {
          const word = e.exact ? 'פגיעה!' : bandWord(e.team, e.heat);
          const arrow = e.exact ? null : tempArrow(e.team, e.trend);
          const p = e.p || { name: '', avatar: {} };
          return (
            <div key={e.key} className={`sx-feed-row fi-feed-row is-${e.team}`} style={{ '--c': e.exact ? HIT_COLOR : WORD_COLOR[word] }}>
              <span className="fi-feed-ic" aria-hidden>{TEAM[e.team].ic}</span>
              <span className="sx-feed-av"><Avatar avatar={p.avatar || {}} name={p.name} className="sx-av" size={48} /></span>
              <FitText className="sx-feed-name" min={0.6} variants={nameVariants(p.name)} />
              {e.g != null && <b dir="ltr">{e.g}</b>}
              <span className="sx-feed-band">{word}</span>
              <span className={`sx-feed-tr ${arrow?.c || ''}`}>{arrow?.a}</span>
            </div>
          );
        })}
        {!feed.length && <div className="sx-feed-empty">ממתינים לניחוש הראשון…</div>}
      </div>}
    </>
  );
}

// ---- סבב מילה: משבצות המילה + 9 אותיות בסידור מקשי הטלפון (כמו בשדה מוקשים) ----
// letters – האותיות כפי שמוצגות במשבצות (עם סופית); ans – אינדקס האריח לכל אות (ידוע רק בסוף);
// done – הסבב הוכרע; reveal – לחשוף את המילה (האותיות עפות מהלוח למשבצות); delay – מתי מתחילה החשיפה (שניות)
export function WordBoard({ tiles, removed = {}, length, letters, ans, done, reveal, delay = 0.9 }) {
  const L = length;
  const ltr = isLatinText(letters || tiles || '');   // מילה באנגלית – משמאל לימין
  return (
    <>
      {Array.from({ length: L }, (_, i) => {
        const s = slotPos(i, L, ltr);
        return <span key={`s${i}`} className="fi-slot" style={{ left: `${s.x}rem`, top: `${s.y}rem`, '--i': i }}>?</span>;
      })}
      {tiles && (
        <div className="fi-board">
          {tiles.map((t, i) => {
            const rm = removed[i];
            const used = done && reveal && ans?.includes(i);
            return (
              <div key={i} className={`fi-tile${rm ? ` is-out is-${rm.by}` : ''}${used ? ' is-used' : ''}`} style={{ '--i': i }}>
                <span className="fi-key">{i + 1}</span>
                <span className="fi-tile-l">{t}</span>
                {rm && <span className="fi-tile-x" aria-hidden>{rm.by === 'fire' ? '🔥' : '❄'}</span>}
                {rm?.by === 'ice' && <span className="fi-shards" aria-hidden>{Array.from({ length: 12 }, (_, j) => <i key={j} style={{ '--a': `${j * 30 + 8}deg` }} />)}</span>}
              </div>
            );
          })}
        </div>
      )}
      {done && reveal && letters && ans && letters.map((l, i) => {
        const from = tilePos(ans[i] ?? 4);
        const to = slotPos(i, L, ltr);
        return (
          <span
            key={`f${i}`}
            className="fi-fly"
            style={{ '--x0': `${from.x}rem`, '--y0': `${from.y}rem`, left: `${to.x}rem`, top: `${to.y}rem`, animationDelay: `${delay + i * 0.2}s` }}
          >
            {l}
          </span>
        );
      })}
    </>
  );
}

// ---- כרטיס הסבב: השאלה (או הרמז) ואיך מקישים ----
// מתחתיו, בתחתית המסך – גלולת הטיימר (PreDock); שאלה ארוכה מוקטנת עד שהכרטיס נכנס מעליה (בלי חיתוך)
export function RoundCard({ kicker, qid, text, rules, footer }) {
  const frameRef = useRef(null);
  const bodyRef = useRef(null);
  useAutoFit(frameRef, bodyRef);
  return (
    <div className="fi-intro fi-round" ref={frameRef}>
      <div className="fi-round-body" ref={bodyRef}>
        <div className="sx-intro-kicker">{kicker}</div>
        <QuestionText q={{ id: qid, text }} />
        <ul className="fi-rules">
          {rules.map((r, i) => <li key={i} style={{ '--i': i }}>{r}</li>)}
        </ul>
        {footer}
      </div>
    </div>
  );
}
// השורות של כרטיס הסבב
export function roundRules(kind, { min, max, length, burnSec, single } = {}) {
  // ניחוש קבוצתי: כל שחקן מנחש פעם אחת, ציון הקבוצה = ממוצע הנקודות של חבריה
  if (single) {
    return [
      kind === 'number'
        ? (min != null && max != null
          ? <>כל שחקן מקיש <b>פעם אחת</b> מספר בין <b>{min}</b> ל-<b>{max}</b> ואחריו סולמית</>
          : <>כל שחקן מקיש <b>פעם אחת</b> מספר ואחריו סולמית</>)
        : <>לכל מקש <b>אות אחת</b> · כל שחקן מקיש <b>פעם אחת</b> {length} ספרות לפי סדר האותיות</>,
      <>ציון הקבוצה = <b>ממוצע הנקודות</b> של כל חבריה (מי שלא ניחש – 0)</>,
      <>הקבוצה עם <b>הממוצע הגבוה</b> לוקחת את הסבב</>,
    ];
  }
  const out = kind === 'number'
    ? [
      min != null && max != null
        ? <>מקישים מספר בין <b>{min}</b> ל-<b>{max}</b> ואחריו סולמית – <b>שוב ושוב</b></>
        : <>מקישים מספר ואחריו סולמית – <b>שוב ושוב</b></>,
      <>אחרי כל ניחוש שומעים בטלפון <b>כמה קרוב</b></>,
    ]
    : [
      <>לכל מקש <b>אות אחת</b> · מקישים <b>{length} ספרות</b> לפי סדר האותיות</>,
      ...(burnSec > 0 ? [<>כל {burnSec} שניות הקבוצה המובילה <b>מעלימה אות מיותרת</b></>] : []),
    ];
  out.push(<>מי שפוגע בדיוק – <b>לוקח את הסבב</b> לקבוצה</>);
  return out;
}

// המנצחת בערב הקבוצתי: לפי הנקודות (מהשרת – teams.winner); משחק ישן בלי השדה – לפי הסבבים
export const teamWinner = (teams) => (teams?.winner !== undefined ? teams.winner
  : !teams?.score ? null : teams.score.fire > teams.score.ice ? 'fire' : teams.score.ice > teams.score.fire ? 'ice' : null);
const fmtPts = (n) => Math.round(Number(n) || 0).toLocaleString('he-IL');

// סבבים + נקודות, ומשפט עידוד כשהקבוצה שלקחה יותר סבבים אינה זו שצברה יותר נקודות
export function FiTotals({ teams, done = true }) {
  if (!teams) return null;
  const pts = teams.points;
  const hasPts = pts && (pts.fire || pts.ice);
  const win = teamWinner(teams);
  const rl = teams.rounds_lead;
  return (
    <div className="fi-totals">
      <div className="fi-totals-row">
        {hasPts && <span className="fi-totals-pts"><small>נקודות</small><b className="is-fire">🔥 {fmtPts(pts.fire)}</b><i>:</i><b className="is-ice">{fmtPts(pts.ice)} ❄</b></span>}
        <span className="fi-totals-rounds"><small>סבבים</small><b className="is-fire">{teams.score?.fire ?? 0}</b><i>:</i><b className="is-ice">{teams.score?.ice ?? 0}</b></span>
      </div>
      {hasPts && rl && win && rl !== win && (
        <p className="fi-totals-cheer">
          {TEAM[rl].ic} כל הכבוד ל{TEAM[rl].name} – לקחה יותר סבבים! אבל {TEAM[win].ic} {TEAM[win].name} צברה יותר נקודות,
          ולכן היא {done ? 'המנצחת בפועל' : 'מובילה בפועל'}.
        </p>
      )}
    </div>
  );
}

export function FiScore({ score }) {
  return (
    <div className="fi-score">
      <span className="is-fire">🔥 {score.fire}</span><i>:</i><span className="is-ice">{score.ice} ❄</span>
    </div>
  );
}

// ---- תוצאת הסבב: מסך מלא. team – מי לקחה (null: אף אחד לא ניחש) ----
// answer: { label, chars, dir } · person: { p, line } · extra – שורה נוספת (נקודות)
export function FiResult({ team, kicker, answer, person, extra, score }) {
  return (
    <div className={`fi-result is-${team || 'none'}`}>
      <RealBack kind={team || 'ice'} />
      <div className="fi-rays" aria-hidden />
      {team === 'ice' && <div className="fi-frostwall" aria-hidden />}
      <div className="sx-intro-kicker">{kicker}</div>
      <h2 className="fi-result-title">{team ? <>{TEAM[team].ic} {TEAM[team].name} לוקחת את הסבב!</> : <>אף קבוצה לא לקחה את הסבב</>}</h2>
      {answer && (
        <div className="fi-answer">
          <small>{answer.label}</small>
          <div className={`sx-secret-d${answer.chars.length > 6 ? ' is-long' : ''}`} dir={answer.dir}>
            {answer.chars.map((d, i) => <span key={i} className="is-on" style={{ '--i': i }}>{d}</span>)}
          </div>
        </div>
      )}
      {person?.p && (
        <div className="fi-result-p">
          <span className="fi-result-av"><Avatar avatar={person.p.avatar || {}} name={person.p.name} className="sx-av" size={120} /></span>
          <span className="fi-result-who">
            <b>{person.p.name}</b>
            <span>{person.line}</span>
          </span>
        </div>
      )}
      {extra && <div className="fi-result-extra">{extra}</div>}
      <FiScore score={score} />
    </div>
  );
}

// ---- הניצחון בערב הקבוצתי: הקבוצה וחבריה (team=null – תיקו) ----
// teams – כשיש: סבבים + נקודות (FiTotals) במקום מאזן הסבבים בלבד
export function FiFinal({ team, kicker, score, members = [], hint, teams = null }) {
  const n = members.length;
  const size = n > 24 ? 'is-many' : n > 10 ? 'is-some' : '';
  return (
    <div className={`fi-result fi-final is-${team || 'tie'}`}>
      <RealBack kind={team || 'tie'} />
      <div className="fi-rays" aria-hidden />
      {team === 'ice' && <div className="fi-frostwall" aria-hidden />}
      <div className="sx-intro-kicker">{kicker}</div>
      <h2 className="fi-result-title">{team ? <>{TEAM[team].ic} {TEAM[team].name} ניצחה!</> : <>🔥 תיקו! ❄</>}</h2>
      {teams ? <FiTotals teams={teams} /> : <FiScore score={score} />}
      {team && n > 0 && (
        <div className={`fi-final-row ${size}`}>
          {members.map((p, k) => (
            <span key={p.id} className="fi-final-p" style={{ '--k': n > 24 ? k * 0.25 : k }}>
              <Avatar avatar={p.avatar || {}} name={p.name} className="sx-av" size={90} />
              {n <= 24 && <FitText as="b" min={0.7} variants={nameVariants(p.name)} />}
            </span>
          ))}
        </div>
      )}
      {!team && <p className="fi-final-tie">{teams?.points ? 'שתי הקבוצות סיימו באותו ניקוד ובאותו מספר סבבים' : 'שתי הקבוצות לקחו אותו מספר סבבים'}</p>}
      {hint && <p className="fi-final-hint">{hint}</p>}
    </div>
  );
}

// ---- פרק קבוצתי (docs/SPEC-modes.md §9): רצועה קטנה מעל שאלה רגילה – תוצאת הקבוצות, ובחשיפה – הממוצע של כל קבוצה בשאלה ----
export function TeamChapterStrip({ state }) {
  const teams = state.teams;
  if (!teams) return null;
  const pts = teams.points;
  const round = state.stage === 'revealed' ? (teams.rounds || []).find((r) => r.index === state.index) : null;
  return (
    <div className={`fi-chstrip ${round ? `is-${round.team || 'tie'}` : ''}`} role="status">
      <span className="fi-chstrip-k">🔥❄ פרק קבוצתי</span>
      <FiScore score={teams.score} />
      {pts && (pts.fire || pts.ice) ? <span className="fi-chstrip-p">נקודות: <b className="is-fire">{fmtPts(pts.fire)}</b> : <b className="is-ice">{fmtPts(pts.ice)}</b></span> : null}
      {round && round.avg && (
        <span className="fi-chstrip-r">
          ממוצע בשאלה: <b className="is-fire">🔥 {round.avg.fire}</b> · <b className="is-ice">❄ {round.avg.ice}</b>
          {' → '}{round.team ? <b>{TEAM[round.team].ic} {TEAM[round.team].name} לוקחת את הסבב</b> : <b>תיקו</b>}
        </span>
      )}
    </div>
  );
}
