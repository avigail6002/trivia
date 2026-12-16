// בדיקת "צור קשר" בלי להתחבר (‎/api/public/contact): טוקן הטופס, מלכודת הרובוטים, בדיקת הקבצים (תוכן מזויף, PDF עם קוד),
// הגבלת הקצב, הרשאות (הפנייה והקבצים – רק למנהלת), מייל אלייך ומענה במייל לפונה, וחסימת משוב / בקשת רכישה בפנייה בלי חשבון.
// מסד זמני ופורט 3987 – לא נוגע במסד האמיתי. הפעלה: node tests/contact.js
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const { spawn } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const PORT = 3987;
const BASE = `http://127.0.0.1:${PORT}`;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'trivia-contact-'));
const ENV = {
  ...process.env, PORT: String(PORT), PASSWORD_POLICY: 'test', QUESTION_FLOW: 'off', DB_FILE: path.join(TMP, 't.db'), ADMIN_PASSWORD: 'pw', ADMIN_EMAIL: 'boss@test.local',
  CONTACT_EMAIL: 'support@test.local', SESSION_SECRET: 's', YEMOT_TOKEN: 'tok', YEMOT_QUIET: '1',
  PUBLIC_URL: 'http://app.test', BREVO_API_KEY: '', NODE_ENV: 'test', PAYMENT_PROVIDER: 'mock',
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, c, d) => { results.push({ name, ok: Boolean(c) }); console.log(`${c ? 'PASS' : 'FAIL'}  ${name}${c ? '' : '  →  ' + JSON.stringify(d).slice(0, 600)}`); };

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');
// PDF שהקוד שלו מוסתר בתוך זרם דחוס
const JS = zlib.deflateSync(Buffer.from('<</S/JavaScript/JS(app.alert(1))>>'));
const EVIL_PDF = Buffer.concat([Buffer.from(`%PDF-1.7\n1 0 obj\n<</Filter/FlateDecode/Length ${JS.length}>>\nstream\n`), JS, Buffer.from('\nendstream\nendobj\n%%EOF\n')]);

class Client {
  constructor() { this.cookie = ''; }
  async raw(method, url, body, headers = {}) {
    const res = await fetch(BASE + url, { method, body, headers: { cookie: this.cookie, ...headers } });
    const set = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
    if (set.length) this.cookie = set.map((c) => c.split(';')[0]).join('; ');
    return res;
  }
  async api(method, url, body) {
    const isForm = body instanceof FormData;
    const res = await this.raw(method, url, body === undefined ? undefined : isForm ? body : JSON.stringify(body),
      body === undefined || isForm ? {} : { 'content-type': 'application/json' });
    const text = await res.text();
    try { return { status: res.status, data: JSON.parse(text), headers: res.headers }; } catch { return { status: res.status, data: text, headers: res.headers }; }
  }
  get(u) { return this.api('GET', u); }
  post(u, b = {}) { return this.api('POST', u, b); }
}

const form = (fields, files = []) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.append(k, String(v));
  for (const [buf, name, type] of files) fd.append('files', new Blob([buf], { type }), name);
  return fd;
};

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
  const admin = new Client();
  const anon = new Client();
  const A = new Client();
  await admin.post('/api/login', { password: 'pw' });
  await A.post('/api/signup', { name: 'משפחת א', email: 'a@test.local', password: 'password1', accept: true });

  // ---------- הטופס ----------
  let r = await anon.get('/api/public/contact');
  const ids = (r.data.topics || []).map((t) => t.id);
  check('form config: token + topics (with org, without activate) + limits',
    r.status === 200 && /^\d+\.[\w-]+\.[\w-]+$/.test(r.data.token) && ids.includes('org') && !ids.includes('activate')
    && r.data.topics.find((t) => t.id === 'org').label === 'מוסדות וקבוצות' && r.data.max_files === 3 && r.data.max_size === 5 * 1024 * 1024, r.data);
  check('form config not cached', /no-store/.test(r.headers.get('cache-control') || ''), r.headers.get('cache-control'));
  const tokens = [];
  for (let i = 0; i < 6; i++) tokens.push((await anon.get('/api/public/contact')).data.token);
  const fresh = tokens.pop();
  const good = { name: 'רחל לוי', email: 'Rachel@Example.com', phone: '050-1234567', topic: 'org', body: 'כמה עולה משחק לבית ספר?\nבערך 300 תלמידים' };

  // כל ניסיון נספר בהגבלת הקצב (8 בשעה מאותו IP) – הסדר כאן מכוון
  r = await anon.post('/api/public/contact', good);                                                    // 1
  check('no token → 400 + code token', r.status === 400 && r.data.code === 'token', r);
  r = await anon.post('/api/public/contact', { ...good, token: fresh });                               // 2
  check('sent too fast (< 3s) → 400 without retry code', r.status === 400 && /מהר מדי/.test(r.data.error) && !r.data.code, r);

  await sleep(3200);
  const [t1, t2, t3, t4, t5] = tokens;
  r = await anon.post('/api/public/contact', { ...good, token: t1, website: 'http://spam.example' }); // 3
  check('honeypot filled → looks like success', r.status === 201 && r.data.ok === true, r);
  r = await anon.post('/api/public/contact', form({ ...good, email: 'not-an-email', token: t1 }));    // 4
  check('bad email → 400', r.status === 400 && /מייל/.test(r.data.error), r);
  r = await anon.post('/api/public/contact', form({ ...good, token: t1 }, [[Buffer.from('<html><script>alert(1)</script></html>'), 'x.png', 'image/png']])); // 5
  check('fake image (HTML named .png) → 400', r.status === 400 && /אינו תמונה/.test(r.data.error), r);
  r = await anon.post('/api/public/contact', form({ ...good, token: t1 }, [[EVIL_PDF, 'invoice.pdf', 'application/pdf']])); // 6
  check('PDF with hidden JavaScript → 400', r.status === 400 && /תוכן פעיל/.test(r.data.error), r);

  let list = (await admin.get('/api/admin/tickets?guest=1')).data;
  check('nothing saved from the rejected attempts / the honeypot', list.items.length === 0, list.items);

  r = await anon.post('/api/public/contact', form({ ...good, token: t1 },
    [[PNG, 'צילום מסך.png', 'image/png'], [PDF, 'מכתב.pdf', 'application/pdf']]));                     // 7
  check('valid guest contact with files → 201 (no ticket id leaked)', r.status === 201 && r.data.ok === true && r.data.id === undefined, r);
  r = await anon.post('/api/public/contact', { ...good, token: t1 });                                  // 8
  check('token cannot be reused → 400 + code token', r.status === 400 && r.data.code === 'token', r);
  r = await anon.post('/api/public/contact', { ...good, token: t2 });                                  // 9
  check('rate limit per IP → 429', r.status === 429, r);
  void t3; void t4; void t5;

  // ---------- בניהול ----------
  list = (await admin.get('/api/admin/tickets?guest=1')).data;
  const t = list.items[0];
  check('admin: guest ticket listed (guest filter)', list.items.length === 1 && t.guest === true && t.account_id === null, list.items);
  check('admin: name / email (lowercase) / phone / topic / subject from first line / 2 files',
    t && t.account_name === 'רחל לוי' && t.email === 'rachel@example.com' && t.account_phone === '050-1234567' && t.topic === 'org'
    && t.topic_label === 'מוסדות וקבוצות' && t.subject === 'כמה עולה משחק לבית ספר?' && t.file_count === 2 && t.admin_unread === true, t);
  r = await admin.get('/api/admin/tickets?q=rachel@example');
  check('admin: search by guest email', r.data.items.some((x) => x.id === t.id), r.data.items);
  r = await admin.get('/api/admin/tickets');
  check('admin: guest ticket in the full list too', r.data.items.some((x) => x.id === t.id), r.data.items.length);

  r = await admin.get(`/api/admin/tickets/${t.id}`);
  const msg = r.data.messages.find((m) => m.kind === 'message');
  check('admin: message + files (original names)', msg && msg.author === 'customer' && msg.files.length === 2
    && msg.files.some((f) => f.name === 'צילום מסך.png') && msg.files.some((f) => f.name === 'מכתב.pdf'), r.data.messages);
  const img = msg.files.find((f) => f.mime === 'image/png');
  const res = await admin.raw('GET', `/api/admin/tickets/${t.id}/files/${img.id}`);
  check('admin: image opens with nosniff + sandbox CSP', res.status === 200 && res.headers.get('x-content-type-options') === 'nosniff'
    && /sandbox/.test(res.headers.get('content-security-policy') || '') && res.headers.get('content-type') === 'image/png', [res.status, res.headers.get('content-security-policy')]);

  // ---------- הרשאות ----------
  r = await A.get(`/api/tickets/${t.id}`);
  check('customer cannot open a guest ticket', r.status === 404, r.status);
  r = await A.get(`/api/tickets/${t.id}/files/${img.id}`);
  check('customer cannot open its files', r.status === 404, r.status);
  r = await A.get('/api/tickets');
  check('guest ticket not in a customer list', Array.isArray(r.data) && !r.data.some((x) => x.id === t.id), r.data);
  r = await anon.get(`/api/admin/tickets/${t.id}/files/${img.id}`);
  check('anonymous cannot open its files', r.status === 401 || r.status === 403, r.status);

  // ---------- מיילים ----------
  let mails = (await admin.get(`/api/admin/mails?limit=50&offset=0&ticket=${t.id}`)).data.items || [];
  const toAdmin = mails.find((m) => m.template === 'ticket_admin');
  const adminMail = toAdmin ? (await admin.get(`/api/admin/mails/${toAdmin.id}`)).data : null;
  check('mail to the support address, marked "without account" with phone and the message', adminMail && adminMail.to_email === 'support@test.local'
    && /בלי חשבון/.test(adminMail.body_text) && /050-1234567/.test(adminMail.body_text) && adminMail.body_text.includes('300 תלמידים'), adminMail || mails);
  check('no confirmation mail is sent to the guest address', !mails.some((m) => m.to_email === 'rachel@example.com'), mails.map((m) => m.to_email));

  r = await admin.post(`/api/admin/tickets/${t.id}/reply`, { body: 'שלום רחל, למוסדות יש מחיר מיוחד.' });
  check('admin reply to guest → sent', r.status === 200 && r.data.sent === true && r.data.ticket.status === 'closed', r.data);
  mails = (await admin.get(`/api/admin/mails?limit=50&offset=0&ticket=${t.id}`)).data.items || [];
  const reply = mails.find((m) => m.to_email === 'rachel@example.com');
  const full = reply ? (await admin.get(`/api/admin/mails/${reply.id}`)).data : null;
  check('reply uses guest_reply: quote, link to /contact, no link to the customer area', full && full.template === 'guest_reply'
    && full.body_text.includes('למוסדות יש מחיר מיוחד') && full.body_text.includes('http://app.test/contact') && !full.body_text.includes('/admin/contact'), full);

  // ---------- מה שדורש חשבון ----------
  r = await admin.get(`/api/admin/tickets/${t.id}/feedback`);
  check('feedback request blocked for a guest ticket', r.status === 400, r);
  const prod = (await admin.get('/api/admin/products')).data;
  const productId = (Array.isArray(prod) ? prod : prod.items || prod.products || [])[0]?.id;
  r = await admin.post(`/api/admin/tickets/${t.id}/request`, { product_id: productId, players: 30 });
  check('purchase request blocked for a guest ticket', r.status === 400, r);

  // ---------- המייל בתבנית הניתנת לעריכה ----------
  r = await admin.get('/api/admin/mail/templates');
  check('guest_reply template is editable', r.data.templates.some((x) => x.id === 'guest_reply'), r.data.templates.map((x) => x.id));
}

// בדיקת זיהוי PDF "פעיל" ישירות (בלי שרת): קוד גלוי / מוסתר בשם hex / דחוס, קבצים מוטמעים, ופצצת דחיסה
function unit() {
  process.env.DB_FILE = path.join(TMP, 'unit.db');
  const files = require('../services/ticketFiles');
  const pdf = (body) => Buffer.concat([Buffer.from('%PDF-1.7\n1 0 obj\n<</Type/Catalog>>\nendobj\n'), body, Buffer.from('\n%%EOF\n')]);
  const stream = (d) => Buffer.concat([Buffer.from(`2 0 obj\n<</Filter/FlateDecode/Length ${d.length}>>\nstream\n`), d, Buffer.from('\nendstream\nendobj\n')]);
  check('pdf: plain document passes', !files.pdfIsActive(pdf(stream(zlib.deflateSync(Buffer.from('BT /F1 12 Tf (Hello) Tj ET'))))));
  check('pdf: visible /JavaScript rejected', files.pdfIsActive(pdf(Buffer.from('<</S/JavaScript/JS(x)>>'))));
  check('pdf: hex-escaped name rejected', files.pdfIsActive(pdf(Buffer.from('<</S/J#61vaScript>>'))));
  check('pdf: /Launch in the second compressed stream rejected',
    files.pdfIsActive(pdf(Buffer.concat([stream(zlib.deflateSync(Buffer.from('BT ET'))), stream(zlib.deflateSync(Buffer.from('<</S/Launch/F(cmd)>>')))]))));
  check('pdf: embedded files rejected', files.pdfIsActive(pdf(Buffer.from('<</Names<</EmbeddedFiles 5 0 R>>>>'))));
  check('pdf: decompression bomb rejected', files.pdfIsActive(pdf(stream(zlib.deflateSync(Buffer.alloc(60 * 1024 * 1024))))));
  check('pdf: similar names are fine (/JBIG2Decode, /JSX)', !files.pdfIsActive(pdf(Buffer.from('<</Filter/JBIG2Decode/JSX 1>>'))));
}

(async () => {
  try {
    await startServer();
    await run();
    unit();
  } catch (err) {
    check('no exception', false, err.stack);
  } finally {
    if (child) child.kill();
    const failed = results.filter((r) => !r.ok);
    if (failed.length && child) console.log('---- server log ----\n' + child.log.slice(-3000));
    console.log(`\n${results.length - failed.length}/${results.length} contact checks passed`);
    await sleep(300);
    try { fs.rmSync(TMP, { recursive: true, force: true }); } catch { /* קובץ נעול */ }
    process.exit(failed.length ? 1 : 0);
  }
})();
