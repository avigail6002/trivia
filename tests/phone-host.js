// הכתובת של Railway עונה רק לימות המשיח ולבדיקת הבריאות. הפעלה: node tests/phone-host.js
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');

const PORT = 4020;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'trivia-ph-'));
Object.assign(process.env, { PORT: String(PORT), PASSWORD_POLICY: 'test', DB_FILE: path.join(TMP, 't.db'), ADMIN_PASSWORD: 'pw', SESSION_SECRET: 's', YEMOT_TOKEN: 'tok', YEMOT_QUIET: '1', BREVO_API_KEY: '' });
require('../server');
const get = (host, url, headers = {}) => new Promise((ok, no) => {
  http.get({ port: PORT, path: url, headers: { host, ...headers } }, (r) => { let d = ''; r.on('data', (x) => { d += x; }); r.on('end', () => ok({ status: r.statusCode, body: d })); }).on('error', no);
});
const RAIL = 'trivia-test.up.railway.app';
(async () => {
  await new Promise((r) => setTimeout(r, 600));
  let bad = 0;
  let n = 0;
  const check = (name, ok, d) => { n += 1; if (!ok) bad += 1; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `  →  ${JSON.stringify(d).slice(0, 200)}`}`); };
  const CALL = '/yemot?token=tok&ApiCallId=c1&ApiPhone=0530000000';
  const a = await get(RAIL, CALL);
  const b = await get('play7boom.com', CALL.replace('c1', 'c2'));
  check('a call is answered at the Railway address', a.status === 200 && /read=/.test(a.body), a);
  check('and at the site address as before', b.status === 200 && a.body === b.body, b);
  check('health', (await get(RAIL, '/api/health')).status === 200);
  for (const u of ['/', '/login', '/api/boot', '/api/public/config', '/yemot/x', '/robots.txt']) check(`closed there: ${u}`, (await get(RAIL, u)).status === 404);
  check('a forged forwarded host does not open it', (await get(RAIL, '/api/boot', { 'x-forwarded-host': 'play7boom.com' })).status === 404);
  check('the site itself is open', (await get('play7boom.com', '/api/boot')).status === 200);
  console.log(`${n - bad}/${n}`);
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
