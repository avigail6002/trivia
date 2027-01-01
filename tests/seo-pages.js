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
    const robots = res.headers.get('x-robots-tag');
    try { return { status: res.status, type: res.headers.get('content-type'), robots, data: JSON.parse(text) }; } catch { return { status: res.status, type: res.headers.get('content-type'), robots, data: text }; }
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
const BLOG = { articles: [require('../shared/org-article.json'), ...require('../shared/blog-articles.json').articles] };
const BLOG_URLS = ['http://app.test/blog', ...BLOG.articles.map((a) => `http://app.test/blog/${a.slug}`)];
const sameSet = (a, b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());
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
  check('separate pages defined', JSON.stringify(pages) === JSON.stringify(['/how-it-works', '/boom', '/ready-games', '/institutions', '/pricing', '/faq', '/contact']), pages);
  check('every page has a title + description block', LANDING.sections.filter((s) => s.page).every((s) => def(`meta.${s.id}`, 'title') && def(`meta.${s.id}`, 'description')));

  // ---------- מפת האתר ו-robots ----------
  let r = await anon.get('/sitemap.xml');
  check('sitemap is xml', r.status === 200 && /xml/.test(r.type), r);
  check('sitemap: home + shown pages + blog, pricing hidden by default (PUBLIC_URL without trailing slash)',
    sameSet(locs(r.data), ['http://app.test/', 'http://app.test/how-it-works', 'http://app.test/boom', 'http://app.test/institutions', 'http://app.test/faq', 'http://app.test/contact', ...BLOG_URLS, 'http://app.test/terms', 'http://app.test/privacy', 'http://app.test/accessibility']), locs(r.data));
  check('sitemap: blog articles have lastmod', /<loc>http:\/\/app\.test\/blog\/[^<]+<\/loc><lastmod>\d{4}-\d\d-\d\d<\/lastmod>/.test(r.data), r.data);

  r = await anon.get('/llms.txt');
  check('llms.txt lists the blog articles', r.status === 200 && /text\/plain/.test(r.type) && BLOG.articles.every((a) => r.data.includes(`http://app.test/blog/${a.slug}`)), r.data);
  r = await anon.get('/blog/rss.xml');
  check('blog rss feed', r.status === 200 && /rss/.test(r.type) && (String(r.data).match(/<item>/g) || []).length === BLOG.articles.length, r.data);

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
  check('robots: sitemap line, private api blocked, public api open',
    r.status === 200 && /text\/plain/.test(r.type) && r.data.includes('Sitemap: http://app.test/sitemap.xml')
    && /Disallow: \/api\//.test(r.data) && /Allow: \/api\/public\//.test(r.data), r.data);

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
  check('boot data for /terms has landing (menu) + the document itself, no products', r.data.landing && r.data['legal:terms']?.sections.length > 0 && !r.data['legal:privacy'] && !r.data.products, Object.keys(r.data || {}));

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
  check('faq: og:image on the site address', faq.includes('<meta property="og:image" content="http://app.test/og.jpg">'));
  const ld = JSON.parse(tag(faq, /<script type="application\/ld\+json">([\s\S]*?)<\/script>/) || 'null');
  check('faq: FAQPage structured data with the shown questions',
    ld?.['@type'] === 'FAQPage' && ld.mainEntity.length === SHOWN_FAQ.length && ld.mainEntity[0].name === def(SHOWN_FAQ[0], 'q')
    && ld.mainEntity.every((m) => m.name && m.acceptedAnswer?.text) && !JSON.stringify(ld).includes('{trial}'), ld);
  check('only one title / description / canonical', (faq.match(/<title>/g) || []).length === 1 && (faq.match(/name="description"/g) || []).length === 1 && (faq.match(/rel="canonical"/g) || []).length === 1);

  r = await anon.get('/');
  check('home: home title + canonical /', tag(r.data, /<title>([^<]*)<\/title>/) === def('meta', 'title') && r.data.includes('<link rel="canonical" href="http://app.test/">'), tag(r.data, /<title>([^<]*)<\/title>/));
  const homeLd = JSON.parse(tag(r.data, /<script type="application\/ld\+json">([\s\S]*?)<\/script>/) || 'null');
  check('home: Organization + WebSite structured data, no FAQ', homeLd?.['@graph']?.some((n) => n['@type'] === 'Organization') && !r.data.includes('FAQPage'), homeLd);

  // ---------- הבלוג ----------
  const art = BLOG.articles[1];
  r = await anon.get(`/blog/${art.slug}`);
  check('blog article: own title + canonical + og:type article', tag(r.data, /<title>([^<]*)<\/title>/) === art.metaTitle
    && r.data.includes(`<link rel="canonical" href="http://app.test/blog/${art.slug}">`) && r.data.includes('<meta property="og:type" content="article">'), tag(r.data, /<title>([^<]*)<\/title>/));
  const artLd = JSON.parse(tag(r.data, /<script type="application\/ld\+json">([\s\S]*?)<\/script>/) || 'null');
  const types = (artLd?.['@graph'] || []).map((n) => n['@type']);
  check('blog article: BlogPosting + BreadcrumbList + FAQPage', ['BlogPosting', 'BreadcrumbList', 'FAQPage'].every((t) => types.includes(t)), types);
  check('blog article: content pre-rendered in #root (for crawlers without JS)', r.data.includes(`<h1 class="ln-h1 ln-blog-title">${art.title}</h1>`) && r.data.includes(art.sections[0].h), r.data.slice(0, 300));
  r = await anon.get('/blog');
  check('blog index: lists all articles', r.status === 200 && BLOG.articles.every((a) => r.data.includes(`href="/blog/${a.slug}"`)));
  // ---------- תוכן הדפים בתוך ה-HTML (לסורקים בלי JavaScript), 404 ו-noindex ----------
  r = await anon.get('/');
  check('home: hero h1 + features + blog links pre-rendered', r.data.includes(`<h1 class="ln-h1">${def('hero.title', 'text')}</h1>`) && r.data.includes('href="/blog/'), r.data.slice(0, 300));
  r = await anon.get('/faq');
  check('faq: questions and answers pre-rendered', r.data.includes(def(SHOWN_FAQ[0], 'q')) && r.data.includes('<h1 class="ln-h2 ln-page-title">'));
  r = await anon.get('/no-such-page');
  check('unknown page: 404 + X-Robots-Tag noindex', r.status === 404 && /noindex/.test(r.headers?.['x-robots-tag'] || r.robots || ''), r.status);
  check('unknown page: its own title, not the home page', tag(r.data, /<title>([^<]*)<\/title>/) === 'הדף לא נמצא | 7-בום');
  r = await anon.get('/admin/games');
  check('admin: X-Robots-Tag noindex, nofollow', r.status === 200 && r.robots === 'noindex, nofollow', r.robots);
  // כל דפי האזור האישי והניהול – noindex, ולא חסומים ב-robots.txt (אחרת גוגל לא רואה את ה-noindex)
  const priv = ['/games', '/games/5/edit', '/questions', '/ideas', '/players', '/host/3', '/guide', '/account', '/account?request=5', '/tickets', '/tickets/new', '/admin', '/admin/customers', '/screen/5', '/billing/mock/1', '/reset/abc', '/dev/phone'];
  const bad = [];
  for (const u of priv) { r = await anon.get(u); if (r.status !== 200 || r.robots !== 'noindex, nofollow') bad.push([u, r.status, r.robots]); }
  check('private pages: all noindex, nofollow', !bad.length, bad);
  r = await anon.get('/robots.txt');
  check('robots does not hide the noindex pages', !/Disallow: \/(admin|account|games|screen)/.test(r.data), r.data);
  r = await anon.get('/sitemap.xml');
  check('sitemap: public pages only', !priv.some((u) => r.data.includes(`app.test${u}<`)) && !/admin|login|signup/.test(r.data), r.data);
  // כתובות ישנות → חדשות (301, כולל הפרמטרים)
  const moved = { '/admin/account?request=5': '/account?request=5', '/admin/contact/12': '/tickets/12', '/admin/contact/new?topic=activate': '/tickets/new?topic=activate', '/admin/manage': '/admin', '/admin/manage/tickets/7': '/admin/tickets/7', '/admin/games/3/edit': '/games/3/edit', '/admin/games/new': '/games/new', '/admin/host/3': '/host/3', '/admin/guide': '/guide', '/admin/questions/': '/questions', '/admin/login': '/login' };
  const wrong = [];
  for (const [from, to] of Object.entries(moved)) {
    const m = await fetch(BASE + from, { redirect: 'manual' });
    if (m.status !== 301 || m.headers.get('location') !== to) wrong.push([from, m.status, m.headers.get('location')]);
  }
  check('old addresses redirect to the new ones', !wrong.length, wrong);
  const stay = await Promise.all(['/admin', '/admin/games', '/admin/ideas/4', '/admin/customers'].map(async (u) => (await fetch(BASE + u, { redirect: 'manual' })).status));
  check('management pages stay under /admin', stay.every((s) => s === 200), stay);
  r = await anon.get('/login');
  check('login: own title, noindex, no canonical', / – 7-בום<\/title>/.test(r.data) && r.data.includes('content="noindex, follow"') && !r.data.includes('rel="canonical"'), tag(r.data, /<title>([^<]*)<\/title>/));
  r = await anon.get('/robots.txt');
  check('robots: explicit AI crawler groups', ['GPTBot', 'ClaudeBot', 'PerplexityBot', 'Google-Extended'].every((b) => r.data.includes(`User-agent: ${b}`)), r.data);

  r = await anon.get('/blog/no-such-article');
  check('missing blog article: 404 + noindex', r.status === 404 && r.data.includes('noindex'), r.status);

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
  check('hidden page (pricing): no page head injected, 404', !r.data.includes('rel="canonical"') && r.status === 404, r.status);
  r = await anon.get('/admin/games');
  check('admin page: index.html head unchanged', !r.data.includes('rel="canonical"') && r.status === 200);
  r = await anon.get('/terms');
  // ---------- עמוד המחירים בלי JavaScript: מה שהמנהלת שמרה, ולא ברירות המחדל ----------
  const all = (await admin.get('/api/admin/products')).data;
  for (const p of all) await admin.api('PUT', `/api/admin/products/${p.id}`, { active: false });
  const big = (await admin.api('POST', '/api/admin/products', { kind: 'event', name: 'ערב <גדול>', description: 'תיאור שלי', max_players: 77, price_agorot: 12345, valid_hours: 72, coupon_only: true })).data;
  await admin.api('POST', '/api/admin/products', { kind: 'event', name: 'ערב קטן', description: '', max_players: 20, price_agorot: 3000, valid_hours: 24 });
  await admin.api('PUT', '/api/admin/landing', { sections: { pricing: true }, text: { 'pricing.title.text': 'כמה זה עולה אצלנו', 'pricing.note.text': 'הערה שכתבתי', 'pricing.cta.players': 'לכל היותר {players} אורחים' } });
  const body = (h) => String(h).slice(String(h).indexOf('<div id="root">')).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  r = await anon.get('/pricing');
  let text = body(r.data);
  check('pricing without JS: names, prices, players, validity – as edited', r.status === 200 && ['כמה זה עולה אצלנו', 'ערב &lt;גדול&gt;', '123.45 ₪ למשך 3 ימים', 'תיאור שלי', 'לכל היותר 77 אורחים', 'ערב קטן', '30 ₪ למשך יממה', 'לכל היותר 20 אורחים', 'הערה שכתבתי'].every((x) => text.includes(x)), text);
  check('…and none of the defaults that were replaced', !text.includes(def('pricing.note', 'text')) && !text.includes('עד 77 משתתפים'), text);
  check('…cheapest first, hidden packages are not there', text.indexOf('ערב קטן') < text.indexOf('ערב &lt;גדול') && all.every((p) => !text.includes(`₪ ${p.name}`) && !r.data.slice(r.data.indexOf('<div id="root">')).includes(`=${p.id}"`)), all.map((p) => p.name));
  const offer = JSON.parse(tag(r.data, /<script type="application\/ld\+json">([\s\S]*?)<\/script>/) || '{}');
  check('…structured data: the same offers', offer['@type'] === 'Service' && offer.offers.map((o) => `${o.name}:${o.price}`).join() === 'ערב קטן:30.00,ערב <גדול>:123.45', offer);
  await admin.api('PUT', `/api/admin/products/${big.id}`, { price_agorot: 9900 });
  text = body((await anon.get('/pricing')).data);
  check('a changed price is there on the next request', text.includes('99 ₪') && !text.includes('123.45'), text);
  r = await anon.get('/llms.txt');
  check('llms.txt: the same prices', r.data.includes('- ערב קטן: 30 ₪ למשך יממה, עד 20 משתתפים') && r.data.includes('99 ₪') && r.data.includes('הערה שכתבתי'), r.data.slice(0, 1500));
  await admin.api('PUT', '/api/admin/landing', { sections: { pricing: false } });
  r = await anon.get('/llms.txt');
  check('prices hidden in the editor → not in llms.txt, page is 404 without them', !r.data.includes('99 ₪') && (await anon.get('/pricing')).status === 404, r.data.slice(0, 900));
  r = await anon.get('/terms');
  check('legal page: its own title', / – 7-בום<\/title>/.test(r.data) && r.data.includes('<link rel="canonical" href="http://app.test/terms">'), tag(r.data, /<title>([^<]*)<\/title>/));
  // קובץ מגרסה קודמת – 404 שלא נשמר, ולא דף HTML (client/src/lazyPage.jsx)
  r = await fetch(`${BASE}/assets/Games-old.js`);
  check('missing asset: plain 404, not cached', r.status === 404 && /text\/plain/.test(r.headers.get('content-type')) && r.headers.get('cache-control') === 'no-store', r.status);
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
