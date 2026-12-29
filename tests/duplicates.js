// כפילויות במאגר (docs/SPEC-duplicates.md): הספירה בטבלה, נוסח מדויק, איחוד עותקים זהים (המשחקים והתוצאות עוברים,
// העותקים לארכיון), מה לא מאוחד (מוצגת עכשיו במשחק פעיל / שני העותקים באותו משחק), וייבוא: כפולה = אותו נוסח באותה קטגוריה.
// מסד זמני ופורט 3962 – לא נוגע במסד האמיתי. הפעלה: node tests/duplicates.js
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const PORT = 3962;
const BASE = `http://127.0.0.1:${PORT}`;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'trivia-dups-'));
const ENV = {
  ...process.env, PORT: String(PORT), PASSWORD_POLICY: 'test', QUESTION_FLOW: 'off', DB_FILE: path.join(TMP, 't.db'), ADMIN_PASSWORD: 'pw', ADMIN_EMAIL: 'boss@test.local',
  SESSION_SECRET: 's', YEMOT_TOKEN: 'tok', PUBLIC_URL: 'http://app.test', NODE_ENV: 'test', PAYMENT_PROVIDER: 'mock', BREVO_API_KEY: '',
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, c, d) => { results.push({ name, ok: Boolean(c) }); console.log(`${c ? 'PASS' : 'FAIL'}  ${name}${c ? '' : '  →  ' + String(JSON.stringify(d)).slice(0, 700)}`); };

class Client {
  constructor() { this.cookie = ''; }
  async api(method, url, body) {
    const opts = { method, headers: { cookie: this.cookie } };
    if (body instanceof FormData) opts.body = body;
    else if (body !== undefined) { opts.body = JSON.stringify(body); opts.headers['content-type'] = 'application/json'; }
    const res = await fetch(BASE + url, opts);
    const set = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
    if (set.length) this.cookie = set.map((c) => c.split(';')[0]).join('; ');
    const text = await res.text();
    try { return { status: res.status, data: JSON.parse(text) }; } catch { return { status: res.status, data: text }; }
  }
  get(u) { return this.api('GET', u); }
  post(u, b = {}) { return this.api('POST', u, b); }
}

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

const capital = (category = 'כללי', first = 'ירושלים') => ({ text: 'מה הבירה?', type: 'choice', category, options: [{ text: first, percent: 100 }, { text: 'חיפה', percent: 0 }] });
const simple = (text) => ({ text, type: 'choice', options: [{ text: 'כן', percent: 100 }, { text: 'לא', percent: 0 }] });

async function run() {
  const admin = new Client(); const A = new Client(); const B = new Client();
  await admin.post('/api/login', { password: 'pw' });
  await A.post('/api/signup', { name: 'משפחת א', email: 'a@test.local', password: 'password1', accept: true });
  await B.post('/api/signup', { name: 'משפחת ב', email: 'b@test.local', password: 'password2', accept: true });
  await admin.api('PUT', '/api/admin/settings', { trial_enabled: true, trial_players: 5 });

  // ---------- 1. הספירה בטבלה ----------
  const c = [];
  for (let i = 0; i < 4; i++) c.push((await A.post('/api/questions', capital())).data);   // 4 עותקים זהים
  const other = (await A.post('/api/questions', capital('משפחת כהן', 'תל אביב'))).data;   // אותו נוסח, משפחה אחרת
  const solo = (await A.post('/api/questions', simple('שאלה יחידה'))).data;
  await B.post('/api/questions', capital());   // אותו נוסח אצל לקוח אחר – לא נחשב
  let list = (await A.get('/api/questions')).data;
  const row = (id) => list.items.find((q) => q.id === id);
  check('same_text counts the text in my bank only', c.every((q) => row(q.id).same_text === 5) && row(other.id).same_text === 5 && row(solo.id).same_text === 1, list.items);
  check('twins: the 4 identical, not the other family', c.every((q) => row(q.id).twins === 3) && row(other.id).twins === 0, list.items);
  check('twin_of: the oldest stays', row(c[0].id).twin_of === null && c.slice(1).every((q) => row(q.id).twin_of === c[0].id), list.items.map((q) => [q.id, q.twin_of]));
  check('summary: 1 repeated text, 3 extra copies', list.dups.texts === 1 && list.dups.extra === 3, list.dups);
  r = await A.get('/api/questions?text=' + encodeURIComponent('מה הבירה?'));
  check('?text= exact: all 5 of this text', r.data.items.length === 5 && r.data.items.every((q) => q.text === 'מה הבירה?'), r.data.items.length);

  // ---------- 2. עותק ששוחק: איחוד מעביר את המשחק והתוצאות לשאלה שנשארת ----------
  const g1 = (await A.post('/api/games', { name: 'ערב ראשון', question_ids: [c[2].id] })).data;
  await A.post(`/api/games/${g1.id}/players`, { players: [{ name: 'דני', phone: '0521111111' }] });
  await A.post(`/api/games/${g1.id}/start`);
  const ph = new Phone('0521111111', 'c1');
  await ph.join((await A.get(`/api/games/${g1.id}`)).data.join_code);
  await A.post(`/api/games/${g1.id}/chapter`);
  await A.post(`/api/games/${g1.id}/next`);
  await ph.send();
  await ph.press('1');
  await ph.hangup();
  await A.post(`/api/games/${g1.id}/end`);
  let rep = (await A.get(`/api/games/${g1.id}/report`)).data;
  check('setup: a copy was played', rep.answers.length === 1 && rep.answers[0].question_id === c[2].id, rep.answers);

  r = await B.post('/api/questions/merge', { ids: c.map((q) => q.id) });
  check("B cannot merge A's questions", r.status === 200 && r.data.merged === 0, r.data);

  r = await A.post('/api/questions/merge', {});
  check('merge all: 3 copies merged', r.status === 200 && r.data.merged === 3 && r.data.busy.length === 0, r.data);
  list = (await A.get('/api/questions')).data;
  check('the oldest stays; the other family stays', list.items.some((q) => q.id === c[0].id) && !c.slice(1).some((q) => list.items.some((x) => x.id === q.id))
    && row(other.id).same_text === 2 && row(c[0].id).twins === 0 && list.dups.extra === 0, list.items);
  rep = (await A.get(`/api/games/${g1.id}/report`)).data;
  check('the played game now points to the kept question, with its answer', rep.items[0].question_id === c[0].id && rep.answers[0].question_id === c[0].id, rep);
  const arch = (await admin.get('/api/admin/archive?tab=question')).data;
  check('the copies are in the archive (restorable)', arch.items.filter((e) => e.title === 'מה הבירה?').length === 3, arch.items);
  check("B's question untouched", (await B.get('/api/questions')).data.items.length === 1);

  // ---------- 3. מה לא מאוחד ----------
  const b1 = (await A.post('/api/questions', simple('שאלה ב'))).data;
  const b2 = (await A.post('/api/questions', simple('שאלה ב'))).data;
  const g2 = (await A.post('/api/games', { name: 'ערב חי', question_ids: [b2.id] })).data;
  await A.post(`/api/games/${g2.id}/start`);
  await A.post(`/api/games/${g2.id}/chapter`);
  await A.post(`/api/games/${g2.id}/next`);
  r = await A.post('/api/questions/merge', { ids: [b1.id, b2.id] });
  check('a copy on screen in a live game is not merged', r.data.merged === 0 && r.data.busy.length === 1 && /ערב חי/.test(r.data.busy[0].reason), r.data);
  await A.post(`/api/games/${g2.id}/end`);
  r = await A.post('/api/questions/merge', { ids: [b1.id, b2.id] });
  check('…after the game moves on – merged', r.data.merged === 1, r.data);
  check('the game uses the kept one', (await A.get(`/api/games/${g2.id}`)).data.items[0].question_id === b1.id);

  const d1 = (await A.post('/api/questions', simple('שאלה ג'))).data;
  const d2 = (await A.post('/api/questions', simple('שאלה ג'))).data;
  await A.post('/api/games', { name: 'שתיהן במשחק', question_ids: [d1.id, d2.id] });
  r = await A.post('/api/questions/merge', { ids: [d1.id, d2.id] });
  check('both copies in the same game – not merged', r.data.merged === 0 && /אותו משחק/.test(r.data.busy[0]?.reason), r.data);

  // ---------- 4. ייבוא: כפולה = אותו נוסח באותה קטגוריה ----------
  const csv = 'שאלה;סוג;קטגוריה;זמן מענה;ערך;יחידה;סולם;גבול טעות;שואלים על;ראשוני;תשובה 1;אחוז 1;תשובה 2;אחוז 2\n'
    + 'מה הבירה?;;כללי;15;;;;;;;באר שבע;100;חיפה;0\n'
    + 'מה הבירה?;;משפחת לוי;15;;;;;;;אילת;100;חיפה;0\n'
    + 'מה הבירה?;;כללי;15;;;;;;;ירושלים;100;חיפה;0\n'
    + 'מה הבירה?;;משפחת לוי;15;;;;;;;אילת;100;חיפה;0\n';
  const fd = new FormData();
  fd.append('file', new Blob([csv], { type: 'text/csv' }), 'q.csv');
  r = await A.post('/api/questions/import', fd);
  check('import: same text + same category skipped, other category added', r.data.inserted === 1 && r.data.duplicates === 3, r.data);
  const why = Object.fromEntries((r.data.skipped || []).map((s) => [s.line, s.reason]));
  check('import: each skipped line with its reason', r.data.skipped?.length === 3 && r.data.skipped.every((s) => s.text === 'מה הבירה?')
    && /תשובות או הגדרות אחרות/.test(why[2]) && /קטגוריה אחרת/.test(why[2]) && /"כללי"/.test(why[2])
    && /זהה לגמרי/.test(why[4]) && /שורה 3/.test(why[5]), r.data.skipped);
  list = (await A.get('/api/questions')).data;
  check('now the text appears 3 times (3 families)', list.items.filter((q) => q.text === 'מה הבירה?').every((q) => q.same_text === 3), list.items);

  // ---------- 5. משחק מוכן עם כל 7 הסוגים: קבלה שנייה לא מוסיפה אף שאלה ----------
  const all = [
    { text: 'אמריקאית', type: 'choice', category: 'כללי', difficulty: 3, options: [{ text: 'א', percent: 100 }, { text: 'ב', percent: 40 }] },
    { text: 'מספרית', type: 'number', answer_value: 1440, unit: 'דקות', scale: 'linear', tolerance: 500 },
    { text: 'סקר', type: 'poll', options: [{ text: 'כחול' }, { text: 'ירוק' }, { text: 'אדום' }], ask_option: 2 },
    { text: 'בום ראשוני', type: 'boom', target: 7919, target_prime: 1 },
    { text: 'מי מבני יעקב?', type: 'mines', pool: 250, players: 3, turn_mode: 'random', time_limit_sec: 12,
      options: ['ראובן', 'שמעון', 'לוי', 'יהודה', 'דן', 'נפתלי', 'גד'].map((t) => ({ text: t, ok: 1 }))
        .concat([{ text: 'אפרים', ok: 0, why: 'נכד' }, { text: 'מנשה', ok: 0, why: 'נכד' }]) },
    { text: 'כמה שנים חי מתושלח?', type: 'team_number', answer_value: 969, unit: 'שנים', range_min: 900, range_max: 1000, time_limit_sec: 120 },
    { text: 'נשארת לוחשת', type: 'team_word', word: 'גחלת', decoys: 'שרמ', code: '3175', burn_sec: 20, team_points: 150, hit_bonus: 60 },
  ];
  const ids = [];
  for (const q of all) {
    const res = await admin.post('/api/questions', q);
    if (res.status !== 201) check(`setup: ${q.type}`, false, res.data);
    ids.push(res.data.id);
  }
  const g = (await admin.post('/api/games', { name: 'כל הסוגים', question_ids: ids })).data;
  const pack = (await admin.post('/api/admin/ideas/from-game', { game_id: g.id })).data.pack;
  await admin.api('PUT', `/api/admin/ideas/${pack.id}`, { active: true });
  const C = new Client();
  await C.post('/api/signup', { name: 'משפחת ג', email: 'c@test.local', password: 'password3', accept: true });
  r = await C.post(`/api/ideas/games/${pack.id}/take`);
  check('all types: first take adds 7', r.status === 201 && r.data.added === 7 && r.data.reused === 0, r.data);
  r = await C.post(`/api/ideas/games/${pack.id}/take`);
  check('all types: second take reuses all 7 (identical detected in every type)', r.status === 201 && r.data.added === 0 && r.data.reused === 7, r.data);
  r = await admin.post(`/api/ideas/games/${pack.id}/take`);
  check('all types: the admin who made it – reuses her own 7', r.data.reused === 7, r.data);

  // ---------- עריכה של שאלה שיש לה עותקים ----------
  {
    const [x, y, z] = [(await A.post('/api/questions', simple('עותק בעריכה'))).data, (await A.post('/api/questions', simple('עותק בעריכה'))).data, (await A.post('/api/questions', simple('עותק בעריכה'))).data];
    const g = (await A.post('/api/games', { name: 'טיוטה', settings: { stops: [y.id] }, items: [{ question_id: y.id }] })).data;
    const g3 = (await A.post('/api/games', { name: 'שתיהן', items: [{ question_id: x.id }, { question_id: z.id }] })).data;
    check('setup: draft games', g.id && g3.id, [g, g3]);
    const edited = { ...simple('עותק בעריכה'), options: [{ text: 'כן, ערוך', percent: 100 }, { text: 'לא', percent: 0 }] };
    await A.api('PUT', `/api/questions/${x.id}`, edited);
    check("keep: B cannot touch A's question", (await B.post(`/api/questions/${x.id}/keep`, { ids: [y.id] })).status === 404);
    const bq = (await B.post('/api/questions', simple('של ב'))).data;
    check("keep: B's own question cannot absorb A's", (await B.post(`/api/questions/${bq.id}/keep`, { ids: [y.id] })).data.merged === 0);
    check('keep: nothing chosen', (await A.post(`/api/questions/${x.id}/keep`, {})).status === 400);
    const k = (await A.post(`/api/questions/${x.id}/keep`, { ids: [x.id, y.id, z.id] })).data;
    check('keep: one merged, same-game one refused', k.merged === 1 && k.busy.length === 1 && k.busy[0].id === z.id, k);
    const d = (await A.get(`/api/games/${g.id}`)).data;
    check('keep: the draft game uses the edited question, its stop moved too', d.items[0].question_id === x.id && d.settings.stops?.[0] === x.id, d.settings);
    const now = (await A.get('/api/questions')).data.items.filter((q) => q.text === 'עותק בעריכה').map((q) => q.id);
    check('keep: the copy left the bank', now.join() === [x.id, z.id].join(), now);
  }
  {
    // קבלה חוזרת של משחק מוכן אחרי עריכה – הגרסה הערוכה, בלי עותק נוסף
    const src = (await admin.post('/api/questions', simple('נערכה אחרי קבלה'))).data;
    const game = (await admin.post('/api/games', { name: 'מוכן לעריכה', items: [{ question_id: src.id }] })).data;
    const pack = (await admin.post('/api/admin/ideas/from-game', { game_id: game.id })).data.pack;
    await admin.api('PUT', `/api/admin/ideas/${pack.id}`, { active: true });
    await A.post(`/api/ideas/games/${pack.id}/take`);
    const mine = () => A.get('/api/questions').then((r) => r.data.items.filter((q) => q.text === 'נערכה אחרי קבלה'));
    const [m] = await mine();
    await A.api('PUT', `/api/questions/${m.id}`, { ...m, options: [{ text: 'שונה', percent: 100 }, { text: 'לא', percent: 0 }] });
    const t = (await A.post(`/api/ideas/games/${pack.id}/take`)).data;
    const after = await mine();
    check('take again after an edit: no second copy, the edited one is used', t.reused === 1 && after.length === 1 && after[0].options[0].text === 'שונה', [t, after]);
  }
}

let r;
(async () => {
  try {
    await startServer();
    await run();
  } catch (err) {
    check('no exception', false, err.stack);
  } finally {
    if (child) child.kill();
    const failed = results.filter((x) => !x.ok);
    if (failed.length && child) console.log('---- server log ----\n' + child.log.slice(-3000));
    console.log(`\n${results.length - failed.length}/${results.length} duplicates checks passed`);
    await sleep(300);
    try { fs.rmSync(TMP, { recursive: true, force: true }); } catch { /* קובץ נעול */ }
    process.exit(failed.length ? 1 : 0);
  }
})();
