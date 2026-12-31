// בדיקת פרק קבוצתי ומשחק משולב (docs/SPEC-modes.md סעיף 9):
// פרק 1 אישי, פרק 2 קבוצתי – אמריקאית ומספר בניקוד ממוצע לקבוצה, בלי הדחות, ובסוף בום עם שחקן אחד מכל קבוצה.
// טבלת הערב: בפרק הקבוצתי כל מי שענה מקבל את ציון הקבוצה (ולא את הנקודות האישיות); מנצח הבום – בונוס אישי + סבב לקבוצה.
// שמירה: team_chapters רק במשחק עם קבוצות; boom_finalists = 'all'. השרת רץ בתוך תהליך הבדיקה (פורט 4013).
// הפעלה: node tests/team-chapters.js
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const PORT = 4013;
const BASE = `http://127.0.0.1:${PORT}`;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'trivia-tch-'));
Object.assign(process.env, {
  PORT: String(PORT), PASSWORD_POLICY: 'test', QUESTION_FLOW: 'off', DB_FILE: path.join(TMP, 't.db'), ADMIN_PASSWORD: 'pw',
  SESSION_SECRET: 's', YEMOT_TOKEN: 'tok', YEMOT_QUIET: '1', BOOM_CARD_MS: '0', TEAMS_SHOW_SEC: '0', ALL_ANSWERED_MS: '200',
  BOOM_DRAW_SHOW_MS: '1', BOOM_FIRST_LEAD_MS: '1',
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, c, d) => { results.push({ name, ok: Boolean(c) }); console.log(`${c ? 'PASS' : 'FAIL'}  ${name}${c ? '' : '  →  ' + JSON.stringify(d).slice(0, 900)}`); };

let cookie = '';
async function api(method, url, body) {
  const opts = { method, headers: { cookie } };
  if (body !== undefined) { opts.body = JSON.stringify(body); opts.headers['content-type'] = 'application/json'; }
  const res = await fetch(BASE + url, opts);
  const set = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  if (set.length) cookie = set.map((c) => c.split(';')[0]).join('; ');
  const text = await res.text();
  try { return { status: res.status, data: JSON.parse(text) }; } catch { return { status: res.status, data: text }; }
}
let game;
let db;
async function mkQ(body) {
  const r = await api('POST', '/api/questions', body);
  if (r.status !== 201) throw new Error(JSON.stringify(r.data));
  return r.data;
}
async function control(gid, action, body) {
  const r = await api('POST', `/api/games/${gid}/${action}`, body);
  if (r.status !== 200) throw new Error(`${action} failed: ${JSON.stringify(r.data)}`);
  return r.data;
}
async function until(gid, stage) {
  for (let i = 0; i < 8; i++) {
    const s = await control(gid, 'next');
    if (s.stage === stage) return s;
  }
  throw new Error(`stage ${stage} not reached`);
}
let phoneNo = 1000;
const join = (gid, n) => Array.from({ length: n }, () => {
  const p = game.playerByPhone(`05300${String(phoneNo++).padStart(5, '0')}`);
  game.joinGame(gid, p.id);
  return p.id;
});
const evening = (gid) => Object.fromEntries(game.playerRows(game.getGame(gid)).map((r) => [r.id, r.evening_score]));
const pts = (gid, qid, pid) => db.prepare(`SELECT points FROM answers WHERE game_id = ? AND question_id = ? AND player_id = ? AND kind = 'answer'`).get(gid, qid, pid)?.points ?? 0;

async function run() {
  require('../server.js');
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch(BASE + '/api/health')).ok) break; } catch { /* עוד לא עלה */ }
    await sleep(100);
  }
  game = require('../services/game');
  db = require('../db').db;
  await api('POST', '/api/login', { password: 'pw' });
  const opts = [{ text: 'א', percent: 100 }, { text: 'ב', percent: 0 }];
  const q1 = await mkQ({ text: 'אישית', type: 'choice', options: opts });
  const q2 = await mkQ({ text: 'קבוצתית', type: 'choice', options: opts });
  const qn = await mkQ({ text: 'מספר', type: 'number', answer_value: 1948, time_limit_sec: 60 });
  const qb = await mkQ({ text: 'בום', type: 'number', answer_value: 77, time_limit_sec: 60 });
  const qm = await mkQ({ text: 'מוקשים', type: 'mines', options: 'אבגדהוזחט'.split('').map((x, i) => ({ text: x, ok: i % 3 !== 1 })) });

  // ---------- שמירה ----------
  let r = await api('POST', '/api/games', { name: 'בלי קבוצות', settings: { team_chapters: [1] }, items: [{ question_id: q1.id, chapter: 1 }] });
  let d = (await api('GET', `/api/games/${r.data.id}`)).data;
  check('team_chapters dropped when teams is off', r.status === 200 && d.settings.team_chapters.length === 0, d.settings);
  r = await api('POST', '/api/games', { name: 'כולם', settings: { teams: true, boom_finalists: { [qm.id]: 'all' } }, items: [{ question_id: qm.id, chapter: 1 }] });
  d = (await api('GET', `/api/games/${r.data.id}`)).data;
  check('boom_finalists "all" saved', r.status === 200 && d.settings.boom_finalists[qm.id] === 'all', d.settings);

  const settings = {
    teams: true, team_mode: 'auto', team_chapters: [2], no_elim: [1],
    boom_finalists: { [qb.id]: 1 }, boom_draw: { [qb.id]: { from: 'all' } },
  };
  r = await api('POST', '/api/games', { name: 'משולב', settings, items: [
    { question_id: q1.id, chapter: 1 },
    { question_id: q2.id, chapter: 2 }, { question_id: qn.id, chapter: 2, mode: 'individual' }, { question_id: qb.id, chapter: 2, mode: 'boom' }] });
  check('mixed game saved', r.status === 200, r.data);
  const gid = r.data.id;
  d = (await api('GET', `/api/games/${gid}`)).data;
  check('reload: team_chapters = [2]', JSON.stringify(d.settings.team_chapters) === '[2]', d.settings);

  // ---------- פרק 1 – אישי ----------
  await control(gid, 'start');
  const ids = join(gid, 4);
  const tm = Object.fromEntries(ids.map((pid) => [pid, game.teamOf(gid, pid)]));
  const fire = ids.filter((pid) => tm[pid] === 'fire');
  const ice = ids.filter((pid) => tm[pid] === 'ice');
  check('auto split 2 / 2', fire.length === 2 && ice.length === 2, tm);
  const noTeams = (snap) => snap.players.every((p) => p.team === null);
  check('mixed game, lobby: the screen shows no fire / ice badges (host does)', noTeams(game.snapshot(gid))
    && !noTeams(game.snapshot(gid, { host: true })), game.snapshot(gid).players.map((p) => p.team));
  await control(gid, 'chapter');
  let s = await until(gid, 'open');
  check('chapter 1: not a team chapter, no teams screen', s.chapter.team === false && s.chapter.team_only === false, s.chapter);
  check('chapter 1 (personal): the screen shows no team badges', noTeams(game.snapshot(gid)), game.snapshot(gid).players.map((p) => p.team));
  game.submit(gid, fire[0], q1.id, 'answer', 1);
  game.submit(gid, ice[0], q1.id, 'answer', 2);
  await control(gid, 'reveal');
  const ev1 = evening(gid);
  check('chapter 1: personal points go to the evening table', ev1[fire[0]] > 0 && ev1[fire[0]] === pts(gid, q1.id, fire[0]) && ev1[ice[0]] === 0, ev1);
  check('chapter 1: no team round recorded', !game.teamRoundOf(game.getGame(gid), 0), game.teamRoundOf(game.getGame(gid), 0));
  s = await control(gid, 'next');
  check('chapter 1 ends by score with a personal winner', s.stage === 'chapter_end' && s.chapter.winner_id === fire[0], s.chapter);

  // ---------- פרק 2 – קבוצתי ----------
  s = await control(gid, 'chapter');
  check('team chapter, before the teams screen: still hidden (surprise)', noTeams(game.snapshot(gid)), [s.stage, game.snapshot(gid).players.map((p) => p.team)]);
  const before = Date.now();
  s = await control(gid, 'next');
  check('team chapter opens with the teams screen', s.stage === 'teams' && s.chapter.team === true && s.chapter.elim === false, [s.stage, s.chapter]);
  {
    const sc = game.snapshot(gid);
    check('teams screen: badges revealed + split animation (keep, auto mode)', sc.players.every((p) => p.team === tm[p.id])
      && sc.teams.drawn_at >= before && sc.teams.split_how === 'keep', [sc.players.map((p) => p.team), sc.teams.drawn_at, sc.teams.split_how]);
  }
  s = await until(gid, 'open');
  // אש: שניים צודקים. קרח: אחד צודק ואחד לא ענה
  game.submit(gid, fire[0], q2.id, 'answer', 1);
  game.submit(gid, fire[1], q2.id, 'answer', 1);
  game.submit(gid, ice[0], q2.id, 'answer', 1);
  await control(gid, 'reveal');
  let g = game.getGame(gid);
  let round = game.teamRoundOf(g, 1);
  const pf = [pts(gid, q2.id, fire[0]), pts(gid, q2.id, fire[1])];
  const pi = pts(gid, q2.id, ice[0]);
  const avgF = Math.round((pf[0] + pf[1]) / 2);
  const avgI = Math.round(pi / 2);
  check('choice in team chapter: averages per team, fire wins', round && round.team === 'fire' && round.avg.fire === avgF && round.avg.ice === avgI
    && round.players.fire === 2 && round.guesses.ice === 1, round);
  s = game.snapshot(gid);
  check('no eliminations in a team chapter', s.players.every((p) => p.status === 'active'), s.players.map((p) => p.status));
  const ev2 = evening(gid);
  check('evening: answerers get the team score instead of their personal points',
    ev2[fire[0]] === ev1[fire[0]] + avgF && ev2[fire[1]] === avgF && ev2[ice[0]] === avgI && ev2[ice[1]] === 0, { ev2, avgF, avgI, pf, pi });
  check('screen: teams score 1:0, total 3 rounds', s.teams.score.fire === 1 && s.teams.score.ice === 0 && s.teams.total === 3, s.teams);

  await until(gid, 'open');
  game.submit(gid, ice[0], qn.id, 'answer', 1948);
  game.submit(gid, ice[1], qn.id, 'answer', 1950);
  game.submit(gid, fire[0], qn.id, 'answer', 1000);
  await control(gid, 'reveal');
  round = game.teamRoundOf(game.getGame(gid), 2);
  check('individual number in team chapter: ice wins on average', round && round.team === 'ice' && round.avg.ice > round.avg.fire, round);

  // ---------- הבום: אחד מכל קבוצה ----------
  s = await until(gid, 'boom');
  const finals = s.boom.finalists;
  check('final boom: one finalist from each team', finals.length === 2 && new Set(finals.map((pid) => tm[pid])).size === 2
    && s.chapter.per_team === true && s.chapter.boom_size === 2, { finals, ch: s.chapter });
  const winner = finals.find((pid) => tm[pid] === 'ice');
  await sleep(50);
  const bg = game.boomGuess(gid, winner, 77);
  check('boom hit', bg && (bg.status === 'win' || bg.status === 'hit' || bg.win), bg);
  await sleep(100);
  g = game.getGame(gid);
  round = game.teamRoundOf(g, 3);
  check('boom in team chapter: stays in the chapter (boom_end) and the round goes to the winner team', g.q_state === 'boom_end' && round && round.team === 'ice' && round.pid === winner, [g.q_state, round]);
  const bonus = db.prepare(`SELECT points FROM answers WHERE game_id = ? AND question_id = ? AND kind = 'bonus'`).get(gid, qb.id);
  check('boom winner gets the personal bonus', bonus && bonus.points === 500, bonus);
  s = await control(gid, 'next');
  check('team chapter ends without a personal winner, teams 2:1 for ice', s.stage === 'chapter_end' && s.chapter.winner_id === null
    && s.chapter.team_only === true && s.teams.score.ice === 2 && s.teams.score.fire === 1 && s.teams.played === 3, [s.chapter, s.teams.score]);
  {
    const rs = s.teams.rounds;
    const exp = { fire: 0, ice: 0 };
    for (const x of rs) if (x.avg) { exp.fire += x.avg.fire; exp.ice += x.avg.ice; }
    exp.ice += 500;   // בונוס הבום לקבוצה של המנצח
    const win = exp.fire > exp.ice ? 'fire' : exp.ice > exp.fire ? 'ice' : null;
    check('team points = sum of averages + boom bonus; winner by points', s.teams.points.fire === exp.fire && s.teams.points.ice === exp.ice
      && s.teams.winner === win && s.teams.rounds_lead === 'ice', { got: s.teams, exp });
  }
  const rep = game.teamReport(gid);
  check('report: 3 rounds with kinds question / question / boom', rep.team_rounds.map((x) => x.kind).join() === 'question,question,boom', rep.team_rounds);

  // ---------- איפוס נקודות: נקודות הקבוצות ----------
  const totals = () => game.snapshot(gid).teams;
  const before0 = totals();
  let z = (await api('POST', `/api/games/${gid}/players/reset-points`, { player_ids: [fire[0]] })).data;
  check('reset one player: team points stay', z.reset === 1 && z.teams === false && evening(gid)[fire[0]] === 0
    && JSON.stringify(totals().points) === JSON.stringify(before0.points), { z, t: totals() });
  const saved = db.prepare('SELECT team_state FROM games WHERE id = ?').get(gid).team_state;
  const savedAnswers = db.prepare('SELECT id, points FROM answers WHERE game_id = ?').all(gid);
  z = (await api('POST', `/api/games/${gid}/players/reset-points`, {})).data;
  check('reset all: team points 0, won rounds stay (2:1)', z.teams === true && totals().points.fire === 0 && totals().points.ice === 0
    && totals().score.ice === 2 && totals().score.fire === 1 && Object.values(evening(gid)).every((v) => v === 0), { z, t: totals() });
  check('reset all: the report totals are 0 too', game.teamReport(gid).team_totals.points.fire === 0 && game.teamReport(gid).team_totals.points.ice === 0
    && game.teamReport(gid).team_rounds.length === 3, game.teamReport(gid).team_totals);
  z = (await api('POST', `/api/games/${gid}/players/reset-points`, {})).data;
  check('reset all again: nothing left', z.reset === 0 && z.teams === false, z);
  // מדף השחקנים נשלחת רשימה: כשלאף אחד לא נשארו נקודות – גם הקבוצות מתאפסות
  db.prepare('UPDATE games SET team_state = ? WHERE id = ?').run(saved, gid);
  for (const a of savedAnswers) db.prepare('UPDATE answers SET points = ? WHERE id = ?').run(a.points, a.id);
  z = (await api('POST', '/api/players/reset-points', { ids })).data;
  check('reset from the players page (everyone listed): team points 0', z.reset > 0 && totals().points.fire === 0 && totals().points.ice === 0, { z, t: totals() });

  // ---------- חזרה אחורה מבטלת את הסבבים ----------
  await control(gid, 'jump', { index: 1 });
  g = game.getGame(gid);
  check('jump back: team rounds from that item are dropped', !game.teamRoundOf(g, 1) && !game.teamRoundOf(g, 3)
    && !db.prepare(`SELECT 1 FROM answers WHERE game_id = ? AND kind = 'team'`).get(gid), game.teamReport(gid).team_rounds);

  // ---------- הגרלה אחת לכל המשחק (draw_once): מגרילים בחלק הקבוצתי הראשון, ובפרק הקבוצתי הבא – אותן קבוצות ----------
  r = await api('POST', '/api/games', { name: 'הגרלה אחת', settings: { teams: true, team_mode: 'draw_once', team_chapters: [1, 3], no_elim: [2] }, items: [
    { question_id: q1.id, chapter: 1 }, { question_id: q2.id, chapter: 2 }, { question_id: qn.id, chapter: 3, mode: 'individual' }] });
  check('draw_once saved', r.status === 200, r.data);
  const g2 = r.data.id;
  await control(g2, 'start');
  const ids2 = join(g2, 8);
  await control(g2, 'chapter');
  s = await control(g2, 'next');
  const draw1 = Object.fromEntries(ids2.map((pid) => [pid, game.teamOf(g2, pid)]));
  const by1 = db.prepare(`SELECT COUNT(*) AS n FROM game_teams WHERE game_id = ? AND set_by = 'draw'`).get(g2).n;
  const sn1 = game.snapshot(g2);
  check('draw_once: first teams screen draws (4 / 4), split_how draw', s.stage === 'teams' && by1 === 8
    && Object.values(draw1).filter((t) => t === 'fire').length === 4 && sn1.teams.split_how === 'draw' && sn1.teams.drawn_once === true,
  { stage: s.stage, by1, draw1, teams: sn1.teams });
  await until(g2, 'open');
  await control(g2, 'reveal');
  s = await control(g2, 'next');   // סוף פרק 1
  await control(g2, 'chapter');
  s = await until(g2, 'open');
  check('draw_once: personal chapter 2 hides the badges', noTeams(game.snapshot(g2)), game.snapshot(g2).players.map((p) => p.team));
  await control(g2, 'reveal');
  s = await control(g2, 'next');
  await control(g2, 'chapter');
  s = await control(g2, 'next');
  const draw2 = Object.fromEntries(ids2.map((pid) => [pid, game.teamOf(g2, pid)]));
  const sn2 = game.snapshot(g2);
  check('draw_once: second team chapter keeps the same teams (no new draw), shown again', s.stage === 'teams'
    && JSON.stringify(draw2) === JSON.stringify(draw1) && sn2.teams.split_how === 'keep' && sn2.players.every((p) => p.team === draw1[p.id]),
  { stage: s.stage, draw1, draw2, how: sn2.teams.split_how });

  // ---------- "הצגת הקבוצות במסך" של המנחה: גלוי גם בפרק אישי, עם אנימציית החלוקה ----------
  r = await api('POST', `/api/games/${g2}/teams/show`, { show: true });
  check('teams/show: split animation starts', r.status === 200 && game.snapshot(g2).teams.split_how === 'keep' && game.snapshot(g2).teams.show === true, r.data);
}

(async () => {
  try {
    await run();
  } catch (err) {
    console.error(err);
    results.push({ name: 'crash', ok: false });
  }
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed}/${results.length} team-chapter checks passed`);
  process.exit(failed ? 1 : 0);
})();
