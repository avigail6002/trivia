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

  // לוח הבקרה: רשימת הבקשות שמחכות, "התעלם", החזרה, וחזרה אוטומטית כשהלקוח כותב שוב
  const waiting = async () => (await admin.get('/api/admin/stats')).data.transfer_waiting;
  r = await admin.get('/api/admin/transfer-waiting');
  check('waiting list shows the request', r.data.items.length === 1 && r.data.items[0].id === t.id && r.data.items[0].proof === true
    && r.data.items[0].answered === false && await waiting() === 1, r.data);
  check('waiting list is admin only', (await A.get('/api/admin/transfer-waiting')).status === 403
    && (await A.post(`/api/admin/tickets/${t.id}/ignore`)).status === 403);
  r = await admin.post(`/api/admin/tickets/${t.id}/ignore`, { ignored: true });
  check('ignore removes it from the dashboard', r.data.transfer_waiting === 0 && await waiting() === 0
    && (await admin.get('/api/admin/transfer-waiting')).data.items.length === 0, r.data);
  check('ignored ticket stays open', (await admin.get(`/api/admin/tickets/${t.id}`)).data.ticket.status === 'open');
  r = await admin.post(`/api/admin/tickets/${t.id}/ignore`, { ignored: false });
  check('undo ignore', r.data.transfer_waiting === 1, r.data);
  await admin.post(`/api/admin/tickets/${t.id}/ignore`);
  await A.post(`/api/tickets/${t.id}/messages`, { body: 'העברתי עכשיו' });
  check('customer message brings it back', await waiting() === 1);
  r = await B.post('/api/tickets', { topic: 'general', subject: 'שאלה', body: 'שלום' });
  check('ignore only for purchase requests', (await admin.post(`/api/admin/tickets/${r.data.ticket.id}/ignore`)).status === 400, r.data);

  // המנהלת עונה עם קובץ ומשאירה פתוחה
  r = await admin.post(`/api/admin/tickets/${t.id}/reply`, form({ body: 'פרטי העברה', close: 'false' }, [[PDF, 'details.pdf', 'application/pdf']]));
  check('admin reply with file, stays open', r.status === 200 && r.data.ticket.status === 'open' && r.data.messages.at(-1).files.length === 1, r.data);

  // קופון אישי מהפנייה
  r = await admin.post('/api/admin/coupons', {
    code: '', kind: 'free', value: 0, product_ids: [prod.id], allowed_emails: 'a@test.local', max_uses: 1, per_account: 1, max_players: 120, note: `פנייה #${t.id}`,
  });
  const c = r.data;
  check('coupon with max_players created', r.status === 201 && c.max_players === 120, r.data);
  r = await admin.post(`/api/admin/tickets/${t.id}/coupon`, { coupon_id: c.id, amount: '150', ref: 'REF-77' });
  check('coupon linked to ticket', r.data.ticket.request.coupon_code === c.code, r.data);
  // התשלום שהתקבל נרשם בהכנסות (prepaid – הקופון עוד לא מומש), עם קישור לפנייה
  const prepaid = r.data.payment;
  check('payment recorded with coupon', prepaid && prepaid.status === 'prepaid' && prepaid.paid_agorot === 15000
    && prepaid.method === 'manual' && prepaid.pay_method === 'transfer' && prepaid.provider_ref === 'REF-77', r.data);
  check('ticket shows recorded payment', r.data.ticket.request.payment && r.data.ticket.request.payment.purchase_id === prepaid.id, r.data.ticket.request);
  r = await admin.get('/api/admin/purchases?method=transfer');
  const saleRow = r.data.items.find((x) => x.id === prepaid.id);
  check('sales: transfer filter lists it, linked to ticket', saleRow && saleRow.ticket_id === t.id, r.data);
  check('sales: prepaid counts in revenue', r.data.totals.paid_agorot === 15000 && r.data.totals.paid_count === 1, r.data.totals);
  r = await admin.get('/api/admin/stats');
  check('dashboard revenue includes transfer', r.data.revenue_month_agorot >= 15000, r.data);
  r = await A.get('/api/billing');
  check('prepaid gives no package before redemption', r.data.entitlement.event_passes === 0, r.data.entitlement);
  r = await admin.post(`/api/admin/tickets/${t.id}/payment`, { amount: '150' });
  check('payment cannot be recorded twice', r.status === 409, r);
  r = await admin.post(`/api/admin/tickets/${t.id}/request`, { product_id: prod.id, players: 10 });
  check('cannot change product after coupon', r.status === 400, r);
  r = await admin.get(`/api/admin/tickets/${t.id}`);
  const seen = (await A.get(`/api/tickets/${t.id}`)).data.ticket.request;
  check('customer sees coupon code', seen.coupon_code === c.code && !seen.coupon_used, seen);
  check('coupon mail not sent yet', r.data.ticket.request.coupon_mailed_at === null, r.data.ticket.request);

  // מענה שסוגר את הפנייה → מייל "יש לך קופון" (במקום מייל המענה), פעם אחת בלבד
  const replyMails = () => (child.log.match(/to=a@test\.local subject=מענה לפנייה/g) || []).length;
  const replyMailsBefore = replyMails();
  r = await admin.post(`/api/admin/tickets/${t.id}/reply`, { body: `הקוד שלך: ${c.code}` });
  await sleep(150);
  check('closing reply sends coupon mail', r.data.coupon_sent === true && r.data.ticket.status === 'closed'
    && Boolean(r.data.ticket.request.coupon_mailed_at), r.data);
  check('coupon mail logged to customer', /\[mail\] to=a@test\.local subject=יש לך קופון/.test(child.log), child.log.slice(-600));
  check('regular reply mail not sent with coupon mail', replyMailsBefore > 0 && replyMails() === replyMailsBefore, { replyMailsBefore, now: replyMails() });
  await admin.post(`/api/admin/tickets/${t.id}/status`, { status: 'open' });
  r = await admin.post(`/api/admin/tickets/${t.id}/status`, { status: 'closed' });
  check('coupon mail not resent on next close', r.data.coupon_sent === false && r.data.ticket.status === 'closed', r.data);

  // קוד לפי המייל: מה שלפני ה-@, תווים אסורים → מקף, קוד תפוס → -2
  r = await admin.get(`/api/admin/coupons/code-from-email?email=${encodeURIComponent('dana.levi+x@test.local')}`);
  check('code from email', r.data.code === 'DANA-LEVI-X', r.data);
  await admin.post('/api/admin/coupons', { code: 'DANA-LEVI-X', kind: 'free', max_uses: 1, per_account: 1 });
  r = await admin.get(`/api/admin/coupons/code-from-email?email=${encodeURIComponent('dana.levi+x@test.local')}`);
  check('code from email: taken → -2', r.data.code === 'DANA-LEVI-X-2', r.data);
  r = await admin.get('/api/admin/coupons/code-from-email?email=ab@test.local');
  check('code from email: short → padded', /^AB-[A-Z0-9]{4}$/.test(r.data.code), r.data);

  // שליחת קופון במייל מטופס הקופון (בלי פנייה)
  r = await admin.post('/api/admin/coupons', { code: 'GIFT-B', kind: 'percent', value: 20, allowed_emails: 'b@test.local', max_uses: 1, per_account: 1 });
  const gift = r.data;
  r = await admin.post(`/api/admin/coupons/${gift.id}/send`, { to: 'a@test.local' });
  check('send to non-allowed email rejected', r.status === 400 && /מורשים/.test(r.data.error), r);
  r = await admin.post(`/api/admin/coupons/${gift.id}/send`, { to: 'not-an-email' });
  check('send to invalid email rejected', r.status === 400, r);
  r = await admin.post(`/api/admin/coupons/${gift.id}/send`, { to: 'b@test.local' });
  await sleep(150);
  check('send coupon mail', r.status === 200 && r.data.sent.join() === 'b@test.local' && !r.data.failed.length, r);
  check('sent coupon mail logged', /\[mail\] to=b@test\.local subject=יש לך קופון/.test(child.log), child.log.slice(-600));
  r = await admin.post('/api/admin/coupons', { code: 'OPEN10', kind: 'percent', value: 10, max_uses: null, per_account: 0 });
  const open10 = r.data;
  r = await admin.post(`/api/admin/coupons/${open10.id}/send`, { to: 'x1@test.local, x2@test.local' });
  check('send unrestricted coupon to several', r.status === 200 && r.data.sent.length === 2, r);
  await admin.put(`/api/admin/coupons/${open10.id}`, { active: false });
  r = await admin.post(`/api/admin/coupons/${open10.id}/send`, { to: 'x1@test.local' });
  check('send disabled coupon rejected', r.status === 400 && /מושבת/.test(r.data.error), r);

  // תבנית "יש לך קופון" בעריכת המיילים
  r = await admin.get('/api/admin/mail/templates');
  check('coupon template listed', r.data.templates.some((x) => x.id === 'coupon'), r.data.templates.map((x) => x.id));
  r = await admin.post('/api/admin/mail/preview', { template: 'coupon' });
  check('coupon template preview has code box', r.data.subject.includes('יש לך קופון') && r.data.html.includes('COHEN') && r.data.text.includes('קוד הקופון שלך: COHEN'), r.data);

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
  check('redeem turns the prepaid payment into the active purchase', r.data.purchase.id === prepaid.id && r.data.purchase.status === 'paid'
    && r.data.purchase.paid_agorot === 15000 && r.data.purchase.method === 'manual', r.data.purchase);
  r = await A.get('/api/billing');
  check('one package after redemption (no double)', r.data.entitlement.event_passes === 1
    && r.data.purchases.filter((p) => p.product_id === prod.id).length === 1, r.data);
  check('coupon use recorded on that purchase', (await admin.get(`/api/admin/coupons/${c.id}/uses`)).data[0].purchase_id === prepaid.id);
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

  // פנייה כללית → בקשת רכישה: חבילה ומשתתפים, קופון, מימוש – ואז רישום התשלום (מעדכן את רכישת המימוש, בלי רכישה כפולה)
  r = await B.post('/api/tickets', form({ topic: 'general', subject: 'רוצה לקנות', body: 'איך משלמים בהעברה?' }));
  const gen = r.data.ticket;
  check('general ticket has no request', gen && !gen.request, r.data);
  r = await admin.post(`/api/admin/tickets/${gen.id}/request`, { product_id: prod.id, players: 30 });
  check('general ticket → purchase request', r.data.ticket.request && r.data.ticket.request.product_id === prod.id
    && r.data.ticket.request.players === 30 && r.data.ticket.request.price_agorot === 15000, r.data);
  check('customer sees the request', (await B.get(`/api/tickets/${gen.id}`)).data.ticket.request.product_id === prod.id);
  r = await admin.post('/api/admin/coupons', { code: '', kind: 'free', product_ids: [prod.id], allowed_emails: 'b@test.local', max_uses: 1, per_account: 1, max_players: 30 });
  const genCoupon = r.data;
  r = await admin.post(`/api/admin/tickets/${gen.id}/coupon`, { coupon_id: genCoupon.id });
  check('coupon without amount: no payment', r.data.ticket.request.coupon_id === genCoupon.id && !r.data.payment && !r.data.ticket.request.payment, r.data);
  r = await B.post('/api/billing/checkout', { product_id: prod.id, coupon: genCoupon.code });
  const genPurchase = r.data.purchase;
  check('redeemed as free coupon', r.data.done && genPurchase.method === 'coupon' && genPurchase.paid_agorot === 0, r.data);
  r = await admin.post(`/api/admin/tickets/${gen.id}/payment`, { amount: '120', ref: 'B-1' });
  check('later payment updates the redeemed purchase', r.status === 200 && r.data.payment.id === genPurchase.id
    && r.data.payment.method === 'manual' && r.data.payment.paid_agorot === 12000 && r.data.payment.discount_agorot === 3000, r.data);
  r = await B.get('/api/billing');
  check('still one package for B', r.data.purchases.filter((p) => p.product_id === prod.id).length === 1, r.data.purchases);
  r = await admin.post(`/api/admin/tickets/${gen.id}/payment`, { amount: '0' });
  check('payment needs amount', r.status === 400, r);
  r = await admin.get('/api/admin/purchases?method=transfer');
  check('sales: both transfers, revenue 270', r.data.items.length === 2 && r.data.totals.paid_agorot === 27000
    && r.data.items.find((x) => x.id === genPurchase.id).ticket_id === gen.id, r.data);
  r = await admin.api('DELETE', `/api/admin/coupons/${genCoupon.id}`);
  check('deleted coupon moves to the archive', r.data.archived === true
    && (await admin.get('/api/admin/archive?tab=coupon')).data.items.some((x) => x.ref_id === genCoupon.id), r.data);
  r = await admin.get('/api/admin/purchases?method=transfer');
  check('its payment stays in sales', r.data.items.some((x) => x.id === genPurchase.id && x.coupon_code === genCoupon.code), r.data);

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
