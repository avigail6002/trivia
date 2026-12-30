// רישום שחקנים מראש למשחק, שיוך לכמה משחקים ומחיקה מרובה.
// מסד זמני ופורט 3978 – לא נוגע במסד האמיתי. הפעלה: node tests/roster.js
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const PORT = 3978;
const BASE = `http://127.0.0.1:${PORT}`;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'trivia-roster-'));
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
  put(u, b = {}) { return this.api('PUT', u, b); }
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
  const admin = new Client(); const A = new Client(); const B = new Client();
  await admin.post('/api/login', { password: 'pw' });
  await A.post('/api/signup', { name: 'א', email: 'a@test.local', password: 'password1', accept: true });
  await B.post('/api/signup', { name: 'ב', email: 'b@test.local', password: 'password2', accept: true });
  await admin.put('/api/admin/settings', { trial_enabled: true, trial_players: 5 });
  const mk = async (c, name) => {
    const q = (await c.post('/api/questions', { text: 'שאלה', type: 'choice', options: [{ text: 'א', percent: 100 }, { text: 'ב', percent: 0 }] })).data;
    return (await c.post('/api/games', { name, question_ids: [q.id] })).data;
  };
  const list = async (c, q = '') => (await c.get(`/api/players${q}`)).data;

  // ---------- הוספה לטיוטה ----------
  const g1 = await mk(admin, 'ערב ראשון');
  const g2 = await mk(admin, 'ערב שני');
  let r = await admin.post(`/api/games/${g1.id}/players`, { players: [
    { name: 'ישראל ישראלי', phone: '052-1111111' }, { name: 'משה כהן', phone: '+972522222222' }, { name: 'לוי יצחק', phone: '523333333' },
    { name: 'ישראל שוב', phone: '0521111111' }, { name: 'בלי טלפון', phone: '12' }, { name: '', phone: '0524444444' }] });
  check('adds 3 players, normalises phones, reports bad rows', r.status === 200 && r.data.added === 3 && r.data.already === 1 && r.data.errors.length === 2, r);
  check('same number under another name keeps the registered name', r.data.kept.length === 1 && r.data.kept[0].kept === 'ישראל ישראלי', r.data.kept);
  let pl = await list(admin, `?game=${g1.id}`);
  check('game list shows them as waiting', pl.length === 3 && pl.every((p) => p.waiting && p.games_count === 1 && !p.has_results), pl);
  check('phones are stored in one form', pl.map((p) => p.phone).sort().join() === '0521111111,0522222222,0523333333', pl.map((p) => p.phone));
  check('my-players list includes them; none-list does not', (await list(admin)).length === 3 && (await list(admin, '?owner=none')).length === 0);
  let h = (await admin.get(`/api/games/${g1.id}/host`)).data;
  check('host: waiting, not counted as participants', h.waiting.length === 3 && h.players.length === 0 && h.counts.players === 0, { w: h.waiting.length, p: h.players.length });
  const summary = (await admin.get('/api/games')).data.find((g) => g.id === g1.id);
  check('games list: waiting_count', summary.waiting_count === 3 && summary.player_count === 0, summary);

  // ---------- שיוך למשחק נוסף ----------
  const id1 = pl.find((p) => p.name === 'ישראל ישראלי').id;
  const id2 = pl.find((p) => p.name === 'משה כהן').id;
  const id3 = pl.find((p) => p.name === 'לוי יצחק').id;
  r = await admin.post(`/api/games/${g2.id}/players`, { player_ids: [id1, id2, 99999] });
  check('assign existing players to a second game', r.data.added === 2 && r.data.errors.length === 1, r);
  check('they are in both games', (await list(admin, `?game=${g2.id}`)).length === 2 && (await list(admin, `?game=${g1.id}`)).length === 3);
  check('games_count = 2', (await list(admin)).find((p) => p.id === id1).games_count === 2);
  check('assigning again adds nothing', (await admin.post(`/api/games/${g2.id}/players`, { player_ids: [id1] })).data.already === 1);
  r = await admin.post(`/api/games/${g2.id}/players/remove`, { player_ids: [id2] });
  check('remove from one game keeps the player in the other', r.data.removed === 1 && (await list(admin, `?game=${g2.id}`)).length === 1 && (await list(admin, `?game=${g1.id}`)).length === 3, r);

  // ---------- התקשרות ----------
  await admin.post(`/api/games/${g1.id}/start`);
  const code = (await admin.get(`/api/games/${g1.id}`)).data.join_code;
  const ph1 = new Phone('0521111111', 'r1');
  const out = await ph1.join(code);
  check('pre-registered caller joins with the code', out.includes('הצטרפתם'), out);
  h = (await admin.get(`/api/games/${g1.id}/host`)).data;
  check('recognised by name, no longer waiting', h.players.length === 1 && h.players[0].name === 'ישראל ישראלי' && h.waiting.length === 2, h.players);
  await admin.post(`/api/games/${g1.id}/chapter`);
  h = (await admin.get(`/api/games/${g1.id}/host`)).data;
  check('chapter starts only with those who called', h.players.length === 1 && h.counts.active === 1, h.counts);
  r = await admin.post(`/api/games/${g1.id}/players/remove`, { player_ids: [id1] });
  check('a player who joined is not removed from the game', r.data.removed === 0 && (await list(admin, `?game=${g1.id}`)).length === 3, r);
  await admin.post(`/api/games/${g1.id}/next`);
  h = (await admin.get(`/api/games/${g1.id}/host`)).data;
  await ph1.send();
  await ph1.press('1');
  check('answer is recorded', (await admin.get(`/api/games/${g1.id}/report`)).data.answers.length === 1, h.stage);

  // ---------- מחיקה מרובה ----------
  r = await admin.post('/api/players/bulk-delete', { ids: [id1], with_results: true });
  check('player in a live game is not deleted', r.data.deleted === 0 && /פעיל/.test(r.data.skipped[0].reason), r);
  await ph1.hangup();
  await admin.post(`/api/games/${g1.id}/end`);
  r = await admin.post(`/api/games/${g1.id}/players`, { players: [{ name: 'מאחר', phone: '0529999999' }] });
  check('cannot add to an ended game', r.status === 400, r);
  r = await admin.post('/api/players/bulk-delete', { ids: [id1, id3] });
  check('without with_results: only those who did not play', r.data.deleted === 1 && r.data.skipped.length === 1 && r.data.skipped[0].id === id1, r);
  check('has_results marks who played', (await list(admin)).find((p) => p.id === id1).has_results === true);
  r = await admin.post('/api/players/bulk-delete', { ids: [id1, id2, id2], with_results: true });
  check('with_results: deletes the rest', r.data.deleted === 2 && (await list(admin, '?owner=all')).length === 0, r);
  check('their results are gone', (await admin.get(`/api/games/${g1.id}/report`)).data.answers.length === 0);

  // ---------- הפרדה בין לקוחות ----------
  const gA = await mk(A, 'של א');
  const gB = await mk(B, 'של ב');
  r = await A.post(`/api/games/${gA.id}/players`, { players: [{ name: 'סוד של א', phone: '0531111111' }, { name: 'עוד של א', phone: '0532222222' }] });
  check('customer adds players to own game', r.data.added === 2, r);
  const [pa] = await list(A);
  check('B cannot add to A game → 404', (await B.post(`/api/games/${gA.id}/players`, { players: [{ name: 'x', phone: '0533333333' }] })).status === 404);
  check('B cannot remove from A game → 404', (await B.post(`/api/games/${gA.id}/players/remove`, { player_ids: [pa.id] })).status === 404);
  r = await B.post(`/api/games/${gB.id}/players`, { players: [{ name: 'ניחוש', phone: pa.phone }] });
  check('B adds a number that A already has, and learns nothing about it', r.data.added === 1 && !r.data.errors.length && !r.data.kept.length && !JSON.stringify(r.data).includes('של א'), r);
  const inB = (await list(B))[0];
  check('B sees the name B typed', inB?.name === 'ניחוש' && !inB.avatar.url && inB.avatar_text === '', inB);
  check('A still sees the name A typed', (await list(A)).find((p) => p.id === pa.id).name === pa.name);
  check('host of B: waiting under the name B typed', (await B.get(`/api/games/${gB.id}/host`)).data.waiting.map((p) => p.name).join() === 'ניחוש');
  r = await B.put(`/api/players/${pa.id}`, { name: 'ניחוש חדש', phone: pa.phone, avatar_text: '🔥', avatar_color: '#D35400' });
  check('B renames only for B', r.status === 200 && r.data.name === 'ניחוש חדש' && r.data.avatar_text === '🔥', r);
  const seenA = (await list(A)).find((p) => p.id === pa.id);
  check('A is not affected by B edit', seenA.name === pa.name && seenA.avatar_text === '', seenA);
  r = await B.put(`/api/players/${pa.id}`, { name: 'ניחוש חדש', phone: '0539999999' });
  check('B corrects the phone: only for B', r.status === 200 && (await list(B)).map((p) => p.phone).join() === '0539999999' && (await list(A)).some((p) => p.phone === pa.phone), r);
  r = await B.put(`/api/players/${r.data.id}`, { name: 'ניחוש חדש', phone: pa.phone });
  check('B moves to a number that A has: works, no hint', r.status === 200 && r.data.phone === pa.phone && !JSON.stringify(r.data).includes('של א'), r);
  r = await B.post('/api/players/auto-icons', { ids: [pa.id], replace: true });
  check('auto icons for B stay with B', r.data.assigned === 1 && (await list(A)).find((p) => p.id === pa.id).avatar_text === '', r);
  r = await B.post('/api/players/bulk-delete', { ids: [pa.id], with_results: true });
  check('B deletes: gone from B only', r.data.deleted === 1 && (await list(B)).length === 0 && (await list(A)).length === 2, r);
  r = await admin.post(`/api/games/${gB.id}/players`, { players: [{ name: 'דרך המנהלת', phone: pa.phone }] });
  check('admin adds it to B game: B sees the typed name', r.data.added === 1 && (await list(B))[0]?.name === 'דרך המנהלת' && (await list(A)).find((p) => p.id === pa.id).name === pa.name, r);
  // מתקשר ומקיש את הקוד של ב: מופיע אצל ב בשם שלו שם
  const sharedCall = new Phone(pa.phone, 'shared1');
  await sharedCall.send();
  const out2 = await sharedCall.press((await admin.get(`/api/games/${gB.id}/host`)).data.join_code || gB.join_code);
  h = (await admin.get(`/api/games/${gB.id}/host`)).data;
  check('caller appears in B game under B name', h.players.map((p) => p.name).join() === 'דרך המנהלת', { out2, p: h.players, w: h.waiting });
  await sharedCall.hangup();
  await admin.post(`/api/games/${gB.id}/reset`);
  await admin.post(`/api/games/${gB.id}/players/remove`, { player_ids: [pa.id] });
  r = await B.post(`/api/games/${gB.id}/players`, { player_ids: [pa.id] });
  check('B cannot assign A player by id', r.data.added === 0 && (await list(B)).length === 0, r);
  r = await B.post('/api/players/bulk-delete', { ids: [pa.id], with_results: true });
  check('B cannot bulk-delete A players', r.data.deleted === 0 && !JSON.stringify(r.data).includes('של א') && (await list(A)).length === 2, r);
  check('anonymous cannot bulk-delete', (await new Client().post('/api/players/bulk-delete', { ids: [pa.id] })).status === 401);
  check('A edits a pre-registered player', (await A.put(`/api/players/${pa.id}`, { name: 'שם מתוקן', phone: pa.phone })).status === 200);

  // מספר שנשאר אחרי מחיקת משחק: נרשם מחדש בשם שהוקלד, בלי לחשוף את השם הקודם
  await A.api('DELETE', `/api/games/${gA.id}`);
  r = await B.post(`/api/games/${gB.id}/players`, { players: [{ name: 'אורח של ב', phone: pa.phone }] });
  check('freed number is registered under the new name', r.data.added === 1 && !r.data.kept.length && (await list(B))[0].name === 'אורח של ב', r);

  // ---------- מגבלת החבילה לא נעקפת ----------
  const gC = await mk(A, 'מגבלה');
  await A.post(`/api/games/${gC.id}/players`, { players: Array.from({ length: 8 }, (_, i) => ({ name: `מוזמן ${'אבגדהוזח'[i]}`, phone: `054000000${i}` })) });
  r = await A.post(`/api/games/${gC.id}/start`);
  check('trial game: 5 participants, 8 pre-registered', r.data.max_players === 5 && r.data.waiting.length === 8, r.data && { m: r.data.max_players, w: r.data.waiting?.length });
  const codeC = (await A.get(`/api/games/${gC.id}`)).data.join_code;
  for (let i = 0; i < 5; i++) await new Phone(`054000000${i}`, `cap${i}`).join(codeC);
  const full = await new Phone('0540000005', 'cap5').join(codeC);
  check('pre-registration does not bypass the package limit', full.includes('המשחק מלא'), full);
  await A.post(`/api/games/${gC.id}/reset`);
  h = (await A.get(`/api/games/${gC.id}/host`)).data;
  check('full reset keeps the guest list', h.players.length === 0 && h.waiting.length === 8, { p: h.players.length, w: h.waiting.length });
  r = await A.post(`/api/games/${gC.id}/players`, { players: [] });
  check('empty list → 400', r.status === 400, r);

  // ---------- בחירת אייקונים אוטומטית ----------
  const ICONS = require('../shared/icons.json');
  const iconOf = (t) => ICONS.find((i) => i.e === t);
  const inC = async () => list(A, `?game=${gC.id}`);
  let cs = await inC();
  const [first, ...rest] = cs;
  await A.put(`/api/players/${first.id}`, { name: first.name, phone: first.phone, avatar_text: '🔥' });
  r = await A.post('/api/players/auto-icons', { ids: rest.map((p) => p.id), game_id: gC.id });
  cs = await inC();
  const icons = cs.map((p) => p.avatar_text);
  check('auto icons: every player gets an icon from the list', r.status === 200 && r.data.assigned === 7 && cs.every((p) => iconOf(p.avatar_text)), r.data);
  check('auto icons: no two players in the game share one (incl. a hand-picked one)', new Set(icons).size === icons.length && icons.filter((e) => e === '🔥').length === 1, icons);
  check('auto icons: the colour is the icon colour', cs.filter((p) => p.id !== first.id).every((p) => p.avatar_color.toUpperCase() === iconOf(p.avatar_text).c.toUpperCase()), cs.map((p) => p.avatar_color));
  r = await A.post('/api/players/auto-icons', { ids: cs.map((p) => p.id), game_id: gC.id });
  check('auto icons again: those with an icon keep it', r.data.assigned === 0 && r.data.kept === 8 && (await inC()).map((p) => p.avatar_text).join() === icons.join(), r.data);
  r = await A.post('/api/players/auto-icons', { ids: cs.map((p) => p.id), game_id: gC.id, replace: true });
  const again = (await inC()).map((p) => p.avatar_text);
  check('auto icons replace: new icons for all, still unique', r.data.assigned === 8 && again.every(iconOf) && new Set(again).size === 8, { r: r.data, again });
  r = await B.post('/api/players/auto-icons', { ids: cs.map((p) => p.id), replace: true });
  check('B cannot change icons of A players', r.status === 200 && r.data.assigned === 0 && (await inC()).map((p) => p.avatar_text).join() === again.join(), r.data);
  check('auto icons with another account game → 404', (await B.post('/api/players/auto-icons', { ids: [], game_id: gC.id })).status === 404);
  check('anonymous cannot auto-assign icons', (await new Client().post('/api/players/auto-icons', { ids: [cs[0].id] })).status === 401);

  // יותר שחקנים מאייקונים: מי שלא נשאר לו אייקון פנוי – מדווח
  const gBig = await mk(admin, 'ערב גדול');
  const many = Array.from({ length: ICONS.length + 2 }, (_, i) => ({ name: `אורח ${i + 1}`, phone: `055${String(i).padStart(7, '0')}` }));
  await admin.post(`/api/games/${gBig.id}/players`, { players: many });
  const big = await list(admin, `?game=${gBig.id}`);
  r = await admin.post('/api/players/auto-icons', { ids: big.map((p) => p.id), game_id: gBig.id });
  const bigIcons = (await list(admin, `?game=${gBig.id}`)).map((p) => p.avatar_text).filter(iconOf);
  check('more players than icons: all icons used once, the rest reported', r.data.assigned === ICONS.length && r.data.full === 2 && new Set(bigIcons).size === ICONS.length, r.data);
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
    console.log(`\n${results.length - failed}/${results.length} roster checks passed`);
    await sleep(300);
    try { fs.rmSync(TMP, { recursive: true, force: true }); } catch { /* קובץ נעול */ }
    process.exit(failed ? 1 : 0);
  }
})();
