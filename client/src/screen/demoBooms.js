import { boomHeat } from '../admin/heat.js';
import { normalizeLetters, withFinal, wordSimilarity, wordTrend } from '../../../shared/wordScore.mjs';

// ===== סימולציות של שאלת סיום הפרק (בום מספר / בום מילה / שדה מוקשים) – להדמיות =====
// כל סימולציה נבנית פעם אחת (דטרמיניסטית לפי seed), והמצב בכל רגע נגזר מהזמן –
// בדיוק בצורת ה-snapshot של השרת (state.boom / state.mines), כך שהמסכים האמיתיים מציגים אותה.

export function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const shuffleR = (arr, R) => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};
export const gaussR = (R) => Math.sqrt(-2 * Math.log(R() + 1e-9)) * Math.cos(2 * Math.PI * R());

export const GUESS_SEC = 10;       // שעון אישי בבום
const PLAYBACK_MS = 1200;          // הערכת זמן השמעת המשוב בטלפון
const GRACE_MS = 3000;             // החסד שהשרת מוסיף לדדליין

function trendsOf(list, dist) {
  const prev = new Map();
  list.forEach((g) => {
    const d = dist(g);
    const p = prev.get(g.player_id);
    g.trend = p == null ? null : d < p - 1e-9 ? 'warmer' : d > p + 1e-9 ? 'colder' : 'same';
    prev.set(g.player_id, d);
  });
}

function deadlinesOf(finalists, guesses, startAt, sec) {
  const out = {};
  finalists.forEach((id) => {
    let last = null;
    for (const g of guesses) if (g.player_id === id) last = g;
    out[id] = (last ? last.at : startAt + 2200) + PLAYBACK_MS + sec * 1000 + GRACE_MS;
  });
  return out;
}

// ---------- בום מספר ----------
// finalists – ids · winner – מי פוגע · hitAt – ms מתחילת הבום
export function simNumberBoom({ finalists, winner, target, seed, hitAt }) {
  const R = mulberry32(seed);
  const list = [];
  finalists.forEach((pid) => {
    const sharp = pid === winner ? 0.42 : 0.5 + R() * 0.3;
    let t = 1500 + R() * 2600;
    let prev = null;
    while (t < hitAt - 600) {
      let g;
      if (prev == null) g = Math.round(target * (0.25 + R() * 1.9));
      else {
        const k = R() < 0.15 ? 1.2 + R() * 0.5 : sharp * (0.6 + R() * 0.6);
        g = Math.round(target + (prev - target) * k * (R() < 0.25 ? -1 : 1));
      }
      g = Math.max(1, g);
      if (g === target) g += R() < 0.5 ? 1 : -1;
      list.push({ player_id: pid, value: g, at: Math.round(t) });
      prev = g;
      t += 3300 + R() * 3200;
    }
  });
  return simGuesses({ finalists, winner, target, hitAt, list });
}
// הבום לפי ניחושים נתונים: [{ player_id, value, at }], והפוגע ב-hitAt
export function simGuesses({ finalists, winner, target, hitAt, list }) {
  list.push({ player_id: winner, value: target, at: hitAt, exact: true });
  list.sort((a, b) => a.at - b.at);
  const seq = {};
  list.forEach((g) => { seq[g.player_id] = (seq[g.player_id] || 0) + 1; g.seq = seq[g.player_id]; g.heat = boomHeat(g.value, target); });
  trendsOf(list, (g) => Math.abs(g.value - target));
  return { kind: 'number', finalists, winner, target, hitAt, guesses: list };
}

export function numberBoomAt(sim, startAt, now, { bonus = 500, sec = GUESS_SEC } = {}) {
  const el = now - startAt;
  const hit = el >= sim.hitAt;
  const guesses = sim.guesses.filter((g) => g.at <= el).map((g) => ({
    player_id: g.player_id, seq: g.seq, value: g.value, heat: g.heat, trend: g.trend, at: startAt + g.at,
  }));
  return {
    kind: 'number', finalists: sim.finalists, guess_sec: sec, guesses, deadlines: hit ? {} : deadlinesOf(sim.finalists, guesses, startAt, sec),
    out: [], winner_id: hit ? sim.winner : null, target: hit ? sim.target : null, bonus,
  };
}

// ---------- לוח האותיות (כמו teams.buildTiles: האותיות השונות של המילה + מסיחים, 9 מקשים) ----------
const ALEF_BET = 'שרלמנתקבדגהוזחטיכסעפצא';
const ABC = 'ETAOINSRHLDCUMFPGWYBVK';
// code (לא חובה) – קוד התשובה מהעורך: ספרה לכל אות, האותיות של המילה על המקשים האלה
export function wordBoard(word, decoys = '', R = Math.random, code = '') {
  const letters = normalizeLetters(word);
  const uniq = [...new Set(letters)];
  const latin = /[A-Z]/.test(letters.join(''));
  const own = [...new Set(normalizeLetters(decoys))].filter((l) => !uniq.includes(l) && /[A-Z]/.test(l) === latin);
  const fill = [...(latin ? ABC : ALEF_BET)].filter((l) => !uniq.includes(l) && !own.includes(l));
  const extra = [...own, ...shuffleR(fill, R)].slice(0, Math.max(0, 9 - uniq.length));
  let tiles;
  const c = String(code || '');
  const digitOf = new Map();
  const okCode = /^[1-9]+$/.test(c) && c.length === letters.length && letters.every((l, i) => {
    if (!digitOf.has(l)) digitOf.set(l, c[i]);
    return digitOf.get(l) === c[i];
  }) && new Set(digitOf.values()).size === digitOf.size;
  if (okCode) {
    tiles = Array.from({ length: 9 }, () => null);
    letters.forEach((l, i) => { tiles[Number(c[i]) - 1] = l; });
    const rest = shuffleR(extra, R);
    tiles = tiles.map((t) => t ?? rest.shift() ?? '');
  } else tiles = shuffleR([...uniq, ...extra], R);
  return { tiles, ans: letters.map((l) => tiles.indexOf(l)), length: letters.length, latin };
}
// ניחוש (אינדקסים בלוח) → מה שהשרת שולח: ספרות, המילה, סימון לכל אות ודמיון (shared/wordScore.mjs)
export function scoreKeys(keys, board, word) {
  const text = withFinal(keys.map((i) => board.tiles[i]));
  const s = wordSimilarity(text, word);
  return { digits: keys.map((i) => i + 1).join(''), text, marks: s.marks, score: s.score, percent: s.percent, exact: s.exact };
}
// ניחוש אקראי של שחקן: כל אות נכונה בהסתברות p (שאר האותיות – מקש אקראי)
export function guessKeys(board, p, R) {
  return board.ans.map((a) => (R() < p ? a : Math.floor(R() * 9)));
}

// ---------- בום מילה (docs/SPEC-modes.md §5, §7) ----------
// כל שחקן גמר מנחש שוב ושוב; החום = הדמיון למילה, המגמה – לעומת הניחוש הקודם שלו (warmer / colder / same).
// fail – אף אחד לא מפצח: כל אחד מפסיק לנחש בשלב מסוים ויוצא על זמן; בסוף המילה נחשפת.
export function simWordBoom({ finalists, winner, word, decoys = '', code = '', seed, hitAt, fail = false }) {
  const R = mulberry32(seed);
  const board = wordBoard(word, decoys, R, code);
  const list = [];
  const stopOf = new Map();
  const outAt = {};
  finalists.forEach((pid, i) => {
    const skill = pid === winner ? 1 : 0.65 + R() * 0.35;
    const stop = fail ? hitAt * (0.55 + 0.4 * ((i + 1) / finalists.length)) : hitAt - 600;
    stopOf.set(pid, stop);
    let t = 1700 + R() * 2600;
    let last = null;
    while (t < stop) {
      const p = Math.min(0.8, 0.12 + 0.72 * (t / hitAt) * skill);
      let g = guessKeys(board, p, R);
      if (g.every((v, k) => v === board.ans[k])) {
        const j = Math.floor(R() * g.length);
        g = g.map((v, k) => (k === j ? (v + 1 + Math.floor(R() * 8)) % 9 : v));
      }
      list.push({ player_id: pid, keys: g, at: Math.round(t) });
      last = t;
      t += 3800 + R() * 3000;
    }
    if (fail) outAt[pid] = Math.round((last ?? 2200) + PLAYBACK_MS + GUESS_SEC * 1000 + GRACE_MS);
  });
  if (!fail) list.push({ player_id: winner, keys: [...board.ans], at: hitAt, exact: true });
  list.sort((a, b) => a.at - b.at);
  const seq = {};
  const prev = {};
  list.forEach((g) => {
    seq[g.player_id] = (seq[g.player_id] || 0) + 1;
    g.seq = seq[g.player_id];
    Object.assign(g, scoreKeys(g.keys, board, word));
    g.heat = g.score;
    g.trend = wordTrend(prev[g.player_id], g.score);
    prev[g.player_id] = g.score;
  });
  const endAt = fail ? Math.max(...Object.values(outAt)) : hitAt;
  return { kind: 'word', finalists, winner: fail ? null : winner, word: withFinal(normalizeLetters(word)), board, hitAt: endAt, fail, outAt, guesses: list };
}

export function wordBoomAt(sim, startAt, now, { bonus = 500, sec = GUESS_SEC } = {}) {
  const el = now - startAt;
  const end = el >= sim.hitAt;
  const guesses = sim.guesses.filter((g) => g.at <= el).map((g) => ({
    player_id: g.player_id, seq: g.seq, value: g.digits, text: g.text, marks: g.marks, heat: g.heat, trend: g.trend, at: startAt + g.at,
  }));
  const out = sim.fail ? sim.finalists.filter((id) => sim.outAt[id] <= el) : [];
  const live = sim.finalists.filter((id) => !out.includes(id));
  return {
    kind: 'word', finalists: sim.finalists, guess_sec: sec, guesses,
    deadlines: end ? {} : deadlinesOf(live, guesses, startAt, sec),
    out, winner_id: end && !sim.fail ? sim.winner : null, bonus, target: null,
    board: { tiles: sim.board.tiles, length: sim.board.length, latin: sim.board.latin },
    word: end ? sim.word : null,
  };
}

// ---------- שדה מוקשים ----------
// זמני התצוגה – כמו ברירת המחדל במסך (MinesView: DEF_TIMING)
export const MINES_T = { board: 2600, draw: 2600, orderPad: 1300, orderStep: 320, gap: 700, press: 1400, safe: 1700, mine: 3200, clear: 2600 };
export const MINES_DECK = {
  text: 'מי מהם מלך על ישראל או על יהודה?',
  safe: ['דוד', 'שאול', 'שלמה', 'אחאב', 'יהושפט', 'חזקיהו', 'יאשיהו', 'רחבעם', 'עוזיהו', 'אסא', 'ירבעם', 'מנשה', 'יהוא', 'עמרי'],
  mines: [['שמואל', 'נביא ושופט – לא מלך'], ['אליהו', 'נביא'], ['אלישע', 'נביא'], ['יואב', 'שר הצבא של דוד'], ['נתן', 'נביא'], ['ישעיהו', 'נביא'],
    ['גדעון', 'שופט – סירב למלוך'], ['שמשון', 'שופט'], ['יונתן', 'בן שאול – לא מלך'], ['בועז', 'סבא רבא של דוד'], ['ירמיהו', 'נביא'], ['משה', 'מנהיג – לא מלך']],
};

// order – סדר התורות (ids) · winner – השורד היחיד בסוף
export function simMines({ order, winner, seed, points = 1000, deck = MINES_DECK, mode = 'order', sec = GUESS_SEC }) {
  const R = mulberry32(seed);
  const pool = shuffleR([
    ...deck.safe.map((text) => ({ text, ok: true, why: '' })),
    ...deck.mines.map(([text, why]) => ({ text, ok: false, why })),
  ], R);
  // הלוח הראשון: לפחות 3 נכונות ו-2 מוקשים (שיהיה מעניין)
  const board = pool.slice(0, 9);
  let next = 9;
  const n = order.length;
  const random = mode === 'random';
  let t = MINES_T.board + (random ? 0 : MINES_T.orderPad * 2 + n * MINES_T.orderStep + MINES_T.gap);
  const count = new Map(order.map((id) => [id, 0]));
  let alive = [...order];
  let idx = 0;
  const turns = [];
  let safeLeft = pool.filter((c) => c.ok).length;
  while (alive.length > 1 && turns.length < 60) {
    // בהגרלה, כמו במשחק: רק מי שקיבל הכי מעט תורות (או תור אחד יותר), אחרי "רולטה" על המסך
    const min = Math.min(...alive.map((x) => count.get(x)));
    const eligible = random ? alive.filter((x) => count.get(x) <= min + 1) : null;
    const pid = random ? eligible[Math.floor(R() * eligible.length)] : alive[idx % alive.length];
    const rolls = random && eligible.length > 1;
    const drawAt = t;
    if (random) t += rolls ? MINES_T.draw : MINES_T.gap;
    count.set(pid, count.get(pid) + 1);
    const mineSlots = board.map((c, k) => (c && !c.ok ? k : -1)).filter((k) => k >= 0);
    const safeSlots = board.map((c, k) => (c && c.ok ? k : -1)).filter((k) => k >= 0);
    if (!safeSlots.length && !mineSlots.length) break;
    const wantMine = pid !== winner && mineSlots.length && (R() < 0.34 + turns.length * 0.025 || !safeSlots.length);
    if (pid === winner && !safeSlots.length) break;
    const slot = wantMine ? mineSlots[Math.floor(R() * mineSlots.length)] : safeSlots[Math.floor(R() * safeSlots.length)];
    const cell = board[slot];
    const refill = next < pool.length ? pool[next++] : null;
    const think = 1200 + R() * 2000;
    turns.push({ pid, drawAt: rolls ? Math.round(drawAt) : null, eligible: rolls ? eligible : null, turnAt: Math.round(t), at: Math.round(t + think), slot, ok: cell.ok, text: cell.text, why: cell.why, refill });
    board[slot] = refill;
    if (cell.ok) { safeLeft--; idx++; } else alive = alive.filter((x) => x !== pid);
    t += think + MINES_T.press + (cell.ok ? MINES_T.safe : MINES_T.mine) + (random ? 0 : MINES_T.gap);
    if (!safeLeft) break;
  }
  const lastT = turns[turns.length - 1];
  const endAt = lastT ? lastT.at + MINES_T.press + (lastT.ok ? MINES_T.safe : MINES_T.mine) : t;
  return {
    order, winner: alive.length === 1 ? alive[0] : winner, survivors: alive, turns, first: pool.slice(0, 9), pool, endAt, points, mode, sec,
    totals: { safe: pool.filter((c) => c.ok).length, mines: pool.filter((c) => !c.ok).length },
    duration: endAt + MINES_T.clear,
  };
}

// state.mines ברגע now. boardAt – מתי הלוח נכנס (ms, שעון "שרת")
export function minesAt(sim, boardAt, now) {
  const done = sim.turns.filter((tr) => boardAt + tr.at <= now);
  const board = sim.first.slice();
  done.forEach((tr) => { board[tr.slot] = tr.refill; });
  const log = done.map((tr) => ({ pid: tr.pid, slot: tr.slot, ok: tr.ok, text: tr.text, why: tr.why, at: boardAt + tr.at, timeout: false }));
  const frozen = done.filter((tr) => !tr.ok && boardAt + tr.at + MINES_T.press <= now).map((tr) => tr.pid);
  const nextTurn = sim.turns[done.length] || null;
  const allDone = done.length === sim.turns.length;
  const endAt = allDone ? boardAt + sim.endAt : null;
  const lastLog = log[log.length - 1];
  return {
    points: sim.points, sec: sim.sec, mode: sim.mode, final: true, drawn: false,
    players: sim.order, alive: sim.order.filter((id) => !frozen.includes(id)), turns: {},
    board: board.map((c) => (c ? { text: c.text } : null)),
    last: lastLog ? { ...lastLog, fresh: true } : null, log,
    cur: nextTurn ? nextTurn.pid : null,
    turn_at: nextTurn ? boardAt + nextTurn.turnAt : null,
    draw_from: nextTurn?.drawAt != null ? boardAt + nextTurn.drawAt : null, eligible: nextTurn?.eligible || null,
    deadline: nextTurn ? boardAt + nextTurn.turnAt + sim.sec * 1000 + GRACE_MS : null,
    board_at: boardAt, end_at: endAt,
    totals: { ...sim.totals, safe_found: log.filter((e) => e.ok).length, mines_found: frozen.length },
    deck_left: Math.max(0, sim.pool.length - 9 - done.length),
    result: endAt != null && now >= endAt + MINES_T.clear ? { survivors: sim.survivors, share: Math.round(sim.points / Math.max(1, sim.survivors.length)) } : null,
    frozen,
  };
}
