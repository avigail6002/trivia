// איפוס נקודות של שחקנים במשחק, ושחקנים שמשויכים למשחק חדש מתחילים בו מ-0.
// מסד זמני ופורט 3986 – לא נוגע במסד האמיתי. הפעלה: node tests/reset-points.js
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const PORT = 3986;
const BASE = `http://127.0.0.1:${PORT}`;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'trivia-points-'));
const ENV = {
  ...process.env, PORT: String(PORT), PASSWORD_POLICY: 'test', QUESTION_FLOW: 'off', DB_FILE: path.join(TMP, 't.db'), ADMIN_PASSWORD: 'pw', ADMIN_EMAIL: 'boss@test.local',
  SESSION_SECRET: 's', YEMOT_TOKEN: 'tok', YEMOT_WAIT_SEC: '4', YEMOT_QUIET: '1', PUBLIC_URL: 'http://app.test',
  BREVO_API_KEY: '', NODE_ENV: 'test', PAYMENT_PROVIDER: 'mock',
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, c, d) => { results.push(Boolean(c)); console.log(`${c ? 'PASS' : 'FAIL'}  ${name}${c ? '' : '  →  ' + JSON.stringify(d).slice(0, 600)}`); };

class Client {
  constructor() { this.cookie = ''; }
  async api(method, url, body) {
    const opts = { method, headers: { cookie: this.cookie } };
    if (body !== undefined) { opts.body = JSON.stringify(body); opts.headers['content-type'] = 'application/json'; }
    const res = await fetch(BASE + url, opts);
    const set = res.headers.getSetCookie();
    if (set.length) this.cookie = set.map((c) => c.split(';')[0]).join('; ');
    const text = await res.text();
    try { return { status: res.status, data: JSON.parse(text) }; } catch { return { status: res.status, data: text }; }
  }
  get(u) { return this.api('GET', u); }
  post(u, b = {}) { return this.api('POST', u, b); }
}

// שיחה מימות: מחייג, מקיש את הקוד, ואפשר להמשיך ללחוץ
class Phone {
  constructor(phone, callId) { this.base = [['ApiCallId', callId], ['ApiPhone', phone], ['token', 'tok']]; this.pairs = []; }
  async send() {
    this.last = await (await fetch(`${BASE}/yemot?${new URLSearchParams([...this.base, ...this.pairs])}`)).text();
    this.lastVar = (this.last.match(/read=[^=]*=([^,]+),/) || [])[1];
    return this.last;
  }
  press(v) { if (this.lastVar) this.pairs.push([this.lastVar, String(v)]); return this.send(); }
  async join(code) { await this.send(); return this.press(code); }
  hangup() { return fetch(`${BASE}/yemot?${new URLSearchParams([...this.base, ...this.pairs, ['hangup', 'yes']])}`).then((r) => r.text()); }
}

let child = null;
async function startServer() {
  child = spawn(process.execPath, ['server.js'], { cwd: ROOT, env: ENV, stdio: ['ignore', 'pipe', 'pipe'] });
  child.log = '';
  child.stdout.on('data', (d) => { child.log += d; });
  child.stderr.on('data', (d) => { child.log += d; });
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch(BASE + '/api/health')).ok) return; } catch { /* עוד לא עלה */ }
    await sleep(200);
  }
  throw new Error('server did not start');
}

async function run() {
  const admin = new Client(); const B = new Client();
  await admin.post('/api/login', { password: 'pw' });
  await B.post('/api/signup', { name: 'ב', email: 'b@test.local', password: 'password2', accept: true });
  const host = async (gid) => (await admin.get(`/api/games/${gid}/host`)).data;
  const byName = (h, name) => h.players.find((p) => p.name === name);
  // מחכה עד שהשאלה פתוחה למענה (אחרי שלבי ההצגה, אם יש)
  const untilStage = async (gid, stage) => {
    for (let i = 0; i < 60; i++) { if ((await host(gid)).stage === stage) return true; await sleep(250); }
    return false;
  };
  const resetPts = (gid, body = {}, c = admin) => c.post(`/api/games/${gid}/players/reset-points`, body);

  const choice = (await admin.post('/api/questions', { text: 'שאלה', type: 'choice', options: [{ text: 'א', percent: 100 }, { text: 'ב', percent: 0 }] })).data;
  const boom = (await admin.post('/api/questions', { text: 'מספר סודי', type: 'boom', target: 4321 })).data;
  const gX = (await admin.post('/api/games', { name: 'ערב ראשון', question_ids: [choice.id, boom.id] })).data;
  await admin.post(`/api/games/${gX.id}/players`, { players: [{ name: 'ראובן', phone: '0521111111' }, { name: 'שמעון', phone: '0522222222' }] });

  // ---------- משחק ראשון: צוברים נקודות (שאלה + בום שמוכרע בפגיעה) ----------
  await admin.post(`/api/games/${gX.id}/start`);
  const codeX = (await admin.get(`/api/games/${gX.id}`)).data.join_code;
  const p1 = new Phone('0521111111', 'x1');
  const p2 = new Phone('0522222222', 'x2');
  await p1.join(codeX);
  await p2.join(codeX);
  let h = await host(gX.id);
  check('lobby: nothing to reset yet', (await resetPts(gX.id)).data.reset === 0, h.players);
  await admin.post(`/api/games/${gX.id}/chapter`);
  await admin.post(`/api/games/${gX.id}/next`);
  check('question opens', await untilStage(gX.id, 'open'));
  let r = await resetPts(gX.id);
  check('no reset while answers are open', r.status === 400 && /באמצע/.test(r.data.error), r);
  await p1.send(); await p1.press('1');
  await p2.send(); await p2.press('1');
  await admin.post(`/api/games/${gX.id}/reveal`);
  h = await host(gX.id);
  const id1 = byName(h, 'ראובן').id;
  const id2 = byName(h, 'שמעון').id;
  check('both scored on the question', byName(h, 'ראובן').evening_score > 0 && byName(h, 'שמעון').evening_score > 0, h.players);

  await admin.post(`/api/games/${gX.id}/next`);
  check('boom runs', await untilStage(gX.id, 'boom'));
  r = await resetPts(gX.id);
  check('no reset while the boom runs', r.status === 400, r);
  await p1.send();
  await p1.press('4321');
  h = await host(gX.id);
  const winner = byName(h, 'ראובן');
  check('boom won: chapter_end, win + bonus in the evening score', h.stage === 'chapter_end' && winner.chapter_wins === 1 && winner.evening_score > 500, { stage: h.stage, winner });
  const pointsX2 = byName(h, 'שמעון').evening_score;
  const totalOf = async (q, pid) => (await admin.get('/api/players' + q)).data.find((p) => p.id === pid)?.total_points;
  const totals = [await totalOf(`?game=${gX.id}`, id1), await totalOf('', id1), await totalOf('?owner=all', id1)];
  check('players page: the boom bonus is counted, same as the host board (one game / mine / all)', totals.every((t) => Math.abs(t - winner.evening_score) < 1e-6), { totals, evening: winner.evening_score });
  await p1.hangup(); await p2.hangup();
  await admin.post(`/api/games/${gX.id}/end`);

  // ---------- משחק חדש עם השחקנים הקודמים: מתחילים מ-0 ----------
  const gY = (await admin.post('/api/games', { name: 'ערב שני', question_ids: [choice.id] })).data;
  r = await admin.post(`/api/games/${gY.id}/players`, { player_ids: [id1, id2] });
  check('previous players imported to the new game', r.data.added === 2, r);
  let pl = (await admin.get(`/api/players?game=${gY.id}`)).data;
  check('players page (new game): 0 points', pl.length === 2 && pl.every((p) => p.total_points === 0), pl);
  pl = (await admin.get(`/api/players?game=${gX.id}`)).data;
  check('players page (old game): points kept there', pl.every((p) => p.total_points > 0), pl);
  await admin.post(`/api/games/${gY.id}/start`);
  const codeY = (await admin.get(`/api/games/${gY.id}`)).data.join_code;
  const p1y = new Phone('0521111111', 'y1');
  await p1y.join(codeY);
  await admin.post(`/api/games/${gY.id}/chapter`);
  h = await host(gY.id);
  const inY = byName(h, 'ראובן');
  check('host (new game): joined with 0 points and no wins', inY && inY.evening_score === 0 && inY.chapter_score === 0 && inY.chapter_wins === 0, inY);
  await p1y.hangup();

  // ---------- איפוס ----------
  check('other account cannot reset', (await resetPts(gX.id, {}, B)).status === 404);
  check('bad player list → 400', (await resetPts(gX.id, { player_ids: 'x' })).status === 400);
  const answersBefore = (await admin.get(`/api/games/${gX.id}/report`)).data.answers.length;
  r = await resetPts(gX.id, { player_ids: [id1] });
  h = await host(gX.id);
  const rep = (await admin.get(`/api/games/${gX.id}/report`)).data;
  check('reset one player: that score is 0, the other player keeps theirs', r.data.reset === 1 && byName(h, 'ראובן').evening_score === 0
    && Math.abs(byName(h, 'שמעון').evening_score - pointsX2) < 1e-6, { r: r.data, players: h.players });
  check('answers and chapter win are kept, boom bonus zeroed', rep.answers.length === answersBefore && rep.answers.filter((a) => a.player_id === id1).every((a) => a.points === 0)
    && byName(h, 'ראובן').chapter_wins === 1 && rep.chapters.every((c) => c.winner_bonus === 0), { n: rep.answers.length, answersBefore, chapters: rep.chapters });
  check('resetting again changes nothing', (await resetPts(gX.id, { player_ids: [id1] })).data.reset === 0);
  check('a player who is not in the game is ignored', (await resetPts(gX.id, { player_ids: [99999] })).data.reset === 0);
  r = await resetPts(gX.id);
  h = await host(gX.id);
  check('reset all: everyone at 0', r.data.reset === 1 && h.players.every((p) => p.evening_score === 0), { r: r.data, players: h.players });

  // ---------- איפוס מדף השחקנים: בכל המשחקים של השחקן ----------
  const gZ = (await admin.post('/api/games', { name: 'ערב שלישי', question_ids: [choice.id] })).data;
  await admin.post(`/api/games/${gZ.id}/players`, { player_ids: [id1, id2] });
  await admin.post(`/api/games/${gZ.id}/start`);
  const codeZ = (await admin.get(`/api/games/${gZ.id}`)).data.join_code;
  const z1 = new Phone('0521111111', 'z1');
  const z2 = new Phone('0522222222', 'z2');
  await z1.join(codeZ); await z2.join(codeZ);
  await admin.post(`/api/games/${gZ.id}/chapter`);
  await admin.post(`/api/games/${gZ.id}/next`);
  check('game 3: question opens', await untilStage(gZ.id, 'open'));
  await z1.send(); await z1.press('1');
  await z2.send(); await z2.press('1');
  const resetEvery = (body, c = admin) => c.post('/api/players/reset-points', body);
  check('every game: bad list → 400', (await resetEvery({ ids: 'x' })).status === 400);
  check('every game: "all" is admin-only', (await resetEvery({ ids: [id1], all: true }, B)).status === 403);
  r = await resetEvery({ ids: [id1] });
  check('every game: a game mid-question is skipped and reported', r.status === 200 && r.data.busy.length === 1 && r.data.busy[0] === 'ערב שלישי' && r.data.reset === 0, r);
  await admin.post(`/api/games/${gZ.id}/reveal`);
  check('other account: nothing of mine to reset', (await resetEvery({ ids: [id1, id2] }, B)).data.reset === 0);
  h = await host(gZ.id);
  check('game 3: both scored', byName(h, 'ראובן').evening_score > 0 && byName(h, 'שמעון').evening_score > 0, h.players);
  r = await resetEvery({ ids: [id1] });
  h = await host(gZ.id);
  check('every game: one player reset, the other keeps the points', r.data.reset === 1 && r.data.games === 1 && !r.data.busy.length
    && byName(h, 'ראובן').evening_score === 0 && byName(h, 'שמעון').evening_score > 0, { r: r.data, players: h.players });
  pl = (await admin.get('/api/players')).data;
  check('players page (all my games): the reset player is at 0', pl.find((p) => p.id === id1)?.total_points === 0 && pl.find((p) => p.id === id2)?.total_points > 0, pl);
  r = await resetEvery({ ids: [id1, id2], all: true });
  pl = (await admin.get('/api/players?owner=all')).data;
  check('every game (all): everyone at 0', r.data.reset === 1 && pl.every((p) => p.total_points === 0), { r: r.data, pl });
  await z1.hangup(); await z2.hangup();

  // ---------- שחקן שכל הנקודות שלו הן בונוס הבום ----------
  const gB = (await admin.post('/api/games', { name: 'רק בום', question_ids: [boom.id] })).data;
  await admin.post(`/api/games/${gB.id}/players`, { player_ids: [id1, id2] });
  await admin.post(`/api/games/${gB.id}/start`);
  const codeB = (await admin.get(`/api/games/${gB.id}`)).data.join_code;
  const b1 = new Phone('0521111111', 'b1');
  const b2 = new Phone('0522222222', 'b2');
  await b1.join(codeB); await b2.join(codeB);
  await admin.post(`/api/games/${gB.id}/chapter`);
  await admin.post(`/api/games/${gB.id}/next`);
  await untilStage(gB.id, 'boom');
  await b1.send(); await b1.press('4321');
  check('bonus only: players page shows the 500 bonus', await totalOf(`?game=${gB.id}`, id1) === 500 && await totalOf('', id1) === 500, await totalOf('', id1));
  r = await resetEvery({ ids: [id1] });
  check('bonus only: reset from the players page → 0', r.data.reset === 1 && await totalOf('', id1) === 0
    && byName(await host(gB.id), 'ראובן').evening_score === 0, r);
  await b1.hangup(); await b2.hangup();
}

(async () => {
  try {
    await startServer();
    await run();
  } catch (err) {
    check('no exception', false, err.stack);
  } finally {
    if (child) child.kill();
    const failed = results.filter((ok) => !ok).length;
    if (failed && child) console.log('---- server log ----\n' + child.log.slice(-3000));
    console.log(`\n${results.length - failed}/${results.length} reset-points checks passed`);
    await sleep(300);
    try { fs.rmSync(TMP, { recursive: true, force: true }); } catch { /* קובץ נעול */ }
    process.exit(failed ? 1 : 0);
  }
})();
