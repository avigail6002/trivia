// בדיקת דף הנחיתה: המתג "להציג את החבילות בדף הנחיתה" (בלי קשר לניסיון החינמי), והצגה/צבע של כרטיסי "למה 7-בום".
// מסד זמני ופורט 3984 – לא נוגע במסד האמיתי.
// הפעלה: node tests/landing-pricing.js
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const PORT = 3984;
const BASE = `http://127.0.0.1:${PORT}`;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'trivia-landing-'));
const ENV = {
  ...process.env, PORT: String(PORT), PASSWORD_POLICY: 'test', QUESTION_FLOW: 'off', DB_FILE: path.join(TMP, 't.db'), ADMIN_PASSWORD: 'pw', ADMIN_EMAIL: 'boss@test.local',
  SESSION_SECRET: 's', YEMOT_TOKEN: 'tok', YEMOT_QUIET: '1', PUBLIC_URL: 'http://app.test', BREVO_API_KEY: '', NODE_ENV: 'test',
  PAYMENT_PROVIDER: 'mock',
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

const LANDING = require('../shared/landing-content.json');

async function run() {
  const admin = new Client();
  const anon = new Client();
  await admin.api('POST', '/api/login', { password: 'pw' });
  const pub = async () => (await anon.get('/api/public/landing')).data;

  // ---------- החבילות בדף הנחיתה ----------
  let d = await pub();
  check('default: packages hidden on landing (trial off)', d.show_pricing === false && d.trial_players === 0, d);

  let r = await admin.api('PUT', '/api/admin/landing', { sections: { pricing: true } });
  check('admin shows packages → stored as sections.pricing = true', r.status === 200 && r.data.sections.pricing === true, r.data);
  d = await pub();
  check('packages shown although trial is off', d.show_pricing === true && d.content.sections.pricing === true && d.trial_players === 0, d);

  await admin.api('PUT', '/api/admin/settings', { trial_enabled: true });
  d = await pub();
  check('trial on + packages shown → trial_players for the trial card', d.show_pricing === true && d.trial_players === 5, d);

  r = await admin.api('PUT', '/api/admin/landing', { sections: { pricing: false } });
  check('hiding packages = default → nothing stored', r.status === 200 && r.data.sections.pricing === undefined, r.data);
  d = await pub();
  check('packages hidden although trial is on', d.show_pricing === false && d.trial_players === 5, d);
  await admin.api('PUT', '/api/admin/settings', { trial_enabled: false });

  // ---------- כרטיסי "למה 7-בום": הצגה וצבע ----------
  const features = LANDING.sections.find((s) => s.id === 'features').blocks.filter((b) => b.tone);
  const tones = LANDING.tones.map((t) => t.id);
  check('every feature card has a default tone from the palette', features.length >= 3 && features.every((b) => tones.includes(b.tone)), features);
  const [f1, f2, f3] = features;
  const otherTone = tones.find((t) => t !== f1.tone);
  r = await admin.api('PUT', '/api/admin/landing', {
    blocks: { [f2.key]: false, [f3.key]: false },
    tones: { [f1.key]: otherTone, [f2.key]: f2.tone, [f3.key]: 'pink', 'hero.title': 'cold', nope: 'hot' },
  });
  check('feature visibility saved', r.status === 200 && r.data.blocks[f2.key] === false && r.data.blocks[f3.key] === false, r.data);
  check('tones: only known toned blocks, palette colors, differing from default',
    JSON.stringify(r.data.tones) === JSON.stringify({ [f1.key]: otherTone }), r.data);
  d = await pub();
  check('public landing returns feature visibility and tones',
    d.content.blocks[f2.key] === false && d.content.blocks[f3.key] === false && d.content.tones[f1.key] === otherTone, d.content);
  check('tones editing is admin-only', (await anon.api('PUT', '/api/admin/landing', { tones: { [f1.key]: 'cold' } })).status !== 200);

  await admin.api('PUT', '/api/admin/landing', {});
  d = await pub();
  check('reset → empty overrides, packages hidden', JSON.stringify(d.content) === '{"sections":{},"blocks":{},"text":{},"tones":{}}' && d.show_pricing === false, d);
}

(async () => {
  try {
    await startServer();
    await run();
  } catch (e) {
    console.error(e);
    results.push({ name: 'crash', ok: false });
  } finally {
    if (child) child.kill();
    await sleep(300);
    try { fs.rmSync(TMP, { recursive: true, force: true }); } catch { /* קובץ נעול */ }
  }
  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} passed`);
  if (failed.length) { console.log(child?.log?.slice(-2000) || ''); process.exit(1); }
})();
