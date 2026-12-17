// בדיקת השאלות הקבוצתיות "אש נגד קרח" – שאלת מספר / מילה באופן team (docs/SPEC-modes.md, docs/SPEC-teams.md):
// החוקים (services/teams.js), המאגר (number / word, קלט ישן team_number / team_word מומר), משחק עם קבוצות (settings.teams),
// החלוקה לקבוצות (אוטומטית / המנחה / גורל, מצטרפים באמצע, רשומים מראש), סבב מספר וסבב מילה – ניחוש אחד לשחקן
// (ניחוש נוסף = duplicate, אין סיום מוקדם בפגיעה, סיום רגע אחרי שכולם ניחשו / בסוף הזמן), ציון קבוצה = ממוצע,
// הניקוד (ערב ולא פרק), חזרה אחורה / מעבר, הדחות בפרק עם שאלה קבוצתית, פרק של שאלות קבוצתיות בלבד, פעולות המנחה,
// הדוח, והסתרת הניחושים ממסך ההקרנה בזמן הסבב.
// השרת רץ בתוך תהליך הבדיקה (מסד זמני, פורט 3968), כדי שאפשר יהיה "לנחש" ישירות דרך services/game.js – כמו הטלפון.
// הפעלה: node tests/teams.js
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const PORT = 3968;
const BASE = `http://127.0.0.1:${PORT}`;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'trivia-teams-'));
Object.assign(process.env, {
  PORT: String(PORT), PASSWORD_POLICY: 'test', QUESTION_FLOW: 'off', DB_FILE: path.join(TMP, 't.db'), ADMIN_PASSWORD: 'pw',
  SESSION_SECRET: 's', YEMOT_TOKEN: 'tok', YEMOT_QUIET: '1', BOOM_CARD_MS: '0', TEAMS_SHOW_SEC: '0', ALL_ANSWERED_MS: '200',
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, c, d) => { results.push({ name, ok: Boolean(c) }); console.log(`${c ? 'PASS' : 'FAIL'}  ${name}${c ? '' : '  →  ' + JSON.stringify(d).slice(0, 900)}`); };
const near = (a, b) => Math.abs(a - b) < 1e-6;

const teams = require('../services/teams');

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

// ---------- 1. החוקים (services/teams.js) ----------
function pure() {
  check('band: fire 0.95 רותח / ice 0.95 קפוא', teams.bandWord('fire', 0.95) === 'רותח' && teams.bandWord('ice', 0.95) === 'קפוא');
  check('band: fire 0.05 קפוא / ice 0.05 רותח', teams.bandWord('fire', 0.05) === 'קפוא' && teams.bandWord('ice', 0.05) === 'רותח');
  check('trend words: closer = התחממת (fire) / התקררת (ice)', teams.trendWord('fire', 'warmer') === 'התחממת' && teams.trendWord('ice', 'warmer') === 'התקררת'
    && teams.trendWord('fire', 'colder') === 'התקררת' && teams.trendWord('ice', 'colder') === 'התחממת' && teams.trendWord('ice', 'same') === 'אותו דבר'
    && teams.trendWord('fire', null) === '');
  let seed = 7;
  const rng = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const b = teams.buildTiles('מדחום', 'שלת', rng);
  check('buildTiles: 9 unique tiles, final ם on tile as מ, ans spells the word', b.tiles.length === 9 && new Set(b.tiles).size === 9
    && b.ans.map((i) => b.tiles[i]).join('') === 'מדחומ' && !b.tiles.includes('ם') && b.ans[0] === b.ans[4], b);
  const c = teams.buildTiles('מדחום', 'שלת', Math.random, '5 2 8 1 5');
  check('buildTiles with code: word letters on the code keys', c.ans.join() === '4,1,7,0,4' && c.tiles[4] === 'מ' && new Set(c.tiles).size === 9, c);
  const b1 = teams.boardFor('גחלת', 'שרמ', '', '7:12');
  const b2 = teams.boardFor('גחלת', 'שרמ', '', '7:12');
  check('boardFor: deterministic by seedKey (same board twice), letters + latin', b1.tiles.join() === b2.tiles.join() && b1.letters.join('') === 'גחלת'
    && b1.latin === false && b1.ans.map((i) => b1.tiles[i]).join('') === 'גחלת', [b1, b2]);
  const st = teams.open({ kind: 'word', qid: 1, idx: 0, seed: 1, now: 0, sec: 90, word: 'גחלת', decoys: 'שרמ', seedKey: '7:12', single: true, roster: { 1: 'fire' } });
  check('open(seedKey): the round board = boardFor', st.tiles.join() === b1.tiles.join() && st.single === true, st.tiles);
}

// ---------- 2. המאגר: שאלת מספר / מילה (קלט ישן מומר) ----------
const NUM = (extra = {}) => ({ text: 'כמה שנים חי מתושלח?', type: 'number', answer_value: 969, unit: 'שנים', time_limit_sec: 90, ...extra });
const WORD = (extra = {}) => ({ text: 'נשארת לוחשת אחרי שהאש כבתה', type: 'word', word: 'גחלת', decoys: 'שרמ', time_limit_sec: 90, ...extra });
const T = (question_id, chapter = 1) => ({ question_id, chapter, mode: 'team' });
async function bank() {
  let r = await api('POST', '/api/questions', NUM());
  const qn = r.data;
  check('number: created (no range, options [])', r.status === 201 && qn.type === 'number' && qn.answer_value === 969 && qn.unit === 'שנים'
    && qn.range_min === null && qn.options.length === 0, qn);
  r = await api('POST', '/api/questions', NUM({ text: 'עם טווח', range_min: 1, range_max: 1000 }));
  check('number: range stored', r.status === 201 && r.data.range_min === 1 && r.data.range_max === 1000, r.data);
  r = await api('POST', '/api/questions', WORD());
  const qw = r.data;
  check('word: created (word, decoys, options [], answer_value null)', r.status === 201 && qw.type === 'word' && qw.word === 'גחלת' && qw.decoys === 'שרמ'
    && qw.answer_value === null && qw.options.length === 0, qw);
  r = await api('POST', '/api/questions', { text: 'ישן', type: 'team_number', answer_value: 12 });
  check('legacy input team_number → number', r.status === 201 && r.data.type === 'number' && r.data.answer_value === 12, r.data);
  await api('DELETE', `/api/questions/${r.data.id}`);
  r = await api('POST', '/api/questions', { text: 'ישן', type: 'team_word', word: 'אש' });
  check('legacy input team_word → word', r.status === 201 && r.data.type === 'word' && r.data.word === 'אש', r.data);
  await api('DELETE', `/api/questions/${r.data.id}`);
  for (const [name, body] of [['word 1 letter', WORD({ word: 'א' })], ['word 7 letters', WORD({ word: 'אבגדהוז' })], ['word mixed', WORD({ word: 'אבc' })]]) {
    const x = await api('POST', '/api/questions', body);
    check(`invalid: ${name}`, x.status === 400, x.data);
  }
  r = await api('GET', '/api/questions?type=word');
  check('list: filter type=word', r.status === 200 && r.data.items.length >= 1 && r.data.items.every((q) => q.type === 'word'), r.data.items?.length);
  return { qn, qw };
}

// ---------- משחק חי (בתוך התהליך) ----------
let game;
let db;
const mkQ = async (body) => (await api('POST', '/api/questions', body)).data;
const host = (gid) => game.snapshot(gid, { host: true });
const screen = (gid) => game.snapshot(gid);
async function newGame(name, items, settings = {}) {
  const r = await api('POST', '/api/games', { name, settings: { teams: true, ...settings }, items });
  if (r.status !== 200) throw new Error(JSON.stringify(r.data));
  return r.data.id;
}
async function control(gid, action, body) {
  const r = await api('POST', `/api/games/${gid}/${action}`, body);
  if (r.status !== 200) throw new Error(`${action} failed: ${JSON.stringify(r.data)}`);
  return r.data;
}
let phoneNo = 1000;
function join(gid, n) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const p = game.playerByPhone(`05200${String(phoneNo++).padStart(5, '0')}`);
    game.joinGame(gid, p.id);
    out.push(p.id);
  }
  return out;
}
const teamOf = (gid, pid) => game.teamOf(gid, pid);
const tstate = (gid) => JSON.parse(db.prepare('SELECT team_state FROM games WHERE id = ?').get(gid).team_state || 'null');
const setCur = (gid, patch) => {
  const ts = tstate(gid);
  Object.assign(ts.cur, patch);
  db.prepare('UPDATE games SET team_state = ? WHERE id = ?').run(JSON.stringify(ts), gid);
};
const rowsOf = (gid, kind) => db.prepare('SELECT * FROM answers WHERE game_id = ? AND kind = ? ORDER BY id').all(gid, kind);
const pOf = (s, id) => s.players.find((p) => p.id === id);
async function waitStage(gid, stage, ms = 3000) {
  for (let t = 0; t < ms; t += 50) { if (game.getGame(gid).q_state === stage) return true; await sleep(50); }
  return false;
}

// משחק עם קבוצות: אופן team רק כשההגדרה דולקת
async function gating(qn) {
  let r = await api('POST', '/api/games', { name: 'בלי קבוצות', settings: {}, items: [T(qn.id)] });
  check('team mode rejected when settings.teams is off', r.status === 400 && /קבוצות/.test(r.data.error), r.data);
  r = await api('POST', '/api/games', { name: 'עם קבוצות', settings: { teams: true }, items: [T(qn.id)] });
  check('team mode accepted with settings.teams', r.status === 200 && r.data.settings.teams === true && r.data.items[0].mode === 'team'
    && r.data.items[0].type === 'number' && r.data.items[0].question.type === 'team_number', r.data.items?.[0]);
  const gid = r.data.id;
  r = await api('PUT', `/api/games/${gid}`, { name: 'עם קבוצות', settings: { teams: false } });
  check('turning teams off while a team item exists → rejected', r.status === 400, r.data);
}

// חלוקה אוטומטית / המנחה / גורל, רשומים מראש ומצטרפים באמצע
async function assignment(qn, qw) {
  const gid = await newGame('חלוקה', [T(qn.id), T(qw.id)]);
  let s = host(gid);
  check('settings: defaults team_mode auto / team_who all, teams on', s.game.settings.team_mode === 'auto' && s.game.settings.team_who === 'all'
    && s.game.settings.teams === true, s.game.settings);
  let r = await api('POST', `/api/games/${gid}/players`, { players: [{ name: 'רחל', phone: '0539990001', team: 'ice' }, { name: 'לאה', phone: '0539990002', team: 'auto' }] });
  check('host adds invited players with a team', r.status === 200 && r.data.added === 2, r.data);
  s = host(gid);
  const rachel = s.teams.waiting.find((w) => w.name === 'רחל');
  check('teams.waiting (host only): invited player pre-assigned to ice', rachel && rachel.team === 'ice' && screen(gid).teams.waiting === undefined, s.teams);
  await control(gid, 'start');
  const ids = join(gid, 4);
  check('auto: joiners alternate fire/ice (ties → fire)', ids.map((id) => teamOf(gid, id)).join() === 'fire,ice,fire,ice', ids.map((id) => teamOf(gid, id)));
  const rp = game.playerByPhone('0539990001');
  game.joinGame(gid, rp.id);
  check('invited player keeps the pre-assigned team on join', teamOf(gid, rp.id) === 'ice');
  s = host(gid);
  check('snapshot: players[].team + counts', pOf(s, ids[0]).team === 'fire' && s.teams.counts.fire === 2 && s.teams.counts.ice === 3
    && s.teams.total === 2 && s.teams.played === 0, s.teams);
  r = await api('POST', `/api/games/${gid}/teams/mode`, { mode: 'manual' });
  check('/teams/mode → manual', r.status === 200 && r.data.teams.mode === 'manual', r.data.teams);
  const [late] = join(gid, 1);
  check('manual: new joiner waits for the host (no team)', teamOf(gid, late) === null && host(gid).teams.counts.none === 1);
  r = await api('POST', `/api/games/${gid}/teams/move`, { player_ids: [ids[0], ids[2]], team: 'ice' });
  check('/teams/move: two players to ice', r.status === 200 && teamOf(gid, ids[0]) === 'ice' && teamOf(gid, ids[2]) === 'ice', r.data);
  r = await api('POST', `/api/games/${gid}/teams/shuffle`, { how: 'join' });
  const order = db.prepare('SELECT player_id FROM game_players WHERE game_id = ? ORDER BY joined_at, rowid').all(gid).map((x) => x.player_id);
  check('/teams/shuffle join: alternate by join order', r.status === 200 && order.every((pid, i) => teamOf(gid, pid) === (i % 2 ? 'ice' : 'fire')),
    order.map((pid) => teamOf(gid, pid)));
  await api('POST', `/api/games/${gid}/teams/move`, { player_ids: [late], team: null });
  await control(gid, 'chapter');
  s = await control(gid, 'next');
  check('first team item: "teams" stage before the round', s.stage === 'teams' && screen(gid).question.text === '' && s.team.start_at === null
    && s.team.kind === 'number' && s.team.single === true, [s.stage, s.team]);
  check('manual: unassigned player auto-placed when the team item opens', teamOf(gid, late) !== null);
  s = await control(gid, 'next');
  check('round opens: stage team, roster = all joined (with teams)', s.stage === 'team' && s.team.players.length === 6
    && Object.keys(s.team.roster).length === 6 && s.team.sizes.fire + s.team.sizes.ice === 6, s.team);
  r = await api('POST', `/api/games/${gid}/teams/move`, { player_ids: [ids[1]], team: 'fire' });
  check('/teams/move blocked during a live round', r.status === 400, r.data);
  const before = s.team.end_at;
  r = await api('POST', `/api/games/${gid}/team/extend`, { sec: 30 });
  check('/team/extend +30s', r.status === 200 && r.data.team.end_at === before + 30000, [before, r.data.team?.end_at]);
  // מצטרף באמצע סבב: הקבוצה הקטנה, נכנס לרשימה ומנחש מיד
  const [mid] = join(gid, 1);
  s = host(gid);
  check('late joiner during the round: in the roster, guesses once', s.team.players.includes(mid) && s.team.roster[mid] === teamOf(gid, mid)
    && game.teamGuess(gid, mid, '500').status === 'ok' && game.teamGuess(gid, mid, '600').status === 'duplicate', s.team.roster);
  await control(gid, 'reveal');   // סיום הסבב והכרעה
  await api('POST', `/api/games/${gid}/teams/mode`, { mode: 'draw' });
  s = await control(gid, 'next');
  const drawn = db.prepare(`SELECT COUNT(*) AS n FROM game_teams WHERE game_id = ? AND set_by = 'draw' AND set_at = ?`).get(gid, s.teams.drawn_at).n;
  check('draw mode: teams stage again, everyone re-drawn', s.stage === 'teams' && drawn === 7 && Math.abs(s.teams.counts.fire - s.teams.counts.ice) <= 1, [s.stage, drawn]);
  await control(gid, 'end');
}

// סבב מספר: ניחוש אחד לשחקן, פגיעה לא מסיימת, ממוצע לקבוצה (גדלים שונים), הסתרה במסך; נגמר הזמן; אף אחד לא ניחש
async function numberRound(qn) {
  const qc = await mkQ({ text: 'שאלה רגילה', type: 'choice', options: [{ text: 'נכון', percent: 100 }, { text: 'לא', percent: 0 }] });
  const qt = await mkQ(NUM({ text: 'נגמר הזמן', answer_value: 500 }));
  const qz = await mkQ(NUM({ text: 'אף אחד', answer_value: 7 }));
  const gid = await newGame('מספר', [{ question_id: qc.id, chapter: 1 }, T(qn.id), T(qt.id), T(qz.id)]);
  await control(gid, 'start');
  const [p1, p2, p3, p4, p5] = join(gid, 5);   // אש: 1, 3, 5 · קרח: 2, 4
  await control(gid, 'chapter');
  await control(gid, 'next');
  game.submit(gid, p1, qc.id, 'answer', 1);
  await control(gid, 'close');
  await control(gid, 'reveal');
  let s = await control(gid, 'next');
  check('teams stage first, then the round', s.stage === 'teams');
  s = await control(gid, 'next');
  check('number round open: single, digits 3, unit; host sees the answer; sizes 3:2', s.stage === 'team' && s.team.single === true && s.team.digits === 3
    && s.team.unit === 'שנים' && s.team.answer === 969 && s.team.result === null && s.team.sizes.fire === 3 && s.team.sizes.ice === 2, s.team);
  check('screen: no answer before the end', screen(gid).team.answer === null && screen(gid).question.answer_value === null);
  const tp = game.teamPhone(gid, p2);
  check('teamPhone: play / single / not done', tp.role === 'play' && tp.team === 'ice' && tp.single === true && tp.done === false && tp.digits === 3, tp);
  let g = game.teamGuess(gid, p1, '900');
  check('fire guess: ok, single, acc + pts', g.status === 'ok' && g.single === true && near(g.heat, 1 - 69 / 969) && g.pts > 0, g);
  const st0 = JSON.stringify(tstate(gid).cur);
  check('second guess → duplicate, nothing changes', game.teamGuess(gid, p1, '969').status === 'duplicate' && JSON.stringify(tstate(gid).cur) === st0
    && rowsOf(gid, 'tguess').length === 1 && game.teamPhone(gid, p1).done === true);
  check('invalid input: letters / 10 digits (not counted)', game.teamGuess(gid, p2, 'abc').status === 'invalid' && game.teamGuess(gid, p2, '1234567890').status === 'invalid'
    && !tstate(gid).cur.last[p2]);
  g = game.teamGuess(gid, p3, '969');
  check('exact hit: ok (no early end), round still live', g.status === 'ok' && g.exact === true && game.getGame(gid).q_state === 'team', g);
  game.teamGuess(gid, p2, '100');
  s = host(gid);
  const sc = screen(gid);
  check('screen during the round: who guessed (answered), no heat / text / values', sc.team.answered.fire === 2 && sc.team.answered.ice === 1
    && sc.team.last[p1].heat === undefined && sc.team.last[p1].text === undefined && sc.team.last[p1].value === undefined
    && sc.team.log.every((e) => e.heat === undefined && e.value === undefined) && sc.team.best.fire === null, sc.team);
  check('host during the round: heat, pts, text', s.team.last[p1].text === '900' && s.team.last[p1].pts > 0 && near(s.team.last[p3].heat, 1), s.team.last);
  check('non-roster player (no team) → watch', game.teamGuess(gid, 999999, '1').status === 'watch');
  game.teamGuess(gid, p4, '969');
  check('not everyone guessed yet (p5) → still live', game.getGame(gid).q_state === 'team');
  game.teamGuess(gid, p5, '0');
  check('everyone guessed → team_end shortly after', await waitStage(gid, 'team_end'));
  s = host(gid);
  const L = s.team.last;
  const fireAvg = (L[p1].pts + L[p3].pts + L[p5].pts) / 3;
  const iceAvg = (L[p2].pts + L[p4].pts) / 2;
  const res = s.team.result;
  check('result: single, averages per team (unequal sizes), winner by avg, not timeout', res.single === true && res.timeout === false
    && near(res.teams.fire.avg, fireAvg) && near(res.teams.ice.avg, iceAvg) && res.teams.fire.size === 3 && res.teams.ice.size === 2
    && res.teams.fire.guessed === 3 && res.team === (fireAvg > iceAvg ? 'fire' : 'ice'), [res, fireAvg, iceAvg]);
  check('screen "all answered" flag at team_end', screen(gid).all_answered === true);
  const evening = (id) => db.prepare(`SELECT COALESCE(SUM(points), 0) AS s FROM answers WHERE game_id = ? AND player_id = ? AND question_id = ?`).get(gid, id, qn.id).s;
  check('evening points: every guesser gets the team avg; tguess rows carry no points', near(evening(p1), fireAvg) && near(evening(p5), fireAvg)
    && near(evening(p2), iceAvg) && rowsOf(gid, 'tguess').every((a) => a.points === 0) && rowsOf(gid, 'thit').length === 0, [evening(p1), fireAvg]);
  check('team rows: value = team, accuracy = personal acc', rowsOf(gid, 'team').length === 5 && near(rowsOf(gid, 'team').find((a) => a.player_id === p3).accuracy, 1)
    && rowsOf(gid, 'team').find((a) => a.player_id === p2).value === 2, rowsOf(gid, 'team'));
  check('evening score includes team points, chapter score does not', near(pOf(s, p3).evening_score - pOf(s, p3).chapter_score, fireAvg), pOf(s, p3));
  const sc2 = screen(gid);
  check('screen after the end: heat, pts, text revealed + result.teams', sc2.team.answer === 969 && sc2.team.last[p1].text === '900'
    && near(sc2.team.last[p3].heat, 1) && sc2.team.last[p1].pts > 0 && sc2.team.result.teams.fire.size === 3 && sc2.teams.rounds[0].single === true
    && near(sc2.teams.rounds[0].avg.fire, fireAvg), sc2.team);
  const tr = game.teamResult(gid, p2);
  check('teamResult (phone): avg points, single', tr.single === true && near(tr.points, iceAvg) && tr.mine === 'ice', tr);

  // נגמר הזמן: רק p1 ניחש – ממוצע האש = הנקודות שלו ÷ 3, הקרח 0
  s = await control(gid, 'next');
  check('second team item: no teams stage', s.stage === 'team' && s.team.final === false, s.stage);
  game.teamGuess(gid, p1, '400');
  const end0 = host(gid).team.end_at;
  await control(gid, 'pause');
  check('paused: guess → closed', game.teamGuess(gid, p2, '500').status === 'closed' && game.teamPhone(gid, p2).paused === true);
  await sleep(300);
  await control(gid, 'resume');
  check('resume: round end shifted by the pause', host(gid).team.end_at - end0 >= 290);
  setCur(gid, { end_at: Date.now() - 5000 });
  check('time up → team_end (server ticker)', await waitStage(gid, 'team_end'));
  s = host(gid);
  check('timeout: fire avg = p1 pts / 3, ice 0 → fire', s.team.result.timeout === true && s.team.result.team === 'fire'
    && near(s.team.result.teams.fire.avg, s.team.last[p1].pts / 3) && s.team.result.teams.ice.avg === 0, s.team.result);

  // אף אחד לא ניחש: אין מנצחת
  s = await control(gid, 'next');
  check('last team item: final flag', s.team.final === true);
  s = await control(gid, 'reveal');
  check('nobody guessed → tie, no winner, no points', s.stage === 'team_end' && s.team.result.team === null
    && !rowsOf(gid, 'team').some((a) => a.question_id === qz.id), s.team.result);
  check('teams.rounds keeps the no-winner round', s.teams.rounds.length === 3 && s.teams.rounds[2].team === null, s.teams);

  // חזרה אחורה: הסבב בוטל
  s = await control(gid, 'back');
  check('back: round result removed, stage idle', s.stage === 'idle' && s.index === 3 && s.teams.rounds.length === 2 && s.team.result === null
    && tstate(gid).rounds['3'] === undefined && tstate(gid).cur === null, [s.stage, s.teams.rounds]);
  s = await control(gid, 'jump', { index: 1 });
  check('jump back: rounds from there on removed, team points gone', s.teams.rounds.length === 0 && rowsOf(gid, 'team').length === 0
    && rowsOf(gid, 'tguess').length === 0, s.teams);

  // הדוח
  await control(gid, 'next');                 // מסך הקבוצות
  await control(gid, 'next');                 // הסבב
  game.teamGuess(gid, p2, '969');
  await control(gid, 'reveal');
  const rep = (await api('GET', `/api/games/${gid}/report`)).data;
  const r0 = rep.team_rounds && rep.team_rounds[0];
  check('report: team_rounds single + avg + personal scores, per-player team points', r0 && r0.single === true && r0.team === 'ice'
    && r0.scores[p2] && near(r0.scores[p2].acc, 1) && r0.scores[p2].pts > 0 && r0.scores[p2].text === '969' && r0.players.ice === 2
    && near(rep.players.find((p) => p.id === p2).team_points, r0.avg.ice) && rep.items.find((i) => i.question_id === qn.id).mode === 'team', r0);
  await control(gid, 'end');
}

// סבב מילה: הלוח = boardFor של המשחק, הקשות לא תקינות, ניחוש אחד, פגיעה לא מסיימת, טקסט + סימונים בסוף
async function wordRound(qw) {
  const gid = await newGame('מילה', [T(qw.id)], { team_who: 'all' });
  await control(gid, 'start');
  const [p1, p2] = join(gid, 2);
  await control(gid, 'chapter');
  await control(gid, 'next');                 // מסך הקבוצות
  let s = await control(gid, 'next');
  const board = teams.boardFor('גחלת', 'שרמ', '', `${gid}:${qw.id}`);
  check('word round: 9 tiles = boardFor(game:question), length 4, no burn', s.stage === 'team' && s.team.tiles.join() === board.tiles.join()
    && s.team.length === 4 && s.team.burn_sec === 0 && s.team.next_burn_at === null && s.team.word === 'גחלת', s.team);
  check('question.board on the screen = the same tiles, no word', screen(gid).question.board.tiles.join() === board.tiles.join()
    && screen(gid).question.board.length === 4 && screen(gid).question.word === null && screen(gid).team.word === null && screen(gid).team.ans === null);
  check('teamPhone: word length 4', game.teamPhone(gid, p1).length === 4 && game.teamPhone(gid, p1).digits === null);
  const key = board.ans.map((i) => i + 1).join('');
  check('word: wrong length / digit 0 → invalid', game.teamGuess(gid, p1, '123').status === 'invalid' && game.teamGuess(gid, p1, '1230').status === 'invalid');
  const decoy = [0, 1, 2, 3, 4, 5, 6, 7, 8].find((i) => !board.ans.includes(i)) + 1;
  const partial = `${board.ans[0] + 1}${board.ans[1] + 1}${decoy}${decoy}`;
  let g = game.teamGuess(gid, p1, partial);
  check('word: 2 of 4 in place = 0.5', g.status === 'ok' && near(g.heat, 0.5) && g.marks.join() === 'hit,hit,miss,miss', g);
  g = game.teamGuess(gid, p2, key);
  check('word exact: ok (single – no early end)', g.status === 'ok' && g.exact === true && g.text === 'גחלת', g);
  check('both guessed → team_end', await waitStage(gid, 'team_end'));
  s = screen(gid);
  check('after the end: word, texts and marks', s.team.word === 'גחלת' && s.team.last[p2].text === 'גחלת' && s.team.last[p1].marks.length === 4
    && s.question.word === 'גחלת' && s.team.result.team === 'ice', s.team);
  s = await control(gid, 'next');
  check('team-only chapter ends without a chapter winner', s.stage === 'chapter_end' && s.chapter.winner_id === null && s.chapter.team_only === true, s.chapter);
  await control(gid, 'end');
}

// סבב מילה עם קוד תשובה קבוע: הלוח לפי הקוד; המנחה רואה את הקוד, המסך – לא
async function codeRound() {
  const qc = await mkQ(WORD({ text: 'עם קוד', code: '3175' }));
  const gid = await newGame('קוד', [T(qc.id)], { team_who: 'all' });
  await control(gid, 'start');
  join(gid, 2);
  await control(gid, 'chapter');
  let s = await control(gid, 'next');         // מסך הקבוצות
  check('code: host sees the code before the round opens, screen does not', s.team?.code === '3175' && screen(gid).team?.code == null, [s.team?.code]);
  s = await control(gid, 'next');
  check('code round: board by the code (ג→3, ח→1, ל→7, ת→5)', s.stage === 'team' && s.team.ans.map((i) => i + 1).join('') === '3175'
    && s.team.tiles[2] === 'ג' && s.team.tiles[0] === 'ח' && s.team.tiles[6] === 'ל' && s.team.tiles[4] === 'ת', s.team);
  await control(gid, 'end');
}

// פרק עם הדחות: השאלה הקבוצתית לא נספרת בשאלות ההדחה. "רק פעילים" – מי שהודח צופה
async function eliminations(qn) {
  const opts = [{ text: 'נכון', percent: 100 }, { text: 'לא', percent: 0 }];
  const q1 = await mkQ({ text: 'הדחה 1', type: 'choice', options: opts });
  const q2 = await mkQ({ text: 'הדחה 2', type: 'choice', options: opts });
  const qb = await mkQ({ text: 'בום', type: 'boom', target: 1234 });
  const gid = await newGame('הדחות', [{ question_id: q1.id, chapter: 1 }, T(qn.id),
    { question_id: q2.id, chapter: 1 }, { question_id: qb.id, chapter: 1 }], { finalists: 2, team_who: 'active' });
  const d = (await api('GET', `/api/games/${gid}`)).data;
  check('game detail: elim questions exclude the team item', d.chapters[0].elim === 2 && d.chapters[0].teams === 1 && d.chapters[0].team_only === false, d.chapters[0]);
  await control(gid, 'start');
  const ids = join(gid, 6);
  await control(gid, 'chapter');
  let s = await control(gid, 'next');
  check('elim_left counts only scored questions (2)', s.chapter.elim_left === 2, s.chapter);
  ids.slice(0, 4).forEach((pid) => game.submit(gid, pid, q1.id, 'answer', 1));
  ids.slice(4).forEach((pid) => game.submit(gid, pid, q1.id, 'answer', 2));
  await control(gid, 'close');
  s = await control(gid, 'reveal');
  const out = s.players.filter((p) => p.status === 'eliminated').map((p) => p.id);
  check('quota by 2 elim questions: 2 out', out.length === 2 && s.elimination.quota === 2, s.elimination);
  await control(gid, 'next');                 // מסך הקבוצות
  s = await control(gid, 'next');
  check('active only: eliminated players are not in the round', s.team.players.length === 4 && out.every((id) => !s.team.players.includes(id)), s.team.players);
  check('eliminated player: watch', game.teamGuess(gid, out[0], '5').status === 'watch' && game.teamPhone(gid, out[0]).role === 'watch');
  game.teamGuess(gid, ids[0], '969');
  await control(gid, 'reveal');
  s = await control(gid, 'next');
  check('after the team item: next elim question, statuses unchanged', s.stage === 'open' && s.index === 2
    && s.players.filter((p) => p.status === 'active').length === 4 && s.chapter.elim_left === 1, [s.stage, s.chapter]);
  // בום במשחק עם קבוצות: תג הקבוצה של כל שחקן גמר
  ids.slice(0, 2).forEach((pid) => game.submit(gid, pid, q2.id, 'answer', 1));
  await control(gid, 'close');
  await control(gid, 'reveal');
  s = await control(gid, 'next');
  check('boom in a game with teams: boom.teams = {finalist: team}', s.stage === 'boom' && s.boom.finalists.length >= 2
    && s.boom.finalists.every((pid) => s.boom.teams[pid] === teamOf(gid, pid)), s.boom);
  await control(gid, 'end');
}

async function run() {
  pure();
  require('../server.js');
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch(BASE + '/api/health')).ok) break; } catch { /* עוד לא עלה */ }
    await sleep(100);
  }
  game = require('../services/game');
  db = require('../db').db;
  await api('POST', '/api/login', { password: 'pw' });
  const { qn, qw } = await bank();
  await gating(qn);
  await assignment(qn, qw);
  await numberRound(qn);
  await wordRound(qw);
  await codeRound();
  await eliminations(qn);
  const gl = (await api('GET', '/api/games')).data;
  check('games list: team_count', gl.find((x) => x.name === 'מספר')?.team_count === 3, gl.map((x) => [x.name, x.team_count]));
}

(async () => {
  try {
    await run();
  } catch (err) {
    console.error(err);
    results.push({ name: 'crash', ok: false });
  }
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed}/${results.length} teams checks passed`);
  process.exit(failed ? 1 : 0);
})();
