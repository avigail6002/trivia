import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { boomHeat, numberAccuracy, pointsFor, speedOf } from '../admin/heat.js';
import { PER_MAX, finalistsMax, SQUADS, SQUADS_MAX, lettersOf, withFinal, wordHeat } from './squads.js';
import {
  MINES_DECK, gaussR, minesAt, mulberry32, numberBoomAt, shuffleR, simMines, simNumberBoom, simWordBoom, wordBoard, wordBoomAt,
} from './demoBooms.js';
import '../styles/squads.css';

// ===== הדמיה: "משחק קבוצות" (2–12 קבוצות, 1–60 שחקנים בכל קבוצה) במסך החי =====
// /screen/demo-squads – בלי שרת. snapshots מדומים בצורה שהשרת ישלח בהמשך:
// players[i].squad · state.squads (הקבוצות והניקוד) · state.squad (הסצנה של הקבוצות) · state.boom / state.mines (הגמר).
// הכול נגזר מהזמן, כך שקפיצה לשלב ולשנייה מסוימת נותנת תמיד אותה תמונה.
// פרמטרים: ?teams=2..12 · ?per=1..60 · ?boom=number|word|mines · ?pick=best|draw|list · ?x=1..4 (כמה מכל קבוצה)
//          ?step=N או מזהה שלב (למשל q1-rev) · ?t=SEC · ?play=0/1 · ?bar=0 (בלי סרגל ההדגמה – לצילומי מסך)

export const urlParam = (name) => {
  try { return new URLSearchParams(window.location.search).get(name); } catch { return null; }
};
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const clamp01 = (v) => clamp(v, 0, 1);
const sum = (a) => a.reduce((x, y) => x + y, 0);

// ---- השחקנים ----
const FIRST = ['משה', 'יעקב', 'אברהם', 'יצחק', 'שמואל', 'דוד', 'אליהו', 'נחום', 'מנחם', 'חיים', 'יוסף', 'בנימין', 'אהרן', 'שלמה', 'מרדכי',
  'ישראל', 'זאב', 'אריה', 'ברוך', 'צבי', 'שמעון', 'ראובן', 'נפתלי', 'אשר', 'יהודה', 'גד', 'דניאל', 'עזרא', 'נתן', 'אליעזר', 'פנחס', 'יונה',
  'עמרם', 'מאיר', 'שאול', 'ירמיהו', 'עובדיה', 'חנוך', 'אלחנן', 'שמריהו', 'אפרים', 'מנשה', 'יחזקאל', 'זכריה'];
const LAST = ['כהן', 'לוי', 'פרידמן', 'ברגר', 'גולדברג', 'רוזן', 'שפירא', 'קליין', 'וייס', 'אדלר', 'הורוביץ', 'שטרן', 'גרינברג', 'פרלמן',
  'אורבך', 'ליברמן', 'זילבר', 'קרויס', 'מנדל', 'רבינוביץ', 'טננבוים', 'הלפרין', 'ויסמן', 'בלוך', 'אפשטיין', 'גלבר', 'פישר', 'שטיין', 'רוט', 'קנר', 'לנדאו'];
const ICONS = ['🦁', '📚', '🎻', '🌟', '🍎', '🦅', '🌳', '⛵', '🏔', '🐟', '🕯', '🎺', '🌻', '🐎', '🍇', '🧭'];
const COLORS = ['#22365A'];
const NO_AV = { url: null, text: null, color: null };
export function makePlayers(n) {
  return Array.from({ length: n }, (_, i) => {
    const first = FIRST[i % FIRST.length];
    const last = LAST[(i + Math.floor(i / FIRST.length) * 7) % LAST.length];
    const k = i % 5;
    const avatar = k === 0 || k === 3 ? { url: null, text: ICONS[(i * 5) % ICONS.length], color: COLORS[i % COLORS.length] }
      : k === 1 ? { url: null, text: first, color: COLORS[(i + 3) % COLORS.length] } : NO_AV;
    return { id: i + 1, name: `${first} ${last}`, avatar };
  });
}

// ---- שאלת סיום הפרק (משותף להדמיית היחידים ולהדמיית הקבוצות) ----
export const BOOM_NAME = { number: 'בום מספר', word: 'בום מילה', mines: 'שדה מוקשים' };
export const BOOM_Q = {
  number: { text: 'כמה שנים חי מתושלח?', target: 969 },
  word: { text: 'מודד כמה חם וכמה קר', word: 'מדחום', decoys: 'רקשלב' },
  mines: { text: MINES_DECK.text },
};
const INTRO_MS = 3400;   // כרטיס "בום!" בכניסה לגמר
const HIT_LEAD = 1200;   // בשלב "הפגיעה": כמה זמן לפני הפגיעה הוא מתחיל
// kind – number | word | mines · finalists – ids לפי הסדר · winner – מי פוגע (במוקשים: מי אמור לשרוד)
// opt: q – שאלה אחרת ({ text, target } / { text, word, decoys, code }) · fail – אף אחד לא מפצח (בום מילה)
//      deck – שדה מוקשים אחר ({ text, safe, mines }) · qid, no – מזהה ומספר השאלה
//      teams – { [pid]: 'fire' | 'ice' } במשחק עם קבוצות (תג הקבוצה על שחקני הגמר)
// מחזיר: משכי השלבים, מי מקבל את הבונוס, ו-at(hit, stepAt, now) – החלק של ה-snapshot ברגע now
export function makeBoom(kind, finalists, winner, seed, bonus = 500, opt = {}) {
  const n = finalists.length;
  const qid = opt.qid || 905;
  const no = opt.no || 5;
  const teams = opt.teams || null;
  const INTRO = opt.intro ?? INTRO_MS;
  if (kind === 'mines') {
    const sim = simMines({ order: shuffleR(finalists, mulberry32(seed + 3)), winner, seed: seed + 5, points: opt.points ?? 1000, deck: opt.deck || MINES_DECK, mode: opt.mode, sec: opt.sec });
    const share = Math.round(sim.points / Math.max(1, sim.survivors.length));
    return {
      kind, sim, liveDur: (INTRO + sim.endAt - 1500) / 1000, hitDur: 1.5 + 2.6 + 9,
      gains: new Map(sim.survivors.map((id) => [id, share])), winners: sim.survivors, share,
      at(hit, stepAt, now) {
        const boardAt = hit ? stepAt + 1500 - sim.endAt : stepAt + INTRO;
        return {
          stage: 'boom', opened_at: boardAt, mines: { ...minesAt(sim, boardAt, now), ...(teams ? { teams } : {}) },
          question: { id: qid, number: no, type: 'mines', text: opt.deck?.text || BOOM_Q.mines.text, category: 'הגמר', options: [] },
        };
      },
    };
  }
  const word = kind === 'word';
  const Q = { ...BOOM_Q[kind], ...(opt.q || {}) };
  const fail = word && !!opt.fail;
  const sim = word
    ? simWordBoom({ finalists, winner, word: Q.word, decoys: Q.decoys, code: Q.code, seed: seed + 7, hitAt: 40000 + n * 600, fail })
    : simNumberBoom({ finalists, winner, target: Q.target, seed: seed + 7, hitAt: 26000 + n * 700 });
  const board = word ? { tiles: sim.board.tiles, length: sim.board.length, latin: sim.board.latin } : null;
  const question = { id: qid, number: no, type: 'boom', base: kind, mode: 'boom', text: Q.text, category: 'הגמר', options: [], unit: Q.unit ?? null, ...(board ? { board } : {}) };
  return {
    kind, sim, fail, board, liveDur: (INTRO + sim.hitAt - HIT_LEAD) / 1000, hitDur: 9.5,
    gains: new Map(fail ? [] : [[winner, bonus]]), winners: fail ? [] : [winner], share: bonus,
    question,
    at(hit, stepAt, now) {
      const startAt = hit ? stepAt + HIT_LEAD - sim.hitAt : stepAt + INTRO;
      const boom = word ? wordBoomAt(sim, startAt, now, { bonus, sec: opt.sec }) : numberBoomAt(sim, startAt, now, { bonus, sec: opt.sec });
      return {
        stage: 'boom', opened_at: startAt, boom: { ...boom, drawn: false, ...(teams ? { teams } : {}) },
        boom_digits: word ? undefined : String(Q.target).length,
        question,
      };
    },
  };
}

// ---- השאלות הקבוצתיות (כל שחקן עונה פעם אחת; הניקוד של הקבוצה = הממוצע של החברים בה, מי שלא ענה – 0) ----
export const QS = [
  { no: 1, kind: 'choice', sec: 10, text: 'כמה רגליים יש לחרק?', options: [['8', 50], ['6', 100], ['10', 10], ['4', 30]] },
  { no: 2, kind: 'poll', voteSec: 8, sec: 10, text: 'מה הכי כיף בחנוכה?', options: ['סופגניות', 'לביבות', 'הדלקת נרות', 'סביבון'], weights: [36, 17, 35, 12], ask: 1 },
  { no: 3, kind: 'number', sec: 12, text: 'כמה דקות יש ביממה?', answer: 1440, unit: 'דקות' },
  { no: 4, kind: 'word', sec: 15, text: 'מאיר את החושך בחנוכה', word: 'נרות', decoys: 'שלמכה' },
];
const pick1 = (weights, R) => {
  let r = R() * sum(weights);
  for (let i = 0; i < weights.length; i++) { r -= weights[i]; if (r < 0) return i; }
  return weights.length - 1;
};

// תגובה של כל שחקן: { at (ms מפתיחת השאלה), acc (0–1), pts, value }
export function simQ(def, players, skill, R) {
  const timeOf = (s, sec) => Math.round(1000 + (sec * 1000 - 1900) * Math.pow(R(), 1.35 - s * 0.7));
  const skip = (s) => R() < 0.03 + (1 - s) * 0.09;
  const resp = new Map();
  const add = (p, s, acc, value) => {
    const at = timeOf(s, def.sec);
    resp.set(p.id, { at, acc, value, pts: Math.round(pointsFor(acc, speedOf(at, def.sec), def.exact ?? 200)) });
  };
  if (def.kind === 'choice') {
    const right = def.options.reduce((b, o, i) => (o[1] > def.options[b][1] ? i : b), 0);
    players.forEach((p) => {
      const s = skill.get(p.id);
      if (!def.raw?.all && skip(s)) return;   // all – כולם עונים (OrgReel.jsx)
      const c = R() < 0.3 + 0.65 * s ? right : pick1(def.options.map((o, i) => (i === right ? 0 : o[1] + 10)), R);
      add(p, s, def.options[c][1] / 100, c);
    });
    return { resp };
  }
  if (def.kind === 'poll') {
    const votes = new Map();
    players.forEach((p) => {
      if (skip(0.6)) return;
      votes.set(p.id, { at: timeOf(0.6, def.voteSec), value: pick1(def.weights, R) });
    });
    const counts = def.options.map((_, i) => [...votes.values()].filter((v) => v.value === i).length);
    const percents = counts.map((c) => Math.round((c * 100) / Math.max(1, votes.size)));
    const t = percents[def.ask - 1];
    players.forEach((p) => {
      const s = skill.get(p.id);
      if (skip(s)) return;
      const g = clamp(Math.round(t + gaussR(R) * (4 + 24 * (1 - s))), 0, 100);
      add(p, s, clamp01(1 - Math.abs(g - t) / (def.own ? 50 : 40)), g);
    });
    return { resp, votes, percents };
  }
  if (def.kind === 'number') {
    players.forEach((p) => {
      const s = skill.get(p.id);
      if (skip(s)) return;
      const g = R() < 0.22 * s ? def.answer : Math.max(1, Math.round(def.answer * (1 + gaussR(R) * (0.03 + 0.5 * (1 - s)))));
      add(p, s, (def.own ? numberAccuracy({ answer_value: def.answer, scale: def.raw.scale || 'percent', tolerance: def.raw.tolerance || (def.answer === 0 ? 100 : null) }, g) : null) ?? boomHeat(g, def.answer), g);
    });
    return { resp };
  }
  // מילה: 9 אותיות על הלוח, מקישים את מספרי האותיות לפי הסדר (own – שאלה אמיתית, גם באנגלית ועם קוד משלה)
  const letters = lettersOf(def.word);
  const uniq = [...new Set(letters)];
  const extra = [...new Set(lettersOf(def.decoys))].filter((l) => !uniq.includes(l)).slice(0, 9 - uniq.length);
  const own = def.own ? wordBoard(def.word, def.decoys, R, def.code) : null;
  const tiles = own ? own.tiles : shuffleR([...uniq, ...extra], R);
  const ans = own ? own.ans : letters.map((l) => tiles.indexOf(l));
  players.forEach((p) => {
    const s = skill.get(p.id);
    if (skip(s)) return;
    const keys = ans.map((a) => (R() < 0.22 + 0.72 * s ? a : Math.floor(R() * tiles.length)));
    add(p, s, wordHeat(keys, ans), withFinal(keys.map((k) => tiles[k])));
  });
  return { resp, tiles, ans };
}

// התוצאה של קבוצה בשאלה – למסלולי החשיפה
export function teamResult(def, sim, squad, ms) {
  const rs = ms.map((p) => sim.resp.get(p.id));
  const got = rs.filter(Boolean);
  const n = Math.max(1, ms.length);
  const t = {
    key: squad.key,
    members: ms.map((p, i) => ({ id: p.id, acc: rs[i] ? rs[i].acc : null })),
    avg: sum(got.map((r) => r.acc)) / n,
    points: Math.round(sum(got.map((r) => r.pts)) / n),
    answered: got.length,
  };
  if (def.kind === 'choice') {
    t.split = def.options.map((_, i) => got.filter((r) => r.value === i).length);
    t.sub = `${got.filter((r) => r.acc === 1).length}/${ms.length} צדקו`;
  } else if (def.kind === 'poll') {
    t.sub = got.length ? `ממוצע ${Math.round(sum(got.map((r) => r.value)) / got.length)}%` : '';
  } else if (got.length) {
    const best = got.reduce((b, r) => (r.acc > b.acc ? r : b));
    t.sub = `הכי קרוב: ${def.kind === 'number' ? best.value.toLocaleString('en-US') : best.value}`;
  }
  return t;
}

export const PICK_NAME = { best: 'המצטיינים מכל קבוצה', draw: 'הגרלה בכל קבוצה', list: 'מרשימה של המנחה' };
export const maxX = (teams, per, boom) => Math.max(1, Math.min(4, per, Math.floor(finalistsMax(boom) / teams)));

export function readSquadCfg() {
  const teams = clamp(Math.round(Number(urlParam('teams')) || 4), 2, SQUADS_MAX);
  const per = clamp(Math.round(Number(urlParam('per')) || 8), 1, PER_MAX);
  const boom = ['number', 'word', 'mines'].includes(urlParam('boom')) ? urlParam('boom') : 'number';
  const pick = ['best', 'draw', 'list'].includes(urlParam('pick')) ? urlParam('pick') : 'best';
  const x = clamp(Math.round(Number(urlParam('x')) || 1), 1, 4);
  return { teams, per, boom, pick, x };
}

const S = (id, label, dur, extra = {}) => ({ id, label, dur, ...extra });

function buildWorld(cfg) {
  const { teams, per, boom, pick } = cfg;
  const x = Math.min(cfg.x, maxX(teams, per, boom));
  const seed = teams * 1009 + per * 31 + 7;
  const R = mulberry32(seed);
  const list = SQUADS.slice(0, teams).map((s, i) => ({ ...s, i }));
  const tag = list.map((s) => ({ key: s.key, name: s.name, logo: s.logo, color: s.color }));
  // המצטרפים מתחלקים לסירוגין – כך הקבוצות שוות בגודלן
  const players = makePlayers(teams * per).map((p, i) => ({ ...p, squad: tag[i % teams] }));
  const members = list.map((_, t) => players.filter((_, i) => i % teams === t));
  const teamSkill = list.map(() => 0.3 + R() * 0.55);
  const skill = new Map(players.map((p, i) => [p.id, clamp(teamSkill[i % teams] + gaussR(R) * 0.14, 0.05, 0.97)]));
  const sims = QS.map((def, qi) => simQ(def, players, skill, mulberry32(seed + 97 * (qi + 1))));
  const results = sims.map((sim, qi) => list.map((s, t) => teamResult(QS[qi], sim, s, members[t])));
  const cum = [list.map(() => 0)];
  results.forEach((rs, qi) => cum.push(cum[qi].map((v, t) => v + rs[t].points)));
  const ppts = new Map(players.map((p) => [p.id, sum(sims.map((s) => s.resp.get(p.id)?.pts || 0))]));

  // שחקני הגמר מכל קבוצה
  const RP = mulberry32(seed + 501);
  const picks = members.map((ms) => {
    if (pick === 'best') return [...ms].sort((a, b) => ppts.get(b.id) - ppts.get(a.id) || a.id - b.id).slice(0, x).map((p) => p.id);
    return shuffleR(ms, RP).slice(0, x).map((p) => p.id);
  });
  const finalists = picks.flat();
  // הפוגע – מהקבוצה שבמקום השני (שיהיה מעניין: הבונוס יכול להפוך את הטבלה)
  const order = list.map((_, t) => t).sort((a, b) => cum[4][b] - cum[4][a] || a - b);
  const winTeam = order[Math.min(1, order.length - 1)];
  const bm = makeBoom(boom, finalists, picks[winTeam][0], seed + 900);
  const teamOf = new Map(players.map((p, i) => [p.id, i % teams]));
  const bonus = list.map(() => 0);
  bm.gains.forEach((v, id) => { bonus[teamOf.get(id)] += v; });
  const final = cum[4].map((v, t) => v + bonus[t]);

  const ansDur = (sec) => 0.6 + sec + 1.6;
  const steps = [
    S('lobby', 'לובי – מצטרפים ומתחלקים לקבוצות', 10, { scene: 'lobby', view: 'roster', joining: true }),
    S('roster', 'הקבוצות של הערב', 7, { view: 'roster' }),
    S('chapter', 'פרק 1 – כרטיס פתיחה', 5, { chapter: true }),
    S('q1-open', 'שאלה 1 · אמריקאית – מענה', ansDur(QS[0].sec), { q: 0, view: 'answer' }),
    S('q1-rev', 'שאלה 1 – חשיפה: מסלולי הקבוצות', 10, { q: 0, view: 'reveal' }),
    S('q1-table', 'שאלה 1 – טבלת הקבוצות', 7, { q: 0, view: 'table' }),
    S('q2-vote', 'שאלה 2 · סקר – הצבעה', ansDur(QS[1].voteSec), { q: 1, view: 'answer', poll: 'vote' }),
    S('q2-est', 'שאלה 2 · סקר – הערכה', ansDur(QS[1].sec), { q: 1, view: 'answer', poll: 'est' }),
    S('q2-rev', 'שאלה 2 – חשיפה', 10, { q: 1, view: 'reveal' }),
    S('q3-open', 'שאלה 3 · מספר – מענה', ansDur(QS[2].sec), { q: 2, view: 'answer' }),
    S('q3-rev', 'שאלה 3 – חשיפה', 10, { q: 2, view: 'reveal' }),
    S('q4-open', 'שאלה 4 · מילה – מענה', ansDur(QS[3].sec), { q: 3, view: 'answer' }),
    S('q4-rev', 'שאלה 4 – חשיפה', 10, { q: 3, view: 'reveal' }),
    S('q4-table', 'טבלת הקבוצות לפני הגמר', 7, { q: 3, view: 'table' }),
    S('pick', `בחירת שחקני הגמר – ${PICK_NAME[pick]}`, 11.5, { view: 'pick' }),
    S('boom', `הגמר – ${BOOM_NAME[boom]} (${finalists.length} שחקנים)`, bm.liveDur, { scene: 'boom', boom: 'live' }),
    S('boom-hit', boom === 'mines' ? 'סוף השדה – השורדים' : 'הפגיעה!', bm.hitDur, { scene: 'boom', boom: 'hit' }),
    S('end', 'סוף הפרק – הבונוס לקבוצה', 10, { view: 'end' }),
    S('podium', 'סוף הערב – בימת הקבוצות', 14, { view: 'podium' }),
  ];
  return { cfg: { ...cfg, x }, list, tag, players, members, sims, results, cum, ppts, picks, finalists, bm, bonus, final, steps, pcache: new Map() };
}

// השחקנים עם ניקוד הערב (נשמרים לפי מפתח – אותו מערך, כדי שהמסך לא יצויר מחדש סתם)
function playersAt(world, joined, qDone, withBonus) {
  const key = `${joined}:${qDone}:${withBonus ? 1 : 0}`;
  let arr = world.pcache.get(key);
  if (!arr) {
    arr = world.players.slice(0, joined).map((p) => {
      let ev = 0;
      for (let qi = 0; qi < qDone; qi++) ev += world.sims[qi].resp.get(p.id)?.pts || 0;
      if (withBonus) ev += world.bm.gains.get(p.id) || 0;
      return { ...p, status: 'active', online: true, chapter_score: ev, evening_score: ev, chapter_wins: 0 };
    });
    const ev = [...arr].sort((a, b) => b.evening_score - a.evening_score || a.id - b.id);
    ev.forEach((p, i) => { p.rank = i + 1; });
    world.pcache.set(key, arr);
  }
  return { key, arr };
}

function buildSnapshot(world, stepIdx, stepAt, now, { lb, pausedAt }) {
  const step = world.steps[stepIdx];
  const el = now - stepAt;
  const { list, cfg } = world;
  const N = world.players.length;
  const lobby = step.scene === 'lobby';
  const joined = lobby ? Math.min(N, 1 + Math.floor(Math.max(0, el) / Math.max(12, 7600 / N))) : N;
  const tableIdx = world.steps.findIndex((s) => s.id === 'q4-table');
  let qDone = 0;
  if (step.view === 'reveal') qDone = el >= 4200 ? step.q + 1 : step.q;
  else if (step.view === 'table') qDone = step.q + 1;
  else if (step.q != null) qDone = step.q;
  else if (stepIdx > tableIdx) qDone = 4;
  const withBonus = step.view === 'end' || step.view === 'podium';
  const { key: pk, arr: players } = playersAt(world, joined, qDone, withBonus);
  const totals = withBonus ? world.final : world.cum[qDone];
  const perNow = list.map((_, t) => players.filter((p) => p.squad.key === list[t].key).length);
  const squads = {
    list: list.map((s, t) => ({ ...s, total: totals[t], members: perNow[t] })),
    pick: cfg.pick, x: cfg.x,
  };
  const ended = step.view === 'podium';
  const itemNo = step.q != null ? step.q + 1 : step.scene === 'boom' || step.view === 'pick' || withBonus ? 5 : 1;
  const chapter = lobby || step.view === 'roster' ? null : {
    number: 1, title: 'ערב קבוצות', first: true, first_index: 0, status: withBonus ? 'ended' : 'live',
    item_no: itemNo, items: 5, elim: false, elim_left: 0, boom_nos: [5], mines_nos: cfg.boom === 'mines' ? [5] : [], team_nos: [],
    boom_final: true, boom_pick: null, winner_id: null,
  };
  const base = {
    _pk: pk,
    game: {
      id: 'demo-squads', name: 'ערב קבוצות – הדמיה', join_code: '7342', status: ended ? 'ended' : lobby || step.view === 'roster' ? 'draft' : 'live',
      settings: { eliminated_mode: 'out', exact_bonus: 200, boom_bonus: 500, boom_guess_sec: 10, finalists: world.finalists.length, backdrop: urlParam('bg') || '' },
    },
    server_now: now, yemotPhone: '077-2223344', total: 5, time_limit_sec: 10, responses: [], poll: null, elimination: null,
    boom: null, mines: null, teams: null, team: null, showLeaderboard: !!lb, paused: pausedAt ? { at: pausedAt } : null,
    chapter, players, counts: { players: players.length, active: players.length, answered: 0 }, squads, squad: null,
    stage: 'squad', index: itemNo - 1, opened_at: stepAt, question: null, pre: null, intro: null,
  };

  if (step.chapter) return { ...base, stage: 'idle', index: 0 };
  if (step.scene === 'boom') return { ...base, ...world.bm.at(step.boom === 'hit', stepAt, now) };

  const per = cfg.per;
  if (step.view === 'roster') return { ...base, squad: { view: 'roster', joining: !!step.joining, per } };

  const def = step.q != null ? QS[step.q] : null;
  const sim = step.q != null ? world.sims[step.q] : null;
  const head = { no: def?.no, of: QS.length, per };
  if (step.view === 'answer') {
    const est = step.poll === 'est';
    const vote = def.kind === 'poll' && !est;
    const resp = vote ? sim.votes : sim.resp;
    const sec = vote ? def.voteSec : def.sec;
    const startAt = stepAt + 600;
    const t = now - startAt;
    const answered = {};
    const members = {};
    list.forEach((s, i) => {
      const ms = world.members[i];
      members[s.key] = ms.length;
      answered[s.key] = ms.filter((p) => { const r = resp.get(p.id); return r && r.at <= t; }).length;
    });
    const q = { text: def.text };
    if (def.kind === 'choice') q.options = def.options.map(([text]) => ({ text }));
    if (def.kind === 'poll') Object.assign(q, { options: def.options.map((text) => ({ text })), ask: def.ask });
    if (def.kind === 'number') q.unit = def.unit;
    if (def.kind === 'word') Object.assign(q, { length: lettersOf(def.word).length, tiles: sim.tiles });
    const kind = def.kind === 'poll' ? (est ? 'estimate' : 'poll') : def.kind;
    return { ...base, squad: { ...head, view: 'answer', kind, q, answered, members, start_at: startAt, end_at: startAt + sec * 1000 } };
  }
  if (step.view === 'reveal') {
    let q = { text: def.text };
    if (def.kind === 'choice') q.options = def.options.map(([text, percent]) => ({ text, percent }));
    if (def.kind === 'poll') q = { text: def.text, options: def.options.map((text) => ({ text })), percents: sim.percents, ask: def.ask };
    if (def.kind === 'number') Object.assign(q, { answer: def.answer, unit: def.unit });
    if (def.kind === 'word') q.word = def.word;
    return { ...base, squad: { ...head, view: 'reveal', kind: def.kind, q, teams: world.results[step.q] } };
  }
  if (step.view === 'table') {
    const rows = list.map((s, t) => ({ key: s.key, before: world.cum[step.q][t], after: world.cum[step.q + 1][t] }));
    const last = step.q === QS.length - 1;
    return {
      ...base,
      squad: {
        ...head, view: 'table', rows, title: last ? 'לפני הגמר' : `אחרי שאלה ${def.no}`,
        sub: last ? 'עכשיו – נציגי הקבוצות עולים לגמר' : 'הנקודות של כל קבוצה = הממוצע של החברים בה',
      },
    };
  }
  if (step.view === 'pick') {
    const teams = list.map((s, t) => ({
      key: s.key, picked: world.picks[t], scores: cfg.pick === 'best' ? world.picks[t].map((id) => world.ppts.get(id)) : null,
    }));
    return { ...base, squad: { view: 'pick', mode: cfg.pick, x: cfg.x, teams, finalists: world.finalists, start_at: stepAt + 300 } };
  }
  if (step.view === 'end') {
    const rows = list.map((s, t) => ({ key: s.key, before: world.cum[4][t], after: world.final[t] }));
    const ws = world.bm.winners;
    const mines = world.bm.kind === 'mines';
    const hero = ws.length === 1 ? { id: ws[0], label: mines ? 'שרד/ה בשדה המוקשים' : 'פגע/ה בבום', bonus: world.bm.share } : null;
    const sub = ws.length > 1 ? `${ws.length} שורדים – כל אחד מביא ${world.bm.share.toLocaleString('en-US')} לקבוצה שלו`
      : ws.length ? 'הבונוס של הגמר הולך לקבוצה של המנצח/ת' : 'אין שורדים – אין בונוס';
    return { ...base, stage: 'chapter_end', squad: { view: 'end', no: null, of: QS.length, rows, title: null, sub, hero } };
  }
  return { ...base, squad: { view: 'podium' } };
}

// ---- בקר מונע-זמן (משותף להדמיות): snapshot חדש כל 200ms, אותו ממשק כמו useDemo בשביל DemoBar ----
export function useTimeline(world, build) {
  const steps = world.steps;
  const [stepIdx, setStepIdx] = useState(() => {
    const s = urlParam('step');
    const n = Number(s);
    if (n >= 1 && n <= steps.length) return n - 1;
    const i = steps.findIndex((x) => x.id === s);
    return i >= 0 ? i : 0;
  });
  const [stepAt, setStepAt] = useState(() => Date.now() - (Number(urlParam('t')) || 0) * 1000);
  const [play, setPlay] = useState(() => {
    const p = urlParam('play');
    return p != null ? p !== '0' : !urlParam('step');
  });
  const [lb, setLb] = useState(false);
  const [pausedAt, setPausedAt] = useState(null);
  const pausedRef = useRef(null);
  pausedRef.current = pausedAt;
  const now = useCallback(() => pausedRef.current ?? Date.now(), []);
  const paused = pausedAt != null;
  const togglePause = useCallback(() => {
    const at = pausedRef.current;
    if (at == null) { setPausedAt(Date.now()); return; }
    const d = Date.now() - at;
    setStepAt((s) => s + d);
    setPausedAt(null);
  }, []);
  const count = steps.length;
  const go = useCallback((i) => {
    setStepIdx(((i % count) + count) % count);
    setStepAt(Date.now());
    setLb(false);
  }, [count]);
  const idx = Math.min(stepIdx, count - 1);

  const [, tick] = useState(0);
  useEffect(() => {
    if (paused) return undefined;
    const t = setInterval(() => tick((n) => n + 1), 200);
    return () => clearInterval(t);
  }, [paused]);
  useEffect(() => {
    if (!play || paused) return undefined;
    const t = setTimeout(() => go(idx + 1), Math.max(0, stepAt + steps[idx].dur * 1000 - Date.now()));
    return () => clearTimeout(t);
  }, [play, paused, idx, stepAt, go, steps]);

  const snap = build(world, idx, stepAt, now(), { lb, pausedAt });
  const prev = useRef({ key: '', state: null });
  const key = JSON.stringify({ ...snap, players: snap._pk ?? snap.players, server_now: 0 });
  if (key !== prev.current.key) prev.current = { key, state: snap };
  const state = prev.current.state;

  const noop = useCallback(() => {}, []);
  return {
    state, step: steps[idx], stepIdx: idx, steps, go, next: () => go(idx + 1), prev: () => go(idx - 1),
    add: noop, fill: noop, auto: true, setAuto: noop, mode: 'out', setMode: noop, lb, setLb, count: 0, max: 0,
    play, setPlay, paused, togglePause, now, restart: () => setStepAt(Date.now()),
  };
}

// עדכון הכתובת (כדי שרענון / שיתוף ישמרו את הבחירה)
export function writeParams(obj) {
  try {
    const u = new URL(window.location.href);
    Object.entries(obj).forEach(([k, v]) => u.searchParams.set(k, String(v)));
    ['step', 't'].forEach((k) => u.searchParams.delete(k));
    window.history.replaceState(null, '', u);
  } catch { /* בלי כתובת – לא נורא */ }
}

export function useSquadDemo() {
  const [cfg, setCfgState] = useState(readSquadCfg);
  const world = useMemo(() => buildWorld(cfg), [cfg]);
  const demo = useTimeline(world, buildSnapshot);
  const setCfg = useCallback((patch) => {
    setCfgState((c) => {
      const n = { ...c, ...patch };
      n.x = Math.min(n.x, maxX(n.teams, n.per, n.boom));
      writeParams(n);
      return n;
    });
    demo.restart();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return { ...demo, cfg: world.cfg, setCfg };
}

// ---- בוררי ההדמיה (פינה עליונה) ----
const TEAMS_OPT = [2, 3, 4, 5, 6, 8, 10, 12];
const PER_OPT = [1, 2, 3, 5, 8, 12, 20, 30, 40, 60];
export function Sel({ label, value, options, onChange }) {
  return (
    <label>
      {label}
      <select value={value} onChange={(e) => { onChange(e.target.value); e.target.blur(); }}>
        {options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
      </select>
    </label>
  );
}
function SquadControls({ demo }) {
  const { cfg, setCfg } = demo;
  const xs = Array.from({ length: maxX(cfg.teams, cfg.per, cfg.boom) }, (_, i) => i + 1);
  return (
    <div className="sq-ctl">
      <a href="/screen/demos">⌂ כל ההדמיות</a>
      <span className="is-sep" />
      <Sel label="קבוצות" value={cfg.teams} options={TEAMS_OPT.map((n) => [n, n])} onChange={(v) => setCfg({ teams: Number(v) })} />
      <Sel label="בכל קבוצה" value={cfg.per} options={PER_OPT.map((n) => [n, n])} onChange={(v) => setCfg({ per: Number(v) })} />
      <Sel label="סיום הפרק" value={cfg.boom} options={Object.entries(BOOM_NAME)} onChange={(v) => setCfg({ boom: v })} />
      <Sel label="לגמר" value={cfg.pick} options={Object.entries(PICK_NAME)} onChange={(v) => setCfg({ pick: v })} />
      <Sel label="מכל קבוצה" value={cfg.x} options={xs.map((n) => [n, n])} onChange={(v) => setCfg({ x: Number(v) })} />
      <span className="sq-ctl-n">{cfg.teams * cfg.per} שחקנים</span>
    </div>
  );
}

export const SQUAD_SCENARIOS = {
  'demo-squads': { useDemo: useSquadDemo, Overlay: SquadControls },
};
