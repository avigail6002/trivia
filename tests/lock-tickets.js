// בדיקת נעילת ההפעלה (בלי תשלום / קופון) ופניות "צור קשר".
// מסד זמני ופורט 3993 – לא נוגע במסד האמיתי. מיילים לא נשלחים (בלי BREVO_API_KEY הם מודפסים ליומן השרת)
// הפעלה: node tests/lock-tickets.js
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const PORT = 3993;
const BASE = `http://127.0.0.1:${PORT}`;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'trivia-lock-'));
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
}

// שיחת טלפון מימות: בקשה ראשונה ואז הקשת הקוד
async function callWithCode(phone, callId, code) {
  const base = [['ApiCallId', callId], ['ApiPhone', phone], ['token', 'tok']];
  const send = async (pairs) => (await fetch(`${BASE}/yemot?${new URLSearchParams([...base, ...pairs])}`)).text();
  const first = await send([]);
  const m = first.match(/read=[^=]*=([^,]+),/);
  return send(m ? [[m[1], String(code)]] : []);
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

const mailsTo = (email) => child.log.split('\n').filter((l) => l.includes('[mail]') && l.includes(`to=${email}`));
const choiceQ = (text) => ({ text, type: 'choice', options: [{ text: 'א', percent: 100 }, { text: 'ב', percent: 0 }] });

async function run() {
  const admin = new Client();
  const A = new Client();
  const B = new Client();
  await admin.post('/api/login', { password: 'pw' });
  await A.post('/api/signup', { name: 'משפחת א', email: 'a@test.local', password: 'password1', accept: true });
  await B.post('/api/signup', { name: 'משפחת ב', email: 'b@test.local', password: 'password2', accept: true });

  // ---------- נעילה: בלי תשלום / קופון ----------
  let r = await A.get('/api/me');
  check('new account: can_start = false (trial off by default)', r.data.can_start === false, r.data);
  check('admin: can_start = true', (await admin.get('/api/me')).data.can_start === true);
  const q = (await A.post('/api/questions', choiceQ('שאלה'))).data;
  const g = (await A.post('/api/games', { name: 'משחק נעול', question_ids: [q.id] })).data;
  check('locked draft: detail hides join code', g.locked === true && g.join_code === null, g);
  r = await A.get('/api/games');
  check('locked draft: list hides join code', r.data[0].locked === true && r.data[0].join_code === null, r.data[0]);
  r = await A.get(`/api/games/${g.id}/host`);
  check('locked draft: host snapshot hides join code', r.data.locked === true && r.data.game.join_code === null, r.data.game);
  r = await A.get(`/api/screen/${g.id}?k=${r.data.screen_key}`);
  check('locked draft: screen hides join code', r.status === 200 && r.data.game.join_code === null, r.data.game);
  r = await A.post(`/api/games/${g.id}/start`);
  check('locked: start → 402 need_purchase', r.status === 402 && r.data.need_purchase === true, r);

  const realCode = (await admin.get(`/api/games/${g.id}`)).data.join_code;
  check('admin sees the real code', /^\d{4}$/.test(String(realCode)), realCode);
  const said = await callWithCode('0521234567', 'call-lock-1', realCode);
  check('yemot: locked game cannot be joined', !said.includes('הצטרפתם'), said.slice(0, 200));
  r = await admin.get(`/api/games/${g.id}/host`);
  check('admin host view: not locked (the admin may open any lobby)', r.data.locked === false && r.data.game.join_code === realCode, r.data.locked);

  // ---------- קופון בחלון "פתיחת הלובי" ----------
  const pub = (await A.get('/api/public/products')).data;
  const small = pub.find((p) => p.max_players === 30);
  await admin.post('/api/admin/coupons', { code: 'FREEDEMO', kind: 'free', product_ids: [small.id], per_account: 1 });
  await admin.post('/api/admin/coupons', { code: 'HALF', kind: 'percent', value: 50 });
  r = await A.post('/api/billing/coupon', { coupon: 'NOPE' });
  check('coupon: bad code', r.status === 200 && r.data.ok === false && r.data.offers.length === 0, r.data);
  r = await A.post('/api/billing/coupon', { coupon: 'half' });
  check('coupon: percent applies to all products, sorted by total', r.data.ok && r.data.offers.length === pub.length
    && r.data.offers.every((o, i, a) => !i || a[i - 1].total <= o.total) && r.data.offers[0].discount > 0, r.data);
  r = await A.post('/api/billing/coupon', { coupon: 'freedemo' });
  check('coupon: free coupon → one free offer', r.data.ok && r.data.offers.length === 1 && r.data.offers[0].total === 0
    && r.data.offers[0].product.id === small.id, r.data);
  r = await A.post('/api/billing/checkout', { product_id: small.id, coupon: 'FREEDEMO' });
  check('redeem free coupon → done', r.status === 200 && r.data.done === true, r);
  check('after coupon: can_start = true', (await A.get('/api/me')).data.can_start === true);
  r = await A.get(`/api/games/${g.id}`);
  check('after coupon: join code revealed', r.data.locked === false && r.data.join_code === realCode, r.data);
  r = await A.post(`/api/games/${g.id}/start`);
  check('after coupon: start → event plan, cap 30', r.status === 200 && r.data.plan === 'event' && r.data.max_players === 30, r.data && r.data.plan);
  const joined = await callWithCode('0521234567', 'call-lock-2', realCode);
  check('yemot: unlocked game can be joined', joined.includes('הצטרפתם'), joined.slice(0, 200));
  check('B still locked', (await B.get('/api/me')).data.can_start === false);

  // ---------- פניות ----------
  r = await A.post('/api/tickets', { topic: 'activate', subject: '', body: 'x' });
  check('ticket: subject required', r.status === 400, r);
  r = await A.post('/api/tickets', { topic: 'activate', subject: 'אני רוצה להפעיל משחק', body: 'שלום,\nיש לנו אירוע ביום חמישי' });
  check('ticket: created open', r.status === 201 && r.data.ticket.status === 'open' && r.data.ticket.topic === 'activate', r);
  const t1 = r.data.ticket;
  await sleep(100);
  check('ticket: admin notified by mail', mailsTo('support@test.local').some((l) => l.includes(`#${t1.id}`)));
  await B.post('/api/tickets', { topic: 'tech', subject: 'תקלה במסך', body: 'המסך לא נטען' });

  check('ticket: other account → 404', (await B.get(`/api/tickets/${t1.id}`)).status === 404);
  check('ticket: other account cannot post → 404', (await B.post(`/api/tickets/${t1.id}/messages`, { body: 'x' })).status === 404);
  check('ticket: customer list is own only', (await A.get('/api/tickets')).data.length === 1);
  check('ticket: customer cannot use admin API', (await A.get('/api/admin/tickets')).status === 403);

  r = await admin.get('/api/tickets/badge');
  check('badge: admin sees 2 waiting', r.data.waiting === 2, r.data);
  r = await admin.get('/api/admin/tickets?waiting=1');
  check('admin list: waiting filter', r.data.items.length === 2 && r.data.counts.waiting === 2, r.data.counts);
  r = await admin.get('/api/admin/tickets?topic=tech');
  check('admin list: topic filter', r.data.items.length === 1 && r.data.items[0].subject === 'תקלה במסך', r.data.items);
  r = await admin.get('/api/admin/tickets?q=' + encodeURIComponent('חמישי'));
  check('admin list: search in message body', r.data.items.length === 1 && r.data.items[0].id === t1.id, r.data.items);
  r = await admin.get('/api/admin/tickets?q=b%40test');
  check('admin list: search by email', r.data.items.length === 1 && r.data.items[0].email === 'b@test.local', r.data.items);
  r = await admin.get(`/api/admin/tickets?q=%23${t1.id}`);
  check('admin list: search by #id', r.data.items.some((t) => t.id === t1.id), r.data.items);

  r = await admin.get(`/api/admin/tickets/${t1.id}`);
  check('admin detail: thread', r.data.messages.length === 1 && r.data.messages[0].author === 'customer' && r.data.messages[0].emailed === true, r.data);
  r = await admin.post(`/api/admin/tickets/${t1.id}/reply`, { body: 'שלחנו לך קוד קופון' });
  check('admin reply: closes by default + mailed', r.status === 200 && r.data.ticket.status === 'closed' && r.data.sent === true
    && r.data.messages.map((m) => m.kind).join() === 'message,message,closed', r.data);
  check('reply mail to customer', mailsTo('a@test.local').some((l) => l.includes(`/admin/contact/${t1.id}`)));
  r = await A.get('/api/tickets/badge');
  check('customer badge: 1 unread reply', r.data.unread === 1, r.data);
  r = await A.get(`/api/tickets/${t1.id}`);
  check('customer sees the reply', r.data.messages.some((m) => m.author === 'admin' && m.body === 'שלחנו לך קוד קופון'), r.data.messages);
  check('customer badge cleared after opening', (await A.get('/api/tickets/badge')).data.unread === 0);

  r = await A.post(`/api/tickets/${t1.id}/messages`, { body: 'תודה! עוד שאלה' });
  check('customer message reopens the ticket', r.status === 200 && r.data.ticket.status === 'open'
    && r.data.messages.map((m) => m.kind).slice(-2).join() === 'reopened,message', r.data);
  r = await admin.post(`/api/admin/tickets/${t1.id}/reply`, { body: 'בשמחה', close: false });
  check('admin reply with close=false keeps it open', r.data.ticket.status === 'open' && r.data.ticket.last_author === 'admin', r.data.ticket);
  r = await admin.post(`/api/admin/tickets/${t1.id}/status`, { status: 'closed' });
  check('admin closes manually', r.data.ticket.status === 'closed' && r.data.messages.at(-1).kind === 'closed', r.data.ticket);
  r = await admin.post(`/api/admin/tickets/${t1.id}/status`, { status: 'bogus' });
  check('bad status → 400', r.status === 400, r);
  r = await admin.get('/api/admin/tickets?status=closed');
  check('admin list: status filter', r.data.items.length === 1 && r.data.items[0].id === t1.id, r.data.items);

  // ---------- בקשת משוב: הנוסח הקבוע עם פרטי הלקוח, עריכה ללקוח הזה, שליחה ורישום בפנייה ----------
  r = await admin.get(`/api/admin/tickets/${t1.id}/feedback`);
  const fb = Object.fromEntries((r.data.fields || []).map((f) => [f.id, f.value]));
  check('feedback draft: template filled for the customer', r.status === 200 && r.data.to === 'a@test.local'
    && fb.greeting === 'שלום משפחת א,' && fb.footnote.includes(`#${t1.id}`) && Boolean(fb.subject && fb.body && fb.button), r.data);
  await admin.api('PUT', '/api/admin/mail/templates', { text: { 'feedback.body': 'נוסח שמור למשוב, {name}' } });
  r = await admin.get(`/api/admin/tickets/${t1.id}/feedback`);
  check('feedback draft: uses the saved template text', r.data.fields.find((f) => f.id === 'body').value === 'נוסח שמור למשוב, משפחת א', r.data.fields);
  r = await admin.post(`/api/admin/tickets/${t1.id}/feedback/preview`, { text: { ...fb, body: 'איך היה האירוע ביום חמישי?' } });
  check('feedback preview: own text + button to the ticket', r.status === 200 && r.data.html.includes('איך היה האירוע ביום חמישי?')
    && r.data.html.includes(`/admin/contact/${t1.id}`), r.data);
  r = await admin.post(`/api/admin/tickets/${t1.id}/feedback`, { text: { ...fb, subject: '  ' } });
  check('feedback: empty subject → 400', r.status === 400, r);
  check('feedback: customer cannot send', (await A.post(`/api/admin/tickets/${t1.id}/feedback`, { text: fb })).status === 403);
  const mailsBefore = mailsTo('a@test.local').length;
  // גוף זהה לברירת המחדל – נשלח כמו שהוא, גם כשבנוסח השמור יש טקסט אחר
  r = await admin.post(`/api/admin/tickets/${t1.id}/feedback`, { text: { ...fb, subject: 'מה דעתכם?' } });
  const ev = r.data.messages && r.data.messages.at(-1);
  check('feedback sent: event in the thread, status unchanged', r.status === 200 && r.data.ticket.status === 'closed'
    && r.data.ticket.last_author === 'admin' && ev.kind === 'feedback' && ev.emailed === true
    && ev.body.includes('מה דעתכם?') && ev.body.includes(fb.body) && !ev.body.includes('נוסח שמור'), r.data);
  const fbMails = mailsTo('a@test.local');
  check('feedback mail to the customer', fbMails.length === mailsBefore + 1 && fbMails.at(-1).includes('subject=מה דעתכם?')
    && fbMails.at(-1).includes(`/admin/contact/${t1.id}`), fbMails.slice(-2));
  await admin.api('PUT', '/api/admin/mail/templates', { text: {} });
  r = await A.get(`/api/tickets/${t1.id}`);
  check('customer sees the feedback request in the thread', r.data.messages.some((m) => m.kind === 'feedback'), r.data.messages);
  check('mail editor lists the feedback template', (await admin.get('/api/admin/mail/templates')).data.templates.some((t) => t.id === 'feedback'));
  check('mail editor preview: feedback', (await admin.post('/api/admin/mail/preview', { template: 'feedback' })).data.subject === fb.subject);
  check('dashboard stats include tickets', (await admin.get('/api/admin/stats')).data.tickets.waiting === 1);
}

(async () => {
  try {
    await startServer();
    await run();
  } catch (err) {
    check('no exception', false, err.stack);
  } finally {
    if (child) child.kill();
    const failed = results.filter((r) => !r.ok);
    if (failed.length && child) console.log('---- server log ----\n' + child.log.slice(-3000));
    console.log(`\n${results.length - failed.length}/${results.length} lock & ticket checks passed`);
    await sleep(300);
    try { fs.rmSync(TMP, { recursive: true, force: true }); } catch { /* קובץ נעול */ }
    process.exit(failed.length ? 1 : 0);
  }
})();
