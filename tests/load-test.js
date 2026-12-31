// בדיקת העומס שבאזור הניהול: הרשאות, הגנות, ריצה שלמה (100 שיחות), וניקוי. מסד זמני ופורט 4002
// הפעלה: node tests/load-test.js
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { DatabaseSync } = require('node:sqlite');

const PORT = 4002;
const BASE = `http://127.0.0.1:${PORT}`;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'trivia-loadui-'));
const env = { ...process.env, PORT: String(PORT), PASSWORD_POLICY: 'test', DB_FILE: path.join(TMP, 't.db'), ADMIN_PASSWORD: 'pw', ADMIN_EMAIL: 'boss@test.local', SESSION_SECRET: 's', YEMOT_TOKEN: 'tok', YEMOT_QUIET: '1', PUBLIC_URL: BASE, BREVO_API_KEY: '', NODE_ENV: 'test' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0; let total = 0;
const check = (name, ok, d) => { total++; if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `  →  ${JSON.stringify(d)}`}`); };
const client = () => { let cookie = ''; return async (method, url, body) => {
  const r = await fetch(BASE + url, { method, headers: { cookie, 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
  const set = r.headers.getSetCookie(); if (set.length) cookie = set.map((c) => c.split(';')[0]).join('; ');
  return { status: r.status, data: await r.json() };
}; };
const URL = '/api/admin/load-test';
const leftovers = () => fs.readdirSync(TMP).filter((f) => f.startsWith('load-test-'));

(async () => {
  const server = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..'), env, stdio: ['ignore', 'ignore', 'inherit'] });
  try {
    for (let i = 0; i < 100; i++) { try { if ((await fetch(`${BASE}/api/health`)).ok) break; } catch { /* עולה */ } await sleep(200); }
    const boss = client(); const guest = client(); const user = client();
    await boss('POST', '/api/login', { password: 'pw' });
    await user('POST', '/api/signup', { email: 'u@test.local', name: 'משתמש', password: 'password1', terms: true });
    check('אורח לא מפעיל בדיקה', (await guest('POST', URL, { calls: 100 })).status === 401);
    const byUser = await user('POST', URL, { calls: 100 });
    check('לקוח לא מפעיל בדיקה', [401, 403].includes(byUser.status), byUser);
    check('מספר שיחות לא מוכר נדחה', (await boss('POST', URL, { calls: 5000 })).status === 400);

    const start = await boss('POST', URL, { calls: 100 });
    check('הבדיקה מתחילה', start.status === 200 && start.data.running?.calls === 100, start);
    check('בדיקה שנייה במקביל נדחית', (await boss('POST', URL, { calls: 100 })).status === 409);
    let s;
    for (let i = 0; i < 130; i++) { await sleep(1000); s = (await boss('GET', URL)).data; if (!s.running) break; }
    check('הסתיימה בהצלחה', s.last?.ok === true && !s.failed, s);
    check('כל ההקשות נקלטו', s.last?.answers === 600 && s.last?.wrong === 0, s.last);
    check('התיקייה הזמנית נמחקה', !leftovers().length, leftovers());
    const db = new DatabaseSync(path.join(TMP, 't.db'), { readOnly: true });
    check('שום שחקן, משחק או מוסד לא נכנס למסד האמיתי', ['players', 'games', 'institutions'].every((t) => db.prepare(`SELECT COUNT(*) n FROM ${t}`).get().n === 0));
    db.close();

    await boss('POST', URL, { calls: 100 });
    await sleep(3000);
    await fetch(`${BASE}/yemot?ApiCallId=real&ApiPhone=0521111111&token=tok`);
    await sleep(2500);
    s = (await boss('GET', URL)).data;
    check('שיחה אמיתית עוצרת את הבדיקה', !s.running && /התקשר/.test(s.failed), s);
    check('גם אז הכול נמחק', !leftovers().length, leftovers());
    const again = await boss('POST', URL, { calls: 100 });
    check('לא מתחילה כשיש טלפון על הקו', again.status === 409, again);
  } finally { server.kill(); await sleep(400); fs.rmSync(TMP, { recursive: true, force: true }); }
  console.log(`\n${total - failed}/${total} load-test checks passed`);
  process.exit(failed ? 1 : 0);
})();
