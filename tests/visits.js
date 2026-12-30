// בדיקת מונה הכניסות לאתר (services/visits.js) – מסד זמני ופורט 3969
// הפעלה: node tests/visits.js
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const PORT = 3969;
const BASE = `http://127.0.0.1:${PORT}`;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'trivia-visits-'));
const DB = path.join(TMP, 't.db');
const PW = 'admin-pass-for-tests-only-123';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140.0 Safari/537.36';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const check = (name, ok, d) => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  →  ' + JSON.stringify(d)}`); };

(async () => {
  const child = spawn(process.execPath, ['server.js'], { cwd: ROOT, stdio: 'ignore', env: { ...process.env, PORT: String(PORT), DB_FILE: DB, ADMIN_PASSWORD: PW, ADMIN_EMAIL: 'boss@test.local', SESSION_SECRET: 's', NODE_ENV: 'test', BREVO_API_KEY: '', SITE_MODE: '' } });
  try {
    for (let i = 0; i < 50; i++) { try { if ((await fetch(BASE + '/api/health')).ok) break; } catch { /* עולה */ } await sleep(200); }
    if (!fs.existsSync(path.join(ROOT, 'client', 'dist', 'index.html'))) { console.log('SKIP  האתר לא בנוי (npm run build)'); return; }
    const go = (u, h = {}) => fetch(BASE + u, { headers: { 'user-agent': UA, ...h } });
    await go('/', { referer: 'https://www.google.com/' });
    await go('/faq', { referer: `${BASE}/` });                       // מעבר בתוך האתר
    await go('/faq');                                                // אותו מבקר, כניסה נוספת
    await go('/blog?utm_source=Newsletter', { 'user-agent': `${UA} B` });
    await go('/', { 'user-agent': 'Mozilla/5.0 (compatible; Googlebot/2.1)' });
    await go('/games');                                              // אזור פרטי
    await go('/no-such-page');
    let r = await fetch(BASE + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: PW }) });
    const cookie = r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
    await go('/', { cookie, 'user-agent': `${UA} admin` });
    r = await (await fetch(BASE + '/api/admin/visits?days=7', { headers: { cookie } })).json();
    check('2 visitors, 3 entries (no bots, admin, private pages, 404 or internal moves)', r.today.visitors === 2 && r.today.views === 3, r.today);
    const s = Object.fromEntries(r.sources.map((x) => [x.name, x.views]));
    check('sources: Google, newsletter, direct', s.Google === 1 && s.newsletter === 1 && s['ישיר'] === 1, r.sources);
    check('pages', r.pages.map((p) => p.name).sort().join() === '/,/blog,/faq', r.pages);
    check('7 days in the chart, today last', r.series.length === 7 && r.series[6].visitors === 2, r.series);
    check('closed to visitors', (await go('/api/admin/visits')).status === 401);
    // רשימת הכניסות
    const post = (u, body, h = {}) => fetch(BASE + u, { method: 'POST', headers: { 'content-type': 'application/json', 'user-agent': UA, ...h }, body: JSON.stringify(body) });
    const listOf = async (q = '') => (await fetch(`${BASE}/api/admin/visits/list?${q}`, { headers: { cookie } })).json();
    let l = await listOf();
    check('list: 3 rows, newest first, device and browser', l.total === 3 && l.items[0].path === '/blog' && l.items.every((x) => x.device === 'computer' && x.browser === 'Chrome' && !x.email && !x.mine), l);
    r = await post('/api/admin/visits/mine', { on: true }, { cookie });
    const mineCookie = r.headers.getSetCookie().find((c) => c.startsWith('vs_mine=')) || '';
    check('my device cookie is httpOnly', /vs_mine=1;/.test(mineCookie) && /HttpOnly/i.test(mineCookie), mineCookie);
    await go('/', { cookie: mineCookie.split(';')[0], 'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) Version/19.0 Mobile/15E148 Safari/604.1' });
    l = await listOf();
    check('my device: marked in the list', l.total === 4 && l.items[0].mine && l.items[0].device === 'phone' && l.items[0].browser === 'Safari', l.items[0]);
    check('my device: not in the totals, and can be hidden', (await (await fetch(BASE + '/api/admin/visits?days=7', { headers: { cookie } })).json()).today.views === 3 && (await listOf('who=!mine')).total === 3);
    const { DatabaseSync: Rw } = require('node:sqlite');
    const w = new Rw(DB); w.function('il_now', () => '2026-01-01 00:00:00'); w.exec('PRAGMA busy_timeout = 3000');
    const acc = w.prepare("INSERT INTO accounts (email, name, role, pass_hash) VALUES ('guest@test.local', 'אורח', 'owner', '')").run().lastInsertRowid;
    w.prepare("INSERT INTO visit_log (at, path, source, account_id) VALUES (datetime('now'), '/', 'ישיר', ?), (datetime('now', '-40 days'), '/old', 'ישיר', NULL)").run(acc);
    w.close();
    l = await listOf('who=account');
    check('a signed-in visitor shows an email', l.total === 1 && l.items[0].email === 'guest@test.local', l);
    check('older than 30 days is not shown', !(await listOf()).items.some((x) => x.path === '/old'));
    check('search and filters', (await listOf('q=blog')).total === 1 && (await listOf('q=' + encodeURIComponent('שאלות נפוצות'))).total === 1 && (await listOf('device=phone')).total === 1 && (await listOf('who=guest')).total === 3 && (await listOf('from=2000-01-01&to=2000-01-02')).total === 0);
    const det = await (await fetch(BASE + '/api/admin/visits?days=90', { headers: { cookie } })).json();
    check('hours and countries, without my device', det.hours.length === 24 && det.hours.reduce((a, b) => a + b, 0) === det.countries.reduce((a, c) => a + c.views, 0) && det.detail_days === 30, det);
    const { countryOf } = require('../services/geo');
    check('country by address', countryOf('8.8.8.8') === 'US' && countryOf('147.237.76.106') === 'IL' && countryOf('::ffff:147.237.76.106') === 'IL' && countryOf('2001:4860:4860::8888') === 'US' && countryOf('127.0.0.1') === '' && countryOf('') === '' && countryOf('x') === '',
      ['8.8.8.8', '147.237.76.106', '2001:4860:4860::8888', '127.0.0.1'].map(countryOf));
    check('paging', (await listOf('limit=2')).items.length === 2 && (await listOf('limit=2')).more === true);
    check('list closed to visitors', (await go('/api/admin/visits/list')).status === 401 && (await post('/api/admin/visits/mine', { on: true })).status === 401);
    const { DatabaseSync } = require('node:sqlite');
    const conn = new DatabaseSync(DB, { readOnly: true });
    const seen = conn.prepare('SELECT * FROM visit_seen').all();
    check('no address or browser is stored', seen.length === 2 && seen.every((x) => /^[a-f0-9]{24}$/.test(x.hash)), seen);
    check('the list has no address column', !conn.prepare('PRAGMA table_info(visit_log)').all().some((c) => /ip|agent/i.test(c.name)));
    conn.close();
  } finally {
    child.kill();
    await sleep(300);
    try { fs.rmSync(TMP, { recursive: true, force: true }); } catch { /* קובץ נעול */ }
  }
  process.exit(failed ? 1 : 0);
})();
