import { useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react';
import { sound } from './sound.js';
import { confetti, disposeConfetti } from './confetti.js';
import { Embers, PausedOverlay, ThermalEdges } from './parts.jsx';
import { KeyHint, PreDock, PreTicker } from './PreView.jsx';
import { FireIceFX } from './fireiceFx.js';
import {
  CONFETTI, FiCaption, FiFinal, FiPlayer, FiResult, FiTopBar, NumberCenter, RoundCard as FiRoundCard, TeamPanel, WordBoard,
  baseOf, isLatinText, bandLevel, bandToast, burnToast, clamp, hitCaption, keysHint, roundRules, shotFrom, targetFor, teamLayout, tilePos, withFinal,
} from './fireice.jsx';
import '../styles/screen.css';
import '../styles/fireice.css';

// ===== הדמיה: "אש נגד קרח" – הרעיון הראשון (מירוץ: מנחשים שוב ושוב, פגיעה מנצחת) =====
// החוק בפועל (docs/SPEC-modes.md §6): ניחוש אחד לשחקן, ציון הקבוצה = ממוצע – בהדמיה ‎/screen/demo-fireice (demoSolo.jsx → MODE_SCENARIOS).
// /screen/demo-fireice-race       – משחק מלא: סבב מספר, סבב מילה, ואם צריך – סבב מספר מכריע.
// /screen/demo-fireice-race-word  – סבבי מילה בלבד.
// #q=<JSON> – שאלה אחת מהניהול (כפתור "איך זה נראה"): סבב אחד בלבד, ואז הסוף.
//   {"kind":"number","q":"...","ans":969,"min":1,"max":1000} · {"kind":"word","word":"גחלת","clue":"...","decoys":"שרמקנ"} (min/max/decoys – לא חובה)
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
function roundsFor(content, custom) {
  if (custom) return [custom];
  if (content === 'number') return NUMBER_QS.map((q) => ({ kind: 'number', ...q }));
  if (content === 'word') return WORD_QS.map((q) => ({ kind: 'word', ...q }));
  return [{ kind: 'number', ...NUMBER_QS[0] }, { kind: 'word', ...WORD_QS[0] }, { kind: 'number', ...NUMBER_QS[1] }];
}

// ---- שאלה אחת מהניהול (#q=...) – כפתור "איך זה נראה" בטופס השאלה ----
// אותיות: עברית או אנגלית (באנגלית – אות גדולה). מה שחסר עד 9 – מאותו אלפבית כמו המילה
const LETTER = /[\u05D0-\u05EAA-Za-z]/;
const ALEF_BET = 'אבגדהוזחטיכלמנסעפצקרשת';
const ABC = 'ETAOINSRHLDCUMFPGWYBVK';
function parseCustom(o) {
  if (!o || typeof o !== 'object') return null;
  if (o.kind === 'word') {
    const word = [...String(o.word || '')].filter((c) => LETTER.test(c)).join('').toUpperCase();
    const letters = [...word].map(baseOf);
    const uniq = [...new Set(letters)];
    if (letters.length < 2 || letters.length > 9 || uniq.length > 9) return null;
    // קוד התשובה (נבדק כבר בטופס): ספרה לכל אות – אותיות המילה על המקשים האלה
    const code = String(o.code || '');
    const codeOk = /^[1-9]+$/.test(code) && code.length === letters.length;
    // המסיחים שנכתבו (בלי אותיות מהמילה), ומה שחסר עד 9 – אותיות אקראיות
    const own = [...new Set([...String(o.decoys || '')].filter((c) => LETTER.test(c)).map(baseOf))].filter((c) => !uniq.includes(c));
    const fill = shuffle([.../[A-Z]/.test(word) ? ABC : ALEF_BET].filter((c) => !uniq.includes(c) && !own.includes(c)));
    return { kind: 'word', word, clue: String(o.clue || o.q || '').trim() || 'מה המילה?', decoys: [...own, ...fill].join(''), code: codeOk ? code : '', custom: true };
  }
  const ans = Math.round(Number(o.ans));
  if (!Number.isFinite(ans) || ans < 0) return null;
  const lo = o.min === '' || o.min == null ? null : Number(o.min);
  const hi = o.max === '' || o.max == null ? null : Number(o.max);
  const range = lo != null && hi != null && Number.isFinite(lo) && Number.isFinite(hi) && lo <= ans && hi >= ans;
  return {
    kind: 'number', q: String(o.q || '').trim() || 'מה המספר הסודי?', ans,
    min: range ? lo : null, max: range ? hi : null, unit: String(o.unit || '').trim() || null, custom: true,
  };
}
function customFromHash() {
  const raw = new URLSearchParams(window.location.hash.slice(1)).get('q');
  if (!raw) return null;
  try { return parseCustom(JSON.parse(raw)); } catch { return null; }
}
// גבולות הניחושים של השחקנים המדומים (בלי טווח – עד פי שניים מהתשובה)
const loOf = (def) => def.min ?? 0;
const hiOf = (def) => def.max ?? Math.max(10, def.ans * 2);

// ---- מילים ----
function buildWord(def) {
  const letters = [...def.word].map(baseOf);
  const uniq = [...new Set(letters)];
  const others = [...def.decoys].slice(0, 9 - uniq.length);
  let tiles;
  if (def.code) {
    // קוד התשובה: אותיות המילה על המקשים שלו, ורק שאר האותיות מעורבבות (כמו במשחק)
    const rest = shuffle(others);
    tiles = Array.from({ length: 9 }, () => null);
    letters.forEach((l, i) => { tiles[Number(def.code[i]) - 1] = l; });
    tiles = tiles.map((t) => t ?? rest.shift() ?? '');
  } else tiles = shuffle([...uniq, ...others]);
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

// ================= הסימולציה =================
let simUid = 0;
function initSim(cfg, v) {
  return {
    uid: ++simUid, cfg, players: makePlayers(cfg.perTeam), rounds: roundsFor(cfg.content, cfg.custom),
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
  const { ans } = r.def;
  const min = loOf(r.def);
  const max = hiOf(r.def);
  const st = r.bot[p.id];
  const prog = clamp((v - r.start) / (r.hitAt - r.start), 0, 1);
  let e = st.e0 * (1 - prog) ** 1.35 * rnd(0.5, 1.4) * teamFactor(r, p.team, prog);
  e = Math.max(e, rnd(0.002, 0.014));
  const dist = Math.max(1, Math.round(e * Math.max(1, ans)));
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
    heat = Math.max(0, 1 - Math.abs(g - r.def.ans) / Math.max(1, r.def.ans));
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
  const lvl = bandLevel(heat);
  if (!exact && lvl > r.bands[p.team]) {
    r.bands[p.team] = lvl;
    ev.push({ k: 'band', team: p.team, lvl });
    sim.toast = { text: bandToast(p.team, lvl), team: p.team, at: v };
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
          sim.toast = { text: burnToast(by, r.tiles[idx]), team: by, at: v };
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
        fx?.setTarget(defTarget(sim.round.def));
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
        team, from: shotFrom(team, posOf(p, sim.cfg.perTeam)), heat: e.heat, exact: e.exact,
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
  const [cfg, setCfg] = useState(() => ({ content, winMode: 'random', perTeam: 6, speed: 1, ...hashCfg(), custom: customFromHash() }));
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
      fxRef.current.setTarget(defTarget(s.round?.def ?? s.rounds[0]));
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
    fxRef.current?.setTarget(defTarget(simRef.current.rounds[0]));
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
  // צבע הטבעת והפתיל לפי הזמן שנותר – כמו במשחק. בהקפאה (כמו במשחק): בלי צבעי לחץ, בלי פתיל ובלי ספירה גדולה
  const tLevel = sec == null || paused ? '' : sec <= 5 ? 'sx-t-crit' : frac <= 0.25 ? 'sx-t-hot' : frac <= 0.5 ? 'sx-t-warm' : 'sx-t-calm';
  const urgent = sec != null && sec <= 5 && !paused;
  // כרטיס הסבב: הטיימר בגלולה שבתחתית – כמו בשלב ההצגה במשחק (pre כמו שהשרת שולח)
  const cardPre = phase === 'card' ? { sec: CARD_MS / 1000, ends_at: sim.phaseAt + CARD_MS, next: 'team' } : null;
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
      {phase === 'play' && !paused && <div className="sx-fuse fi-fuse" aria-hidden><i style={{ width: `${(frac * 100).toFixed(2)}%` }} /></div>}
      {urgent && sec > 0 && <div className="sx-bigcount" key={`bc${sec}`} aria-hidden>{sec}</div>}

      <div className="fi-stage">
        <TopBar sim={sim} phase={phase} sec={sec} frac={frac} />
        <TeamPanel team="fire" best={live ? r.best.fire : 0} />
        <TeamPanel team="ice" best={live ? r.best.ice : 0} />

        {sim.players.map((p) => (
          <Player key={`${sim.uid}-${p.id}`} p={p} sim={sim} v={v} showGuess={showGuess} />
        ))}

        {live && (
          <>
            <div className="fi-qbox" key={`q${sim.uid}-${sim.roundIdx}`}>
              <h1 className="sx-qtext" dir="auto">{r.kind === 'number' ? r.def.q : r.def.clue}</h1>
            </div>
            <Caption sim={sim} v={v} />
            {r.kind === 'number'
              ? (
                <NumberCenter
                  key={`n${sim.uid}-${sim.roundIdx}`} digits={String(r.def.ans).length} answer={r.result ? r.def.ans : null} unit={r.def.unit}
                  feed={r.log.slice(-4).reverse().map((e) => ({ ...e, key: `${e.pid}:${e.seq}`, p: sim.players.find((x) => x.id === e.pid), g: showGuess ? e.g : null }))}
                />
              )
              : (
                <WordBoard
                  key={`b${sim.uid}-${sim.roundIdx}`} tiles={r.tiles} removed={r.removed} length={r.ans.length} letters={withFinal(r.letters)} ans={r.ans}
                  done={phase === 'hit' || phase === 'result'} reveal={!!r.result?.team} delay={r.result?.timeout ? 0.3 : 0.9}
                />
              )}
          </>
        )}

        {phase === 'intro' && <Intro single={sim.rounds.length === 1} />}
        {phase === 'card' && <RoundCard sim={sim} />}
        {cardPre && <PreDock key={`pre${sim.uid}-${sim.roundIdx}`} state={{ pre: cardPre }} serverNow={clock.now} />}
        {phase === 'result' && <Result sim={sim} />}
        {phase === 'final' && <Final sim={sim} />}
      </div>

      {phase === 'hit' && <div className={`fi-flash is-${r.result.team}`} key={`fl${sim.uid}-${sim.roundIdx}`} aria-hidden />}
      {cardPre && !paused && <PreTicker key={`pt${sim.uid}-${sim.roundIdx}`} pre={cardPre} serverNow={clock.now} />}
      {paused && <PausedOverlay />}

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
          {cfg.custom ? (
            <span className="sx-demo-chk" title="השאלה מהטופס בניהול – סבב אחד">סבב: {cfg.custom.kind === 'word' ? 'מילה' : 'מספר'} מהניהול</span>
          ) : (
            <label className="sx-demo-chk">
              סבבים:{' '}
              <select value={cfg.content} onChange={(e) => { e.target.blur(); restart({ ...cfg, content: e.target.value }); }}>
                <option value="full">מספר ← מילה ← מספר</option>
                <option value="number">מספרים בלבד</option>
                <option value="word">מילים בלבד</option>
              </select>
            </label>
          )}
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

// ================= התצוגה: הרכיבים המשותפים (fireice.jsx) מקבלים את מצב הסימולציה =================

// מיקום השחקן בעמודת הקבוצה (כמו במשחק החי – לפי מספר השחקנים בקבוצה)
const posOf = (p, perTeam) => teamLayout(perTeam).pos(p.team, p.slot);
const defTarget = (def) => targetFor(def.kind, String(def.ans ?? '').length);

// ---- הרצועה העליונה: סבב, סוג, התוצאה בין הקבוצות, ומי ניחש + טיימר ----
function TopBar({ sim, phase, sec, frac }) {
  const r = sim.round;
  const total = sim.rounds.length;
  const def = r?.def ?? sim.rounds[0];
  const res = r?.result;
  let ring = { idle: ROUND_MS / 1000 };
  if (phase === 'play') ring = { live: true, sec, frac };
  else if ((phase === 'hit' || phase === 'result') && res) ring = { done: true, icon: res.timeout ? '⏱' : '✦', label: res.timeout ? 'הזמן נגמר' : 'פגיעה!' };
  else if (phase === 'final') ring = { done: true, icon: '🏆', label: 'סוף המשחק' };
  const dots = Array.from({ length: total }, (_, i) => {
    const w = sim.won[i];
    const cur = !w && i === sim.roundIdx && phase !== 'intro' && phase !== 'final';
    return w || (cur ? 'cur' : null);
  });
  return (
    <FiTopBar
      roundNo={phase === 'intro' ? 1 : sim.roundIdx + 1} total={total}
      typeLabel={def.kind === 'number' ? 'שאלת מספר' : 'שאלת מילה'}
      score={sim.score} dots={dots} note={total > 1 ? `הראשונה ל-${WINS} מנצחת` : null}
      count={(phase === 'play' || phase === 'hit') && r ? { n: Object.keys(r.last).length, of: sim.players.length } : null}
      ring={ring}
    />
  );
}

// ---- שחקן בעמודת הקבוצה ----
function Player({ p, sim, v, showGuess }) {
  const r = sim.round;
  const { phase } = sim;
  const pos = posOf(p, sim.cfg.perTeam);
  const active = r && ['play', 'hit', 'result'].includes(phase);
  const last = active ? r.last[p.id] : null;
  const decided = r?.result && (phase === 'hit' || phase === 'result');
  return (
    <FiPlayer
      p={p} team={p.team} pos={pos} last={last} burst={last && v - last.at < 900}
      guess={showGuess && last ? guessText(r, last.g) : null} waiting={phase === 'play'}
      star={decided && r.result.pid === p.id} lost={decided && r.result.team !== p.team}
      style={{ '--j': p.join }}
    />
  );
}

// ---- מה קורה עכשיו: "מקישים עכשיו", הודעה קצרה, או מי לקח את הסבב ----
function Caption({ sim, v }) {
  const r = sim.round;
  const { phase } = sim;
  if (phase === 'hit' && r.result) {
    const res = r.result;
    const p = sim.players.find((x) => x.id === res.pid);
    return <FiCaption key="hit" big tone={res.team}>{hitCaption(res, p?.name)}</FiCaption>;
  }
  if (phase !== 'play') return null;
  const t = sim.toast;
  if (t && v - t.at < 2800) return <FiCaption key={`t${t.at}`} tone={t.team}>{t.text}</FiCaption>;
  return (
    <FiCaption key="keys" live>
      מקישים עכשיו:{' '}{keysHint(r.kind, { min: r.def.min, max: r.def.max, length: r.ans?.length })}
    </FiCaption>
  );
}

// ---- פתיחה: החלוקה לקבוצות והמשוב ההפוך (השחקנים מצטרפים לעמודות בצדדים) ----
function Intro({ single }) {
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
        {single
          ? <li style={{ '--i': 3 }}><b>פגיעה מדויקת</b> לוקחת את הסבב · נגמר הזמן? <b>הכי קרוב</b> מנצח</li>
          : <li style={{ '--i': 3 }}><b>פגיעה מדויקת</b> לוקחת את הסבב · הראשונה ל<b>{WINS} סבבים</b> מנצחת</li>}
      </ul>
    </div>
  );
}

function RoundCard({ sim }) {
  const r = sim.round;
  const num = r.kind === 'number';
  return (
    <FiRoundCard
      kicker={<>סבב {sim.roundIdx + 1} · {num ? 'שאלת מספר' : `שאלת מילה · ${r.ans.length} אותיות`}</>}
      qid={`c${sim.uid}-${sim.roundIdx}`} text={num ? r.def.q : r.def.clue}
      rules={roundRules(r.kind, { min: r.def.min, max: r.def.max, length: r.ans?.length, burnSec: REMOVE_EVERY / 1000 })}
      footer={<KeyHint stage="show" className="fi-wait" what={keysHint(r.kind, { min: r.def.min, max: r.def.max, length: r.ans?.length })} />}
    />
  );
}

function Result({ sim }) {
  const r = sim.round;
  const res = r.result;
  const p = sim.players.find((x) => x.id === res.pid);
  const num = r.kind === 'number';
  return (
    <FiResult
      team={res.team}
      kicker={<>סבב {sim.roundIdx + 1} · {res.timeout ? '⏱ נגמר הזמן' : '💥 פגיעה!'}</>}
      answer={{ label: num ? 'המספר הסודי' : 'המילה', chars: num ? String(r.def.ans).split('') : withFinal(r.letters), dir: num || isLatinText(r.letters) ? 'ltr' : 'rtl' }}
      person={p && {
        p,
        line: res.timeout
          ? <>היה הכי קרוב: <bdi>{res.value}</bdi> · {Math.floor(res.heat * 100)}%</>
          : num ? 'פגע בדיוק במספר' : 'פיצח את המילה',
      }}
      score={sim.score}
    />
  );
}

function Final({ sim }) {
  const team = sim.score.fire > sim.score.ice ? 'fire' : 'ice';
  return (
    <FiFinal
      team={team} kicker="סוף המשחק" score={sim.score} hint="R – משחק חדש"
      members={sim.players.filter((p) => p.team === team).map((p) => ({ ...p }))}
    />
  );
}
