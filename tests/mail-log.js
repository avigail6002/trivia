// בדיקת יומן המיילים שנשלחו: כל מייל נרשם (סוג, נמען, פנייה, מי שלח), חיפוש, סינון, קיבוץ לשרשורים,
// הסתרת סודות (קישור איפוס, סיסמה), שליחה חוזרת של מייל שנכשל, וארכיון למיילים של לקוח שנמחק (שום מייל לא נמחק).
// מסד זמני ופורט 3994 – לא נוגע במסד האמיתי. המיילים נשלחים ל-Brevo מדומה בתוך הבדיקה (אפשר להכשיל אותו)
// הפעלה: node tests/mail-log.js
const fs = require('node:fs');
const os = require('node:os');
const http = require('node:http');
const path = require('node:path');
const { spawn } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const PORT = 3994;
const FAKE_PORT = 3984;
const BASE = `http://127.0.0.1:${PORT}`;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'trivia-maillog-'));
const ENV = {
  ...process.env, PORT: String(PORT), PASSWORD_POLICY: 'test', QUESTION_FLOW: 'off', DB_FILE: path.join(TMP, 't.db'), ADMIN_PASSWORD: 'pw', ADMIN_EMAIL: 'boss@test.local',
  CONTACT_EMAIL: 'support@test.local', SESSION_SECRET: 's', YEMOT_TOKEN: 'tok', PUBLIC_URL: 'http://app.test', NODE_ENV: 'test', PAYMENT_PROVIDER: 'mock',
  BREVO_API_KEY: 'test-key', MAIL_FROM_EMAIL: 'noreply@test.local', BREVO_API_URL: `http://127.0.0.1:${FAKE_PORT}/v3/smtp/email`,
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, c, d) => { results.push({ name, ok: Boolean(c) }); console.log(`${c ? 'PASS' : 'FAIL'}  ${name}${c ? '' : '  →  ' + String(JSON.stringify(d)).slice(0, 600)}`); };

// Brevo מדומה: שומר כל מייל שהגיע; fail = true – עונה בשגיאה
const brevo = { fail: false, got: [] };
const fake = http.createServer((req, res) => {
  let body = '';
  req.on('data', (d) => { body += d; });
  req.on('end', () => {
    if (brevo.fail) { res.writeHead(500, { 'content-type': 'application/json' }); res.end('{"message":"temporary failure"}'); return; }
    brevo.got.push(JSON.parse(body || '{}'));
    res.writeHead(201, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ messageId: `<m${brevo.got.length}@fake>` }));
  });
});
const gotTo = (email) => brevo.got.filter((m) => m.to[0].email === email);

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

let child = null;
async function startServer() {
  await new Promise((r) => fake.listen(FAKE_PORT, '127.0.0.1', r));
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

const mails = (admin, qs = '') => admin.get(`/api/admin/mails?limit=50&offset=0${qs ? '&' + qs : ''}`).then((r) => r.data);
const draftOf = async (admin, ticketId) => (await admin.get(`/api/admin/tickets/${ticketId}/feedback`)).data.fields.reduce((o, f) => ({ ...o, [f.id]: f.value }), {});

async function run() {
  const admin = new Client();
  const A = new Client();
  const B = new Client();
  const C = new Client();
  await admin.post('/api/login', { password: 'pw' });
  await A.post('/api/signup', { name: 'משפחת א', email: 'a@test.local', password: 'password1', accept: true });
  await B.post('/api/signup', { name: 'משפחת ב', email: 'b@test.local', password: 'password2', accept: true });
  await C.post('/api/signup', { name: 'משפחת ג', email: 'c@test.local', password: 'password3', accept: true });
  const all = (await admin.get('/api/admin/accounts')).data;
  const accA = all.find((a) => a.email === 'a@test.local');
  const accB = all.find((a) => a.email === 'b@test.local');

  let r = await mails(admin);
  check('empty log', r.items.length === 0 && r.total === 0 && r.summary.week === 0 && r.summary.pending === 0 && r.summary.archived === 0, r);

  // ---------- פנייה: התראה אלייך, מענה, בקשת משוב ----------
  const t = (await A.post('/api/tickets', { topic: 'activate', subject: 'אירוע ביום חמישי', body: 'שלום, יש לנו אירוע' })).data.ticket;
  await admin.post(`/api/admin/tickets/${t.id}/reply`, { body: 'בשמחה! הנה הפרטים', close: false });
  await admin.post(`/api/admin/tickets/${t.id}/feedback`, { text: { ...(await draftOf(admin, t.id)), subject: 'איך היה ביום חמישי?' } });

  r = await mails(admin, `ticket=${t.id}`);
  const kinds = r.items.map((m) => m.template);
  check('ticket thread: notification, reply and feedback (newest first)', kinds.join(',') === 'feedback,ticket_reply,ticket_admin', kinds);
  const [fb, reply, note] = r.items;
  check('notification to support: no customer account, linked to the ticket', note.to_email === 'support@test.local' && note.account_id === null
    && note.ticket_id === t.id && note.thread === `ticket:${t.id}` && note.actor_id === null, note);
  check('reply: to the customer, by the admin', reply.to_email === 'a@test.local' && reply.account_id === accA.id && reply.account_name === 'משפחת א'
    && reply.actor_id != null && reply.ticket_subject === 'אירוע ביום חמישי', reply);
  check('feedback: the subject as edited for this customer, sent', fb.subject === 'איך היה ביום חמישי?' && fb.status === 'sent' && !fb.can_resend, fb);
  check('list items carry a text preview, not the whole mail', typeof fb.preview === 'string' && fb.preview.length > 0 && fb.body_html === undefined, fb);

  r = await admin.get(`/api/admin/mails/${fb.id}`);
  check('one mail: the exact html and text that were sent', r.status === 200
    && r.data.subject === 'איך היה ביום חמישי?' && r.data.body_html.includes(`/admin/contact/${t.id}`) && r.data.body_text.includes('שלום משפחת א')
    && r.data.body_html === gotTo('a@test.local').at(-1).htmlContent, r.data);
  check('one mail: who sent it, and the Brevo message id', r.data.actor_email === 'boss@test.local' && /^<m\d+@fake>$/.test(r.data.provider_id), r.data);
  check('unknown mail → 404', (await admin.get('/api/admin/mails/99999')).status === 404);

  // ---------- סודות: קישור איפוס וסיסמה לא נשמרים ביומן ----------
  const link = (await admin.post(`/api/admin/accounts/${accA.id}/reset-link`, { send: true })).data.url;
  const token = link.split('/').pop();
  await admin.post(`/api/admin/accounts/${accA.id}/password`, { password: 'Secret-pass-77', send: true });
  r = await mails(admin, 'email=a@test.local&template=reset');
  const reset = (await admin.get(`/api/admin/mails/${r.items[0].id}`)).data;
  check('reset link: token hidden in the log', reset.masked === true && !reset.body_html.includes(token) && !reset.body_text.includes(token)
    && reset.body_text.includes('/reset/••••••'), reset.body_text);
  r = await mails(admin, 'template=account_changed');
  const changed = (await admin.get(`/api/admin/mails/${r.items[0].id}`)).data;
  check('new password: hidden in the log', changed.masked === true && !changed.body_text.includes('Secret-pass-77') && !changed.body_html.includes('Secret-pass-77'), changed.body_text);
  check('the customer did get the real link and password', gotTo('a@test.local').some((m) => m.htmlContent.includes(link))
    && gotTo('a@test.local').some((m) => m.textContent.includes('Secret-pass-77')));

  // ---------- "שכחתי סיסמה" של הלקוח – בלי מנהלת ----------
  await B.post('/api/forgot', { email: 'b@test.local' });
  await sleep(150);
  r = await mails(admin, 'email=b@test.local');
  check('customer-initiated mail: no admin', r.items.length === 1 && r.items[0].template === 'reset' && r.items[0].actor_id === null && r.items[0].account_id === accB.id, r.items);

  // ---------- חיפוש וסינון ----------
  check('search: subject', (await mails(admin, 'q=' + encodeURIComponent('איך היה'))).items.map((m) => m.id).join() === String(fb.id));
  check('search: customer name', (await mails(admin, 'q=' + encodeURIComponent('משפחת א'))).total >= 4);
  check('search: ticket number', (await mails(admin, 'q=' + encodeURIComponent(`#${t.id}`))).total === 3);
  check('filter: internal mails only', (await mails(admin, 'audience=internal')).items.every((m) => m.template === 'ticket_admin'));
  check('filter: customer mails only', (await mails(admin, 'audience=customer')).items.every((m) => m.template !== 'ticket_admin'));
  check('filter: by customer', (await mails(admin, `account=${accA.id}`)).items.every((m) => m.to_email === 'a@test.local'));
  check('filter: failed (none yet)', (await mails(admin, 'status=failed')).total === 0);
  check('filter: future date → nothing', (await mails(admin, 'from=2999-01-01')).total === 0);
  check('summary: mails this week', (await mails(admin)).summary.week === (await mails(admin)).total);

  // ---------- קיבוץ ----------
  r = await mails(admin, 'group=thread');
  const ticketGroup = r.items.find((g) => g.id === `ticket:${t.id}`);
  const aGroup = r.items.find((g) => g.id === 'to:a@test.local');
  check('threads: the ticket is one thread with its 3 mails', ticketGroup && ticketGroup.count === 3
    && ticketGroup.templates.sort().join() === 'feedback,ticket_admin,ticket_reply' && ticketGroup.last.ticket_subject === 'אירוע ביום חמישי'
    && ticketGroup.last.ticket_account_name === 'משפחת א', ticketGroup);
  check('threads: other mails to the customer are a thread of their own', aGroup && aGroup.count === 2 && aGroup.last.account_name === 'משפחת א', aGroup);
  check('threads: most recent activity first', r.items[0].id === 'to:b@test.local', r.items.map((g) => g.id));
  r = await mails(admin, 'group=to');
  check('group by recipient', r.items.find((g) => g.id === 'a@test.local').count === 4 && r.items.find((g) => g.id === 'support@test.local').count === 1, r.items);
  r = await mails(admin, 'group=template');
  check('group by type', r.by === 'template' && r.items.find((g) => g.id === 'reset').count === 2, r.items);
  r = await mails(admin, 'group=day');
  check('group by day', r.items.length === 1 && r.items[0].count === 6 && /^\d{4}-\d{2}-\d{2}$/.test(r.items[0].id), r.items);
  check('group + filter', (await mails(admin, 'group=thread&template=reset')).items.length === 2);
  check('expand a thread (oldest first)', (await mails(admin, `thread=${encodeURIComponent(`ticket:${t.id}`)}&order=asc`)).items.map((m) => m.template).join() === 'ticket_admin,ticket_reply,feedback');

  // ---------- כרטיס הלקוח: המיילים האחרונים ----------
  r = await admin.get(`/api/admin/accounts/${accA.id}`);
  check('customer card: recent mails', r.data.mails.total === 4 && r.data.mails.items.length === 4, r.data.mails);

  // ---------- הרשאות ----------
  r = await C.get('/api/admin/mails');
  check('customer cannot read the mail log', r.status === 403, r);
  r = await C.get(`/api/admin/mails/${fb.id}`);
  check('customer cannot open a mail', r.status === 403, r);

  // ---------- Brevo נכשלת: המיילים נרשמים כ"נכשל" ----------
  brevo.fail = true;
  const t2 = (await B.post('/api/tickets', { topic: 'tech', subject: 'המסך לא נטען', body: 'עזרה בבקשה' })).data.ticket;
  r = await admin.post(`/api/admin/tickets/${t2.id}/reply`, { body: 'נסו לרענן את הדף', close: false });
  check('failing Brevo: the reply is saved, the mail is not', r.status === 200 && r.data.sent === false, r.data);
  r = await admin.post(`/api/admin/tickets/${t2.id}/feedback`, { text: await draftOf(admin, t2.id) });
  check('failing Brevo: feedback → 502, not logged in the ticket', r.status === 502
    && !(await admin.get(`/api/admin/tickets/${t2.id}`)).data.messages.some((m) => m.kind === 'feedback'), r);
  const resetB = (await admin.post(`/api/admin/accounts/${accB.id}/reset-link`, { send: true })).data.url.split('/').pop();
  await admin.post(`/api/admin/accounts/${accB.id}/password`, { password: 'Other-pass-88', send: true });

  r = await mails(admin, 'status=failed');
  check('4 + 1 failed mails', r.total === 5, r.items.map((m) => m.template));
  const failed = Object.fromEntries(r.items.map((m) => [m.template, m]));
  check('failed: the reason is kept', failed.ticket_reply.error.includes('Brevo 500') && failed.ticket_reply.can_resend, failed.ticket_reply);
  check('failed with a hidden password: cannot be resent', failed.account_changed.can_resend === false, failed.account_changed);
  r = await mails(admin, 'pending=1');
  check('pending: failed and resendable', r.total === 4 && r.summary.pending === 4 && r.items.every((m) => m.can_resend), r.items.map((m) => m.template));
  check('dashboard: pending count', (await admin.get('/api/admin/stats')).data.mail.pending === 4);
  let msgs = (await admin.get(`/api/admin/tickets/${t2.id}`)).data.messages;
  check('the ticket shows the reply was not emailed', msgs.find((m) => m.author === 'admin' && m.kind === 'message').emailed === false, msgs);
  const replyMsg = msgs.find((m) => m.author === 'admin' && m.kind === 'message');
  check('the ticket keeps when the reply mail failed', /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(replyMsg.email_failed_at || '') && !replyMsg.emailed_at, replyMsg);
  check('the customer message: notification to you failed too', Boolean(msgs.find((m) => m.author === 'customer').email_failed_at), msgs);
  const secs = (s) => new Date(s.replace(' ', 'T')).getTime() / 1000;

  // שליחה חוזרת כש-Brevo עדיין נכשלת: ניסיון חדש ביומן, מקושר לקודם
  r = await admin.post(`/api/admin/mails/${failed.ticket_reply.id}/resend`);
  check('resend while still failing → not sent, recorded', r.status === 200 && r.data.sent === false && r.data.id > failed.ticket_reply.id, r.data);
  const retry1 = r.data.id;
  let orig = (await admin.get(`/api/admin/mails/${failed.ticket_reply.id}`)).data;
  let next = (await admin.get(`/api/admin/mails/${retry1}`)).data;
  check('chain: the failed mail points to the new attempt', orig.resent_id === retry1 && orig.resent_status === 'failed' && !orig.can_resend
    && next.resend_of === orig.id && next.status === 'failed' && next.can_resend && next.body_html === orig.body_html, { orig, next });
  check('still 4 pending (the new attempt replaces the old one)', (await mails(admin)).summary.pending === 4);

  // Brevo חזרה: שליחה חוזרת מצליחה ומסמנת את הפנייה
  brevo.fail = false;
  r = await admin.post(`/api/admin/mails/${retry1}/resend`);
  check('resend → sent', r.data.sent === true && r.data.summary.pending === 3, r.data);
  next = (await admin.get(`/api/admin/mails/${r.data.id}`)).data;
  check('the exact same mail reached the customer', gotTo('b@test.local').at(-1).subject === orig.subject
    && gotTo('b@test.local').at(-1).htmlContent === orig.body_html && next.status === 'sent' && next.actor_email === 'boss@test.local', next);
  msgs = (await admin.get(`/api/admin/tickets/${t2.id}`)).data.messages;
  check('after resend: the ticket shows the reply was emailed', msgs.find((m) => m.author === 'admin' && m.kind === 'message').emailed === true, msgs);
  const resent = msgs.find((m) => m.author === 'admin' && m.kind === 'message');
  check('after resend: both times – when it failed (the first try) and when it really went out', resent.email_failed_at === replyMsg.email_failed_at
    && Math.abs(secs(resent.email_failed_at) - secs(orig.at)) <= 2 && resent.emailed_at && secs(resent.emailed_at) >= secs(resent.email_failed_at)
    && Math.abs(secs(resent.emailed_at) - secs(next.at)) <= 2, { resent, orig: orig.at, next: next.at });
  check('resend twice → 400', (await admin.post(`/api/admin/mails/${retry1}/resend`)).status === 400);
  check('resend a mail that was sent → 400', (await admin.post(`/api/admin/mails/${fb.id}/resend`)).status === 400);
  r = await admin.post(`/api/admin/mails/${failed.account_changed.id}/resend`);
  check('resend a mail with a hidden password → 400 with the reason', r.status === 400 && r.data.error.includes('סיסמה'), r.data);
  check('customer cannot resend', (await C.post(`/api/admin/mails/${failed.ticket_admin.id}/resend`)).status === 403);

  // שליחה חוזרת לכל מה שנכשל
  r = await admin.post('/api/admin/mails/resend-failed');
  check('resend all failed', r.status === 200 && r.data.sent === 3 && r.data.failed === 0 && r.data.left === 0, r.data);
  msgs = (await admin.get(`/api/admin/tickets/${t2.id}`)).data.messages;
  check('after resend: the customer message is marked emailed to you', msgs.find((m) => m.author === 'customer').emailed === true, msgs);
  check('after resend: the feedback request is in the ticket history', msgs.some((m) => m.kind === 'feedback'), msgs);
  const fbEvent = msgs.find((m) => m.kind === 'feedback');
  check('the feedback event: when it failed and when it went out', fbEvent.emailed && Math.abs(secs(fbEvent.email_failed_at) - secs(failed.feedback.at)) <= 2
    && fbEvent.emailed_at && secs(fbEvent.emailed_at) >= secs(fbEvent.email_failed_at), { fbEvent, failedAt: failed.feedback.at });
  check('the customer message: notification failed, then went out', (() => { const c = msgs.find((m) => m.author === 'customer'); return c.emailed && c.email_failed_at && c.emailed_at; })(), msgs);

  // מייל "יש לך קופון" שנכשל בסגירת הפנייה ונשלח שוב: גם בבקשת הרכישה שבפנייה – שני הזמנים
  const prod = (await admin.get('/api/admin/products')).data[0];
  // ל-ב נקבעה סיסמה חדשה למעלה (החיבור שלו נותק) – הפנייה מ-ג
  const t3 = (await C.post('/api/tickets', { topic: 'general', subject: 'רוצים לקנות', body: 'בהעברה' })).data.ticket;
  await admin.post(`/api/admin/tickets/${t3.id}/request`, { product_id: prod.id, players: 20 });
  const cpn = (await admin.post('/api/admin/coupons', { code: 'TIMES-B', kind: 'free', product_ids: [prod.id], allowed_emails: 'c@test.local', max_uses: 1, per_account: 1 })).data;
  await admin.post(`/api/admin/tickets/${t3.id}/coupon`, { coupon_id: cpn.id });
  brevo.fail = true;
  r = await admin.post(`/api/admin/tickets/${t3.id}/status`, { status: 'closed' });
  brevo.fail = false;
  check('coupon mail failed on close: the request keeps when', r.data.coupon_failed === true && r.data.ticket.request.coupon_mail_failed_at
    && !r.data.ticket.request.coupon_mailed_at, r.data);
  const couponMail = (await mails(admin, `ticket=${t3.id}&template=coupon`)).items[0];
  r = await admin.post(`/api/admin/mails/${couponMail.id}/resend`);
  const req3 = (await admin.get(`/api/admin/tickets/${t3.id}`)).data.ticket.request;
  check('coupon mail resent: failed time + the time it really went out', r.data.sent === true && req3.coupon_mailed_at
    && Math.abs(secs(req3.coupon_mail_failed_at) - secs(couponMail.at)) <= 2 && secs(req3.coupon_mailed_at) >= secs(req3.coupon_mail_failed_at), req3);
  const newReset = gotTo('b@test.local').filter((m) => m.subject.includes('איפוס')).at(-1);
  check('reset resent with a new link (the old code was never stored)', newReset && newReset.htmlContent.includes('/reset/') && !newReset.htmlContent.includes(resetB), newReset && newReset.textContent);
  check('nothing pending', (await mails(admin, 'pending=1')).total === 0);

  // ---------- מחיקת חשבון: המיילים עוברים לארכיון ולא נמחקים ----------
  brevo.fail = true;
  await admin.post(`/api/admin/accounts/${accA.id}/reset-link`, { send: true });   // מייל שנכשל ללקוח שיימחק
  brevo.fail = false;
  check('before delete: 1 pending', (await mails(admin)).summary.pending === 1);
  r = await admin.api('DELETE', `/api/admin/accounts/${accA.id}`, { confirm: 'a@test.local' });
  check('delete account: mails archived', r.status === 200 && r.data.mails_archived === 6, r.data);
  r = await mails(admin);
  check('archived mails leave the main list', r.items.every((m) => m.to_email !== 'a@test.local' && m.ticket_id !== t.id) && r.summary.archived === 6
    && r.summary.pending === 0, r.summary);
  r = await mails(admin, 'archived=1');
  check('the archive: all 6 mails of the deleted customer', r.total === 6 && r.items.every((m) => m.archived_at && m.archived_name === 'משפחת א'
    && m.archived_email === 'a@test.local' && !m.can_resend), r.items);
  const archivedReply = r.items.find((m) => m.template === 'ticket_reply');
  check('archive: the ticket subject is kept though the ticket is gone', archivedReply.ticket_subject === 'אירוע ביום חמישי' && archivedReply.ticket_exists === false, archivedReply);
  r = await mails(admin, 'archived=1&group=customer');
  check('archive by deleted customer', r.items.length === 1 && r.items[0].id === 'a@test.local' && r.items[0].count === 6, r.items);
  r = await mails(admin, 'archived=1&group=thread');
  check('archive threads: the ticket thread keeps its subject and customer', r.items.find((g) => g.id === `ticket:${t.id}`).last.ticket_account_name === 'משפחת א'
    && r.items.find((g) => g.id === `ticket:${t.id}`).last.ticket_subject === 'אירוע ביום חמישי', r.items);
  check('archive search', (await mails(admin, 'archived=1&q=' + encodeURIComponent('משפחת א'))).total === 6);
  r = await admin.get(`/api/admin/mails/${archivedReply.id}`);
  check('archived mail: still viewable in full', r.status === 200 && r.data.body_html.includes('בשמחה! הנה הפרטים') && r.data.archived_at, r.data);
  const archivedFailed = (await mails(admin, 'archived=1&status=failed')).items[0];
  r = await admin.post(`/api/admin/mails/${archivedFailed.id}/resend`);
  check('archived failed mail: cannot be resent', r.status === 400 && r.data.error.includes('ארכיון'), r.data);
}

(async () => {
  try {
    await startServer();
    await run();
  } catch (err) {
    check('no exception', false, err.stack);
  } finally {
    if (child) child.kill();
    fake.close();
    const failed = results.filter((r) => !r.ok);
    if (failed.length && child) console.log('---- server log ----\n' + child.log.slice(-3000));
    console.log(`\n${results.length - failed.length}/${results.length} mail log checks passed`);
    await sleep(300);
    try { fs.rmSync(TMP, { recursive: true, force: true }); } catch { /* קובץ נעול */ }
    process.exit(failed.length ? 1 : 0);
  }
})();
