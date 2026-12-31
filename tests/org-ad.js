// הפרסומת למוסדות, המאמר שלה, וטעינת סוף היומן בלבד בהפעלה. מסד זמני ופורט 3988
// הפעלה: node tests/org-ad.js
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const PORT = 3988;
const BASE = `http://127.0.0.1:${PORT}`;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'trivia-org-'));
const env = { ...process.env, PORT: String(PORT), PASSWORD_POLICY: 'test', DB_FILE: path.join(TMP, 't.db'), ADMIN_PASSWORD: 'pw', ADMIN_EMAIL: 'boss@test.local', SESSION_SECRET: 's', YEMOT_TOKEN: 'tok', YEMOT_QUIET: '1', PUBLIC_URL: BASE, BREVO_API_KEY: '', NODE_ENV: 'test' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0; let total = 0;
const check = (name, ok, d) => { total++; if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `  →  ${JSON.stringify(d)}`}`); };
let server; let cookie = '';
async function up() {
  server = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..'), env, stdio: ['ignore', 'ignore', 'inherit'] });
  for (let i = 0; i < 100; i++) { try { if ((await fetch(`${BASE}/api/health`)).ok) return; } catch { /* עולה */ } await sleep(100); }
}
const down = () => new Promise((r) => { server.once('exit', r); server.kill(); });
const api = async (method, url, body) => {
  const r = await fetch(BASE + url, { method, headers: { cookie, 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
  const set = r.headers.getSetCookie(); if (set.length) cookie = set.map((c) => c.split(';')[0]).join('; ');
  return r.json();
};
const target = async () => (await api('GET', '/api/public/landing')).org_to;
const ARTICLE = '/blog/trivia-for-schools';

(async () => {
  try {
    await up();
    await api('POST', '/api/login', { password: 'pw' });
    const html = await (await fetch(BASE + ARTICLE)).text();
    check('המאמר מפורסם, עם התוכן בתוך הדף', /<h2[^>]*>איך מחלקים לקבוצות/.test(html) && /FAQPage/.test(html));
    check('המאמר במפת האתר', (await (await fetch(`${BASE}/sitemap.xml`)).text()).includes(ARTICLE));
    check('תמונת השער קיימת', fs.existsSync(path.join(__dirname, '..', 'client', 'public', 'blog-covers', 'trivia-for-schools.jpg')));
    check('הפרסומת מובילה למאמר', await target() === ARTICLE, await target());

    await api('PUT', '/api/admin/landing', { sections: { org: false }, text: { 'org.ad.title': 'כותרת אחרת', 'org.ad.to': 'https://evil.test', 'org.ad.image': 'stars' } });
    const saved = (await api('GET', '/api/public/landing')).content;
    check('הסתרה, טקסט ותמונה נשמרים', saved.sections.org === false && saved.text['org.ad.title'] === 'כותרת אחרת' && saved.text['org.ad.image'] === 'stars', saved);
    check('כתובת שלא ברשימה לא נשמרת', saved.text['org.ad.to'] === undefined, saved);

    await api('PUT', '/api/admin/landing', { text: { 'faq.6.a': 'כתבו לנו [כאן](/contact?topic=org) <b>' } });
    const faq = await (await fetch(`${BASE}/faq`)).text();
    check('קישור בתשובה נפוצה, בלי HTML גולמי ובלי הסימון בנתונים המובנים', faq.includes('<a href="/contact?topic=org">כאן</a> &lt;b&gt;') && !faq.includes('"text":"כתבו לנו ['), faq.slice(0, 200));

    const post = (await api('GET', '/api/admin/blog')).posts.find((p) => p.slug === 'trivia-for-schools');
    await api('PUT', `/api/admin/blog/${post.id}/status`, { status: 'draft' });
    check('מאמר בטיוטה: הפרסומת מובילה לצור קשר', await target() === '/contact?topic=org', await target());
    await api('DELETE', `/api/admin/blog/${post.id}`);

    // יומן ענק: השרת עולה מהר, טוען רק את הסוף, ולא מחזיר מאמר שנמחק
    await down();
    const dir = path.join(TMP, 'yemot-log');
    const file = path.join(dir, `${require('../tz').localDate()}.jsonl`);
    const line = `${JSON.stringify({ t: 1, call: 'c', game: 1, reply: 'ממתינים'.repeat(30) })}\n`;
    fs.writeFileSync(file, line.repeat(Math.ceil((260 * 1048576) / Buffer.byteLength(line))));
    const t0 = Date.now();
    await up();
    const mb = Number(fs.readFileSync(`/proc/${server.pid}/status`, 'utf8').match(/VmHWM:\s+(\d+)/)[1]) / 1024;
    check('עלייה עם יומן של 260 מ"ב: מהר ובלי לתפוס זיכרון', Date.now() - t0 < 5000 && mb < 300, { ms: Date.now() - t0, mb });
    check('מאמר שנמחק לא חוזר', !(await api('GET', '/api/admin/blog')).posts.some((p) => p.slug === 'trivia-for-schools'));
  } finally { server.kill(); await sleep(300); fs.rmSync(TMP, { recursive: true, force: true }); }
  console.log(`\n${total - failed}/${total} org-ad checks passed`);
  process.exit(failed ? 1 : 0);
})();
