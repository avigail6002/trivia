import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { boomHeat, numberAccuracy, pointsFor, speedOf } from '../admin/heat.js';
import { guessKeys, scoreKeys, wordBoard } from './demoBooms.js';

// ===== הדמיה: "אש נגד קרח" במסך החי – snapshots מדומים בצורת השרת (docs/SPEC-teams.md B5) =====
// /screen/demo-teams – בלי שרת: לובי עם סימני הקבוצות → "מסך הקבוצות" של המנחה → פרק של שאלות קבוצתיות בלבד:
// הסבר → הגרלת הקבוצות → כרטיס הסבב → סבב מספר חי (פגיעה) → סבב מילה חי (אותיות נשרפות, פגיעה)
// → סבב שנגמר בזמן → הקבוצה המנצחת בערב → סוף הפרק (מאזן הקבוצות) → טבלת הערב.
// הכול נגזר מהזמן (כמו בשרת: start_at / end_at / at), כך שקפיצה לשלב ולשנייה מסוימת נותנת תמיד אותה תמונה.
// פרמטרים בכתובת: ?per=4|12|40 (שחקנים בכל קבוצה, 2–60) · ?step=N (שלב, 1-based) · ?t=SEC (שניות מתחילת השלב)
//                  ?play=0/1 (מעבר אוטומטי בין השלבים) · ?bar=0 (בלי סרגל ההדגמה – לצילומי מסך)

const urlParam = (name) => {
  try { return new URLSearchParams(window.location.search).get(name); } catch { return null; }
};
function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const shuffle = (arr, R) => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};

// ---- השחקנים ----
const FIRST = ['משה', 'יעקב', 'אברהם', 'יצחק', 'שמואל', 'דוד', 'אליהו', 'נחום', 'מנחם', 'חיים', 'יוסף', 'בנימין', 'אהרן', 'שלמה', 'מרדכי',
  'ישראל', 'זאב', 'אריה', 'ברוך', 'צבי', 'שמעון', 'ראובן', 'נפתלי', 'אשר', 'יהודה', 'גד', 'דניאל', 'עזרא', 'נתן', 'אליעזר', 'פנחס', 'יונה',
  'עמרם', 'מאיר', 'שאול', 'ירמיהו', 'עובדיה', 'חנוך', 'אלחנן', 'שמריהו'];
const LAST = ['כהן', 'לוי', 'פרידמן', 'ברגר', 'גולדברג', 'רוזן', 'שפירא', 'קליין', 'וייס', 'אדלר', 'הורוביץ', 'שטרן', 'גרינברג', 'פרלמן',
  'אורבך', 'ליברמן', 'זילבר', 'קרויס', 'מנדל', 'רבינוביץ', 'טננבוים', 'הלפרין', 'ויסמן', 'בלוך', 'אפשטיין', 'גלבר', 'פישר', 'שטיין', 'רוט', 'קנר'];
const ICONS = ['🦁', '📚', '🎻', '🌟', '🍎', '🦅', '🌳', '⛵', '🏔', '🐟', '🕯', '🎺', '🌻', '🐎', '🍇', '🧭'];
const COLORS = ['#F6B042', '#4FB3E8', '#16A085', '#8E44AD', '#F2C14E', '#3D6B4F', '#C0392B', '#2E86C1', '#D35400', '#7D3C98'];
const NO_AV = { url: null, text: null, color: null };
function makePlayers(n) {
  return Array.from({ length: n }, (_, i) => {
    const first = FIRST[i % FIRST.length];
    const last = LAST[(i + Math.floor(i / FIRST.length) * 7) % LAST.length];
    const k = i % 5;
    const avatar = k === 0 || k === 3 ? { url: null, text: ICONS[(i * 5) % ICONS.length], color: COLORS[i % COLORS.length] }
      : k === 1 ? { url: null, text: first, color: COLORS[(i + 3) % COLORS.length] } : NO_AV;
    return { id: i + 1, name: `${first} ${last}`, avatar };
  });
}

// ---- הסבבים (שאלות מהתנ"ך – תשובות ידועות) ----
const ROUNDS = [
  {
    no: 1, qid: 101, type: 'team_number', kind: 'number', sec: 90, points: 100, bonus: 50,
    text: 'בן כמה היה מתושלח כשמת?', ans: 969, range: { min: 1, max: 1000 }, unit: 'שנים',
    hit: { team: 'fire', slot: 1, at: 30000 }, start: 800,
  },
  {
    no: 2, qid: 102, type: 'team_word', kind: 'word', sec: 90, points: 100, bonus: 50,
    text: 'מה נשאר לוחש באש אחרי שהלהבה כבתה?', word: 'גחלת', decoys: 'שרמקנ', burnSec: 13,
    hit: { team: 'ice', slot: 2, at: 46000 }, start: 800,
  },
  {
    no: 3, qid: 103, type: 'team_number', kind: 'number', sec: 90, points: 100, bonus: 50, final: true,
    text: 'כמה אמות היה אורך התיבה של נח?', ans: 300, range: { min: 1, max: 1000 }, unit: 'אמות', minErr: 3,
    plant: { team: 'fire', slot: 0, at: 78000, value: 301 }, start: -66000,
  },
];
const INTRO = {
  team_number: { title: 'אש נגד קרח – מספר', text: 'האולם מתחלק לשתי קבוצות: אש וקרח.\nכל אחד מקיש מספר ושומע אם התקרב – כל קבוצה במילים שלה.\nהקבוצה שפוגעת ראשונה במספר המדויק – לוקחת את הסבב!' },
  team_word: { title: 'אש נגד קרח – מילה', text: 'מנחשים מילה סודית על לוח של 9 אותיות.\nכל אחד מקיש את מספרי האותיות לפי הסדר.\nכל כמה שניות הקבוצה המובילה מעלימה אות מיותרת מהלוח!' },
};

const S = (id, label, dur, extra = {}) => ({ id, label, dur, ...extra });
const STEPS = [
  S('lobby', 'לובי – מצטרפים (עם סימן הקבוצה)', 9, { scene: 'lobby' }),
  S('lobby-teams', 'לובי – המנחה מציגה את הקבוצות במסך', 9, { scene: 'lobby' }),
  S('chapter', 'פרק 1 – כרטיס פתיחה (שאלות קבוצתיות בלבד)', 5),
  S('r1-intro', 'סבב 1 – הסבר: מספר קבוצתי', 6, { r: 0, stage: 'intro', pre: { sec: 6, next: 'teams' } }),
  S('r1-teams', 'סבב 1 – 🎲 הגרלת הקבוצות', 10, { r: 0, stage: 'teams', pre: { sec: 10, next: 'show' } }),
  S('r1-show', 'סבב 1 – כרטיס הסבב', 7, { r: 0, stage: 'show', pre: { sec: 7, next: 'team' } }),
  S('r1-play', 'סבב 1 – הסבב החי (מספר) עד הפגיעה', 30.8, { r: 0, stage: 'team' }),
  S('r1-end', 'סבב 1 – פגיעה! ותוצאת הסבב', 10, { r: 0, stage: 'team_end' }),
  S('r2-intro', 'סבב 2 – הסבר: מילה קבוצתית', 6, { r: 1, stage: 'intro', pre: { sec: 6, next: 'show' } }),
  S('r2-show', 'סבב 2 – כרטיס הסבב (מילה)', 7, { r: 1, stage: 'show', pre: { sec: 7, next: 'team' } }),
  S('r2-play', 'סבב 2 – הסבב החי (מילה, אותיות נשרפות)', 46.8, { r: 1, stage: 'team' }),
  S('r2-end', 'סבב 2 – פגיעה! ותוצאת הסבב', 10, { r: 1, stage: 'team_end' }),
  S('r3-show', 'סבב 3 – כרטיס הסבב', 7, { r: 2, stage: 'show', pre: { sec: 7, next: 'team' } }),
  S('r3-play', 'סבב 3 – 24 השניות האחרונות, בלי פגיעה', 24.3, { r: 2, stage: 'team' }),
  S('r3-end', 'סבב 3 – נגמר הזמן → הקבוצה המנצחת בערב', 16, { r: 2, stage: 'team_end' }),
  S('chapter-end', 'סוף הפרק – מאזן הקבוצות (אין מנצח אישי)', 12, { stage: 'chapter_end' }),
  S('board', 'טבלת הערב (עם סימני הקבוצות)', 7, { stage: 'chapter_end', lb: true }),
];
const DRAW_STEP = STEPS.findIndex((s) => s.id === 'r1-teams');

// ---- אותיות (כמו services/teams.js) ----
const FINAL_TO_BASE = { 'ם': 'מ', 'ן': 'נ', 'ץ': 'צ', 'ף': 'פ', 'ך': 'כ' };
const BASE_TO_FINAL = { 'מ': 'ם', 'נ': 'ן', 'צ': 'ץ', 'פ': 'ף', 'כ': 'ך' };
const lettersOf = (w) => [...String(w || '')].filter((c) => /^[א-ת]$/.test(c)).map((c) => FINAL_TO_BASE[c] || c);
const withFinal = (ls) => ls.map((l, i) => (i === ls.length - 1 && BASE_TO_FINAL[l]) || l).join('');
function buildTiles(word, decoys, R) {
  const letters = lettersOf(word);
  const uniq = [...new Set(letters)];
  const extra = [...new Set(lettersOf(decoys))].filter((l) => !uniq.includes(l)).slice(0, 9 - uniq.length);
  const tiles = shuffle([...uniq, ...extra], R);
  return { tiles, ans: letters.map((l) => tiles.indexOf(l)), decoy: tiles.map((_, i) => i).filter((i) => !uniq.includes(tiles[i])) };
}
function wordHeat(g, ans) {
  let exact = 0;
  const left = {};
  const rest = [];
  ans.forEach((a, i) => { if (g[i] === a) exact++; else { left[a] = (left[a] || 0) + 1; rest.push(g[i]); } });
  let mis = 0;
  for (const x of rest) if (left[x] > 0) { mis++; left[x]--; }
  return (exact + 0.5 * mis) / ans.length;
}

// ---- סימולציה של סבב: כל הניחושים, העלמות האותיות והתוצאה – בזמנים יחסיים (ms מתחילת הסבב) ----
function simRound(def, members, seed) {
  const R = mulberry32(seed);
  const endMs = def.sec * 1000;
  const stopMs = def.hit ? def.hit.at : endMs;
  const word = def.kind === 'word';
  const board = word ? buildTiles(def.word, def.decoys, R) : null;
  const L = word ? board.ans.length : 0;
  const all = [...members.fire, ...members.ice];
  const teamOf = new Map(all.map((p) => [p.id, members.fire.includes(p) ? 'fire' : 'ice']));
  // לוח זמנים: כל שחקן מנחש כל 5.2–8.6 שניות
  const plan = [];
  for (const p of all) {
    let t = 1500 + R() * 5200;
    while (t < stopMs - 200) { plan.push({ pid: p.id, t: Math.round(t) }); t += 5200 + R() * 3400; }
  }
  const special = [];
  if (def.hit) special.push({ pid: members[def.hit.team][def.hit.slot % members[def.hit.team].length].id, t: def.hit.at, exact: true });
  if (def.plant) special.push({ pid: members[def.plant.team][def.plant.slot % members[def.plant.team].length].id, t: def.plant.at, value: def.plant.value });
  const burnsAt = [];
  if (word && def.burnSec > 0) for (let t = def.burnSec * 1000; t < Math.min(stopMs, endMs); t += def.burnSec * 1000) burnsAt.push(t);
  const timeline = [...plan, ...special, ...burnsAt.map((t) => ({ burn: true, t }))].sort((a, b) => a.t - b.t || (a.burn ? -1 : 1));

  const evs = [];
  const burns = [];
  const removed = new Set();
  const last = {};
  const best = { fire: null, ice: null };
  let seq = 0;
  const skill = new Map(all.map((p) => [p.id, 0.55 + R() * 0.4]));
  for (const x of timeline) {
    if (x.burn) {
      const left = board.decoy.filter((i) => !removed.has(i));
      if (!left.length) continue;
      const f = best.fire?.heat ?? -1;
      const i = best.ice?.heat ?? -1;
      const by = f > i ? 'fire' : i > f ? 'ice' : R() < 0.5 ? 'fire' : 'ice';
      const tile = left[Math.floor(R() * left.length)];
      removed.add(tile);
      burns.push({ tile, by, at: x.t });
      continue;
    }
    const team = teamOf.get(x.pid);
    const prev = last[x.pid];
    let g;
    if (!word) {
      const { min, max } = def.range;
      if (x.exact) g = def.ans;
      else if (x.value != null) g = x.value;
      else {
        const d0 = prev ? prev.g - def.ans : (min + R() * (max - min)) - def.ans;
        // כל ניחוש מתקרב (לפעמים מעבר לצד השני, לפעמים מתרחק)
        const k = prev ? (R() < 0.12 ? 1.3 + R() * 0.6 : 0.45 + R() * 0.5 * skill.get(x.pid)) : 1;
        g = Math.round(def.ans + d0 * k * (prev && R() < 0.2 ? -1 : 1));
        g = Math.max(min, Math.min(max, g));
        const minErr = def.minErr || 1;
        if (Math.abs(g - def.ans) < minErr) g = def.ans + (g >= def.ans ? minErr : -minErr);
      }
    } else {
      const avail = board.tiles.map((_, i) => i).filter((i) => !removed.has(i));
      if (x.exact) g = [...board.ans];
      else {
        const p = Math.min(0.85, 0.12 + 0.75 * (x.t / endMs) * skill.get(x.pid) * 1.3);
        g = board.ans.map((a) => (R() < p ? a : avail[Math.floor(R() * avail.length)]));
        if (g.every((v, i) => v === board.ans[i])) {
          const j = Math.floor(R() * L);
          const wrong = avail.filter((v) => v !== board.ans[j]);
          g[j] = wrong[Math.floor(R() * wrong.length)] ?? g[j];
        }
      }
    }
    const exact = !!x.exact;
    const heat = exact ? 1 : word ? wordHeat(g, board.ans) : boomHeat(g, def.ans);
    let trend = null;
    if (prev) {
      if (word) trend = heat > prev.heat + 1e-9 ? 'warmer' : heat < prev.heat - 1e-9 ? 'colder' : 'same';
      else {
        const a = Math.abs(prev.g - def.ans);
        const b = Math.abs(g - def.ans);
        trend = b < a ? 'warmer' : b > a ? 'colder' : 'same';
      }
    }
    seq += 1;
    const text = word ? withFinal(g.map((i) => board.tiles[i])) : String(g);
    last[x.pid] = { g, heat };
    evs.push({ pid: x.pid, team, heat, trend, exact, seq, at: x.t, text });
    if (!best[team] || heat > best[team].heat + 1e-9) best[team] = { heat, pid: x.pid, at: x.t, text };
  }
  // התוצאה: פגיעה – מיד; נגמר הזמן – הניחוש הכי קרוב (שוויון – מי שהגיעה אליו קודם)
  let result;
  if (def.hit) {
    const e = evs.find((v) => v.exact);
    result = { team: e.team, pid: e.pid, timeout: false, heat: 1, value: e.text, at: e.at };
  } else {
    const f = best.fire;
    const i = best.ice;
    const team = !f && !i ? null : !i ? 'fire' : !f ? 'ice' : Math.abs(f.heat - i.heat) > 1e-9 ? (f.heat > i.heat ? 'fire' : 'ice') : (f.at <= i.at ? 'fire' : 'ice');
    const b = team ? best[team] : null;
    result = { team, pid: b?.pid ?? null, timeout: true, heat: b?.heat ?? 0, value: b?.text ?? '', at: endMs };
  }
  const guessedIn = { fire: new Set(), ice: new Set() };
  evs.forEach((e) => guessedIn[e.team].add(e.pid));
  return { def, board, evs, burns, result, stopMs: def.hit ? def.hit.at : endMs, endMs, guessedIn };
}

// מצב הסבב לשרת בזמן יחסי el (ms מתחילת הסבב): בדיוק השדות של state.team (B5)
function teamAt(sim, members, startAt, el, { decided, final }) {
  const { def, board } = sim;
  const word = def.kind === 'word';
  const upto = decided ? Infinity : el;
  const evs = sim.evs.filter((e) => e.at <= upto && (decided || !e.exact));
  const last = {};
  const best = { fire: null, ice: null };
  for (const e of evs) {
    last[e.pid] = { heat: e.heat, trend: e.trend, exact: e.exact, at: startAt + e.at };
    if (!best[e.team] || e.heat > best[e.team].heat + 1e-9) best[e.team] = { heat: e.heat, pid: e.pid, at: startAt + e.at };
  }
  const removed = {};
  sim.burns.filter((b) => b.at <= upto).forEach((b) => { removed[b.tile] = { by: b.by, at: startAt + b.at }; });
  const nextBurn = word && !decided ? sim.burns.find((b) => b.at > el) : null;
  const res = sim.result;
  const out = {
    kind: def.kind, question_id: def.qid, index: def.no - 1, sec: def.sec, points: def.points, bonus: def.bonus, final: !!def.final,
    start_at: startAt, end_at: startAt + sim.endMs,
    players: [...members.fire, ...members.ice].map((p) => p.id),
    last,
    log: evs.slice(-12).map((e) => ({ pid: e.pid, team: e.team, heat: e.heat, trend: e.trend, exact: e.exact, seq: e.seq, at: startAt + e.at })),
    guesses: evs.length, guessed: Object.keys(last).length, best,
    result: decided ? { ...res, at: startAt + res.at, points: res.team ? def.points : 0, bonus: res.team && !res.timeout ? def.bonus : 0 } : null,
  };
  if (word) {
    Object.assign(out, {
      length: board.ans.length, tiles: board.tiles, burn_sec: def.burnSec, removed,
      next_burn_at: nextBurn ? startAt + nextBurn.at : null,
    });
    if (decided) Object.assign(out, { word: def.word, ans: board.ans });
  } else {
    Object.assign(out, { digits: String(def.ans).length, range: def.range, unit: def.unit });
    if (decided) out.answer = def.ans;
  }
  return out;
}

// "העולם" של ההדמיה לכל גודל קבוצה: השחקנים, החלוקה לפני ההגרלה ואחריה, והסבבים
function buildWorld(per) {
  const players = makePlayers(per * 2);
  const join = new Map(players.map((p, i) => [p.id, i % 2 === 0 ? 'fire' : 'ice']));   // לסירוגין לפי סדר ההצטרפות
  const R = mulberry32(per * 7919 + 17);
  const mixed = shuffle(players.map((p) => p.id), R);
  const drawn = new Map(mixed.map((id, i) => [id, i % 2 === 0 ? 'fire' : 'ice']));   // ההגרלה: חלוקה שווה
  const members = { fire: players.filter((p) => drawn.get(p.id) === 'fire'), ice: players.filter((p) => drawn.get(p.id) === 'ice') };
  const sims = ROUNDS.map((def, i) => simRound(def, members, per * 101 + i * 13 + 5));
  // ניקוד הערב אחרי כל סבב: נקודות לכל מי שניחש בקבוצה המנצחת + בונוס לפוגע
  const after = [];
  const acc = new Map(players.map((p) => [p.id, 0]));
  sims.forEach((s) => {
    const r = s.result;
    if (r.team) {
      s.guessedIn[r.team].forEach((id) => acc.set(id, acc.get(id) + s.def.points));
      if (!r.timeout && r.pid != null) acc.set(r.pid, acc.get(r.pid) + s.def.bonus);
    }
    after.push(new Map(acc));
  });
  return { players, join, drawn, members, sims, after };
}

function buildSnapshot(world, stepIdx, stepAt, now, { lb, pausedAt }) {
  const step = STEPS[stepIdx];
  const el = now - stepAt;
  const N = world.players.length;
  const lobby = step.scene === 'lobby';
  const joined = step.id === 'lobby' ? Math.min(N, 2 + Math.floor(Math.max(0, el) / Math.max(60, 7000 / N))) : N;
  const drawnNow = stepIdx >= DRAW_STEP;
  // סבבים שכבר הוכרעו (לפני השלב הנוכחי, או הנוכחי – משלב התוצאה)
  const decidedUpTo = (() => {
    if (step.r == null) return step.stage === 'chapter_end' ? ROUNDS.length : 0;
    return step.stage === 'team_end' ? step.r + 1 : step.r;
  })();
  const scores = decidedUpTo > 0 ? world.after[decidedUpTo - 1] : null;
  const players = world.players.slice(0, joined).map((p) => ({
    ...p, status: 'active', online: true, chapter_score: 0, chapter_wins: 0,
    evening_score: scores ? scores.get(p.id) : 0,
    team: (drawnNow ? world.drawn : world.join).get(p.id),
  }));
  const ev = [...players].sort((a, b) => b.evening_score - a.evening_score || a.id - b.id);
  players.forEach((p) => { p.rank = ev.indexOf(p) + 1; });

  const rounds = world.sims.slice(0, decidedUpTo).map((s) => ({
    index: s.def.no - 1, question_id: s.def.qid, type: s.def.type, team: s.result.team, pid: s.result.pid, timeout: s.result.timeout,
  }));
  const score = { fire: rounds.filter((r) => r.team === 'fire').length, ice: rounds.filter((r) => r.team === 'ice').length };
  const counts = { fire: players.filter((p) => p.team === 'fire').length, ice: players.filter((p) => p.team === 'ice').length, none: 0 };
  const teams = {
    mode: drawnNow ? 'draw' : 'auto', who: 'all', counts, score, rounds, total: ROUNDS.length, played: rounds.length,
    show: step.id === 'lobby-teams', drawn_at: drawnNow ? stepAt - (stepIdx === DRAW_STEP ? 0 : 60000) : null, waiting: [],
  };
  const r = step.r != null ? ROUNDS[step.r] : null;
  const itemNo = r ? r.no : step.stage === 'chapter_end' ? ROUNDS.length : 1;
  const chapter = lobby ? null : {
    number: 1, title: 'אש נגד קרח', first: true, first_index: 0, status: step.stage === 'chapter_end' ? 'ended' : 'live',
    item_no: itemNo, items: ROUNDS.length, elim: false, elim_left: 0, boom_nos: [], team_nos: ROUNDS.map((x) => x.no),
    team_only: true, winner_id: null,
  };
  const base = {
    game: {
      id: 'demo-teams', name: 'ערב אש נגד קרח – הדמיה', join_code: '5170', status: lobby ? 'draft' : 'live',
      settings: { eliminated_mode: 'out', exact_bonus: 200, boom_bonus: 500, team_mode: teams.mode, team_who: 'all' },
    },
    server_now: now, yemotPhone: '077-2223344', total: ROUNDS.length, time_limit_sec: 90, responses: [], poll: null, elimination: null, boom: null,
    showLeaderboard: !!(step.lb || lb), paused: pausedAt ? { at: pausedAt } : null,
    chapter, players, counts: { players: players.length, active: players.length, answered: 0 }, teams, team: null,
    stage: 'idle', index: r ? r.no - 1 : 0, opened_at: null, question: null, pre: null, intro: null,
  };
  if (!r) return { ...base, stage: step.stage || 'idle', index: step.stage === 'chapter_end' ? ROUNDS.length - 1 : 0 };

  const sim = world.sims[step.r];
  const question = { id: r.qid, number: r.no, type: r.type, text: r.text, category: 'תנ"ך', options: [], answer_value: null };
  const pre = step.pre ? { sec: step.pre.sec, card_ms: 0, ends_at: stepAt + step.pre.sec * 1000, next: step.pre.next, answers_at: null, warning: null } : null;
  const snap = { ...base, stage: step.stage, question, pre, opened_at: stepAt };
  if (step.stage === 'intro') return { ...snap, intro: { type: r.type, ...INTRO[r.type] } };
  // לפני הסבב: הנתונים הקבועים בלבד (בלי זמנים, בלי לוח אותיות)
  if (step.stage === 'teams' || step.stage === 'show') {
    const t = teamAt(sim, world.members, null, -1, { decided: false });
    Object.assign(t, { start_at: null, end_at: null, last: {}, log: [], guesses: 0, guessed: 0, best: { fire: null, ice: null } });
    if (t.kind === 'word') Object.assign(t, { tiles: null, removed: {}, next_burn_at: null });
    return { ...snap, team: t };
  }
  if (step.stage === 'team') {
    const startAt = stepAt + r.start;
    return { ...snap, team: teamAt(sim, world.members, startAt, now - startAt, { decided: false }) };
  }
  // team_end: ההכרעה 200ms אחרי תחילת השלב
  const startAt = stepAt + 200 - sim.result.at;
  return { ...snap, team: teamAt(sim, world.members, startAt, now - startAt, { decided: true }) };
}

// בקר ההדמיה (אותו ממשק כמו useDemo ב-demo.js, בשביל DemoBar) – מונע זמן: snapshot חדש כל 200ms
export function useTeamDemo() {
  const [per, setPer] = useState(() => Math.max(2, Math.min(60, Math.round(Number(urlParam('per')) || 4))));
  const [stepIdx, setStepIdx] = useState(() => {
    const s = Number(urlParam('step'));
    return s >= 1 && s <= STEPS.length ? s - 1 : 0;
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
  const go = useCallback((i) => {
    setStepIdx(((i % STEPS.length) + STEPS.length) % STEPS.length);
    setStepAt(Date.now());
    setLb(false);
  }, []);

  const [, tick] = useState(0);
  useEffect(() => {
    if (paused) return undefined;
    const t = setInterval(() => tick((n) => n + 1), 200);
    return () => clearInterval(t);
  }, [paused]);
  // ריצה עצמית: כל שלב לפי האורך שלו (בסוף – מתחילים מחדש)
  useEffect(() => {
    if (!play || paused) return undefined;
    const t = setTimeout(() => go(stepIdx + 1), Math.max(0, stepAt + STEPS[stepIdx].dur * 1000 - Date.now()));
    return () => clearTimeout(t);
  }, [play, paused, stepIdx, stepAt, go]);

  const world = useMemo(() => buildWorld(per), [per]);
  const snap = buildSnapshot(world, stepIdx, stepAt, now(), { lb, pausedAt });
  // אותו snapshot (חוץ מ-server_now) – אותו אובייקט, כדי שהמסך לא יצויר מחדש סתם
  const prev = useRef({ key: '', state: null });
  const key = JSON.stringify({ ...snap, server_now: 0 });
  if (key !== prev.current.key) prev.current = { key, state: snap };
  const state = prev.current.state;

  const noop = useCallback(() => {}, []);
  return {
    state, step: STEPS[stepIdx], stepIdx, steps: STEPS, go, next: () => go(stepIdx + 1), prev: () => go(stepIdx - 1),
    add: noop, fill: noop, auto: true, setAuto: noop, mode: 'out', setMode: noop, lb, setLb, count: 0, max: 0,
    play, setPlay, paused, togglePause, now, restart: () => setStepAt(Date.now()), per, setPer,
  };
}

// בורר גודל הקבוצה (פינה עליונה) – 4 / 12 / 40 שחקנים בכל קבוצה
const PER_OPTIONS = [2, 4, 8, 12, 20, 40, 60];
function PerPicker({ demo }) {
  return (
    <div className="sx-demo-per" style={{
      position: 'absolute', zIndex: 100, top: '.4rem', left: '50%', translate: '-50% 0', display: 'flex', gap: '.3rem', alignItems: 'center',
      padding: '.2rem .5rem', borderRadius: '1rem', background: 'rgba(8,13,24,.85)', border: '1px solid rgba(184,149,90,.6)',
      fontSize: 'max(11px, .8rem)', color: '#F2E6C9', opacity: 0.45,
    }}
    >
      <span>בכל קבוצה:</span>
      {PER_OPTIONS.map((n) => (
        <button
          key={n} type="button" onClick={(e) => { e.currentTarget.blur(); demo.setPer(n); }}
          style={{ font: 'inherit', padding: '0 .45rem', borderRadius: '.6rem', cursor: 'pointer', border: '1px solid rgba(184,149,90,.6)', background: demo.per === n ? '#B8955A' : 'transparent', color: demo.per === n ? '#0B1020' : 'inherit' }}
        >{n}</button>
      ))}
    </div>
  );
}

// ===== ניחוש קבוצתי – ניחוש אחד לשחקן (docs/SPEC-modes.md §6) – גם להדמיית "שאלה אחת – שלושה אופנים" =====
// כל שחקן מנחש פעם אחת: הדיוק (מספר – כמו בניחוש האישי; מילה – הדמיון) → נקודות (דיוק + מהירות).
// ציון הקבוצה = ממוצע הנקודות של כל החברים בה (מי שלא ניחש – 0). המנצחת – הממוצע הגבוה; שוויון – תיקו.
// def: { kind, qid, no, sec, ans (מספר) | word, decoys, code (מילה), board (לא חובה), guessBy (ms), skip: [pid] (לא מנחשים), final }
const gauss = (R) => Math.sqrt(-2 * Math.log(R() + 1e-9)) * Math.cos(2 * Math.PI * R());
export function simSingle(def, members, seed) {
  const R = mulberry32(seed);
  const word = def.kind === 'word';
  const board = word ? def.board || wordBoard(def.word, def.decoys, R, def.code) : null;
  const skip = new Set(def.skip || []);
  const guesses = [];
  [...members.fire, ...members.ice].forEach((p, i) => {
    if (skip.has(p.id)) return;
    const sk = 0.35 + R() * 0.6;
    const at = Math.round(1800 + R() * Math.max(1000, (def.guessBy || 20000) - 1800));
    if (word) guesses.push([p.id, i === 1 ? [...board.ans] : guessKeys(board, sk, R), at]);
    else {
      let g = i === 2 ? def.ans : Math.max(0, Math.round(def.ans * (1 + gauss(R) * (1.05 - sk) * 0.3)));
      if (i !== 2 && g === def.ans) g += 1;
      guesses.push([p.id, g, at]);
    }
  });
  return singleFrom({ ...def, board }, members, guesses);
}

// אותו דבר מרשימת ניחושים קבועה: [[pid, ניחוש (מספר / אינדקסי המקשים), ms מתחילת הסבב]] – לקטעים המתוזמנים (tour.js)
export function singleFrom(def, members, guesses) {
  const word = def.kind === 'word';
  const board = word ? def.board || wordBoard(def.word, def.decoys, mulberry32(7), def.code) : null;
  const all = [...members.fire, ...members.ice];
  const teamOf = new Map(all.map((p) => [p.id, members.fire.includes(p) ? 'fire' : 'ice']));
  const evs = guesses.map(([pid, g, at]) => {
    let acc; let text; let marks; let exact; let value;
    if (word) {
      const s = scoreKeys(g, board, def.word);
      ({ text, marks, exact } = s);
      acc = s.score;
      value = Number(s.digits);
    } else {
      acc = numberAccuracy({ answer_value: def.ans, scale: 'percent' }, g) ?? 0;
      exact = g === def.ans;
      text = String(g);
      value = g;
    }
    const pts = Math.round(pointsFor(acc, speedOf(at, def.sec), 200));
    return { pid, team: teamOf.get(pid), at, acc, pts, text, marks, exact, value };
  });
  evs.sort((a, b) => a.at - b.at);
  evs.forEach((e, i) => { e.seq = i + 1; });
  const allIn = evs.length === all.length;
  const endAt = allIn ? evs[evs.length - 1].at + (def.settle ?? 1500) : def.sec * 1000;
  const teams = {};
  ['fire', 'ice'].forEach((t) => {
    const ids = members[t].map((p) => p.id);
    const done = evs.filter((e) => e.team === t);
    teams[t] = { avg: done.reduce((a, e) => a + e.pts, 0) / Math.max(1, ids.length), size: ids.length, guessed: done.length };
  });
  const d = teams.fire.avg - teams.ice.avg;
  const team = Math.abs(d) < 1e-9 ? null : d > 0 ? 'fire' : 'ice';
  const result = { single: true, teams, team, timeout: !allIn, at: endAt, pid: null, heat: Math.max(0, ...evs.map((e) => e.acc)), value: '' };
  return { def, board, evs, endAt, result, teamOf };
}

// state.team של סבב "ניחוש אחד" בזמן el (ms מתחילת הסבב) – בדיוק כמו teamSnap בשרת (לא למנחה):
// בזמן הסבב – רק מי ניחש (answered / sizes), בלי חום ובלי טקסט; בסיום – לכל שחקן heat, pts, text (+ marks) ו-result.teams
export function singleAt(sim, members, startAt, el, { decided = false, before = false } = {}) {
  const { def, board } = sim;
  const word = def.kind === 'word';
  const evs = before ? [] : sim.evs.filter((e) => decided || e.at <= el);
  const last = {};
  evs.forEach((e) => {
    last[e.pid] = decided
      ? { heat: e.acc, trend: null, exact: e.exact, at: startAt + e.at, team: e.team, n: 1, value: e.text, pts: e.pts, text: e.text, ...(e.marks ? { marks: e.marks } : {}) }
      : { team: e.team, at: startAt + e.at, n: 1 };
  });
  const ids = [...members.fire, ...members.ice].map((p) => p.id);
  const per = (fn) => ({ fire: fn('fire'), ice: fn('ice') });
  const best = (t) => {
    const b = evs.filter((e) => e.team === t).reduce((x, e) => (!x || e.acc > x.acc ? e : x), null);
    return b ? { heat: b.acc, pid: b.pid, at: startAt + b.at, value: b.text } : null;
  };
  const out = {
    kind: word ? 'word' : 'number', single: true, question_id: def.qid, index: def.no - 1, sec: def.sec, points: null, bonus: null, final: !!def.final,
    start_at: before ? null : startAt, end_at: before ? null : startAt + def.sec * 1000,
    players: ids, last,
    log: evs.slice(-12).map((e) => (decided ? { pid: e.pid, team: e.team, heat: e.acc, trend: null, exact: e.exact, seq: e.seq, at: startAt + e.at, value: e.text }
      : { pid: e.pid, team: e.team, seq: e.seq, at: startAt + e.at })),
    guesses: evs.length, guessed: evs.length,
    best: decided ? { fire: best('fire'), ice: best('ice') } : { fire: null, ice: null },
    result: decided ? { ...sim.result, at: startAt + sim.result.at } : null,
    sizes: per((t) => members[t].length),
    answered: per((t) => evs.filter((e) => e.team === t).length),
    roster: Object.fromEntries(ids.map((id) => [id, sim.teamOf.get(id)])),
  };
  if (word) {
    Object.assign(out, {
      length: board.length, tiles: before ? null : board.tiles, latin: board.latin, burn_sec: 0, removed: {}, next_burn_at: null,
      word: decided ? def.word : null, ans: decided ? board.ans : null, code: null,
    });
  } else {
    Object.assign(out, {
      digits: String(Math.abs(Math.trunc(def.ans))).length, range: def.range || null, unit: def.unit || '', answer: decided ? def.ans : null,
    });
  }
  return out;
}

export const TEAM_SCENARIOS = {
  'demo-teams': { useDemo: useTeamDemo, Overlay: PerPicker },
};
