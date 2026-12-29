// בדיקת משחקים מוכנים: המנהלת שומרת משחק קיים כמשחק מוכן, הלקוח מקבל ממנו משחק שלם בלחיצה אחת.
// מסד זמני ופורט 3992 – לא נוגע במסד האמיתי
// הפעלה: node tests/ready-games.js
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const PORT = 3992;
const BASE = `http://127.0.0.1:${PORT}`;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'trivia-ready-'));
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

async function run() {
  const admin = new Client();
  const A = new Client();
  await admin.post('/api/login', { password: 'pw' });
  await A.post('/api/signup', { name: 'משפחת א', email: 'a@test.local', password: 'password1', accept: true });

  // המנהלת בונה משחק: פרק 1 (2 שאלות + בום), פרק 2 (שאלה + בום)
  const ids = [];
  for (const q of [Q.choice('ש1'), Q.number('ש2'), Q.boom('בום 1'), Q.choice('ש3'), Q.boom('בום 2')]) {
    const r = await admin.post('/api/questions', q);
    ids.push(r.data.id);
  }
  check('נוצרו שאלות אצל המנהלת', ids.every(Boolean), ids);
  const g = await admin.post('/api/games', {
    name: 'ערב מוכן', settings: { boom_guess_sec: 12 },
    chapters: [{ number: 1, title: 'פתיחה' }, { number: 2, title: 'גמר' }],
    items: ids.map((id, i) => ({ question_id: id, chapter: i < 3 ? 1 : 2 })),
  });
  check('המנהלת יצרה משחק', g.status === 200 && g.data.id, g.data);

  // שמירה כמשחק מוכן – נוצר מושבת
  let r = await admin.post('/api/admin/ideas/from-game', { game_id: g.data.id });
  check('נוצר משחק מוכן', r.status === 200 && r.data.pack.kind === 'game' && !r.data.pack.active && !r.data.updated, r.data);
  const pack = r.data.pack;
  check('המשחק המוכן כולל את כל הפריטים', pack.question_count === 5, pack);
  check('כותרות הפרקים נשמרו', pack.chapter_titles['1'] === 'פתיחה' && pack.chapter_titles['2'] === 'גמר', pack.chapter_titles);

  // מושבת – לא מוצג ללקוח, ואי אפשר לקבל אותו
  r = await A.get('/api/ideas/games');
  check('משחק מושבת לא מוצג ללקוח', r.status === 200 && r.data.length === 0, r.data);
  r = await A.post(`/api/ideas/games/${pack.id}/take`);
  check('אי אפשר לקבל משחק מושבת', r.status === 404, r.data);

  // שמירה חוזרת – מעדכנת את אותו משחק מוכן (לא יוצרת חדש)
  r = await admin.post('/api/admin/ideas/from-game', { game_id: g.data.id });
  check('שמירה חוזרת מעדכנת', r.data.updated && r.data.pack.id === pack.id, r.data);

  // הפעלה
  r = await admin.put(`/api/admin/ideas/${pack.id}`, { active: true, description: 'ערב שלם' });
  check('הופעל, הסוג נשמר', r.data.active && r.data.kind === 'game', r.data);

  // לא מופיע ברשימות הרעיונות הרגילות
  r = await A.get('/api/ideas');
  check('משחק מוכן לא מופיע ברשימות הרעיונות', !r.data.some((p) => p.id === pack.id), r.data);
  r = await A.get(`/api/ideas/${pack.id}`);
  check('משחק מוכן לא נפתח כרשימת רעיונות', r.status === 404, r.data);

  r = await A.get('/api/ideas/games');
  check('הלקוח רואה את המשחק המוכן עם הרצף', r.data.length === 1 && r.data[0].flow.length === 5 && r.data[0].flow[2].question.type === 'boom', r.data);

  // סדר והקפצה (ניהול ← רשימות רעיונות)
  const mk = async (title, extra = {}) => (await admin.post('/api/admin/ideas', { title, ...extra })).data;
  const L = [await mk('פסח'), await mk('חנוכה'), await mk('פורים'), await mk('כבוי', { active: false })];
  const G2 = await mk('משחק ב', { kind: 'game' });
  const titles = async (u = '/api/ideas') => (await A.get(u)).data.map((p) => p.title).join();
  check('רשימה חדשה – בסוף הסדר', await titles() === 'פסח,חנוכה,פורים', await titles());
  r = await admin.put('/api/admin/ideas/order', { ids: [L[2].id, L[3].id, L[0].id, L[1].id] });
  check('סידור מחדש – הלקוח רואה את הסדר', r.status === 200 && await titles() === 'פורים,פסח,חנוכה', r.data);
  await admin.put(`/api/admin/ideas/${L[0].id}`, { description: 'תיאור' });
  check('עריכת פרטים לא משנה את הסדר', await titles() === 'פורים,פסח,חנוכה', await titles());
  r = await admin.put(`/api/admin/ideas/${L[1].id}/boost`, { on: true, label: ' לחנוכה ', until: '2099-12-31' });
  check('הקפצה נשמרת', r.data.boosted && r.data.boost_label === 'לחנוכה' && r.data.boost_until === '2099-12-31', r.data);
  check('המוקפץ ראשון', await titles() === 'חנוכה,פורים,פסח', await titles());
  await admin.put(`/api/admin/ideas/${L[0].id}/boost`, { on: true });
  check('הקפצה נוספת – החדש ראשון', await titles() === 'פסח,חנוכה,פורים', await titles());
  await admin.put(`/api/admin/ideas/${L[1].id}/boost`, { on: true, label: 'חג' });
  check('עדכון הקפצה – נשאר במקומו', await titles() === 'פסח,חנוכה,פורים', await titles());
  await admin.put('/api/admin/ideas/order', { ids: [L[1].id, L[0].id, L[2].id, L[3].id] });
  check('סידור בין המוקפצים', await titles() === 'חנוכה,פסח,פורים', await titles());
  await admin.put(`/api/admin/ideas/${L[1].id}/boost`, { on: false });
  await admin.put(`/api/admin/ideas/${L[0].id}/boost`, { on: false });
  check('ביטול – כל אחד חוזר למקום הרגיל שלו', await titles() === 'פורים,פסח,חנוכה', await titles());
  await admin.put(`/api/admin/ideas/${L[1].id}/boost`, { on: true, until: '2099-01-01' });
  {
    const { DatabaseSync } = require('node:sqlite');
    const raw = new DatabaseSync(ENV.DB_FILE);
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(new Date());
    raw.prepare('UPDATE idea_packs SET boost_until = ? WHERE id = ?').run(today, L[1].id);
    check('ביום האחרון עדיין מוקפץ', await titles() === 'חנוכה,פורים,פסח', await titles());
    raw.prepare(`UPDATE idea_packs SET boost_until = '2020-01-01' WHERE id = ?`).run(L[1].id);
    raw.close();
  }
  check('אחרי התאריך – ההקפצה נגמרת לבד', await titles() === 'פורים,פסח,חנוכה', await titles());
  await admin.put(`/api/admin/ideas/${G2.id}/boost`, { on: true });
  check('משחק מוכן שהוקפץ – ראשון', await titles('/api/ideas/games') === 'משחק ב,ערב מוכן', await titles('/api/ideas/games'));
  for (const [n, u, b] of [['תאריך שעבר', `/api/admin/ideas/${G2.id}/boost`, { on: true, until: '2020-01-01' }], ['תאריך לא תקין', `/api/admin/ideas/${G2.id}/boost`, { on: true, until: '2099-02-31' }],
    ['סדר עם שני סוגים', '/api/admin/ideas/order', { ids: [L[0].id, G2.id] }], ['סדר עם כפילות', '/api/admin/ideas/order', { ids: [L[0].id, L[0].id] }], ['סדר ריק', '/api/admin/ideas/order', {}]]) {
    r = await admin.put(u, b);
    check(`${n} – נדחה`, r.status === 400, r);
  }
  r = [(await A.put('/api/admin/ideas/order', { ids: [L[0].id] })).status, (await A.put(`/api/admin/ideas/${L[0].id}/boost`, { on: true })).status];
  check('לקוח לא יכול לסדר או להקפיץ', r.every((x) => x === 401 || x === 403), r);
  await admin.api('DELETE', `/api/admin/ideas/${G2.id}`);

  // קבלת המשחק
  r = await A.post(`/api/ideas/games/${pack.id}/take`);
  check('הלקוח קיבל משחק', r.status === 201 && r.data.id, r.data);
  check('קבלה ראשונה: כל השאלות נוספו', r.data.added === 5 && r.data.reused === 0, r.data);
  const gid = r.data.id;
  const d = await A.get(`/api/games/${gid}`);
  check('המשחק שייך ללקוח', d.status === 200 && d.data.owner_id !== undefined, d.data);
  check('שם המשחק', d.data.name === 'ערב מוכן', d.data.name);
  check('כל הפריטים לפי הסדר', d.data.items.map((i) => i.question.text).join(',') === 'ש1,ש2,בום 1,ש3,בום 2', d.data.items);
  check('החלוקה לפרקים נשמרה', d.data.items.map((i) => i.chapter).join(',') === '1,1,1,2,2', d.data.items.map((i) => i.chapter));
  check('כותרות הפרקים במשחק', d.data.chapters.map((c) => c.title).join(',') === 'פתיחה,גמר', d.data.chapters);
  check('ההגדרות הועתקו', d.data.settings.boom_guess_sec === 12, d.data.settings);
  check('השאלות הן עותקים חדשים', d.data.items.every((i) => !ids.includes(i.question_id)), d.data.items);

  const bank = await A.get('/api/questions');
  check('השאלות נוספו למאגר של הלקוח', (bank.data.items || []).length === 5, bank.data);

  // עריכה: הלקוח יכול לשנות את המשחק שקיבל
  r = await A.put(`/api/games/${gid}`, { name: 'הערב שלי', items: d.data.items.slice(0, 3).map((i) => ({ question_id: i.question_id, chapter: 1 })) });
  check('הלקוח עורך את המשחק', r.status === 200 && r.data.name === 'הערב שלי' && r.data.items.length === 3, r.data);

  // קבלה שנייה – משחק נוסף ונפרד, בלי כפילויות במאגר: השאלות הזהות כבר שם (docs/SPEC-duplicates.md)
  r = await A.post(`/api/ideas/games/${pack.id}/take`);
  check('קבלה שנייה יוצרת משחק נפרד', r.status === 201 && r.data.id !== gid, r.data);
  check('קבלה שנייה: כל השאלות כבר היו במאגר', r.data.added === 0 && r.data.reused === 5, r.data);
  const bank2 = (await A.get('/api/questions')).data;
  check('המאגר לא גדל', bank2.items.length === 5 && bank2.dups.extra === 0, bank2.items.length);
  const d2 = await A.get(`/api/games/${r.data.id}`);
  check('המשחק השני משתמש באותן שאלות, לפי הסדר', d2.data.items.map((i) => i.question_id).join() === d.data.items.map((i) => i.question_id).join(), d2.data.items);

  // שאלה ששונתה במאגר – בקבלה הבאה נוסף עותק של הגרסה שבמשחק המוכן (רק היא)
  const changed = d.data.items[0].question;
  await A.api('PUT', `/api/questions/${changed.id}`, { ...changed, category: 'משפחה אחרת' });
  r = await A.post(`/api/ideas/games/${pack.id}/take`);
  check('קבלה שלישית: רק השאלה ששונתה נוספה', r.data.added === 1 && r.data.reused === 4, r.data);

  // המנהלת מקבלת את המשחק המוכן שלה – השאלות כבר במאגר שלה
  const before = (await admin.get('/api/questions')).data.total;
  r = await admin.post(`/api/ideas/games/${pack.id}/take`);
  check('המנהלת: קבלה בלי כפילויות', r.status === 201 && r.data.reused === 5 && (await admin.get('/api/questions')).data.total === before, r.data);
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
