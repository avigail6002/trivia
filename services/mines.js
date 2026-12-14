// "שדה מוקשים" במשחק החי: הלוגיקה של הלוח והתורות – בלי מסד ובלי שעון אמיתי (כל פעולה מקבלת now).
// המצב נשמר כ-JSON ב-chapters.mines (ראו services/game.js), כך שאחרי אתחול של השרת הלוח ממשיך בדיוק מאותו מקום.
// כל פעולה מחזירה מצב חדש (לא משנה את הקיים).
//
// החוקים (כמו בהדמיה – client/src/screen/MinesDemo.jsx):
// · מאגר של תשובות – נכונות ומוקשים. על הלוח 9 בכל רגע (מקשים 1–9). כל תשובה שנחשפת מתחלפת באחרת מהמאגר,
//   ואף פעם לא כל הלוח מוקשים: כשאין על הלוח תשובה נכונה – המשבצת החדשה נכונה (כל עוד נשארו כאלה).
// · שחקן בתורו מקיש ספרה. נכונה – ממשיך לשחק. מוקש, או לא הקיש בזמן – קופא ויוצא.
// · נגמר כשאין שורדים, כשכל התשובות הנכונות נמצאו, או כשלא נשארו מוקשים (אין יותר סיכון).
//   השורדים מתחלקים בנקודות של השאלה; אין שורדים – אף אחד לא זוכה.
// · סדר התורות: order – נקבע בהגרלה בתחילת השאלה ונשמר עד הסוף.
//   random – לפני כל תור מגרילים, רק בין מי שהיו הכי מעט פעמים בתור (או פעם אחת יותר):
//   אף אחד לא מקבל תור שלישי לפני שכולם היו לפחות פעם אחת.

const CELLS = 9;

// זמני ההצגה במסך (מילישניות). השרת מחכה להם לפני התור הבא, כדי שהמסך והטלפונים יהיו מתואמים
const TIMING = Object.freeze({
  board: 2600,                       // הלוח נכנס למסך
  orderPad: 1300, orderStep: 320,    // הגרלת סדר התורות: פתיחה, שחקן כל 320, וסגירה
  draw: 2600,                        // "רולטה" לפני תור בהגרלה
  gap: 700,                          // בין תור לתור (לפי הסדר)
  press: 1400,                       // ההקשה התקבלה – המשבצת רועדת עד החשיפה
  safe: 1700,                        // תשובה נכונה "בוערת" על המסך
  mine: 3200,                        // מוקש / לא הקיש בזמן – קופא
  clear: 2600,                       // סוף הלוח ("כל התשובות הנכונות נמצאו") לפני חלוקת הנקודות
});
const orderMs = (n) => TIMING.orderPad * 2 + n * TIMING.orderStep;

// ---------- אקראיות דטרמיניסטית: מצב ה-RNG נשמר במצב הלוח (rs) ----------
function rngOf(st) {
  let a = st.rs | 0;
  const r = () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  r.save = () => { st.rs = a; };
  return r;
}
const shuffle = (arr, R) => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};
const pick = (arr, R) => arr[Math.floor(R() * arr.length)];
const clone = (st) => JSON.parse(JSON.stringify(st));

const okOf = (st, it) => Boolean(st.cells[it] && st.cells[it].ok);
const countIn = (st, list, ok) => list.filter((it) => it != null && okOf(st, it) === ok).length;
const safeLeft = (st) => countIn(st, st.board, true) + countIn(st, st.deck, true);
const minesLeft = (st) => countIn(st, st.board, false) + countIn(st, st.deck, false);
const isOver = (st) => !st.alive.length || safeLeft(st) === 0 || minesLeft(st) === 0;

// "הגרלה בכל תור": רק מי שהיו הכי מעט פעמים בתור, או פעם אחת יותר
function eligibleOf(st) {
  const counts = st.alive.map((p) => st.turns[p] || 0);
  const min = Math.min(...counts);
  return st.alive.filter((p) => (st.turns[p] || 0) <= min + 1);
}
// "לפי הסדר": השחקן החי הבא אחרי מי שהיה בתור האחרון
function nextInOrder(st) {
  const list = st.players;
  const prev = st.log.length ? st.log[st.log.length - 1].pid : null;
  const i = prev == null ? -1 : list.indexOf(prev);
  for (let k = 1; k <= list.length; k++) {
    const p = list[(i + k + list.length) % list.length];
    if (st.alive.includes(p)) return p;
  }
  return null;
}

// התור הבא, שמתחיל אחרי at: לפי הסדר – אחרי רווח קצר; בהגרלה – אחרי "רולטה" על המסך
function assignTurn(st, at) {
  const R = rngOf(st);
  let pid;
  if (st.mode === 'random') {
    const E = eligibleOf(st);
    pid = pick(E, R);
    const roll = E.length > 1;
    st.eligible = roll ? E : null;
    st.draw_from = roll ? at : null;
    st.turn_at = at + (roll ? TIMING.draw : TIMING.gap);
  } else {
    pid = nextInOrder(st);
    st.eligible = null;
    st.draw_from = null;
    st.turn_at = at + TIMING.gap;
  }
  R.save();
  st.cur = pid;
  st.turns[pid] = (st.turns[pid] || 0) + 1;
  return st;
}

// משבצת שהתפנתה מקבלת תשובה מהמאגר. אם אין על הלוח אף תשובה נכונה – נכונה (כל עוד יש)
function refill(st, slot) {
  st.board[slot] = null;
  if (!st.deck.length) return;
  const R = rngOf(st);
  let idx = st.deck.map((_, i) => i);
  if (countIn(st, st.board, true) === 0) {
    const safe = idx.filter((i) => okOf(st, st.deck[i]));
    if (safe.length) idx = safe;
  }
  const di = pick(idx, R);
  st.board[slot] = st.deck[di];
  st.deck.splice(di, 1);
  R.save();
}

// פתיחת הלוח. cells: [{text, ok, why}] (מהשאלה). players: המתמודדים. lead: כמה זמן המסך עוד עסוק לפני הלוח (הגרלת השחקנים / כרטיס)
function open({ qid, idx, cells, players, seed, mode = 'order', sec = 10, points = 200, now, lead = 0 }) {
  const st = {
    v: 1, qid, idx, rs: seed | 0, mode: mode === 'random' ? 'random' : 'order', sec, points,
    cells: cells.map((c) => ({ t: String(c.text ?? c.t ?? ''), ok: Boolean(c.ok), why: String(c.why ?? '') })),
    players: [], alive: [], turns: {}, board: [], deck: [], log: [],
    cur: null, turn_at: null, draw_from: null, eligible: null, last: null,
    board_at: now + lead, end_at: null, result: null,
  };
  const R = rngOf(st);
  let deck = shuffle(st.cells.map((_, i) => i), R);
  const board = Array.from({ length: CELLS }, (_, k) => (deck[k] ?? null));
  deck = deck.slice(CELLS);
  // לפחות תשובה נכונה אחת על הלוח
  if (!board.some((it) => it != null && st.cells[it].ok)) {
    const di = deck.findIndex((it) => st.cells[it].ok);
    if (di >= 0) {
      const k = Math.floor(R() * CELLS);
      const put = board[k];
      board[k] = deck[di];
      deck.splice(di, 1);
      if (put != null) deck.push(put);
    }
  }
  st.board = board;
  st.deck = deck;
  st.players = st.mode === 'order' ? shuffle(players, R) : [...players];
  st.alive = [...st.players];
  R.save();
  const start = st.board_at + TIMING.board;
  if (isOver(st)) { st.end_at = start; return st; }
  return assignTurn(st, start + (st.mode === 'order' ? orderMs(st.players.length) : 0));
}

const noTurn = (st) => { st.cur = null; st.turn_at = null; st.draw_from = null; st.eligible = null; };

// הקשה של השחקן שבתור (slot: 0–8). status: safe | mine | invalid (משבצת ריקה) | not_turn
function press(state, pid, slot, now) {
  if (state.result || state.end_at != null || state.cur !== pid) return { state, status: 'not_turn' };
  if (!Number.isInteger(slot) || slot < 0 || slot >= CELLS || state.board[slot] == null) return { state, status: 'invalid' };
  const st = clone(state);
  const it = st.board[slot];
  const ok = okOf(st, it);
  st.log.push({ pid, slot, it, ok, timeout: false, at: now });
  if (!ok) st.alive = st.alive.filter((p) => p !== pid);
  st.last = { pid, slot, it, ok, timeout: false, at: now, fresh: null };
  noTurn(st);
  st.board[slot] = null;
  const hold = now + TIMING.press + (ok ? TIMING.safe : TIMING.mine);
  if (isOver(st)) {
    st.end_at = hold + TIMING.clear;
    return { state: st, status: ok ? 'safe' : 'mine', it };
  }
  refill(st, slot);
  st.last.fresh = st.board[slot];
  return { state: assignTurn(st, hold), status: ok ? 'safe' : 'mine', it };
}

// השחקן שבתור לא הקיש בזמן – קופא
function timeout(state, pid, now) {
  if (state.result || state.end_at != null || state.cur !== pid) return { state, status: 'not_turn' };
  const st = clone(state);
  st.log.push({ pid, slot: null, it: null, ok: false, timeout: true, at: now });
  st.alive = st.alive.filter((p) => p !== pid);
  st.last = { pid, slot: null, it: null, ok: false, timeout: true, at: now, fresh: null };
  noTurn(st);
  const hold = now + TIMING.mine;
  if (isOver(st)) { st.end_at = hold + TIMING.clear; return { state: st, status: 'out' }; }
  return { state: assignTurn(st, hold), status: 'out' };
}

// סוף הלוח: השורדים מתחלקים בנקודות (מעוגל). גם כשהמנחה סוגרת באמצע – מי שעדיין בשדה שורד
function finish(state, now) {
  const st = clone(state);
  noTurn(st);
  if (st.end_at == null || st.end_at > now) st.end_at = now;
  const n = st.alive.length;
  st.result = { survivors: [...st.alive], share: n ? Math.round(st.points / n) : 0 };
  return st;
}

// הקפאה: כל זמני המסך זזים קדימה במשך ההקפאה
function shift(state, ms) {
  const st = clone(state);
  for (const k of ['turn_at', 'draw_from', 'board_at', 'end_at']) if (st[k] != null) st[k] += ms;
  if (st.last) st.last.at += ms;
  for (const e of st.log) e.at += ms;
  return st;
}

// כמה תשובות נכונות / מוקשים יש ונמצאו
function totals(st) {
  const safe = st.cells.filter((c) => c.ok).length;
  return {
    safe, mines: st.cells.length - safe,
    safe_found: st.log.filter((e) => e.ok).length,
    mines_found: st.log.filter((e) => !e.ok && !e.timeout).length,
  };
}

module.exports = { CELLS, TIMING, orderMs, open, press, timeout, finish, shift, totals, eligibleOf, isOver, safeLeft, minesLeft };
