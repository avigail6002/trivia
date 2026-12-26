// בדיקת הארכיון: שום מחיקה לא מאבדת נתונים. משחק, שאלה, שחקן, קופון וחבילה שנמחקו – וגם לקוח שלם עם כל מה שלו –
// עוברים לארכיון כעותק מלא (כולל התשובות וההשתתפות), חוזרים בשחזור בדיוק כמו שהיו (אותם מזהים), ונמחקים לצמיתות רק בבחירה.
// התשלומים של לקוח שנמחק נשארים במכירות עד שהמנהלת מוחקת אותם לצמיתות.
// מסד זמני ופורט 3974 – לא נוגע במסד האמיתי. הפעלה: node tests/archive.js
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const PORT = 3974;
const BASE = `http://127.0.0.1:${PORT}`;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'trivia-archive-'));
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
  del(u, b) { return this.api('DELETE', u, b); }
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

const tab = (admin, t, qs = '') => admin.get(`/api/admin/archive?tab=${t}${qs ? '&' + qs : ''}`).then((r) => r.data);
const entryOf = async (admin, t, refId) => (await tab(admin, t)).items.find((x) => x.ref_id === refId);
const PURGE = (t, ids, extra = {}) => ({ tab: t, ids, confirm: 'PURGE', ...extra });

async function run() {
  const admin = new Client(); const A = new Client(); const B = new Client();
  await admin.post('/api/login', { password: 'pw' });
  await A.post('/api/signup', { name: 'משפחת א', email: 'a@test.local', password: 'password1', accept: true });
  await B.post('/api/signup', { name: 'משפחת ב', email: 'b@test.local', password: 'password2', accept: true });
  await admin.put('/api/admin/settings', { trial_enabled: true, trial_players: 5 });
  const accA = (await admin.get('/api/admin/accounts')).data.find((a) => a.email === 'a@test.local');

  let r = await tab(admin, 'account');
  check('empty archive', r.items.length === 0 && r.total === 0 && Object.values(r.summary).every((n) => n === 0), r);

  // ---------- משחק ששוחק: הלקוח מוחק – עובר לארכיון עם התשובות ----------
  const q1 = (await A.post('/api/questions', { text: 'מה הבירה?', type: 'choice', options: [{ text: 'ירושלים', percent: 100 }, { text: 'חיפה', percent: 0 }] })).data;
  const q2 = (await A.post('/api/questions', { text: 'שאלה שלא שובצה', type: 'choice', options: [{ text: 'כן', percent: 100 }, { text: 'לא', percent: 0 }] })).data;
  const g1 = (await A.post('/api/games', { name: 'ערב חנוכה', question_ids: [q1.id] })).data;
  await A.post(`/api/games/${g1.id}/players`, { players: [{ name: 'דני', phone: '0521111111' }, { name: 'רותי', phone: '0522222222' }] });
  await A.post(`/api/games/${g1.id}/start`);
  const code = (await A.get(`/api/games/${g1.id}`)).data.join_code;
  const ph = new Phone('0521111111', 'c1');
  await ph.join(code);
  await A.post(`/api/games/${g1.id}/chapter`);
  await A.post(`/api/games/${g1.id}/next`);
  await ph.send();
  await ph.press('1');
  await ph.hangup();
  await A.post(`/api/games/${g1.id}/end`);
  const report = (await A.get(`/api/games/${g1.id}/report`)).data;
  check('setup: one answer recorded', report.answers.length === 1, report.answers);

  r = await A.del(`/api/games/${g1.id}`);
  check('customer deletes the game', r.status === 200, r);
  check('the game is gone for the customer', !(await A.get('/api/games')).data.some((g) => g.id === g1.id) && (await A.get(`/api/games/${g1.id}`)).status === 404);
  let e = await entryOf(admin, 'game', g1.id);
  check('…and is in the archive: who deleted, whose, what was kept', e && e.reason === 'customer' && e.title === 'ערב חנוכה' && e.owner_email === 'a@test.local'
    && e.owner_exists && e.counts.answers === 1 && e.counts.players === 1 && e.counts.questions === 1 && e.actor_email === 'a@test.local', e);
  r = await admin.get(`/api/admin/archive/${e.id}`);
  check('archive entry: the full copy (game, chapters, answers…)', r.status === 200 && r.data.data.rows.games[0].id === g1.id
    && r.data.data.rows.answers.length === 1 && r.data.data.rows.chapters.length >= 1 && r.data.data.rows.game_invites.length === 2, Object.keys(r.data.data?.rows || {}));
  r = await admin.post('/api/admin/archive/restore', { ids: [e.id] });
  check('restore the game', r.status === 200 && r.data.restored.length === 1 && r.data.failed.length === 0 && !Object.keys(r.data.restored[0].skipped).length, r.data);
  check('the game is back with the same id and its results', (await A.get(`/api/games/${g1.id}`)).status === 200
    && (await A.get(`/api/games/${g1.id}/report`)).data.answers.length === 1 && !(await entryOf(admin, 'game', g1.id)));

  // ---------- שאלה שנענתה: נמחקת מהמאגר, והמשחק שעבר ממשיך עם העתק שמור שלה ----------
  r = await A.del(`/api/questions/${q1.id}`);
  check('an answered question can be deleted', r.status === 200, r);
  check('…it is gone from the bank', !(await A.get('/api/questions')).data.items.some((q) => q.text === 'מה הבירה?'));
  const rep1 = (await A.get(`/api/games/${g1.id}/report`)).data;
  check('…and the played game keeps the question and its answer', rep1.answers.length === 1
    && JSON.stringify(rep1).includes('מה הבירה?'), rep1);
  e = await entryOf(admin, 'question', q1.id);
  check('…the bank question is in the archive', e && e.title === 'מה הבירה?', e);
  await admin.post('/api/admin/archive/restore', { ids: [e.id] });
  check('restored → back in the bank, the game still has its answer', (await A.get('/api/questions')).data.items.some((q) => q.id === q1.id)
    && (await A.get(`/api/games/${g1.id}/report`)).data.answers.length === 1);

  // ---------- שאלה שלא נענתה: הלקוח מוחק → ארכיון ----------
  r = await A.del(`/api/questions/${q2.id}`);
  e = await entryOf(admin, 'question', q2.id);
  check('unused question → archive', r.status === 200 && e && e.title === 'שאלה שלא שובצה' && e.reason === 'customer', e);
  check('archive search', (await tab(admin, 'question', 'q=' + encodeURIComponent('שובצה'))).total === 1
    && (await tab(admin, 'question', 'q=nothing-like-this')).total === 0);
  check('filter by how it was deleted', (await tab(admin, 'question', 'reason=customer')).total === 1 && (await tab(admin, 'question', 'reason=admin')).total === 0);
  await admin.post('/api/admin/archive/restore', { ids: [e.id] });
  check('restored question is back in the bank', (await A.get('/api/questions')).data.items.some((q) => q.id === q2.id));

  // ---------- שחקן עם תוצאות: נמחק → התשובות יוצאות מהמשחק ונשמרות; שחזור מחזיר אותן ----------
  const players = (await admin.get('/api/players?owner=all')).data;
  const dani = players.find((p) => p.name === 'דני');
  r = await admin.post('/api/players/bulk-delete', { ids: [dani.id], with_results: true });
  check('player with results deleted', r.data.deleted === 1, r.data);
  check('his answers left the game report', (await A.get(`/api/games/${g1.id}/report`)).data.answers.length === 0);
  e = await entryOf(admin, 'player', dani.id);
  check('player in the archive with his answers', e && e.reason === 'admin' && e.info === '0521111111' && e.counts.answers === 1 && e.counts.games === 1, e);
  r = await admin.post('/api/admin/archive/restore', { ids: [e.id] });
  check('restore player → his answers are back in the report', r.data.restored.length === 1
    && (await A.get(`/api/games/${g1.id}/report`)).data.answers.length === 1, r.data);

  // ---------- קופון: מחיקה → ארכיון. שחזור אסור כשבינתיים נוצר קופון עם אותו קוד ----------
  const cp = (await admin.post('/api/admin/coupons', { code: 'CHANUKA', kind: 'percent', value: 20, max_uses: null, per_account: 0 })).data;
  r = await admin.del(`/api/admin/coupons/${cp.id}`);
  e = await entryOf(admin, 'coupon', cp.id);
  check('coupon → archive', r.data.archived === true && e && e.title === 'CHANUKA' && !(await admin.get('/api/admin/coupons')).data.some((c) => c.id === cp.id), r.data);
  const cp2 = (await admin.post('/api/admin/coupons', { code: 'CHANUKA', kind: 'free', max_uses: 1, per_account: 1 })).data;
  r = await admin.post('/api/admin/archive/restore', { ids: [e.id] });
  check('restore blocked: a new coupon took the code (with the reason)', r.data.restored.length === 0 && r.data.failed.length === 1
    && r.data.failed[0].error.includes('CHANUKA') && Boolean(await entryOf(admin, 'coupon', cp.id)), r.data);
  await admin.del(`/api/admin/coupons/${cp2.id}`);
  r = await admin.post('/api/admin/archive/restore', { ids: [e.id] });
  check('after the other one is deleted – restore works', r.data.restored.length === 1 && (await admin.get('/api/admin/coupons')).data.find((c) => c.id === cp.id)?.value === 20, r.data);

  // ---------- חבילה ורשימת רעיונות ----------
  const prod = (await admin.post('/api/admin/products', { kind: 'event', name: 'חבילת בדיקה', max_players: 40, price_agorot: 5000 })).data;
  await admin.del(`/api/admin/products/${prod.id}`);
  const pack = (await admin.post('/api/admin/ideas', { title: 'רעיונות לחנוכה', description: '', category: '' })).data;
  await admin.post(`/api/admin/ideas/${pack.id}/questions`, { question: { text: 'כמה נרות?', type: 'number', answer_value: 8, options: [] } });
  r = await admin.del(`/api/admin/ideas/${pack.id}`);
  e = await entryOf(admin, 'idea_pack', pack.id);
  check('product and idea pack → archive (with its items)', (await entryOf(admin, 'product', prod.id)) && e && e.counts.questions === 1, e);

  // ---------- לקוח שלם: מחיקה מעבירה הכול לארכיון ----------
  const t = (await A.post('/api/tickets', { topic: 'general', subject: 'שאלה על חבילה', body: 'שלום' })).data.ticket;
  await admin.post(`/api/admin/tickets/${t.id}/reply`, { body: 'בשמחה', close: false });
  const sub = (await admin.get('/api/admin/products')).data[0];
  const grant = (await admin.post(`/api/admin/accounts/${accA.id}/grant`, { product_id: sub.id })).data.purchase;
  const gDraft = (await A.post('/api/games', { name: 'טיוטה', question_ids: [q2.id] })).data;
  // q1 שוחקה ונמחקה פעם אחת מהמאגר – יש לה העתק שמור (לא מוצג במאגר), והוא עובר לארכיון עם הלקוח: 3 שאלות
  r = await admin.del(`/api/admin/accounts/${accA.id}`, { confirm: 'a@test.local' });
  check('delete customer → everything archived', r.status === 200 && r.data.archive_id && r.data.games === 2 && r.data.questions === 3 && r.data.tickets === 1
    && r.data.mails_archived >= 2, r.data);
  const accEntryId = r.data.archive_id;
  check('the customer can no longer log in', (await new Client().post('/api/login', { email: 'a@test.local', password: 'password1' })).status !== 200);
  r = await tab(admin, 'account');
  e = r.items.find((x) => x.id === accEntryId);
  check('customer in the archive with counts', e && e.title === 'משפחת א' && e.info === 'a@test.local' && e.counts.games === 2 && e.counts.questions === 3
    && e.counts.tickets === 1 && e.counts.purchases === 1 && r.summary.account === 1, e);
  r = await tab(admin, 'game', `account=${accA.id}`);
  check('her games: in the archive, linked to her', r.total === 2 && r.items.every((x) => x.reason === 'account' && x.batch_id === accEntryId
    && x.owner_name === 'משפחת א' && !x.owner_exists), r.items);
  const gameEntry = r.items.find((x) => x.ref_id === g1.id);
  r = await admin.post('/api/admin/archive/restore', { ids: [gameEntry.id] });
  check('a game alone cannot be restored while its customer is archived', r.data.failed.length === 1 && r.data.failed[0].error.includes('לקוח'), r.data);
  r = await admin.get(`/api/admin/archive/${accEntryId}`);
  check('customer entry: what was deleted with her, mails and payments', r.data.related.length === 6 && r.data.mails >= 2
    && r.data.payments.length === 1 && r.data.payments[0].id === grant.id && r.data.data.rows.accounts[0].email === 'a@test.local', r.data);
  const ticketEntry = r.data.related.find((x) => x.kind === 'ticket');
  r = await admin.get(`/api/admin/archive/${ticketEntry.id}`);
  check('archived ticket: the whole conversation', r.data.data.rows.ticket_messages.length === 2 && r.data.title === 'שאלה על חבילה', r.data);
  check('archived ticket: a missing file → 404', (await admin.get(`/api/admin/archive/${ticketEntry.id}/files/999`)).status === 404);
  r = await admin.get('/api/admin/purchases');
  const pRow = r.data.items.find((p) => p.id === grant.id);
  check('her payment stays in sales, with her name from the archive', pRow && pRow.account_deleted && pRow.account_name === 'משפחת א' && pRow.email === 'a@test.local', pRow);
  r = await tab(admin, 'payment');
  check('payments tab: the payment of the deleted customer', r.total === 1 && r.items[0].id === grant.id && r.items[0].owner_email === 'a@test.local', r);
  check('mails of the deleted customer are archived', (await admin.get('/api/admin/mails?archived=1')).data.total >= 2);

  // שחזור הלקוח: הכול חוזר, כולל המיילים והקישור לתשלום
  r = await admin.post('/api/admin/archive/restore', { ids: [accEntryId] });
  check('restore the customer', r.data.restored.length === 1 && r.data.restored[0].kept.length === 0, r.data);
  const A2 = new Client();
  check('she logs in again with her password', (await A2.post('/api/login', { email: 'a@test.local', password: 'password1' })).status === 200);
  check('her games are back (same ids, with results)', (await A2.get('/api/games')).data.filter((g) => [g1.id, gDraft.id].includes(g.id)).length === 2
    && (await A2.get(`/api/games/${g1.id}/report`)).data.answers.length === 1);
  check('her questions and ticket are back', (await A2.get('/api/questions')).data.items.filter((q) => [q1.id, q2.id].includes(q.id)).length === 2
    && (await A2.get(`/api/tickets/${t.id}`)).data.messages.length === 2);
  check('her mails left the archive', (await admin.get('/api/admin/mails?archived=1')).data.total === 0
    && (await admin.get(`/api/admin/mails?account=${accA.id}`)).data.total >= 1);
  check('the payment is linked to her again', (await admin.get('/api/admin/purchases')).data.items.find((p) => p.id === grant.id).account_deleted === false);
  r = await tab(admin, 'account');
  check('the archive no longer has her or her things', r.summary.account === 0 && r.summary.game === 0 && r.summary.question === 0 && r.summary.ticket === 0
    && r.summary.payment === 0, r.summary);

  // ---------- מחיקה לצמיתות ----------
  r = await admin.del(`/api/admin/accounts/${accA.id}`, { confirm: 'a@test.local' });
  const again = r.data.archive_id;
  check('purge needs an explicit confirm', (await admin.post('/api/admin/archive/purge', { tab: 'account', ids: [again] })).status === 400);
  check('purge needs a selection', (await admin.post('/api/admin/archive/purge', PURGE('account', []))).status === 400);
  r = await admin.post('/api/admin/archive/purge', PURGE('account', [again], { related: true }));
  check('purge the customer with everything of hers', r.status === 200 && r.data.entries === 7 && r.data.mails >= 2, r.data);
  r = await tab(admin, 'account');
  check('gone for good: customer, games, questions, ticket, mails', r.summary.account === 0 && r.summary.game === 0 && r.summary.question === 0
    && r.summary.ticket === 0 && r.summary.mail === 0, r.summary);
  check('…but the payment is still kept', r.summary.payment === 1 && (await admin.get('/api/admin/purchases')).data.items.some((p) => p.id === grant.id), r.summary);
  const ids = (await admin.get('/api/admin/archive/ids?tab=payment')).data.ids;
  check('select-all ids for a tab', ids.length === 1 && ids[0] === grant.id, ids);
  r = await admin.post('/api/admin/archive/purge', PURGE('payment', ids));
  check('purge the payment → gone from sales too', r.data.payments === 1 && !(await admin.get('/api/admin/purchases')).data.items.some((p) => p.id === grant.id), r.data);

  // מחיקה לצמיתות של כמה פריטים בבת אחת (בחירה מרובה), רק של מה שנבחר
  const before = (await tab(admin, 'product')).total + (await tab(admin, 'idea_pack')).total;
  const pick = [(await entryOf(admin, 'product', prod.id)).id];
  r = await admin.post('/api/admin/archive/purge', PURGE('product', pick));
  check('purge only what was selected', r.data.entries === 1 && (await tab(admin, 'idea_pack')).total === 1
    && (await tab(admin, 'product')).total + (await tab(admin, 'idea_pack')).total === before - 1, r.data);

  // ---------- כל השחקנים: מחיקה גורפת → ארכיון; שחזור כל התוצאות ----------
  const gB = (await B.post('/api/games', { name: 'של ב', question_ids: [(await B.post('/api/questions', { text: 'ש', type: 'choice', options: [{ text: 'א', percent: 100 }, { text: 'ב', percent: 0 }] })).data.id] })).data;
  await B.post(`/api/games/${gB.id}/players`, { players: [{ name: 'יוסי', phone: '0533333333' }, { name: 'מיכל', phone: '0534444444' }] });
  const nPlayers = (await admin.get('/api/players?owner=all')).data.length;
  r = await admin.post('/api/players/delete-all', { confirm: 'DELETE_ALL' });
  check('delete all players', r.data.deleted === nPlayers && (await admin.get('/api/players?owner=all')).data.length === 0, r.data);
  const all = (await admin.get('/api/admin/archive/ids?tab=player')).data.ids;
  check('all of them in the archive', all.length === nPlayers, all);
  r = await admin.post('/api/admin/archive/restore', { ids: all });
  check('restore all → every player is back, with the registrations', r.data.restored.length === nPlayers
    && (await admin.get('/api/players?owner=all')).data.length === nPlayers && (await B.get(`/api/players?game=${gB.id}`)).data.length === 2, r.data);

  // ---------- הרשאות ----------
  check('customer cannot see the archive', (await B.get('/api/admin/archive?tab=game')).status === 403);
  check('customer cannot restore', (await B.post('/api/admin/archive/restore', { ids: [1] })).status === 403);
  check('customer cannot purge', (await B.post('/api/admin/archive/purge', PURGE('game', [1]))).status === 403);
  check('unknown tab → 400', (await admin.get('/api/admin/archive?tab=nope')).status === 400);
  check('unknown entry → 404', (await admin.get('/api/admin/archive/99999')).status === 404);
  const audit = (await admin.get('/api/admin/audit?limit=100&offset=0')).data;
  const acts = (audit.items || audit).map((x) => x.action);
  check('restore and purge are in the action log', acts.includes('archive_restore') && acts.includes('archive_purge'), acts.slice(0, 20));
}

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
    console.log(`\n${results.length - failed.length}/${results.length} archive checks passed`);
    await sleep(300);
    try { fs.rmSync(TMP, { recursive: true, force: true }); } catch { /* קובץ נעול */ }
    process.exit(failed.length ? 1 : 0);
  }
})();
