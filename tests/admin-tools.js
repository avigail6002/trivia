// בדיקת כלי הניהול: ניסיון חינם, עריכת דף הנחיתה, עדכון מרוכז ברשימות רעיונות, קופונים לפי מייל, ניהול לקוחות.
// מסד זמני ופורט 3994 – לא נוגע במסד האמיתי. מיילים לא נשלחים (בלי BREVO_API_KEY הם מודפסים ליומן השרת)
// הפעלה: node tests/admin-tools.js
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const PORT = 3994;
const BASE = `http://127.0.0.1:${PORT}`;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'trivia-admin-'));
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

const LANDING = require('../shared/landing-content.json');

async function run() {
  const admin = new Client();
  const A = new Client();
  const B = new Client();
  await admin.post('/api/login', { password: 'pw' });
  await A.post('/api/signup', { name: 'משפחת א', email: 'a@test.local', password: 'password1', accept: true });
  await B.post('/api/signup', { name: 'משפחת ב', email: 'b@ok.local', password: 'password2', accept: true });
  const anon = new Client();

  // ---------- ניסיון חינם ----------
  let r = await anon.get('/api/public/landing');
  check('trial off by default → landing trial_players 0 (no pricing)', r.status === 200 && r.data.trial_players === 0, r.data);
  r = await admin.api('PUT', '/api/admin/settings', { trial_enabled: true });
  check('settings: trial_enabled on', r.data.trial_enabled === true && r.data.trial_players === 5, r.data);
  r = await anon.get('/api/public/landing');
  check('trial on → landing trial_players 5', r.data.trial_players === 5, r.data);
  r = await A.get('/api/me');
  check('trial on → customer can start', r.data.can_start === true, r.data);
  await admin.api('PUT', '/api/admin/settings', { trial_enabled: false });
  check('trial off again → customer locked', (await A.get('/api/me')).data.can_start === false);

  // ---------- עריכת דף הנחיתה ----------
  const hero = LANDING.sections.find((s) => s.id === 'hero');
  const heroBlock = hero.blocks[0];
  const heroField = Object.keys(heroBlock.fields)[0];
  const heroKey = `${heroBlock.key}.${heroField}`;
  const faq = LANDING.sections.find((s) => s.id === 'faq');
  const hiddenFaq = faq.blocks.find((b) => b.hidden);
  const shownFaq = faq.blocks.find((b) => !b.hidden && b.hideable !== false);
  const firstFaqField = `${shownFaq.key}.${Object.keys(shownFaq.fields)[0]}`;
  r = await admin.api('PUT', '/api/admin/landing', {
    sections: { faq: true, how: false, meta: false, bogus: false },
    blocks: { [shownFaq.key]: false, [hiddenFaq.key]: true, 'nope.x': false },
    text: { [heroKey]: '  כותרת חדשה  ', [firstFaqField]: shownFaq.fields[Object.keys(shownFaq.fields)[0]].text, 'x.y': 'zz' },
  });
  check('landing save: only known keys that differ from defaults are stored',
    r.status === 200 && JSON.stringify(r.data.sections) === '{"how":false}'
    && Object.keys(r.data.blocks).length === 2 && r.data.blocks[shownFaq.key] === false && r.data.blocks[hiddenFaq.key] === true
    && JSON.stringify(r.data.text) === JSON.stringify({ [heroKey]: 'כותרת חדשה' }), r.data);
  r = await anon.get('/api/public/landing');
  check('public landing reflects the saved changes', r.data.content.text[heroKey] === 'כותרת חדשה' && r.data.content.sections.how === false, r.data);
  check('landing editing is admin-only', (await A.api('PUT', '/api/admin/landing', { text: { [heroKey]: 'x' } })).status === 403);
  await admin.api('PUT', '/api/admin/landing', {});
  check('landing reset → empty overrides', JSON.stringify((await anon.get('/api/public/landing')).data.content)
    === '{"sections":{},"blocks":{},"text":{},"tones":{}}');

  // ---------- רשימות רעיונות: ספירה לפי סוג ועדכון מרוכז ----------
  const pack = (await admin.post('/api/admin/ideas', { title: 'רשימת בדיקה' })).data;
  const q1 = (await admin.post(`/api/admin/ideas/${pack.id}/questions`, choiceQ('שאלה 1'))).data;
  const q2 = (await admin.post(`/api/admin/ideas/${pack.id}/questions`, choiceQ('שאלה 2'))).data;
  const q3 = (await admin.post(`/api/admin/ideas/${pack.id}/questions`, { text: 'כמה?', type: 'number', answer: 7 })).data;
  const other = (await admin.post('/api/admin/ideas', { title: 'רשימה אחרת' })).data;
  const foreign = (await admin.post(`/api/admin/ideas/${other.id}/questions`, choiceQ('זרה'))).data;
  r = await admin.get('/api/admin/ideas');
  const row = r.data.find((p) => p.id === pack.id);
  check('idea packs list: question count per type', row && row.type_counts && row.type_counts.choice === 2
    && (q3.id ? row.type_counts.number === 1 : true), row);
  r = await admin.post(`/api/admin/ideas/${pack.id}/questions/bulk`, { ids: [q1.id, q2.id, foreign.id], set: { category: 'היסטוריה', time_limit_sec: 30 } });
  check('ideas bulk: changes only questions of this pack', r.status === 200 && r.data.changed === 2, r.data);
  const detail = (await admin.get(`/api/admin/ideas/${pack.id}`)).data;
  const got = detail.questions.filter((x) => [q1.id, q2.id].includes(x.id));
  check('ideas bulk: category + time saved', got.length === 2 && got.every((x) => x.category === 'היסטוריה' && x.time_limit_sec === 30), got);
  const otherQ = (await admin.get(`/api/admin/ideas/${other.id}`)).data.questions[0];
  check('ideas bulk: question of another pack untouched', otherQ.category !== 'היסטוריה', otherQ);
  r = await admin.post(`/api/admin/ideas/${pack.id}/questions/bulk`, { ids: [q1.id], set: { time_limit_sec: 999 } });
  check('ideas bulk: bad time → 400', r.status === 400, r);
  r = await admin.post(`/api/admin/ideas/${pack.id}/questions/bulk`, { ids: [], set: { difficulty: 2 } });
  check('ideas bulk: no ids → 400', r.status === 400, r);

  // ---------- קופון מורשה לפי מייל / דומיין ----------
  r = await admin.post('/api/admin/coupons', { code: 'VIPONLY', kind: 'percent', value: 50, allowed_emails: 'vip@test.local\n@ok.local' });
  check('coupon with allowed emails created', r.status === 201 && r.data.allowed_emails.length === 2, r.data);
  r = await admin.post('/api/admin/coupons', { code: 'BADLIST', kind: 'percent', value: 10, allowed_emails: 'not-an-email' });
  check('coupon: invalid allowed email → 400', r.status === 400, r);
  r = await A.post('/api/billing/coupon', { coupon: 'viponly' });
  check('coupon: not on the list → same message as invalid code', r.data.ok === false && r.data.message === 'קוד הקופון אינו תקין', r.data);
  r = await B.post('/api/billing/coupon', { coupon: 'viponly' });
  check('coupon: domain on the list → works', r.data.ok === true && r.data.offers.length > 0, r.data);

  // ---------- ניהול לקוחות ----------
  const accounts = (await admin.get('/api/admin/accounts')).data;
  const list = Array.isArray(accounts) ? accounts : accounts.items;
  const accA = list.find((a) => a.email === 'a@test.local');
  const accB = list.find((a) => a.email === 'b@ok.local');
  const accAdmin = list.find((a) => a.role === 'admin');
  r = await admin.api('PUT', `/api/admin/accounts/${accA.id}`, { email: 'b@ok.local' });
  check('edit account: duplicate email → 400', r.status === 400, r);
  r = await admin.api('PUT', `/api/admin/accounts/${accA.id}`, { email: 'a2@test.local', name: 'משפחת א מתוקנת' });
  check('edit account: email + name saved', r.status === 200 && r.data.account.email === 'a2@test.local' && r.data.account.name === 'משפחת א מתוקנת', r.data);
  await sleep(200);
  check('edit account: mail to the new and the old address', mailsTo('a2@test.local').length === 1 && mailsTo('a@test.local').length === 1,
    child.log.split('\n').filter((l) => l.includes('[mail]')));

  r = await admin.post(`/api/admin/accounts/${accA.id}/password`, { password: '123', send: true });
  check('set password: 3 chars → 400', r.status === 400 && /לפחות 4 תווים/.test(r.data.error), r);
  r = await admin.post(`/api/admin/accounts/${accA.id}/password`, { password: 'np4x', send: true });
  check('set password: ok', r.status === 200 && r.data.ok, r.data);
  await sleep(200);
  check('set password: customer gets a mail', mailsTo('a2@test.local').length === 2);
  check('set password: old sessions dropped', (await A.get('/api/me')).data.account === null);
  const A2 = new Client();
  r = await A2.post('/api/login', { email: 'a2@test.local', password: 'np4x' });
  check('set password: login with the new password', r.status === 200 && r.data.account && r.data.account.id === accA.id, r.data);

  r = await admin.api('DELETE', `/api/admin/accounts/${accB.id}`, {});
  check('delete account: without confirm → 400', r.status === 400, r);
  r = await admin.api('DELETE', `/api/admin/accounts/${accAdmin.id}`, { confirm: accAdmin.email });
  check('delete account: admin account refused', r.status === 400, r);
  await B.post('/api/questions', choiceQ('של ב'));
  await B.post('/api/tickets', { topic: 'general', subject: 'שלום', body: 'הודעה' });
  r = await admin.api('DELETE', `/api/admin/accounts/${accB.id}`, { confirm: 'B@ok.local' });
  check('delete account: with confirm (case-insensitive) → ok', r.status === 200 && r.data.ok, r.data);
  check('delete account: gone from the list', !((await admin.get('/api/admin/accounts')).data.items || (await admin.get('/api/admin/accounts')).data)
    .some((a) => a.id === accB.id));
  check('delete account: its session is dead', (await B.get('/api/me')).data.account === null);

  // ---------- נוסח המיילים ----------
  r = await admin.get('/api/admin/mail/templates');
  check('mail templates: list + no overrides', r.status === 200 && r.data.templates.some((t) => t.id === 'ticket_reply') && JSON.stringify(r.data.text) === '{}', r.data);
  r = await admin.api('PUT', '/api/admin/mail/templates', { text: { 'account_changed.password_line': 'סיסמה חדשה נקבעה' } });
  check('mail templates: password line without {password} → 400', r.status === 400 && /{password}/.test(r.data.error), r.data);
  r = await admin.api('PUT', '/api/admin/mail/templates', { text: { 'reset.subject': '  ' } });
  check('mail templates: empty required field → 400', r.status === 400, r.data);
  r = await admin.api('PUT', '/api/admin/mail/templates', { text: {
    'ticket_reply.subject': 'תשובה בפנייה {id} ({subject})', 'ticket_reply.footnote': '', 'reset.button': 'לחצו כאן', 'nope.x': 'y',
    'test.body': 'אם קיבלת את ההודעה הזו – שליחת המיילים מהמערכת עובדת. 🎉',
  } });
  check('mail templates: save keeps only known, changed fields', r.status === 200
    && JSON.stringify(Object.keys(r.data.text).sort()) === JSON.stringify(['reset.button', 'ticket_reply.footnote', 'ticket_reply.subject']), r.data);
  r = await admin.post('/api/admin/mail/preview', { template: 'reset' });
  check('mail preview: saved text used', r.status === 200 && r.data.html.includes('לחצו כאן') && r.data.html.includes('משפחת כהן'), r.data);
  r = await admin.post('/api/admin/mail/preview', { template: 'reset', text: { 'reset.button': 'טיוטה' } });
  check('mail preview: draft text used', r.data.html.includes('טיוטה') && !r.data.html.includes('לחצו כאן'), r.data.subject);
  check('mail preview: unknown template → 400', (await admin.post('/api/admin/mail/preview', { template: 'zzz' })).status === 400);
  check('mail templates are admin-only', (await A2.get('/api/admin/mail/templates')).status === 403);
  const t = (await A2.post('/api/tickets', { topic: 'general', subject: 'בדיקת נוסח', body: 'שלום' })).data;
  await admin.post(`/api/admin/tickets/${t.ticket ? t.ticket.id : t.id}/reply`, { body: 'תשובה' });
  await sleep(200);
  check('ticket reply mail uses the edited subject', mailsTo('a2@test.local').some((l) => l.includes('subject=תשובה בפנייה')),
    mailsTo('a2@test.local'));
  await admin.api('PUT', '/api/admin/mail/templates', { text: {} });
  check('mail templates reset', JSON.stringify((await admin.get('/api/admin/mail/templates')).data.text) === '{}');

  // ---------- ראש המייל: טקסט או לוגו מתמונה ----------
  r = await admin.api('PUT', '/api/admin/mail/header', { mode: 'image', size: 60, bg: 'light' });
  check('mail header: image mode before any logo upload → 400', r.status === 400, r.data);
  // PNG אמיתי בגודל 32×32 (שקוף), כדי לעבור את בדיקת המידות
  const zlib = require('node:zlib');
  const crc = (b) => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xEDB88320 & -(c & 1)); } return ~c >>> 0; };
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(32, 0); ihdr.writeUInt32BE(32, 4); ihdr[8] = 8; ihdr[9] = 6;
  const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(Buffer.alloc(32 * (1 + 32 * 4)))), chunk('IEND', Buffer.alloc(0))]);
  const upload = async (buf, name) => {
    const fd = new FormData();
    fd.append('logo', new Blob([buf]), name);
    const res = await fetch(BASE + '/api/admin/mail/logo', { method: 'POST', headers: { cookie: admin.cookie }, body: fd });
    return { status: res.status, data: await res.json() };
  };
  r = await upload(Buffer.from('not an image'), 'x.png');
  check('mail logo: non-image refused', r.status === 400, r.data);
  r = await upload(png, 'logo.png');
  await admin.api('PUT', '/api/admin/mail/header', { mode: 'image', size: 60, bg: 'light' });
  check('mail logo: PNG uploaded', r.status === 200 && /^mail-logo-[a-f0-9]+\.png$/.test(r.data.file || ''), r.data);
  const logoRes = await fetch(`${BASE}/brand-assets/${r.data.file}`);
  check('mail logo: served publicly', logoRes.ok && (await logoRes.arrayBuffer()).byteLength === png.length);
  r = await admin.post('/api/admin/mail/preview', { template: 'test' });
  check('mail preview: uses the uploaded logo', r.status === 200 && r.data.html.includes('/brand-assets/mail-logo-'), r.data.html && r.data.html.slice(0, 300));
  await admin.api('PUT', '/api/admin/mail/header', { mode: 'text' });
  r = await admin.post('/api/admin/mail/preview', { template: 'test' });
  check('mail preview: back to text header', !r.data.html.includes('/brand-assets/mail-logo-'));

  // ---------- מסמכים משפטיים ----------
  r = await fetch(BASE + '/api/public/legal/terms').then((x) => x.json());
  check('legal: public default terms, draft, vars filled', r.title === 'תנאי שימוש' && r.draft === true
    && r.intro.includes('7בום') && !/\{operator\}/.test(JSON.stringify(r)), r.intro);
  check('legal: unknown doc → 404', (await fetch(BASE + '/api/public/legal/zzz')).status === 404);
  check('legal: admin-only', (await A2.api('PUT', '/api/admin/legal', { draft: false })).status === 403);
  r = await admin.get('/api/admin/legal');
  const terms = r.data.docs.terms;
  r = await admin.api('PUT', '/api/admin/legal', {
    draft: false,
    vars: { operator: 'משפחת כהן בע"מ', city: 'ירושלים' },
    docs: { terms: { ...terms, sections: [...terms.sections, { h: 'סעיף חדש', p: 'שורה ראשונה\nשורה שנייה' }] } },
  });
  check('legal: saved, terms custom, dates set', r.status === 200 && r.data.docs.terms.custom && r.data.docs.terms.updated
    && !r.data.docs.privacy.custom && r.data.draft === false, r.data.docs && r.data.docs.terms);
  r = await fetch(BASE + '/api/public/legal/terms').then((x) => x.json());
  check('legal: public shows edits and vars', r.draft === false && r.intro.includes('משפחת כהן') && r.sections.at(-1).h === 'סעיף חדש'
    && r.sections.at(-1).p.length === 2 && JSON.stringify(r).includes('ירושלים') && /^\d\d\/\d\d\/\d{4}$/.test(r.updated), r);
  await admin.api('PUT', '/api/admin/legal', { docs: { terms: null }, vars: { operator: '', city: '' }, draft: true });
  r = (await admin.get('/api/admin/legal')).data;
  check('legal: reset to defaults', !r.docs.terms.custom && r.vars.operator === require('../shared/legal-content.json').vars.operator.text && r.draft === true, r.vars);

  // ---------- כרטיס לקוח: תשלום לכל משחק ופניות ----------
  const accs = (await admin.get('/api/admin/accounts?q=a2%40test.local')).data;
  r = await admin.get(`/api/admin/accounts/${accs[0].id}`);
  check('customer detail: game_pay map and tickets', r.status === 200 && typeof r.data.game_pay === 'object'
    && Array.isArray(r.data.tickets) && r.data.tickets.some((x) => x.subject === 'בדיקת נוסח'), Object.keys(r.data));
  r = await admin.get('/api/admin/audit?limit=50');
  check('audit: legal update logged', r.data.items.some((x) => x.action === 'legal_update'));

  // ---------- מיילים ----------
  r = await admin.get('/api/admin/mail');
  check('mail status: not configured in tests', r.status === 200 && r.data.configured === false, r.data);
  r = await admin.post('/api/admin/mail/test');
  check('mail test without keys → 400 with explanation', r.status === 400 && /BREVO_API_KEY/.test(r.data.error), r.data);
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
    console.log(`\n${results.length - failed.length}/${results.length} admin-tools checks passed`);
    await sleep(300);
    try { fs.rmSync(TMP, { recursive: true, force: true }); } catch { /* קובץ נעול */ }
    process.exit(failed.length ? 1 : 0);
  }
})();
