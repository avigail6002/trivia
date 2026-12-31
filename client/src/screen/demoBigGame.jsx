import { useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';
import Loading from '../components/Loading.jsx';
import ScreenStage from './ScreenStage.jsx';
import { useLeft } from './hooks.js';
import { normalizeSnapshot } from './normalize.js';
import { sound } from './sound.js';
import { QS, makeBoom, makePlayers, simQ, teamResult, useTimeline } from './demoSquads.jsx';
import { gaussR, mulberry32 } from './demoBooms.js';

// ===== הדמיה של משחק מורחב (/screen/big-<מספר>) – הקבוצות, השחקנים והשאלות האמיתיים, תשובות מדומות =====
// אותם מסכים ואותו בקר זמן כמו /screen/demo-squads. דבר לא נשמר ולא נשלח לטלפונים
const S = (id, label, dur, extra = {}) => ({ id, label, dur, ...extra });
const ansDur = (sec) => 0.6 + sec + 2.9;

// פריט במשחק → שאלה להדמיה: { kind, ... }, או null אם חסרה בה תשובה
function defOf(it, R, data) {
  const q = it.question;
  const sec = Math.max(5, Math.min(60, q.time_limit_sec || 15));
  const base = { text: q.text, sec, own: true, exact: data.exact_bonus, raw: q, flow: it.flow };
  const boom = it.type === 'boom' || it.mode === 'boom';
  if (it.type === 'mines') {
    const safe = q.options.filter((o) => o.ok).map((o) => o.text);
    const mines = q.options.filter((o) => !o.ok).map((o) => [o.text, o.why]);
    return safe.length && mines.length && q.options.length >= 9 ? { ...base, boom: 'mines', deck: { text: q.text, safe, mines } } : null;
  }
  if (it.type === 'choice') {
    const options = q.options.map((o) => [o.text || '', o.percent ?? 0]);
    return options.length > 1 && options.some((o) => o[1] > 0) ? { ...base, kind: 'choice', options } : null;
  }
  if (it.type === 'poll') {
    const options = q.options.map((o) => o.text);
    return options.length > 1 ? { ...base, kind: 'poll', voteSec: sec, options, weights: options.map(() => 10 + Math.round(R() * 40)), ask: q.ask_option || 1 } : null;
  }
  if (it.type === 'word') return q.word ? { ...base, ...(boom ? { boom: 'word' } : { kind: 'word' }), word: q.word, decoys: q.decoys || '', code: q.code || '' } : null;
  const n = it.type === 'boom' ? q.target ?? 100 + Math.floor(R() * 900) : q.answer_value;
  if (n == null) return null;
  return boom ? { ...base, boom: 'number', target: n, unit: q.unit } : { ...base, kind: 'number', answer: n, unit: q.unit };
}

const PRE_NAME = { intro: 'הסבר', media: 'המדיה', show: 'הצגת השאלה', options: 'האפשרויות' };
// מה שבא לפני המענה, בזמנים שהמשחק ירוץ בהם (שלב שמחכה למנחה – 10 שניות)
function preSteps(def, s) {
  const list = def.flow?.steps || [];
  list.forEach((x, i) => s(x.stage, PRE_NAME[x.stage], (x.card_ms || 0) / 1000 + (x.sec || 10), { pre: { ...x, next: list[i + 1]?.stage || (def.boom ? 'boom' : 'open') }, q: { def } }));
}
const TYPE = (def) => (def.boom === 'mines' ? 'mines' : def.boom ? 'boom' : def.kind);
const questionOf = (def, no, over) => ({
  id: `q${no}`, number: no, type: TYPE(def), text: def.text, category: '', unit: def.unit || '', ask_option: def.ask,
  options: def.boom ? [] : (def.raw?.options || def.options || []).map((o, i) => ({ n: i + 1, text: Array.isArray(o) ? o[0] : o.text ?? o, percent: null, media: o.media || null })),
  media: def.flow?.media.with || null, board: null, ...over,
});

// הרשומים, וכמה שחקנים יש בהדמיה: מי שעוד בלי קבוצה וכל מי שחסר עד n – לקבוצה הקטנה ביותר, עם שם לדוגמה
const registered = (data) => data.free.length + data.groups.reduce((a, g) => a + g.players.length, 0);
function peopleOf(data, n) {
  const teams = data.groups.map((g) => g.players.map((name) => ({ name, avatar: NO_ICON })));
  const names = makePlayers(n);
  const rest = [...data.free.map((name) => ({ name, avatar: NO_ICON })), ...names.slice(Math.min(n, registered(data))).map((p) => ({ ...p, avatar: NO_ICON }))];
  const size = (t) => t.length;
  rest.forEach((p) => teams.reduce((a, b) => (size(b) < size(a) ? b : a)).push(p));
  return teams;
}
const NO_ICON = { url: null, text: null, color: null };

export function buildGame(data, count) {
  const seed = data.id * 1009 + 7;
  const R = mulberry32(seed);
  const list = data.groups.map((g, i) => ({ key: g.key, name: g.name, logo: g.logo, file: g.file, color: g.color, own: true, i }));
  let id = 0;
  const members = peopleOf(data, count).map((people, i) => people.map((p) => ({ ...p, id: (id += 1), t: i, squad: list[i] })));
  // בלובי מצטרפים לסירוגין מכל הקבוצות
  const players = [];
  for (let k = 0; k < Math.max(...members.map((ms) => ms.length)); k++) members.forEach((ms) => { if (ms[k]) players.push(ms[k]); });
  const skillOf = list.map(() => 0.4 + R() * 0.4);
  const skill = new Map(players.map((p) => [p.id, Math.max(0.05, Math.min(0.97, skillOf[p.t] + gaussR(R) * 0.14))]));

  const all = data.items.map((it) => ({ chapter: it.chapter, def: defOf(it, R, data) }));
  const real = all.filter((x) => x.def);
  const items = real.length ? real : QS.map((def) => ({ chapter: 1, def })).concat({ chapter: 1, def: { boom: 'number', text: 'כמה שנים חי מתושלח?', target: 969 } });
  const cum = [list.map(() => 0)];               // הניקוד של הקבוצות אחרי כל פריט
  const pts = [new Map(players.map((p) => [p.id, 0]))];   // ושל כל שחקן
  const steps = [
    S('lobby', 'השחקנים מצטרפים', 10, { view: 'roster', scene: 'lobby', c: 0 }),
    S('roster', 'הקבוצות', 7, { view: 'roster', c: 0 }),
  ];
  let chapter = null;
  let info = null;
  const used = new Set();   // מי שכבר היה בבום
  items.forEach((x, n) => {
    const { def } = x;
    const c = n;
    if (x.chapter !== chapter) {
      chapter = x.chapter;
      const its = items.map((y, i) => ({ ...y, i })).filter((y) => y.chapter === chapter);
      const of = (f) => its.map((y, i) => (f(y.def) ? i + 1 : 0)).filter(Boolean);
      info = { number: data.chapters.length > 1 ? chapter : 1, title: data.chapters.find((ch) => ch.number === chapter)?.title || '', first_index: its[0].i, items: its.length, boom_nos: of((d) => d.boom), mines_nos: of((d) => d.boom === 'mines'), final: Boolean(its[its.length - 1].def.boom) };
      steps.push(S(`c${chapter}`, `פתיחת פרק ${info.number}`, 5, { chapter: true, c }));
    }
    const at = { c, n, info };
    const s = (key, label, dur, extra) => steps.push(S(`q${n + 1}-${key}`, `שאלה ${n + 1}: ${label}`, dur, { ...at, ...extra }));
    steps.forEach((st) => { if (st.chapter && st.c === c) Object.assign(st, at); });
    preSteps(def, s);
    if (def.boom) {
      // נציג מכל קבוצה, לפי ההגדרות של המשחק
      const inChapter = (p) => pts[c].get(p) - pts[info.first_index].get(p);   // המוביל בקבוצה נקבע לפי הפרק
      const picks = members.map((ms) => {
        const fresh = data.rep_once ? ms.filter((p) => !used.has(p.id)) : ms;
        const from = fresh.length ? fresh : ms;
        return [data.rep_pick === 'draw' ? from[Math.floor(R() * from.length)].id : [...from].sort((a, b) => inChapter(b.id) - inChapter(a.id) || pts[c].get(b.id) - pts[c].get(a.id) || a.id - b.id)[0].id];
      });
      picks.forEach(([p]) => used.add(p));
      const order = list.map((_, t) => t).sort((a, b) => cum[c][b] - cum[c][a] || a - b).slice(0, 12);   // יותר מ-12 קבוצות: עולות המובילות
      const up = order.flatMap((t) => picks[t]);
      const win = order[Math.min(1, order.length - 1)];
      const bm = makeBoom(def.boom, up, picks[win][0], seed + 900 + n * 17, data.boom_bonus, { sec: def.boom === 'mines' ? def.sec : data.boom_guess_sec, points: def.raw?.pool, mode: def.raw?.turn_mode, q: def, deck: def.deck, qid: 900 + n, no: n + 1, intro: def.boom === 'mines' ? 0 : 1000 });
      const teamOf = new Map(players.map((p) => [p.id, p.t]));
      const after = [...cum[c]];
      const pAfter = new Map(pts[c]);
      bm.gains.forEach((v, pid) => { after[teamOf.get(pid)] += v; pAfter.set(pid, pAfter.get(pid) + v); });
      cum.push(after);
      pts.push(pAfter);
      s('pick', 'הנציגים לגמר', 14.7, { view: 'pick', picks, up, order, bm });
      s('boom', def.boom === 'mines' ? 'שדה מוקשים' : 'בום', bm.liveDur, { bm, boom: 'live' });
      s('hit', def.boom === 'mines' ? 'סוף השדה' : 'הפגיעה', bm.hitDur, { bm, boom: 'hit' });
      // באמצע פרק – טבלת הקבוצות; בסוף פרק – מסך סוף הפרק. כמו במשחק עצמו
      if (items[n + 1]?.chapter === chapter) s('table', 'טבלת הקבוצות', 7.5, { view: 'table' });
      else s('end', 'סוף הפרק', 12, { view: 'end', bm });
      return;
    }
    const sim = simQ(def, players, skill, mulberry32(seed + 97 * (n + 1)));
    const teams = list.map((q, t) => teamResult(def, sim, q, members[t]));
    cum.push(cum[c].map((v, t) => v + teams[t].points));
    pts.push(new Map(players.map((p) => [p.id, pts[c].get(p.id) + (sim.resp.get(p.id)?.pts || 0)])));
    const q = { def, sim, teams };
    if (def.kind === 'word') def.board = { length: sim.ans.length, tiles: sim.tiles };
    if (def.kind === 'poll') s('vote', 'הצבעה', ansDur(def.voteSec), { view: 'answer', q, poll: 'vote' });
    s('open', def.kind === 'poll' ? 'הערכה' : 'עונים בטלפון', ansDur(def.sec), { view: 'answer', q, poll: def.kind === 'poll' ? 'est' : null });
    s('rev', 'התשובה', def.kind === 'choice' ? 16 : 12.5, { view: 'reveal', q });
    if (def.flow?.media.after) s('after', 'המדיה אחרי התשובה', 8, { after: true, q, c: c + 1 });
    if (items[n + 1]?.chapter !== chapter) s('end', 'סוף הפרק', 12, { view: 'end' });
  });
  steps.push(S('podium', 'הקבוצה המנצחת', 24, { view: 'podium', c: items.length, n: items.length - 1, info }));
  return { data, list, players, members, cum, pts, steps, total: items.length, count, sample: !real.length, skipped: all.length - real.length, cache: new Map() };
}

function playersAt(world, joined, c, first = 0) {
  const key = `${joined}:${c}:${first}`;
  let arr = world.cache.get(key);
  if (!arr) {
    arr = world.players.slice(0, joined).map((p) => {
      const v = world.pts[c].get(p.id);
      return { ...p, status: 'active', online: true, chapter_score: v - world.pts[first].get(p.id), evening_score: v, chapter_wins: 0 };
    });
    [...arr].sort((a, b) => b.evening_score - a.evening_score || a.id - b.id).forEach((p, i) => { p.rank = i + 1; });
    world.cache.set(key, arr);
  }
  return { key, arr };
}

export function snapshot(world, idx, stepAt, now, { lb, pausedAt }) {
  const step = world.steps[idx];
  const el = now - stepAt;
  const { list, data } = world;
  const N = world.players.length;
  const lobby = step.scene === 'lobby';
  const joined = lobby ? Math.min(N, 1 + Math.floor(Math.max(0, el) / Math.max(12, 7600 / N))) : N;
  const c = step.view === 'reveal' ? step.c + (el >= 4200 ? 1 : 0) : ['table', 'end'].includes(step.view) ? step.c + 1 : step.c;
  const { key, arr: players } = playersAt(world, joined, c, step.info?.first_index);
  const roster = step.view === 'roster';
  const ended = step.view === 'podium';
  const ch = step.info;
  const per = Math.max(...world.members.map((m) => m.length));
  const base = {
    _pk: key,
    game: {
      id: `big-${data.id}`, name: data.name, join_code: '', status: ended ? 'ended' : roster ? 'draft' : 'live',
      settings: { eliminated_mode: 'out', exact_bonus: data.exact_bonus, boom_bonus: data.boom_bonus, boom_guess_sec: data.boom_guess_sec, finalists: list.length, backdrop: data.backdrop, logo: data.logo, logo_view: data.logo_view },
    },
    server_now: now, yemotPhone: '', total: world.total, time_limit_sec: 10, responses: [], poll: null, elimination: null,
    boom: null, mines: null, teams: null, team: null, showLeaderboard: !!lb, paused: pausedAt ? { at: pausedAt } : null,
    chapter: !ch ? null : {
      number: ch.number, title: ch.title, first: ch.first_index === 0, first_index: ch.first_index, status: step.view === 'end' || ended ? 'ended' : 'live',
      item_no: step.n - ch.first_index + 1, items: ch.items, elim: false, elim_left: 0, boom_nos: ch.boom_nos, mines_nos: ch.mines_nos, team_nos: [],
      boom_final: ch.final, boom_pick: null, winner_id: null,
    },
    players, counts: { players: players.length, active: players.length, answered: 0 },
    squads: { list: list.map((s, t) => ({ ...s, total: world.cum[c][t], members: players.filter((p) => p.t === t).length })), pick: 'best', x: 1 },
    squad: null, stage: 'squad', index: step.n ?? 0, opened_at: stepAt, question: null, pre: null, intro: null,
  };
  if (step.chapter) return { ...base, stage: 'idle' };
  if (step.pre) {
    const { def } = step.q;
    const { stage, sec, card_ms, intro, next } = step.pre;
    const hide = stage === 'intro';
    return {
      ...base, stage, intro: intro || null,
      pre: { sec, card_ms, ends_at: sec ? stepAt + card_ms + sec * 1000 : null, next, answers_at: null, warning: def.flow.warning, tour: null },
      question: questionOf(def, base.chapter.item_no, {
        ...(hide ? { text: '', media: null } : {}), ...(stage === 'media' ? { media: def.flow.media.before } : {}),
        ...(hide || next === 'options' ? { options: [] } : {}), ...(!hide && def.kind === 'word' ? { board: def.board } : {}),
      }),
    };
  }
  if (step.after) return { ...base, stage: 'media_after', question: questionOf(step.q.def, base.chapter.item_no, { media: step.q.def.flow.media.after }) };
  if (step.boom) return { ...base, ...step.bm.at(step.boom === 'hit', stepAt, now) };
  if (roster) return { ...base, squad: { view: 'roster', joining: lobby, per, waiting: lobby ? world.players.slice(joined).map((p) => ({ id: p.id, name: p.name, squad: p.squad.key })) : [] } };
  if (ended) return { ...base, squad: { view: 'podium' } };

  const head = { no: base.chapter.item_no, of: base.chapter.items, per };
  if (step.view === 'answer') {
    // אותו מסך כמו במשחק עצמו: השאלה, ומתחתיה כמה ענו בכל קבוצה
    const { def, sim } = step.q;
    const est = step.poll === 'est';
    const resp = step.poll === 'vote' ? sim.votes : sim.resp;
    const sec = step.poll === 'vote' ? def.voteSec : def.sec;
    const startAt = stepAt + 600;
    const done = (p) => { const r = resp.get(p.id); return Boolean(r && r.at <= now - startAt); };
    const groups = base.squads.list.map((s, i) => ({ ...s, present: world.members[i].length, answered: world.members[i].filter(done).length }));
    const answered = groups.reduce((n, s) => n + s.answered, 0);
    const over = now >= startAt + sec * 1000;
    return {
      ...base, squads: { ...base.squads, list: groups }, counts: { ...base.counts, answered }, all_answered: answered === N,
      stage: over ? (est ? 'est_closed' : 'closed') : est ? 'est_open' : 'open', opened_at: startAt, time_limit_sec: sec,
      question: questionOf(def, base.chapter.item_no, { board: def.board || null }),
    };
  }
  if (step.view === 'reveal') {
    const { def, sim, teams } = step.q;
    const q = { text: def.text };
    if (def.kind === 'choice') q.options = def.options.map(([text, percent], i) => ({ text, percent, media: def.raw?.options[i].media || null }));
    if (def.kind === 'poll') Object.assign(q, { options: def.options.map((text) => ({ text })), percents: sim.percents, ask: def.ask });
    if (def.kind === 'number') Object.assign(q, { answer: def.answer, unit: def.unit });
    if (def.kind === 'word') q.word = def.word;
    return { ...base, squad: { ...head, view: 'reveal', kind: def.kind, q, teams } };
  }
  if (step.view === 'pick') {
    return { ...base, squad: { view: 'pick', mode: world.data.rep_pick || 'best', once: world.data.rep_once, x: 1, teams: step.order.map((t) => ({ key: list[t].key, picked: step.picks[t], scores: step.picks[t].map((id) => world.pts[step.c].get(id) - world.pts[step.info.first_index].get(id)) })), finalists: step.up, kind: step.bm.kind, start_at: stepAt + 3500 } };
  }
  const rows = list.map((s, t) => ({ key: s.key, before: world.cum[step.c][t], after: world.cum[step.c + 1][t] }));
  const AVG = 'הנקודות של כל קבוצה = הממוצע של החברים בה';
  if (step.view === 'table') return { ...base, squad: { ...head, view: 'table', rows, title: `אחרי שאלה ${head.no}`, sub: AVG } };
  const ws = step.bm?.winners || [];
  return {
    ...base, stage: 'chapter_end',
    squad: {
      view: 'end', no: null, of: world.total, rows, title: null,
      sub: !step.bm ? AVG : ws.length ? 'הבונוס של הבום הלך לקבוצה של מי שניצח בו' : 'אף אחד לא ניצח בבום, ואין בונוס',
      hero: ws.length === 1 ? { id: ws[0], label: step.bm.kind === 'mines' ? 'האחרון בשדה המוקשים' : 'ניצח בבום', bonus: step.bm.share } : null,
    },
  };
}

export default function BigDemo({ id }) {
  const [data, setData] = useState(null);
  const [count, setCount] = useState(0);
  const [error, setError] = useState('');
  useState(() => sound.demoDefaults());
  useState(() => document.documentElement.classList.add('sx-has-bar'));
  useEffect(() => {
    document.documentElement.classList.add('sx-has-bar');
    window.dispatchEvent(new Event('resize'));
    sound.unlock();
    return () => document.documentElement.classList.remove('sx-has-bar');
  }, []);
  useEffect(() => { api(`/api/big/${id}/simulation`).then((d) => { setCount(Number(new URLSearchParams(window.location.search).get('n')) || d.capacity); setData(d); }).catch((e) => setError(e.message)); }, [id]);
  const world = useMemo(() => (data ? buildGame(data, Math.max(data.groups.length, registered(data), Math.min(data.max, count))) : null), [data, count]);
  if (!world) return <div className="sx-root sx-loading">{error || <Loading inline />}</div>;
  return <Play key={world.count} world={world} onCount={setCount} />;
}

function Play({ world, onCount }) {
  const demo = useTimeline(world, snapshot);
  const snap = useMemo(() => normalizeSnapshot(demo.state), [demo.state]);
  const left = useLeft(snap, demo.now);
  return (
    <>
      <ScreenStage state={snap} left={left} serverNow={demo.now} />
      <p className="big-turn">כדאי לסובב את הטלפון לרוחב</p>
      <Bar demo={demo} world={world} onCount={onCount} />
    </>
  );
}

// הסרגל של ההדמיה: קודם, עצירה והמשך, הבא. גם במקלדת – חצים ורווח
function Bar({ demo, world, onCount }) {
  const { prev, next, go, stepIdx, steps, paused, togglePause } = demo;
  const reg = registered(world.data);
  useEffect(() => {
    const on = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.('select, input')) return;
      if (e.key === 'ArrowLeft') next();
      else if (e.key === 'ArrowRight') prev();
      else if (e.key === ' ' && !e.target.closest?.('button, a')) { e.preventDefault(); togglePause(); }
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [prev, next, togglePause]);
  return (
    <div className="big-demo-bar" dir="rtl">
      <a href={`/big/${world.data.id}`}>חזרה למשחק</a>
      <button type="button" onClick={prev} aria-label="הקודם" title="הקודם"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7" /></svg></button>
      <button type="button" className="is-main" onClick={togglePause}>{paused ? 'המשך' : 'עצירה'}</button>
      <button type="button" onClick={next} aria-label="הבא" title="הבא"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 5-7 7 7 7" /></svg></button>
      <select value={stepIdx} aria-label="מעבר לשלב" onChange={(e) => { go(Number(e.target.value)); e.target.blur(); }}>{steps.map((s, i) => <option key={s.id} value={i}>{s.label}</option>)}</select>
      <label>שחקנים
        <input key={world.count} type="number" min={Math.max(world.list.length, reg)} max={world.data.max} defaultValue={world.count}
          onBlur={(e) => onCount(Number(e.target.value) || world.count)} onKeyDown={(e) => { if (e.key === 'Enter') e.target.blur(); }} />
      </label>
      {reg >= world.list.length && world.data.capacity > reg && <button type="button" onClick={() => onCount(world.count === reg ? world.data.capacity : reg)}>{world.count === reg ? `כל ${world.data.capacity} השחקנים` : `רק ${reg} הרשומים`}</button>}
      <span>{reg && world.count > reg ? `${reg} רשומים ועוד ${world.count - reg} שחקני דמה. ` : reg ? '' : 'שחקני דמה. '}{world.sample ? 'שאלות לדוגמה' : `התשובות מדומות${world.skipped ? `. ${world.skipped === 1 ? 'שאלה אחת בלי תשובה דולגה' : `${world.skipped} שאלות בלי תשובה דולגו`}` : ''}`}</span>
    </div>
  );
}
