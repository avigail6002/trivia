import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { REVEAL_SCHEDULE } from './QuestionView.jsx';
import { boomHeat, pointsFor, speedOf } from '../admin/heat.js';
import { accuracyFirst } from '../../../shared/accuracyFirst.mjs';

// ===== מצב הדגמה =====
// /screen/demo   – פרק קצר עם 10 שחקנים מדומים: שאלה אחת מכל סוג (אמריקאית, מספרית, סקר, תמונה) + בום
// /screen/demo50 – ערב קצר עם 50 שחקנים: אמריקאית, סקר, שאלת תמונה ובום של 8 שניות עם 5 שחקני גמר
// ה-snapshots נבנים בדיוק בצורת SPEC-v3 §14.4,
// כולל כללי ההסתרה של המסך (אחוזים/תשובה/דיוק/ניקוד – null עד החשיפה; המספר הסודי – עד סוף הבום).
// פרמטרים בכתובת: ?step=N (קפיצה לשלב, 1-based), ?fill=1 (כל התגובות כבר הגיעו), ?gallery=1 (מצב יציע), ?play=0 (בלי ריצה עצמית – היא פועלת כברירת מחדל)

const T_LIMIT = 20; // שניות לשאלה
// בהדגמה השאלה "נכנסת" כשנשארו רק LAST_SEC שניות בשעון: רואים את השעון רץ עד האפס, בלי לחכות שאלה שלמה.
// מי שענה לפני כן כבר נמצא במגש, והשאר מגיעים בזמן האמיתי שלהם (ms) עד שהזמן נגמר
const LAST_SEC = 6;
const EXACT_BONUS = 200;
const BOOM_BONUS = 500;
const PLAYBACK_MS = 1200; // הערכת זמן השמעת המשוב בטלפון

const iconAvatar = (emoji, color) => ({ url: null, text: emoji, color }); // שחקן שבחר אייקון
const NO_AV = { url: null, text: null, color: null };

// ---- סימולציה דטרמיניסטית ----
function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pointsOf = (acc, ms) => pointsFor(acc, speedOf(ms, T_LIMIT), EXACT_BONUS);
const hide = (r) => ({ player_id: r.player_id, kind: r.kind, digit: null, value: null, accuracy: null, points: null, correct: null, ms: r.ms });
const byMs = (a, b) => a.ms - b.ms;

// ---- שלבי ברירת מחדל לפי סוג השאלה ----
const TYPE_NAME = { choice: 'אמריקאית', number: 'מספרית', poll: 'סקר', boom: 'בום' };

// ---- שלבי ההכנה שלפני המענה (SPEC: intro → show → options → open). זמנים קצרים להדגמה ----
const PRE_WARNING = 'הקשות ייקלטו אך ורק אחרי שהטיימר ייגמר!';
const INTRO_TEXT = {
  choice: { title: 'שאלה אמריקאית', text: 'השאלה הבאה תביא 4 אפשרויות.\nכשייגמר הטיימר – הקישו את התשובה בספרה אחת.\nשימו לב: ייתכן שיש יותר מתשובה אחת!' },
  number: { title: 'שאלה מספרית', text: 'בשאלה הבאה התשובה היא מספר.\nכשייגמר הטיימר – הקישו את המספר ואחריו סולמית (#).\nמי שקרוב יותר למספר – מקבל יותר נקודות!' },
  poll: { title: 'שאלת סקר', text: 'קודם מצביעים בספרה אחת – אין תשובה נכונה.\nאחר כך מנחשים: כמה אחוזים בחרו באחת התשובות?\nהקישו מספר ואחריו סולמית (#).' },
  boom: { title: 'שאלת בום', text: 'מצאו את המספר הסודי\nאחרי כל ניחוש תקבלו רמז: חם או קר\nהראשון שפוגע – מנצח!' },
};
const introOf = (type) => ({ type, ...INTRO_TEXT[type] });
// card – בבום: כרטיס "בום!" בתחילת השלב, לפני השאלה והטיימר (כמו pre.card_ms בשרת)
const preOf = (step, openedAt) => ({
  ...(step.pre.tour ? { tour: step.pre.tour } : {}),
  sec: step.pre.sec, card_ms: step.pre.card || 0, ends_at: openedAt + (step.pre.card || 0) + step.pre.sec * 1000, next: step.pre.next, answers_at: null, warning: PRE_WARNING,
});
const preStep = (qi, stage, label, sec, next) => ({ id: `q${qi + 1}-${stage}`, label, qi, stage, pre: { sec, next } });
// intro (רק בפעם הראשונה של כל סוג) → show → options (בבחירה/סקר; במספרית – ישר ל-open)
function preSteps(qi, type, seen, n) {
  const out = [];
  if (!seen.has(type)) {
    seen.add(type);
    out.push(preStep(qi, 'intro', `${n} – הסבר: שאלה ${TYPE_NAME[type]}`, 5, 'show'));
  }
  const opts = type === 'choice' || type === 'poll';
  out.push(preStep(qi, 'show', `${n} – הצגת השאלה`, 4, opts ? 'options' : 'open'));
  if (opts) out.push(preStep(qi, 'options', `${n} – האפשרויות`, 3, 'open'));
  return out;
}
function boomPre(seen) {
  const out = [];
  if (!seen.has('boom')) {
    seen.add('boom');
    out.push({ id: 'boom-intro', label: 'בום – הסבר', scene: 'boom_pre', stage: 'intro', pre: { sec: 5, next: 'show' } });
  }
  out.push({ id: 'boom-show', label: 'בום – כרטיס "בום!" והשאלה', scene: 'boom_pre', stage: 'show', pre: { sec: 5, next: 'boom', card: 3300 } });
  return out;
}
function defaultSteps(items, chapterNo, fin) {
  const ne = items.length - 1;
  const Q = (qi, stage, label) => ({ id: `q${qi + 1}-${stage}`, label, qi, stage });
  const steps = [
    { id: 'lobby', label: 'לובי – מצטרפים', scene: 'lobby' },
    { id: 'intro', label: `פרק ${chapterNo} – כרטיס פתיחה`, scene: 'intro' },
  ];
  const seen = new Set();
  items.slice(0, ne).forEach((it, qi) => {
    const n = `ש${qi + 1}`;
    steps.push(...preSteps(qi, it.type, seen, n));
    const name = it.media?.kind === 'image' ? 'תמונה' : TYPE_NAME[it.type];
    const last = qi === ne - 1 ? `${n} – חשיפה: נשארו ${fin}` : `${n} – חשיפה + הדחה`;
    if (it.type === 'poll') {
      steps.push(Q(qi, 'open', `${n} סקר – הצבעה`), Q(qi, 'closed', `${n} – הצבעה נסגרה`), preStep(qi, 'est_show', `${n} – הצגת שאלת ההערכה`, 4, 'est_open'), Q(qi, 'est_open', `${n} – הערכה`), Q(qi, 'est_closed', `${n} – הערכה נסגרה`), Q(qi, 'poll_result', `${n} – תוצאות הסקר`), Q(qi, 'revealed', last));
    } else {
      steps.push(Q(qi, 'open', `${n} ${name} – פתוחה`), Q(qi, 'closed', `${n} – נסגרה`), Q(qi, 'revealed', last));
    }
  });
  steps.push(
    ...boomPre(seen),
    { id: 'boom', label: 'בום 💥 – ניחושים חיים', scene: 'boom' },
    { id: 'boom-hit', label: 'בום – פגיעה!', scene: 'boom', hit: true },
    { id: 'chapter-end', label: 'סוף פרק – המנצח', scene: 'chapter_end' },
    { id: 'evening', label: 'טבלת הערב', scene: 'chapter_end', lb: true },
    { id: 'end', label: 'סוף הערב – בימה', scene: 'ended' },
  );
  return steps;
}

// ===== בניית תרחיש =====
function makeScenario(cfg) {
  const {
    players: PLAYERS, skill: SKILL, prevEvening = {}, prevWins = {}, items: ITEMS, seed,
    chapterNo, chapterTitle, chapterCount, gameFirst, gameTotal, guessSec, gameName, joinCode,
    boomSeqs, pollWeights = [0.45, 0.25, 0.18, 0.12], skip = {},
  } = cfg;
  const N = PLAYERS.length;
  const NE = ITEMS.length - 1; // שאלות ההדחה
  const BOOM = ITEMS[NE];
  const IDS = PLAYERS.map((p) => p.id);
  const FIN = boomSeqs.length; // שחקני הגמר בבום
  const STEPS = cfg.steps || defaultSteps(ITEMS, chapterNo, FIN);

  const SIM = (() => {
    const rnd = mulberry32(seed);
    const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(2 * Math.PI * rnd());
    const msFor = (id) => Math.round(1500 + rnd() * 12500 * (1.25 - SKILL[id] * 0.6));
    let active = [...IDS];
    const score = Object.fromEntries(IDS.map((id) => [id, 0]));
    const rounds = [];
    ITEMS.slice(0, NE).forEach((it, qi) => {
      const before = { ...score };
      const activeBefore = [...active];
      const resp = [];
      let votes = null, percents = null, voteResp = [];
      for (const id of active) {
        const sk = SKILL[id];
        const ms = msFor(id);
        if (skip[it.id]?.includes(id)) continue; // מישהו לא ענה
        if (it.type === 'choice') {
          const right = it.options.findIndex((o) => o[1] === 100) + 1;
          const others = it.options.map((_, i) => i + 1).filter((d) => d !== right);
          const d = rnd() < sk ? right : others[Math.min(others.length - 1, Math.floor(rnd() * rnd() * others.length))];
          const acc = it.options[d - 1][1] / 100;
          resp.push({ player_id: id, kind: 'answer', digit: d, value: d, accuracy: acc, points: pointsOf(acc, ms), correct: acc >= 0.9, ms });
        } else if (it.type === 'number') {
          const g = Math.max(1, Math.round(it.answer * (1 + gauss() * (1.08 - sk) * 0.55)));
          const acc = Math.max(0, 1 - Math.abs(g - it.answer) / Math.abs(it.answer));
          resp.push({ player_id: id, kind: 'answer', digit: null, value: g, accuracy: acc, points: pointsOf(acc, ms), correct: acc >= 0.9, ms });
        }
      }
      if (it.type === 'poll') {
        votes = it.options.map(() => 0);
        voteResp = active.map((id) => {
          let r = rnd(), d = 1;
          for (let i = 0; i < pollWeights.length; i++) { if (r < pollWeights[i]) { d = i + 1; break; } r -= pollWeights[i]; }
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
      accuracyFirst(resp);
      resp.forEach((r) => { score[r.player_id] += r.points; });
      // הדחה (SPEC §5)
      const n = active.length;
      const r = NE - qi;
      const quota = Math.max(0, Math.min(n - FIN, Math.round((n - FIN) / r)));
      const got = new Map(resp.map((x) => [x.player_id, x]));
      const pts = (id) => got.get(id)?.points ?? 0;
      // לפי הניקוד בשאלה; בשוויון – האיטי (או מי שלא ענה) אחרון
      const sorted = [...active].sort((a, b) => pts(b) - pts(a) || (got.get(a)?.ms ?? Infinity) - (got.get(b)?.ms ?? Infinity) || a - b);
      const eliminated = quota ? sorted.slice(-quota) : [];
      const ranking = sorted.map((id) => ({ player_id: id, score: pts(id), chapter_score: score[id] }));
      rounds.push({ it, resp, voteResp, votes, percents, quota, eliminated, ranking, activeBefore, before, after: { ...score } });
      active = active.filter((id) => !eliminated.includes(id));
    });
    // בום: שחקני הגמר מנחשים לסירוגין (boomSeqs[j] – הניחושים של המקום ה-j). המוביל פוגע בניחוש האחרון.
    const finalists = [...active].sort((a, b) => score[b] - score[a]);
    const A = finalists[0];
    const target = BOOM.target;
    const script = [];
    const rounds_ = Math.max(...boomSeqs.map((q) => q.length));
    for (let i = 0; i < rounds_; i++) {
      finalists.forEach((pid, j) => { if (boomSeqs[j]?.[i] != null) script.push([pid, boomSeqs[j][i]]); });
    }
    const last = {};
    const seqs = {};
    const guesses = script.map(([pid, v]) => {
      seqs[pid] = (seqs[pid] || 0) + 1;
      const d = Math.abs(v - target);
      const prev = last[pid];
      const trend = prev == null ? null : d < prev ? 'warmer' : d > prev ? 'colder' : 'same';
      last[pid] = d;
      return { player_id: pid, seq: seqs[pid], value: v, heat: boomHeat(v, target), trend };
    });
    // שאר שחקני הגמר: 20 נקודות על כל ניחוש ששרדו
    const survival = Object.fromEntries(finalists.filter((id) => id !== A).map((id) => [id, 20 * guesses.filter((g) => g.player_id === id).length]));
    return { rounds, finalists, winner: A, guesses, target, chapterScore: { ...score }, survival };
  })();

  // כמה תגובות אפשר "להוסיף" בשלב
  function maxFor(step) {
    if (step.scene === 'lobby') return N;
    if (step.scene === 'boom') return step.hit ? 0 : SIM.guesses.length;
    if (step.qi == null) return 0;
    const R = SIM.rounds[step.qi];
    if (step.stage === 'open') return R.it.type === 'poll' ? R.voteResp.length : R.resp.length;
    if (step.stage === 'est_open') return R.resp.length;
    return 0;
  }

  const GAME = (status, mode) => ({
    id: 'demo', name: gameName, join_code: joinCode, status,
    settings: { eliminated_mode: mode, exact_bonus: EXACT_BONUS, boom_bonus: BOOM_BONUS, boom_guess_sec: guessSec, finalists: FIN },
  });

  // סטטוס ושעת הדחה לכל שחקן, אחרי doneRounds סבבים שהסתיימו
  function statusMap(doneRounds, mode) {
    const m = new Map(IDS.map((id) => [id, { status: 'active', eliminated_at: null }]));
    SIM.rounds.slice(0, doneRounds).forEach((R, i) => {
      R.eliminated.forEach((id) => m.set(id, { status: mode === 'gallery' ? 'gallery' : 'eliminated', eliminated_at: i + 1 }));
    });
    return m;
  }

  function withRanks(players) {
    const ev = [...players].sort((a, b) => b.evening_score - a.evening_score || b.chapter_wins - a.chapter_wins);
    const ch = [...players].sort((a, b) => b.chapter_score - a.chapter_score);
    return players.map((p) => ({ ...p, rank: ev.indexOf(p) + 1, chapter_rank: ch.indexOf(p) + 1 }));
  }

  function buildPlayers({ scores, statuses, extraEvening = {}, wins = prevWins }) {
    return withRanks(PLAYERS.map((p) => ({
      id: p.id, name: p.name, avatar: p.avatar,
      status: statuses.get(p.id).status,
      chapter_score: scores[p.id] ?? 0,
      evening_score: (prevEvening[p.id] ?? 0) + (scores[p.id] ?? 0) + (extraEvening[p.id] ?? 0),
      chapter_wins: wins[p.id] ?? 0,
      eliminated_at: statuses.get(p.id).eliminated_at,
    })));
  }

  function buildSnapshot({ stepIdx, k, lobbyCount, openedAt, mode, times, lb, pausedAt = null }) {
    const snap = buildRaw({ stepIdx, k, lobbyCount, openedAt, mode, times, lb });
    return { ...snap, paused: pausedAt ? { at: pausedAt } : null };
  }

  function buildRaw({ stepIdx, k, lobbyCount, openedAt, mode, times, lb }) {
    const step = STEPS[stepIdx];
    const now = Date.now();
    const base = {
      server_now: now, yemotPhone: '077-2223344', total: gameTotal, time_limit_sec: T_LIMIT,
      poll: null, elimination: null, boom: null, responses: [], showLeaderboard: !!(step.lb || lb),
    };
    const chapter = (itemNo, extra = {}) => ({
      number: chapterNo, title: chapterTitle, count: chapterCount, first: itemNo === 1, first_index: gameFirst, status: 'live', item_no: itemNo, items: ITEMS.length,
      elim_left: Math.max(0, NE - itemNo + 1), winner_id: null, ...extra,
    });

    if (step.scene === 'lobby') {
      const players = PLAYERS.slice(0, lobbyCount).map((p, i) => ({
        id: p.id, name: p.name, avatar: p.avatar, status: 'active', chapter_score: 0, evening_score: 0, chapter_wins: 0, rank: i + 1, chapter_rank: null, eliminated_at: null,
      }));
      return { ...base, game: GAME('live', mode), stage: 'idle', index: -1, opened_at: null, chapter: null, question: null, players, counts: { players: players.length, active: players.length, answered: 0 } };
    }

    if (step.scene === 'intro') {
      const players = buildPlayers({ scores: {}, statuses: statusMap(0, mode) });
      return { ...base, game: GAME('live', mode), stage: 'idle', index: gameFirst, opened_at: null, chapter: chapter(1), question: null, players, counts: { players: N, active: N, answered: 0 } };
    }

    if (step.qi != null) {
      const R = SIM.rounds[step.qi];
      const { it } = R;
      const { stage } = step;
      const pre = !!step.pre; // שלב הכנה: בלי תגובות, ו-opened_at=null (כמו בשרת)
      const hideText = pre && stage === 'intro';
      const hideOpts = pre && (stage === 'intro' || (stage === 'show' && (it.type === 'choice' || it.type === 'poll')));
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
        const e = stage === 'est_open' ? ests.slice(0, k) : ['est_closed', 'poll_result', 'revealed'].includes(stage) ? ests : [];
        responses = [...v.map((r) => (revealed ? r : hide(r))), ...e.map((r) => (revealed ? r : hide(r)))];
        answered = ['open', 'closed'].includes(stage) ? v.length : e.length;
      } else {
        const list = [...R.resp].sort(byMs);
        const shown = timed ? list.slice(0, k) : list;
        responses = shown.map((r) => (revealed ? r : hide(r)));
        answered = shown.length;
      }
      if (pre) { responses = []; answered = 0; }
      const itemNo = step.qi + 1;
      return {
        ...base,
        game: GAME('live', mode),
        stage,
        index: gameFirst + step.qi,
        opened_at: pre ? null : openedAt,
        chapter: chapter(itemNo),
        question: {
          id: it.id, number: step.qi + 1, type: it.type, scale: it.type === 'number' ? 'percent' : null, text: hideText ? '' : it.text, category: it.category, unit: it.unit ?? null,
          options: (hideOpts ? [] : it.options || []).map(([text, pct, media], i) => ({ n: i + 1, text, percent: revealed && it.type === 'choice' ? pct : null, ...(media ? { media } : {}) })),
          answer_value: revealed && it.type === 'number' ? it.answer : null,
          ask_option: it.ask ?? null,
          target: null,
          media: stage === 'intro' ? null : it.media || null,
        },
        players,
        responses,
        counts: { players: N, active: R.activeBefore.length, answered },
        poll: it.type === 'poll' && (revealed || stage === 'poll_result') ? { votes: R.votes, percents: R.percents, ask_option: it.ask, total: R.votes.reduce((a, b) => a + b, 0) } : null,
        elimination: revealed ? { quota: R.quota, eliminated: R.eliminated, ranking: R.ranking } : null,
        pre: pre ? preOf(step, openedAt) : null,
        intro: stage === 'intro' ? introOf(it.type) : null,
      };
    }

    // ---- שאלת הבום לפני הבום עצמו: הסבר / הצגת השאלה עם טיימר ----
    if (step.scene === 'boom_pre') {
      const players = buildPlayers({ scores: SIM.chapterScore, statuses: statusMap(NE, mode) });
      return {
        ...base,
        game: GAME('live', mode),
        stage: step.stage,
        index: gameFirst + NE,
        opened_at: null,
        chapter: chapter(NE + 1, { elim_left: 0 }),
        time_limit_sec: null,
        question: { id: BOOM.id, number: NE + 1, type: 'boom', text: step.stage === 'intro' ? '' : BOOM.text, category: BOOM.category, unit: null, options: [], answer_value: null, ask_option: null, target: null },
        players,
        counts: { players: N, active: 2, answered: 0 },
        pre: preOf(step, openedAt),
        intro: step.stage === 'intro' ? introOf('boom') : null,
      };
    }

    // ---- בום / סוף פרק / סוף ערב ----
    const statuses = statusMap(NE, mode);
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
        deadlines[id] = from + PLAYBACK_MS + guessSec * 1000 + 3000;
      });
    }
    const scores = SIM.chapterScore;
    const ended = step.scene !== 'boom' || hit;
    if (ended) {
      SIM.finalists.forEach((id) => { if (id !== SIM.winner) statuses.set(id, { status: mode === 'gallery' ? 'gallery' : 'eliminated', eliminated_at: NE + 1 }); });
    }
    const extra = ended ? { ...SIM.survival, [SIM.winner]: BOOM_BONUS } : {};
    const wins = ended ? { ...prevWins, [SIM.winner]: (prevWins[SIM.winner] || 0) + 1 } : prevWins;
    const players = buildPlayers({ scores, statuses, extraEvening: extra, wins });
    const stage = step.scene === 'boom' ? 'boom' : 'chapter_end';
    return {
      ...base,
      game: GAME(step.scene === 'ended' ? 'ended' : 'live', mode),
      stage: step.scene === 'ended' ? 'chapter_end' : stage,
      index: gameFirst + NE,
      opened_at: openedAt,
      chapter: chapter(NE + 1, { elim_left: 0, winner_id: ended ? SIM.winner : null, status: ended ? 'ended' : 'live' }),
      time_limit_sec: null,
      question: { id: BOOM.id, number: NE + 1, type: 'boom', text: BOOM.text, category: BOOM.category, unit: null, options: [], answer_value: null, ask_option: null, target: ended ? SIM.target : null },
      players,
      counts: { players: N, active: ended ? 1 : 2, answered: 0 },
      boom: {
        finalists: SIM.finalists, guess_sec: guessSec, guesses, deadlines, out: [], winner_id: hit ? SIM.winner : null, target: hit ? SIM.target : null, bonus: BOOM_BONUS,
      },
      showLeaderboard: !!((step.lb && final) || lb),
    };
  }

  // שלב מתוזמן (שאלה פתוחה / הערכה בסקר): זמני ההגעה של התגובות לפי הסדר (ms מפתיחת השלב). אחרת – null
  function arrivals(step) {
    if (step.qi == null || !['open', 'est_open'].includes(step.stage)) return null;
    const R = SIM.rounds[step.qi];
    const list = step.stage === 'open' && R.it.type === 'poll' ? R.voteResp : R.resp;
    return list.map((r) => r.ms).sort((a, b) => a - b);
  }

  return { players: PLAYERS, STEPS, maxFor, arrivals, buildSnapshot, finalists: FIN };
}

// ===== תרחיש 1: /screen/demo – 10 שחקנים, פרק מלא =====
const SPIDER_IMG = 'data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%20400%20300%22%3E%3Crect%20width%3D%22400%22%20height%3D%22300%22%20fill%3D%22%231b2a1f%22%2F%3E%3Cg%20stroke%3D%22%232b2b2b%22%20stroke-width%3D%229%22%20stroke-linecap%3D%22round%22%20fill%3D%22none%22%3E%3Cpath%20d%3D%22M180%20140%20Q120%2090%2070%20110%20M180%20150%20Q110%20130%2060%20160%20M185%20160%20Q120%20180%2070%20220%20M190%20170%20Q150%20220%20110%20260%20M220%20140%20Q280%2090%20330%20110%20M220%20150%20Q290%20130%20340%20160%20M215%20160%20Q280%20180%20330%20220%20M210%20170%20Q250%20220%20290%20260%22%2F%3E%3C%2Fg%3E%3Cellipse%20cx%3D%22200%22%20cy%3D%22185%22%20rx%3D%2242%22%20ry%3D%2250%22%20fill%3D%22%233a3a3a%22%2F%3E%3Ccircle%20cx%3D%22200%22%20cy%3D%22130%22%20r%3D%2230%22%20fill%3D%22%234a4a4a%22%2F%3E%3Ccircle%20cx%3D%22190%22%20cy%3D%22124%22%20r%3D%226%22%20fill%3D%22%23fff%22%2F%3E%3Ccircle%20cx%3D%22210%22%20cy%3D%22124%22%20r%3D%226%22%20fill%3D%22%23fff%22%2F%3E%3Ccircle%20cx%3D%22191%22%20cy%3D%22125%22%20r%3D%223%22%20fill%3D%22%23111%22%2F%3E%3Ccircle%20cx%3D%22211%22%20cy%3D%22125%22%20r%3D%223%22%20fill%3D%22%23111%22%2F%3E%3C%2Fsvg%3E';

const Q = (qi, stage, label) => ({ id: `q${qi + 1}-${stage}`, label, qi, stage });
const SEEN10 = new Set(); // סוגי השאלות שכבר הוצג להם מסך הסבר
const CAST_10 = {
  players: [
    { id: 1, name: 'משה כהן', avatar: iconAvatar('🦁', '#F6B042') },
    { id: 2, name: 'יעקב לוי', avatar: NO_AV },
    { id: 3, name: 'אברהם פרידמן', avatar: iconAvatar('📚', '#4FB3E8') },
    { id: 4, name: 'יצחק ברגר', avatar: { url: null, text: 'יצחק', color: '#22365A' } },
    { id: 5, name: 'שמואל גולדברג', avatar: NO_AV },
    { id: 6, name: 'דוד רוזן', avatar: iconAvatar('🎻', '#8E44AD') },
    { id: 7, name: 'אליהו שפירא', avatar: { url: null, text: 'אלי', color: '#22365A' } },
    { id: 8, name: 'נחום קליין', avatar: iconAvatar('🌟', '#F2C14E') },
    { id: 9, name: 'מנחם וייס', avatar: NO_AV },
    { id: 10, name: 'חיים אדלר', avatar: iconAvatar('🍎', '#3D6B4F') },
  ],
  skill: { 1: 0.9, 2: 0.55, 3: 0.82, 4: 0.45, 5: 0.7, 6: 0.38, 7: 0.62, 8: 0.5, 9: 0.42, 10: 0.76 },
};
const DEMO_10 = makeScenario({
  seed: 20261206,
  gameName: 'ערב 7-בום – הדגמה', joinCode: '4827',
  chapterNo: 2, chapterTitle: 'ידע כללי', chapterCount: 3, gameFirst: 5, gameTotal: 15, guessSec: 10,
  ...CAST_10,
  // הערב עד עכשיו (פרק 1 כבר שוחק)
  prevEvening: { 1: 4210, 2: 1880, 3: 5320, 4: 1210, 5: 3390, 6: 950, 7: 2760, 8: 2050, 9: 1430, 10: 3870 },
  prevWins: { 3: 1 },
  skip: { 202: [9] },
  items: [
    { id: 201, type: 'choice', category: 'תנ״ך', text: 'כמה ספרים יש בתנ״ך?', options: [['24', 100], ['22', 70], ['39', 40], ['12', 10]] },
    { id: 202, type: 'number', category: 'חשבון', text: 'כמה דקות יש בשבוע?', unit: 'דקות', answer: 10080 },
    { id: 203, type: 'poll', category: 'סקר', text: 'מה אתם הכי אוהבים לשתות בבוקר?', options: [['קפה'], ['תה'], ['מיץ'], ['מים']], ask: 1 },
    { id: 204, type: 'choice', category: 'טבע', text: 'כמה רגליים יש לעכביש?', options: [['8', 100], ['6', 60], ['10', 40], ['4', 10]],
      media: { kind: 'image', mode: 'with', sec: 0, caption: 'רמז: עכביש הוא בכלל לא חרק!', url: SPIDER_IMG } },
    { id: 207, type: 'boom', category: 'בום', text: 'המערכת בחרה מספר סודי בן ארבע ספרות – מצאו אותו!', target: 4271 },
  ],
  boomSeqs: [
    [5000, 4500, 4200, 4300, 4271],
    [2000, 4000, 4400, 4250],
  ],
  steps: [
    { id: 'lobby', label: 'לובי – מצטרפים', scene: 'lobby' },
    { id: 'intro', label: 'פרק 2 – כרטיס פתיחה', scene: 'intro' },
    ...preSteps(0, 'choice', SEEN10, 'ש1'),
    Q(0, 'open', 'ש1 אמריקאית – פתוחה'),
    Q(0, 'closed', 'ש1 – הזמן נגמר'),
    Q(0, 'revealed', 'ש1 – חשיפה + הדחה'),
    ...preSteps(1, 'number', SEEN10, 'ש2'),
    Q(1, 'open', 'ש2 מספרית – פתוחה'),
    Q(1, 'closed', 'ש2 – הזמן נגמר'),
    Q(1, 'revealed', 'ש2 – חשיפה + הדחה'),
    ...preSteps(2, 'poll', SEEN10, 'ש3'),
    Q(2, 'open', 'ש3 סקר – הצבעה'),
    Q(2, 'closed', 'ש3 – ההצבעה נסגרה'),
    preStep(2, 'est_show', 'ש3 – הצגת שאלת ההערכה', 4, 'est_open'),
    Q(2, 'est_open', 'ש3 – הערכה'),
    Q(2, 'est_closed', 'ש3 – ההערכות נסגרו'),
    Q(2, 'poll_result', 'ש3 – תוצאות הסקר'),
    Q(2, 'revealed', 'ש3 – חשיפה + הדחה'),
    ...preSteps(3, 'choice', SEEN10, 'ש4'),
    Q(3, 'open', 'ש4 תמונה – פתוחה'),
    Q(3, 'closed', 'ש4 – הזמן נגמר'),
    Q(3, 'revealed', 'ש4 – חשיפה: נשארו 2'),
    ...boomPre(SEEN10),
    { id: 'boom', label: 'בום 💥 – ניחושים חיים', scene: 'boom' },
    { id: 'boom-hit', label: 'בום – פגיעה!', scene: 'boom', hit: true },
    { id: 'chapter-end', label: 'סוף פרק – המנצח', scene: 'chapter_end' },
    { id: 'evening', label: 'טבלת הערב', scene: 'chapter_end', lb: true },
    { id: 'end', label: 'סוף הערב – בימה', scene: 'ended' },
  ],
});

// ===== תרחיש 2: /screen/demo50 – 50 שחקנים, אמריקאית + סקר + תמונה + בום של 8 שניות =====
const FIRST = ['משה', 'יעקב', 'אברהם', 'יצחק', 'שמואל', 'דוד', 'אליהו', 'נחום', 'מנחם', 'חיים', 'יוסף', 'בנימין', 'שלמה', 'אהרן', 'מרדכי',
  'ישראל', 'צבי', 'ברוך', 'שמעון', 'יהודה', 'נפתלי', 'אשר', 'זאב', 'דב', 'אריה', 'מאיר', 'פנחס', 'עזרא', 'נתן', 'אלחנן'];
const LAST = ['כהן', 'לוי', 'פרידמן', 'ברגר', 'גולדברג', 'רוזן', 'שפירא', 'קליין', 'וייס', 'אדלר', 'כץ', 'שטרן', 'פישר', 'הורוביץ', 'ליבוביץ',
  'פרלמן', 'גרוס', 'רבינוביץ', 'זילברמן', 'ויסמן', 'אורנשטיין', 'טייכמן', 'בלום'];
const EMOJI = ['🦁', '📚', '🎻', '🌟', '🍎', '🚀', '🐎', '🌳', '⚓', '🎯', '🏔', '🦅', '🍇', '🔭', '🎺', '🐳'];
const PALETTE = [['#F6B042', '#C0392B'], ['#4FB3E8', '#1B2A41'], ['#8E44AD', '#2C3E50'], ['#F2C14E', '#D35400'], ['#3D6B4F', '#27AE60'], ['#E67E22', '#7F2A0B'], ['#1ABC9C', '#0E4D64'], ['#E84393', '#5B2C6F']];
const TEXT_COLORS = ['#22365A'];

const BIG_PLAYERS = Array.from({ length: 50 }, (_, i) => {
  const first = FIRST[i % FIRST.length];
  const name = `${first} ${LAST[(i * 7 + 3) % LAST.length]}`;
  const kind = i % 4;
  const [c1] = PALETTE[i % PALETTE.length];
  const avatar = kind === 0 || kind === 3 ? iconAvatar(EMOJI[i % EMOJI.length], c1)
    : kind === 2 ? { url: null, text: first, color: TEXT_COLORS[i % TEXT_COLORS.length] }
      : NO_AV;
  return { id: 101 + i, name, avatar };
});
const BIG_SKILL = (() => {
  const rnd = mulberry32(5787);
  return Object.fromEntries(BIG_PLAYERS.map((p) => [p.id, 0.35 + rnd() * 0.58]));
})();

// תמונה: חלת דבש
const HONEY_IMG = (() => {
  const r = 34, w = Math.sqrt(3) * r;
  const hex = (cx, cy) => Array.from({ length: 6 }, (_, k) => {
    const a = (Math.PI / 3) * k + Math.PI / 6;
    return `${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`;
  }).join(' ');
  let cells = '';
  for (let row = 0; row < 6; row++) {
    for (let col = 0; col < 9; col++) {
      const cx = col * w + (row % 2 ? w / 2 : 0) - 10;
      const cy = row * r * 1.5 + 10;
      const full = (row * 5 + col * 3) % 7 < 4;
      cells += `<polygon points="${hex(cx, cy)}" fill="${full ? '#F2A516' : '#7A4A0C'}" stroke="#4A2A05" stroke-width="5"/>`;
      if (full) cells += `<ellipse cx="${(cx - 8).toFixed(1)}" cy="${(cy - 10).toFixed(1)}" rx="8" ry="5" fill="#FFD66B" opacity=".7"/>`;
    }
  }
  return `data:image/svg+xml;utf8,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"><rect width="400" height="300" fill="#3B2205"/>${cells}</svg>`,
  )}`;
})();

const DEMO_50 = makeScenario({
  seed: 20261208,
  gameName: 'ערב 7-בום – הדגמה גדולה', joinCode: '5050',
  chapterNo: 1, chapterTitle: 'ערב פתיחה', chapterCount: 1, gameFirst: 0, gameTotal: 4, guessSec: 8,
  players: BIG_PLAYERS,
  skill: BIG_SKILL,
  pollWeights: [0.4, 0.27, 0.13, 0.2],
  items: [
    { id: 301, type: 'choice', category: 'תנ״ך', text: 'כמה שבטים היו לעם ישראל?', options: [['10', 30], ['12', 100], ['7', 10], ['13', 60]] },
    { id: 302, type: 'poll', category: 'סקר', text: 'מה הכי טעים בסעודת שבת?', options: [['חמין'], ['קוגל'], ['דגים'], ['סלטים']], ask: 1 },
    { id: 303, type: 'choice', category: 'תמונה', text: 'מי בנה את המבנה שבתמונה?', options: [['נמלים', 30], ['צרעות', 60], ['דבורים', 100], ['עכבישים', 10]],
      media: { kind: 'image', mode: 'with', sec: 0, caption: 'רמז: מתוק כמו דבש 🍯', url: HONEY_IMG } },
    { id: 304, type: 'boom', category: 'בום', text: 'המערכת בחרה מספר סודי בן ארבע ספרות – מצאו אותו!', target: 3816 },
  ],
  // 5 שחקני גמר, 8 שניות לכל ניחוש. המוביל פוגע בניחוש השישי שלו (אחרי שמישהו כבר היה ב-4 מהמספר)
  boomSeqs: [
    [5000, 3000, 4000, 3700, 3850, 3816],
    [2000, 6500, 3500, 3900, 3790],
    [8000, 4500, 3600, 3880, 3830],
    [1000, 3300, 4200, 3750, 3805],
    [6000, 2500, 3950, 3820, 3812],
  ],
});

// ===== תרחיש 3: /screen/demo-media – שאלות אמריקאיות שהתשובות בהן הן תמונות, סרטונים או קטעי שמע =====
// הצילומים: Poly Haven (CC0). הסרטונים – סיבוב מצלמה בתוך צילומי 360°, והצלצולים הופקו בקוד
const file = (kind, name, dur) => ({ kind, url: `/demo-media/${name}`, ...(dur ? { dur } : {}) });
const MEDIA_ITEMS = [
  { id: 301, type: 'choice', category: 'תמונה', text: 'איזו מהתמונות צולמה מהאוויר?', options: [
    ['', 10, file('image', 'close-1.webp')], ['', 100, file('image', 'close-2.webp')], ['', 10, file('image', 'close-3.webp')], ['', 40, file('image', 'close-4.webp')]] },
  { id: 302, type: 'choice', category: 'וידאו', text: 'באיזה סרטון מסתתר מפל?', options: [
    ['', 10, file('video', 'pan-3.mp4', 5)], ['', 30, file('video', 'pan-2.mp4', 5)], ['', 100, file('video', 'pan-1.mp4', 5)], ['', 40, file('video', 'pan-4.mp4', 5)]] },
  { id: 303, type: 'choice', category: 'שמע', text: 'באיזה קטע שומעים בדיוק 7 צלצולים?', options: [
    ['', 70, file('audio', 'bells-6.mp3', 5.7)], ['', 100, file('audio', 'bells-7.mp3', 6.4)], ['', 40, file('audio', 'bells-5.mp3', 5.1)], ['', 70, file('audio', 'bells-8.mp3', 7)]] },
];
// כמו optionTour בשרת: כל תשובה מתנגנת בתורה, ואז כולן יחד
function mediaTour(it) {
  if (!it.options.some((o) => o[2].dur)) return null;
  let at = 900;
  const tour = it.options.map((o) => { const x = { at, ms: Math.round(o[2].dur * 1000) }; at += x.ms + 600; return x; });
  return { tour, sec: Math.ceil((at + 900) / 1000) };
}
const DEMO_MEDIA = makeScenario({
  ...CAST_10, seed: 20261231, gameName: 'שאלות עם תמונה, וידאו ושמע', joinCode: '4827', chapterNo: 1, chapterTitle: 'רואים ושומעים', chapterCount: 1, gameFirst: 1, gameTotal: 4, guessSec: 10,
  items: [...MEDIA_ITEMS, { id: 307, type: 'boom', category: 'בום', text: 'מצאו את המספר הסודי', target: 4271 }],
  boomSeqs: [[5000, 4500, 4271], [2000, 4000]],
  steps: MEDIA_ITEMS.flatMap((it, qi) => {
    const n = ['תמונות', 'סרטונים', 'קטעי שמע'][qi], t = mediaTour(it), pre = preStep(qi, 'options', `${n} – התשובות${t ? ' אחת אחת' : ''}`, t?.sec || 4, 'open');
    if (t) pre.pre.tour = t.tour;
    return [preStep(qi, 'show', `${n} – השאלה`, 4, 'options'), pre, Q(qi, 'open', `${n} – עונים`), Q(qi, 'closed', `${n} – הזמן נגמר`), Q(qi, 'revealed', `${n} – חשיפה + הדחה`)];
  }),
});

export const SCENARIOS = { demo: DEMO_10, demo50: DEMO_50, 'demo-media': DEMO_MEDIA };

// ריצה עצמית: כמה זמן להשאיר כל שלב על המסך (אחרי שכל התגובות הגיעו) לפני המעבר לבא
function holdFor(step) {
  if (step.pre) return (step.pre.card || 0) + step.pre.sec * 1000 + 300; // שלבי ההכנה: עד שהטיימר נגמר
  if (step.id === 'end') return 7000;
  if (step.id === 'evening') return 4000;
  if (step.scene === 'chapter_end') return 5000;
  if (step.scene === 'boom') return step.hit ? 5500 : 1500;
  if (step.scene === 'intro') return 2800;
  if (step.scene === 'lobby') return 1500;
  // חשיפה: מחכים שכל האנימציה תסתיים – כולל הקפאת המודחים ונפילתם (ראו REVEAL_SCHEDULE) – ועוד רגע לקרוא את השמות
  if (step.stage === 'revealed') return REVEAL_SCHEDULE[REVEAL_SCHEDULE.length - 1] + 1800;
  if (step.stage === 'poll_result') return 4000;
  if (step.stage === 'closed' || step.stage === 'est_closed') return 2200; // אפקט "הזמן נגמר"
  return 1500;
}

// בקר ההדגמה
const urlParam = (name) => {
  try { return new URLSearchParams(window.location.search).get(name); } catch { return null; }
};

export function useDemo(scenario = DEMO_10) {
  const { STEPS, maxFor, arrivals, buildSnapshot, players: PLAYERS, finalists } = scenario;
  const [stepIdx, setStepIdx] = useState(() => {
    const s = Number(urlParam('step'));
    return s >= 1 && s <= STEPS.length ? s - 1 : 0;
  });
  const [k, setK] = useState(() => (urlParam('fill') ? 999 : 0));
  const [lobbyCount, setLobbyCount] = useState(() => (urlParam('fill') ? PLAYERS.length : 3));
  const [openedAt, setOpenedAt] = useState(() => Date.now());
  const [times, setTimes] = useState([]);
  const [auto, setAuto] = useState(true);
  const [mode, setMode] = useState(() => (urlParam('gallery') ? 'gallery' : 'out'));
  const [lb, setLb] = useState(false);
  // ריצה עצמית בין השלבים: ברירת המחדל. ?play=0 – מעבר ידני; קפיצה לשלב / מסך מלא (?step, ?fill – צילומי מסך) – עומד, אלא אם ?play=1
  const [play, setPlay] = useState(() => {
    const p = urlParam('play');
    if (p != null) return p !== '0';
    return !urlParam('step') && !urlParam('fill');
  });
  // הקפאה: השעון עוצר, התגובות והריצה העצמית ממתינים, ובהמשך כל הזמנים זזים קדימה במשך ההקפאה
  const [pausedAt, setPausedAt] = useState(null);
  const pausedRef = useRef(null);
  pausedRef.current = pausedAt;
  const now = useCallback(() => pausedRef.current ?? Date.now(), []);
  const togglePause = useCallback(() => {
    const at = pausedRef.current;
    if (at == null) { setPausedAt(Date.now()); return; }
    const d = Date.now() - at;
    setOpenedAt((o) => o + d);
    setTimes((t) => t.map((x) => x + d));
    setPausedAt(null);
  }, []);
  const paused = pausedAt != null;
  const step = STEPS[stepIdx];
  const max = maxFor(step);
  const count = step.scene === 'lobby' ? lobbyCount : Math.min(k, max);

  const go = useCallback((i) => {
    const n = Math.max(0, Math.min(STEPS.length - 1, i));
    const arr = arrivals(STEPS[n]);
    // שלב מתוזמן: נכנסים כשנשארו LAST_SEC שניות; מי שכבר ענה עד אז – כבר במגש
    const elapsed = arr ? (T_LIMIT - LAST_SEC) * 1000 : 0;
    setStepIdx(n);
    setK(arr ? arr.filter((ms) => ms <= elapsed).length : 0);
    setTimes([]);
    setLb(false);
    setOpenedAt(Date.now() - elapsed);
  }, [STEPS, arrivals]);
  const add = useCallback(() => {
    const s = STEPS[stepIdx];
    if (s.scene === 'lobby') { setLobbyCount((c) => Math.min(PLAYERS.length, c + 1)); return; }
    const m = maxFor(s);
    setK((c) => {
      if (c >= m) return c;
      if (s.scene === 'boom') setTimes((t) => [...t.slice(0, c), Date.now()]);
      return c + 1;
    });
  }, [stepIdx, STEPS, maxFor, PLAYERS]);
  const fill = useCallback(() => {
    const s = STEPS[stepIdx];
    if (s.scene === 'lobby') { setLobbyCount(PLAYERS.length); return; }
    const m = maxFor(s);
    if (s.scene === 'boom') {
      const t0 = Date.now();
      setTimes((t) => Array.from({ length: m }, (_, i) => t[i] ?? t0 - (m - i) * 300));
    }
    setK(m);
  }, [stepIdx, STEPS, maxFor, PLAYERS]);

  // הגעה אוטומטית של תגובות / ניחושים (בקהל גדול – מהר יותר, כדי שהשלב לא יימשך דקה)
  const arr = useMemo(() => arrivals(step), [arrivals, step]);
  useEffect(() => {
    if (paused || !(auto || play) || !max || count >= max) return undefined;
    // שלב מתוזמן: כל תגובה מגיעה בזמן שלה (ms מפתיחת השלב)
    if (arr) {
      const t = setTimeout(add, Math.max(0, openedAt + arr[count] - Date.now()));
      return () => clearTimeout(t);
    }
    const boom = step.scene === 'boom';
    const sc = Math.min(1, 12 / max);
    const delay = boom
      ? (count === 0 ? 2500 : (700 + Math.random() * 600) * Math.min(1, 2.5 / finalists))
      : (count === 0 ? 800 : (200 + Math.random() * 500) * sc);
    const t = setTimeout(add, delay);
    return () => clearTimeout(t);
  }, [paused, auto, play, max, count, add, step.scene, finalists, arr, openedAt]);

  // ריצה עצמית: מחכים שכל התגובות יגיעו, משאירים את השלב רגע על המסך ועוברים לבא (בסוף – מתחילים מחדש)
  // בשלב מתוזמן – עד שהשעון מגיע לאפס (ואז "הזמן נגמר" בשלב הבא)
  useEffect(() => {
    if (paused || !play) return undefined;
    if (!arr && max && count < max) return undefined;
    const wait = arr ? Math.max(0, openedAt + T_LIMIT * 1000 - Date.now() + 300) : holdFor(step);
    const t = setTimeout(() => {
      if (stepIdx >= STEPS.length - 1) { setLobbyCount(3); go(0); } else go(stepIdx + 1);
    }, wait);
    return () => clearTimeout(t);
  }, [paused, play, max, count, stepIdx, step, go, STEPS, arr, openedAt]);

  const state = useMemo(
    () => buildSnapshot({ stepIdx, k: count, lobbyCount, openedAt, mode, times, lb, pausedAt }),
    [buildSnapshot, stepIdx, count, lobbyCount, openedAt, mode, times, lb, pausedAt],
  );

  return {
    state, step, stepIdx, steps: STEPS, go, next: () => go(stepIdx + 1), prev: () => go(stepIdx - 1),
    add, fill, auto, setAuto, mode, setMode, lb, setLb, count, max, play, setPlay, paused, togglePause, now,
    restart: () => { setOpenedAt(Date.now()); setK(0); setTimes([]); },
  };
}
