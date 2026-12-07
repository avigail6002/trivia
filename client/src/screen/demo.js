import { useCallback, useEffect, useMemo, useState } from 'react';

// ===== מצב הדגמה: /screen/demo =====
// פרק v3 שלם עם 10 שחקנים מדומים. ה-snapshots נבנים בדיוק בצורת SPEC-v3 §14.4,
// כולל כללי ההסתרה של המסך (אחוזים/תשובה/דיוק/ניקוד – null עד החשיפה; המספר הסודי – עד סוף הבום).
// פרמטרים בכתובת: ?step=N (קפיצה לשלב, 1-based), ?fill=1 (כל התגובות כבר הגיעו), ?gallery=1 (מצב יציע)

const T_LIMIT = 20; // שניות לשאלה
const EXACT_BONUS = 200;
const BOOM_BONUS = 500;
const GUESS_SEC = 10;
const PLAYBACK_MS = 1200; // הערכת זמן השמעת המשוב בטלפון
const CHAPTER_NO = 2;
const GAME_FIRST = 7; // אינדקס הפריט הראשון של הפרק במשחק
const GAME_TOTAL = 21;

const svgAvatar = (emoji, c1, c2) => `data:image/svg+xml;utf8,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs><rect width="100" height="100" fill="url(#g)"/><text x="50" y="68" font-size="54" text-anchor="middle">${emoji}</text></svg>`,
)}`;

const NO_AV = { url: null, text: null, color: null };
export const DEMO_PLAYERS = [
  { id: 1, name: 'משה כהן', avatar: { url: svgAvatar('🦁', '#F6B042', '#C0392B'), text: null, color: null } },
  { id: 2, name: 'יעקב לוי', avatar: NO_AV },
  { id: 3, name: 'אברהם פרידמן', avatar: { url: svgAvatar('📚', '#4FB3E8', '#1B2A41'), text: null, color: null } },
  { id: 4, name: 'יצחק ברגר', avatar: { url: null, text: 'יצחק', color: '#16A085' } },
  { id: 5, name: 'שמואל גולדברג', avatar: NO_AV },
  { id: 6, name: 'דוד רוזן', avatar: { url: svgAvatar('🎻', '#8E44AD', '#2C3E50'), text: null, color: null } },
  { id: 7, name: 'אליהו שפירא', avatar: { url: null, text: 'אלי', color: '#8E44AD' } },
  { id: 8, name: 'נחום קליין', avatar: { url: svgAvatar('🌟', '#F2C14E', '#D35400'), text: null, color: null } },
  { id: 9, name: 'מנחם וייס', avatar: NO_AV },
  { id: 10, name: 'חיים אדלר', avatar: { url: svgAvatar('🍎', '#3D6B4F', '#27AE60'), text: null, color: null } },
];
const IDS = DEMO_PLAYERS.map((p) => p.id);
const SKILL = { 1: 0.9, 2: 0.55, 3: 0.82, 4: 0.45, 5: 0.7, 6: 0.38, 7: 0.62, 8: 0.5, 9: 0.42, 10: 0.76 };
// הערב עד עכשיו (פרק 1 כבר שוחק)
const PREV_EVENING = { 1: 4210, 2: 1880, 3: 5320, 4: 1210, 5: 3390, 6: 950, 7: 2760, 8: 2050, 9: 1430, 10: 3870 };
const PREV_WINS = { 3: 1 };

// ---- פריטי הפרק: 6 שאלות הדחה + בום ----
const ITEMS = [
  { id: 201, type: 'choice', category: 'תנ״ך', text: 'כמה ספרים יש בתנ״ך?', options: [['24', 100], ['22', 70], ['39', 40], ['12', 10]] },
  { id: 202, type: 'number', category: 'חשבון', text: 'כמה דקות יש בשבוע?', unit: 'דקות', answer: 10080 },
  { id: 203, type: 'poll', category: 'סקר', text: 'מה אתם הכי אוהבים לשתות בבוקר?', options: [['קפה'], ['תה'], ['מיץ'], ['מים']], ask: 1 },
  { id: 204, type: 'choice', category: 'טבע', text: 'כמה רגליים יש לעכביש?', options: [['8', 100], ['6', 60], ['10', 40], ['4', 10]],
    media: { kind: 'image', mode: 'with', sec: 0, caption: 'רמז: עכביש הוא בכלל לא חרק!', url: 'data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%20400%20300%22%3E%3Crect%20width%3D%22400%22%20height%3D%22300%22%20fill%3D%22%231b2a1f%22%2F%3E%3Cg%20stroke%3D%22%232b2b2b%22%20stroke-width%3D%229%22%20stroke-linecap%3D%22round%22%20fill%3D%22none%22%3E%3Cpath%20d%3D%22M180%20140%20Q120%2090%2070%20110%20M180%20150%20Q110%20130%2060%20160%20M185%20160%20Q120%20180%2070%20220%20M190%20170%20Q150%20220%20110%20260%20M220%20140%20Q280%2090%20330%20110%20M220%20150%20Q290%20130%20340%20160%20M215%20160%20Q280%20180%20330%20220%20M210%20170%20Q250%20220%20290%20260%22%2F%3E%3C%2Fg%3E%3Cellipse%20cx%3D%22200%22%20cy%3D%22185%22%20rx%3D%2242%22%20ry%3D%2250%22%20fill%3D%22%233a3a3a%22%2F%3E%3Ccircle%20cx%3D%22200%22%20cy%3D%22130%22%20r%3D%2230%22%20fill%3D%22%234a4a4a%22%2F%3E%3Ccircle%20cx%3D%22190%22%20cy%3D%22124%22%20r%3D%226%22%20fill%3D%22%23fff%22%2F%3E%3Ccircle%20cx%3D%22210%22%20cy%3D%22124%22%20r%3D%226%22%20fill%3D%22%23fff%22%2F%3E%3Ccircle%20cx%3D%22191%22%20cy%3D%22125%22%20r%3D%223%22%20fill%3D%22%23111%22%2F%3E%3Ccircle%20cx%3D%22211%22%20cy%3D%22125%22%20r%3D%223%22%20fill%3D%22%23111%22%2F%3E%3C%2Fsvg%3E' } },
  { id: 205, type: 'number', category: 'חשבון', text: 'כמה שניות יש ביממה?', unit: 'שניות', answer: 86400 },
  { id: 206, type: 'choice', category: 'גאוגרפיה', text: 'איזו מדינה היא הגדולה בעולם בשטחה?', options: [['רוסיה', 100], ['קנדה', 75], ['סין', 50], ['ברזיל', 20]] },
  { id: 207, type: 'boom', category: 'בום', text: 'המערכת בחרה מספר סודי בן ארבע ספרות – מצאו אותו!', target: 4271 },
];

// ---- סימולציה דטרמיניסטית ----
function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const speedMult = (ms) => (ms <= 2000 ? 1.5 : 1 + (0.3 * Math.max(0, T_LIMIT * 1000 - ms)) / (T_LIMIT * 1000 - 2000));
const pointsOf = (acc, ms) => 1000 * acc * acc * speedMult(ms) + (acc === 1 ? EXACT_BONUS : 0);
const heatOf = (g, t) => Math.max(0, 1 - Math.log(1 + Math.abs(g - t)) / Math.log(9000));

const SIM = (() => {
  const rnd = mulberry32(20261206);
  const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(2 * Math.PI * rnd());
  const msFor = (id) => Math.round(1500 + rnd() * 12500 * (1.25 - SKILL[id] * 0.6));
  let active = [...IDS];
  const score = Object.fromEntries(IDS.map((id) => [id, 0]));
  const rounds = [];
  ITEMS.slice(0, 6).forEach((it, qi) => {
    const before = { ...score };
    const activeBefore = [...active];
    const resp = [];
    let votes = null, percents = null, voteResp = [];
    for (const id of active) {
      const sk = SKILL[id];
      const ms = msFor(id);
      if (it.type === 'choice') {
        let d;
        if (rnd() < sk) d = 1;
        else { const others = [2, 3, 4]; d = others[Math.min(2, Math.floor(rnd() * rnd() * 3))]; }
        const acc = it.options[d - 1][1] / 100;
        resp.push({ player_id: id, kind: 'answer', digit: d, value: d, accuracy: acc, points: pointsOf(acc, ms), correct: acc >= 0.9, ms });
      } else if (it.type === 'number') {
        if (it.id === 202 && id === 9) continue; // מישהו לא ענה
        const g = Math.max(1, Math.round(it.answer * (1 + gauss() * (1.08 - sk) * 0.55)));
        const acc = Math.max(0, 1 - Math.abs(g - it.answer) / Math.abs(it.answer));
        resp.push({ player_id: id, kind: 'answer', digit: null, value: g, accuracy: acc, points: pointsOf(acc, ms), correct: acc >= 0.9, ms });
      }
    }
    if (it.type === 'poll') {
      votes = [0, 0, 0, 0];
      const w = [0.45, 0.25, 0.18, 0.12];
      voteResp = active.map((id) => {
        let r = rnd(), d = 1;
        for (let i = 0; i < 4; i++) { if (r < w[i]) { d = i + 1; break; } r -= w[i]; }
        votes[d - 1]++;
        return { player_id: id, kind: 'vote', digit: d, value: d, accuracy: null, points: null, correct: null, ms: Math.round(1200 + rnd() * 9000) };
      });
      const sum = votes.reduce((a, b) => a + b, 0);
      percents = votes.map((v) => Math.round((v / sum) * 100));
      const truth = percents[it.ask - 1];
      for (const id of active) {
        const ms = msFor(id);
        const est = Math.max(0, Math.min(100, Math.round(truth + gauss() * (1.05 - SKILL[id]) * 45)));
        const acc = Math.max(0, 1 - Math.abs(est - truth) / 50);
        resp.push({ player_id: id, kind: 'estimate', digit: null, value: est, accuracy: acc, points: pointsOf(acc, ms), correct: acc >= 0.9, ms });
      }
    }
    resp.forEach((r) => { score[r.player_id] += r.points; });
    // הדחה (SPEC §5)
    const n = active.length;
    const r = 6 - qi;
    const quota = Math.max(0, Math.min(n - 2, Math.round((n - 2) / r)));
    const sorted = [...active].sort((a, b) => score[a] - score[b]);
    const eliminated = sorted.slice(0, quota);
    const ranking = [...active].sort((a, b) => score[b] - score[a]).map((id) => ({ player_id: id, chapter_score: score[id] }));
    rounds.push({ it, resp, voteResp, votes, percents, quota, eliminated, ranking, activeBefore, before, after: { ...score } });
    active = active.filter((id) => !eliminated.includes(id));
  });
  // בום: שני שחקני הגמר. המוביל פוגע בסוף.
  const finalists = [...active].sort((a, b) => score[b] - score[a]);
  const [A, B] = finalists;
  const target = ITEMS[6].target;
  const seqA = [5000, 3000, 4500, 4200, 4300, 4255, 4276, 4271];
  const seqB = [2000, 6000, 4000, 4400, 4120, 4320, 4262];
  const script = [];
  for (let i = 0; i < seqA.length; i++) {
    script.push([A, seqA[i]]);
    if (seqB[i] != null) script.push([B, seqB[i]]);
  }
  const last = {};
  const seqs = {};
  const guesses = script.map(([pid, v]) => {
    seqs[pid] = (seqs[pid] || 0) + 1;
    const d = Math.abs(v - target);
    const prev = last[pid];
    const trend = prev == null ? null : d < prev ? 'warmer' : d > prev ? 'colder' : 'same';
    last[pid] = d;
    return { player_id: pid, seq: seqs[pid], value: v, heat: heatOf(v, target), trend };
  });
  const survived = guesses.filter((g) => g.player_id === B).length;
  return { rounds, finalists, winner: A, runnerUp: B, guesses, target, chapterScore: { ...score }, survived };
})();

// ---- שלבי ההדגמה ----
const Q = (qi, stage, label) => ({ id: `q${qi + 1}-${stage}`, label, qi, stage });
export const STEPS = [
  { id: 'lobby', label: 'לובי – מצטרפים', scene: 'lobby' },
  { id: 'intro', label: `פרק ${CHAPTER_NO} – כרטיס פתיחה`, scene: 'intro' },
  Q(0, 'open', 'ש1 אמריקאית – פתוחה'),
  Q(0, 'closed', 'ש1 – נסגרה'),
  Q(0, 'revealed', 'ש1 – חשיפה + הדחה'),
  Q(1, 'open', 'ש2 מספרית – פתוחה'),
  Q(1, 'closed', 'ש2 – נסגרה'),
  Q(1, 'revealed', 'ש2 – חשיפה + הדחה'),
  Q(2, 'open', 'ש3 סקר – הצבעה'),
  Q(2, 'closed', 'ש3 – הצבעה נסגרה'),
  Q(2, 'est_open', 'ש3 – הערכה'),
  Q(2, 'est_closed', 'ש3 – הערכה נסגרה'),
  Q(2, 'revealed', 'ש3 – חשיפה + הדחה'),
  Q(3, 'open', 'ש4 אמריקאית – פתוחה'),
  Q(3, 'revealed', 'ש4 – חשיפה + הדחה'),
  Q(4, 'open', 'ש5 מספרית – פתוחה'),
  Q(4, 'revealed', 'ש5 – חשיפה + הדחה'),
  Q(5, 'open', 'ש6 אמריקאית – פתוחה'),
  Q(5, 'revealed', 'ש6 – חשיפה: נשארו 2'),
  { id: 'boom', label: 'בום 💥 – ניחושים חיים', scene: 'boom' },
  { id: 'boom-hit', label: 'בום – פגיעה!', scene: 'boom', hit: true },
  { id: 'chapter-end', label: 'סוף פרק – המנצח', scene: 'chapter_end' },
  { id: 'evening', label: 'טבלת הערב', scene: 'chapter_end', lb: true },
  { id: 'end', label: 'סוף הערב – בימה', scene: 'ended' },
];

// כמה תגובות אפשר "להוסיף" בשלב
export function maxFor(step) {
  if (step.scene === 'lobby') return DEMO_PLAYERS.length;
  if (step.scene === 'boom') return step.hit ? 0 : SIM.guesses.length;
  if (step.qi == null) return 0;
  const R = SIM.rounds[step.qi];
  if (step.stage === 'open') return R.it.type === 'poll' ? R.voteResp.length : R.resp.length;
  if (step.stage === 'est_open') return R.resp.length;
  return 0;
}

const GAME = (status, mode) => ({
  id: 'demo', name: 'ערב 7-בום – הדגמה', join_code: '4827', status,
  settings: { eliminated_mode: mode, exact_bonus: EXACT_BONUS, boom_bonus: BOOM_BONUS, boom_guess_sec: GUESS_SEC, finalists: 2 },
});

// סטטוס ושעת הדחה לכל שחקן, אחרי qi סבבים שהסתיימו
function statusMap(doneRounds, mode) {
  const m = new Map(IDS.map((id) => [id, { status: 'active', eliminated_at: null }]));
  SIM.rounds.slice(0, doneRounds).forEach((R, i) => {
    R.eliminated.forEach((id) => m.set(id, { status: mode === 'gallery' ? 'gallery' : 'eliminated', eliminated_at: i + 1 }));
  });
  return m;
}

function withRanks(players) {
  const ev = [...players].sort((a, b) => b.chapter_wins - a.chapter_wins || b.evening_score - a.evening_score);
  const ch = [...players].sort((a, b) => b.chapter_score - a.chapter_score);
  return players.map((p) => ({ ...p, rank: ev.indexOf(p) + 1, chapter_rank: ch.indexOf(p) + 1 }));
}

function buildPlayers({ scores, statuses, extraEvening = {}, wins = PREV_WINS }) {
  return withRanks(DEMO_PLAYERS.map((p) => ({
    id: p.id, name: p.name, avatar: p.avatar,
    status: statuses.get(p.id).status,
    chapter_score: scores[p.id] ?? 0,
    evening_score: PREV_EVENING[p.id] + (scores[p.id] ?? 0) + (extraEvening[p.id] ?? 0),
    chapter_wins: wins[p.id] ?? 0,
    eliminated_at: statuses.get(p.id).eliminated_at,
  })));
}

const hide = (r) => ({ player_id: r.player_id, kind: r.kind, digit: null, value: null, accuracy: null, points: null, correct: null, ms: r.ms });
const byMs = (a, b) => a.ms - b.ms;

export function buildSnapshot({ stepIdx, k, lobbyCount, openedAt, mode, times, lb }) {
  const step = STEPS[stepIdx];
  const now = Date.now();
  const base = {
    server_now: now, yemotPhone: '077-2223344', total: GAME_TOTAL, time_limit_sec: T_LIMIT,
    poll: null, elimination: null, boom: null, responses: [], showLeaderboard: !!(step.lb || lb),
  };
  const chapter = (itemNo, extra = {}) => ({
    number: CHAPTER_NO, title: 'ידע כללי', count: 3, first: itemNo === 1, first_index: GAME_FIRST, status: 'live', item_no: itemNo, items: ITEMS.length,
    elim_left: Math.max(0, ITEMS.length - 1 - itemNo + 1), winner_id: null, ...extra,
  });

  if (step.scene === 'lobby') {
    const players = DEMO_PLAYERS.slice(0, lobbyCount).map((p, i) => ({
      id: p.id, name: p.name, avatar: p.avatar, status: 'active', chapter_score: 0, evening_score: 0, chapter_wins: 0, rank: i + 1, chapter_rank: null, eliminated_at: null,
    }));
    return { ...base, game: GAME('live', mode), stage: 'idle', index: -1, opened_at: null, chapter: null, question: null, players, counts: { players: players.length, active: players.length, answered: 0 } };
  }

  if (step.scene === 'intro') {
    const players = buildPlayers({ scores: {}, statuses: statusMap(0, mode) });
    return { ...base, game: GAME('live', mode), stage: 'idle', index: GAME_FIRST, opened_at: null, chapter: chapter(1), question: null, players, counts: { players: 10, active: 10, answered: 0 } };
  }

  if (step.qi != null) {
    const R = SIM.rounds[step.qi];
    const { it } = R;
    const { stage } = step;
    const revealed = stage === 'revealed';
    const statuses = statusMap(revealed ? step.qi + 1 : step.qi, mode);
    const players = buildPlayers({ scores: revealed ? R.after : R.before, statuses });
    const timed = stage === 'open' || stage === 'est_open';
    let responses = [];
    let answered = 0;
    if (it.type === 'poll') {
      const votes = [...R.voteResp].sort(byMs);
      const ests = [...R.resp].sort(byMs);
      const v = stage === 'open' ? votes.slice(0, k) : votes;
      const e = stage === 'est_open' ? ests.slice(0, k) : ['est_closed', 'revealed'].includes(stage) ? ests : [];
      responses = [...v.map((r) => (revealed ? r : hide(r))), ...e.map((r) => (revealed ? r : hide(r)))];
      answered = ['open', 'closed'].includes(stage) ? v.length : e.length;
    } else {
      const list = [...R.resp].sort(byMs);
      const shown = timed ? list.slice(0, k) : list;
      responses = shown.map((r) => (revealed ? r : hide(r)));
      answered = shown.length;
    }
    const itemNo = step.qi + 1;
    return {
      ...base,
      game: GAME('live', mode),
      stage,
      index: GAME_FIRST + step.qi,
      opened_at: openedAt,
      chapter: chapter(itemNo),
      question: {
        id: it.id, number: step.qi + 1, type: it.type, scale: it.type === 'number' ? 'percent' : null, text: it.text, category: it.category, unit: it.unit ?? null,
        options: (it.options || []).map(([text, pct], i) => ({ n: i + 1, text, percent: revealed && it.type === 'choice' ? pct : null })),
        answer_value: revealed && it.type === 'number' ? it.answer : null,
        ask_option: it.ask ?? null,
        target: null,
        media: it.media || null, // הדגמת מדיה עם משפט ליווי (ש4)
      },
      players,
      responses,
      counts: { players: 10, active: R.activeBefore.length, answered },
      poll: it.type === 'poll' && revealed ? { votes: R.votes, percents: R.percents, ask_option: it.ask } : null,
      elimination: revealed ? { quota: R.quota, eliminated: R.eliminated, ranking: R.ranking } : null,
    };
  }

  // ---- בום / סוף פרק / סוף ערב ----
  const it = ITEMS[6];
  const statuses = statusMap(6, mode);
  const final = step.scene !== 'boom' || step.hit;
  const shownGuesses = step.scene === 'boom' && !step.hit ? SIM.guesses.slice(0, k) : SIM.guesses;
  const hit = shownGuesses.length === SIM.guesses.length;
  const T = (i) => (times[i] != null ? times[i] : openedAt - (SIM.guesses.length - i) * 1500);
  const guesses = shownGuesses.map((g, i) => ({ ...g, at: T(i) }));
  const deadlines = {};
  if (!hit) {
    SIM.finalists.forEach((id) => {
      const mine = guesses.filter((g) => g.player_id === id);
      const from = mine.length ? mine[mine.length - 1].at : openedAt + 2200;
      deadlines[id] = from + PLAYBACK_MS + GUESS_SEC * 1000 + 3000;
    });
  }
  const scores = SIM.chapterScore;
  const ended = step.scene !== 'boom' || hit;
  if (ended) {
    SIM.finalists.forEach((id) => { if (id !== SIM.winner) statuses.set(id, { status: mode === 'gallery' ? 'gallery' : 'eliminated', eliminated_at: 7 }); });
  }
  const extra = ended ? { [SIM.winner]: BOOM_BONUS, [SIM.runnerUp]: 20 * SIM.survived } : {};
  const wins = ended ? { ...PREV_WINS, [SIM.winner]: (PREV_WINS[SIM.winner] || 0) + 1 } : PREV_WINS;
  const players = buildPlayers({ scores, statuses, extraEvening: extra, wins });
  const stage = step.scene === 'boom' ? 'boom' : 'chapter_end';
  return {
    ...base,
    game: GAME(step.scene === 'ended' ? 'ended' : 'live', mode),
    stage: step.scene === 'ended' ? 'chapter_end' : stage,
    index: GAME_FIRST + 6,
    opened_at: openedAt,
    chapter: chapter(7, { elim_left: 0, winner_id: ended ? SIM.winner : null, status: ended ? 'ended' : 'live' }),
    time_limit_sec: null,
    question: { id: it.id, number: 7, type: 'boom', text: it.text, category: it.category, unit: null, options: [], answer_value: null, ask_option: null, target: ended ? SIM.target : null },
    players,
    counts: { players: 10, active: ended ? 1 : 2, answered: 0 },
    boom: {
      finalists: SIM.finalists, guess_sec: GUESS_SEC, guesses, deadlines, out: [], winner_id: hit ? SIM.winner : null, target: hit ? SIM.target : null, bonus: BOOM_BONUS,
    },
    showLeaderboard: !!((step.lb && final) || lb),
  };
}

// ריצה עצמית: כמה זמן להשאיר כל שלב על המסך (אחרי שכל התגובות הגיעו) לפני המעבר לבא
function holdFor(step) {
  if (step.id === 'end') return 10000;
  if (step.id === 'evening') return 6500;
  if (step.scene === 'chapter_end') return 7500;
  if (step.scene === 'boom') return step.hit ? 8500 : 2500;
  if (step.scene === 'intro') return 4500;
  if (step.scene === 'lobby') return 2500;
  if (step.stage === 'revealed') return 8000;
  if (step.stage === 'open' || step.stage === 'est_open') return 1800;
  return 2600;
}

// בקר ההדגמה
const urlParam = (name) => {
  try { return new URLSearchParams(window.location.search).get(name); } catch { return null; }
};

export function useDemo() {
  const [stepIdx, setStepIdx] = useState(() => {
    const s = Number(urlParam('step'));
    return s >= 1 && s <= STEPS.length ? s - 1 : 0;
  });
  const [k, setK] = useState(() => (urlParam('fill') ? 99 : 0));
  const [lobbyCount, setLobbyCount] = useState(() => (urlParam('fill') ? DEMO_PLAYERS.length : 3));
  const [openedAt, setOpenedAt] = useState(() => Date.now());
  const [times, setTimes] = useState([]);
  const [auto, setAuto] = useState(true);
  const [mode, setMode] = useState(() => (urlParam('gallery') ? 'gallery' : 'out'));
  const [lb, setLb] = useState(false);
  const [play, setPlay] = useState(() => urlParam('play') != null); // ריצה עצמית בין השלבים
  const step = STEPS[stepIdx];
  const max = maxFor(step);
  const count = step.scene === 'lobby' ? lobbyCount : Math.min(k, max);

  const go = useCallback((i) => {
    const n = Math.max(0, Math.min(STEPS.length - 1, i));
    setStepIdx(n);
    setK(0);
    setTimes([]);
    setLb(false);
    setOpenedAt(Date.now());
  }, []);
  const add = useCallback(() => {
    const s = STEPS[stepIdx];
    if (s.scene === 'lobby') { setLobbyCount((c) => Math.min(DEMO_PLAYERS.length, c + 1)); return; }
    const m = maxFor(s);
    setK((c) => {
      if (c >= m) return c;
      if (s.scene === 'boom') setTimes((t) => [...t.slice(0, c), Date.now()]);
      return c + 1;
    });
  }, [stepIdx]);
  const fill = useCallback(() => {
    const s = STEPS[stepIdx];
    if (s.scene === 'lobby') { setLobbyCount(DEMO_PLAYERS.length); return; }
    const m = maxFor(s);
    if (s.scene === 'boom') {
      const t0 = Date.now();
      setTimes((t) => Array.from({ length: m }, (_, i) => t[i] ?? t0 - (m - i) * 300));
    }
    setK(m);
  }, [stepIdx]);

  // הגעה אוטומטית של תגובות / ניחושים
  useEffect(() => {
    if (!(auto || play) || !max || count >= max) return undefined;
    const boom = step.scene === 'boom';
    const delay = boom
      ? (count === 0 ? 4200 : 1300 + Math.random() * 1000)
      : (count === 0 ? 1400 : 450 + Math.random() * 1200);
    const t = setTimeout(add, delay);
    return () => clearTimeout(t);
  }, [auto, play, max, count, add, step.scene]);

  // ריצה עצמית: מחכים שכל התגובות יגיעו, משאירים את השלב רגע על המסך ועוברים לבא (בסוף – מתחילים מחדש)
  useEffect(() => {
    if (!play || (max && count < max)) return undefined;
    const t = setTimeout(() => {
      if (stepIdx >= STEPS.length - 1) { setLobbyCount(3); go(0); } else go(stepIdx + 1);
    }, holdFor(step));
    return () => clearTimeout(t);
  }, [play, max, count, stepIdx, step, go]);

  const state = useMemo(
    () => buildSnapshot({ stepIdx, k: count, lobbyCount, openedAt, mode, times, lb }),
    [stepIdx, count, lobbyCount, openedAt, mode, times, lb],
  );

  return {
    state, step, stepIdx, steps: STEPS, go, next: () => go(stepIdx + 1), prev: () => go(stepIdx - 1),
    add, fill, auto, setAuto, mode, setMode, lb, setLb, count, max, play, setPlay,
    restart: () => { setOpenedAt(Date.now()); setK(0); setTimes([]); },
  };
}
