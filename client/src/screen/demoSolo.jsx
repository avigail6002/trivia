import { useCallback, useMemo, useState } from 'react';
import { BOOM_NAME, Sel, makeBoom, makePlayers, urlParam, useTimeline, writeParams } from './demoSquads.jsx';
import { gaussR, guessKeys, mulberry32, scoreKeys, shuffleR, wordBoard } from './demoBooms.js';
import { simSingle, singleAt } from './demoTeams.jsx';
import { numberAccuracy, pointsFor, speedOf } from '../admin/heat.js';
import { normalizeLetters, withFinal } from '../../../shared/wordScore.mjs';
import { accuracyFirst } from '../../../shared/accuracyFirst.mjs';

// ===== הדמיה: משחק יחידים – שאלת סיום הפרק לבחירה (בום מספר / בום מילה / שדה מוקשים) =====
// /screen/demo-solo?boom=number|word|mines&fin=2..8 – הגמר של הפרק, ההכרעה, מנצח/ת הפרק וטבלת הערב.
// (הערב המלא עם השאלות – /screen/demo)

const N = 12;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const S = (id, label, dur, extra = {}) => ({ id, label, dur, ...extra });

function readCfg() {
  const boom = ['number', 'word', 'mines'].includes(urlParam('boom')) ? urlParam('boom') : 'word';
  const fin = clamp(Math.round(Number(urlParam('fin')) || 4), 2, 8);
  return { boom, fin };
}

export function buildSolo(cfg) {
  const R = mulberry32(cfg.fin * 131 + 17);
  const base = makePlayers(N);
  // ניקוד הפרק: מדורג; שחקני הגמר – המובילים, השאר הודחו בשאלות
  const scores = base.map((_, i) => Math.round(5200 - i * 330 - R() * 200));
  const players = base.map((p, i) => ({ ...p, chapter_score: scores[i] }));
  const finalists = players.slice(0, cfg.fin).map((p) => p.id);
  const bm = makeBoom(cfg.boom, finalists, finalists[1], cfg.fin * 71 + 3);
  const steps = [
    S('boom', `הגמר – ${BOOM_NAME[cfg.boom]} (${cfg.fin} שחקנים)`, bm.liveDur, { boom: 'live', scene: 'boom' }),
    S('boom-hit', cfg.boom === 'mines' ? 'סוף השדה – השורדים' : 'הפגיעה!', bm.hitDur, { boom: 'hit', scene: 'boom' }),
    S('chapter-end', 'סוף הפרק – מנצח/ת', 8, { end: true }),
    S('board', 'טבלת הערב', 7, { end: true, lb: true }),
  ];
  return { cfg, players, finalists, bm, steps };
}

export function soloSnapshot(world, stepIdx, stepAt, now, { lb, pausedAt }) {
  const step = world.steps[stepIdx];
  const { bm, cfg } = world;
  const fin = new Set(world.finalists);
  const piece = step.end ? bm.at(true, stepAt - 600000, now) : bm.at(step.boom === 'hit', stepAt, now);
  const decided = step.end || (piece.boom ? piece.boom.winner_id != null : piece.mines?.result != null);
  const winners = decided ? bm.winners : [];
  const players = world.players.map((p, i) => {
    const gain = decided ? bm.gains.get(p.id) || 0 : 0;
    return {
      ...p, online: true, status: fin.has(p.id) ? 'active' : 'eliminated', eliminated_at: fin.has(p.id) ? null : 1 + (i % 6),
      chapter_score: p.chapter_score + gain, evening_score: p.chapter_score + gain, chapter_wins: winners.includes(p.id) ? 1 : 0,
    };
  });
  [...players].sort((a, b) => b.evening_score - a.evening_score || a.id - b.id).forEach((p, i) => { p.rank = i + 1; });
  const chapter = {
    number: 1, title: 'פרק ראשון', first: true, first_index: 0, status: step.end ? 'ended' : 'live',
    item_no: 7, items: 7, elim: true, elim_left: 0, boom_nos: [7], mines_nos: cfg.boom === 'mines' ? [7] : [], team_nos: [],
    boom_final: true, winner_id: winners[0] ?? null, winners,
  };
  return {
    game: {
      id: 'demo-solo', name: 'ערב יחידים – הדמיה', join_code: '4518', status: 'live',
      settings: { eliminated_mode: 'out', exact_bonus: 200, boom_bonus: 500, boom_guess_sec: 10, finalists: cfg.fin },
    },
    server_now: now, yemotPhone: '077-2223344', total: 7, time_limit_sec: 20, responses: [], poll: null, elimination: null,
    boom: null, mines: null, teams: null, team: null, showLeaderboard: !!(lb || step.lb), paused: pausedAt ? { at: pausedAt } : null,
    chapter, players, counts: { players: N, active: fin.size, answered: 0 }, pre: null, intro: null, index: 6,
    ...piece,
    stage: step.end ? 'chapter_end' : piece.stage,
  };
}

export function useSoloDemo() {
  const [cfg, setCfgState] = useState(readCfg);
  const world = useMemo(() => buildSolo(cfg), [cfg]);
  const demo = useTimeline(world, soloSnapshot);
  const setCfg = useCallback((patch) => {
    setCfgState((c) => { const n = { ...c, ...patch }; writeParams(n); return n; });
    demo.go(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return { ...demo, cfg, setCfg };
}

function SoloControls({ demo }) {
  const { cfg, setCfg } = demo;
  return (
    <div className="sq-ctl">
      <a href="/screen/demos">⌂ כל ההדמיות</a>
      <span className="is-sep" />
      <Sel label="סיום הפרק" value={cfg.boom} options={Object.entries(BOOM_NAME)} onChange={(v) => setCfg({ boom: v })} />
      <Sel label="שחקני גמר" value={cfg.fin} options={[2, 3, 4, 5, 6, 8].map((n) => [n, n])} onChange={(v) => setCfg({ fin: Number(v) })} />
    </div>
  );
}

export const SOLO_SCENARIOS = {
  'demo-solo': { useDemo: useSoloDemo, Overlay: SoloControls },
};

// ===== הדמיה: שאלה אחת – שלושה אופנים (docs/SPEC-modes.md) – ציבורית (דף "השאלות המיוחדות" וכפתור "איך זה נראה" בעורך) =====
// /screen/demo-modes?q=number|word&mode=boom|individual|team – אותה שאלת מספר / מילה בכל אחד מהאופנים, במסך החי:
//   boom – שאלת הסיום של הפרק (‎&fail=1 – בום מילה שאף אחד לא מפצח · ‎&teams=1 – משחק עם קבוצות: תג אש/קרח על שחקני הגמר)
//   individual – ניחוש אחד לכל שחקן, ניקוד לפי הקרבה (במילה: הלוח → החשיפה: המילה באש, הניחושים רק לפי החום)
//   team – אש נגד קרח: ניחוש אחד לכל שחקן → האחוז האישי וממוצע כל קבוצה (מי שלא ניחש – 0), הממוצע הגבוה מנצח (‎&per=2..20)
// ‎#q=<JSON> – השאלה מהעורך: {"kind":"number","q":"…","ans":969,"min":1,"max":1000,"unit":"…"} · {"kind":"word","word":"…","clue":"…","decoys":"…","code":"…"}
// הניקוד – כמו בשרת: מילה – shared/wordScore.mjs, מספר – numberAccuracy, נקודות – 85% דיוק + 15% מהירות.
export const MODE_NAME = { boom: 'בום (סיום פרק)', individual: 'ניחוש אישי', team: 'ניחוש קבוצתי' };
export const QKIND_NAME = { number: 'שאלת מספר', word: 'שאלת מילה' };
const MODE_Q = {
  number: { kind: 'number', text: 'כמה שנים חי מתושלח?', ans: 969, unit: 'שנים', range: { min: 1, max: 1000 } },
  word: { kind: 'word', text: 'מודד כמה חם וכמה קר', word: 'מדחום', decoys: 'רקשלב' },
};
const T_SEC = 20;
const EXACT_BONUS = 200;
const PRE_WARNING = 'הקשות ייקלטו אך ורק אחרי שהטיימר ייגמר!';
const MODE_INTRO = {
  number: {
    individual: { type: 'number', title: 'ניחוש אישי – מספר', text: 'התשובה היא מספר.\nכל אחד מקיש ניחוש אחד ואחריו סולמית (#).\nככל שקרובים יותר – מקבלים יותר נקודות!' },
    boom: { type: 'boom', title: 'בום – מספר', text: 'שאלת הסיום של הפרק – לשחקני הגמר.\nמנחשים שוב ושוב, ואחרי כל ניחוש שומעים: התחממת או התקררת.\nהראשון שפוגע במספר המדויק – מנצח!' },
    team: { type: 'team_number', title: 'ניחוש קבוצתי – מספר', text: 'האולם מתחלק לשתי קבוצות: אש וקרח.\nכל אחד מקיש ניחוש אחד בלבד ומקבל נקודות לפי הקרבה.\nציון הקבוצה = הממוצע של כל החברים בה (מי שלא ניחש – 0). הממוצע הגבוה מנצח!' },
  },
  word: {
    individual: { type: 'word', title: 'ניחוש אישי – מילה', text: 'על המסך רמז ו-9 אותיות – לכל אות מקש.\nמקישים את מספרי האותיות לפי הסדר (1=א 2=ב 3=ר → 312 = ראב).\nאות במקומה – נקודה, אות שבמילה במקום אחר – חצי. 100% רק על המילה המדויקת.' },
    boom: { type: 'boom', title: 'בום – מילה', text: 'שאלת הסיום של הפרק – לשחקני הגמר.\nמקישים את מספרי האותיות לפי הסדר – שוב ושוב.\nאחרי כל ניחוש: חם או קר לעומת הניחוש הקודם. הראשון שמפצח – מנצח!' },
    team: { type: 'team_word', title: 'ניחוש קבוצתי – מילה', text: 'אש נגד קרח: כל אחד מקיש פעם אחת את מספרי האותיות לפי הסדר.\nכל אחד מקבל אחוז לפי האותיות שפגע בהן.\nציון הקבוצה = הממוצע של כל החברים בה (מי שלא ניחש – 0).' },
  },
};

// השאלה מהעורך (‎#q=…), אם יש
function customQ() {
  let o = null;
  try { o = JSON.parse(new URLSearchParams(window.location.hash.slice(1)).get('q') || 'null'); } catch { return null; }
  if (!o || typeof o !== 'object') return null;
  if (o.kind === 'word') {
    const letters = normalizeLetters(o.word);
    if (letters.length < 2 || letters.length > 9 || new Set(letters).size > 9) return null;
    return { kind: 'word', text: String(o.clue || o.q || '').trim() || 'מה המילה?', word: withFinal(letters), decoys: String(o.decoys || ''), code: String(o.code || ''), custom: true };
  }
  const ans = Math.round(Number(o.ans));
  if (!Number.isFinite(ans) || ans < 0 || ans > 999999999) return null;
  const lo = o.min === '' || o.min == null ? null : Number(o.min);
  const hi = o.max === '' || o.max == null ? null : Number(o.max);
  const range = lo != null && hi != null && lo <= ans && hi >= ans ? { min: lo, max: hi } : null;
  return { kind: 'number', text: String(o.q || '').trim() || 'מה המספר?', ans, unit: String(o.unit || '').trim() || null, range, custom: true };
}

function readModesCfg(def = {}) {
  const custom = customQ();
  const pick = (v, list, d) => (list.includes(v) ? v : d);
  return {
    q: custom?.kind || pick(urlParam('q'), ['number', 'word'], def.q || 'number'),
    mode: pick(urlParam('mode'), Object.keys(MODE_NAME), def.mode || 'individual'),
    fail: urlParam('fail') === '1',
    teams: urlParam('teams') === '1',
    per: clamp(Math.round(Number(urlParam('per')) || 6), 2, 20),
    custom,
  };
}
const seedOf = (cfg, Q) => [...`${cfg.q}:${cfg.mode}:${cfg.per}:${Q.text}:${Q.word ?? Q.ans}`].reduce((h, c) => (Math.imul(h, 31) + c.codePointAt(0)) | 0, 7);
const ranked = (players) => {
  [...players].sort((a, b) => b.evening_score - a.evening_score || a.id - b.id).forEach((p, i) => { p.rank = i + 1; });
  return players;
};
const preOf = (step, at, card = 0) => ({ sec: step.pre.sec, card_ms: card, ends_at: at + card + step.pre.sec * 1000, next: step.pre.next, answers_at: null, warning: PRE_WARNING });
const boardOf = (b) => (b ? { tiles: b.tiles, length: b.length, latin: b.latin } : null);

// ---- ניחוש אישי ----
function buildIndividual(cfg, Q) {
  const R = mulberry32(seedOf(cfg, Q));
  const word = Q.kind === 'word';
  const board = word ? wordBoard(Q.word, Q.decoys, R, Q.code) : null;
  const players = makePlayers(N).map((p, i) => ({ ...p, chapter_score: Math.round(2400 - i * 120 - R() * 150) }));
  const resp = [];
  players.forEach((p, i) => {
    if (i === N - 2) return;   // אחד לא הספיק לענות
    const sk = 0.35 + R() * 0.6;
    const ms = Math.round(1800 + R() * 14500 * (1.25 - sk * 0.6));
    let r;
    if (word) {
      const s = scoreKeys(i === 3 ? [...board.ans] : guessKeys(board, sk * 0.85, R), board, Q.word);
      r = { value: Number(s.digits), text: s.text, marks: s.marks, percent: s.percent, accuracy: s.score };
    } else {
      let g = i === 3 ? Q.ans : Math.max(0, Math.round(Q.ans * (1 + gaussR(R) * (1.05 - sk) * 0.3)));
      if (i !== 3 && g === Q.ans) g += 1;
      r = { value: g, accuracy: numberAccuracy({ answer_value: Q.ans, scale: 'percent' }, g) ?? 0 };
    }
    resp.push({ player_id: p.id, kind: 'answer', digit: null, ...r, points: pointsFor(r.accuracy, speedOf(ms, T_SEC), EXACT_BONUS), correct: r.accuracy >= 0.9, ms });
  });
  accuracyFirst(resp);
  resp.forEach((r) => { r.points = Math.round(r.points); });
  const got = new Map(resp.map((r) => [r.player_id, r]));
  const pts = (id) => got.get(id)?.points ?? 0;
  const sorted = players.map((p) => p.id).sort((a, b) => pts(b) - pts(a) || (got.get(a)?.ms ?? Infinity) - (got.get(b)?.ms ?? Infinity) || a - b);
  const eliminated = sorted.slice(-3);
  const base = new Map(players.map((p) => [p.id, p.chapter_score]));
  const ranking = sorted.map((id) => ({ player_id: id, score: pts(id), chapter_score: base.get(id) + pts(id) }));
  const intro = MODE_INTRO[Q.kind].individual;
  const steps = [
    S('intro', `הסבר – ${intro.title}`, 7, { stage: 'intro', pre: { sec: 7, next: 'show' } }),
    S('show', word ? 'השאלה ולוח האותיות' : 'הצגת השאלה', 4, { stage: 'show', pre: { sec: 4, next: 'open' } }),
    S('open', word ? 'מקישים – ספרה לכל אות' : 'מקישים מספר', T_SEC, { stage: 'open' }),
    S('closed', 'נסגרה', 2.5, { stage: 'closed' }),
    S('revealed', word ? 'החשיפה – המילה באש, הניחושים לפי החום' : 'החשיפה – לפי הקרבה', 14, { stage: 'revealed' }),
    S('board', 'טבלת הערב', 6, { stage: 'revealed', lb: true }),
  ];
  return { kind: 'individual', cfg, Q, board, players, resp, got, eliminated, ranking, steps };
}

function individualSnap(w, step, stepAt, now) {
  const { Q, board } = w;
  const word = Q.kind === 'word';
  const { stage } = step;
  const revealed = stage === 'revealed';
  const pre = !!step.pre;
  const el = now - stepAt;
  const list = pre ? [] : stage === 'open' ? w.resp.filter((r) => r.ms <= el) : w.resp;
  const responses = list.map((r) => (revealed ? r : {
    player_id: r.player_id, kind: r.kind, digit: null, value: null, accuracy: null, points: null, correct: null, ms: r.ms,
  }));
  const out = new Set(revealed ? w.eliminated : []);
  const players = ranked(w.players.map((p) => {
    const add = revealed ? w.got.get(p.id)?.points ?? 0 : 0;
    return {
      ...p, online: true, status: out.has(p.id) ? 'eliminated' : 'active', eliminated_at: out.has(p.id) ? 2 : null,
      chapter_score: p.chapter_score + add, evening_score: p.chapter_score + add, chapter_wins: 0,
    };
  }));
  return {
    stage, index: 1, opened_at: pre ? null : stage === 'open' ? stepAt : stepAt - T_SEC * 1000 - 2500, time_limit_sec: T_SEC,
    chapter: { number: 1, title: 'פרק ראשון', first: true, first_index: 0, status: 'live', item_no: 2, items: 5, elim: true, elim_left: 3, boom_nos: [5], mines_nos: [], team_nos: [], winner_id: null },
    question: {
      id: 701, number: 2, type: Q.kind, base: Q.kind, mode: 'individual', scale: word ? null : 'percent', text: stage === 'intro' ? '' : Q.text,
      category: word ? 'מילה' : 'תנ"ך', unit: Q.unit ?? null, options: [], answer_value: revealed && !word ? Q.ans : null, ask_option: null, target: null, media: null,
      ...(word ? { board: boardOf(board), word: revealed ? Q.word : null } : {}),
    },
    players, responses,
    counts: { players: N, active: N, answered: responses.length },
    elimination: revealed ? { quota: 3, eliminated: w.eliminated, ranking: w.ranking } : null,
    pre: pre ? preOf(step, stepAt) : null,
    intro: stage === 'intro' ? MODE_INTRO[Q.kind].individual : null,
  };
}

// ---- בום (שאלת הסיום של הפרק) ----
const FIN = 4;
function buildBoomMode(cfg, Q) {
  const seed = seedOf(cfg, Q);
  const R = mulberry32(seed);
  const word = Q.kind === 'word';
  const fail = word && cfg.fail;
  const players = makePlayers(N).map((p, i) => ({ ...p, chapter_score: Math.round(5200 - i * 330 - R() * 200) }));
  const finalists = players.slice(0, FIN).map((p) => p.id);
  const tmap = cfg.teams ? new Map(players.map((p, i) => [p.id, i % 2 ? 'ice' : 'fire'])) : null;
  const q = word ? { text: Q.text, word: Q.word, decoys: Q.decoys, code: Q.code } : { text: Q.text, target: Q.ans, unit: Q.unit };
  const bm = makeBoom(Q.kind, finalists, finalists[1], seed, 500, {
    q, fail, teams: tmap ? Object.fromEntries(finalists.map((id) => [id, tmap.get(id)])) : null,
  });
  const intro = MODE_INTRO[Q.kind].boom;
  const steps = [
    S('intro', `הסבר – ${intro.title}`, 7, { stage: 'intro', pre: { sec: 7, next: 'show' } }),
    S('show', word ? 'כרטיס "בום!" – הרמז ולוח האותיות' : 'כרטיס "בום!" והשאלה', 8.3, { stage: 'show', pre: { sec: 5, next: 'boom', card: 3300 } }),
    S('boom', `הגמר – ${FIN} שחקנים, חם / קר לעומת הניחוש הקודם`, bm.liveDur, { boom: 'live' }),
    ...(fail ? [S('boom-fail', 'אף אחד לא פיצח – המילה נחשפת', 10, { boom: 'hit' })] : [
      S('boom-hit', 'הפגיעה!', bm.hitDur, { boom: 'hit' }),
      S('chapter-end', 'סוף הפרק – מנצח/ת', 8, { end: true }),
      S('board', 'טבלת הערב', 7, { end: true, lb: true }),
    ]),
  ];
  return { kind: 'boom', cfg, Q, players, finalists, bm, tmap, steps };
}

function boomSnap(w, step, stepAt, now) {
  const { bm } = w;
  const fin = new Set(w.finalists);
  const players0 = (decided) => ranked(w.players.map((p, i) => {
    const gain = decided ? bm.gains.get(p.id) || 0 : 0;
    return {
      ...p, online: true, status: fin.has(p.id) ? 'active' : 'eliminated', eliminated_at: fin.has(p.id) ? null : 1 + (i % 4),
      chapter_score: p.chapter_score + gain, evening_score: p.chapter_score + gain, chapter_wins: decided && bm.winners.includes(p.id) ? 1 : 0,
      ...(w.tmap ? { team: w.tmap.get(p.id) } : {}),
    };
  }));
  const chapter = (status, winners = []) => ({
    number: 1, title: 'פרק ראשון', first: true, first_index: 0, status, item_no: 5, items: 5, elim: true, elim_left: 0,
    boom_nos: [5], mines_nos: [], team_nos: [], boom_final: true, winner_id: winners[0] ?? null, winners,
  });
  if (step.pre) {
    const card = step.pre.card || 0;
    return {
      stage: step.stage, index: 4, opened_at: null, time_limit_sec: null, chapter: chapter('live'), players: players0(false),
      question: { ...bm.question, text: step.stage === 'intro' ? '' : bm.question.text },
      counts: { players: N, active: FIN, answered: 0 }, pre: preOf(step, stepAt, card),
      intro: step.stage === 'intro' ? MODE_INTRO[w.Q.kind].boom : null,
    };
  }
  const piece = step.end ? bm.at(true, stepAt - 600000, now) : bm.at(step.boom === 'hit', stepAt, now);
  const decided = step.end || piece.boom?.winner_id != null;
  const winners = decided ? bm.winners : [];
  return {
    index: 4, chapter: chapter(step.end ? 'ended' : 'live', winners), players: players0(decided),
    counts: { players: N, active: FIN, answered: 0 }, time_limit_sec: T_SEC,
    ...piece,
    stage: step.end ? 'chapter_end' : piece.stage,
  };
}

// ---- ניחוש קבוצתי (אש נגד קרח – ניחוש אחד לשחקן) ----
const TEAM_SEC = 22;
function buildTeamMode(cfg, Q) {
  const seed = seedOf(cfg, Q);
  const R = mulberry32(seed);
  const players = makePlayers(cfg.per * 2);
  const ids = shuffleR(players.map((p) => p.id), R);
  const tmap = new Map(ids.map((id, i) => [id, i % 2 ? 'ice' : 'fire']));
  const members = { fire: players.filter((p) => tmap.get(p.id) === 'fire'), ice: players.filter((p) => tmap.get(p.id) === 'ice') };
  const def = {
    kind: Q.kind, qid: 703, no: 2, sec: TEAM_SEC, ans: Q.ans, range: Q.range, unit: Q.unit, word: Q.word, decoys: Q.decoys, code: Q.code,
    guessBy: 15000, skip: [members.ice[members.ice.length - 1].id],   // אחד מהקרח לא מנחש – נספר כ-0 בממוצע
  };
  const sim = simSingle(def, members, seed + 11);
  const prev = new Map(players.map((p, i) => [p.id, Math.round(1800 - i * 40 - R() * 300)]));
  const intro = MODE_INTRO[Q.kind].team;
  const steps = [
    S('intro', `הסבר – ${intro.title}`, 8, { stage: 'intro', pre: { sec: 8, next: 'show' } }),
    S('show', 'כרטיס הסבב', 6, { stage: 'show', pre: { sec: 6, next: 'team' } }),
    S('team', 'כל אחד מנחש פעם אחת – רק "ענו X מתוך Y"', sim.endAt / 1000 + 0.4, { stage: 'team' }),
    S('team_end', 'האחוז של כל אחד וממוצע כל קבוצה', 13, { stage: 'team_end' }),
    S('board', 'טבלת הערב', 6, { stage: 'team_end', lb: true }),
  ];
  return { kind: 'team', cfg, Q, players, tmap, members, sim, prev, steps };
}

function teamSnap(w, step, stepAt, now) {
  const { Q, sim, members } = w;
  const word = Q.kind === 'word';
  const decided = step.stage === 'team_end';
  const res = sim.result;
  const gain = (id) => {
    const e = decided && sim.evs.find((x) => x.pid === id);
    return e ? Math.round(res.teams[e.team].avg) : 0;
  };
  const players = ranked(w.players.map((p) => ({
    ...p, online: true, status: 'active', eliminated_at: null, team: w.tmap.get(p.id),
    chapter_score: 0, evening_score: w.prev.get(p.id) + gain(p.id), chapter_wins: 0,
  })));
  const counts = { fire: members.fire.length, ice: members.ice.length, none: 0 };
  const rounds = decided ? [{ index: 1, question_id: 703, type: word ? 'team_word' : 'team_number', team: res.team, pid: null, timeout: res.timeout }] : [];
  let team = null;
  if (step.stage === 'show') team = singleAt(sim, members, null, -1, { before: true });
  else if (step.stage === 'team') team = singleAt(sim, members, stepAt + 300, now - stepAt - 300);
  else if (decided) {
    const startAt = stepAt + 200 - res.at;
    team = singleAt(sim, members, startAt, now - startAt, { decided: true });
  }
  return {
    stage: step.stage, index: 1, opened_at: step.pre ? null : stepAt, time_limit_sec: TEAM_SEC,
    chapter: { number: 1, title: 'פרק ראשון', first: true, first_index: 0, status: 'live', item_no: 2, items: 5, elim: false, elim_left: 0, boom_nos: [5], mines_nos: [], team_nos: [2], winner_id: null },
    question: {
      id: 703, number: 2, type: word ? 'team_word' : 'team_number', base: Q.kind, mode: 'team', text: step.stage === 'intro' ? '' : Q.text,
      category: word ? 'מילה' : 'תנ"ך', unit: Q.unit ?? null, options: [], answer_value: null, ...(word ? { board: boardOf(sim.board) } : {}),
    },
    players, teams: {
      mode: 'draw', who: 'all', counts, score: { fire: res.team === 'fire' && decided ? 1 : 0, ice: res.team === 'ice' && decided ? 1 : 0 },
      rounds, total: 1, played: rounds.length, show: false, drawn_at: stepAt - 600000, waiting: [],
    },
    team, counts: { players: players.length, active: players.length, answered: 0 },
    pre: step.pre ? { ...preOf(step, stepAt), warning: null } : null,
    intro: step.stage === 'intro' ? MODE_INTRO[Q.kind].team : null,
  };
}

const MODE_BUILD = { individual: buildIndividual, boom: buildBoomMode, team: buildTeamMode };
const MODE_SNAP = { individual: individualSnap, boom: boomSnap, team: teamSnap };
export function buildModes(cfg) {
  const Q = cfg.custom || MODE_Q[cfg.q];
  return MODE_BUILD[cfg.mode](cfg, Q);
}
export function modesSnapshot(w, stepIdx, stepAt, now, { lb, pausedAt }) {
  const step = w.steps[stepIdx];
  const teams = w.kind === 'team' || !!w.tmap;
  return {
    game: {
      id: 'demo-modes', name: 'שאלה אחת – שלושה אופנים', join_code: '4518', status: 'live',
      settings: { eliminated_mode: 'out', exact_bonus: EXACT_BONUS, boom_bonus: 500, boom_guess_sec: 10, finalists: FIN, teams, ...(teams ? { team_mode: 'draw', team_who: 'all' } : {}) },
    },
    server_now: now, yemotPhone: '077-2223344', total: 6, responses: [], poll: null, elimination: null, boom: null, mines: null,
    teams: null, team: null, pre: null, intro: null, showLeaderboard: !!(lb || step.lb), paused: pausedAt ? { at: pausedAt } : null,
    ...MODE_SNAP[w.kind](w, step, stepAt, now),
  };
}

const writeModeParams = (c) => writeParams({ q: c.q, mode: c.mode, fail: c.fail ? 1 : 0, teams: c.teams ? 1 : 0, per: c.per });
export function useModesDemo(defaults) {
  const [cfg, setCfgState] = useState(() => readModesCfg(defaults));
  const world = useMemo(() => buildModes(cfg), [cfg]);
  const demo = useTimeline(world, modesSnapshot);
  const setCfg = useCallback((patch) => {
    setCfgState((c) => { const n = { ...c, ...patch }; writeModeParams(n); return n; });
    demo.go(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return { ...demo, cfg, setCfg };
}

function ModesControls({ demo }) {
  const { cfg, setCfg } = demo;
  return (
    <div className="sq-ctl">
      {!cfg.custom && <Sel label="השאלה" value={cfg.q} options={Object.entries(QKIND_NAME)} onChange={(v) => setCfg({ q: v })} />}
      <Sel label="האופן" value={cfg.mode} options={Object.entries(MODE_NAME)} onChange={(v) => setCfg({ mode: v })} />
      {cfg.mode === 'boom' && cfg.q === 'word' && (
        <Sel label="הסוף" value={cfg.fail ? '1' : '0'} options={[['0', 'מישהו מפצח'], ['1', 'אף אחד לא מפצח']]} onChange={(v) => setCfg({ fail: v === '1' })} />
      )}
      {cfg.mode === 'boom' && (
        <Sel label="המשחק" value={cfg.teams ? '1' : '0'} options={[['0', 'יחידים'], ['1', 'עם קבוצות (אש/קרח)']]} onChange={(v) => setCfg({ teams: v === '1' })} />
      )}
      {cfg.mode === 'team' && <Sel label="בכל קבוצה" value={cfg.per} options={[2, 4, 6, 10, 20].map((n) => [n, n])} onChange={(v) => setCfg({ per: Number(v) })} />}
    </div>
  );
}

// demo-fireice / demo-fireice-word – "אש נגד קרח" לפי החוק החדש (ניחוש אחד לשחקן), גם עם ‎#q= מהניהול
function useFireIceNumber() { return useModesDemo({ mode: 'team', q: 'number' }); }
function useFireIceWord() { return useModesDemo({ mode: 'team', q: 'word' }); }
export const MODE_SCENARIOS = {
  'demo-modes': { useDemo: useModesDemo, Overlay: ModesControls },
  'demo-fireice': { useDemo: useFireIceNumber, Overlay: ModesControls },
  'demo-fireice-word': { useDemo: useFireIceWord, Overlay: ModesControls },
};
