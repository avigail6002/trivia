// בדיקת שאלה אישית (needs_edit: הלקוח משלים תשובה לפני המשחק), שיוך שאלות מהמאגר הכללי לרשימה וסידור הבלוג.
// מסד זמני ופורט 3951. הפעלה: node tests/personal-questions.js
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const PORT = 3951;
const BASE = `http://127.0.0.1:${PORT}`;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'trivia-personal-'));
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

const Q = {
  choice: (text) => ({ text, type: 'choice', options: [{ text: 'א', percent: 100 }, { text: 'ב', percent: 0 }] }),
  number: (text) => ({ text, type: 'number', answer_value: 42 }),
  boom: (text) => ({ text, type: 'boom' }),
};

const Kind = (type) => ({ text: `אישית ${type}`, type, needs_edit: 1 });

async function run() {
  const admin = new Client();
  const A = new Client();
  await admin.post('/api/login', { password: 'pw' });
  await A.post('/api/signup', { name: 'משפחת א', email: 'a@test.local', password: 'password1', accept: true });

  // ---------- סימון ושמירה בלי תשובה ----------
  check('בלי הסימון – חובה תשובה', (await admin.post('/api/questions', { text: 'כמה?', type: 'number' })).status === 400);
  const made = {};
  for (const t of ['number', 'choice', 'word', 'poll']) made[t] = (await admin.post('/api/questions', Kind(t))).data;
  check('עם הסימון – נשמרת בלי תשובה', Object.values(made).every((q) => q.id && q.needs_edit === 1), made);
  check('הסימון לא פוטר מנוסח', (await admin.post('/api/questions', { type: 'number', needs_edit: 1 })).status === 400);
  check('ולא מערך שגוי', (await admin.post('/api/questions', { ...Kind('number'), answer_value: 'abc' })).status === 400);
  const c1 = (await admin.post('/api/questions', Q.choice('ש1'))).data.id;
  const boom = (await admin.post('/api/questions', Q.boom('בום'))).data.id;
  const c2 = (await admin.post('/api/questions', Q.choice('ש2'))).data.id;
  const boom2 = (await admin.post('/api/questions', Q.boom('בום 2'))).data.id;

  // ---------- דרך משחק מוכן אל הלקוח ----------
  const items = [[c1, 1], [boom, 1], [made.number.id, 2, 'boom'], [c2, 3], [made.word.id, 3], [boom2, 3]]
    .map(([question_id, chapter, mode]) => ({ question_id, chapter, mode: mode || null }));
  const g = await admin.post('/api/games', { name: 'ערב משפחה', settings: { no_elim: [3] }, chapters: [{ number: 1, title: 'א' }, { number: 2, title: 'ב' }, { number: 3, title: 'ג' }], items });
  check('משחק עם שאלות אישיות נשמר (גם כבום)', g.status === 200, g.data);
  const pack = (await admin.post('/api/admin/ideas/from-game', { game_id: g.data.id })).data.pack;
  await admin.put(`/api/admin/ideas/${pack.id}`, { active: true });
  let r = await admin.get(`/api/admin/ideas/${pack.id}/editor`);
  check('עורך המשחק המוכן נשמר עם שאלה אישית', (await admin.put(`/api/admin/ideas/${pack.id}/editor`, r.data)).status === 200);
  const take = async () => (await A.post(`/api/ideas/games/${pack.id}/take`)).data;
  const t1 = await take();
  r = await A.get(`/api/games/${t1.id}`);
  const open = () => r.data.items.filter((i) => i.question.needs_edit);
  check('אצל הלקוח השאלות מסומנות', open().length === 2, r.data.items || r.data);
  check('ובכרטיס המשחק', (await A.get('/api/games')).data.find((x) => x.id === t1.id).unfinished === 2);

  // המנהלת מפעילה בעצמה (בלי תשלום) – אותה בדיקה
  const start = (id) => admin.post(`/api/games/${id}/start`);
  r = await start(t1.id);
  check('המשחק לא מתחיל, עם רשימת השאלות', r.status === 400 && r.data.unfinished?.length === 2 && /מחכות/.test(r.data.error), r.data);
  check('גם לא ב"התחלה מחדש"', (await admin.post(`/api/games/${t1.id}/restart`)).data.unfinished?.length === 2);
  r = await A.get(`/api/games/${t1.id}`);
  for (const it of open()) {
    const { needs_edit: _n, ...q } = it.question;
    const fill = it.question.type === 'word' || it.type === 'word' ? { type: 'word', word: 'שלום' } : { type: 'number', answer_value: 17 };
    const s = await A.put(`/api/questions/${it.question_id}`, { ...q, ...fill });
    check(`הלקוח השלים (${fill.type}) – הסימון ירד`, s.status === 200 && s.data.needs_edit === 0, s.data);
  }
  check('אצל המנהלת השאלה נשארה מסומנת', (await admin.get('/api/questions')).data.items.filter((q) => q.needs_edit).length === 4);
  check('אחרי ההשלמה המשחק מתחיל', (await start(t1.id)).status === 200);

  // קבלה חוזרת: התשובות שהלקוח כבר השלים נשמרות
  const t2 = await take();
  check('קבלה חוזרת משתמשת בתשובה שהושלמה', (await A.get(`/api/games/${t2.id}`)).data.items.every((i) => !i.question.needs_edit));

  // ---------- להתחיל בלי השאלות ----------
  check('מוציאים את השאלות שמחכות', (await admin.post(`/api/games/${g.data.id}/drop-unfinished`)).data.removed === 2);
  r = await admin.get(`/api/games/${g.data.id}`);
  check('הפרק שהתרוקן ירד, והשמות וההדחות זזו איתו', r.data.items.map((i) => i.chapter).join() === '1,1,2,2' && r.data.chapters.map((c) => c.title).join() === 'א,ג' && r.data.settings.no_elim.join() === '2', r.data.chapters);
  check('ואז המשחק מתחיל', (await start(g.data.id)).status === 200);
  r = await admin.put(`/api/games/${g.data.id}`, { name: 'x', items: [...r.data.items.map((i) => ({ question_id: i.question_id, chapter: i.chapter })), { question_id: made.poll.id, chapter: 2 }] });
  check('שאלה שמחכה לתשובה לא נכנסת למשחק פעיל', r.status === 400, r.data);
  check('ואי אפשר לסמן שאלה שבמשחק פעיל', (await admin.put(`/api/questions/${c1}`, { ...Q.choice('ש1'), needs_edit: 1 })).status === 409);
  const only = (await admin.post('/api/games', { name: 'רק אישית', items: [{ question_id: made.poll.id }] })).data;
  check('כל המשחק מחכה – לא מרוקנים אותו', (await admin.post(`/api/games/${only.id}/drop-unfinished`)).status === 400);
  check('לקוח לא נוגע במשחק של אחר', [403, 404].includes((await A.post(`/api/games/${only.id}/drop-unfinished`)).status));

  // ---------- המאגר הכללי ושיוך לרשימה ----------
  const lib = (await admin.get('/api/admin/library')).data.items;
  const inPack = (await admin.get(`/api/admin/ideas/${pack.id}`)).data.questions;
  check('כל שאלות המשחק המוכן במאגר הכללי', inPack.every((q) => lib.some((x) => x.places.some((p) => p.id === q.id))));
  const list = (await admin.post('/api/admin/ideas', { title: 'רשימה לבדיקה', active: true })).data;
  const add = (ids) => admin.post(`/api/admin/ideas/${list.id}/questions`, { from_library_ids: ids });
  r = await add(inPack.map((q) => q.id));
  check('שיוך לרשימה', r.status === 201 && r.data.added === inPack.length && r.data.skipped === 0, r.data);
  check('שיוך חוזר – לא מוסיף כפילות', (await add(inPack.map((q) => q.id))).data.added === 0);
  check('במאגר – אותה שאלה, עוד מקום', (await admin.get('/api/admin/library')).data.items.length === lib.length);
  check('הלקוח רואה את הרשימה עם הסימון', (await A.get(`/api/ideas/${list.id}`)).data.questions.filter((q) => q.needs_edit).length === 2);
  check('לקוח לא משייך', (await A.post(`/api/admin/ideas/${list.id}/questions`, { from_library_ids: [1] })).status === 403);
  const many = await admin.post('/api/admin/library/bulk', { ids: [inPack.find((q) => q.needs_edit).id], set: { difficulty: 3 } });
  check('שינוי מרוכז לא מוריד את הסימון', many.status === 200 && (await admin.get('/api/admin/library')).data.items.filter((q) => q.needs_edit && !['לשניים', 'מוזיקה חסידית'].includes(q.category)).length === 2, many.data);

  // ---------- סימון בבחירה מרובה ----------
  const twoIds = inPack.filter((q) => q.type === 'choice').map((q) => q.id);
  const flagged = async () => (await admin.get('/api/admin/library')).data.items.filter((q) => q.needs_edit && !['לשניים', 'מוזיקה חסידית'].includes(q.category)).length;   // בלי התוכן המוכן שמחכה להשלמה
  r = await admin.post('/api/admin/library/bulk', { ids: twoIds, set: { needs_edit: 1 } });
  check('סימון כמה שאלות יחד', r.status === 200 && r.data.skipped_flag === 0 && (await flagged()) === 4, r.data);
  const kept = (await admin.get(`/api/admin/ideas/${pack.id}`)).data.questions.find((q) => q.id === twoIds[0]);
  check('התשובה שכבר הייתה נשמרת', kept.options.length === 2 && kept.options[0].percent === 100, kept);
  r = await admin.post('/api/admin/library/bulk', { ids: inPack.map((q) => q.id), set: { needs_edit: 0 } });
  check('ביטול יחד – יורד רק ממי שיש בה תשובה', r.data.skipped_flag > 0 && (await flagged()) === 2, r.data);
  r = await admin.post('/api/questions/bulk', { ids: [c1, c2, made.poll.id], set: { needs_edit: 1 } });
  check('שאלות שבמשחק פעיל לא מסומנות', r.data.skipped_flag === 2, r.data);

  // ---------- סידור הבלוג ----------
  const blog = async () => (await A.get('/api/public/blog')).data.posts.map((p) => p.id);
  const before = await blog();
  const all = (await admin.get('/api/admin/blog')).data.posts.map((p) => p.id);
  r = await admin.put('/api/admin/blog/order', { ids: [...all].reverse() });
  check('סדר חדש', r.status === 200 && r.data.ordered && (await blog()).join() === [...before].reverse().join(), await blog());
  await admin.put('/api/admin/blog/pinned', { id: before[2] });
  check('מאמר בראש הבלוג', (await blog())[0] === before[2]);
  await admin.put('/api/admin/blog/pinned', { id: before[1] });
  check('רק אחד בראש', (await admin.get('/api/admin/blog')).data.posts.filter((p) => p.pinned).map((p) => p.id).join() === String(before[1]));
  const html = (await A.get('/blog')).data;
  check('גם ב-HTML לגוגל: הראשון רחב', html.indexOf('is-top') > 0 && html.split('is-top').length === 2, html.length);
  check('רשימה חלקית – שגיאה', (await admin.put('/api/admin/blog/order', { ids: [all[0]] })).status === 409);
  await admin.put('/api/admin/blog/pinned', { id: null });
  await admin.put('/api/admin/blog/order', { ids: null });
  check('חזרה לסדר לפי תאריך', (await blog()).join() === before.join());
  check('לקוח לא מסדר', (await A.put('/api/admin/blog/order', { ids: null })).status === 403);

  // ---------- המשחק המוכן לשניים (shared/ready-library-3.json) ----------
  {
    const B = new Client();
    await B.post('/api/signup', { name: 'משפחת ב', email: 'b@test.local', password: 'password1', accept: true });
    const cp = (await admin.get('/api/admin/ideas')).data.find((p) => p.title === 'כמה אנחנו מכירים? משחק לשניים');
    check('המשחק לשניים נכנס, לא מפורסם וחינם לשניים', cp && !cp.active && cp.question_count === 14 && cp.free_players === 2, cp);
    check('לא מפורסם – לא מוצג ללקוח', !(await B.get('/api/ideas/games')).data.some((p) => p.id === cp.id));
    await admin.put(`/api/admin/ideas/${cp.id}`, { active: true });
    const card = (await B.get('/api/ideas/games')).data.find((p) => p.id === cp.id);
    check('פורסם – מוצג ללקוח', card, card);
    await admin.put(`/api/admin/ideas/${cp.id}/boost`, { on: false, home: true });
    const promo = (await (await fetch(`${BASE}/api/public/promos`)).json()).find((p) => p.id === cp.id);
    check('בפרסום אין שאלת טעימה בלי תשובה', promo && promo.tease === null, promo);
    const t = (await B.post(`/api/ideas/games/${cp.id}/take`)).data;
    let g = (await B.get(`/api/games/${t.id}`)).data;
    const todo = g.items.filter((i) => i.question.needs_edit);
    check('12 שאלות להשלמה ובום בסוף כל פרק', todo.length === 12 && g.items.length === 14 && [6, 13].every((i) => g.items[i].question.type === 'boom') && g.chapters.length === 2, g.items.map((i) => i.question.type));
    check('לא מתחיל לפני ההשלמה', (await B.post(`/api/games/${t.id}/start`)).data.unfinished?.length === 12);
    for (const it of todo) {
      const q = it.question;
      const done = q.type === 'number' ? { answer_value: 12 } : { options: q.options.map((o, i) => ({ ...o, percent: i ? 0 : 100 })) };
      const x = await B.put(`/api/questions/${it.question_id}`, { ...q, ...done, needs_edit: 0 });
      if (x.status !== 200 || x.data.needs_edit) check(`השלמה: ${q.text}`, false, x.data);
    }
    g = (await B.get(`/api/games/${t.id}`)).data;
    check('הזוג השלים הכול', g.items.every((i) => !i.question.needs_edit));
    const st = await B.post(`/api/games/${t.id}/start`);
    check('ומשחקים חינם, בשניים', st.status === 200 && st.data.max_players === 2, st.data);
  }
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
