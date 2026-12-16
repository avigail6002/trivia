// בדיקת הפיצול של דף הנחיתה לדפים (קידום בגוגל): מפת האתר, robots.txt, נתוני הפתיחה של כל דף,
// והכותרת / התיאור / הכתובת הקנונית / הנתונים המובנים שהשרת מכניס לתוך ה-HTML של כל דף.
// בדיקות ה-HTML רצות רק כשהאתר בנוי (client/dist) – בלי בנייה הן מדולגות.
// מסד זמני ופורט 3985 – לא נוגע במסד האמיתי.
// הפעלה: node tests/seo-pages.js
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const PORT = 3985;
const BASE = `http://127.0.0.1:${PORT}`;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'trivia-seo-'));
const ENV = {
  ...process.env, PORT: String(PORT), PASSWORD_POLICY: 'test', QUESTION_FLOW: 'off', DB_FILE: path.join(TMP, 't.db'), ADMIN_PASSWORD: 'pw', ADMIN_EMAIL: 'boss@test.local',
  SESSION_SECRET: 's', YEMOT_TOKEN: 'tok', YEMOT_QUIET: '1', PUBLIC_URL: 'http://app.test/', BREVO_API_KEY: '', NODE_ENV: 'test',
  PAYMENT_PROVIDER: 'mock', SITE_MODE: '',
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
    try { return { status: res.status, type: res.headers.get('content-type'), data: JSON.parse(text) }; } catch { return { status: res.status, type: res.headers.get('content-type'), data: text }; }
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
const def = (key, field) => LANDING.sections.flatMap((s) => s.blocks).find((b) => b.key === key).fields[field].text;
// השאלות הנפוצות שמוצגות כברירת מחדל (לא מוסתרות ועם שאלה) – הבדיקה לא תלויה בנוסח שלהן
const SHOWN_FAQ = LANDING.sections.find((s) => s.id === 'faq').blocks.filter((b) => b.fields.q?.text && !b.hidden).map((b) => b.key);
const locs = (xml) => [...String(xml).matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
const tag = (html, re) => (String(html).match(re) || [])[1];

async function run() {
  const admin = new Client();
  const anon = new Client();
  await admin.api('POST', '/api/login', { password: 'pw' });

  // ---------- הדפים ב-landing-content.json ----------
  const pages = LANDING.sections.filter((s) => s.page).map((s) => s.page);
  check('separate pages defined', JSON.stringify(pages) === JSON.stringify(['/how-it-works', '/boom', '/pricing', '/faq', '/contact']), pages);
  check('every page has a title + description block', LANDING.sections.filter((s) => s.page).every((s) => def(`meta.${s.id}`, 'title') && def(`meta.${s.id}`, 'description')));

  // ---------- מפת האתר ו-robots ----------
  let r = await anon.get('/sitemap.xml');
  check('sitemap is xml', r.status === 200 && /xml/.test(r.type), r);
  check('sitemap: home + shown pages, pricing hidden by default (PUBLIC_URL without trailing slash)',
    JSON.stringify(locs(r.data)) === JSON.stringify(['http://app.test/', 'http://app.test/how-it-works', 'http://app.test/boom', 'http://app.test/faq', 'http://app.test/contact']), locs(r.data));

  await admin.api('PUT', '/api/admin/landing', { sections: { pricing: true, faq: false } });
  r = await anon.get('/sitemap.xml');
  check('sitemap follows the editor: pricing shown, faq hidden',
    locs(r.data).includes('http://app.test/pricing') && !locs(r.data).includes('http://app.test/faq'), locs(r.data));

  // דף שכל הפריטים שלו מוסתרים – לא נחשב דף (איך זה עובד בלי שלבים)
  await admin.api('PUT', '/api/admin/landing', { blocks: { 'how.1': false, 'how.2': false, 'how.3': false } });
  r = await anon.get('/sitemap.xml');
  check('a page with no items is not in the sitemap', !locs(r.data).includes('http://app.test/how-it-works'), locs(r.data));
  await admin.api('PUT', '/api/admin/landing', {});

  r = await anon.get('/robots.txt');
  check('robots: sitemap line + admin/api/screen blocked, public api open',
    r.status === 200 && /text\/plain/.test(r.type) && r.data.includes('Sitemap: http://app.test/sitemap.xml')
    && /Disallow: \/admin/.test(r.data) && /Disallow: \/api\//.test(r.data) && /Allow: \/api\/public\//.test(r.data) && /Disallow: \/screen\//.test(r.data), r.data);

  // ---------- נתוני הפתיחה של כל דף ----------
  for (const p of ['/', '/faq', '/boom/']) {
    r = await anon.get(`/api/boot?path=${encodeURIComponent(p)}`);
    check(`boot data for ${p} has landing + products`, r.data.landing && Array.isArray(r.data.products), Object.keys(r.data || {}));
  }
  // דפי הכניסה: תוכן דף הנחיתה בשביל התפריט העליון – בלי המחירים
  for (const p of ['/login', '/signup', '/reset/abc']) {
    r = await anon.get(`/api/boot?path=${encodeURIComponent(p)}`);
    check(`boot data for ${p} has landing (menu) but no products`, r.data.landing && !r.data.products, Object.keys(r.data || {}));
  }
  r = await anon.get('/api/boot?path=/terms');
  check('boot data for /terms has no landing content', !r.data.landing && !r.data.products, Object.keys(r.data || {}));

  // ---------- ה-HTML של כל דף ----------
  r = await anon.get('/faq');
  if (r.status === 404 && /לא נבנה/.test(String(r.data))) {
    console.log('SKIP  HTML checks – the site is not built (npm run build)');
    return;
  }
  const faq = r.data;
  check('faq: own title', tag(faq, /<title>([^<]*)<\/title>/) === def('meta.faq', 'title'), tag(faq, /<title>([^<]*)<\/title>/));
  check('faq: own description', tag(faq, /<meta name="description" content="([^"]*)">/) === def('meta.faq', 'description').replace(/"/g, '&quot;'), tag(faq, /<meta name="description" content="([^"]*)">/));
  check('faq: canonical + og:url', faq.includes('<link rel="canonical" href="http://app.test/faq">') && faq.includes('<meta property="og:url" content="http://app.test/faq">'));
  check('faq: og:image on the site address', faq.includes('<meta property="og:image" content="http://app.test/icon-512.png">'));
  const ld = JSON.parse(tag(faq, /<script type="application\/ld\+json">([\s\S]*?)<\/script>/) || 'null');
  check('faq: FAQPage structured data with the shown questions',
    ld?.['@type'] === 'FAQPage' && ld.mainEntity.length === SHOWN_FAQ.length && ld.mainEntity[0].name === def(SHOWN_FAQ[0], 'q')
    && ld.mainEntity.every((m) => m.name && m.acceptedAnswer?.text) && !JSON.stringify(ld).includes('{trial}'), ld);
  check('only one title / description / canonical', (faq.match(/<title>/g) || []).length === 1 && (faq.match(/name="description"/g) || []).length === 1 && (faq.match(/rel="canonical"/g) || []).length === 1);

  r = await anon.get('/');
  check('home: home title + canonical /', tag(r.data, /<title>([^<]*)<\/title>/) === def('meta', 'title') && r.data.includes('<link rel="canonical" href="http://app.test/">'), tag(r.data, /<title>([^<]*)<\/title>/));
  check('home: no FAQ structured data', !r.data.includes('application/ld+json'));

  r = await anon.get('/how-it-works/');
  check('trailing slash → same canonical', r.data.includes('<link rel="canonical" href="http://app.test/how-it-works">') && tag(r.data, /<title>([^<]*)<\/title>/) === def('meta.how', 'title'));

  // טקסט של המנהלת עם תגיות – לא שובר את ראש הדף; {trial} מתמלא
  await admin.api('PUT', '/api/admin/landing', { text: { 'meta.boom.title': 'בום</title><script>alert(1)</script> $& "x"', 'meta.boom.description': 'עד {trial} משתתפים "<b>"' } });
  r = await anon.get('/boom');
  check('admin text is escaped in the head', tag(r.data, /<title>([^<]*)<\/title>/) === 'בום&lt;/title&gt;&lt;script&gt;alert(1)&lt;/script&gt; $&amp; &quot;x&quot;' && !r.data.includes('<script>alert'), tag(r.data, /<title>([^<]*)<\/title>/));
  check('{trial} filled + quotes escaped in description', r.data.includes('<meta name="description" content="עד 0 משתתפים &quot;&lt;b&gt;&quot;">'));
  await admin.api('PUT', '/api/admin/landing', { text: { 'faq.1.q': 'שאלה </script><script>alert(2)</script>' } });
  r = await anon.get('/faq');
  check('FAQ structured data cannot close its script block', !r.data.includes('<script>alert(2)') && r.data.includes('\\u003c/script'));
  await admin.api('PUT', '/api/admin/landing', {});

  // דף מוסתר / לא ציבורי – בלי כותרת של דף
  r = await anon.get('/pricing');
  check('hidden page (pricing): no page head injected', !r.data.includes('rel="canonical"'));
  r = await anon.get('/admin/games');
  check('admin page: index.html head unchanged', !r.data.includes('rel="canonical"') && r.status === 200);
  r = await anon.get('/terms');
  check('legal page: its own title', / – 7-בום<\/title>/.test(r.data) && r.data.includes('<link rel="canonical" href="http://app.test/terms">'), tag(r.data, /<title>([^<]*)<\/title>/));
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
