// "אש נגד קרח" – שאלות קבוצתיות (team_number / team_word) במשחק החי: החוקים והסבב – בלי מסד ובלי שעון אמיתי
// (כל פעולה מקבלת now). המצב של הסבב נשמר כ-JSON ב-games.team_state.cur (ראו services/game.js),
// כך שאחרי אתחול של השרת הסבב ממשיך בדיוק מאותו מקום. כל פעולה מחזירה מצב חדש (לא משנה את הקיים).
//
// החוקים (כמו בהדמיה – client/src/screen/FireIceDemo.jsx, ו-docs/SPEC-teams.md סעיף 6):
// · חום של ניחוש מספר: 1 − |ניחוש − תשובה| ÷ תשובה (כמו בבום, scoring.boomHeat).
// · חום של ניחוש מילה: (אות במקום הנכון + חצי על אות שבמילה אבל לא במקומה) ÷ אורך המילה.
// · המילים: 90%+ רותח · 70%+ חם · 40%+ פושר · 15%+ קר · פחות – קפוא. בקרח – הפוך.
// · מילה: כל burn_sec שניות הקבוצה שהניחוש הכי קרוב שלה גבוה יותר מעלימה אות מסיחה (שוויון – הגרלה).
// · פגיעה מדויקת – הסבב נגמר מיד. נגמר הזמן – הניחוש הכי קרוב מנצח (שוויון – מי שהגיעה אליו קודם).
//   אף אחד לא ניחש – אין מנצחת.
//
// ניחוש אחד לשחקן (single: true – docs/SPEC-modes.md סעיף 6): כל שחקן ברשימה (roster) מנחש פעם אחת (נוסף → dup).
// · acc: מספר – הדיוק של השאלה (scale/tolerance, כמו בניחוש אישי); מילה – הדמיון (shared/wordScore.mjs).
// · pts = scoring.points(acc, ms, sec, exact_bonus). אין סיום מוקדם בפגיעה ואין העלמת אותיות.
// · ציון קבוצה = ממוצע הנקודות של כל חברי הקבוצה ברשימה (מי שלא ניחש = 0). הממוצע הגבוה מנצח, שוויון – אין מנצחת.
const { boomHeat, boomTrend, trend: heatTrend, accuracy, points: pointsOf } = require('./scoring');
const { normalizeLetters, withFinal: finalForm, wordSimilarity, FINAL_TO_BASE: SHARED_FINAL_TO_BASE } = require('../shared/wordScore.mjs');

const TEAMS = ['fire', 'ice'];
const TEAM_NAMES = Object.freeze({ fire: 'קבוצת האש', ice: 'קבוצת הקרח' });
const TILES = 9;                        // לוח 3×3 – מקשים 1–9
const WORD_MIN = 2;
const WORD_MAX = 6;
const EPS = 1e-9;

// ---------- מילים ----------
const LOS = [0.9, 0.7, 0.4, 0.15, 0];
const BANDS = Object.freeze({ fire: ['רותח', 'חם', 'פושר', 'קר', 'קפוא'], ice: ['קפוא', 'קר', 'פושר', 'חם', 'רותח'] });
// מילת החום של הקבוצה (מה שהשחקן שומע / רואה)
function bandWord(team, heat) {
  const list = BANDS[team] || BANDS.fire;
  const h = Number(heat) || 0;
  return list[LOS.findIndex((lo) => h >= lo - EPS)] ?? list[list.length - 1];
}
// מגמה אובייקטיבית (warmer = מתקרב) → המילה של הקבוצה: באש מתקרבים = "התחממת", בקרח מתקרבים = "התקררת"
function trendWord(team, trend) {
  if (trend === 'same') return 'אותו דבר';
  if (trend !== 'warmer' && trend !== 'colder') return '';
  const closer = trend === 'warmer';
  return (team === 'ice' ? !closer : closer) ? 'התחממת' : 'התקררת';
}

// ---------- אותיות ----------
const FINAL_TO_BASE = SHARED_FINAL_TO_BASE;
const isHebrew = (ch) => /^[א-ת]$/.test(ch);
const isLatin = (ch) => /^[A-Za-z]$/.test(ch);
// אות במילה: עברית או אנגלית (באנגלית – תמיד אותיות גדולות, כמו על מקש)
const isLetter = (ch) => isHebrew(ch) || isLatin(ch);
// אות אחת בצורתה הרגילה (נרמול משותף – shared/wordScore.mjs); מה שאינו אות – כמו שהוא
const baseOf = (ch) => normalizeLetters(ch)[0] ?? ch;
// אותיות נפוצות להשלמת המסיחים (בלי סופיות). מילה באנגלית – משלימים באותיות אנגליות
const COMMON = [...'יוהלאמרבתשנדכעקפחסגזצט'];
const COMMON_EN = [...'ETAOINSRHLDCUMFPGWYBVK'];
// האותיות של מילה בצורתן הרגילה (בלי רווחים / סימנים)
const lettersOf = (word) => normalizeLetters(word);
// מילה באנגלית: נכתבת משמאל לימין (גם המשבצות על המסך)
const isLatinWord = (word) => lettersOf(word).some(isLatin);
// טקסט לתצוגה: האות האחרונה בצורתה הסופית
const withFinal = (letters) => finalForm(letters);

// ---------- קוד התשובה (לא חובה): הספרות שמקישים למילה הנכונה – ספרה 1–9 לכל אות, לפי הסדר ----------
// כשיש קוד – האותיות של המילה תמיד על המקשים האלה, ושאר האותיות (המסיחים) – במקומות הפנויים, בסדר אקראי.
// אות שחוזרת במילה – אותה ספרה; אותיות שונות – ספרות שונות. ריק = הסידור כולו אקראי בכל משחק
const cleanCode = (v) => String(v ?? '').replace(/[\s,.\-–_/|]+/g, '');
// בעיה בקוד (טקסט), או '' אם תקין / ריק. word – מילה תקינה
function codeProblem(word, code) {
  const c = cleanCode(code);
  if (!c) return '';
  const letters = lettersOf(word);
  if (!/^[1-9]+$/.test(c)) return 'קוד התשובה – ספרות 1 עד 9 בלבד';
  if (c.length !== letters.length) return `קוד התשובה – ספרה לכל אות במילה: ${letters.length} ספרות (נכתבו ${c.length})`;
  const digitOf = {};
  const letterOf = {};
  for (let i = 0; i < c.length; i++) {
    const l = letters[i];
    const d = c[i];
    if (digitOf[l] && digitOf[l] !== d) return `האות ${l} חוזרת במילה – צריך להקיש אותה באותה ספרה בכל פעם (${digitOf[l]})`;
    if (letterOf[d] && letterOf[d] !== l) return `הספרה ${d} כבר של האות ${letterOf[d]} – לכל אות אחרת ספרה אחרת`;
    digitOf[l] = d;
    letterOf[d] = l;
  }
  return '';
}

// ---------- אקראיות דטרמיניסטית (כמו בשדה מוקשים): מצב ה-RNG נשמר במצב (rs) ----------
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
const clone = (st) => JSON.parse(JSON.stringify(st));

// לוח האותיות: האותיות השונות של המילה + מסיחים (מה שחסר עד 9 – אותיות נפוצות שאינן במילה), בסדר אקראי.
// code – קוד התשובה (ראו למעלה): אם תקין, אותיות המילה על המקשים שלו, ורק שאר האותיות מעורבבות.
// מחזיר { tiles: 9 אותיות, ans: אינדקס האריח לכל אות במילה, decoyIdx: האריחים המסיחים }
function buildTiles(word, decoys = '', rng = Math.random, code = '') {
  const letters = lettersOf(word);
  const uniq = [...new Set(letters)];
  const room = Math.max(0, TILES - uniq.length);
  const extra = [...new Set(lettersOf(decoys))].filter((l) => !uniq.includes(l)).slice(0, room);
  const pool = (letters.some(isLatin) ? COMMON_EN : COMMON).filter((l) => !uniq.includes(l) && !extra.includes(l));
  while (extra.length < room && pool.length) extra.push(pool.splice(Math.floor(rng() * pool.length), 1)[0]);
  const c = cleanCode(code);
  let tiles;
  if (c && !codeProblem(word, c)) {
    const rest = shuffle(extra, rng);
    tiles = Array.from({ length: TILES }, () => null);
    letters.forEach((l, i) => { tiles[Number(c[i]) - 1] = l; });
    tiles = tiles.map((t) => t ?? rest.shift() ?? '');
  } else tiles = shuffle([...uniq, ...extra], rng);
  return {
    tiles,
    ans: letters.map((l) => tiles.indexOf(l)),
    decoyIdx: tiles.map((_, i) => i).filter((i) => !uniq.includes(tiles[i])),
  };
}

// מפתח טקסט (למשל "<gameId>:<questionId>") → seed של 32 ביט (FNV-1a)
function seedOf(key) {
  const s = String(key ?? '');
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h | 0;
}

// לוח דטרמיניסטי (docs/SPEC-modes.md סעיף 4): אותו seedKey → אותו לוח במסך, בשרת ובטלפון, גם אחרי אתחול.
// מחזיר { tiles, ans, decoyIdx, letters (התשובה, בסיסיות), word (התשובה עם סופית), latin }
function boardFor(word, decoys = '', code = '', seedKey = '') {
  const R = rngOf({ rs: seedOf(seedKey) });
  const b = buildTiles(word, decoys, R, code);
  const letters = lettersOf(word);
  return { tiles: b.tiles, ans: b.ans, decoyIdx: b.decoyIdx, letters, word: withFinal(letters), latin: letters.some(isLatin) };
}

// חום של ניחוש מילה: g – אינדקסי האריחים שהוקשו, ans – אינדקס האריח לכל אות במילה
function wordHeat(g, ans) {
  if (!Array.isArray(g) || !Array.isArray(ans) || !ans.length) return 0;
  let exact = 0;
  const left = {};
  const rest = [];
  ans.forEach((a, i) => { if (g[i] === a) exact++; else { left[a] = (left[a] || 0) + 1; rest.push(g[i]); } });
  let mis = 0;
  for (const x of rest) if (left[x] > 0) { mis++; left[x]--; }
  return (exact + 0.5 * mis) / ans.length;
}

// ---------- הסבב ----------
// פתיחת סבב. kind: number | word. players: המשתתפים. sec: אורך הסבב. number: answer · word: word, decoys, burn_sec, code (קוד התשובה)
// seedKey (לא חובה): לוח המילה דרך boardFor (דטרמיניסטי לפי המפתח); בלעדיו – לפי seed (כמו פעם).
// single: ניחוש אחד לשחקן – roster { [pid]: 'fire' | 'ice' } (השחקנים = המפתחות), scale / tolerance (מספר), exact_bonus
function open({ kind, qid, idx, seed, now, sec, players = [], answer = null, word = '', decoys = '', burn_sec = 0, code = '', points = 0, bonus = 0,
  seedKey = null, single = false, roster = null, scale = null, tolerance = null, exact_bonus = null }) {
  const st = {
    v: 1, qid, idx, kind: kind === 'word' ? 'word' : 'number', seed: seed | 0, rs: seed | 0,
    sec, points, bonus, start_at: now, end_at: now + sec * 1000,
    players: [...new Set(players)],
    last: {}, log: [], guesses: 0, best: { fire: null, ice: null }, result: null,
  };
  if (st.kind === 'number') {
    st.answer = Number(answer);
    st.digits = String(Math.abs(Math.trunc(st.answer))).length;
  } else {
    let b;
    if (seedKey != null && seedKey !== '') b = boardFor(word, decoys, code, seedKey);
    else {
      const R = rngOf(st);
      b = buildTiles(word, decoys, R, code);
      R.save();
    }
    st.word = String(word);
    st.tiles = b.tiles;
    st.ans = b.ans;
    st.decoy = b.decoyIdx;
    st.removed = {};
    st.burn_sec = burn_sec || 0;
    st.next_burn_at = st.burn_sec > 0 && st.decoy.length ? now + st.burn_sec * 1000 : null;
  }
  if (single) {
    st.single = true;
    st.roster = {};
    for (const [pid, t] of Object.entries(roster || {})) if (TEAMS.includes(t)) st.roster[pid] = t;
    st.players = Object.keys(st.roster).map(Number);
    st.scale = scale ?? null;
    st.tolerance = tolerance ?? null;
    st.exact_bonus = exact_bonus ?? null;
    if (st.kind === 'word') { st.burn_sec = 0; st.next_burn_at = null; }
  }
  return st;
}

// טקסט של ניחוש (לתצוגה ולדוח): מספר, או האותיות שעל האריחים
const guessText = (st, g) => (st.kind === 'number' ? String(g) : withFinal(g.map((i) => st.tiles[i] ?? '')));

// פענוח ההקשה מהטלפון: number – מספר שלם 0..999999999; word – בדיוק אורך המילה ספרות 1–9.
// מחזיר { g, v } (g: המספר / אינדקסי האריחים, v: הערך המספרי לשמירה) או null אם לא תקין
function parseGuess(st, digits) {
  const s = String(digits ?? '').trim();
  if (st.kind === 'number') {
    if (!/^\d{1,9}$/.test(s)) return null;
    const v = Number(s);
    return { g: v, v };
  }
  if (s.length !== st.ans.length || !/^[1-9]+$/.test(s)) return null;
  return { g: [...s].map((d) => Number(d) - 1), v: Number(s) };
}

// ניחוש של שחקן (pid) מקבוצה team. guess – כפי שהחזיר parseGuess (g).
// מחזיר { state, heat, trend, exact, seq (מספר הניחוש של השחקן), text }; state.result נקבע בפגיעה
function guess(state, { pid, team, g, now }) {
  if (state.single) return guessOnce(state, { pid, team, g, now });
  const st = clone(state);
  const exact = st.kind === 'number' ? g === st.answer : g.length === st.ans.length && g.every((x, i) => x === st.ans[i]);
  const heat = exact ? 1 : st.kind === 'number' ? boomHeat(g, st.answer) : wordHeat(g, st.ans);
  const prev = st.last[pid];
  // מגמה אובייקטיבית: במספר – לפי המרחק עצמו (גם מעבר לכפול מהתשובה רואים התקרבות), במילה – לפי החום
  const trend = !prev ? null : st.kind === 'number' ? boomTrend(prev.v, g, st.answer) : heatTrend(prev.heat, heat);
  const text = guessText(st, g);
  const n = (prev ? prev.n : 0) + 1;
  st.guesses += 1;
  st.last[pid] = { heat, trend, exact, at: now, team, n, v: st.kind === 'number' ? g : Number(g.map((x) => x + 1).join('')), text };
  st.log.push({ pid, team, heat, trend, exact, seq: st.guesses, at: now, text });
  if (st.log.length > 12) st.log.splice(0, st.log.length - 12);
  const b = st.best[team];
  if (!b || heat > b.heat + EPS) st.best[team] = { heat, pid, at: now, text };
  if (exact) st.result = { team, pid, timeout: false, heat: 1, value: text, at: now };
  return { state: st, heat, trend, exact, seq: n, text };
}

// ניחוש אחד לשחקן (single). ניחוש נוסף → { state (ללא שינוי), dup: true }.
// שחקן שלא ברשימה (הצטרף באמצע) נוסף לקבוצה שלו. מחזיר { state, heat (= acc), acc, pts, trend: null, exact, seq: 1, text, marks }
function guessOnce(state, { pid, team, g, now }) {
  if (state.last[pid]) return { state, dup: true };
  const st = clone(state);
  if (!st.roster[pid] && TEAMS.includes(team)) { st.roster[pid] = team; st.players.push(Number(pid)); }
  const tm = st.roster[pid] || team;
  let acc;
  let exact;
  let marks;
  if (st.kind === 'number') {
    acc = accuracy({ type: 'number', answer_value: st.answer, scale: st.scale, tolerance: st.tolerance }, g);
    exact = g === st.answer;
  } else {
    const sim = wordSimilarity(g.map((i) => st.tiles[i] ?? ''), st.ans.map((i) => st.tiles[i]));
    acc = sim.score;
    exact = sim.exact;
    marks = sim.marks;
  }
  const pts = pointsOf(acc, now - st.start_at, st.sec, st.exact_bonus == null ? undefined : st.exact_bonus);
  const text = guessText(st, g);
  const v = st.kind === 'number' ? g : Number(g.map((x) => x + 1).join(''));
  st.guesses += 1;
  st.last[pid] = { heat: acc, pts, team: tm, text, ...(marks ? { marks } : {}), exact, at: now, n: 1, v };
  st.log.push({ pid, team: tm, heat: acc, trend: null, exact, seq: st.guesses, at: now, text });
  if (st.log.length > 12) st.log.splice(0, st.log.length - 12);
  const b = st.best[tm];
  if (TEAMS.includes(tm) && (!b || acc > b.heat + EPS)) st.best[tm] = { heat: acc, pid, at: now, text };
  return { state: st, heat: acc, acc, pts, trend: null, exact, seq: 1, text, marks, dup: false };
}

// כל השחקנים ברשימה כבר ניחשו (single – ה-roster; אחרת – players)
function allIn(st) {
  const ids = st.single ? Object.keys(st.roster || {}) : (st.players || []);
  return ids.length > 0 && ids.every((p) => st.last[p]);
}

// הקבוצה המובילה (הניחוש הכי קרוב שלה גבוה יותר). שוויון: tie – 'earlier' (מי שהגיעה קודם) או 'random'
function leader(st, tie, R) {
  const f = st.best.fire;
  const i = st.best.ice;
  if (!f && !i) return tie === 'earlier' ? null : (R() < 0.5 ? 'fire' : 'ice');
  if (!i) return 'fire';
  if (!f) return 'ice';
  if (Math.abs(f.heat - i.heat) > EPS) return f.heat > i.heat ? 'fire' : 'ice';
  if (tie === 'earlier') return f.at <= i.at ? 'fire' : 'ice';
  return R() < 0.5 ? 'fire' : 'ice';
}

// טיימר: העלמת אותיות שהגיע זמנן (עד סוף הסבב), וסוף הסבב (end_at + grace). מחזיר { state, burned, ended }
function tick(state, now, grace = 0) {
  if (state.result) return { state, burned: [], ended: false };
  let st = state;
  const burned = [];
  if (st.kind === 'word' && !st.single) {
    while (st.next_burn_at != null && now >= st.next_burn_at && st.next_burn_at < st.end_at) {
      if (st === state) st = clone(state);
      const left = st.decoy.filter((t) => !st.removed[t]);
      if (!left.length) { st.next_burn_at = null; break; }
      const R = rngOf(st);
      const by = leader(st, 'random', R);
      const tile = left[Math.floor(R() * left.length)];
      R.save();
      st.removed[tile] = { by, at: st.next_burn_at };
      burned.push({ tile, by });
      st.next_burn_at = left.length > 1 ? st.next_burn_at + st.burn_sec * 1000 : null;
    }
  }
  if (now >= st.end_at + grace) return { state: finish(st, now), burned, ended: true };
  return { state: st, burned, ended: false };
}

// סוף הסבב בלי פגיעה (נגמר הזמן / המנחה סיימה): הניחוש הכי קרוב מנצח, שוויון – מי שהגיעה אליו קודם
function finish(state, now) {
  if (state.result) return state;
  const st = clone(state);
  if (st.single) {
    // ממוצע לכל קבוצה: סכום הנקודות של מי שניחש ÷ כל חברי הקבוצה ברשימה
    const res = {};
    for (const t of TEAMS) {
      const ids = Object.keys(st.roster).filter((p) => st.roster[p] === t);
      const done = ids.filter((p) => st.last[p]);
      const sum = done.reduce((a, p) => a + (Number(st.last[p].pts) || 0), 0);
      res[t] = { avg: sum / Math.max(1, ids.length), size: ids.length, guessed: done.length };
    }
    const d = res.fire.avg - res.ice.avg;
    const team = Math.abs(d) <= EPS ? null : d > 0 ? 'fire' : 'ice';
    const heat = Object.values(st.last).reduce((a, l) => Math.max(a, Number(l.heat) || 0), 0);
    st.result = { single: true, teams: res, team, timeout: !allIn(st), at: now, pid: null, heat, value: '' };
    st.next_burn_at = null;
    return st;
  }
  const team = leader(st, 'earlier');
  const b = team ? st.best[team] : null;
  st.result = { team, pid: b ? b.pid : null, timeout: true, heat: b ? b.heat : 0, value: b ? b.text : '', at: now };
  st.next_burn_at = null;
  return st;
}

// הקפאה: כל זמני הסבב זזים קדימה במשך ההקפאה
function shift(state, ms) {
  const st = clone(state);
  for (const k of ['start_at', 'end_at', 'next_burn_at']) if (st[k] != null) st[k] += ms;
  for (const e of st.log) e.at += ms;
  for (const l of Object.values(st.last)) l.at += ms;
  for (const t of TEAMS) if (st.best[t]) st.best[t].at += ms;
  for (const r of Object.values(st.removed || {})) r.at += ms;
  return st;
}

// הארכת הסבב החי
function extend(state, sec) {
  const st = clone(state);
  st.end_at += sec * 1000;
  return st;
}

module.exports = {
  TEAMS, TEAM_NAMES, TILES, WORD_MIN, WORD_MAX, BANDS, FINAL_TO_BASE,
  bandWord, trendWord, wordHeat, buildTiles, boardFor, seedOf, lettersOf, withFinal, baseOf, isHebrew, isLatin, isLetter, isLatinWord, cleanCode, codeProblem,
  open, parseGuess, guess, allIn, tick, finish, shift, extend, leader, guessText,
};
