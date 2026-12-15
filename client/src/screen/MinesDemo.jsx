import { useCallback, useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react';
import Avatar from '../components/Avatar.jsx';
import { MINES, MINES_TURNS } from '../admin/heat.js';
import { Embers, PausedOverlay, QuestionText, ThermalEdges } from './parts.jsx';
import { sound } from './sound.js';
import { confetti, disposeConfetti } from './confetti.js';
import '../styles/screen.css';
import '../styles/mines.css';

// ===== הדמיה: "שדה מוקשים" =====
// /screen/demo-mines – עצמאית לגמרי, בלי שרת (במשחק החי – MinesView.jsx, כסוג של שאלת בום).
// /screen/demo-mines#q=<JSON> – הדמיה של שאלה מהמאגר (כפתור "הדמיה" בטופס השאלה וברשימה; ראו minesDemoUrl ב-heat.js).
//
// החוקים:
// · לכל שאלה מאגר של תשובות – נכונות ומוקשים (גם יותר מ-9). על הלוח 9 בכל רגע, בסידור של מקשי הטלפון 1–9.
// · כל שחקן בתורו מקיש ספרה. תשובה נכונה "בוערת" – בטוח. מוקש, או מי שלא הקיש בזמן – קופא ויוצא מהשאלה.
// · כל תשובה שנחשפה נרשמת בצד המסך, והמשבצת מתחלפת בתשובה אחרת מהמאגר. אף פעם לא כל הלוח מוקשים:
//   כשאין על הלוח אף תשובה נכונה – המשבצת החדשה תמיד נכונה (כל עוד נשארו כאלה במאגר).
// · ממשיכים עד שכל התשובות הנכונות במאגר נמצאו – גם אם נשאר רק שחקן אחד. לא נשארו מוקשים – אין סיכון, והשאלה נגמרת.
// · השורדים מתחלקים בנקודות השאלה (ברירת מחדל 200). אין שורדים – אף אחד לא זוכה.
// · סדר התורות: "לפי הסדר" – נקבע בהגרלה בתחילת השאלה ונשמר עד הסוף.
//   "הגרלה בכל תור" – לפני כל תור מגרילים, אבל רק בין מי שהיו הכי מעט פעמים בתור (+1):
//   אף אחד לא מקבל תור שלישי לפני שכולם היו לפחות פעם אחת, וכן הלאה.
// אוטומטי: השחקנים המדומים בוחרים לבד (יודעים בערך 70%). ידני: מקישים 1–9 בשביל השחקן שבתור.

const PRESS_MS = 1400;     // הקשה ← המשבצת "רועדת" ← חשיפה
const SAFE_HOLD = 1600;
const MINE_HOLD = 3200;
const CLEAR_HOLD = 3200;
const RESULT_HOLD = 7500;
const BOARD_IN_MS = 4600;
const INTRO_MS = 11000;
const DRAW_HOLD = 650;     // כמה זמן נשאר האור על המוגרל לפני שהתור מתחיל
const ORDER_STEP = 320;    // הגרלת הסדר: שחקן חדש כל …
const KNOW = 0.68;         // שחקן מדומה יודע את התשובה בסיכוי הזה
const TIMEOUT_P = 0.035;   // … ולפעמים לא מקיש בזמן

const iconAvatar = (emoji, color) => ({ url: null, text: emoji, color });
const NO_AV = { url: null, text: null, color: null };
const ALL_PLAYERS = [
  { id: 1, name: 'משה כהן', avatar: iconAvatar('🦁', '#F6B042') },
  { id: 2, name: 'יעקב לוי', avatar: NO_AV },
  { id: 3, name: 'אברהם פרידמן', avatar: iconAvatar('📚', '#4FB3E8') },
  { id: 4, name: 'דוד רוזן', avatar: iconAvatar('🎻', '#8E44AD') },
  { id: 5, name: 'נחום קליין', avatar: iconAvatar('🌟', '#F2C14E') },
  { id: 6, name: 'שמואל גולדברג', avatar: NO_AV },
  { id: 7, name: 'חיים אדלר', avatar: iconAvatar('🍎', '#3D6B4F') },
  { id: 8, name: 'יצחק ברגר', avatar: { url: null, text: 'יצחק', color: '#16A085' } },
  { id: 9, name: 'מנחם וייס', avatar: iconAvatar('🍇', '#7A1F2B') },
  { id: 10, name: 'שלמה פישר', avatar: iconAvatar('⛵', '#2980B9') },
  { id: 11, name: 'אהרן שטרן', avatar: NO_AV },
  { id: 12, name: 'יוסף מילר', avatar: iconAvatar('🐟', '#16A085') },
];
const byId = Object.fromEntries(ALL_PLAYERS.map((p) => [p.id, p]));
const firstName = (pid) => byId[pid]?.name.split(' ')[0] || '';
const pts = (x) => Math.round(x).toLocaleString('he-IL');

// ---- שאלות ההדגמה: מאגר של נכונות ומוקשים לכל שאלה ----
const S = (t) => ({ t, ok: true });
const M = (t, why) => ({ t, ok: false, why });
const DEMO_QS = [
  {
    q: 'מי מהם מבני יעקב אבינו?', category: 'תנ״ך', players: 4, turns: 'order',
    cells: [
      ...['ראובן', 'שמעון', 'לוי', 'יהודה', 'יששכר', 'זבולון', 'דן', 'נפתלי', 'גד', 'אשר', 'יוסף', 'בנימין'].map(S),
      M('מנשה', 'בנו של יוסף – נכדו של יעקב'), M('אפרים', 'בנו של יוסף – נכדו של יעקב'), M('קהת', 'בנו של לוי'),
      M('גרשון', 'בנו של לוי'), M('פרץ', 'בנו של יהודה'), M('עשו', 'אחיו של יעקב'), M('לבן', 'חותנו של יעקב'),
    ],
  },
  {
    q: 'מי מהם ספר בנביאים?', category: 'תנ״ך', players: 6, turns: 'random',
    cells: [
      ...['יהושע', 'שופטים', 'שמואל', 'מלכים', 'ישעיהו', 'ירמיהו', 'יחזקאל', 'הושע', 'עמוס', 'יונה', 'מיכה', 'חבקוק', 'זכריה', 'מלאכי'].map(S),
      M('דניאל', 'ספר דניאל – בכתובים'), M('עזרא', 'ספר עזרא – בכתובים'), M('איוב', 'ספר איוב – בכתובים'), M('רות', 'מגילת רות – בכתובים'),
      M('אסתר', 'מגילת אסתר – בכתובים'), M('נחמיה', 'ספר נחמיה – בכתובים'), M('משלי', 'ספר משלי – בכתובים'),
    ],
  },
  {
    q: 'מי מהם שפט את ישראל בספר שופטים?', category: 'תנ״ך', players: 8, turns: 'order',
    cells: [
      ...['עתניאל', 'אהוד', 'שמגר', 'דבורה', 'גדעון', 'תולע', 'יאיר', 'יפתח', 'אבצן', 'אילון', 'עבדון', 'שמשון'].map(S),
      M('יואב', 'שר צבאו של דוד'), M('אבנר', 'שר צבאו של שאול'), M('נתן', 'הנביא בימי דוד'),
      M('עלי', 'שפט את ישראל – אבל בספר שמואל'), M('יהונתן', 'בנו של שאול'), M('אליהו', 'הנביא בימי אחאב'),
    ],
  },
  {
    q: 'מי מהם מלך על ישראל או על יהודה?', category: 'תנ״ך', players: 10, turns: 'random',
    cells: [
      ...['שאול', 'דוד', 'שלמה', 'רחבעם', 'ירבעם', 'אחאב', 'יהושפט', 'חזקיהו', 'יאשיהו', 'עוזיהו', 'אסא', 'יהוא', 'צדקיהו'].map(S),
      M('שמואל', 'נביא ושופט – לא מלך'), M('נתן', 'נביא בימי דוד'), M('אליהו', 'נביא'), M('אלישע', 'נביא'),
      M('יואב', 'שר צבאו של דוד'), M('ישעיהו', 'נביא בימי חזקיהו'), M('ברוך', 'ברוך בן נריה – סופרו של ירמיהו'),
    ],
  },
];

// הדמיה של שאלה אחת מהמאגר: #q=<JSON {q, cells:[{t, ok, why}], pool, sec, players, turns}>
function questionsFromHash() {
  const m = /[#&]q=([^&]+)/.exec(window.location.hash || '');
  if (!m) return null;
  try {
    const d = JSON.parse(decodeURIComponent(m[1]));
    const cells = (Array.isArray(d.cells) ? d.cells : []).slice(0, MINES.MAX_ANSWERS)
      .map((c) => ({ t: String(c?.t ?? '').slice(0, 40), ok: Boolean(c?.ok), why: String(c?.why ?? '').slice(0, 80) }))
      .filter((c) => c.t);
    if (!cells.some((c) => c.ok) || !cells.some((c) => !c.ok)) return null;
    const players = Math.max(MINES.MIN_PLAYERS, Math.min(MINES.MAX_PLAYERS, Number(d.players) || MINES.PLAYERS));
    return [{
      q: String(d.q || '').slice(0, 200), category: '', cells, players, turns: d.turns === 'random' ? 'random' : 'order',
      pool: Number(d.pool) || MINES.POOL, sec: Number(d.sec) || MINES.TURN_SEC,
    }];
  } catch {
    return null;
  }
}

// ---- אקראיות דטרמיניסטית (המצב נשמר ב-state, כך שה-reducer נשאר טהור) ----
function makeRng(seed) {
  let a = seed | 0;
  const r = () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  r.seed = () => a;
  return r;
}
const shuffleR = (arr, R) => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};
const pickR = (arr, R) => arr[Math.floor(R() * arr.length)];

// ---- גישה לשאלה ולמאגר ----
const Qof = (s) => s.qs[s.qi];
const cellOf = (s, it) => Qof(s).cells[it];
const poolOf = (s) => Qof(s).pool ?? MINES.POOL;
const turnMsOf = (s) => (Qof(s).sec ?? MINES.TURN_SEC) * 1000;
const countIn = (s, list, ok) => list.filter((it) => it != null && cellOf(s, it).ok === ok).length;
const safeLeft = (s) => countIn(s, s.board, true) + countIn(s, s.deck, true);
const minesLeft = (s) => countIn(s, s.board, false) + countIn(s, s.deck, false);
const visibleSlots = (s) => s.board.map((it, k) => ({ it, k })).filter((x) => x.it != null);
// צבע הסיכון – באותן מדרגות של מד החום במשחק (כאן: כמה "קר" על הלוח)
const riskColor = (r) => (r < 0.2 ? '#B8F1FF' : r < 0.35 ? '#7FD6FF' : r < 0.5 ? '#3EC5FF' : '#1A5CFF');

// "הגרלה בכל תור": רק מי שהיו הכי מעט פעמים בתור, או פעם אחת יותר
function eligibleOf(s) {
  const counts = s.alive.map((p) => s.turns[p] || 0);
  const min = Math.min(...counts);
  return s.alive.filter((p) => (s.turns[p] || 0) <= min + 1);
}
// "לפי הסדר": השחקן החי הבא אחרי מי שהיה בתור
function nextInOrder(s) {
  const list = s.order;
  if (s.cur == null) return list.find((p) => s.alive.includes(p)) ?? null;
  const i = list.indexOf(s.cur);
  for (let k = 1; k <= list.length; k++) {
    const p = list[(i + k) % list.length];
    if (s.alive.includes(p)) return p;
  }
  return null;
}

// משבצת שהתפנתה מקבלת תשובה מהמאגר. אם אין על הלוח אף תשובה נכונה – נכונה (כל עוד יש)
function refill(s, slot, R) {
  const board = [...s.board];
  let deck = [...s.deck];
  board[slot] = null;
  if (deck.length) {
    let idx = deck.map((_, i) => i);
    if (countIn(s, board, true) === 0) {
      const safe = idx.filter((i) => cellOf(s, deck[i]).ok);
      if (safe.length) idx = safe;
    }
    const di = pickR(idx, R);
    board[slot] = deck[di];
    deck = deck.filter((_, i) => i !== di);
  }
  return { board, deck };
}

// שחקן מדומה: יודע ב-KNOW, אחרת מנחש. ככל שנשארו פחות תשובות נכונות על הלוח – מהסס יותר
function aiMove(s, R) {
  const vis = visibleSlots(s);
  const safe = vis.filter((x) => cellOf(s, x.it).ok);
  const choice = R() < KNOW && safe.length ? pickR(safe, R) : pickR(vis, R);
  if (R() < TIMEOUT_P) return { slot: choice.k, delay: Number.POSITIVE_INFINITY };
  return { slot: choice.k, delay: 1500 + R() * 2600 + (safe.length <= 2 ? 2200 : 0) };
}

const fx = (s, kind, v, extra = {}) => ({ id: s.fx.id + 1, kind, at: v, ...extra });

function init({ v, qs, custom, seed = 7, qi = 0, mode = 'auto', ovPlayers = null, ovTurns = null, scores = {} }) {
  return {
    phase: 'intro', at: v, until: v + INTRO_MS, now: v,
    qs, custom, qi, mode, ovPlayers, ovTurns, rs: seed, scores,
    players: [], order: [], alive: [], turns: {}, out: [], log: [], deck: [], board: [], cur: null,
    pending: null, shown: null, last: null, result: null, draw: null, autoAt: null, autoSlot: null, fresh: null,
    fx: { id: 0, kind: 'intro', at: v },
  };
}

// פתיחת שאלה: כל המתמודדים, מאגר מעורבב, לוח של 9 (עם לפחות תשובה נכונה אחת) וסדר תורות מוגרל
function startQuestion(s, qi, v) {
  const t = { ...s, qi };
  const R = makeRng(s.rs);
  const Q = t.qs[qi];
  const n = Math.min(MINES.MAX_PLAYERS, t.ovPlayers ?? Q.players ?? MINES.PLAYERS);
  const players = ALL_PLAYERS.slice(0, n).map((p) => p.id);
  let deck = shuffleR(Q.cells.map((_, i) => i), R);
  const board = Array.from({ length: MINES.CELLS }, (_, k) => deck[k] ?? null);
  deck = deck.slice(MINES.CELLS);
  if (!board.some((it) => it != null && Q.cells[it].ok)) {
    const di = deck.findIndex((it) => Q.cells[it].ok);
    if (di >= 0) {
      const k = Math.floor(R() * board.length);
      const put = board[k];
      board[k] = deck[di];
      deck = deck.filter((_, i) => i !== di);
      if (put != null) deck.push(put);
    }
  }
  const order = shuffleR(players, R);
  return {
    ...t, rs: R.seed(), phase: 'board', at: v, until: v + BOARD_IN_MS,
    players, order, alive: [...order], turns: {}, out: [], log: [], deck, board, cur: null,
    pending: null, shown: null, last: null, result: null, draw: null, autoAt: null, autoSlot: null, fresh: null,
    turnMode: t.ovTurns ?? Q.turns ?? 'order',
    fx: fx(s, 'board', v),
  };
}

function startTurn(s, pid, v) {
  return {
    ...s, phase: 'turn', at: v, until: v + turnMsOf(s), cur: pid, draw: null,
    turns: { ...s.turns, [pid]: (s.turns[pid] || 0) + 1 }, autoAt: null, autoSlot: null, pending: null,
    fx: fx(s, 'turn', v, { pid }),
  };
}

// התור הבא: לפי הסדר – מיד; בהגרלה – קודם "רולטה" על השחקנים שמותר להגריל
function nextTurn(s, v) {
  if (s.turnMode !== 'random') return startTurn(s, nextInOrder(s), v);
  const R = makeRng(s.rs);
  const E = eligibleOf(s);
  const chosen = pickR(E, R);
  const seq = [];
  const times = [];
  let t = 0;
  if (E.length > 1) {
    const steps = 11 + Math.floor(R() * 4);
    let prev = null;
    for (let i = 0; i < steps; i++) {
      let p;
      do { p = pickR(E, R); } while (p === prev);
      seq.push(p); times.push(t); prev = p;
      t += 65 + (i / steps) ** 2 * 250;
    }
  }
  seq.push(chosen); times.push(t);
  return { ...s, rs: R.seed(), phase: 'draw', at: v, until: v + t + DRAW_HOLD, draw: { seq, times, chosen, eligible: E }, fx: fx(s, 'draw', v) };
}

function press(s, slot, v) {
  if (s.phase !== 'turn' || slot == null || s.board[slot] == null) return s;
  return { ...s, phase: 'press', at: v, until: v + PRESS_MS, pending: { slot, pid: s.cur }, fx: fx(s, 'press', v) };
}

// חשיפה: המשבצת מתפנה (התשובה נשארת על המסך כ-shown עד ההחלפה), נרשמת ביומן, ומוקש מקפיא את השחקן
function reveal(s, slot, v) {
  const pid = s.cur;
  const it = slot == null ? null : s.board[slot];
  const c = it == null ? null : cellOf(s, it);
  const ok = Boolean(c?.ok);
  const board = slot == null ? s.board : s.board.map((x, k) => (k === slot ? null : x));
  let { alive, out } = s;
  if (!ok) {
    alive = alive.filter((x) => x !== pid);
    out = [...out, { pid, it, timeout: slot == null }];
  }
  const entry = { key: s.log.length + 1, pid, it, ok, timeout: slot == null };
  const kind = ok ? 'safe' : slot == null ? 'timeout' : 'mine';
  return {
    ...s, phase: 'reveal', at: v, until: v + (ok ? SAFE_HOLD : MINE_HOLD),
    board, alive, out, log: [entry, ...s.log], pending: null,
    shown: slot == null ? null : { slot, it, ok, pid }, last: entry, fresh: null,
    fx: fx(s, kind, v, { pid, slot }),
  };
}

// אחרי חשיפה: נגמר (אין שורדים / כל הנכונות נמצאו / אין יותר מוקשים) – או החלפת המשבצת והתור הבא
function afterReveal(s, v) {
  if (!s.alive.length || safeLeft(s) === 0 || minesLeft(s) === 0) {
    return { ...s, phase: 'clear', at: v, until: v + CLEAR_HOLD, fx: fx(s, 'clear', v) };
  }
  let t = s;
  if (s.shown) {
    const R = makeRng(s.rs);
    const { board, deck } = refill(s, s.shown.slot, R);
    t = { ...s, board, deck, rs: R.seed(), fresh: s.shown.slot, shown: null };
  }
  return nextTurn(t, v);
}

// חלוקת הנקודות בין השורדים
function settle(s, v) {
  const n = s.alive.length;
  const share = n ? poolOf(s) / n : 0;
  const scores = { ...s.scores };
  s.alive.forEach((pid) => { scores[pid] = (scores[pid] || 0) + share; });
  const single = s.qs.length === 1;
  return { ...s, phase: 'result', at: v, until: single ? null : v + RESULT_HOLD, scores, result: { survivors: [...s.alive], share }, fx: fx(s, 'result', v, { n }) };
}

function reducer(s, a) {
  const v = a.v;
  switch (a.type) {
    case 'tick': {
      const t = { ...s, now: v };
      if (t.phase === 'turn') {
        if (t.mode === 'auto' && t.autoAt == null) {
          const R = makeRng(t.rs);
          const m = aiMove(t, R);
          return { ...t, rs: R.seed(), autoAt: Math.max(v + 600, t.at + m.delay), autoSlot: m.slot };
        }
        if (t.mode === 'auto' && v >= t.autoAt && v < t.until) return press(t, t.autoSlot, v);
        if (v >= t.until) return reveal(t, null, v);
        return t;
      }
      if (t.until == null || v < t.until) return t;
      switch (t.phase) {
        case 'intro': return startQuestion(t, t.qi, v);
        case 'board':
          return t.turnMode === 'random' ? nextTurn(t, v)
            : { ...t, phase: 'order', at: v, until: v + 1300 + t.order.length * ORDER_STEP + 1300, fx: fx(t, 'order', v) };
        case 'order': return nextTurn(t, v);
        case 'draw': return startTurn(t, t.draw.chosen, v);
        case 'press': return reveal(t, t.pending.slot, v);
        case 'reveal': return afterReveal(t, v);
        case 'clear': return settle(t, v);
        case 'result':
          if (t.qi + 1 < t.qs.length) return startQuestion(t, t.qi + 1, v);
          return { ...t, phase: 'final', at: v, until: null, fx: fx(t, 'final', v) };
        default: return t;
      }
    }
    case 'key': return press(s, a.slot, v);
    case 'skip':
      if (s.phase === 'turn') return s.mode === 'auto' && s.autoAt != null ? { ...s, autoAt: v } : s;
      return s.until != null ? { ...s, until: v } : s;
    case 'mode': return { ...s, mode: s.mode === 'auto' ? 'manual' : 'auto', autoAt: null, autoSlot: null };
    case 'restart':
      return init({
        v, qs: s.qs, custom: s.custom, seed: s.rs + 101, qi: a.qi ?? 0, mode: s.mode,
        ovPlayers: a.players !== undefined ? a.players : s.ovPlayers, ovTurns: a.turns !== undefined ? a.turns : s.ovTurns,
      });
    default: return s;
  }
}

// ---- שעון וירטואלי שאפשר להקפיא ----
function useVClock() {
  const r = useRef({ base: 0, start: performance.now(), paused: false });
  const now = useCallback(() => (r.current.paused ? r.current.base : r.current.base + performance.now() - r.current.start), []);
  const setPaused = useCallback((p) => {
    const c = r.current;
    if (p === c.paused) return;
    if (p) { c.base = c.base + performance.now() - c.start; c.paused = true; } else { c.start = performance.now(); c.paused = false; }
  }, []);
  return { now, setPaused };
}

// גודל האייקונים בשורת השחקנים לפי מספר המתמודדים
function rowSize(n) {
  const slot = Math.min(13, 69 / Math.max(1, n));
  return { slot, av: Math.min(7, slot * 0.64) };
}

export default function MinesDemo() {
  useLayoutEffect(() => {
    const html = document.documentElement;
    html.classList.add('sx-html');
    return () => { html.classList.remove('sx-html'); disposeConfetti(); sound.tension(null); };
  }, []);
  useState(() => sound.demoDefaults());

  const clock = useVClock();
  const [s, dispatch] = useReducer(reducer, null, () => {
    const custom = questionsFromHash();
    const qs = custom || DEMO_QS;
    // ?q=2 – מתחילים משאלה 2 בהדגמה
    const qi = Math.max(0, Math.min(qs.length - 1, (Number(new URLSearchParams(window.location.search).get('q')) || 1) - 1));
    return init({ v: 0, qs, custom: Boolean(custom), qi });
  });
  const [paused, setPausedState] = useState(false);
  const [barHidden, setBarHidden] = useState(false);
  const [help, setHelp] = useState(false);
  const [soundReady, setSoundReady] = useState(sound.ready);
  const stageRef = useRef(null);

  useEffect(() => sound.subscribe(() => setSoundReady(sound.ready)), []);
  useEffect(() => {
    const t = setInterval(() => dispatch({ type: 'tick', v: clock.now() }), 60);
    return () => clearInterval(t);
  }, [clock]);

  const act = useCallback((a) => dispatch({ ...a, v: clock.now() }), [clock]);
  const togglePause = useCallback(() => {
    setPausedState((p) => { clock.setPaused(!p); return !p; });
  }, [clock]);
  const restart = useCallback((patch = {}) => act({ type: 'restart', ...patch }), [act]);

  // ---- צלילים ואפקטים לפי האירוע ----
  const fxId = s.fx.id;
  useEffect(() => {
    const k = s.fx.kind;
    const timers = [];
    const later = (ms, fn) => timers.push(setTimeout(fn, ms));
    if (k === 'board') { sound.play('whoosh'); sound.music(0.35, 'boom'); }
    if (k === 'order') {
      sound.play('drum');
      s.order.forEach((_, i) => later(1300 + i * ORDER_STEP, () => sound.play('tick')));
      later(1300 + s.order.length * ORDER_STEP + 200, () => sound.play('chime'));
    }
    if (k === 'turn') sound.play(s.turnMode === 'random' ? 'land' : 'blip');
    if (k === 'press') { sound.play('pop'); sound.tension(null); later(400, () => sound.play('heartbeat')); }
    if (k === 'safe') { sound.play('ignite'); later(350, () => sound.play('points')); }
    if (k === 'mine' || k === 'timeout') {
      sound.play(k === 'mine' ? 'boom' : 'timeup');
      later(180, () => sound.play('freeze'));
      if (k === 'mine') later(700, () => sound.play('shatter'));
      stageRef.current?.animate?.(
        [{ translate: '0 0' }, { translate: '-1.2rem .5rem' }, { translate: '1rem -.6rem' }, { translate: '-.6rem .3rem' }, { translate: '.4rem 0' }, { translate: '0 0' }],
        { duration: 600, easing: 'ease-out' },
      );
    }
    if (k === 'clear') { sound.tension(null); sound.play('reveal'); }
    if (k === 'result') {
      const n = s.fx.n;
      if (n === 0) { sound.play('freeze'); later(400, () => sound.play('fall')); }
      else {
        sound.play(n === 1 ? 'fanfare' : 'chime');
        later(700, () => sound.play('points'));
        confetti({ x: 0.36, y: 0.42, count: n === 1 ? 220 : 140 });
        if (n === 1) later(700, () => confetti({ rain: true, count: 140 }));
      }
    }
    if (k === 'final') { sound.music(0.2, 'calm'); sound.play('crown'); }
    return () => timers.forEach(clearTimeout);
  }, [fxId]); // eslint-disable-line react-hooks/exhaustive-deps

  // ההגרלה: מי מואר עכשיו
  const drawLit = (() => {
    if (s.phase !== 'draw' || !s.draw) return null;
    const el = s.now - s.at;
    let i = 0;
    while (i + 1 < s.draw.times.length && s.draw.times[i + 1] <= el) i++;
    return s.draw.seq[i];
  })();
  useEffect(() => { if (drawLit != null) sound.play('tick'); }, [drawLit]);

  // ספירה לאחור בתור: מתח עולה, ו"תיק" בכל אחת מ-5 השניות האחרונות
  const turnMs = s.qs.length ? turnMsOf(s) : MINES.TURN_SEC * 1000;
  const left = s.phase === 'turn' ? Math.max(0, s.until - s.now) : null;
  const leftSec = left == null ? null : Math.ceil(left / 1000);
  useEffect(() => {
    if (leftSec == null || paused) { if (s.phase !== 'turn') sound.tension(null); return; }
    sound.tension(0.25 + 0.75 * (1 - left / turnMs));
    if (leftSec <= 5 && leftSec > 0) sound.play('count');
  }, [leftSec, paused]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (paused) sound.tension(null); }, [paused]);

  // ---- מקלדת ----
  const keys = useRef(() => {});
  keys.current = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target.closest?.('select, input, textarea')) return;
    sound.unlock();
    const d = /^(Digit|Numpad)([1-9])$/.exec(e.code);
    if (d) { e.preventDefault(); if (!paused) act({ type: 'key', slot: Number(d[2]) - 1 }); return; }
    if ((e.key === ' ' || e.key === 'Enter') && e.target.closest?.('button')) return;
    if (e.repeat) return;
    if (e.key === ' ' || e.key === 'Enter' || e.key === 'ArrowLeft') { e.preventDefault(); act({ type: 'skip' }); return; }
    switch (e.code) {
      case 'KeyZ': e.preventDefault(); togglePause(); break;
      case 'KeyM': e.preventDefault(); act({ type: 'mode' }); break;
      case 'KeyR': e.preventDefault(); restart(); break;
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
  const Q = Qof(s);
  const started = s.phase !== 'intro';
  const pool = Q.pool ?? MINES.POOL;
  const turnPid = s.phase === 'turn' || s.phase === 'press' ? s.cur : s.phase === 'reveal' ? s.last?.pid : null;
  const nVis = s.board.filter((it) => it != null).length;
  const nVisMines = started ? countIn(s, s.board, false) : 0;
  const risk = nVis ? nVisMines / nVis : 0;
  const ended = s.phase === 'clear' || s.phase === 'result' || s.phase === 'final';
  const totalSafe = Q.cells.filter((c) => c.ok).length;
  const totalMines = Q.cells.length - totalSafe;
  const foundSafe = s.log.filter((e) => e.ok).length;
  const foundMines = s.log.filter((e) => !e.ok && !e.timeout).length;
  const mode = MINES_TURNS[s.turnMode] || MINES_TURNS.order;
  const { slot: rowSlot, av } = rowSize(s.players.length || Q.players || MINES.PLAYERS);
  const rowIds = s.turnMode === 'random' ? s.players : s.order;
  const eligible = s.phase === 'draw' ? new Set(s.draw.eligible) : null;
  const showRow = started && s.phase !== 'board';

  return (
    <div
      className={`sx-root sx-boom mn-root mn-ph-${s.phase}${leftSec != null && leftSec <= 3 && !paused ? ' sx-urgent' : ''}${paused ? ' is-paused' : ''}`}
      style={{ '--temp': started ? Math.max(0.12, Math.min(0.9, 0.85 - risk)) : 0.5 }}
    >
      <div className="sx-bg" aria-hidden><i /><i /><i /></div>
      <ThermalEdges />
      <Embers n={22} />
      <div className="sx-vignette" aria-hidden />

      <div className="mn-stage" ref={stageRef}>
        {/* רצועה עליונה – כמו במשחק */}
        <header className="sx-top is-boom mn-top">
          <div className="sx-top-r">
            <div className="sx-qnum">
              {s.qs.length > 1 && <small>שאלה {s.qi + 1}/{s.qs.length}</small>}
              <b className="sx-qnum-boom">💣</b>
            </div>
            <div className="sx-chips">
              <span className="sx-chip sx-chip-type is-mines">שדה מוקשים</span>
              {Q.category && <span className="sx-chip">{Q.category}</span>}
            </div>
          </div>
          <div className="sx-top-c">
            {started && (
              <div className="sx-funnel is-boom">
                <div className="sx-funnel-l">
                  <span>שורדים</span><b key={s.alive.length} className="sx-bump">{s.alive.length}</b>
                  <span>מתוך {s.players.length}</span>
                  <span className="sx-funnel-sep">·</span>
                  <span>{mode.icon} {mode.label}</span>
                </div>
                <div className="sx-funnel-dots mn-dots">
                  {rowIds.map((pid) => <i key={pid} className={s.alive.includes(pid) ? 'is-done' : 'is-ice'} />)}
                </div>
              </div>
            )}
          </div>
          <div className="sx-top-l">
            {started && (
              <div className="sx-count mn-count">
                <div className="sx-count-line"><span>נמצאו</span><b key={foundSafe} className="sx-bump">{foundSafe}</b><span>מתוך {totalSafe} נכונות</span></div>
                <div className="sx-count-bar"><i style={{ width: `${(foundSafe / Math.max(1, totalSafe)) * 100}%` }} /></div>
              </div>
            )}
            <TurnRing left={left} total={turnMs} />
          </div>
        </header>

        {/* מדחום הסכנה: כמה מהלוח עכשיו מוקשים */}
        {started && !ended && (
          <div className="mn-thermo" style={{ '--risk': risk, '--rc': riskColor(risk) }}>
            <span className="mn-thermo-h">סכנת<br />קפיאה</span>
            <span className="mn-thermo-tube"><i /></span>
            <b key={Math.round(risk * 100)}>{Math.round(risk * 100)}%</b>
            <small>{nVisMines} מוקשים<br />על הלוח</small>
          </div>
        )}

        {/* הלוח – בסידור של מקשי הטלפון */}
        {started && s.phase !== 'board' && (
          <div className="mn-board" key={`b${s.qi}`}>
            {Array.from({ length: MINES.CELLS }, (_, k) => {
              const shown = s.shown?.slot === k ? s.shown : null;
              const it = shown ? shown.it : s.board[k];
              if (it == null) return <div key={`e${k}`} className="mn-tile is-empty"><span className="mn-key">{k + 1}</span></div>;
              const c = cellOf(s, it);
              const picking = s.phase === 'press' && s.pending.slot === k;
              const endShow = ended && !shown;
              const cls = [
                'mn-tile',
                picking ? 'is-picking' : '',
                shown?.ok ? 'is-fire' : '',
                shown && !shown.ok ? 'is-ice' : '',
                endShow ? (c.ok ? 'is-fire-shown' : 'is-ice-shown') : '',
                s.fresh === k && !shown ? 'is-fresh' : '',
                s.phase === 'turn' && s.mode === 'manual' ? 'is-pickable' : '',
              ].join(' ');
              return (
                <button
                  type="button" key={`${k}:${it}`} className={cls} style={{ '--i': k }} tabIndex={-1}
                  onClick={(e) => { e.currentTarget.blur(); if (!paused) act({ type: 'key', slot: k }); }}
                >
                  <span className="mn-key">{k + 1}</span>
                  <span className="mn-tile-t">{c.t}</span>
                  {shown && <span className="mn-tile-by">{shown.ok ? '🔥' : '❄'} {firstName(shown.pid)}</span>}
                  {shown?.ok && <span className="mn-blast" aria-hidden><b /><i /><i /><i /><i /><i /><i /></span>}
                  {shown && !shown.ok && <span className="mn-shards" aria-hidden>{Array.from({ length: 12 }, (_, j) => <i key={j} style={{ '--a': `${j * 30 + 8}deg` }} />)}</span>}
                </button>
              );
            })}
          </div>
        )}

        {/* מה קורה עכשיו */}
        <Caption s={s} pool={pool} drawLit={drawLit} />

        {/* המתמודדים */}
        {showRow && (
          <div className="mn-row" style={{ '--slot': `${rowSlot}rem`, '--av': `${av}rem` }}>
            {rowIds.map((pid, i) => {
              const p = byId[pid];
              const o = s.out.find((x) => x.pid === pid);
              const active = pid === turnPid && !o;
              const lit = drawLit === pid;
              const won = s.phase === 'result' && s.result?.survivors.includes(pid);
              const dim = eligible && !eligible.has(pid) && !o;
              const cls = ['mn-tok', active ? 'is-turn' : '', o ? 'is-out' : '', lit ? 'is-lit' : '', dim ? 'is-wait' : '', won ? 'is-win' : ''].join(' ');
              const frac = active && s.phase === 'turn' ? left / turnMs : 0;
              return (
                <div key={pid} className={cls} style={{ '--d': `${i * 50}ms` }}>
                  <div className="mn-tok-av">
                    <Avatar avatar={p.avatar} name={p.name} className="sx-av" size={64} />
                    {active && s.phase === 'turn' && (
                      <>
                        <svg className={`sx-cd ${leftSec <= 3 ? 'is-low' : ''}`} viewBox="0 0 100 100" aria-hidden>
                          <circle className="sx-cd-bg" cx="50" cy="50" r="47" />
                          <circle className="sx-cd-fg" cx="50" cy="50" r="47" pathLength="1" style={{ strokeDashoffset: 1 - frac }} />
                        </svg>
                        <span className={`sx-cd-n ${leftSec <= 3 ? 'is-low' : ''}`}>{leftSec}</span>
                      </>
                    )}
                    {s.turnMode === 'random'
                      ? (s.turns[pid] ? <span className="mn-tok-badge" title="כמה פעמים היה בתור">×{s.turns[pid]}</span> : null)
                      : <span className="mn-tok-badge">{i + 1}</span>}
                  </div>
                  <span className="sx-ft-name">{firstName(pid)}</span>
                  {o ? <span className="sx-ft-tag mn-tag-ice">{o.timeout ? '⏱ קפא' : '❄ קפא'}</span>
                    : won ? <span className="sx-ft-tag is-fire"><b dir="ltr">+{pts(s.result.share)}</b></span>
                      : s.scores[pid] ? <span className="sx-ft-tag is-score"><b>{pts(s.scores[pid])}</b></span> : null}
                </div>
              );
            })}
          </div>
        )}

        {/* פאנל הצד: השאלה ויומן החשיפות */}
        <aside className="sx-panel sx-panel-boom mn-panel">
          {started ? <QuestionText q={{ id: `m${s.qi}`, text: Q.q }} /> : <div className="mn-panel-wait">שדה מוקשים</div>}
          {started && (
            <div className="mn-pools">
              <div className="mn-pool is-fire">
                <span>🔥 נכונות</span>
                <i><em style={{ width: `${(foundSafe / Math.max(1, totalSafe)) * 100}%` }} /></i>
                <b>{foundSafe}/{totalSafe}</b>
              </div>
              <div className="mn-pool is-ice">
                <span>❄ מוקשים</span>
                <i><em style={{ width: `${(foundMines / Math.max(1, totalMines)) * 100}%` }} /></i>
                <b>{foundMines}/{totalMines}</b>
              </div>
            </div>
          )}
          {started && (
            <div className="mn-log">
              <div className="mn-log-h">נחשפו <span>· {s.deck.length} עוד במאגר</span></div>
              <ol>
                {s.log.map((e) => {
                  const c = e.it == null ? null : cellOf(s, e.it);
                  return (
                    <li key={e.key} className={e.ok ? 'is-fire' : 'is-ice'}>
                      <span className="mn-log-av"><Avatar avatar={byId[e.pid].avatar} name={byId[e.pid].name} className="sx-av" size={30} /></span>
                      <span className="mn-log-t">
                        <b>{e.timeout ? 'לא הקיש בזמן' : c.t}</b>
                        <small>{firstName(e.pid)}{!e.ok && c?.why ? ` · ${c.why}` : ''}</small>
                      </span>
                      <span className="mn-log-p">{e.ok ? 'אש' : 'קפא'}</span>
                    </li>
                  );
                })}
              </ol>
              {!s.log.length && <p className="mn-log-empty">כל תשובה שתיחשף תירשם כאן</p>}
            </div>
          )}
          {started && <div className="mn-panel-pool">🏆 <b>{pts(pool)}</b> נקודות יתחלקו בין השורדים</div>}
        </aside>

        {s.phase === 'intro' && <Intro sec={turnMs / 1000} pool={pool} />}
        {s.phase === 'board' && <QuestionCard s={s} pool={pool} totalSafe={totalSafe} totalMines={totalMines} mode={mode} />}
        {s.phase === 'order' && <OrderDraw order={s.order} />}
        {s.phase === 'result' && <Result result={s.result} pool={pool} />}
        {s.phase === 'final' && <Final s={s} />}
      </div>

      {/* הקפאה – אותה שכבה כמו במשחק */}
      {paused && <PausedOverlay />}

      {!soundReady && <div className="mn-sound-hint sx-sound-hint">לחצו כדי להפעיל צלילים</div>}

      {help && (
        <div className="sx-rm-help" onClick={() => setHelp(false)}>
          <div className="sx-rm-help-in">
            <h2>קיצורי מקלדת – שדה מוקשים</h2>
            <dl>
              <dt>1–9</dt><dd>בחירת משבצת בשביל השחקן שבתור (כמו מקש בטלפון)</dd>
              <dt>רווח / Enter</dt><dd>דילוג להמשך</dd>
              <dt>M</dt><dd>אוטומטי / ידני (בידני – השחקן מחכה להקשה שלכם)</dd>
              <dt>Z</dt><dd>הקפאה / המשך</dd>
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
        <div className="sx-demo mn-demo">
          <span className="sx-demo-tag">{s.custom ? 'הדמיה · השאלה שלך' : 'הדמיה · שדה מוקשים'}</span>
          <button type="button" className={s.mode === 'auto' ? 'is-on' : ''} onClick={(e) => { e.currentTarget.blur(); act({ type: 'mode' }); }} title="M">
            {s.mode === 'auto' ? '▶ אוטומטי' : '✋ ידני – הקישו 1–9'}
          </button>
          <button type="button" className={paused ? 'is-on' : ''} onClick={(e) => { e.currentTarget.blur(); togglePause(); }} title="Z">{paused ? '▶ המשך' : '❄ הקפאה'}</button>
          <button type="button" onClick={(e) => { e.currentTarget.blur(); act({ type: 'skip' }); }} title="רווח">⏭ דלג</button>
          <span className="sx-demo-sep" />
          {s.qs.length > 1 && (
            <label className="sx-demo-chk">
              שאלה:{' '}
              <select value={s.qi} onChange={(e) => { restart({ qi: Number(e.target.value) }); e.target.blur(); }}>
                {s.qs.map((q, i) => <option key={i} value={i}>{i + 1}. {q.q}</option>)}
              </select>
            </label>
          )}
          <label className="sx-demo-chk">
            מתמודדים:{' '}
            <select value={s.ovPlayers ?? ''} onChange={(e) => { restart({ qi: s.qi, players: e.target.value ? Number(e.target.value) : null }); e.target.blur(); }}>
              <option value="">כמו בשאלה ({Q.players})</option>
              {Array.from({ length: MINES.MAX_PLAYERS - 1 }, (_, i) => i + 2).map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
          <label className="sx-demo-chk">
            תורות:{' '}
            <select value={s.ovTurns ?? ''} onChange={(e) => { restart({ qi: s.qi, turns: e.target.value || null }); e.target.blur(); }}>
              <option value="">כמו בשאלה ({(MINES_TURNS[Q.turns] || MINES_TURNS.order).label})</option>
              {Object.entries(MINES_TURNS).map(([k, t]) => <option key={k} value={k}>{t.label}</option>)}
            </select>
          </label>
          <button type="button" onClick={(e) => { e.currentTarget.blur(); restart(); }} title="R">↺</button>
          <button type="button" onClick={(e) => { e.currentTarget.blur(); setHelp((h) => !h); }} title="H">?</button>
          <button type="button" onClick={(e) => { e.currentTarget.blur(); setBarHidden(true); }} title="D">✕</button>
        </div>
      )}
    </div>
  );
}

// טבעת הזמן של התור – באותו עיצוב של שעון השאלה במשחק
function TurnRing({ left, total }) {
  if (left == null) return null;
  const sec = Math.ceil(left / 1000);
  return (
    <div className={`sx-ring mn-ring ${sec <= 3 ? 'is-urgent' : ''}`}>
      <svg viewBox="0 0 100 100" aria-hidden>
        <circle className="sx-ring-bg" cx="50" cy="50" r="44" />
        <circle className="sx-ring-fg" cx="50" cy="50" r="44" pathLength="1" style={{ strokeDashoffset: 1 - left / total }} />
      </svg>
      <b key={sec}>{sec}</b>
    </div>
  );
}

// ---- שורת ההסבר מתחת ללוח ----
function Caption({ s, pool, drawLit }) {
  let body = null;
  let tone = '';
  const name = (pid) => <b>{firstName(pid)}</b>;
  if (s.phase === 'draw') {
    const waiting = s.alive.length - s.draw.eligible.length;
    tone = 'draw';
    body = <>🎲 מגרילים מי עונה עכשיו{drawLit != null && <> · {name(drawLit)}</>}{waiting > 0 && <small>{waiting} ממתינים – כבר היו בתור יותר מאחרים</small>}</>;
  } else if (s.phase === 'turn' && s.cur != null) {
    tone = 'turn';
    body = s.alive.length === 1
      ? <>{name(s.cur)} לבד בשדה – אם ימצא את כל התשובות הנכונות, כל {pts(pool)} הנקודות שלו!</>
      : <>📞 התור של {name(s.cur)} · מקישים ספרה 1–9</>;
  } else if (s.phase === 'press') {
    tone = 'turn';
    body = <>📞 {name(s.pending.pid)} הקיש <b dir="ltr">{s.pending.slot + 1}</b>…</>;
  } else if (s.phase === 'reveal' && s.last) {
    const c = s.last.it == null ? null : cellOf(s, s.last.it);
    if (s.last.ok) { tone = 'fire'; body = <>🔥 {name(s.last.pid)} – {c.t}. בוער! תשובה נכונה</>; }
    else if (s.last.timeout) { tone = 'ice'; body = <>⏱ {name(s.last.pid)} לא הקיש בזמן – קפא</>; }
    else { tone = 'ice'; body = <>❄ {name(s.last.pid)} עלה על מוקש: <b>{c.t}</b>{c.why && <small>{c.why}</small>}</>; }
  } else if (s.phase === 'clear') {
    tone = s.alive.length ? 'fire' : 'ice';
    body = !s.alive.length ? <>❄ כולם קפאו – אין שורדים</>
      : safeLeft(s) === 0 ? <>🔥 כל התשובות הנכונות נמצאו!</>
        : <>❄ כל המוקשים התפוצצו – אין יותר סכנה</>;
  }
  if (!body) return null;
  return <div className={`mn-caption is-${tone}`} key={`${s.fx.id}-${tone}`}>{body}</div>;
}

function Intro({ sec, pool }) {
  return (
    <div className="sx-intro sx-intro-boom is-persist mn-intro">
      <div className="sx-intro-in">
        <div className="sx-intro-kicker">שאלה מיוחדת</div>
        <div className="sx-intro-mode mn-title">שדה מוקשים</div>
        <ul className="mn-rules">
          <li style={{ '--i': 0 }}>על הלוח <b>9 תשובות</b> – כמו 9 המקשים בטלפון</li>
          <li style={{ '--i': 1 }}>כל שחקן בתורו מקיש ספרה · <b>{sec} שניות</b></li>
          <li style={{ '--i': 2 }} className="is-fire">תשובה נכונה – <b>בוערת</b>, ממשיכים</li>
          <li style={{ '--i': 3 }} className="is-ice">מוקש, או לא הקשת בזמן – <b>קפאת</b> ויצאת</li>
          <li style={{ '--i': 4 }}>כל תשובה שנחשפת <b>מתחלפת באחרת</b> – עד שכל הנכונות נמצאו</li>
          <li style={{ '--i': 5 }}>השורדים מתחלקים ב-<b>{pts(pool)} נקודות</b></li>
        </ul>
      </div>
    </div>
  );
}

function QuestionCard({ s, pool, totalSafe, totalMines, mode }) {
  return (
    <div className="sx-intro sx-intro-boom is-persist mn-qcard">
      <div className="sx-intro-in">
        <div className="sx-intro-kicker">{s.qs.length > 1 ? `שאלה ${s.qi + 1} · ` : ''}{s.players.length} מתמודדים · {mode.icon} {mode.label}</div>
        <QuestionText q={{ id: `c${s.qi}`, text: Qof(s).q }} />
        <p className="sx-intro-sub">🔥 {totalSafe} תשובות נכונות · ❄ {totalMines} מוקשים · 🏆 {pts(pool)} נקודות לשורדים</p>
      </div>
    </div>
  );
}

// הגרלת סדר התורות בתחילת השאלה
function OrderDraw({ order }) {
  return (
    <div className="sx-intro sx-intro-boom is-persist mn-orderdraw">
      <div className="sx-intro-in">
        <div className="sx-intro-kicker">🎲 הגרלת סדר התורות</div>
        <div className="mn-order">
          {order.map((pid, i) => (
            <div key={pid} className="mn-order-p" style={{ '--d': `${1300 + i * ORDER_STEP}ms` }}>
              <span className="mn-order-n">{i + 1}</span>
              <Avatar avatar={byId[pid].avatar} name={byId[pid].name} className="sx-av" size={80} />
              <b>{firstName(pid)}</b>
            </div>
          ))}
        </div>
        <p className="sx-intro-sub">הסדר נשמר עד סוף השאלה</p>
      </div>
    </div>
  );
}

// סוף שאלה: השורדים בגדול, וכמה כל אחד קיבל
function Result({ result, pool }) {
  const { survivors, share } = result;
  const n = survivors.length;
  if (!n) {
    return (
      <div className="mn-result is-none">
        <div className="mn-frostwall" aria-hidden />
        <div className="sx-intro-kicker">אין שורדים</div>
        <h2 className="mn-result-title">כולם קפאו</h2>
        <p className="mn-result-sub">{pts(pool)} הנקודות נשארות בשדה</p>
      </div>
    );
  }
  const size = n === 1 ? 'one' : n <= 3 ? 'few' : n <= 6 ? 'some' : 'many';
  return (
    <div className={`mn-result is-${size}`}>
      <div className="mn-rays" aria-hidden />
      <div className="sx-intro-kicker">{n === 1 ? 'שורד יחיד' : `${n} שורדים`}</div>
      <h2 className="mn-result-title">{n === 1 ? `כל ${pts(pool)} הנקודות – שלו!` : `מתחלקים ב-${pts(pool)} נקודות`}</h2>
      <div className="mn-result-row">
        {survivors.map((pid, i) => (
          <div key={pid} className="mn-result-p" style={{ '--d': `${0.3 + i * 0.15}s` }}>
            {n === 1 && <span className="mn-crown">👑</span>}
            <Avatar avatar={byId[pid].avatar} name={byId[pid].name} className="sx-av" size={120} />
            <b>{byId[pid].name}</b>
            <span className="mn-result-pts" dir="ltr">+{pts(share)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// סיכום ההדמיה: כל השחקנים לפי הנקודות
function Final({ s }) {
  const ids = Object.keys(s.scores).map(Number);
  const all = [...new Set([...ids, ...s.players])];
  const rows = all.sort((a, b) => (s.scores[b] || 0) - (s.scores[a] || 0));
  const top = s.scores[rows[0]] || 0;
  return (
    <div className="mn-result mn-final">
      <div className="mn-rays" aria-hidden />
      <div className="sx-intro-kicker">סיכום</div>
      <h2 className="mn-result-title">הנקודות משדה המוקשים</h2>
      <ol className={`mn-final-list ${rows.length > 6 ? 'is-2col' : ''}`} style={rows.length > 6 ? { gridTemplateRows: `repeat(${Math.ceil(rows.length / 2)}, auto)` } : undefined}>
        {rows.map((pid, i) => {
          const isTop = top > 0 && (s.scores[pid] || 0) === top;
          return (
            <li key={pid} style={{ '--d': `${0.2 + i * 0.08}s` }} className={isTop ? 'is-top' : ''}>
              <span className="mn-final-n">{isTop ? '👑' : i + 1}</span>
              <Avatar avatar={byId[pid].avatar} name={byId[pid].name} className="sx-av" size={44} />
              <b>{byId[pid].name}</b>
              <em>{pts(s.scores[pid] || 0)}</em>
            </li>
          );
        })}
      </ol>
      <p className="mn-final-hint">R – מההתחלה</p>
    </div>
  );
}
