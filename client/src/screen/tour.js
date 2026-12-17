import { SCENARIOS } from './demo.js';
import { sound } from './sound.js';
import { boomHeat } from '../admin/heat.js';

// ===== הדמיה ארוכה לדף "השאלות המיוחדות" (/screen/reel?set=tour) =====
// לכל סוג שאלה מיוחד – קטע אחד שמראה את כל המהלך שלו מההתחלה ועד ההכרעה, באותו מסך הקרנה (ScreenStage):
//   boom  – כרטיס "בום!" והשאלה → שני שחקני הגמר מנחשים (מדחום, התחמם / התקרר) → פגיעה → מנצח הפרק
//   mines – כרטיס שדה המוקשים → הלוח והגרלת הסדר → תורות: נכונה, מוקש, נכונה, נכונה → השורדים מתחלקים בנקודות
//   teams – האולם מתחלק לשתי קבוצות (הגרלה) → כרטיס הסבב → כולם מנחשים מספר → פגיעה → הסבב לקבוצה
//   word  – כרטיס הסבב (רמז) → לוח 9 האותיות, ניחושים ואותיות שנשרפות → פגיעה → המילה נחשפת
// כל קטע הוא פונקציה של הזמן מתחילתו (snap) – כמו בשרת: start_at / at / end_at – כך קפיצה לשנייה מסוימת נותנת תמיד אותה תמונה.
// beats – הזמנים (ms) שבהם מתחיל כל אחד מ-4 השלבים שבכרטיס ההסבר בדף (הדף מדגיש את השלב שעל המסך עכשיו).
// האורך של כל קטע (dur) – ב-reelShots.js (TOUR_SHOTS); חייב להתאים לזמנים כאן.

const PHONE = '077-2223344';
const icon = (text, color) => ({ url: null, text, color });
const NO_AV = { url: null, text: null, color: null };
const player = (p, extra = {}) => ({ status: 'active', online: true, chapter_score: 0, evening_score: 0, chapter_wins: 0, rank: p.id, ...p, ...extra });
const GAME = {
  id: 'tour', name: 'ערב 7-בום', join_code: '5050', status: 'live',
  settings: { eliminated_mode: 'out', exact_bonus: 200, boom_bonus: 500, boom_guess_sec: 10, team_mode: 'draw', team_who: 'all' },
};
const BASE = {
  game: GAME, yemotPhone: PHONE, responses: [], poll: null, elimination: null, boom: null, mines: null, teams: null, team: null,
  showLeaderboard: false, paused: null, pre: null, intro: null,
};

// ---------------------------------------------------------------- 💥 בום
// אותו פרק של ההדגמה (‎/screen/demo, 10 שחקנים): שני שחקני הגמר, המספר הסודי 4271, 9 ניחושים לסירוגין – האחרון פוגע
const D10 = SCENARIOS.demo;
const stepOf = (id) => D10.STEPS.findIndex((s) => s.id === id);
const BOOM_CARD = 3300;                       // כרטיס "בום!" (כמו pre.card_ms בשרת)
const BOOM_Q = 3200;                          // השאלה על המסך עם הטיימר
const BOOM_OPEN = BOOM_CARD + BOOM_Q;         // 6500 – הניחושים נפתחים
const BOOM_FIRST = 1500;                      // הניחוש הראשון – אחרי שנייה וחצי
const BOOM_STEP = 1300;                       // ניחוש כל 1.3 שניות
const BOOM_N = 9;                             // מספר הניחושים בתרחיש (הפגיעה – האחרון)
const BOOM_HIT = BOOM_OPEN + BOOM_FIRST + (BOOM_N - 1) * BOOM_STEP;   // 18400
const BOOM_END = BOOM_HIT + 5600;             // מסך סוף הפרק: המנצח
const boomTimes = (start) => Array.from({ length: BOOM_N }, (_, i) => start + BOOM_OPEN + BOOM_FIRST + i * BOOM_STEP);
const d10 = (id, start, extra) => D10.buildSnapshot({ stepIdx: stepOf(id), k: 0, lobbyCount: 10, openedAt: start, mode: 'out', times: [], lb: false, ...extra });

function boomSnap(start, now) {
  const el = now - start;
  if (el < BOOM_OPEN) {
    return {
      sig: 'show',
      build: () => {
        const s = d10('boom-show', start);
        return { ...s, pre: { ...s.pre, sec: BOOM_Q / 1000, card_ms: BOOM_CARD, ends_at: start + BOOM_OPEN } };
      },
    };
  }
  if (el >= BOOM_END) return { sig: 'end', build: () => d10('chapter-end', start, { openedAt: start + BOOM_OPEN, times: boomTimes(start) }) };
  const times = boomTimes(start);
  const k = times.filter((t) => t <= now).length;
  return { sig: `b${k}`, build: () => d10('boom', start, { k, openedAt: start + BOOM_OPEN, times }) };
}

// ---------------------------------------------------------------- 💣 שדה מוקשים
// 4 מתמודדים, 3 תשובות נכונות ו-10 מוקשים במאגר. משה – נכונה, יעקב – מוקש (קופא), אברהם ונחום – נכונות → 3 שורדים
const MINES_PLAYERS = [
  { id: 1, name: 'משה כהן', avatar: icon('🦁', '#F6B042') },
  { id: 2, name: 'יעקב לוי', avatar: NO_AV },
  { id: 3, name: 'אברהם פרידמן', avatar: icon('📚', '#4FB3E8') },
  { id: 4, name: 'נחום קליין', avatar: icon('🌟', '#F2C14E') },
].map((p) => player(p));
// זמני התצוגה (בשרת: mines.TIMING) – מקוצרים מעט
const MT = { board: 2200, orderPad: 500, orderStep: 250, draw: 2600, gap: 300, press: 800, safe: 1300, mine: 2400, clear: 1800 };
const M_BOARD = 2800;                                                      // הלוח נכנס (לפני זה – כרטיס שדה המוקשים)
const M_ORDER_END = M_BOARD + MT.board + MT.orderPad * 2 + 4 * MT.orderStep;   // 7000 – התור הראשון
const M_WAIT = 900;                                                        // כמה זמן עד שהמתמודד מקיש
// הלוח: 9 תשובות בסידור של מקשי הטלפון (ok – נכונה, why – למה זה מוקש)
const M_BOARD_START = [
  { text: 'שלמה', ok: true }, { text: 'אליהו', ok: false, why: 'נביא' }, { text: 'יהושפט', ok: true },
  { text: 'נתן', ok: false, why: 'נביא' }, { text: 'שמואל', ok: false, why: 'נביא ושופט – לא מלך' }, { text: 'יואב', ok: false, why: 'שר הצבא של דוד' },
  { text: 'עובדיה', ok: false, why: 'נביא' }, { text: 'אסא', ok: true }, { text: 'ישעיהו', ok: false, why: 'נביא' },
];
// התורות: מי, איזו משבצת, ומה עולה מהמאגר במקום התשובה שנחשפה
const M_TURNS = [
  { pid: 1, slot: 0, refill: { text: 'אחיתופל', ok: false, why: 'יועץ של דוד' } },
  { pid: 2, slot: 4, refill: { text: 'גדעון', ok: false, why: 'שופט' } },
  { pid: 3, slot: 2, refill: { text: 'דבורה', ok: false, why: 'נביאה ושופטת' } },
  { pid: 4, slot: 7, refill: { text: 'עמוס', ok: false, why: 'נביא' } },
];
// לוח הזמנים של התורות: התור מתחיל (turn) → הקשה (press) → החשיפה (reveal) → נגמרת (done)
const M_SCHED = (() => {
  let turn = M_ORDER_END;
  return M_TURNS.map((x) => {
    const ok = M_BOARD_START[x.slot].ok;
    const press = turn + M_WAIT;
    const reveal = press + MT.press;
    const done = reveal + (ok ? MT.safe : MT.mine);
    const row = { ...x, ok, turn, press, reveal, done };
    turn = done + MT.gap;
    return row;
  });
})();
const M_LAST = M_SCHED[M_SCHED.length - 1];
const M_RESULT = M_LAST.done + MT.clear;     // 22800 – השורדים
const M_EVENTS = M_SCHED.flatMap((x) => [x.press, x.reveal]).concat(M_RESULT);
const M_POINTS = 3000;
const M_SAFE = M_BOARD_START.filter((c) => c.ok).length;

function minesState(start, now) {
  const el = now - start;
  const pressed = M_SCHED.filter((x) => el >= x.press);
  const revealed = M_SCHED.filter((x) => el >= x.reveal);
  const out = revealed.filter((x) => !x.ok).map((x) => x.pid);
  const alive = MINES_PLAYERS.map((p) => p.id).filter((id) => !out.includes(id));
  const board = M_BOARD_START.map((c) => ({ ...c }));
  pressed.forEach((x) => { board[x.slot] = { ...x.refill }; });
  const ended = pressed.length === M_SCHED.length;
  const result = el >= M_RESULT ? { survivors: alive, share: Math.round(M_POINTS / alive.length) } : null;
  const last = pressed.length ? pressed[pressed.length - 1] : null;
  const next = M_SCHED[pressed.length] || null;
  const safeFound = revealed.filter((x) => x.ok).length;
  const minesFound = revealed.length - safeFound;
  return {
    ...BASE,
    server_now: now, total: 7, time_limit_sec: null, stage: 'boom', index: 6, opened_at: start,
    chapter: { number: 1, title: 'ערב פתיחה', first: false, first_index: 0, item_no: 7, items: 7, boom_nos: [7], mines_nos: [7], elim_left: 0, winner_id: null, status: 'live' },
    question: { id: 905, number: 7, type: 'mines', text: 'מי מהם מלך על ישראל או על יהודה?', category: 'תנ״ך', options: [], answer_value: null },
    players: MINES_PLAYERS.map((p) => (out.includes(p.id) ? { ...p, status: 'eliminated' } : p)),
    counts: { players: MINES_PLAYERS.length, active: alive.length, answered: 0 },
    mines: {
      points: M_POINTS, sec: 10, mode: 'order', final: true, drawn: false,
      players: MINES_PLAYERS.map((p) => p.id), alive, turns: {},
      // המסך מגלה מה נכונה ומה מוקש רק בסוף הלוח (בזמן המשחק – רק הטקסט)
      board: board.map((c) => (ended ? c : { text: c.text })),
      last: last ? { pid: last.pid, slot: last.slot, ok: last.ok, timeout: false, at: start + last.press, text: M_BOARD_START[last.slot].text, why: M_BOARD_START[last.slot].why || '', fresh: true } : null,
      log: pressed.map((x) => ({ pid: x.pid, slot: x.slot, ok: x.ok, text: M_BOARD_START[x.slot].text, why: M_BOARD_START[x.slot].why || '', at: start + x.press })),
      cur: next ? next.pid : null,
      turn_at: next ? start + next.turn : null,
      draw_from: null, eligible: null, deadline: null,
      board_at: start + M_BOARD, end_at: ended ? start + M_LAST.done : null,
      totals: { safe: M_SAFE, mines: 10, safe_found: safeFound, mines_found: minesFound }, deck_left: 4 - pressed.length,
      result, timing: MT,
    },
  };
}
const minesSnap = (start, now) => {
  const k = M_EVENTS.filter((t) => now - start >= t).length;
  return { sig: `m${k}`, build: () => minesState(start, now) };
};

// ---------------------------------------------------------------- 🔥❄ אש נגד קרח (מספר) ו-🔤 ניחוש מילה
// 10 שחקנים, לסירוגין: מספרים אי-זוגיים – אש, זוגיים – קרח
const TEAM_NAMES = ['משה כהן', 'יעקב לוי', 'אברהם פרידמן', 'יצחק ברגר', 'שמואל גולדברג', 'דוד רוזן', 'אליהו שפירא', 'נחום קליין', 'מנחם וייס', 'חיים אדלר'];
const TEAM_AV = [icon('🦁', '#F6B042'), NO_AV, icon('📚', '#4FB3E8'), { url: null, text: 'יצחק', color: '#16A085' }, NO_AV,
  icon('🎻', '#8E44AD'), { url: null, text: 'אלי', color: '#8E44AD' }, icon('🌟', '#F2C14E'), NO_AV, icon('🍎', '#3D6B4F')];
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
const WORD_TILES = ['ל', 'ש', 'ג', 'ק', 'ת', 'ר', 'ח', 'נ', 'מ'];
const WORD_ANS = [2, 6, 0, 4];   // ג-ח-ל-ת

// הסבב: split – מתחיל ב"האולם מתחלק" (הגרלת הקבוצות); show – הכרטיס; play – הסבב החי; guesses: [שחקן, ניחוש, ms מתחילת הסבב]
const ROUNDS = {
  teams: {
    kind: 'number', type: 'team_number', index: 0, qid: 901, text: 'בן כמה היה מתושלח כשמת?', answer: 969,
    split: 6000, show: 3800, before: { fire: 0, ice: 0 }, rounds: [],
    guesses: [
      [1, 500, 1100], [2, 250, 1600], [3, 640, 2400], [4, 420, 2900], [5, 700, 3600], [6, 610, 4100], [7, 760, 4800],
      [8, 690, 5300], [9, 810, 5900], [10, 880, 6400], [1, 905, 7000], [4, 948, 7600], [5, 969, 8300],
    ],
  },
  word: {
    kind: 'word', type: 'team_word', index: 1, qid: 902, text: 'מה נשאר לוחש באש אחרי שהלהבה כבתה?', word: 'גחלת',
    split: 0, show: 4200, before: { fire: 1, ice: 0 }, rounds: [{ index: 0, team: 'fire', pid: 5, timeout: false }],
    burnSec: 5, burns: [{ tile: 3, ms: 5000 }, { tile: 8, ms: 10000 }],
    guesses: [
      [1, [7, 5, 1, 6], 1000], [2, [2, 5, 0, 7], 1700], [3, [6, 2, 0, 1], 2500], [4, [2, 6, 5, 7], 3300], [5, [2, 0, 6, 4], 4200],
      [6, [2, 6, 0, 5], 5800], [7, [2, 6, 4, 0], 6900], [9, [6, 2, 0, 4], 8200], [10, [2, 6, 0, 7], 9200], [8, WORD_ANS, 11300],
    ],
  },
};
const HIT_MS = 3400;      // TeamView: הבזק הפגיעה לפני מסך התוצאה
const RESULT_HOLD = 5200; // כמה זמן תוצאת הסבב על המסך
Object.values(ROUNDS).forEach((R) => {
  R.playAt = R.split + R.show;
  const prev = {};
  const best = { fire: -1, ice: -1 };
  R.evs = R.guesses.map(([pid, g, ms], i) => {
    const exact = i === R.guesses.length - 1;
    const heat = exact ? 1 : R.kind === 'word' ? wordHeat(g, WORD_ANS) : boomHeat(g, R.answer);
    const was = prev[pid];
    let trend = null;
    if (was) {
      if (R.kind === 'word') trend = heat > was.heat + 1e-9 ? 'warmer' : heat < was.heat - 1e-9 ? 'colder' : 'same';
      else trend = Math.abs(g - R.answer) < Math.abs(was.g - R.answer) ? 'warmer' : Math.abs(g - R.answer) > Math.abs(was.g - R.answer) ? 'colder' : 'same';
    }
    prev[pid] = { g, heat };
    return { pid, team: teamOf(pid), heat, trend, exact, seq: i + 1, ms };
  });
  // מי מעלימה כל אות: הקבוצה שהניחוש הכי קרוב שלה גבוה יותר באותו רגע
  (R.burns || []).forEach((b) => {
    best.fire = -1; best.ice = -1;
    R.evs.filter((e) => e.ms <= b.ms).forEach((e) => { best[e.team] = Math.max(best[e.team], e.heat); });
    b.by = best.fire >= best.ice ? 'fire' : 'ice';
  });
  R.hitMs = R.evs[R.evs.length - 1].ms;
  R.hitAt = R.playAt + R.hitMs;                    // מתחילת הקטע
  R.end = R.hitAt + HIT_MS + RESULT_HOLD;
});

function teamState(R, start, now) {
  const el = now - start;
  const playAt = start + R.playAt;
  const stage = el < R.split ? 'teams' : el < R.playAt ? 'show' : el < R.hitAt ? 'team' : 'team_end';
  const live = stage === 'team' || stage === 'team_end';
  const evs = live ? R.evs.filter((e) => playAt + e.ms <= now) : [];
  const hit = evs.find((e) => e.exact) || null;
  const last = {};
  const best = { fire: null, ice: null };
  evs.forEach((e) => {
    const at = playAt + e.ms;
    last[e.pid] = { heat: e.heat, trend: e.trend, exact: e.exact, at };
    if (!best[e.team] || e.heat > best[e.team].heat + 1e-9) best[e.team] = { heat: e.heat, pid: e.pid, at };
  });
  const score = { ...R.before };
  const rounds = [...R.rounds];
  let result = null;
  if (hit) {
    score[hit.team] += 1;
    rounds.push({ index: R.index, team: hit.team, pid: hit.pid, timeout: false });
    result = { team: hit.team, pid: hit.pid, timeout: false, heat: 1, value: R.kind === 'word' ? R.word : String(R.answer), at: playAt + hit.ms, points: 100, bonus: 50 };
  }
  const team = {
    kind: R.kind, question_id: R.qid, index: R.index, sec: 90, points: 100, bonus: 50, final: false,
    start_at: live ? playAt : null, end_at: live ? playAt + 90000 : null, players: TEAM_PLAYERS.map((p) => p.id),
    last, log: evs.slice(-12).map(({ ms, ...e }) => ({ ...e, at: playAt + ms })), guesses: evs.length, guessed: Object.keys(last).length, best, result,
  };
  if (R.kind === 'word') {
    const done = live ? R.burns.filter((b) => playAt + b.ms <= now) : [];
    const removed = Object.fromEntries(done.map((b) => [b.tile, { by: b.by, at: playAt + b.ms }]));
    const next = R.burns.find((b) => playAt + b.ms > now);
    Object.assign(team, {
      length: WORD_ANS.length, tiles: live ? WORD_TILES : null, burn_sec: R.burnSec, removed,
      next_burn_at: live && !hit ? (next ? playAt + next.ms : playAt + done[done.length - 1].ms + R.burnSec * 1000) : null,
    });
    if (hit) Object.assign(team, { word: R.word, ans: WORD_ANS });
  } else {
    Object.assign(team, { digits: 3, range: { min: 1, max: 1000 }, unit: 'שנים' });
    if (hit) team.answer = R.answer;
  }
  // לפני הסבב: הקבוצות (עם הטיימר שלהן) ואחר כך כרטיס הסבב – עם טיימר עד הפתיחה
  const pre = stage === 'teams' ? { sec: R.split / 1000, card_ms: 0, ends_at: start + R.split, next: 'show', answers_at: null, warning: null }
    : stage === 'show' ? { sec: R.show / 1000, card_ms: 0, ends_at: playAt, next: 'team', answers_at: null, warning: null } : null;
  return {
    ...BASE,
    server_now: now, total: 3, time_limit_sec: 90, stage, index: R.index, opened_at: stage === 'teams' ? start : stage === 'show' ? start + R.split : playAt, pre,
    chapter: { number: 2, title: 'אש נגד קרח', first: false, first_index: 0, item_no: R.index + 1, items: 3, boom_nos: [], team_nos: [1, 2, 3], team_only: true, elim: false, elim_left: 0, winner_id: null, status: 'live' },
    question: { id: R.qid, number: R.index + 1, type: R.type, text: R.text, category: 'תנ״ך', options: [], answer_value: null },
    players: TEAM_PLAYERS,
    counts: { players: TEAM_PLAYERS.length, active: TEAM_PLAYERS.length, answered: 0 },
    teams: {
      mode: 'draw', who: 'all', counts: { fire: 5, ice: 5, none: 0 }, score, rounds,
      total: 3, played: rounds.length, show: false, drawn_at: R.split ? start : start - 120000, waiting: [],
    },
    team,
  };
}
const teamSnap = (R) => (start, now) => {
  const el = now - start;
  const k = R.evs.filter((e) => el >= R.playAt + e.ms).length + (R.burns || []).filter((b) => el >= R.playAt + b.ms).length * 100;
  const st = el < R.split ? 't' : el < R.playAt ? 's' : 'p';
  return { sig: `${st}${k}`, build: () => teamState(R, start, now) };
};

// ---------------------------------------------------------------- הקטעים
// kind 'stage' – מסך ההקרנה המלא (ScreenStage). music – עוצמת המנגינה לפי הזמן (שקט ברגע ההכרעה). cue – צלילי הפתיחה של הקטע
const LATER = (list, ms, fn) => list.push(setTimeout(fn, ms));
export const TOUR = {
  boom: {
    kind: 'stage', snap: boomSnap, reel: { music: false },
    beats: [0, BOOM_OPEN, BOOM_OPEN + BOOM_FIRST + 4 * BOOM_STEP, BOOM_HIT],
    music: (el) => (el < BOOM_OPEN ? 0.35 : el < BOOM_HIT ? 0.7 : 0),
    cue: (ts) => { sound.play('boomIntro'); LATER(ts, 900, () => sound.play('boomBlast')); },
  },
  mines: {
    kind: 'stage', snap: minesSnap, reel: { music: false },
    beats: [0, M_ORDER_END, M_SCHED[1].press, M_LAST.done],
    music: (el) => (el < M_LAST.reveal ? 0.5 : 0.15),
    cue: (ts) => { sound.play('boomIntro'); LATER(ts, 900, () => sound.play('boomBlast')); },
  },
  teams: {
    kind: 'stage', snap: teamSnap(ROUNDS.teams), reel: { music: false },
    beats: [0, ROUNDS.teams.split, ROUNDS.teams.playAt + 3600, ROUNDS.teams.hitAt],
    music: (el) => (el < ROUNDS.teams.hitAt ? 0.5 : 0.15),
    cue: () => sound.play('drum'),
  },
  word: {
    kind: 'stage', snap: teamSnap(ROUNDS.word), reel: { music: false },
    beats: [0, ROUNDS.word.playAt, ROUNDS.word.playAt + ROUNDS.word.burns[0].ms, ROUNDS.word.hitAt],
    music: (el) => (el < ROUNDS.word.hitAt ? 0.5 : 0.15),
    cue: () => sound.play('whoosh'),
  },
};
// האורך המינימלי של כל קטע (לבדיקה מול TOUR_SHOTS.dur): עד סוף ההכרעה
export const TOUR_MIN_DUR = { boom: BOOM_END + 4500, mines: M_RESULT + 3800, teams: ROUNDS.teams.end, word: ROUNDS.word.end };
