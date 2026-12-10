// בדיקת רכישה בהעברה בנקאית: חבילה "תשלום בהעברה" (coupon_only), בקשה כפנייה, קבצים מצורפים (צפייה / הורדה / הרשאות),
// קופון אישי מהפנייה (מייל + מספר משתתפים) ומימוש שלו.
// מסד זמני ופורט 3994 – לא נוגע במסד האמיתי. הפעלה: node tests/transfer-request.js
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const PORT = 3994;
const BASE = `http://127.0.0.1:${PORT}`;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'trivia-transfer-'));
const ENV = {
  ...process.env, PORT: String(PORT), PASSWORD_POLICY: 'test', QUESTION_FLOW: 'off', DB_FILE: path.join(TMP, 't.db'), ADMIN_PASSWORD: 'pw', ADMIN_EMAIL: 'boss@test.local',
  CONTACT_EMAIL: 'support@test.local', SESSION_SECRET: 's', YEMOT_TOKEN: 'tok', YEMOT_QUIET: '1',
  PUBLIC_URL: 'http://app.test', BREVO_API_KEY: '', NODE_ENV: 'test', PAYMENT_PROVIDER: 'mock',
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, c, d) => { results.push({ name, ok: Boolean(c) }); console.log(`${c ? 'PASS' : 'FAIL'}  ${name}${c ? '' : '  →  ' + JSON.stringify(d).slice(0, 600)}`); };

// PNG קטנטן ו-PDF מינימלי
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');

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
    try { return { status: res.status, data: JSON.parse(text) }; } catch { return { status: res.status, data: text }; }
  }
  get(u) { return this.api('GET', u); }
  post(u, b = {}) { return this.api('POST', u, b); }
  put(u, b = {}) { return this.api('PUT', u, b); }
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
  const A = new Client();
  const B = new Client();
  await admin.post('/api/login', { password: 'pw' });
  await A.post('/api/signup', { name: 'משפחת א', email: 'a@test.local', password: 'password1', accept: true });
  await B.post('/api/signup', { name: 'משפחת ב', email: 'b@test.local', password: 'password2', accept: true });

  // חבילה בתשלום בהעברה
  let r = await admin.post('/api/admin/products', {
    kind: 'event', name: 'אירוע בהעברה', max_players: 50, price_agorot: 15000, valid_hours: 48, period_days: 30, active: true, coupon_only: true,
  });
  const prod = r.data;
  check('product created with coupon_only', r.status === 201 || r.status === 200 ? prod.coupon_only === true : false, r);
  const pub = (await A.get('/api/public/products')).data.find((p) => p.id === prod.id);
  check('public product shows coupon_only', pub && pub.coupon_only === true, pub);

  // אי אפשר לקנות בלי קופון
  r = await A.post('/api/billing/checkout', { product_id: prod.id });
  check('checkout without coupon blocked', r.status === 400 && /העברה/.test(r.data.error), r);
  r = await A.post('/api/billing/quote', { product_id: prod.id });
  check('quote marks transfer_only', r.data.transfer_only === true, r.data);

  // פרטי העברה בהגדרות
  r = await admin.put('/api/admin/settings', { transfer_details: 'בנק 12 סניף 345 חשבון 678' });
  check('transfer details saved', r.data.transfer_details === 'בנק 12 סניף 345 חשבון 678', r.data);

  // בקשה: פנייה עם חבילה ומספר משתתפים
  r = await A.post('/api/tickets', { product_id: prod.id, players: 120 });
  const t = r.data.ticket;
  check('request ticket created', r.status === 201 && t.topic === 'billing' && t.request && t.request.players === 120, r.data);
  check('request subject auto', /אירוע בהעברה/.test(t.subject) && /120/.test(t.subject), t.subject);
  r = await A.post('/api/tickets', { product_id: 99999, players: 5 });
  check('request with unknown product rejected', r.status === 400, r);
  r = await A.post('/api/tickets', { product_id: prod.id, players: 0 });
  check('request with bad players rejected', r.status === 400, r);

  // הלקוח מצרף אסמכתא (שם קובץ בעברית) + PDF
  r = await A.post(`/api/tickets/${t.id}/messages`, form({ body: '' }, [[PNG, 'אסמכתא.png', 'image/png'], [PDF, 'receipt.pdf', 'application/pdf']]));
  check('customer message with files only', r.status === 200, r);
  const msg = r.data.messages && r.data.messages.at(-1);
  check('message has 2 files', msg && msg.files.length === 2, msg);
  const png = msg.files[0];
  check('hebrew filename kept', png.name === 'אסמכתא.png', png.name);

  // קובץ מזויף נדחה
  r = await A.post(`/api/tickets/${t.id}/messages`, form({ body: 'x' }, [[Buffer.from('hello'), 'fake.png', 'image/png']]));
  check('fake image rejected', r.status === 400, r);
  r = await A.post(`/api/tickets/${t.id}/messages`, form({ body: 'x' }, [[Buffer.from('MZ'), 'a.exe', 'application/x-msdownload']]));
  check('exe rejected', r.status === 400, r);
  const count = (await A.get(`/api/tickets/${t.id}`)).data.messages.filter((m) => m.kind === 'message').length;
  check('rejected uploads left no messages', count === 2, count);

  // צפייה והורדה
  let res = await A.raw('GET', `/api/tickets/${t.id}/files/${png.id}`);
  let buf = Buffer.from(await res.arrayBuffer());
  check('owner can view file', res.status === 200 && res.headers.get('content-type') === 'image/png' && buf.equals(PNG), res.status);
  check('view is inline', /^inline/.test(res.headers.get('content-disposition') || ''), res.headers.get('content-disposition'));
  res = await A.raw('GET', `/api/tickets/${t.id}/files/${png.id}?download=1`);
  check('download is attachment', /^attachment/.test(res.headers.get('content-disposition') || ''), res.headers.get('content-disposition'));
  res = await B.raw('GET', `/api/tickets/${t.id}/files/${png.id}`);
  check('other customer cannot view', res.status === 404, res.status);
  res = await admin.raw('GET', `/api/admin/tickets/${t.id}/files/${msg.files[1].id}`);
  check('admin can view pdf', res.status === 200 && res.headers.get('content-type') === 'application/pdf', res.status);
  res = await admin.raw('GET', `/api/admin/tickets/${t.id + 1}/files/${png.id}`);
  check('file id from other ticket → 404', res.status === 404, res.status);

  // המנהלת עונה עם קובץ ומשאירה פתוחה
  r = await admin.post(`/api/admin/tickets/${t.id}/reply`, form({ body: 'פרטי העברה', close: 'false' }, [[PDF, 'details.pdf', 'application/pdf']]));
  check('admin reply with file, stays open', r.status === 200 && r.data.ticket.status === 'open' && r.data.messages.at(-1).files.length === 1, r.data);

  // קופון אישי מהפנייה
  r = await admin.post('/api/admin/coupons', {
    code: '', kind: 'free', value: 0, product_ids: [prod.id], allowed_emails: 'a@test.local', max_uses: 1, per_account: 1, max_players: 120, note: `פנייה #${t.id}`,
  });
  const c = r.data;
  check('coupon with max_players created', r.status === 201 && c.max_players === 120, r.data);
  r = await admin.post(`/api/admin/tickets/${t.id}/coupon`, { coupon_id: c.id });
  check('coupon linked to ticket', r.data.ticket.request.coupon_code === c.code, r.data);
  const seen = (await A.get(`/api/tickets/${t.id}`)).data.ticket.request;
  check('customer sees coupon code', seen.coupon_code === c.code && !seen.coupon_used, seen);

  // לקוח אחר לא יכול להשתמש
  r = await B.post('/api/billing/checkout', { product_id: prod.id, coupon: c.code });
  check('other email cannot use coupon', r.status === 400, r);

  // המחיר עם הקופון ומספר המשתתפים
  r = await A.post('/api/billing/quote', { product_id: prod.id, coupon: c.code });
  check('quote with coupon: free, 120 players, not blocked', r.data.total === 0 && r.data.max_players === 120 && !r.data.transfer_only, r.data);
  r = await A.post('/api/billing/coupon', { coupon: c.code });
  check('unlock offers show 120 players', r.data.ok && r.data.offers[0].product.max_players === 120, r.data);
  r = await A.post('/api/billing/checkout', { product_id: prod.id, coupon: c.code });
  check('redeem coupon → purchase done with 120 players', r.data.done && r.data.purchase.max_players === 120, r.data);
  const after = (await A.get(`/api/tickets/${t.id}`)).data.ticket.request;
  check('ticket shows coupon used', after.coupon_used === true, after);

  // קופון הנחה חלקית לא פותח חבילת העברה
  r = await admin.post('/api/admin/coupons', { code: 'HALF50', kind: 'percent', value: 50, product_ids: [], max_uses: null, per_account: 0 });
  r = await B.post('/api/billing/checkout', { product_id: prod.id, coupon: 'HALF50' });
  check('partial coupon cannot buy transfer product', r.status === 400, r);
  r = await B.post('/api/billing/coupon', { coupon: 'HALF50' });
  check('partial coupon offers exclude transfer product', !(r.data.offers || []).some((o) => o.product.id === prod.id), r.data);

  // חבילה רגילה ממשיכה לעבוד כרגיל
  const regular = (await A.get('/api/public/products')).data.find((p) => !p.coupon_only);
  r = await B.post('/api/billing/checkout', { product_id: regular.id });
  check('regular product checkout still works', Boolean(r.data.url), r.data);

  // מסנן הפניות בניהול
  r = await admin.get('/api/admin/tickets');
  const row = r.data.items.find((x) => x.id === t.id);
  check('admin list shows request + file count', row && row.request && row.file_count === 3, row);

  // מכסת קבצים יומית ללקוח (50MB ב-24 שעות): 5 קבצים של כמעט 8MB עוברים, עוד 2 כאלה כבר חורגים
  const big = (i) => [Buffer.concat([PNG, Buffer.alloc(8 * 1024 * 1024 - PNG.length - 16, i)]), `big${i}.png`, 'image/png'];
  r = await B.post('/api/tickets', form({ topic: 'general', subject: 'מכסה', body: 'קבצים גדולים' }, [0, 1, 2, 3, 4].map(big)));
  check('quota: 40MB in one message accepted', r.status === 201, r.status);
  const quotaTicket = r.data.ticket;
  r = await B.post(`/api/tickets/${quotaTicket.id}/messages`, form({ body: 'עוד' }, [5, 6].map(big)));
  check('quota: over 50MB a day rejected', r.status === 429 && /מכסת/.test(r.data.error), r);
  r = await B.post(`/api/tickets/${quotaTicket.id}/messages`, form({ body: 'בלי קבצים' }));
  check('quota: message without files still allowed', r.status === 200, r.status);
  r = await B.post(`/api/tickets/${quotaTicket.id}/messages`, form({ body: 'קובץ קטן' }, [[PNG, 'small.png', 'image/png']]));
  check('quota: small file still fits', r.status === 200, r.status);
  r = await A.post(`/api/tickets/${t.id}/messages`, form({ body: 'לקוח אחר' }, [[PNG, 'other.png', 'image/png']]));
  check('quota: per account (other customer unaffected)', r.status === 200, r.status);
  r = await admin.post(`/api/admin/tickets/${quotaTicket.id}/reply`, form({ body: 'מענה', close: 'false' }, [5, 6].map(big)));
  check('quota: admin replies not limited', r.status === 200, r.status);

  // רשימת הפניות בניהול בעמודים (טעינה בגלילה)
  r = await admin.get('/api/admin/tickets?limit=1');
  check('tickets paged: one row + more', r.data.items.length === 1 && r.data.more === true, r.data);
  const second = (await admin.get('/api/admin/tickets?limit=1&offset=1')).data;
  check('tickets paged: next page is another ticket', second.items.length === 1 && second.items[0].id !== r.data.items[0].id, second);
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
    console.log(`\n${results.length - failed.length}/${results.length} transfer-request checks passed`);
    await sleep(300);
    try { fs.rmSync(TMP, { recursive: true, force: true }); } catch { /* קובץ נעול */ }
    process.exit(failed.length ? 1 : 0);
  }
})();
