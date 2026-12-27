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
    const { DatabaseSync } = require('node:sqlite');
    const conn = new DatabaseSync(DB, { readOnly: true });
    const seen = conn.prepare('SELECT * FROM visit_seen').all();
    check('no address or browser is stored', seen.length === 2 && seen.every((x) => /^[a-f0-9]{24}$/.test(x.hash)), seen);
    conn.close();
  } finally {
    child.kill();
    await sleep(300);
    try { fs.rmSync(TMP, { recursive: true, force: true }); } catch { /* קובץ נעול */ }
  }
  process.exit(failed ? 1 : 0);
})();
