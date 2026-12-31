import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import ScreenStage from './ScreenStage.jsx';
import MinesView from './MinesView.jsx';
import TeamView, { teamLead } from './TeamView.jsx';
import { Embers, InfoStrip, ThermalEdges } from './parts.jsx';
import { SCENARIOS } from './demo.js';
import { normalizeSnapshot } from './normalize.js';
import { useLeft } from './hooks.js';
import { sound } from './sound.js';
import { REEL_SHOTS, TOUR_SHOTS } from './reelShots.js';
import { TOUR } from './tour.js';
import { boomHeat } from '../admin/heat.js';
import '../styles/reel.css';

// ===== הדמיה מהירה לדף הבית (/screen/reel): הבזקים של המסך האמיתי =====
// כל "שוט" הוא רגע אמיתי מהמשחק, מצויר באותם רכיבים בדיוק כמו מסך ההקרנה (ScreenStage / MinesView / TeamView),
// מנתוני ההדגמה (demo50) או מ-snapshot שנבנה כאן בצורת השרת. אין שרת.
// דף הבית מטמיע את הדף ב-iframe – כך המסך מתאים את עצמו לגודל המסגרת (כל המידות ב-rem).
// שדה מוקשים ואש נגד קרח – העתק של הרכיבים מהענף new-questions (אותו קוד בדיוק), עד שיעלו למשחק עצמו.
// שליטה מהדף המטמיע (postMessage מאותו אתר, { type: 'reel', ... }): toggle – השהיה / המשך, go: i – קפיצה לשוט (או goId: 'mines'),
// hidden – המסגרת לא בתצוגה (עוצרים), sound – צלילים כן / לא. הדף מדווח בחזרה: { type: 'reel-state', ready, paused, i, id, beat, n, sound }.
// שני סטים: ברירת המחדל – ההבזקים של דף הבית; ?set=tour – הקטעים הארוכים של דף "השאלות המיוחדות" (screen/tour.js),
// עם beat – איזה שלב בקטע על המסך עכשיו (לפי tour.js). ?only=boom,mines – רק הקטעים האלה (בסדר של הסט).
// לבדיקה / צילום: ?shot=mines (או מספר) &t=12000 – מתחילים מהקטע הזה, 12 שניות לתוכו.
// צלילים: הדפדפן מפעיל שמע רק אחרי לחיצה – לכן הדף המטמיע קורא ל-window.reelSound ישירות בתוך הלחיצה (אותו אתר),
// ו-postMessage רק כגיבוי. ההדמיה מתחילה שקטה, ולא משנה את העדפת הצלילים השמורה של מסך ההקרנה.

const D50 = SCENARIOS.demo50;
const stepOf = (id) => D50.STEPS.findIndex((s) => s.id === id);
const snap50 = (id, extra) => D50.buildSnapshot({ stepIdx: stepOf(id), k: 0, lobbyCount: 50, openedAt: Date.now(), mode: 'out', times: [], lb: false, ...extra });
const Stage = memo(ScreenStage);   // מצייר מחדש רק כשה-snapshot או הטיימר משתנים
const later = (list, ms, fn) => list.push(setTimeout(fn, ms));

// ---- שאלה אמריקאית: התשובות נוחתות, ואז החשיפה המלאה בקצב מהיר – עד שהמודחים קופאים ונופלים ----
const CHOICE_OPEN_MS = 1200;
const CHOICE_LEFT = 8.6;        // כמה שניות נשארו בטיימר בתחילת השוט
// זמני שלבי החשיפה (במקום REVEAL_SCHEDULE): V ← צפים לניקוד ← קו הקרח תופס את המודחים ← נופלים
const CHOICE_REVEAL = [300, 900, 2400, 3900, 4600];
const T_LIMIT = 20;
function choiceSnap(start, now) {
  const openedAt = start - (T_LIMIT - CHOICE_LEFT) * 1000;
  if (now - start < CHOICE_OPEN_MS) {
    const step = D50.STEPS[stepOf('q1-open')];
    const k = D50.arrivals(step).filter((ms) => ms <= now - openedAt).length;
    return { sig: `o${k}`, build: () => snap50('q1-open', { k, openedAt }) };
  }
  return { sig: 'r', build: () => snap50('q1-revealed', { openedAt }) };
}

// ---- בום: שחקני הגמר מרחפים באמצע המסך (התחמם / התקרר), ואחרי 2 שניות אחד פוגע – והשאר קופאים ונופלים ----
const BOOM_HIT_MS = 2000;
const BOOM_HIT = [450, 900, 1600];   // זמני הפגיעה (במקום 700/1500/2600): המספר נחשף ← השאר קופאים ← נופלים והמנצח בזום
const BOOM_BASE = snap50('boom', { k: 0 }).boom;
const BOOM_TARGET = 3816;
// [מקום בגמר (0 – המנצח), ניחוש, ms מתחילת השוט]: שני ניחושים לכל אחד לפני השוט, ואז רצף חי – עולים ויורדים
const BOOM_SEQ = [
  [0, 6000, -9000], [1, 1500, -8200], [2, 5900, -7400], [3, 2000, -6600], [4, 3000, -5800],
  [0, 5100, -4200], [1, 2600, -3400], [2, 4700, -2600], [3, 1200, -1800], [4, 5400, -1000],
  [1, 5600, 250], [2, 4400, 700], [3, 2900, 1150], [4, 6100, 1600], [0, BOOM_TARGET, BOOM_HIT_MS],
];
const BOOM_GUESSES = (() => {
  const seq = {};
  const dist = {};
  return BOOM_SEQ.map(([j, value, ms]) => {
    const pid = BOOM_BASE.finalists[j];
    const d = Math.abs(value - BOOM_TARGET);
    const was = dist[pid];
    dist[pid] = d;
    seq[pid] = (seq[pid] || 0) + 1;
    return { player_id: pid, seq: seq[pid], value, heat: boomHeat(value, BOOM_TARGET), trend: was == null ? null : d < was ? 'warmer' : d > was ? 'colder' : 'same', ms };
  });
})();
const BOOM_GUESS_SEC = 8;
function boomSnap(start, now) {
  const k = BOOM_GUESSES.filter((g) => start + g.ms <= now).length;
  return {
    sig: `b${k}`,
    build: () => {
      const hit = k === BOOM_GUESSES.length;
      // הבסיס – אותו משחק מההדגמה (שחקני הגמר, הניקוד; בפגיעה – המנצח והמספר), עם הניחושים של השוט
      const s = snap50('boom', { k: hit ? 999 : 0, openedAt: start - 14000 });
      const guesses = BOOM_GUESSES.slice(0, k).map(({ ms, ...g }) => ({ ...g, at: start + ms }));
      const deadlines = {};
      if (!hit) {
        s.boom.finalists.forEach((id) => {
          const mine = guesses.filter((g) => g.player_id === id);
          deadlines[id] = (mine.length ? mine[mine.length - 1].at : start) + 1200 + BOOM_GUESS_SEC * 1000 + 3000;
        });
      }
      s.boom = { ...s.boom, guesses, deadlines, out: [] };
      return s;
    },
  };
}

// ---- שחקנים להדמיות של שדה מוקשים ושל אש נגד קרח ----
const icon = (text, color) => ({ url: null, text, color });
const NO_AV = { url: null, text: null, color: null };
const BASE = {
  game: { id: 'reel', name: 'ערב 7-בום', join_code: '5050', status: 'live', settings: { eliminated_mode: 'out', exact_bonus: 200, boom_bonus: 500 } },
  yemotPhone: '077-2223344', total: 4, time_limit_sec: 20, responses: [], poll: null, elimination: null, boom: null,
  showLeaderboard: false, paused: null, opened_at: null, pre: null, intro: null, counts: { players: 0, active: 0, answered: 0 },
};
const player = (p, extra = {}) => ({ status: 'active', online: true, chapter_score: 0, evening_score: 0, chapter_wins: 0, rank: p.id, ...p, ...extra });

// ---- שדה מוקשים: נחום מקיש – תשובה נכונה (בוער!), ואז התור של חיים – והוא עולה על מוקש. קופא ונסדק ----
const MINES_PLAYERS = [
  { id: 1, name: 'משה כהן', avatar: icon('🦁', '#F6B042') },
  { id: 2, name: 'יעקב לוי', avatar: NO_AV },
  { id: 3, name: 'אברהם פרידמן', avatar: icon('📚', '#4FB3E8') },
  { id: 4, name: 'דוד רוזן', avatar: icon('🎻', '#8E44AD') },
  { id: 5, name: 'נחום קליין', avatar: icon('🌟', '#F2C14E') },
  { id: 6, name: 'חיים אדלר', avatar: icon('🍎', '#3D6B4F') },
].map((p) => player(p));
// זמני התצוגה (בשרת: mines.TIMING) – מקוצרים להדמיה. ההקשה הראשונה – רגע אחרי שהלוח נכנס
const MINES_TIMING = { press: 600, safe: 1000, gap: 200, mine: 2600 };
const MINES_SAFE_AT = 100;                                                    // נחום הקיש 3 – יהושפט (נכונה)
const MINES_TURN_AT = MINES_SAFE_AT + MINES_TIMING.press + MINES_TIMING.safe + MINES_TIMING.gap;
const MINES_MINE_AT = MINES_TURN_AT + 350;                                   // חיים הקיש 5 – שמואל (מוקש)
const MINES_FROZE_AT = MINES_MINE_AT + MINES_TIMING.press;                   // המוקש נחשף – חיים קופא
const MINES_SLOTS = ['שלמה', 'אליהו', 'יהושפט', 'נתן', 'שמואל', 'רחבעם', 'יואב', 'אסא', 'ישעיהו'];
function minesState(start, now) {
  const safeAt = start + MINES_SAFE_AT;
  const mineAt = start + MINES_MINE_AT;
  const boom = now >= mineAt;   // חיים כבר הקיש
  // מי בחוץ ומה נמצא – רק כשהמוקש נחשף (לא בזמן שהמשבצת "רועדת" – כדי לא לגלות לפני החשיפה)
  const froze = now >= start + MINES_FROZE_AT;
  const log = [
    { pid: 1, slot: 0, ok: true, text: 'דוד', at: safeAt - 30000 },
    { pid: 2, slot: 6, ok: true, text: 'שאול', at: safeAt - 22000 },
    { pid: 3, slot: 2, ok: false, text: 'אלישע', why: 'נביא', at: safeAt - 14000 },
    { pid: 4, slot: 7, ok: true, text: 'אחאב', at: safeAt - 6000 },
    { pid: 5, slot: 2, ok: true, text: 'יהושפט', why: '', at: safeAt },
  ];
  const board = [...MINES_SLOTS];
  board[2] = 'חזקיהו';   // המשבצת של יהושפט התמלאה מהמאגר
  let last = { pid: 5, slot: 2, ok: true, timeout: false, at: safeAt, text: 'יהושפט', why: '', fresh: true };
  if (boom) {
    log.push({ pid: 6, slot: 4, ok: false, text: 'שמואל', why: 'נביא ושופט – לא מלך', at: mineAt });
    board[4] = 'עוזיהו';
    last = { pid: 6, slot: 4, ok: false, timeout: false, at: mineAt, text: 'שמואל', why: 'נביא ושופט – לא מלך', fresh: true };
  }
  const out = froze ? [3, 6] : [3];
  return {
    ...BASE,
    stage: 'boom', index: 4,
    chapter: { number: 1, title: 'ערב פתיחה', item_no: 5, items: 5, boom_nos: [5], mines_nos: [5], elim_left: 0, winner_id: null, status: 'live' },
    question: { id: 905, number: 5, type: 'mines', text: 'מי מהם מלך על ישראל או על יהודה?', category: 'תנ״ך', options: [], answer_value: null },
    players: MINES_PLAYERS.map((p) => (out.includes(p.id) ? { ...p, status: 'eliminated' } : p)),
    mines: {
      points: 3000, sec: 10, mode: 'order', final: true, drawn: false,
      players: MINES_PLAYERS.map((p) => p.id), alive: MINES_PLAYERS.map((p) => p.id).filter((id) => !out.includes(id)), turns: {},
      board: board.map((text) => ({ text })),
      last, log,
      // אחרי כל הקשה השרת כבר קובע את התור הבא (אחרי זמן החשיפה)
      cur: boom ? 1 : 6,
      turn_at: boom ? mineAt + MINES_TIMING.press + MINES_TIMING.mine + MINES_TIMING.gap : start + MINES_TURN_AT,
      draw_from: null, eligible: null, deadline: null,
      board_at: safeAt - 38000, end_at: null,
      totals: { safe: 13, mines: 7, safe_found: 4, mines_found: froze ? 2 : 1 }, deck_left: froze ? 5 : 6, result: null,
      timing: MINES_TIMING,
    },
  };
}

// ---- אש נגד קרח: שתי הקבוצות מנחשות, מתחממות – ואחת פוגעת. סבב מספר, וסבב מילה ----
const TEAM_NAMES = ['משה כהן', 'יעקב לוי', 'אברהם פרידמן', 'יצחק ברגר', 'שמואל גולדברג', 'דוד רוזן', 'אליהו שפירא', 'נחום קליין', 'מנחם וייס', 'חיים אדלר'];
const TEAM_AV = [icon('🦁', '#F6B042'), NO_AV, icon('📚', '#4FB3E8'), { url: null, text: 'יצחק', color: '#22365A' }, NO_AV,
  icon('🎻', '#8E44AD'), { url: null, text: 'אלי', color: '#22365A' }, icon('🌟', '#F2C14E'), NO_AV, icon('🍎', '#3D6B4F')];
// לסירוגין: מספרים אי-זוגיים – אש, זוגיים – קרח
const TEAM_PLAYERS = TEAM_NAMES.map((name, i) => player({ id: i + 1, name, avatar: TEAM_AV[i] }, { team: i % 2 === 0 ? 'fire' : 'ice' }));
const teamOf = (pid) => TEAM_PLAYERS[pid - 1].team;

// חום של ניחוש מילה (כמו בשרת): אות במקום – 1, אות נכונה במקום אחר – חצי
function wordHeat(g, ans) {
  let exact = 0;
  const left = {};
  const rest = [];
  ans.forEach((a, i) => { if (g[i] === a) exact++; else { left[a] = (left[a] || 0) + 1; rest.push(g[i]); } });
  let mis = 0;
  for (const x of rest) if (left[x] > 0) { mis++; left[x]--; }
  return (exact + 0.5 * mis) / ans.length;
}
// המילה "גחלת": 9 משבצות (אותיות המילה + אותיות מיותרות), ans – המשבצות של המילה לפי הסדר
const WORD_TILES = ['ל', 'ש', 'ג', 'ק', 'ת', 'ר', 'ח', 'נ', 'מ'];
const WORD_ANS = [2, 6, 0, 4];
const WORD_BURN_SEC = 13;

// guesses: [שחקן, ניחוש (מספר / משבצות), ms מתחילת השוט]. hit – הניחוש האחרון, הפגיעה
const TEAM_ROUNDS = {
  number: {
    kind: 'number', index: 0, qid: 901, type: 'team_number', text: 'בן כמה היה מתושלח כשמת?', ago: 38000, answer: 969,
    score: { fire: 0, ice: 0 }, rounds: [],
    guesses: [
      [1, 500, -30000], [2, 250, -27000], [3, 640, -22000], [4, 420, -18000], [5, 700, -13000], [6, 610, -9000], [7, 760, -6000], [8, 690, -3000],
      [9, 810, 150], [10, 880, 500], [1, 905, 850], [4, 948, 1200], [5, 969, 1550],
    ],
  },
  word: {
    kind: 'word', index: 1, qid: 902, type: 'team_word', text: 'מה נשאר לוחש באש אחרי שהלהבה כבתה?', ago: 41000, word: 'גחלת',
    score: { fire: 1, ice: 0 }, rounds: [{ index: 0, team: 'fire', pid: 5, timeout: false }],
    // אותיות מיותרות שנשרפו (הקבוצה המובילה "שורפת" אות כל 13 שניות) – אחת מהן בזמן השוט
    burns: [{ tile: 3, by: 'fire', ms: -28000 }, { tile: 8, by: 'ice', ms: -15000 }, { tile: 1, by: 'fire', ms: 450 }],
    guesses: [
      [1, [7, 5, 1, 6], -36000], [2, [2, 5, 0, 7], -31000], [3, [6, 2, 0, 1], -24000], [4, [2, 6, 5, 7], -19000], [5, [2, 0, 6, 4], -9000],
      [6, [2, 6, 0, 5], 200], [7, [2, 6, 4, 0], 850], [9, [6, 2, 0, 4], 1200], [8, WORD_ANS, 1600],
    ],
  },
};
// הניחושים עם החום והמגמה (כמו שהשרת מחשב), פעם אחת לכל סבב
Object.values(TEAM_ROUNDS).forEach((R) => {
  const prev = {};
  R.evs = R.guesses.map(([pid, g, ms], i) => {
    const exact = i === R.guesses.length - 1;
    const heat = exact ? 1 : R.kind === 'word' ? wordHeat(g, WORD_ANS) : boomHeat(g, R.answer);
    const was = prev[pid];
    let trend = null;
    if (was) {
      if (R.kind === 'word') trend = heat > was.heat + 1e-9 ? 'warmer' : heat < was.heat - 1e-9 ? 'colder' : 'same';
      else {
        const a = Math.abs(was.g - R.answer);
        const b = Math.abs(g - R.answer);
        trend = b < a ? 'warmer' : b > a ? 'colder' : 'same';
      }
    }
    prev[pid] = { g, heat };
    return { pid, team: teamOf(pid), heat, trend, exact, seq: i + 1, ms };
  });
  R.hitMs = R.evs[R.evs.length - 1].ms;
});
const teamSig = (R, start, now) => R.evs.filter((e) => start + e.ms <= now).length + (R.burns || []).filter((b) => start + b.ms <= now).length * 100;

function teamState(R, start, now) {
  const startAt = start - R.ago;
  const evs = R.evs.filter((e) => start + e.ms <= now);
  const hit = evs.find((e) => e.exact) || null;
  const last = {};
  const best = { fire: null, ice: null };
  evs.forEach((e) => {
    const at = start + e.ms;
    last[e.pid] = { heat: e.heat, trend: e.trend, exact: e.exact, at };
    if (!best[e.team] || e.heat > best[e.team].heat + 1e-9) best[e.team] = { heat: e.heat, pid: e.pid, at };
  });
  const score = { ...R.score };
  const rounds = [...R.rounds];
  let result = null;
  if (hit) {
    score[hit.team] += 1;
    rounds.push({ index: R.index, team: hit.team, pid: hit.pid, timeout: false });
    result = { team: hit.team, pid: hit.pid, timeout: false, heat: 1, value: R.kind === 'word' ? R.word : String(R.answer), at: start + hit.ms, points: 100, bonus: 50 };
  }
  const team = {
    kind: R.kind, question_id: R.qid, index: R.index, sec: 90, points: 100, bonus: 50, final: false,
    start_at: startAt, end_at: startAt + 90000, players: TEAM_PLAYERS.map((p) => p.id),
    last, log: evs.slice(-12).map(({ ms, ...e }) => ({ ...e, at: start + ms })), guesses: evs.length, guessed: Object.keys(last).length, best, result,
  };
  if (R.kind === 'word') {
    const removed = {};
    const done = R.burns.filter((b) => start + b.ms <= now);
    done.forEach((b) => { removed[b.tile] = { by: b.by, at: start + b.ms }; });
    const next = R.burns.find((b) => start + b.ms > now);
    Object.assign(team, {
      length: WORD_ANS.length, tiles: WORD_TILES, burn_sec: WORD_BURN_SEC, removed,
      next_burn_at: hit ? null : next ? start + next.ms : start + done[done.length - 1].ms + WORD_BURN_SEC * 1000,
    });
    if (hit) Object.assign(team, { word: R.word, ans: WORD_ANS });
  } else {
    Object.assign(team, { digits: 3, range: { min: 1, max: 1000 }, unit: 'שנים' });
    if (hit) team.answer = R.answer;
  }
  return {
    ...BASE,
    stage: hit ? 'team_end' : 'team', index: R.index, opened_at: startAt,
    chapter: { number: 2, title: 'אש נגד קרח', item_no: R.index + 1, items: 3, boom_nos: [], team_nos: [1, 2, 3], team_only: true, elim: false, elim_left: 0, winner_id: null, status: 'live' },
    question: { id: R.qid, number: R.index + 1, type: R.type, text: R.text, category: 'תנ״ך', options: [], answer_value: null },
    players: TEAM_PLAYERS,
    teams: {
      mode: 'draw', who: 'all', counts: { fire: 5, ice: 5, none: 0 }, score, rounds,
      total: 3, played: rounds.length, show: false, drawn_at: null, waiting: [],
    },
    team,
  };
}

// ---- רצף השוטים (הסדר, המשך והכיתוב – ב-reelShots.js). שוט של כמה שלבים (אמריקאית: שאלה → חשיפה) – אותו מסך שממשיך ----
// cue – צלילים שבמשחק מגיעים מהמעבר אל הרגע הזה (ובשוט שנפתח באמצע הם לא היו נשמעים). music – עוצמת המנגינה
const BEHAVIOR = {
  card: {
    kind: 'stage', snap: (start) => ({ sig: 'c', build: () => snap50('boom-show', { openedAt: start }) }),
    cue: (ts) => { sound.play('boomIntro'); later(ts, 900, () => sound.play('boomBlast')); },
  },
  choice: {
    kind: 'stage', snap: choiceSnap, reel: { reveal: CHOICE_REVEAL, music: false },
    labelAt: (el) => (el >= CHOICE_OPEN_MS + CHOICE_REVEAL[2] ? '❄ ההדחה – קו הקרח תופס את האחרונים' : el >= CHOICE_OPEN_MS ? '🔥 החשיפה – מי קרוב לאש' : null),
    cue: () => sound.play('open'),
    music: () => 0.35,
  },
  poll: { kind: 'stage', snap: (start) => ({ sig: 'p', build: () => snap50('q2-poll_result', { openedAt: start }) }), cue: () => sound.play('reveal') },
  mines: { kind: 'mines', music: (el) => (el < MINES_FROZE_AT ? 0.5 : 0.15) },
  team: { kind: 'team', round: TEAM_ROUNDS.number, music: (el) => (el < TEAM_ROUNDS.number.hitMs ? 0.5 : 0.15) },
  word: { kind: 'team', round: TEAM_ROUNDS.word, music: (el) => (el < TEAM_ROUNDS.word.hitMs ? 0.5 : 0.15) },
  boom: {
    kind: 'stage', snap: boomSnap, reel: { hit: BOOM_HIT, music: false },
    labelAt: (el) => (el < BOOM_HIT_MS + 300 ? '💥 שאלת הבום – הגמר' : null),
    music: (el) => (el < BOOM_HIT_MS ? 0.7 : 0),
  },
};
const STAGE_REEL = { music: false };
const SETS = {
  home: REEL_SHOTS.map((s) => ({ ...s, ...BEHAVIOR[s.id] })),
  tour: TOUR_SHOTS.map((s) => ({ ...s, ...TOUR[s.id] })),
};

// הפרמטרים בכתובת: איזה סט, אילו קטעים, ומאיפה להתחיל
function readParams(own) {
  let q;
  try { q = new URLSearchParams(window.location.search); } catch { q = new URLSearchParams(); }
  const set = q.get('set') === 'tour' ? 'tour' : 'home';
  const only = (q.get('only') || '').split(',').map((x) => x.trim()).filter(Boolean);
  const all = own || SETS[set];
  const shots = only.length ? all.filter((s) => only.includes(s.id)) : all;
  const list = shots.length ? shots : all;
  const want = q.get('shot');
  const byId = list.findIndex((s) => s.id === want);
  const first = byId >= 0 ? byId : Number.isInteger(Number(want)) && list[Number(want)] ? Number(want) : null;
  const t = Math.max(0, Number(q.get('t')) || 0);
  // פחות תנועה: בדף הבית – מתוצאות הסקר (מסך רגוע); בקטעים הארוכים – מההתחלה
  const reducedStart = Math.max(0, list.findIndex((s) => s.id === 'poll'));
  return { set, shots: list, first, t, reducedStart };
}

// הדפדפן ביקש פחות תנועה: בלי הבזקים ובלי מעברים אוטומטיים – מתחילים מתוצאות הסקר ועוצרים כשהמסך נרגע
const reducedMotion = () => {
  try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
};
const embedded = () => {
  try { return window.parent !== window; } catch { return true; }
};
const tell = (msg) => {
  try { window.parent.postMessage({ type: 'reel-state', ...msg }, window.location.origin); } catch { /* ignore */ }
};

// set – קטעים מבחוץ במקום הסטים שכאן (OrgReel.jsx)
export default function Reel({ set: own = null }) {
  const reduced = useMemo(reducedMotion, []);
  const inFrame = useMemo(embedded, []);
  const params = useMemo(() => readParams(own), []);   // eslint-disable-line react-hooks/exhaustive-deps
  const SHOTS = params.shots;
  // i – השוט, start – מתי התחיל (שעון ההדמיה), n – מונה מעברים (מפתח לציור מחדש)
  const [cur, setCur] = useState(() => ({ i: params.first ?? (reduced ? params.reducedStart : 0), start: Date.now() - params.t, n: 0 }));
  const [paused, setPaused] = useState(false);
  const [hidden, setHidden] = useState(false);
  const frozenAt = useRef(null);
  const now = useCallback(() => frozenAt.current ?? Date.now(), []);
  const [, tick] = useState(0);
  const shot = SHOTS[cur.i];
  const asleep = hidden && !paused;   // מחוץ לתצוגה (ולא בהשהיה): לא מציירים כלום

  // כל שינוי במצב (השהיה / בתצוגה) – כאן, יחד עם תיקון הזמנים, כדי שהכול יתעדכן באותו ציור:
  // השהיה – השעון עומד (וגם האנימציות, ב-CSS), וכשממשיכים השוט ממשיך מאותה נקודה (כל הזמנים זזים קדימה).
  // חזרה לתצוגה אחרי שינה – השוט מתחיל מחדש.
  const ctl = useRef({ paused: false, hidden: false });
  const control = useCallback((patch) => {
    const was = ctl.current;
    const next = { paused: patch.paused ?? was.paused, hidden: patch.hidden ?? was.hidden };
    ctl.current = next;
    const t = Date.now();
    const slept = was.hidden && !was.paused;
    const sleeps = next.hidden && !next.paused;
    if (!was.paused && next.paused) frozenAt.current = t;
    if (was.paused && !next.paused) {
      const d = t - (frozenAt.current ?? t);
      frozenAt.current = null;
      if (!sleeps) setCur((c) => ({ ...c, start: c.start + d }));
    }
    if (slept && !sleeps) setCur((c) => ({ ...c, start: frozenAt.current ?? t, n: c.n + 1 }));
    setPaused(next.paused);
    setHidden(next.hidden);
  }, []);
  const go = useCallback((i) => {
    frozenAt.current = null;
    ctl.current = { ...ctl.current, paused: false };
    setPaused(false);
    setCur((c) => ({ i, start: Date.now(), n: c.n + 1 }));
  }, []);

  // ---- צלילים: כבויים עד שמפעילים מדף הבית. בהשהיה, מחוץ לתצוגה או בלשונית מוסתרת – שקט ----
  const [soundOn, setSoundOn] = useState(false);
  const [tabHidden, setTabHidden] = useState(() => document.hidden);
  const setSound = useCallback((on) => {
    sound.demoDefaults(!!on);
    if (on) sound.unlock();   // חייב לקרות בתוך הלחיצה – לכן הדף המטמיע קורא לכאן ישירות
    setSoundOn(!!on);
  }, []);
  useState(() => sound.demoDefaults(false));
  useEffect(() => {
    window.reelSound = setSound;
    const vis = () => setTabHidden(document.hidden);
    document.addEventListener('visibilitychange', vis);
    return () => {
      delete window.reelSound;
      document.removeEventListener('visibilitychange', vis);
      sound.music(0);
      sound.tension(null);
    };
  }, [setSound]);
  const audible = soundOn && !paused && !asleep && !tabHidden;
  useEffect(() => { sound.demoDefaults(audible); }, [audible]);

  // פעימה: snapshot חדש לפי הזמן, ומעבר לשוט הבא בסוף השוט (בפחות תנועה – רק בלחיצה)
  useEffect(() => {
    if (paused || asleep) return undefined;
    const t = setInterval(() => tick((x) => x + 1), 100);
    const next = reduced ? null : setTimeout(() => {
      setCur((c) => ({ i: (c.i + 1) % SHOTS.length, start: Date.now(), n: c.n + 1 }));
    }, Math.max(0, cur.start + shot.dur - Date.now()));
    return () => { clearInterval(t); clearTimeout(next); };
  }, [paused, asleep, cur, shot.dur, reduced, SHOTS.length]);
  // פחות תנועה: אחרי שהמסך נרגע – עוצרים (אפשר להמשיך בכפתור שבדף הבית)
  useEffect(() => {
    if (!reduced) return undefined;
    const t = setTimeout(() => control({ paused: true }), 2600);
    return () => clearTimeout(t);
  }, [reduced, cur.n, control]);

  // שליטה מהדף המטמיע – רק מאותו אתר
  useEffect(() => {
    const on = (e) => {
      if (e.origin !== window.location.origin || e.data?.type !== 'reel') return;
      const d = e.data;
      if (Number.isInteger(d.go) && SHOTS[d.go]) { go(d.go); return; }
      if (typeof d.goId === 'string') {
        const i = SHOTS.findIndex((s) => s.id === d.goId);
        if (i >= 0) { go(i); return; }
      }
      if (d.toggle) control({ paused: !ctl.current.paused });
      if (typeof d.hidden === 'boolean') control({ hidden: d.hidden });
      if (typeof d.sound === 'boolean') setSound(d.sound);
    };
    window.addEventListener('message', on);
    return () => window.removeEventListener('message', on);
  }, [control, go, setSound, SHOTS]);
  // השלב בקטע (בקטעים הארוכים): האחרון שהזמן שלו כבר הגיע
  const beat = shot.beats ? Math.max(0, shot.beats.filter((b) => now() - cur.start >= b).length - 1) : 0;
  useEffect(() => {
    if (inFrame) tell({ ready: true, paused, i: cur.i, id: shot.id, beat, n: cur.n, sound: soundOn });
  }, [inFrame, paused, cur.i, shot.id, beat, cur.n, soundOn]);

  // צלילי הפתיחה של השוט (רק כשהוא מתחיל – לא כשמפעילים צלילים באמצע)
  const audibleRef = useRef(audible);
  audibleRef.current = audible;
  useEffect(() => {
    if (!audibleRef.current || !shot.cue) return undefined;
    const ts = [];
    shot.cue(ts);
    return () => ts.forEach(clearTimeout);
  }, [cur.n]); // eslint-disable-line react-hooks/exhaustive-deps

  const el = now() - cur.start;
  // המנגינה: קצב אחד לאורך כל ההדמיה (לא מתחילה מחדש בכל הבזק), ושקט ברגע ההכרעה
  const musicLevel = shot.music ? shot.music(el) : 0.5;
  useEffect(() => { sound.music(musicLevel, 'boom'); }, [musicLevel]);

  // מצב המסמך של מסך ההקרנה (rem יחסי למסגרת). ScreenStage מסיר אותו כשהוא יוצא – לכן מחזירים בכל מעבר שוט
  useLayoutEffect(() => {
    document.documentElement.classList.add('sx-html', 'rl-html');
  }, [cur.i, cur.n]);
  useLayoutEffect(() => () => document.documentElement.classList.remove('sx-html', 'rl-html'), []);

  const label = shot.labelAt?.(el) || `${shot.icon} ${shot.label}`;
  const key = `${shot.id}:${cur.n}`;
  let view = null;
  if (asleep) view = null;
  else if (shot.kind === 'mines') view = <MinesShot key={key} start={cur.start} now={now} />;
  else if (shot.kind === 'team') view = <TeamShot key={key} round={shot.round} start={cur.start} now={now} />;
  else view = <StageShot key={key} shot={shot} start={cur.start} now={now} />;

  return (
    <div className={`rl-root${paused ? ' is-frozen' : ''}`}>
      {view}
      {!reduced && !asleep && <div className="rl-flash" key={`f${cur.n}`} aria-hidden />}
      {/* בדף הבית הכיתוב וההתקדמות מוצגים מתחת למסגרת (כפתורים). כאן – רק כשפותחים את הדף ישירות */}
      {!inFrame && (
        <>
          <div className="rl-label" key={`l${cur.n}:${label}`}>{label}</div>
          <div className="rl-progress" aria-hidden>
            {SHOTS.map((s, i) => (
              <i key={s.id} className={i < cur.i ? 'is-done' : i === cur.i ? 'is-cur' : ''}>
                {i === cur.i && <b key={cur.n} style={{ animationDuration: `${s.dur}ms` }} />}
              </i>
            ))}
          </div>
          <button type="button" className={`rl-sound${soundOn ? ' is-on' : ''}`} onClick={() => setSound(!soundOn)} aria-pressed={soundOn}>
            {soundOn ? '🔊' : '🔇'} {soundOn ? 'השתקה' : 'הפעלת צלילים'}
          </button>
        </>
      )}
    </div>
  );
}

// שוט של מסך ההקרנה הרגיל: snapshot מנתוני ההדגמה – נבנה מחדש רק כשמשהו בו משתנה (sig)
function StageShot({ shot, start, now }) {
  const { sig, build } = shot.snap(start, now());
  const state = useMemo(() => normalizeSnapshot(build()), [sig, start]); // eslint-disable-line react-hooks/exhaustive-deps
  const left = useLeft(state, now);
  return <Stage state={state} left={left} serverNow={now} reel={shot.reel || STAGE_REEL} />;
}

// המעטפת של מסך ההקרנה סביב שדה מוקשים / אש נגד קרח – כמו ב-ScreenStage (רקע, להבות, גחלים, פס הקוד)
function Shell({ cls, style, embers, state, children }) {
  return (
    <div className={`sx-root ${cls}`} style={style}>
      <div className="sx-bg" aria-hidden><i /><i /><i /></div>
      <div className="sx-grad" aria-hidden><i /></div>
      <ThermalEdges />
      <Embers n={embers} />
      <div className="sx-vignette" aria-hidden />
      <main className="sx-main">{children}</main>
      <InfoStrip state={state} />
    </div>
  );
}

function MinesShot({ start, now }) {
  const t = now();
  const step = (t >= start + MINES_MINE_AT ? 1 : 0) + (t >= start + MINES_FROZE_AT ? 1 : 0);
  const state = useMemo(() => minesState(start, t), [start, step]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Shell cls="sx-boom mn-root" style={{ '--temp': 0.5 }} embers={22} state={state}>
      <MinesView state={state} serverNow={now} />
    </Shell>
  );
}

function TeamShot({ round, start, now }) {
  const t = now();
  const sig = teamSig(round, start, t);
  const state = useMemo(() => teamState(round, start, t), [round, start, sig]); // eslint-disable-line react-hooks/exhaustive-deps
  const lead = teamLead(state);
  return (
    <Shell cls="fi-root rl-team" style={{ '--temp': (0.5 + lead * 0.4).toFixed(3), '--lead': lead.toFixed(3) }} embers={18} state={state}>
      <TeamView state={state} serverNow={now} />
    </Shell>
  );
}
