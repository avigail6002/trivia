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

  // תמונת השער: מהגלריה, אוטומטית, או תמונה שהועלתה
  {
    const U = `/api/admin/ideas/${pack.id}/cover`;
    const seen = async () => (await A.get('/api/ideas/games')).data.find((p) => p.id === pack.id)?.cover;
    check('בלי בחירה – התמונה לפי הנושא', await seen() === '', await seen());
    r = await admin.put(U, { cover: 'purim' });
    check('תמונה מהגלריה – הלקוח רואה אותה', r.status === 200 && await seen() === 'purim', r.data);
    await admin.put(`/api/admin/ideas/${pack.id}`, { title: r.data.title });
    await admin.put(`/api/admin/ideas/${pack.id}/boost`, { on: false, promo: { title: 'x' } });
    check('עריכת השם והפרסום לא מוחקות את התמונה', await seen() === 'purim', await seen());
    r = await admin.put(U, { cover: 'https://x.test/a.png' });
    check('כתובת חיצונית נדחית', r.status === 400 && await seen() === 'purim', r.data);
    r = await A.put(U, { cover: 'boom' });
    check('לקוח לא יכול לשנות תמונה', r.status >= 400 && await seen() === 'purim', r.status);
    r = await admin.put(U, { cover: 'none' });
    check('ללא תמונה – הרקע של 7-בום', r.status === 200 && await seen() === 'none', r.data);
    r = await admin.put(U, { cover: '' });
    check('חזרה לאוטומטי', r.status === 200 && await seen() === '', r.data);
  }

  // תקרת השאלות במשחק (shared/game-limits.json)
  {
    const { max_questions: MAX } = require('../shared/game-limits.json');
    const ids = [];
    for (let i = 0; i <= MAX; i++) ids.push((await A.post('/api/questions', { text: `תקרה ${i}`, type: 'choice', options: [{ text: 'א', percent: 100 }, { text: 'ב', percent: 0 }] })).data.id);
    const items = (n) => ids.slice(0, n).map((question_id) => ({ question_id }));
    r = await A.post('/api/games', { name: 'ענק', items: items(MAX + 1) });
    check('יותר מהתקרה – נדחה', r.status === 400 && r.data.error.includes(String(MAX)), r.data);
    r = await A.post('/api/games', { name: 'מלא', items: items(MAX) });
    check('בדיוק בתקרה – נשמר', r.status === 200, r.data);
    const big = r.data.id;
    r = await A.put(`/api/games/${big}`, { name: 'מלא', items: items(MAX + 1) });
    check('הוספה מעל התקרה בעריכה – נדחית', r.status === 400, r.data);
    {
      const raw = new (require('node:sqlite').DatabaseSync)(ENV.DB_FILE);
      raw.prepare('INSERT INTO game_questions (game_id, question_id, position, chapter) VALUES (?, ?, ?, 1)').run(big, ids[MAX], MAX + 1);
      raw.close();
    }
    r = await A.put(`/api/games/${big}`, { name: 'ישן', items: items(MAX + 1) });
    check('משחק ישן שכבר מעל התקרה – עדיין נשמר', r.status === 200, r.data);
    await A.api('DELETE', `/api/games/${big}`);
    for (const id of ids) await A.api('DELETE', `/api/questions/${id}`);
    const full = (await admin.post('/api/admin/ideas', { title: 'משחק מלא', kind: 'game', active: false })).data;
    const list = (await admin.post('/api/admin/ideas', { title: 'רשימה ארוכה', kind: 'list', active: false })).data;
    {
      const raw = new (require('node:sqlite').DatabaseSync)(ENV.DB_FILE);
      const ins = raw.prepare(`INSERT INTO idea_questions (pack_id, text, type, options, sort, created_at) VALUES (?, ?, 'choice', '[{"text":"א","percent":100},{"text":"ב","percent":0}]', ?, '2026-01-01 00:00:00')`);
      for (let i = 0; i < MAX; i++) { ins.run(full.id, `מ${i}`, i + 1); ins.run(list.id, `ר${i}`, i + 1); }
      raw.close();
    }
    const one = { text: 'עוד אחת', type: 'choice', options: [{ text: 'א', percent: 100 }, { text: 'ב', percent: 0 }] };
    r = [(await admin.post(`/api/admin/ideas/${full.id}/questions`, one)).status, (await admin.post(`/api/admin/ideas/${list.id}/questions`, one)).status];
    check('משחק מוכן מלא – לא נוספת שאלה, ורשימת שאלות – בלי תקרה', r[0] === 400 && r[1] < 300, r);
    const extra = (await admin.get(`/api/admin/ideas/${list.id}`)).data.questions.slice(0, 2).map((q) => q.id);
    r = await admin.post(`/api/admin/ideas/${full.id}/questions`, { from_library_ids: extra });
    check('שיוך למשחק מוכן מלא – נדחה', r.status === 400 && (await admin.get(`/api/admin/ideas/${full.id}`)).data.questions.length === MAX, r.data);
    await admin.api('DELETE', `/api/admin/ideas/${full.id}`);
    await admin.api('DELETE', `/api/admin/ideas/${list.id}`);
  }

  // סדר והקפצה (ניהול ← רשימות רעיונות)
  const mk = async (title, extra = {}) => (await admin.post('/api/admin/ideas', { title, ...extra })).data;
  const L = [await mk('פסח'), await mk('חנוכה'), await mk('פורים'), await mk('כבוי', { active: false })];
  const G2 = await mk('משחק ב', { kind: 'game' });
  const titles = async (u = '/api/ideas') => (await A.get(u)).data.map((p) => p.title).join();
  check('רשימה חדשה – בסוף הסדר', await titles() === 'פסח,חנוכה,פורים', await titles());
  r = await admin.put('/api/admin/ideas/order', { ids: [L[2].id, L[3].id, L[0].id, L[1].id] });
  check('סידור מחדש – הלקוח רואה את הסדר', r.status === 200 && await titles() === 'פורים,פסח,חנוכה', r.data);
  {
    // בניהול: המפורסמים תמיד למעלה, ואחריהם מה שלא מפורסם. הפעלה מעלה, כיבוי מוריד
    const mine = async () => (await admin.get('/api/admin/ideas')).data.filter((p) => L.some((x) => x.id === p.id)).map((p) => p.title).join();
    check('ניהול: מה שלא מפורסם – אחרי כל המפורסמים', await mine() === 'פורים,פסח,חנוכה,כבוי', await mine());
    await admin.put(`/api/admin/ideas/${L[2].id}`, { active: false });
    check('ניהול: כיבוי מוריד אל הלא מפורסמים', await mine() === 'פסח,חנוכה,פורים,כבוי', await mine());
    await admin.put(`/api/admin/ideas/${L[3].id}`, { active: true });
    check('ניהול: פרסום מעלה אל המפורסמים', await mine() === 'כבוי,פסח,חנוכה,פורים' || await mine() === 'פסח,כבוי,חנוכה,פורים' || await mine() === 'פסח,חנוכה,כבוי,פורים', await mine());
    await admin.put(`/api/admin/ideas/${L[2].id}`, { active: true });
    await admin.put(`/api/admin/ideas/${L[3].id}`, { active: false });
  }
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

  // פרסום בדף הבית, משחק חינם ולחיצה אחת
  {
    const pub = async (u) => { const x = await fetch(BASE + u); return { status: x.status, data: await x.json().catch(() => null) }; };
    const all = (await admin.get('/api/admin/ideas')).data;
    const tu = all.find((p) => p.title === 'טריוויה לט"ו בשבט');
    const cp = all.find((p) => p.title === 'משחק לשניים');
    check('המשחקים המוכנים נכנסו כבויים', tu && cp && !tu.active && !cp.active && tu.question_count === 12 && cp.question_count === 10, [tu, cp]);
    check('כבוי – לא מפורסם ולא נגיש', (await pub('/api/public/promos')).data.length === 0 && (await pub(`/api/public/promos/${cp.id}`)).status === 404);
    check('בלי משחק מפורסם – אין דף משחקים', (await pub('/api/public/landing')).data.has_promos === false && (await pub('/ready-games')).status === 404);
    await admin.put(`/api/admin/ideas/${cp.id}`, { active: true });
    r = await pub('/api/public/promos');
    check('יש משחק מפורסם – יש דף משחקים', (await pub('/api/public/landing')).data.has_promos === true && (await pub('/ready-games')).status === 200);
    check('הופעל – מופיע בדף הבית, עם שאלת טעימה', r.data.length === 1 && r.data[0].free_players === 2 && r.data[0].tease.options[r.data[0].tease.right] === 'ים המלח', r.data);
    const boost = (b) => admin.put(`/api/admin/ideas/${cp.id}/boost`, b);
    r = await boost({ on: false, home: true, label: 'חדש', promo: { title: 'כותרת', cta: 'קדימה', cover: 'sea', cover_view: { x: 0.3, y: 2, z: 1.5, r: 2.05 }, tease_id: 0 } });
    const c1 = (await pub('/api/public/promos')).data[0];
    check('עריכת הפרסום', c1.title === 'כותרת' && c1.cta === 'קדימה' && c1.label === 'חדש' && c1.cover === 'sea' && JSON.stringify(c1.cover_view) === '{"x":0.3,"y":1,"z":1.5,"r":2.05}' && c1.tease === null && c1.free_players === 2, c1);
    check('מספר חינם לא תקין – נדחה', (await boost({ on: false, home: true, free_players: 500 })).status === 400);
    const t1 = (await A.post(`/api/ideas/games/${cp.id}/take`, { once: true })).data;
    const t2 = (await A.post(`/api/ideas/games/${cp.id}/take`, { once: true })).data;
    check('לחיצה חוזרת – אותו משחק', t1.id && t1.id === t2.id && t2.existing, [t1, t2]);
    const g1 = (await A.get('/api/games')).data.find((g) => g.id === t1.id);
    check('משחק חינם לא נעול', g1 && g1.locked === false, g1);
    r = await A.post(`/api/games/${t1.id}/start`);
    check('משחק חינם מופעל בלי חבילה, לשני משתתפים', r.status === 200 && r.data.max_players === 2, [r.status, r.data?.error, r.data?.max_players]);
    // משחק רגיל נשאר נעול
    await admin.put(`/api/admin/ideas/${tu.id}`, { active: true });
    const t3 = (await A.post(`/api/ideas/games/${tu.id}/take`, { once: true })).data;
    check('משחק מוכן שאינו חינם – לפי החבילה', (await A.post(`/api/games/${t3.id}/start`)).status === 402);
    r = await boost({ on: false, home: false });
    check('הורדה מדף הבית – הכרטיס במאמר נשאר', !(await pub('/api/public/promos')).data.some((p) => p.id === cp.id) && (await pub(`/api/public/promos/${cp.id}`)).status === 200);
    const post = (await admin.get('/api/admin/blog')).data.posts.find((p) => p.slug === 'tu-bishvat-trivia');
    check('המאמר לט"ו בשבט – טיוטה', post && post.status === 'draft' && (await pub('/api/public/blog/tu-bishvat-trivia')).status === 404);
    await admin.put(`/api/admin/blog/${post.id}/status`, { status: 'published' });
    r = await pub('/api/public/blog/tu-bishvat-trivia');
    check('המאמר עם הכרטיס של המשחק', r.data.promo?.id === tu.id && r.data.promo_pack === undefined, r.data?.promo);
    const html = await (await fetch(`${BASE}/take/${tu.id}`)).status;
    check('‎/take – דף קיים', html === 200, html);
    for (const id of [t1.id, t3.id]) { await A.post(`/api/games/${id}/reset`); await A.api('DELETE', `/api/games/${id}`); }
    for (const id of [tu.id, cp.id]) await admin.put(`/api/admin/ideas/${id}`, { active: false });
  }

  // מאגר מוכן בניהול: נפרד מהאזור האישי, לא מפורסם, ונערך מתוך הניהול
  {
    const pub = async (u) => (await fetch(BASE + u)).json();
    const all = (await admin.get('/api/admin/ideas')).data;
    const fam = all.find((p) => p.title === 'ערב משפחתי כיף');
    const seeded = ['ערב משפחתי כיף', 'שבע ברכות', 'עולם וטבע', 'מתוך הכתובים', 'משחק לאינטליגנטים', 'טריוויה לפורים'].map((t) => all.find((p) => p.title === t));
    check('המשחקים החדשים נכנסו, לא מפורסמים', seeded.every((p) => p && !p.active && p.question_count === 14), seeded);
    const mineBefore = (await admin.get('/api/questions')).data.items.length;
    const url = `/api/admin/ideas/${fam.id}/editor`;
    let e = (await admin.get(url)).data;
    check('עורך: שני פרקים עם כותרות', e.chapters.length === 2 && e.chapters[0].title === 'מתחממים' && e.items.length === 14 && e.items[7].chapter === 2, e.chapters);
    check('עורך – רק למנהלת', [401, 403].includes((await A.get(url)).status) && [401, 403].includes((await A.get('/api/admin/library')).status));
    const lib = (await admin.get('/api/admin/library')).data.items;
    const other = lib.find((q) => q.pack_title === 'ידע עולם');
    const bank = (await admin.post('/api/questions', { text: 'שאלה אישית של המנהלת', type: 'number', answer_value: 5 })).data;
    const its = e.items.map((x) => ({ question_id: x.question_id, chapter: x.chapter, mode: x.mode }));
    const [gone] = its.splice(0, 1);
    const stop = its[2].question_id;
    const booms = its.filter((x) => e.items.find((y) => y.question_id === x.question_id).type === 'boom');
    const items = [{ question_id: other.id, chapter: 1 }, { question_id: -bank.id, chapter: 1, mode: 'individual' }, ...its];
    const save = (b) => admin.put(url, { name: 'ערב משפחתי', settings: { ...e.settings, stops: [stop, other.id], boom_finalists: { [booms[0].question_id]: 4 } }, chapters: [{ number: 1, title: 'חדש' }, { number: 2, title: 'סוף' }], ...b });
    check('פריט כפול – נדחה', (await save({ items: [...items, items[0]] })).status === 400);
    check('שאלה אישית של מישהו אחר – נדחית', (await save({ items: [{ question_id: -999999, chapter: 1 }] })).status === 400);
    check('בלי שם – נדחה', (await save({ items, name: '' })).status === 400);
    r = await save({ items });
    e = r.data;
    check('שמירה: עותקים, סדר, שם וכותרות', r.status === 200 && e.name === 'ערב משפחתי' && e.items.length === 15 && e.items[0].question.text === other.text && e.items[0].question_id !== other.id
      && e.items[1].question.text === bank.text && e.chapters[0].title === 'חדש' && !e.items.some((x) => x.question_id === gone.question_id), r.data);
    check('העצירה עברה למזהה של העותק', e.settings.stops.includes(e.items[0].question_id) && e.settings.stops.includes(stop) && e.settings.stops.length === 2, e.settings.stops);
    const l2 = (await admin.get('/api/admin/library')).data.items;
    check('המקור נשאר ברשימה שלו', l2.some((q) => q.places.length === 2 && q.places.some((p) => p.id === other.id && p.pack_title === 'ידע עולם')), l2.filter((q) => q.text === other.text));
    r = await admin.post(`/api/admin/ideas/${fam.id}/questions`, { text: 'נוספה בסוף', type: 'number', answer_value: 3 });
    check('שאלה חדשה נכנסת לפרק האחרון', r.data.chapter === 2, r.data);
    check('המאגר האישי לא השתנה', (await admin.get('/api/questions')).data.items.length === mineBefore + 1);
    check('לקוח לא יכול לקחת משחק לא מפורסם', (await A.post(`/api/ideas/games/${fam.id}/take`)).status === 404);
    r = await admin.post(`/api/admin/ideas/${fam.id}/take`);
    const g = (await admin.get(`/api/games/${r.data.id}`)).data;
    const at = (id) => g.items.findIndex((x) => x.question_id === id);
    check('המנהלת לוקחת לאזור שלה, עם העצירות והבום', g.items.length === 16 && g.settings.stops.map(at).sort((a, b) => a - b).join() === [0, e.items.findIndex((x) => x.question_id === stop)].join()
      && Object.values(g.settings.boom_finalists).join() === '4' && at(Number(Object.keys(g.settings.boom_finalists)[0])) === e.items.findIndex((x) => x.question_id === booms[0].question_id), g.settings);
    r = await admin.post('/api/admin/ideas/from-game', { game_id: g.id });
    const again = await admin.post('/api/admin/ideas/from-game', { game_id: g.id });
    const fresh = await admin.post('/api/admin/ideas/from-game', { game_id: g.id, fresh: true });
    check('ממשחק אישי למשחק מוכן: יצירה, עדכון, או עוד אחד', !r.data.updated && again.data.updated && again.data.pack.id === r.data.pack.id && fresh.data.pack.id !== r.data.pack.id);
    const back = (await admin.get(`/api/admin/ideas/${fresh.data.pack.id}/editor`)).data;
    check('העצירות עברו גם בכיוון הזה', back.settings.stops.length === 2 && back.settings.stops.every((x) => back.items.some((y) => y.question_id === x)), back.settings.stops);
    r = await admin.post('/api/admin/library/take', { question_ids: [lib.find((q) => q.text === 'מהי בירת יפן?').id] });
    check('שאלה מוכנה למאגר האישי', r.data.copied === 1, r.data);

    // אותה שאלה בכמה משחקים – פעם אחת במאגר, ועריכה מעדכנת את כולם
    {
      const L = async (t) => (await admin.get('/api/admin/library')).data.items.filter((q) => q.text === t);
      const T = 'כמה ימים יש בשבוע אחד?';
      const dq = { text: T, type: 'number', answer_value: 7 };
      const two = (await admin.get('/api/admin/ideas')).data.filter((p) => ['ידע עולם', 'שבע ברכות'].includes(p.title));
      for (const [i, p] of two.entries()) await admin.post(`/api/admin/ideas/${p.id}/questions`, { ...dq, category: `קטגוריה ${i}` });
      check('אותו נוסח בסוג אחר – מסומן', (await L('כמה דקות יש ביממה?')).every((x) => x.other_types.length === 1 && x.versions === 1));
      let [q, ...rest] = await L(T);
      check('שאלה בשני מקומות מוצגת פעם אחת', q && !rest.length && q.places.length === 2 && q.versions === 1, q);
      const other2 = q.places.find((p) => p.id !== q.id);
      const otherCat = (await admin.get(`/api/admin/ideas/${other2.pack_id}`)).data.questions.find((x) => x.id === other2.id).category;
      r = await admin.put(`/api/admin/library/${q.id}`, { ...q, answer_value: 8 });
      check('עריכה מעדכנת את כל המקומות', r.status === 200 && r.data.also_updated === 1, r.data);
      [q, ...rest] = await L(T);
      check('אחרי עריכה – עדיין פעם אחת', !rest.length && q.places.length === 2 && q.answer_value === 8, [q, rest]);
      check('הקטגוריה של המקום השני נשארה', (await admin.get(`/api/admin/ideas/${other2.pack_id}`)).data.questions.find((x) => x.id === other2.id).category === otherCat);
      // גרסאות שכבר נפרדו
      const list = (await admin.get('/api/admin/ideas')).data.find((p) => p.title === 'עולם וטבע');
      await admin.post(`/api/admin/ideas/${list.id}/questions`, { ...q, answer_value: 7 });
      let v = await L(T);
      check('שתי גרסאות – מסומנות', v.length === 2 && v.every((x) => x.versions === 2), v);
      check('איחוד ומחיקה – רק למנהלת', [401, 403].includes((await A.post(`/api/admin/library/${q.id}/unify`)).status) && [401, 403].includes((await A.put(`/api/admin/library/${q.id}`, q)).status));
      await admin.post(`/api/admin/library/${v.find((x) => x.answer_value === 7).id}/unify`);
      v = await L(T);
      check('להשאיר רק את זו', v.length === 1 && v[0].answer_value === 7 && v[0].places.length === 3 && v[0].versions === 1, v);
      r = await admin.api('DELETE', `/api/admin/library/${v[0].id}`);
      check('מחיקה מכל המקומות', r.data.count === 3 && !(await L(T)).length, r.data);

      // בחירה מרובה: קטגוריה ומחיקה לכמה שאלות יחד, בכל המקומות
      const M = ['שאלה מרובה א', 'שאלה מרובה ב'];
      for (const p of two) for (const t of M) await admin.post(`/api/admin/ideas/${p.id}/questions`, { ...dq, text: t });
      const ids = async () => (await Promise.all(M.map(L))).flat().map((x) => x.id);
      const inPack = async (p) => (await admin.get(`/api/admin/ideas/${p.id}`)).data.questions.filter((x) => M.includes(x.text));
      let sel = await ids();
      check('בחירה מרובה – רק למנהלת', [401, 403].includes((await A.post('/api/admin/library/bulk', { ids: sel, set: { category: 'x' } })).status) && [401, 403].includes((await A.post('/api/admin/library/bulk-delete', { ids: sel })).status));
      r = await admin.post('/api/admin/library/bulk', { ids: sel, set: { category: 'קטגוריה חדשה' } });
      check('שינוי קטגוריה מרובה – בכל המקומות', r.status === 200 && r.data.changed === 4 && [...await inPack(two[0]), ...await inPack(two[1])].every((x) => x.category === 'קטגוריה חדשה'), r.data);
      const here = await inPack(two[0]);
      r = await admin.post(`/api/admin/ideas/${two[1].id}/questions/bulk-delete`, { ids: here.map((x) => x.id) });
      check('מחיקה מרובה ברשימה לא נוגעת ברשימה אחרת', r.status === 404 && (await inPack(two[0])).length === 2, r.data);
      r = await admin.post(`/api/admin/ideas/${two[0].id}/questions/bulk-delete`, { ids: here.map((x) => x.id) });
      check('מחיקה מרובה מרשימה אחת', r.data.count === 2 && !(await inPack(two[0])).length && (await inPack(two[1])).length === 2, r.data);
      sel = await ids();
      r = await admin.post('/api/admin/library/bulk-delete', { ids: sel });
      check('מחיקה מרובה מהמאגר', r.data.count === 2 && !(await ids()).length, r.data);
      check('בלי בחירה – שגיאה ברורה', (await admin.post('/api/admin/library/bulk-delete', { ids: [] })).status === 400);
    }

    // דף המחירים: התנסות חינם, ומשחק מוכן שחינם לשניים
    await admin.put('/api/admin/settings', { trial_enabled: true, trial_players: 2 });
    const cp = all.find((p) => p.title === 'משחק לשניים');
    await admin.put(`/api/admin/ideas/${cp.id}`, { active: true });
    let l = await pub('/api/public/landing');
    check('בדף המחירים כרטיס חינמי אחד: ההתנסות', l.trial_players === 2 && l.free_games === undefined, l);
    check('המשחק לשניים נשאר חינם לשניים', (await admin.get('/api/admin/ideas')).data.find((p) => p.id === cp.id).free_players === 2);
  }

  // כותרת משותפת לכמה משחקים
  {
    const pub = async (u) => (await fetch(BASE + u)).json();
    const all = async () => (await admin.get('/api/admin/ideas')).data;
    const ids = (await all()).filter((p) => ['ארץ ישראל', 'עולם וטבע', 'שבע ברכות'].includes(p.title)).map((p) => p.id);
    const U = '/api/admin/pack-groups';
    // מוזיקה חסידית (shared/ready-library-4.json)
    {
      const more = require('../shared/ready-library-4.json');
      const lists = (await admin.get('/api/admin/ideas?kind=list')).data;
      const got = more.lists.map((l) => lists.find((p) => p.title === l.title));
      check('רשימות המוזיקה החסידית נכנסו, לא מפורסמות', got.every((p, i) => p && !p.active && p.question_count === more.lists[i].questions.length), got);
      const clips = (await admin.get('/api/admin/library')).data.items.filter((q) => q.places.some((p) => p.pack_id === got[1].id));
      check('שאלות האזנה מסומנות שמחכות להשלמה', clips.length === 14 && clips.every((q) => q.needs_edit), clips[0]);
    }
    // התוספת לט"ו בשבט, טבע וידע כללי (shared/ready-library-2.json)
    {
      const more = require('../shared/ready-library-2.json');
      const packs = await all();
      const lists = (await admin.get('/api/admin/ideas?kind=list')).data.filter((p) => p.kind === 'list');
      const got = more.games.map((g) => packs.find((p) => p.title === g.title));
      check('משחקי התוספת נכנסו, לא מפורסמים', got.every((p) => p && !p.active && p.question_count === 14), got);
      check('רשימות התוספת נכנסו, לא מפורסמות', more.lists.every((l) => lists.some((p) => p.title === l.title && p.category === l.category && !p.active && p.question_count === l.questions.length)), lists.map((p) => p.title));
      const e = (await admin.get(`/api/admin/ideas/${got[0].id}/editor`)).data;
      check('קטגוריה לשאלות של משחקי העונה', got[0].category === 'חגים' && e.items.every((x) => x.question.category === 'ט"ו בשבט'), e.items?.[0]);
      const today = new Date().toISOString().slice(0, 10);
      const seeded = (await admin.get(U)).data;
      if (today < more.group.until) {
        check('כותרת מוכנה לט"ו בשבט: הקיים ושני החדשים', seeded.length === 1 && seeded[0].title === 'ט"ו בשבט' && seeded[0].games.length === 3 && seeded[0].games[0].title === more.group.with, seeded);
        await admin.api('DELETE', `${U}/${seeded[0].id}`);
      }
    }
    const body = { title: 'ט"ו בשבט', text: 'שלושה משחקים', label: 'לט"ו בשבט', until: '2099-01-20', on: true, home: true, ids };
    check('כותרת – רק למנהלת', [401, 403].includes((await A.post(U, body)).status) && [401, 403].includes((await A.get(U)).status));
    check('כותרת – קלט לא תקין', (await admin.post(U, { ...body, title: '' })).status === 400 && (await admin.post(U, { ...body, ids: ids.slice(0, 1) })).status === 400
      && (await admin.post(U, { ...body, ids: [ids[0], 999999] })).status === 400 && (await admin.post(U, { ...body, until: '2020-01-01' })).status === 400);
    check('קלט שנדחה לא משאיר כותרת', (await admin.get(U)).data.length === 0);
    r = await admin.post(U, body);
    const g = r.data;
    check('כותרת נוצרה', r.status === 201 && g.games.length === 3 && g.on && g.home && g.until === '2099-01-20' && g.label === 'לט"ו בשבט', g);
    const mine = (l) => l.filter((x) => x.games || ids.includes(x.id));
    check('משחקים לא מפורסמים – לא מוצגים', mine(await pub('/api/public/promos')).length === 0);
    await admin.put(`/api/admin/ideas/${ids[0]}`, { active: true });
    let h = mine(await pub('/api/public/promos'));
    check('משחק מפורסם אחד – כרטיס רגיל', h.length === 1 && h[0].id === ids[0] && !h[0].games, h);
    await admin.put(`/api/admin/ideas/${ids[1]}`, { active: true });
    h = mine(await pub('/api/public/promos'));
    check('שניים – כרטיס אחד עם הכותרת', h.length === 1 && h[0].id === `g${g.id}` && h[0].title === 'ט"ו בשבט' && h[0].games.length === 2 && h[0].games[0].tease && h[0].games.map((x) => x.id).join() === ids.slice(0, 2).join(), h);
    const cust = (await A.get('/api/ideas/games')).data.filter((p) => ids.includes(p.id));
    check('אצל הלקוחות – הכותרת על כל משחק', cust.length === 2 && cust.every((p) => p.group?.title === 'ט"ו בשבט' && p.boosted && p.promo === undefined), cust);
    // התמונה בפרסומת: אוטומטי – של המשחק הראשון שנבחרה לו תמונה; בחירה לכותרת גוברת, ונשמרת גם בעריכה שלא נוגעת בה
    {
      const cover = async () => mine(await pub('/api/public/promos'))[0].cover;
      check('תמונת הכותרת – בלי בחירה ריק', (await cover()) === '', await cover());
      await admin.put(`/api/admin/ideas/${ids[1]}/cover`, { cover: 'world' });
      check('אוטומטי – התמונה של משחק שבכותרת', (await cover()) === 'world');
      let s = await admin.put(`${U}/${g.id}`, { ...body, cover: 'smart', cover_view: { x: 0.4, y: 0.5, z: 1, r: 2.05 } });
      check('תמונה ומיקום לכותרת', s.status === 200 && s.data.cover_view.x === 0.4 && (await cover()) === 'smart', s.data);
      await admin.put(`${U}/${g.id}`, { ...body });
      check('עריכה בלי תמונה – הבחירה נשארת', (await cover()) === 'smart');
      check('מיקום לא תקין נדחה', (await admin.put(`${U}/${g.id}`, { ...body, cover: 'smart', cover_view: { x: 'a', y: 0, z: 1, r: 2 } })).status === 400);
      s = await admin.put(`${U}/${g.id}`, { ...body, cover: 't-chess' });
      check('תמונה אחרת – המיקום מתאפס', (await cover()) === 't-chess' && s.data.cover_view === null);
      check('תמונה לא תקינה נדחית', (await admin.put(`${U}/${g.id}`, { ...body, cover: '../x' })).status === 400 && (await admin.put(`${U}/${g.id}`, { ...body, cover: 'https://x.co/a.png' })).status === 400 && (await cover()) === 't-chess', await cover());
      s = await A.post(`${U}/cover`, {});
      check('העלאת תמונה לכותרת – רק למנהלת', [401, 403].includes(s.status), s.status);
      await admin.put(`${U}/${g.id}`, { ...body, cover: '' });
      check('חזרה לאוטומטי', (await cover()) === 'world');
      await admin.put(`/api/admin/ideas/${ids[1]}/cover`, { cover: '' });
    }
    // החיפוש באזור האישי: גרשיים, אותיות שימוש, כמה מילים, "חינם" וקטגוריות
    {
      const code = require('node:fs').readFileSync(require('node:path').join(__dirname, '../client/src/components/readySearch.js'), 'utf8');
      const find = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
      const list = [{ title: 'שבעת המינים', description: 'הפירות של ט"ו בשבט', category: 'חגים', free_players: 0 }, { title: 'קל וכיף', category: 'ילדים', free_players: 2 }, { title: 'פורים', category: 'חגים', free_players: 0 }];
      const hits = (q) => list.filter((p) => find.matches(find.searchText(p, ['שדה מוקשים']), q)).map((p) => p.title).join();
      check('חיפוש: בלי גרשיים ובכל סדר', hits('בשבט טו') === 'שבעת המינים' && hits('ט״ו') === 'שבעת המינים', hits('בשבט טו'));
      check('חיפוש: אות שימוש, חינם וסוג שאלה', hits('לילדים') === 'קל וכיף' && hits('חינם') === 'קל וכיף' && hits('מוקשים').split(',').length === 3 && hits('אאא') === '');
const T = [{ tags: { topic: ['פורים', 'חגים'], who: ['ילדים', 'משפחה'] } }, { tags: { topic: ['חגים'], who: ['משפחה'] }, free_players: 2 }, { category: 'ילדים' }, { category: 'טבע' }];
      const n = (f) => T.filter((p) => find.fits(p, f)).length;
      check('סינון: נושא ולמי – גם וגם', n({}) === 4 && n({ topic: 'חגים', who: 'ילדים' }) === 1 && n({ who: 'ילדים' }) === 2 && n({ topic: 'חגים', free: true }) === 1 && n({ topic: 'טבע', who: 'ילדים' }) === 0);
      check('שורות הסינון: מהנפוצה, וקטגוריה ישנה במקומה', find.facetsOf(T, 'topic').join() === 'חגים,טבע,פורים' && find.facetsOf(T, 'who').join() === 'ילדים,משפחה');
    }
    // תגיות: אוטומטיות למשחק חדש, נשמרות מהעורך, גם בעריכה ובפרסום
    {
      const U = '/api/admin/ideas/tags';
      const row = async () => (await admin.get('/api/admin/ideas')).data.find((p) => p.id === pack.id);
      const cust = async () => (await A.get('/api/ideas/games')).data.find((p) => p.id === pack.id);
      const was = await row();
      check('תגיות: משחק מוכן חדש מתויג לבד', was.tags.who.length > 0 && !('tags_suggest' in was), was);
      const ed = (await admin.get(`/api/admin/ideas/${pack.id}/editor`)).data;
      const put = await admin.put(`/api/admin/ideas/${pack.id}/editor`, { ...ed, tags: { topic: ['חנוכה', 'חגים'], who: ['ילדים'] } });
      const kept = await admin.put(`/api/admin/ideas/${pack.id}/editor`, { ...ed, tags: undefined });
      check('תגיות: נשמרות מעריכת המשחק, ובלי תגיות בשמירה לא נמחקות', put.status === 200 && kept.status === 200 && (await row()).tags.topic.join() === 'חנוכה,חגים' && (await admin.get(U)).data.topic.includes('חנוכה'), [put.data, (await row()).tags]);
      const s = await admin.put(U, { items: [{ id: pack.id, topic: ['  חגים ', 'חגים', 'ט"ו בשבט', 'טו בשבט', ''], who: ['ילדים'] }] });
      check('תגיות: נשמרות נקיות ובלי כפילות', s.status === 200 && JSON.stringify((await row()).tags) === JSON.stringify({ topic: ['חגים', 'ט"ו בשבט'], who: ['ילדים'] }), (await row()).tags);
      await admin.put(`/api/admin/ideas/${pack.id}/boost`, { on: false, promo: { title: 'y' } });
      await admin.put(`/api/admin/ideas/${pack.id}`, { title: was.title });
      check('תגיות: נשארות אחרי עריכה ופרסום, ומגיעות ללקוח', (await cust()).tags.who.join() === 'ילדים');
      const all = (await admin.get('/api/admin/ideas')).data;
      const lib = (await admin.get('/api/admin/library')).data.items;
      check('תיוג: כל משחקי הספרייה מתויגים, ובלי שמות כפולים', all.filter((p) => p.kind === 'game' && p.title !== was.title && p.tags).length >= 15
        && !all.concat(lib).some((x) => ['זוגות', 'משפחתי', 'כללי', 'בעלי חיים'].includes(x.category)), [...new Set(lib.map((q) => q.category))]);
      await admin.put(U, { items: [{ id: pack.id, topic: ['כללי'], who: ['משפחתי', 'זוגות', 'משפחה'] }] });
      check('תגית בשם אחר נשמרת בשם הקבוע', JSON.stringify((await row()).tags) === JSON.stringify({ topic: ['ידע כללי'], who: ['משפחה', 'לשניים'] }), (await row()).tags);
      check('תגיות: רק למנהלת, ורק למשחק קיים', [401, 403].includes((await A.put(U, { items: [{ id: pack.id, topic: [] }] })).status) && (await admin.put(U, { items: [{ id: 99999 }] })).status === 400 && (await admin.put(U, {})).status === 400);
    }
    // שאלות שחוזרות ברשימה: רק עותק זהה לגמרי נחשב מיותר, והוותיקה נשארת
    {
      const code = require('node:fs').readFileSync(require('node:path').join(__dirname, '../client/src/admin/sameQuestion.js'), 'utf8').replace(/^import .*$/m, 'const baseType = (t) => t;');
      const { findRepeats } = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
      const q = (id, text, x = {}) => ({ id, text, type: 'choice', category: 'א', difficulty: 1, options: [{ text: '5', percent: 100 }, { text: '6', percent: 0 }], ...x });
      const r = findRepeats([q(9, 'כמה ספרים?'), q(2, 'כמה ספרים?'), q(3, 'כמה  ספרים'), q(4, 'אחרת'), q(5, 'קושי', { difficulty: 1 }), q(6, 'קושי', { difficulty: 3 })]);
      check('כפולים ברשימה: זיהוי וקיבוץ', r.texts === 2 && r.byId.get(3).same.map((x) => x.id).join() === '2,3,9' && !r.byId.has(4));
      check('כפולים ברשימה: רק עותק זהה לגמרי נמחק, והוותיקה נשארת', r.extra.map((x) => x.id).join() === '9' && r.byId.get(9).twinOf === 2 && r.byId.get(6).diff.join() === 'קושי', r.extra);
    }
    // כל תמונה בגלריה נשמרת בשרת, ויש לה גוון לכרטיס; לחפצים הקלאסיים יש גם שורה ותמונה גבוהה
    {
      const fs = require('node:fs'); const path = require('node:path');
      const dir = (d) => fs.readdirSync(path.join(__dirname, '../client/src/assets', d)).filter((n) => n.endsWith('.webp')).map((n) => n.slice(0, -5));
      const covers = dir('covers'); const season = dir('season');
      const tones = require('../client/src/assets/covers/tones.json');
      const bad = [];
      for (const cover of covers) if ((await admin.put(`${U}/${g.id}`, { ...body, cover })).data.cover !== cover || !/^#[0-9a-f]{6}$/.test(tones[cover])) bad.push(cover);
      check('כל התמונות בגלריה נשמרות, ולכל אחת גוון', covers.length >= 80 && !bad.length, bad);
      check('לחפצים הקלאסיים שורה ותמונה גבוהה', covers.filter((c) => /^t-(?!boom)/.test(c)).every((c) => season.includes(c.slice(2)) && season.includes(`${c.slice(2)}-row`)));
      await admin.put(`${U}/${g.id}`, { ...body, cover: '' });
    }
    // עריכת הפרסום של משחק אחד לא מוציאה אותו מהכותרת
    await admin.put(`/api/admin/ideas/${ids[1]}/boost`, { on: true, home: true, label: 'לט"ו בשבט', promo: { title: 'שם אחר' } });
    check('עריכת משחק – נשאר בכותרת', (await admin.get(U)).data[0].games.length === 3);
    r = await admin.put(`${U}/${g.id}`, { ...body, title: 'חדש', ids: ids.slice(1) });
    const out = (await all()).find((p) => p.id === ids[0]);
    check('משחק שיצא – יורד מההבלטה ונשאר מפורסם', r.data.title === 'חדש' && r.data.games.length === 2 && !out.boosted && !out.home && out.active && !out.promo.group, out);
    check('כותרת שלא קיימת', (await admin.put(`${U}/999`, body)).status === 404 && (await admin.api('DELETE', `${U}/999`)).status === 404);
    await admin.api('DELETE', `${U}/${g.id}`);
    check('ביטול הכותרת – המשחקים נשארים', (await admin.get(U)).data.length === 0 && (await all()).filter((p) => ids.includes(p.id) && !p.promo.group && !p.boosted && !p.home).length === 3);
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
