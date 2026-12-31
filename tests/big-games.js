// משחקים מורחבים: אזור לכל מוסד, פתיחת משחק עד תאריך, הדמיה, הרשאות, קבוצות, תמונות, אקסל עם קבוצות והפרדה בין מוסדות.
// מסד זמני ופורט 3941. הפעלה: node tests/big-games.js
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'trivia-big-'));
Object.assign(process.env, { PORT: '3941', PASSWORD_POLICY: 'test', DB_FILE: path.join(TMP, 't.db'), ADMIN_PASSWORD: 'pw', ADMIN_EMAIL: 'boss@test.local', SESSION_SECRET: 's', YEMOT_TOKEN: 'tok', PUBLIC_URL: 'http://app.test', BREVO_API_KEY: '', NODE_ENV: 'test' });
require('../server.js');
const { db } = require('../db');
const { writeXlsx, readRows } = require('../services/sheet');
const BASE = 'http://127.0.0.1:3941';
const results = [];
const check = (name, c, d) => { results.push(Boolean(c)); console.log(`${c ? 'PASS' : 'FAIL'}  ${name}${c ? '' : '  →  ' + (JSON.stringify(d) || '').slice(0, 500)}`); };

class Client {
  constructor() { this.cookie = ''; }
  async api(method, url, body) {
    const form = body instanceof FormData;
    const res = await fetch(BASE + url, { method, headers: { cookie: this.cookie, ...(body && !form ? { 'content-type': 'application/json' } : {}) }, body: form ? body : body && JSON.stringify(body) });
    const set = res.headers.getSetCookie();
    if (set.length) this.cookie = set.map((c) => c.split(';')[0]).join('; ');
    const buf = Buffer.from(await res.arrayBuffer());
    let data = buf;
    try { data = JSON.parse(buf.toString()); } catch { /* קובץ */ }
    return { status: res.status, data };
  }
  get(u) { return this.api('GET', u); }
  post(u, b = {}) { return this.api('POST', u, b); }
  put(u, b = {}) { return this.api('PUT', u, b); }
  del(u) { return this.api('DELETE', u); }
  file(u, field, buf, name) { const f = new FormData(); f.append(field, new Blob([buf]), name); return this.api('POST', u, f); }
}
const signup = async (email) => { const c = new Client(); c.res = await c.post('/api/signup', { email, name: email.split('@')[0], phone: '0501234567', password: 'secret12345', accept: true }); return c; };
const tokenOf = (r, i = 0) => r.data.links[i].url.split('/share/')[1];

(async () => {
  for (let i = 0; i < 50; i++) { try { if ((await fetch(BASE + '/api/health')).ok) break; } catch { /* עוד לא */ } await new Promise((r) => setTimeout(r, 100)); }
  const admin = new Client();
  await admin.post('/api/login', { password: 'pw' });
  const ed = await signup('school@test.local');
  const other = await signup('other@test.local');
  check('accounts ready', ed.res.status < 300 && other.res.status < 300, ed.res);

  // ---------- יצירה: רק המנהלת, רק מעל 100 ----------
  let r = await ed.post('/api/institutions', { name: 'x' });
  check('customer cannot create an area', r.status === 403, r);
  const I = (await admin.post('/api/institutions', { name: 'תלמוד תורה' })).data.id;
  const J = (await admin.post('/api/institutions', { name: 'מוסד אחר' })).data.id;
  const area = `/api/institutions/${I}`;
  r = await ed.post('/api/big', { institution_id: I, name: 'x', capacity: 300, groups: 6 });
  check('customer cannot create a big game', r.status === 403, r);
  for (const [cap, groups] of [[100, 6], [601, 6], [300, 1], [300, 31]]) {
    r = await admin.post('/api/big', { institution_id: I, name: 'x', capacity: cap, groups });
    check(`bad size ${cap}/${groups} refused`, r.status === 400, r);
  }
  check('a game needs an area', (await admin.post('/api/big', { name: 'x', capacity: 300, groups: 6 })).status === 404);
  r = await admin.post('/api/big', { institution_id: I, name: 'ערב המוסד', capacity: 300, groups: 6 });
  const A = r.data.id;
  const url = `/api/big/${A}`;
  let v = (await admin.get(url)).data;
  check('created with 6 groups, distinct colours, neutral screen', v.groups.length === 6 && new Set(v.groups.map((g) => g.color)).size === 6
    && (await admin.get(`/api/games/${A}`)).data.settings.backdrop === 'silk', v);
  const B = (await admin.post('/api/big', { institution_id: J, name: 'מוסד אחר', capacity: 101, groups: 2 })).data.id;
  check('not in the regular list', !(await admin.get('/api/games')).data.some((g) => g.id === A || g.id === B));

  const C = (await admin.post('/api/big', { institution_id: I, name: 'משחק שני', capacity: 200, groups: 4 })).data.id;
  const open = (id, o, until = '') => admin.put(`/api/big/${id}`, { open: o, open_until: until });
  const dayAt = (n) => db.prepare("SELECT date(il_now(), ? || ' days') AS d").get(String(n)).d;

  // ---------- הזמנה לאזור ----------
  r = await admin.post(`${area}/members`, { emails: ['bad'] });
  check('bad email refused', r.status === 400, r);
  r = await admin.post(`${area}/members`, { emails: ['School@Test.local, second@test.local'] });
  check('two invitations', r.data.links?.length === 2, r);
  const token = tokenOf(r);
  check('token is not stored or logged', !JSON.stringify(db.prepare('SELECT * FROM institution_members').all()).includes(token)
    && !JSON.stringify(db.prepare('SELECT * FROM mail_log').all()).includes(token));
  check('invited but did not open the link: no access', (await ed.get(area)).status === 404 && (await ed.get(url)).status === 404 && (await ed.get('/api/institutions')).data.length === 0);
  check('another account cannot use the link', (await other.post('/api/institutions/accept', { token })).status === 403);
  check('wrong token', (await ed.post('/api/institutions/accept', { token: 'zz' })).status === 404);
  r = await ed.post('/api/institutions/accept', { token });
  check('right account gets in', r.status === 200 && r.data.id === I, r);
  check('link works again for the same account only', (await ed.post('/api/institutions/accept', { token })).status === 200 && (await other.post('/api/institutions/accept', { token })).status === 404);
  check('their area in the list', (await ed.get('/api/institutions')).data.map((x) => x.id).join() === String(I));
  check('other areas are closed', (await ed.get(`/api/institutions/${J}`)).status === 404 && (await other.get(area)).status === 404);

  // ---------- המנהלת פותחת כל משחק בנפרד ----------
  r = await ed.get(area);
  check('a closed game is not shown and not reachable', r.data.games.length === 0 && !r.data.members && (await ed.get(url)).status === 404 && (await ed.get(`/api/games/${A}`)).status === 404, r);
  check('bad dates refused', (await open(A, true, '2026-02-30')).status === 400 && (await open(A, true, 'x')).status === 400 && (await open(A, true, dayAt(-1))).status === 400);
  r = await open(A, true, dayAt(0));
  check('open until today, included', r.data.access === 'open' && r.data.open_until === dayAt(0) && (await ed.get(url)).status === 200, r);
  r = await ed.get(area);
  check('only the open game is shown', r.data.games.map((g) => g.id).join() === String(A) && r.data.games[0].groups === 6 && r.data.admin === false, r);
  check('the second game stays closed', (await ed.get(`/api/big/${C}`)).status === 404 && (await ed.get(`/api/big/${C}/simulation`)).status === 404);
  db.prepare('UPDATE big_games SET open_until = ? WHERE game_id = ?').run(dayAt(-1), A);
  r = await ed.get(area);
  check('after the date: seen, without details', r.data.games[0]?.access === 'expired' && !('players' in r.data.games[0]), r);
  for (const [m, u] of [['GET', url], ['POST', `${url}/groups`], ['GET', `${url}/simulation`], ['PUT', `/api/games/${A}`]]) {
    r = await ed.api(m, u, m === 'GET' ? undefined : {});
    check(`after the date: ${m} ${u.replace(/\d+/g, 'N')} is closed`, r.status === 403 && /נסגרה/.test(r.data.error), r);
  }
  check('extending opens it again', (await open(A, true, dayAt(10))).data.access === 'open' && (await ed.get(url)).status === 200);
  r = (await admin.post(`${area}/members`, { emails: ['late@test.local'] }));
  db.prepare("UPDATE institution_members SET sent_at = 0 WHERE email = 'late@test.local'").run();
  const late = await signup('late@test.local');
  check('expired invitation', (await late.post('/api/institutions/accept', { token: tokenOf(r) })).status === 404);

  // ---------- הרשאת הפעלה למוסד ----------
  const host = `/api/games/${A}/host`;
  check('editor cannot turn it on', (await ed.put(url, { self_run: true })).status === 403 && (await ed.get(host)).status === 404);
  r = await admin.put(url, { self_run: true });
  check('admin allows running', r.data.self_run === 1 && r.data.access === 'open', r);
  r = await ed.get(host);
  check('runner sees the host board', r.status === 200 && /^\d{4}$/.test(r.data.game.join_code) && r.data.screen_key && r.data.locked === false && r.data.can_edit === true && !('plan' in r.data), r.data);
  check('screen key works', (await new Client().get(`/api/screen/${A}?k=${r.data.screen_key}`)).status === 200);
  r = await ed.post(`/api/games/${A}/start`);
  check('start reaches the game itself (no questions yet)', r.status === 400 && /אין שאלות/.test(r.data.error), r);
  for (const [m, u] of [['DELETE', `/api/games/${A}`], ['GET', `/api/games/${A}/report`], ['GET', `/api/games/${A}/runs`], ['POST', `/api/games/${A}/players`], ['POST', `/api/games/${A}/drop-unfinished`], ['GET', `/api/games/${B}/host`], ['GET', `/api/games/${C}/host`]]) {
    check(`runner denied: ${m} ${u.replace(/\d+/g, 'N')}`, (await ed.api(m, u, m === 'GET' ? undefined : {})).status === 404);
  }
  check('other accounts still see nothing', (await other.get(host)).status === 404 && (await other.post(`/api/games/${A}/start`)).status === 404);
  // תאריך העריכה עבר: אפשר להפעיל, אי אפשר לערוך
  db.prepare('UPDATE big_games SET open_until = ? WHERE game_id = ?').run(dayAt(-1), A);
  r = await ed.get(area);
  check('after the date: running stays', r.data.games[0].self_run === 1 && (await ed.get(host)).data.can_edit === false && (await ed.get(url)).status === 403 && (await ed.post(`${url}/groups`)).status === 403, r);
  check('after the date: moving players reaches the game', (await ed.post(`${url}/players/move`, { player_ids: [1], group_id: null })).status === 400);
  await open(A, false);
  check('closed: no running', (await ed.get(host)).status === 404 && (await ed.post(`${url}/players/move`, { player_ids: [1] })).status === 404);
  await open(A, true, dayAt(10));
  check('taken back', (await admin.put(url, { self_run: false })).data.self_run === 0 && (await ed.get(host)).status === 404 && (await ed.get(url)).status === 200);

  // ---------- מה מותר לעורך ----------
  v = (await ed.get(url)).data;
  check('the game says where it belongs', v.id === A && v.institution === 'תלמוד תורה' && !JSON.stringify(v).includes('second@test.local'), v);
  r = await ed.get(`/api/games/${A}`);
  check('game detail: no join code or screen key', r.status === 200 && r.data.join_code === null && !('screen_key' in r.data) && r.data.big, r.data);
  const denied = [
    ['GET', `/api/big/${B}`], ['PUT', url, { open: true, open_until: '' }], ['PUT', area, { name: 'z' }], ['DELETE', area], ['POST', `${area}/members`, { emails: ['a@b.co'] }], ['DELETE', `${area}/members/1`],
    ['DELETE', `/api/games/${A}`], ['POST', `/api/games/${A}/start`], ['POST', `/api/games/${A}/reset`], ['GET', `/api/games/${A}/report`],
    ['GET', `/api/games/${A}/runs`], ['POST', `/api/games/${A}/players`, { players: [] }], ['GET', `/api/players?game=${A}`], ['GET', `/api/games/${B}`],
  ];
  for (const [m, u, b] of denied) {
    r = await ed.api(m, u, b);
    check(`editor denied: ${m} ${u.replace(/\d+/g, 'N')}`, r.status === 403 || r.status === 404, r);
  }
  for (const [m, u] of [['GET', url], ['GET', `${url}/simulation`], ['POST', `${url}/groups`], ['GET', `${url}/players.xlsx?list=1`], ['POST', `${url}/players/split`], ['GET', `/api/games/${A}`], ['PUT', `/api/games/${A}`]]) {
    check(`stranger denied: ${m} ${u.replace(/\d+/g, 'N')}`, (await other.api(m, u, m === 'GET' ? undefined : {})).status === 404);
  }

  // ---------- שאלות ----------
  const q = (text) => ({ text, type: 'choice', time_limit_sec: 15, options: [{ text: 'א', percent: 100 }, { text: 'ב', percent: 0 }] });
  const mine = (await admin.post('/api/questions', q('של המנהלת'))).data;
  const secret = (await admin.post('/api/questions', q('לא לשיתוף'))).data;
  check('admin puts a question', (await admin.put(`/api/games/${A}`, { name: 'ערב המוסד', items: [{ question_id: mine.id, chapter: 1 }] })).status === 200);
  const own = await ed.post(`/api/questions?game=${A}`, q('של המוסד'));
  check('a question written by an editor goes to their bank', own.status === 201 && db.prepare('SELECT a.email FROM questions q JOIN accounts a ON a.id = q.owner_id WHERE q.id = ?').get(own.data.id).email === 'school@test.local', own);
  r = await ed.put(`/api/games/${A}`, { name: 'ערב המוסד', items: [{ question_id: mine.id, chapter: 1 }, { question_id: own.data.id, chapter: 1 }] });
  check('editor saves both', r.status === 200 && r.data.items.length === 2, r);
  r = await ed.put(`/api/games/${A}`, { name: 'ערב המוסד', items: [{ question_id: mine.id, chapter: 1 }, { question_id: secret.id, chapter: 1 }] });
  check('editor cannot pull another question of the admin', r.status === 400, r);

  // ---------- הגדרות: טאב ההגדרות שולח רק שם והגדרות, והשאלות והפרקים נשארים ----------
  const asWas = (await ed.get(`/api/games/${A}`)).data;
  r = await ed.put(`/api/games/${A}`, { name: 'ערב המוסד', settings: { backdrop: 'dusk', autoplay: true, exact_bonus: 50, show_sec: 3 } });
  check('settings only: saved, and the questions stay', r.status === 200 && r.data.settings.backdrop === 'dusk' && r.data.settings.autoplay === true && r.data.settings.show_sec === 3 && r.data.settings.boom_bonus === asWas.settings.boom_bonus
    && JSON.stringify(r.data.items) === JSON.stringify(asWas.items) && JSON.stringify(r.data.chapters) === JSON.stringify(asWas.chapters), r);
  r = await ed.put(`/api/games/${A}`, { name: 'ערב המוסד', settings: { boom_guess_sec: 90 } });
  check('the same limits as a regular game', r.status === 400 && /60/.test(r.data.error), r);
  db.prepare('UPDATE questions SET needs_edit = 1 WHERE id = ?').run(own.data.id);
  check('a question without an answer is counted', (await ed.get(url)).data.unfinished === 1);
  db.prepare('UPDATE questions SET needs_edit = 0 WHERE id = ?').run(own.data.id);
  check('nothing left to complete', (await ed.get(url)).data.unfinished === 0);

  // ---------- קבוצות ----------
  const [g1, g2] = v.groups;
  r = await ed.put(`${url}/groups/${g1.id}`, { name: 'הנשרים', color: '#112233' });
  check('name and colour', r.data.groups[0].name === 'הנשרים' && r.data.groups[0].color === '#112233', r);
  check('duplicate name refused', (await ed.put(`${url}/groups/${g2.id}`, { name: 'קבוצת  הנשרים' })).status === 400);
  check('bad colour refused', (await ed.put(`${url}/groups/${g2.id}`, { color: 'red;x' })).status === 400);
  const png = Buffer.alloc(64); png.writeUInt32BE(0x89504e47, 0); png.write('IHDR', 12, 'latin1'); png.writeUInt32BE(200, 16); png.writeUInt32BE(200, 20);
  r = await ed.file(`${url}/groups/${g1.id}/image`, 'image', png, 'a.png');
  const file = r.data.groups?.[0].file;
  check('image uploaded and served', /^group-/.test(file) && (await fetch(`${BASE}/brand-assets/${file}`)).status === 200, r);
  check('not an image refused', (await ed.file(`${url}/groups/${g1.id}/image`, 'image', Buffer.from('<svg onload=alert(1)>'.repeat(5)), 'a.png')).status === 400);
  check('image path cannot be set by hand', (await ed.put(`${url}/groups/${g1.id}`, { file: '../x' })).data.groups[0].file === file);
  check('image removed', (await ed.put(`${url}/groups/${g1.id}`, { file: null })).data.groups[0].file === null);
  check('group of another game', (await ed.put(`${url}/groups/${(await admin.get(`/api/big/${B}`)).data.groups[0].id}`, { name: 'x' })).status === 404);

  // ---------- רקעים שהועלו: לכל המוסדות (המנהלת), או רק באזור של מוסד אחד ----------
  const wide = (n) => { const b = Buffer.alloc(80, n); b.writeUInt32BE(0x89504e47, 0); b.write('IHDR', 12, 'latin1'); b.writeUInt32BE(1920, 16); b.writeUInt32BE(1080, 20); return b; };
  const setBg = (c, id, backdrop) => c.put(`/api/games/${id}`, { name: 'ערב המוסד', settings: { backdrop } });
  r = await ed.file(`${url}/backdrops`, 'image', wide(1), 'a.png');
  const mineBg = r.data.file;
  check('institution uploads its own backdrop', r.status === 200 && /^backdrop-/.test(mineBg) && r.data.own.length === 1 && !r.data.shared.length && (await fetch(`${BASE}/brand-assets/${mineBg}`)).status === 200, r);
  check('and uses it', (await setBg(ed, A, mineBg)).data.settings?.backdrop === mineBg && (await ed.get(`${url}/simulation`)).data.backdrop === mineBg);
  check('another institution does not see it', !(await admin.get(`/api/big/${B}/backdrops`)).data.own.length);
  check('and cannot use it', (await setBg(admin, B, mineBg)).status === 400);
  check('nor can a regular game', (await admin.post('/api/games', { name: 'רגיל', settings: { backdrop: mineBg } })).status === 400);
  check('outsider refused', (await other.get(`${url}/backdrops`)).status === 404 && (await other.file(`${url}/backdrops`, 'image', wide(2), 'a.png')).status === 404);
  check('institution cannot upload for everyone', (await ed.file(`${url}/backdrops?all=1`, 'image', wide(3), 'a.png')).status === 403
    && (await ed.file('/api/institutions/backdrops', 'image', wide(3), 'a.png')).status === 403 && (await ed.get('/api/institutions/backdrops')).status === 403);
  r = await admin.file('/api/institutions/backdrops', 'image', wide(4), 'a.png');
  const all = r.data[0];
  check('admin uploads for everyone', r.status === 200 && r.data.length === 1, r);
  check('every institution sees and uses it', (await ed.get(`${url}/backdrops`)).data.shared[0]?.file === all.file && (await setBg(admin, B, all.file)).status === 200 && (await setBg(ed, A, all.file)).status === 200);
  check('institution cannot remove a shared one', (await ed.del(`${url}/backdrops/${all.id}`)).status === 404 && (await ed.del(`${url}/backdrops/${all.id}?all=1`)).status === 403);
  check('from inside a game: for everyone', (await admin.file(`${url}/backdrops?all=1`, 'image', wide(5), 'a.png')).data.shared?.length === 2);
  await admin.del(`/api/institutions/backdrops/${all.id}`);
  check('removed: a game that uses it keeps it, others cannot pick it', (await setBg(ed, A, all.file)).status === 200 && (await setBg(admin, C, all.file)).status === 400);
  check('small, not an image', (await ed.file(`${url}/backdrops`, 'image', png, 'a.png')).status === 400 && (await ed.file(`${url}/backdrops`, 'image', Buffer.from('<svg/>'.repeat(20)), 'a.png')).status === 400);
  check('back to a built-in one', (await setBg(ed, A, 'silk')).status === 200);
  check('own backdrop removed', !(await ed.del(`${url}/backdrops/${(await ed.get(`${url}/backdrops`)).data.own[0].id}`)).data.own.length);

  // ---------- אקסל ----------
  const ph = (i) => `05${String(20000000 + i)}`;
  const sheetOf = (rows) => writeXlsx({ sheets: [{ name: 'א', rows, widths: [] }] });
  const parse = (rows, c = ed, u = url) => c.file(`${u}/players/parse`, 'file', Buffer.isBuffer(rows) ? rows : sheetOf(rows), 'p.xlsx');
  // כותרת גדולה מעל, סדר עמודות אחר, טלפון בלי אפס (כמו שאקסל שומר מספר), קבוצה לפי שם / מספר / שם חדש
  r = await parse([['רשימת המשתתפים'], ['קבוצה', 'מספר טלפון', 'שם פרטי', 'שם משפחה'],
    ['הנשרים', 520000001, 'אבי', 'כהן'], ['קבוצת הנשרים', '052-000-0002', 'בני', 'לוי'], [2, ph(3), 'גדי', 'לוי'], ['קבוצה 3', ph(4), 'דוד', 'לוי'],
    ['האריות', ph(5), 'הדר', 'לוי'], ['', ph(6), 'ויקטור', 'לוי'], ['הנשרים', '123', 'זלמן', 'לוי'], ['הנשרים', ph(1), 'כפול', 'לוי']]);
  const by = (i) => r.data.rows?.[i] || {};
  check('by name', by(0).group_id === g1.id && by(0).phone === ph(1) && by(0).name === 'אבי כהן', r);
  check('by "קבוצת" + name', by(1).group_id === g1.id && by(1).phone === ph(2), by(1));
  check('by number', by(2).group_id === g2.id, by(2));
  check('by default name', by(3).group_id === v.groups[2].id, by(3));
  check('new group offered', by(4).new_group === 'האריות' && r.data.new_groups.join() === 'האריות', by(4));
  check('no group', !by(5).group_id && !by(5).new_group && !by(5).error, by(5));
  check('bad and repeated phones flagged', by(6).error && by(7).error, [by(6), by(7)]);
  check('nothing saved by reading a file', (await ed.get(url)).data.players.length === 0);
  r = await ed.post(`${url}/players`, { players: r.data.rows.filter((x) => !x.error) });
  check('6 players, one new group', r.data.added === 6 && r.data.groups === 1 && r.data.view.groups.length === 7 && r.data.view.groups[6].name === 'האריות', r);

  // הלוך ושוב: מורידים את הרשימה, משנים קבוצה, ומעלים
  let buf = (await ed.get(`${url}/players.xlsx?list=1`)).data;
  let rows = readRows(buf).map((x) => x.cells);
  check('download keeps the groups', rows.length === 7 && rows[0].join() === 'שם,טלפון,קבוצה' && rows.some((x) => x[0] === 'אבי כהן' && x[2] === 'הנשרים'), rows);
  check('template is empty and names the groups', readRows((await ed.get(`${url}/players.xlsx`)).data).length === 1);
  rows = rows.map((x) => (x[0] === 'אבי כהן' ? [x[0], x[1], 'האריות'] : x));
  r = await parse(rows);
  r = await ed.post(`${url}/players`, { players: r.data.rows });
  check('uploading again updates, no doubles', r.data.added === 0 && r.data.updated === 6 && r.data.view.players.length === 6
    && r.data.view.players.find((p) => p.name === 'אבי כהן').group_id === r.data.view.groups[6].id, r);

  // 300 שחקנים ב-6 קבוצות
  await ed.post(`${url}/players/remove`, { player_ids: r.data.view.players.map((p) => p.id) });
  await ed.del(`${url}/groups/${r.data.view.groups[6].id}`);
  v = (await ed.get(url)).data;
  check('back to 6 empty groups', v.groups.length === 6 && !v.players.length, v);
  const many = Array.from({ length: 300 }, (_, i) => [`שחקן ${i + 1}`, ph(1000 + i), i < 270 ? v.groups[i % 6].name : '']);
  let t = Date.now();
  r = await parse([['שם', 'טלפון', 'קבוצה'], ...many]);
  r = await ed.post(`${url}/players`, { players: r.data.rows });
  t = Date.now() - t;
  check(`300 players from a file (${t}ms)`, r.data.added === 300 && r.data.view.groups.every((g) => g.count === 45) && t < 5000, r.data.errors);
  r = await ed.post(`${url}/players`, { players: [{ name: 'אחד יותר', phone: ph(5000) }] });
  check('over the capacity refused, nothing saved', r.status === 400 && (await ed.get(url)).data.players.length === 300, r);
  r = await ed.post(`${url}/players/split`);
  check('split evenly', r.data.groups.every((g) => g.count === 50), r.data.groups);
  const p0 = r.data.players[0];
  r = await ed.post(`${url}/players/move`, { player_ids: [p0.id], group_id: v.groups[5].id });
  check('move', r.data.players.find((p) => p.id === p0.id).group_id === v.groups[5].id);
  check('move to a foreign group refused', (await ed.post(`${url}/players/move`, { player_ids: [p0.id], group_id: 99999 })).status === 404);
  r = await ed.del(`${url}/groups/${v.groups[5].id}`);
  check('deleting a group keeps its players', r.data.players.length === 300 && r.data.groups.length === 5 && r.data.groups.map((g) => g.position).join() === '1,2,3,4,5');

  // ---------- הדמיה ----------
  r = await ed.get(`${url}/simulation`);
  check('simulation: the real groups, players and questions', r.data.groups.length === 5 && r.data.groups[0].name === 'הנשרים' && r.data.groups[0].color === '#112233'
    && r.data.groups[0].players.length === 49 && r.data.items.length === 2 && r.data.items[0].question.options[0].percent === 100, r.data);
  check('simulation: runs by the settings of the game', ['exact_bonus', 'boom_bonus', 'boom_guess_sec'].every((k) => Number.isInteger(r.data[k])), r.data);
  check('simulation: no phones and no join code', !/05\d{8}/.test(JSON.stringify(r.data)) && !('join_code' in r.data));

  // ---------- הפרדה בין מוסדות: אותו מספר בשני משחקים ----------
  await open(B, true);
  await admin.post(`/api/institutions/${J}/members`, { emails: ['other@test.local'] }).then((x) => other.post('/api/institutions/accept', { token: tokenOf(x) }));
  r = await other.post(`/api/big/${B}/players`, { players: [{ name: 'שם אחר לגמרי', phone: ph(1000) }] });
  check('same phone in another institution', r.status === 200 && r.data.view.players[0].name === 'שם אחר לגמרי', r);
  check('the first institution keeps its name', (await ed.get(url)).data.players.find((p) => p.phone === ph(1000)).name === 'שחקן 1');
  check('no name of the other institution in the reply', !JSON.stringify(r.data).includes('שחקן 1'));
  await ed.put(`${url}/players/${(await ed.get(url)).data.players.find((p) => p.phone === ph(1000)).id}`, { name: 'שם מתוקן' });
  check('renaming stays in the game', (await other.get(`/api/big/${B}`)).data.players[0].name === 'שם אחר לגמרי');

  // ---------- רק המנהלת מפעילה, ארכיון, ביטול הרשאה ----------
  for (const a of ['start', 'chapter', 'next', 'end', 'reset']) { r = await ed.post(`/api/games/${A}/${a}`); check(`the institution cannot ${a}`, [403, 404].includes(r.status), r); }
  check('nor open the host page', [403, 404].includes((await ed.get(`/api/games/${A}/host`)).status));
  check('customer game still refused over the limit path', (await other.get(`/api/big/${A}`)).status === 404);
  const before = JSON.stringify((await admin.get(url)).data);
  await admin.del(`/api/games/${A}`);
  check('deleted', (await ed.get(url)).status === 404 && (await ed.get(area)).data.games.length === 0);
  await admin.del(`/api/games/${C}`);
  r = await admin.del(area);
  check('an area with games in the archive is kept', r.status === 400 && /ארכיון/.test(r.data.error), r);
  const arc = (await admin.get('/api/admin/archive?tab=game')).data.items?.find((x) => x.ref_id === A);
  r = await admin.post('/api/admin/archive/restore', { ids: [arc?.id] });
  check('restored with groups, players and access', JSON.stringify((await admin.get(url)).data) === before && (await ed.get(url)).status === 200, r);
  check('an area with games is kept', (await admin.del(area)).status === 400);
  await open(A, false);
  check('closing hides it again', (await ed.get(url)).status === 404 && (await ed.get(area)).data.games.length === 0);
  await open(A, true);
  const e = (await admin.get(area)).data.members.find((x) => x.email === 'school@test.local');
  await admin.del(`${area}/members/${e.id}`);
  check('a removed member is out, and the old link is dead', (await ed.get(url)).status === 404 && (await ed.get(`/api/games/${A}`)).status === 404
    && (await ed.post('/api/institutions/accept', { token })).status === 404);

  const bad = results.filter((x) => !x).length;
  console.log(`\n${results.length - bad}/${results.length}`);
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
