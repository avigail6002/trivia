import { useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react';
import Avatar from '../components/Avatar.jsx';
import { sound } from './sound.js';
import { confetti, disposeConfetti } from './confetti.js';
import { Embers, QuestionText, ThermalEdges } from './parts.jsx';
import { FireIceFX, GRID } from './fireiceFx.js';
import '../styles/screen.css';
import '../styles/fireice.css';

// ===== הדמיה: "אש נגד קרח" – בום קבוצתי =====
// /screen/demo-fireice       – משחק מלא: סבב מספר, סבב מילה, ואם צריך – סבב מספר מכריע.
// /screen/demo-fireice-word  – סבבי מילה בלבד.
// עצמאית לגמרי, בלי שרת ובלי ניהול: שחקנים מדומים "מקישים" בעצמם, כדי לראות איך זה נראה ומרגיש.
// העיצוב בנוי מהרכיבים של מסך המשחק: הרצועה העליונה, תיבת השאלה, משבצות המספר הסודי (כמו בבום),
// תגיות השם והחום של השחקנים, פיד הניחושים, לוח 3×3 (כמו בשדה מוקשים) והאש והקרח בפינות.
//
// החוקים:
// · האולם מתחלק לשתי קבוצות, לסירוגין לפי סדר ההצטרפות: אש (ימין) וקרח (שמאל).
// · כל סבב = שאלה אחת. כל שחקן מנחש שוב ושוב ושומע בטלפון כמה הוא קרוב.
//   באש: מתקרבים = "רותח, התחממת". בקרח המשוב הפוך: מתקרבים = "קפוא, התקררת".
// · סבב מספר: החום = 1 − |ניחוש − אמת| ÷ אמת (כמו בבום).
// · סבב מילה: 9 אותיות על המסך, אות אחת לכל מקש (בסידור של הטלפון). מקישים את הספרות לפי סדר האותיות.
//   החום = (אות במקום + חצי על אות שבמילה אבל לא במקומה) ÷ אורך המילה.
//   כל 13 שניות הקבוצה המובילה "מעלימה" אות מיותרת: האש שורפת, הקרח מנפץ.
// · פגיעה מדויקת לוקחת את הסבב. אחרי 90 שניות בלי פגיעה – הקבוצה עם הניחוש הקרוב ביותר.
// · הראשונה שמנצחת בשני סבבים לוקחת את המשחק.
// על המסך האמיתי לא מוצגים הניחושים עצמם – רק מה שהשחקן שומע (רותח / קר...). בהדמיה אפשר להציג אותם (T).

const INTRO_MS = 9500;
const CARD_MS = 5200;
const ROUND_MS = 90000;
const HIT_MS = 3400;
const RESULT_MS = 7500;
const REMOVE_FIRST = 15000;
const REMOVE_EVERY = 13000;
const WINS = 2;

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

// ---- שחקנים: מצטרפים לסירוגין – זוגי לאש, אי-זוגי לקרח ----
const PEOPLE = [
  ['משה', '🦁', '#F6B042'], ['יעקב', '📚', '#4FB3E8'], ['אברהם', '🎻', '#8E44AD'], ['דוד', '🌟', '#F2C14E'],
  ['נחום', '🍎', '#3D6B4F'], ['שמואל', '🐎', '#B8955A'], ['חיים', '🌳', '#27AE60'], ['יצחק', '🦅', '#2C3E50'],
  ['מנחם', '🍇', '#7A1F2B'], ['שלמה', '⛵', '#2980B9'], ['אליהו', '🔔', '#D35400'], ['יוסף', '🐟', '#16A085'],
  ['בנימין', '🌙', '#26395A'], ['אהרן', '🎯', '#C0392B'], ['מרדכי', '🏔️', '#5D6D7E'], ['ישראל', '🕊️', '#1B2A41'],
];
function makePlayers(perTeam) {
  return PEOPLE.slice(0, perTeam * 2).map(([name, e, color], i) => ({
    id: i + 1, name, avatar: { url: null, text: e, color }, team: i % 2 === 0 ? 'fire' : 'ice', slot: Math.floor(i / 2), join: i,
  }));
}

// ---- פריסה (rem של הבמה 120×67.5) ----
// עמודת כל קבוצה: שתי עמודות משנה; הראשון בכל שורה – בצד החיצוני של המסך
const AV_FOR = { 4: 7.4, 6: 6.4, 8: 4.8 };
function posOf(p, perTeam) {
  const av = AV_FOR[perTeam] ?? 6;
  const pitch = av + 6;   // אייקון + שם + תגית + רווח
  const rows = Math.ceil(perTeam / 2);
  const y0 = 22.4 + (44 - rows * pitch) / 2;   // מתחת לראש העמודה ועד תחתית המסך
  const outer = p.slot % 2 === 0;
  const x = p.team === 'fire' ? (outer ? 111.4 : 98.6) : (outer ? 8.6 : 21.4);
  return { x, y: y0 + av / 2 + Math.floor(p.slot / 2) * pitch, av };
}
// היריה יוצאת מהצד של האייקון שפונה למרכז
function shotFrom(p, perTeam) {
  const { x, y, av } = posOf(p, perTeam);
  return { x: x + (p.team === 'fire' ? -1 : 1) * (av / 2 + 0.3), y };
}
// משבצות המספר הסודי (כמו בבום)
const DIG = { w: 6.8, h: 8.2, gap: 0.7, y: 35.5 };
// משבצות המילה: האות הראשונה מימין
const SLOT = { w: 6, h: 7.4, pitch: 6.8, y: 31.9 };
const slotPos = (i, L) => ({ x: 60 + ((L - 1) / 2 - i) * SLOT.pitch, y: SLOT.y });
function tilePos(i) {
  const col = i % 3;
  const row = Math.floor(i / 3);
  return { x: GRID.x + (col - 1) * (GRID.tw + GRID.gap), y: GRID.y + (row - 1) * (GRID.th + GRID.gap) };
}
// לאן נוחתות היריות: המספר הסודי / לוח האותיות
function targetFor(def) {
  if (def.kind === 'word') return { x: GRID.x, y: GRID.y, hw: (3 * GRID.tw + 2 * GRID.gap) / 2, hh: (3 * GRID.th + 2 * GRID.gap) / 2 };
  const n = String(def.ans).length;
  return { x: 60, y: DIG.y, hw: (n * DIG.w + (n - 1) * DIG.gap) / 2 + 0.4, hh: DIG.h / 2 };
}

// ---- השאלות של ההדגמה ----
const NUMBER_QS = [
  { q: 'כמה שנים חי מתושלח?', ans: 969, min: 1, max: 1000 },
  { q: 'כמה אמות היה אורכה של תיבת נח?', ans: 300, min: 1, max: 1000 },
  { q: 'כמה שנים חי יעקב אבינו?', ans: 147, min: 1, max: 500 },
];
const WORD_QS = [
  { word: 'גחלת', clue: 'נשארת לוחשת אחרי שהאש כבתה', decoys: 'שרמקנ' },
  { word: 'מדחום', clue: 'מודד כמה חם וכמה קר', decoys: 'שלתנק' },
  { word: 'כפור', clue: 'שכבה לבנה ודקה על החלון בבוקר קר', decoys: 'גתלשמ' },
];
function roundsFor(content) {
  if (content === 'number') return NUMBER_QS.map((q) => ({ kind: 'number', ...q }));
  if (content === 'word') return WORD_QS.map((q) => ({ kind: 'word', ...q }));
  return [{ kind: 'number', ...NUMBER_QS[0] }, { kind: 'word', ...WORD_QS[0] }, { kind: 'number', ...NUMBER_QS[1] }];
}

// ---- מילים: אותיות סופיות נכתבות על האריח בצורתן הרגילה ----
const FINAL_TO_BASE = { 'ם': 'מ', 'ן': 'נ', 'ץ': 'צ', 'ף': 'פ', 'ך': 'כ' };
const BASE_TO_FINAL = { 'מ': 'ם', 'נ': 'ן', 'צ': 'ץ', 'פ': 'ף', 'כ': 'ך' };
const baseOf = (ch) => FINAL_TO_BASE[ch] || ch;
const withFinal = (letters) => letters.map((l, i) => (i === letters.length - 1 && BASE_TO_FINAL[l]) || l);
function buildWord(def) {
  const letters = [...def.word].map(baseOf);
  const uniq = [...new Set(letters)];
  const tiles = shuffle([...uniq, ...[...def.decoys].slice(0, 9 - uniq.length)]);
  return {
    tiles,
    letters,
    ans: letters.map((l) => tiles.indexOf(l)),
    decoyIdx: tiles.map((_, i) => i).filter((i) => !uniq.includes(tiles[i])),
  };
}
function wordHeat(g, ans) {
  let exact = 0;
  const left = {};
  const rest = [];
  ans.forEach((a, i) => { if (g[i] === a) exact++; else { left[a] = (left[a] || 0) + 1; rest.push(g[i]); } });
  let mis = 0;
  for (const x of rest) if (left[x] > 0) { mis++; left[x]--; }
  return (exact + 0.5 * mis) / ans.length;
}

// ---- המשוב בטלפון: באש מחפשים חום, בקרח – קור ----
const LOS = [0.9, 0.7, 0.4, 0.15, 0];
const BANDS = { fire: ['רותח', 'חם', 'פושר', 'קר', 'קפוא'], ice: ['קפוא', 'קר', 'פושר', 'חם', 'רותח'] };
const bandWord = (team, h) => BANDS[team][LOS.findIndex((lo) => h >= lo)];
// צבע לפי המילה ששומעים (שפת הצבעים של המשחק: רותח = כתום, קפוא = כחול)
const WORD_COLOR = { 'רותח': '#FF5A0A', 'חם': '#FF8A1F', 'פושר': '#F2C14E', 'קר': '#4FB3E8', 'קפוא': '#2F6FD6' };
const HIT_COLOR = '#FFD23F';
// החץ = מה ששומעים: "התחממת" ▲ / "התקררת" ▼ (בקרח – התקררת זה טוב)
function tempArrow(team, trend) {
  if (trend == null) return null;
  if (trend === 0) return { a: '●', c: 'is-same' };
  const warmer = team === 'fire' ? trend > 0 : trend < 0;
  return warmer ? { a: '▲', c: 'is-warm' } : { a: '▼', c: 'is-cold' };
}
const TEAM = {
  fire: { name: 'קבוצת האש', short: 'האש', ic: '🔥', seek: 'מחפשים חום' },
  ice: { name: 'קבוצת הקרח', short: 'הקרח', ic: '❄', seek: 'מחפשים קור' },
};
const CONFETTI = {
  fire: ['#FFF1C9', '#FFD23F', '#FF9A1F', '#FF5A0A', '#F7F3EA'],
  ice: ['#FFFFFF', '#B8F1FF', '#3EC5FF', '#1A5CFF', '#F7F3EA'],
};

// ================= הסימולציה =================
let simUid = 0;
function initSim(cfg, v) {
  return {
    uid: ++simUid, cfg, players: makePlayers(cfg.perTeam), rounds: roundsFor(cfg.content),
    phase: 'intro', phaseAt: v, roundIdx: 0, round: null, score: { fire: 0, ice: 0 }, won: [], toast: null,
  };
}

function startRound(sim) {
  const def = sim.rounds[sim.roundIdx];
  const mode = sim.cfg.winMode;
  const favored = mode === 'fire' || mode === 'ice' ? mode : Math.random() < 0.5 ? 'fire' : 'ice';
  const timeout = mode === 'timeout';
  const r = {
    def, kind: def.kind, favored, timeout,
    hitter: timeout ? null : pick(sim.players.filter((p) => p.team === favored)).id,
    start: 0, endAt: 0, hitAt: 0,
    best: { fire: 0, ice: 0 }, bestPid: { fire: null, ice: null }, bestG: { fire: null, ice: null }, bestAt: { fire: Infinity, ice: Infinity },
    bands: { fire: 0, ice: 0 },
    last: {}, log: [], seq: 0, nextAt: {}, bot: {}, removed: {}, nextRemoveAt: 0, result: null,
  };
  if (def.kind === 'word') Object.assign(r, buildWord(def));
  for (const p of sim.players) r.bot[p.id] = { e0: rnd(0.12, 0.85), sign: Math.random() < 0.5 ? -1 : 1, base: rnd(0.05, 0.4) };
  sim.round = r;
}

function beginPlay(sim, v) {
  const r = sim.round;
  r.start = v;
  r.endAt = v + ROUND_MS;
  const hitIn = sim.cfg.hitIn || (r.kind === 'word' ? rnd(46, 62) : rnd(32, 50));
  r.hitAt = r.timeout ? r.endAt + 1 : v + hitIn * 1000;
  r.nextRemoveAt = v + REMOVE_FIRST;
  for (const p of sim.players) r.nextAt[p.id] = v + rnd(1200, 5200);
}

// הקבוצה המועדפת מתחילה קצת מאחור ותופסת את ההובלה בהמשך – כדי שיהיה מהפך
function teamFactor(r, team, prog) {
  const lead = team === r.favored;
  return prog < 0.45 ? (lead ? 1.25 : 0.85) : (lead ? 0.72 : 1.08);
}

function numGuess(r, p, v) {
  const { ans, min, max } = r.def;
  const st = r.bot[p.id];
  const prog = clamp((v - r.start) / (r.hitAt - r.start), 0, 1);
  let e = st.e0 * (1 - prog) ** 1.35 * rnd(0.5, 1.4) * teamFactor(r, p.team, prog);
  e = Math.max(e, rnd(0.002, 0.014));
  const dist = Math.max(1, Math.round(e * ans));
  if (Math.random() < 0.3) st.sign *= -1;
  let g = ans + st.sign * dist;
  if (g < min || g > max) g = ans - st.sign * dist;
  g = clamp(g, min, max);
  if (g === ans) g += g < max ? 1 : -1;
  return g;
}

function wordGuess(r, p, v) {
  const st = r.bot[p.id];
  const L = r.ans.length;
  const prog = clamp((v - r.start) / (r.hitAt - r.start), 0, 1);
  const tf = 1 / teamFactor(r, p.team, prog);
  const ht = clamp(st.base + (0.9 - st.base) * prog ** 0.9 * tf + rnd(-0.14, 0.12), 0, 0.9);
  const total = ht * L;
  const k = Math.min(L - 1, Math.floor(total));
  const m = Math.round((total - k) * 2);
  const pos = shuffle([...Array(L).keys()]);
  const rest = pos.slice(k);
  const g = Array(L);
  pos.slice(0, k).forEach((i) => { g[i] = r.ans[i]; });
  const decoys = r.decoyIdx.filter((i) => !r.removed[i]);
  rest.forEach((i, j) => {
    const cand = r.ans[rest[(j + 1) % rest.length]];
    if (j < m && cand !== r.ans[i]) g[i] = cand;
    else if (decoys.length) g[i] = pick(decoys);
    else g[i] = pick([...new Set(r.ans)].filter((t) => t !== r.ans[i]));
  });
  return g;
}

const guessText = (r, g) => (r.kind === 'number' ? String(g) : withFinal(g.map((i) => r.tiles[i])).join(''));

function doGuess(sim, p, v, ev) {
  const r = sim.round;
  const exactNow = !r.timeout && p.id === r.hitter && v >= r.hitAt;
  let g;
  let heat;
  if (r.kind === 'number') {
    g = exactNow ? r.def.ans : numGuess(r, p, v);
    heat = Math.max(0, 1 - Math.abs(g - r.def.ans) / r.def.ans);
  } else {
    g = exactNow ? r.ans.slice() : wordGuess(r, p, v);
    heat = wordHeat(g, r.ans);
  }
  const exact = heat >= 0.99999;
  const prev = r.last[p.id];
  const trend = !prev ? null : heat > prev.heat + 1e-9 ? 1 : heat < prev.heat - 1e-9 ? -1 : 0;
  r.last[p.id] = { g, heat, trend, at: v, exact };
  r.log.push({ pid: p.id, team: p.team, g, heat, trend, exact, seq: ++r.seq });
  if (r.log.length > 12) r.log.shift();
  if (heat > r.best[p.team]) { r.best[p.team] = heat; r.bestPid[p.team] = p.id; r.bestG[p.team] = g; r.bestAt[p.team] = v; }
  ev.push({ k: 'guess', pid: p.id, team: p.team, heat, exact });
  const lvl = heat >= 0.9 ? 2 : heat >= 0.7 ? 1 : 0;
  if (!exact && lvl > r.bands[p.team]) {
    r.bands[p.team] = lvl;
    ev.push({ k: 'band', team: p.team, lvl });
    const text = p.team === 'fire' ? (lvl === 2 ? '🔥 קבוצת האש רותחת!' : '🔥 קבוצת האש מתחממת') : (lvl === 2 ? '❄ קבוצת הקרח קפואה!' : '❄ קבוצת הקרח מתקררת');
    sim.toast = { text, team: p.team, at: v };
  }
  return exact;
}

function stepSim(sim, v) {
  const ev = [];
  const go = (phase) => { sim.phase = phase; sim.phaseAt = v; ev.push({ k: 'phase', phase }); };
  const el = v - sim.phaseAt;
  const r = sim.round;
  switch (sim.phase) {
    case 'intro':
      if (el >= INTRO_MS) { startRound(sim); go('card'); }
      break;
    case 'card':
      if (el >= CARD_MS) { beginPlay(sim, v); go('play'); }
      break;
    case 'play': {
      // מי שאמור לפגוע לא מחכה יותר מדי אחרי הרגע שנקבע לו
      if (!r.timeout && v >= r.hitAt && r.nextAt[r.hitter] > v + 1800) r.nextAt[r.hitter] = v + rnd(300, 1500);
      for (const p of sim.players) {
        if (v < r.nextAt[p.id]) continue;
        r.nextAt[p.id] = v + rnd(5200, 8600);
        if (doGuess(sim, p, v, ev)) {
          r.result = { team: p.team, pid: p.id, value: guessText(r, r.last[p.id].g), heat: 1, timeout: false };
          sim.score[p.team]++;
          sim.won.push(p.team);
          go('hit');
          return ev;
        }
      }
      // סבב מילה: הקבוצה המובילה מעלימה אות מיותרת
      if (r.kind === 'word' && v >= r.nextRemoveAt) {
        const left = r.decoyIdx.filter((i) => !r.removed[i]);
        if (left.length) {
          const by = r.best.fire > r.best.ice ? 'fire' : r.best.ice > r.best.fire ? 'ice' : (Math.random() < 0.5 ? 'fire' : 'ice');
          const idx = pick(left);
          r.removed[idx] = { by, at: v };
          ev.push({ k: 'remove', idx, by });
          sim.toast = { text: by === 'fire' ? `🔥 האש שרפה את האות ${r.tiles[idx]}` : `❄ הקרח ניפץ את האות ${r.tiles[idx]}`, team: by, at: v };
        }
        r.nextRemoveAt += REMOVE_EVERY;
      }
      if (v >= r.endAt) {
        // הכי קרוב מנצח; בשוויון – מי שהגיע לזה קודם
        const team = r.best.fire !== r.best.ice ? (r.best.fire > r.best.ice ? 'fire' : 'ice') : (r.bestAt.fire <= r.bestAt.ice ? 'fire' : 'ice');
        r.result = { team, pid: r.bestPid[team], value: r.bestG[team] == null ? '' : guessText(r, r.bestG[team]), heat: r.best[team], timeout: true };
        sim.score[team]++;
        sim.won.push(team);
        ev.push({ k: 'timeup', team });
        go('hit');
      }
      break;
    }
    case 'hit':
      if (el >= HIT_MS) go('result');
      break;
    case 'result':
      if (el >= RESULT_MS) {
        if (sim.score.fire >= WINS || sim.score.ice >= WINS || sim.roundIdx >= sim.rounds.length - 1) go('final');
        else { sim.roundIdx++; startRound(sim); go('card'); }
      }
      break;
    default:
  }
  return ev;
}

function skipSim(sim, v) {
  const r = sim.round;
  if (sim.phase === 'play') {
    if (r.timeout) r.endAt = v;
    else { r.hitAt = Math.min(r.hitAt, v); r.nextAt[r.hitter] = v; }
  } else if (sim.phase !== 'final') {
    sim.phaseAt = -1e12;
  }
}

// ---- שעון וירטואלי: הקפאה ומהירות ----
function useVClock() {
  const r = useRef({ base: 0, start: performance.now(), paused: false, speed: 1 });
  return useMemo(() => {
    const now = () => {
      const c = r.current;
      return c.paused ? c.base : c.base + (performance.now() - c.start) * c.speed;
    };
    return {
      now,
      setPaused(p) {
        const c = r.current;
        if (p === c.paused) return;
        if (p) { c.base = now(); c.paused = true; } else { c.start = performance.now(); c.paused = false; }
      },
      setSpeed(s) {
        const c = r.current;
        if (!c.paused) { c.base = now(); c.start = performance.now(); }
        c.speed = s;
      },
      advance(ms) { r.current.base += ms; },
    };
  }, []);
}

// הגדרות מהקישור (#winner=ice&content=word&per=8&speed=2) – נוח לבדיקות ולשיתוף.
// #ff=40 – קפיצה של 40 שניות קדימה בטעינה (הסימולציה והאפקטים רצים מהר עד לשם, בלי צלילים).
// #hit=20 – הפגיעה בכל סבב תהיה 20 שניות אחרי תחילתו (במקום זמן אקראי)
function hashCfg() {
  const h = new URLSearchParams(window.location.hash.slice(1));
  const o = {};
  if (['full', 'number', 'word'].includes(h.get('content'))) o.content = h.get('content');
  if (['random', 'fire', 'ice', 'timeout'].includes(h.get('winner'))) o.winMode = h.get('winner');
  if ([4, 6, 8].includes(Number(h.get('per')))) o.perTeam = Number(h.get('per'));
  if ([1, 2, 4].includes(Number(h.get('speed')))) o.speed = Number(h.get('speed'));
  if (Number(h.get('hit')) > 0) o.hitIn = Number(h.get('hit'));   // אחרי כמה שניות בסבב תהיה הפגיעה
  return o;
}

// ---- צלילים ואפקטים לכל אירוע (quiet – בלי צלילים, בזמן קפיצה קדימה) ----
function onEvents(evs, sim, fx, quiet = false) {
  const play = (name, delay = 0) => {
    if (quiet) return;
    if (delay) setTimeout(() => sound.play(name), delay); else sound.play(name);
  };
  for (const e of evs) {
    if (e.k === 'phase') {
      if (e.phase === 'card') {
        fx?.reset();
        fx?.setTarget(targetFor(sim.round.def));
        play('whoosh');
        play('open', 250);
        if (!quiet) sound.music(0.3, 'boom');
      }
      if (e.phase === 'play') play('go');
      if (e.phase === 'result') { if (!quiet) sound.music(0.2, 'calm'); play('fanfare'); }
      if (e.phase === 'final') {
        const team = sim.score.fire > sim.score.ice ? 'fire' : 'ice';
        fx?.winFx(team);
        if (!quiet) setTimeout(() => confetti({ x: 0.5, y: 0.35, count: 220, colors: CONFETTI[team] }), 400);
        play('crown');
        play('fanfare', 500);
      }
    }
    if (e.k === 'guess') {
      const p = sim.players.find((x) => x.id === e.pid);
      const team = e.team;
      fx?.shoot({
        team, from: shotFrom(p, sim.cfg.perTeam), heat: e.heat, exact: e.exact,
        onLand: e.exact ? () => {
          fx.winFx(team);
          play('boom');
          play(team === 'fire' ? 'ignite' : 'freeze');
          if (team === 'ice') play('shatter', 250);
        } : undefined,
      });
      if (e.exact) play('swoosh');
    }
    if (e.k === 'band') play(e.team === 'fire' ? 'warmer' : 'colder');
    if (e.k === 'remove') {
      const t = tilePos(e.idx);
      fx?.tileFx(e.by, t.x, t.y);
      play(e.by === 'fire' ? 'ignite' : 'shatter');
    }
    if (e.k === 'timeup') {
      play('timeup');
      fx?.winFx(e.team);
      play(e.team === 'fire' ? 'ignite' : 'freeze', 200);
    }
  }
}

// ================= המסך =================
export default function FireIceDemo({ content = 'full' }) {
  useLayoutEffect(() => {
    const html = document.documentElement;
    html.classList.add('sx-html');
    return () => { html.classList.remove('sx-html'); sound.tension(null); disposeConfetti(); };
  }, []);
  useState(() => sound.demoDefaults());

  const clock = useVClock();
  const [cfg, setCfg] = useState(() => ({ content, winMode: 'random', perTeam: 6, speed: 1, ...hashCfg() }));
  const simRef = useRef(null);
  if (!simRef.current) simRef.current = initSim(cfg, clock.now());
  const [, rerender] = useReducer((x) => x + 1, 0);
  const canvasRef = useRef(null);
  const fxRef = useRef(null);
  const ffDone = useRef(false);
  const [paused, setPausedState] = useState(false);
  const [showGuess, setShowGuess] = useState(true);
  const [barHidden, setBarHidden] = useState(false);
  const [help, setHelp] = useState(false);
  const [soundReady, setSoundReady] = useState(sound.ready);

  useEffect(() => sound.subscribe(() => setSoundReady(sound.ready)), []);
  useEffect(() => { clock.setSpeed(cfg.speed); }, [clock, cfg.speed]);

  // ---- לולאת האנימציה: מקדמת את הסימולציה ומציירת ----
  useEffect(() => {
    // מנוע אחד לכל חיי המסך (גם כש-React מריץ את האפקט פעמיים בפיתוח)
    if (!fxRef.current) {
      fxRef.current = new FireIceFX(canvasRef.current);
      const s = simRef.current;
      fxRef.current.setTarget(targetFor(s.round?.def ?? s.rounds[0]));
    }
    const fx = fxRef.current;
    const onResize = () => fx.resize();
    window.addEventListener('resize', onResize);
    const ff = ffDone.current ? 0 : Number(new URLSearchParams(window.location.hash.slice(1)).get('ff')) || 0;
    ffDone.current = true;   // פעם אחת בלבד (גם כש-React מריץ את האפקט פעמיים בפיתוח)
    if (ff > 0) {
      const sim = simRef.current;
      const t0 = clock.now();
      for (let t = 40; t <= ff * 1000; t += 40) {
        const evs = stepSim(sim, t0 + t);
        if (evs.length) onEvents(evs, sim, fx, true);
        fx.frame(0.04, false);
      }
      clock.advance(ff * 1000);
    }
    let raf = 0;
    let lastV = clock.now();
    let lastR = 0;
    let lastBeat = 0;
    let lastCount = null;
    let lastTension = 0;
    const loop = () => {
      const v = clock.now();
      const dt = Math.min(0.05, Math.max(0, (v - lastV) / 1000));
      lastV = v;
      const sim = simRef.current;
      const evs = stepSim(sim, v);
      if (evs.length) onEvents(evs, sim, fx);
      const r = sim.round;
      const playing = sim.phase === 'play';
      const close = playing ? Math.max(r.best.fire, r.best.ice) : 0;
      fx.frame(dt);
      if (dt > 0) {
        if (playing && close >= 0.9 && v - lastBeat > 1150) { lastBeat = v; sound.play('heartbeat'); }
        if (playing) {
          const sec = Math.ceil((r.endAt - v) / 1000);
          if (sec <= 5 && sec > 0 && sec !== lastCount) { lastCount = sec; sound.play('count'); }
        }
        const now = performance.now();
        if (now - lastTension > 500) { lastTension = now; sound.tension(playing ? 0.15 + 0.7 * close : null); }
      }
      const now = performance.now();
      if (evs.length || now - lastR > 90) { lastR = now; rerender(); }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', onResize); };
  }, [clock]);

  const restart = (next = cfg) => {
    simRef.current = initSim(next, clock.now());
    fxRef.current?.reset();
    fxRef.current?.setTarget(targetFor(simRef.current.rounds[0]));
    setCfg(next);
    rerender();
  };
  const togglePause = () => setPausedState((p) => { clock.setPaused(!p); if (!p) sound.tension(null); return !p; });
  const skip = () => skipSim(simRef.current, clock.now());
  const setWinMode = (winMode) => { simRef.current.cfg = { ...simRef.current.cfg, winMode }; setCfg((c) => ({ ...c, winMode })); };
  const cycleSpeed = () => setCfg((c) => ({ ...c, speed: c.speed === 1 ? 2 : c.speed === 2 ? 4 : 1 }));

  // ---- מקלדת ----
  const keys = useRef(() => {});
  keys.current = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target.closest?.('select, input, textarea')) return;
    sound.unlock();
    if ((e.key === ' ' || e.key === 'Enter') && e.target.closest?.('button')) return;
    if (e.repeat) return;
    if (e.key === ' ' || e.key === 'Enter' || e.key === 'ArrowLeft') { e.preventDefault(); skip(); return; }
    switch (e.code) {
      case 'KeyZ': e.preventDefault(); togglePause(); break;
      case 'KeyR': e.preventDefault(); restart(); break;
      case 'KeyT': e.preventDefault(); setShowGuess((b) => !b); break;
      case 'KeyS': e.preventDefault(); cycleSpeed(); break;
      case 'KeyD': e.preventDefault(); setBarHidden((x) => !x); break;
      case 'KeyH': case 'Slash': e.preventDefault(); setHelp((h) => !h); break;
      case 'KeyN': e.preventDefault(); sound.setMuted(!sound.muted); break;
      case 'KeyB': e.preventDefault(); sound.setMusicOn(!sound.musicOn); break;
      case 'KeyF': e.preventDefault(); if (document.fullscreenElement) document.exitFullscreen?.(); else document.documentElement.requestFullscreen?.(); break;
      case 'Escape': setHelp(false); break;
      default:
    }
  };
  useEffect(() => {
    const h = (e) => keys.current(e);
    const u = () => sound.unlock();
    window.addEventListener('keydown', h);
    window.addEventListener('pointerdown', u);
    return () => { window.removeEventListener('keydown', h); window.removeEventListener('pointerdown', u); };
  }, []);

  // ---- נתונים לתצוגה ----
  const sim = simRef.current;
  const r = sim.round;
  const v = clock.now();
  const { phase } = sim;
  const live = r && ['play', 'hit', 'result'].includes(phase);
  const left = phase === 'play' ? Math.max(0, r.endAt - v) : null;
  const sec = left != null ? Math.ceil(left / 1000) : null;
  const frac = left != null ? left / ROUND_MS : 1;
  const lead = live ? clamp((r.best.fire - r.best.ice) * 3, -1, 1) : 0;
  // צבע הטבעת והפתיל לפי הזמן שנותר – כמו במשחק
  const tLevel = sec == null ? '' : sec <= 5 ? 'sx-t-crit' : frac <= 0.25 ? 'sx-t-hot' : frac <= 0.5 ? 'sx-t-warm' : 'sx-t-calm';
  const urgent = sec != null && sec <= 5;
  const blur = (e) => e.currentTarget.blur();

  return (
    <div
      className={`sx-root fi-root fi-ph-${phase} ${tLevel}${urgent ? ' sx-urgent' : ''}${paused ? ' is-paused' : ''}`}
      style={{ '--lead': lead.toFixed(3), '--temp': (0.5 + lead * 0.4).toFixed(3) }}
    >
      <div className="sx-bg" aria-hidden><i /><i /><i /></div>
      <ThermalEdges />
      <Embers n={18} />
      <canvas ref={canvasRef} className="fi-canvas" aria-hidden />
      <div className="sx-vignette" aria-hidden />
      {phase === 'play' && <div className="sx-fuse fi-fuse" aria-hidden><i style={{ width: `${(frac * 100).toFixed(2)}%` }} /></div>}
      {urgent && sec > 0 && <div className="sx-bigcount" key={`bc${sec}`} aria-hidden>{sec}</div>}

      <div className="fi-stage">
        <TopBar sim={sim} phase={phase} sec={sec} frac={frac} />
        <TeamPanel team="fire" sim={sim} live={live} />
        <TeamPanel team="ice" sim={sim} live={live} />

        {sim.players.map((p) => (
          <Player key={`${sim.uid}-${p.id}`} p={p} sim={sim} v={v} showGuess={showGuess} />
        ))}

        {live && (
          <>
            <div className="fi-qbox" key={`q${sim.uid}-${sim.roundIdx}`}>
              <h1 className="sx-qtext">{r.kind === 'number' ? r.def.q : r.def.clue}</h1>
            </div>
            <Caption sim={sim} v={v} />
            {r.kind === 'number'
              ? <NumberCenter key={`n${sim.uid}-${sim.roundIdx}`} sim={sim} showGuess={showGuess} />
              : <Board key={`b${sim.uid}-${sim.roundIdx}`} r={r} phase={phase} />}
          </>
        )}

        {phase === 'intro' && <Intro />}
        {phase === 'card' && <RoundCard sim={sim} />}
        {phase === 'result' && <Result sim={sim} />}
        {phase === 'final' && <Final sim={sim} />}
      </div>

      {phase === 'hit' && <div className={`fi-flash is-${r.result.team}`} key={`fl${sim.uid}-${sim.roundIdx}`} aria-hidden />}

      {!soundReady && <div className="sx-sound-hint fi-sound-hint">לחצו כדי להפעיל צלילים</div>}

      {help && (
        <div className="sx-rm-help" onClick={() => setHelp(false)}>
          <div className="sx-rm-help-in">
            <h2>קיצורי מקלדת – אש נגד קרח</h2>
            <dl>
              <dt>רווח / Enter</dt><dd>דילוג להמשך (בזמן סבב – פגיעה עכשיו)</dd>
              <dt>Z</dt><dd>הקפאה / המשך</dd>
              <dt>S</dt><dd>מהירות ×1 / ×2 / ×4</dd>
              <dt>T</dt><dd>הצגת הניחושים עצמם (במסך האמיתי הם מוסתרים)</dd>
              <dt>R</dt><dd>מההתחלה</dd>
              <dt>B / N</dt><dd>מוזיקה / צלילים</dd>
              <dt>F</dt><dd>מסך מלא</dd>
              <dt>D</dt><dd>הסתרת הסרגל</dd>
            </dl>
          </div>
        </div>
      )}

      {barHidden ? (
        <button type="button" className="sx-demo-pill" onClick={() => setBarHidden(false)}>הדגמה{paused ? ' ❄' : ''} ▴</button>
      ) : (
        <div className="sx-demo fi-demo">
          <span className="sx-demo-tag">הדמיה · אש נגד קרח</span>
          <button type="button" className={paused ? 'is-on' : ''} onClick={(e) => { blur(e); togglePause(); }} title="Z">{paused ? '▶ המשך' : '❄ הקפאה'}</button>
          <button type="button" onClick={(e) => { blur(e); skip(); }} title="רווח" disabled={phase === 'final'}>⏭ דלג</button>
          <button type="button" className={cfg.speed > 1 ? 'is-on' : ''} onClick={(e) => { blur(e); cycleSpeed(); }} title="S">⏩ ×{cfg.speed}</button>
          <span className="sx-demo-sep" />
          <label className="sx-demo-chk">
            סבבים:{' '}
            <select value={cfg.content} onChange={(e) => { e.target.blur(); restart({ ...cfg, content: e.target.value }); }}>
              <option value="full">מספר ← מילה ← מספר</option>
              <option value="number">מספרים בלבד</option>
              <option value="word">מילים בלבד</option>
            </select>
          </label>
          <label className="sx-demo-chk">
            מנצח:{' '}
            <select value={cfg.winMode} onChange={(e) => { e.target.blur(); setWinMode(e.target.value); }}>
              <option value="random">אקראי</option>
              <option value="fire">האש פוגעת</option>
              <option value="ice">הקרח פוגע</option>
              <option value="timeout">נגמר הזמן – הכי קרוב</option>
            </select>
          </label>
          <label className="sx-demo-chk">
            בקבוצה:{' '}
            <select value={cfg.perTeam} onChange={(e) => { e.target.blur(); restart({ ...cfg, perTeam: Number(e.target.value) }); }}>
              {[4, 6, 8].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
          <span className="sx-demo-sep" />
          <label className="sx-demo-chk" title="T – המספר / המילה שהוקשו. במסך האמיתי הם לא מוצגים">
            <input type="checkbox" checked={showGuess} onChange={(e) => { e.target.blur(); setShowGuess(e.target.checked); }} /> ניחושים
          </label>
          <button type="button" onClick={(e) => { blur(e); restart(); }} title="R">↺ מההתחלה</button>
          <button type="button" onClick={(e) => { blur(e); setHelp((h) => !h); }} title="H">?</button>
          <button type="button" onClick={(e) => { blur(e); setBarHidden(true); }} title="D">✕</button>
        </div>
      )}
    </div>
  );
}

// ---- הרצועה העליונה – כמו במשחק: סבב, סוג, התוצאה בין הקבוצות, ומי ניחש + טיימר ----
function TopBar({ sim, phase, sec, frac }) {
  const r = sim.round;
  const total = sim.rounds.length;
  const def = r?.def ?? sim.rounds[0];
  const guessed = r && phase !== 'card' ? Object.keys(r.last).length : 0;
  const all = sim.players.length;
  const res = r?.result;
  let ring;
  if (phase === 'play') {
    ring = (
      <div className={`sx-ring fi-ring${sec <= 5 ? ' is-urgent' : ''}`}>
        <svg viewBox="0 0 100 100" aria-hidden>
          <circle className="sx-ring-bg" cx="50" cy="50" r="44" />
          <circle className="sx-ring-fg" cx="50" cy="50" r="44" pathLength="1" style={{ strokeDashoffset: 1 - frac }} />
        </svg>
        <b key={sec}>{sec}</b>
      </div>
    );
  } else if ((phase === 'hit' || phase === 'result') && res) {
    ring = <div className="sx-ring sx-ring-done is-rev"><span>{res.timeout ? '⏱' : '✦'}</span><small>{res.timeout ? 'הזמן נגמר' : 'פגיעה!'}</small></div>;
  } else if (phase === 'final') {
    ring = <div className="sx-ring sx-ring-done is-rev"><span>🏆</span><small>סוף המשחק</small></div>;
  } else {
    ring = (
      <div className="sx-ring fi-ring">
        <svg viewBox="0 0 100 100" aria-hidden><circle className="sx-ring-bg" cx="50" cy="50" r="44" /><circle className="sx-ring-fg" cx="50" cy="50" r="44" pathLength="1" style={{ strokeDashoffset: 0 }} /></svg>
        <b>{ROUND_MS / 1000}</b>
      </div>
    );
  }
  return (
    <header className="sx-top fi-top">
      <div className="sx-top-r">
        <div className="sx-qnum"><small>סבב</small><b>{phase === 'intro' ? 1 : sim.roundIdx + 1}</b><span>/ {total}</span></div>
        <div className="sx-chips">
          <span className="sx-chip sx-chip-type fi-chip">אש נגד קרח</span>
          <span className="sx-chip">{def.kind === 'number' ? 'שאלת מספר' : 'שאלת מילה'}</span>
        </div>
      </div>
      <div className="sx-top-c">
        <div className="sx-funnel fi-tally">
          <div className="sx-funnel-l">
            <span className="fi-c-fire">🔥 האש</span>
            <b key={`f${sim.score.fire}`} className="sx-bump fi-c-fire">{sim.score.fire}</b>
            <span className="sx-funnel-sep">:</span>
            <b key={`i${sim.score.ice}`} className="sx-bump fi-c-ice">{sim.score.ice}</b>
            <span className="fi-c-ice">הקרח ❄</span>
          </div>
          <div className="sx-funnel-dots fi-dots">
            {Array.from({ length: total }, (_, i) => {
              const w = sim.won[i];
              const cur = !w && i === sim.roundIdx && phase !== 'intro' && phase !== 'final';
              return <i key={i} className={w ? `is-${w}` : cur ? 'is-cur' : ''} />;
            })}
            <em>הראשונה ל-{WINS} מנצחת</em>
          </div>
        </div>
      </div>
      <div className="sx-top-l">
        {(phase === 'play' || phase === 'hit') && (
          <div className="sx-count">
            <div className="sx-count-line"><span>ניחשו</span><b key={guessed} className="sx-bump">{guessed}</b><span>מתוך {all}</span></div>
            <div className="sx-count-bar"><i style={{ width: `${(guessed / all) * 100}%` }} /></div>
          </div>
        )}
        {ring}
      </div>
    </header>
  );
}

// ---- ראש העמודה של כל קבוצה: שם, מה מחפשים, והניחוש הכי קרוב שלה ----
function TeamPanel({ team, sim, live }) {
  const best = live ? sim.round.best[team] : 0;
  const word = best > 0 ? bandWord(team, best) : null;
  return (
    <div className={`fi-team is-${team}`}>
      <div className="fi-team-h">
        <span aria-hidden>{TEAM[team].ic}</span>
        <b>{TEAM[team].name}</b>
        <em>{TEAM[team].seek}</em>
      </div>
      <div className="fi-team-best">
        <span>הכי קרוב</span>
        {word
          ? <b><i style={{ '--c': WORD_COLOR[word] }}>{word}</i> · <bdi>{Math.floor(best * 100)}%</bdi></b>
          : <b className="is-none">—</b>}
      </div>
      <div className="fi-team-bar"><i style={{ width: `${best * 100}%` }} /></div>
    </div>
  );
}

// ---- שחקן בעמודת הקבוצה: אייקון, שם, ומה שהוא שמע בטלפון בניחוש האחרון ----
function Player({ p, sim, v, showGuess }) {
  const r = sim.round;
  const { phase } = sim;
  const { x, y, av } = posOf(p, sim.cfg.perTeam);
  const active = r && ['play', 'hit', 'result'].includes(phase);
  const last = active ? r.last[p.id] : null;
  const decided = r?.result && (phase === 'hit' || phase === 'result');
  const star = decided && r.result.pid === p.id;
  const lost = decided && r.result.team !== p.team;
  const word = last ? (last.exact ? 'פגיעה!' : bandWord(p.team, last.heat)) : null;
  const color = last ? (last.exact ? HIT_COLOR : WORD_COLOR[word]) : null;
  const arrow = last && !last.exact ? tempArrow(p.team, last.trend) : null;
  return (
    <div
      className={`fi-pl is-${p.team}${star ? ' is-star' : ''}${lost ? ' is-lost' : ''}`}
      style={{ left: `${x}rem`, top: `${y}rem`, '--av': `${av}rem`, '--j': p.join }}
    >
      <span className="fi-pl-av">
        <Avatar avatar={p.avatar} name={p.name} className="sx-av" size={80} />
        <span className="fi-badge" aria-hidden>{p.team === 'fire' ? '🔥' : '❄'}</span>
        {last && v - last.at < 900 && <span key={`b${last.at}`} className="sx-burst" style={{ '--c': color }} />}
        {star && <span className="fi-crown" aria-hidden>👑</span>}
      </span>
      <span className="sx-ft-name">{p.name}</span>
      {last ? (
        <span key={`t${last.at}`} className={`sx-ft-tag fi-tag${last.exact ? ' is-fire' : ''}`} style={{ '--c': color }}>
          <b>{word}</b>
          {arrow && <small className={arrow.c}>{arrow.a}</small>}
          {showGuess && !last.exact && <em dir="ltr">{guessText(r, last.g)}</em>}
        </span>
      ) : phase === 'play' ? <span className="sx-ft-tag is-none fi-tag">ממתין…</span> : null}
    </div>
  );
}

// ---- מה קורה עכשיו (מתחת לשאלה): "מקישים עכשיו", הודעה קצרה, או מי לקח את הסבב ----
function Caption({ sim, v }) {
  const r = sim.round;
  const { phase } = sim;
  if (phase === 'hit' && r.result) {
    const res = r.result;
    const p = sim.players.find((x) => x.id === res.pid);
    return (
      <div className={`fi-cap is-big is-${res.team}`} key="hit">
        {res.timeout
          ? <>⏱ נגמר הזמן – <b>{TEAM[res.team].name}</b> הייתה הכי קרובה</>
          : <>{TEAM[res.team].ic} <b>{p?.name}</b> פגע בול! {TEAM[res.team].name} לוקחת את הסבב</>}
      </div>
    );
  }
  if (phase !== 'play') return null;
  const t = sim.toast;
  if (t && v - t.at < 2800) return <div className={`fi-cap is-${t.team}`} key={`t${t.at}`}>{t.text}</div>;
  return (
    <div className="fi-cap sx-keyhint is-live" key="keys">
      <i aria-hidden />מקישים עכשיו:{' '}
      {r.kind === 'number'
        ? <>מספר בין {r.def.min} ל-{r.def.max} ואחריו <b>#</b></>
        : <>{r.ans.length} ספרות – לפי סדר האותיות</>}
    </div>
  );
}

// ---- סבב מספר: המספר הסודי (כמו בבום) ופיד הניחושים האחרונים ----
function NumberCenter({ sim, showGuess }) {
  const r = sim.round;
  const digits = String(r.def.ans).split('');
  const reveal = !!r.result;
  const feed = r.log.slice(-4).reverse();
  return (
    <>
      <div className="fi-secret">
        <small>המספר הסודי · {digits.length} ספרות</small>
        <div className="sx-secret-d" dir="ltr">
          {digits.map((d, i) => (
            <span key={`${reveal ? d : 'q'}${i}`} className={reveal ? 'is-on' : 'is-q'} style={{ '--i': i }}>{reveal ? d : '?'}</span>
          ))}
        </div>
      </div>
      <div className="fi-feed">
        {feed.map((e) => {
          const p = sim.players.find((x) => x.id === e.pid);
          const word = e.exact ? 'פגיעה!' : bandWord(e.team, e.heat);
          const arrow = e.exact ? null : tempArrow(e.team, e.trend);
          return (
            <div key={`${e.pid}:${e.seq}`} className={`sx-feed-row fi-feed-row is-${e.team}`} style={{ '--c': e.exact ? HIT_COLOR : WORD_COLOR[word] }}>
              <span className="fi-feed-ic" aria-hidden>{TEAM[e.team].ic}</span>
              <span className="sx-feed-av"><Avatar avatar={p.avatar} name={p.name} className="sx-av" size={48} /></span>
              <span className="sx-feed-name">{p.name}</span>
              {showGuess && <b dir="ltr">{e.g}</b>}
              <span className="sx-feed-band">{word}</span>
              <span className={`sx-feed-tr ${arrow?.c || ''}`}>{arrow?.a}</span>
            </div>
          );
        })}
        {!feed.length && <div className="sx-feed-empty">ממתינים לניחוש הראשון…</div>}
      </div>
    </>
  );
}

// ---- סבב מילה: משבצות המילה + 9 אותיות בסידור מקשי הטלפון (כמו בשדה מוקשים) ----
function Board({ r, phase }) {
  const done = phase === 'hit' || phase === 'result';
  const L = r.ans.length;
  const shown = withFinal(r.letters);
  const team = r.result?.team;
  return (
    <>
      {shown.map((_, i) => {
        const s = slotPos(i, L);
        return <span key={`s${i}`} className="fi-slot" style={{ left: `${s.x}rem`, top: `${s.y}rem`, '--i': i }}>?</span>;
      })}
      <div className="fi-board">
        {r.tiles.map((t, i) => {
          const rm = r.removed[i];
          const used = done && team && r.ans.includes(i);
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
      {done && team && shown.map((l, i) => {
        const from = tilePos(r.ans[i]);
        const to = slotPos(i, L);
        return (
          <span
            key={`f${i}`}
            className="fi-fly"
            style={{ '--x0': `${from.x}rem`, '--y0': `${from.y}rem`, left: `${to.x}rem`, top: `${to.y}rem`, animationDelay: `${(r.result.timeout ? 0.3 : 0.9) + i * 0.2}s` }}
          >
            {l}
          </span>
        );
      })}
    </>
  );
}

// ---- פתיחה: החלוקה לקבוצות והמשוב ההפוך (השחקנים מצטרפים לעמודות בצדדים) ----
function Intro() {
  return (
    <div className="fi-intro">
      <div className="sx-intro-kicker">שאלה מיוחדת · בום קבוצתי</div>
      <div className="fi-title">
        <span className="fi-t-fire">אש</span> <span className="fi-t-mid">נגד</span> <span className="fi-t-ice">קרח</span>
      </div>
      <ul className="fi-rules">
        <li style={{ '--i': 0 }}>האולם מתחלק ל<b>שתי קבוצות</b> – לסירוגין, לפי סדר ההצטרפות</li>
        <li style={{ '--i': 1 }} className="is-fire">🔥 <b>קבוצת האש</b> מחפשת חום · מתקרבים? שומעים <q>רותח! התחממת</q></li>
        <li style={{ '--i': 2 }} className="is-ice">❄ <b>קבוצת הקרח</b> מחפשת קור · מתקרבים? שומעים <q>קפוא! התקררת</q></li>
        <li style={{ '--i': 3 }}><b>פגיעה מדויקת</b> לוקחת את הסבב · הראשונה ל<b>{WINS} סבבים</b> מנצחת</li>
      </ul>
    </div>
  );
}

function RoundCard({ sim }) {
  const r = sim.round;
  const num = r.kind === 'number';
  return (
    <div className="fi-intro fi-round">
      <div className="sx-intro-kicker">סבב {sim.roundIdx + 1} · {num ? 'שאלת מספר' : `שאלת מילה · ${r.ans.length} אותיות`}</div>
      <QuestionText q={{ id: `c${sim.uid}-${sim.roundIdx}`, text: num ? r.def.q : r.def.clue }} />
      <ul className="fi-rules">
        {num ? (
          <>
            <li style={{ '--i': 0 }}>מקישים מספר בין <b>{r.def.min}</b> ל-<b>{r.def.max}</b> ואחריו סולמית – <b>שוב ושוב</b></li>
            <li style={{ '--i': 1 }}>אחרי כל ניחוש שומעים בטלפון <b>כמה קרוב</b></li>
          </>
        ) : (
          <>
            <li style={{ '--i': 0 }}>לכל מקש <b>אות אחת</b> · מקישים <b>{r.ans.length} ספרות</b> לפי סדר האותיות</li>
            <li style={{ '--i': 1 }}>כל 13 שניות הקבוצה המובילה <b>מעלימה אות מיותרת</b></li>
          </>
        )}
        <li style={{ '--i': 2 }}>מי שפוגע בדיוק – <b>לוקח את הסבב</b> לקבוצה</li>
      </ul>
      <span className="sx-keyhint is-wait fi-wait">עוד רגע מקישים…</span>
    </div>
  );
}

function Score({ sim }) {
  return (
    <div className="fi-score">
      <span className="is-fire">🔥 {sim.score.fire}</span><i>:</i><span className="is-ice">{sim.score.ice} ❄</span>
    </div>
  );
}

function Result({ sim }) {
  const r = sim.round;
  const res = r.result;
  const p = sim.players.find((x) => x.id === res.pid);
  const answer = r.kind === 'number' ? String(r.def.ans).split('') : withFinal(r.letters);
  return (
    <div className={`fi-result is-${res.team}`}>
      <div className="fi-rays" aria-hidden />
      {res.team === 'ice' && <div className="fi-frostwall" aria-hidden />}
      <div className="sx-intro-kicker">סבב {sim.roundIdx + 1} · {res.timeout ? '⏱ נגמר הזמן' : '💥 פגיעה!'}</div>
      <h2 className="fi-result-title">{TEAM[res.team].ic} {TEAM[res.team].name} לוקחת את הסבב!</h2>
      <div className="fi-answer">
        <small>{r.kind === 'number' ? 'המספר הסודי' : 'המילה'}</small>
        <div className="sx-secret-d" dir={r.kind === 'number' ? 'ltr' : 'rtl'}>
          {answer.map((d, i) => <span key={i} className="is-on" style={{ '--i': i }}>{d}</span>)}
        </div>
      </div>
      {p && (
        <div className="fi-result-p">
          <span className="fi-result-av"><Avatar avatar={p.avatar} name={p.name} className="sx-av" size={120} /></span>
          <span className="fi-result-who">
            <b>{p.name}</b>
            <span>
              {res.timeout
                ? <>היה הכי קרוב: <bdi>{res.value}</bdi> · {Math.floor(res.heat * 100)}%</>
                : r.kind === 'number' ? 'פגע בדיוק במספר' : 'פיצח את המילה'}
            </span>
          </span>
        </div>
      )}
      <Score sim={sim} />
    </div>
  );
}

function Final({ sim }) {
  const team = sim.score.fire > sim.score.ice ? 'fire' : 'ice';
  return (
    <div className={`fi-result fi-final is-${team}`}>
      <div className="fi-rays" aria-hidden />
      {team === 'ice' && <div className="fi-frostwall" aria-hidden />}
      <div className="sx-intro-kicker">סוף המשחק</div>
      <h2 className="fi-result-title">{TEAM[team].ic} {TEAM[team].name} ניצחה!</h2>
      <Score sim={sim} />
      <div className="fi-final-row">
        {sim.players.filter((p) => p.team === team).map((p) => (
          <span key={p.id} className="fi-final-p" style={{ '--k': p.slot }}>
            <Avatar avatar={p.avatar} name={p.name} className="sx-av" size={90} />
            <b>{p.name}</b>
          </span>
        ))}
      </div>
      <p className="fi-final-hint">R – משחק חדש</p>
    </div>
  );
}
