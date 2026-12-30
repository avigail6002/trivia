// בדיקת הוספת שאלות מתוך עורך המשחק: שאלות מוכנות ישר למשחק (POST /api/ideas/use), בלי כפילויות ובלי לחשוף מה שלא פורסם,
// והמאגר הנכון כשהמנהלת עורכת משחק של לקוח. מסד זמני ופורט 3963. הפעלה: node tests/add-questions.js
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const PORT = 3963;
const BASE = `http://127.0.0.1:${PORT}`;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'trivia-addq-'));
const ENV = {
  ...process.env, PORT: String(PORT), PASSWORD_POLICY: 'test', QUESTION_FLOW: 'off', DB_FILE: path.join(TMP, 't.db'), ADMIN_PASSWORD: 'pw', ADMIN_EMAIL: 'boss@test.local',
  CONTACT_EMAIL: 'support@test.local', SESSION_SECRET: 's', YEMOT_TOKEN: 'tok', YEMOT_WAIT_SEC: '4', YEMOT_QUIET: '1',
  PUBLIC_URL: 'http://app.test', BREVO_API_KEY: '', NODE_ENV: 'test', PAYMENT_PROVIDER: 'mock',
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, c, d) => { results.push({ name, ok: Boolean(c) }); console.log(`${c ? 'PASS' : 'FAIL'}  ${name}${c ? '' : '  →  ' + JSON.stringify(d).slice(0, 600)}`); };

class Client {
  constructor() { this.cookie = ''; }
  async api(method, url, body) {
    const opts = { method, headers: { cookie: this.cookie } };
    if (body !== undefined) { opts.body = JSON.stringify(body); opts.headers['content-type'] = 'application/json'; }
    const res = await fetch(BASE + url, opts);
    const set = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
    if (set.length) this.cookie = set.map((c) => c.split(';')[0]).join('; ');
    const text = await res.text();
    try { return { status: res.status, data: JSON.parse(text) }; } catch { return { status: res.status, data: text }; }
  }
  get(u) { return this.api('GET', u); }
  post(u, b = {}) { return this.api('POST', u, b); }
  put(u, b = {}) { return this.api('PUT', u, b); }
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

const choice = (text, category = 'תנ"ך') => ({ text, category, type: 'choice', options: [{ text: 'א', percent: 100 }, { text: 'ב', percent: 0 }] });

async function run() {
  const admin = new Client(); const A = new Client(); const B = new Client(); const anon = new Client();
  await admin.post('/api/login', { email: 'boss@test.local', password: 'pw' });
  for (const [c, n] of [[A, 'a'], [B, 'b']]) await c.post('/api/signup', { name: `לקוח ${n}`, email: `${n}@test.local`, password: 'password1', accept: true });

  const mk = async (kind, active, texts) => {
    const p = (await admin.post('/api/admin/ideas', { title: `${kind} ${active} ${texts[0]}`, category: 'תנ"ך', kind })).data;
    const ids = [];
    for (const t of texts) ids.push((await admin.post(`/api/admin/ideas/${p.id}/questions`, { question: choice(t) })).data.id);
    await admin.put(`/api/admin/ideas/${p.id}`, { active });
    return { id: p.id, ids };
  };
  const list = await mk('list', true, ['מוכנה 1', 'מוכנה 2', 'מוכנה 3']);
  const hidden = await mk('list', false, ['לא פורסמה']);
  const game = await mk('game', true, ['ממשחק מוכן']);
  check('הרשימות נוצרו', [...list.ids, ...hidden.ids, ...game.ids].every(Boolean), { list, hidden, game });

  // ---------- קריאה ----------
  let r = await A.get('/api/ideas/questions');
  check('כל השאלות של הרשימות שפורסמו', list.ids.every((x) => r.data.items.some((q) => q.id === x && q.pack_id === list.id && q.pack_title)), r.data.packs);
  check('בלי רשימה שלא פורסמה ובלי משחק מוכן', !r.data.items.some((q) => [...hidden.ids, ...game.ids].includes(q.id)) && !r.data.packs.some((p) => [hidden.id, game.id].includes(p.id)));
  check('רק אחרי כניסה', (await anon.get('/api/ideas/questions')).status === 401 && (await anon.post('/api/ideas/use', { question_ids: list.ids })).status === 401);

  // ---------- הוספה למשחק ----------
  const own = (await A.post('/api/questions', choice('שלי'))).data;
  const g = (await A.post('/api/games', { name: 'ערב', items: [{ question_id: own.id }] })).data;
  const bank = async (c) => (await c.get('/api/questions')).data.items;
  r = await A.post('/api/ideas/use', { question_ids: [list.ids[0], list.ids[1]], game_id: g.id });
  const got = r.data.items || [];
  check('שתי שאלות נוספו למאגר, לפי הסדר', got.length === 2 && got.every((x, i) => x.source_id === list.ids[i] && !x.reused && x.question.text === `מוכנה ${i + 1}`), r);
  check('המאגר גדל בשתיים', (await bank(A)).length === 3);
  r = await A.put(`/api/games/${g.id}`, { name: 'ערב', items: [own.id, ...got.map((x) => x.question.id)].map((q) => ({ question_id: q })) });
  check('המשחק נשמר איתן', r.status === 200 && (await A.get(`/api/games/${g.id}`)).data.items.length === 3, r);

  r = await A.post('/api/ideas/use', { question_ids: [list.ids[0]], game_id: g.id });
  check('שוב אותה שאלה – בלי עותק נוסף', r.data.items[0].reused && r.data.items[0].question.id === got[0].question.id && (await bank(A)).length === 3, r);
  await A.put(`/api/questions/${got[0].question.id}`, { ...choice('מוכנה 1'), options: [{ text: 'תשובה שלי', percent: 100 }, { text: 'ב', percent: 0 }] });
  r = await A.post('/api/ideas/use', { question_ids: [list.ids[0]] });
  check('שאלה שערך – הגרסה שלו', r.data.items[0].reused && r.data.items[0].question.options[0].text === 'תשובה שלי' && (await bank(A)).length === 3, r);

  // ---------- הרשאות ----------
  r = await A.post('/api/ideas/use', { question_ids: [hidden.ids[0], game.ids[0], 999999], game_id: g.id });
  check('לא פורסם / משחק מוכן / לא קיים – אותה תשובה, בלי תוכן', r.status === 200 && r.data.items.length === 0 && r.data.unavailable.length === 3 && (await bank(A)).length === 3, r);
  check('משחק של לקוח אחר → 404', (await B.post('/api/ideas/use', { question_ids: [list.ids[2]], game_id: g.id })).status === 404 && (await bank(B)).length === 0);
  check('שאלה חדשה למשחק של לקוח אחר → 404', (await B.post(`/api/questions?game=${g.id}`, choice('פלישה'))).status === 404 && (await bank(A)).length === 3);
  check('קלט ריק או גדול מדי → 400', (await A.post('/api/ideas/use', {})).status === 400 && (await A.post('/api/ideas/use', { question_ids: Array.from({ length: 5000 }, (_, i) => i + 1) })).status === 400);

  // ---------- המנהלת עורכת משחק של לקוח ----------
  const before = (await bank(admin)).length;
  const idA = (await A.get('/api/me')).data.account.id;
  check('המנהלת רואה את המאגר של הלקוח', (await admin.get(`/api/questions?owner=${idA}`)).data.items.length === 3);
  const q1 = (await admin.post('/api/ideas/use', { question_ids: [list.ids[2]], game_id: g.id })).data.items[0].question;
  const q2 = (await admin.post(`/api/questions?game=${g.id}`, choice('מהמנהלת'))).data;
  check('שתיהן נשמרו אצל הלקוח ולא אצלה', (await bank(admin)).length === before && (await bank(A)).filter((q) => [q1.id, q2.id].includes(q.id)).length === 2);
  const items = [own.id, ...got.map((x) => x.question.id), q1.id, q2.id].map((q) => ({ question_id: q }));
  check('המנהלת שומרת', (await admin.put(`/api/games/${g.id}`, { name: 'ערב', items })).status === 200);
  check('והלקוח ממשיך לשמור', (await A.put(`/api/games/${g.id}`, { name: 'ערב 2', items })).status === 200);

  // ---------- בום על שאלת מספר: העורך צריך את הסוג שבמאגר (type) ואת האופן בנפרד ----------
  const num = (await A.post('/api/questions', { text: 'כמה?', type: 'number', answer_value: 7 })).data;
  const gb = (await A.post('/api/games', { name: 'בום', items: [{ question_id: num.id, mode: 'boom' }] })).data;
  const it = (await A.get(`/api/games/${gb.id}`)).data.items[0];
  check('בום על שאלת מספר: type – הסוג במאגר, mode – בום', it.type === 'number' && it.mode === 'boom', it);

  // משחק ישן, ששאלה של המנהלת כבר נמצאת בו: הלקוח שומר אותו, אבל לא יכול להכניס שאלה זרה חדשה
  const hers = (await admin.post('/api/questions', choice('של המנהלת'))).data;
  const hers2 = (await admin.post('/api/questions', choice('של המנהלת 2'))).data;
  await admin.put(`/api/games/${g.id}`, { name: 'ערב', items: [...items, { question_id: hers.id }] });
  r = await A.put(`/api/games/${g.id}`, { name: 'ערב 3', items: [...items, { question_id: hers.id }] });
  check('שאלה של המנהלת שכבר במשחק לא חוסמת את הלקוח', r.status === 200, r);
  r = await A.put(`/api/games/${g.id}`, { name: 'ערב 3', items: [...items, { question_id: hers.id }, { question_id: hers2.id }] });
  check('שאלה זרה שלא במשחק – נדחית', r.status === 400, r);
}
startServer()
  .then(run)
  .catch((err) => { console.error(err); results.push({ ok: false }); })
  .finally(() => {
    if (child) child.kill();
    const failed = results.filter((x) => !x.ok).length;
    console.log(`\n${results.length - failed}/${results.length} עברו`);
    if (failed && child) console.log(child.log.slice(-3000));
    process.exit(failed ? 1 : 0);
  });
