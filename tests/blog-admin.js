// בדיקת ניהול הבלוג: המאמרים הראשונים נכנסים למסד, יצירה / עריכה / סטטוס / מחיקה, תמונת שער (העלאה, הסרה),
// טיוטה לא מופיעה באתר (וגם לא במפת האתר וב-llms.txt), תצוגה מקדימה רק למנהלת, הפניה מכתובת ישנה, והרשאות.
// מסד זמני ופורט 3986 – לא נוגע במסד האמיתי. הפעלה: node tests/blog-admin.js
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const PORT = 3986;
const BASE = `http://127.0.0.1:${PORT}`;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'trivia-blog-'));
const ENV = {
  ...process.env, PORT: String(PORT), PASSWORD_POLICY: 'test', QUESTION_FLOW: 'off', DB_FILE: path.join(TMP, 't.db'), ADMIN_PASSWORD: 'pw', ADMIN_EMAIL: 'boss@test.local',
  SESSION_SECRET: 's', YEMOT_TOKEN: 'tok', YEMOT_QUIET: '1', PUBLIC_URL: 'http://app.test/', BREVO_API_KEY: '', NODE_ENV: 'test', PAYMENT_PROVIDER: 'mock', SITE_MODE: '',
};
const SEED = require('../shared/blog-articles.json');
const COUNT = SEED.articles.length + 1;   // וגם המאמר למוסדות (services/orgSeed.js)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, c, d) => { results.push({ ok: Boolean(c) }); console.log(`${c ? 'PASS' : 'FAIL'}  ${name}${c ? '' : '  →  ' + JSON.stringify(d).slice(0, 500)}`); };

class Client {
  constructor() { this.cookie = ''; }
  async api(method, url, body, { form } = {}) {
    const opts = { method, headers: { cookie: this.cookie }, redirect: 'manual' };
    if (form) opts.body = form;
    else if (body !== undefined) { opts.body = JSON.stringify(body); opts.headers['content-type'] = 'application/json'; }
    const res = await fetch(BASE + url, opts);
    const set = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
    if (set.length) this.cookie = set.map((c) => c.split(';')[0]).join('; ');
    const text = await res.text();
    let data = text;
    try { data = JSON.parse(text); } catch { /* טקסט */ }
    return { status: res.status, location: res.headers.get('location'), data };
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

// תמונת PNG קטנה בגודל נתון (בלי ספריות): כותרת + IHDR מספיקים ל-imageInfo
function png(w, h) {
  const b = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0);
  b.writeUInt32BE(13, 8); b.write('IHDR', 12, 'latin1'); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20);
  return b;
}
const imageForm = (buf, name = 'cover.png') => { const fd = new FormData(); fd.append('image', new Blob([buf], { type: 'image/png' }), name); return fd; };

const NEW = {
  slug: 'test-post', status: 'draft', title: 'מאמר בדיקה', metaTitle: 'מאמר בדיקה | 7-בום', description: 'תיאור קצר של מאמר הבדיקה', excerpt: 'תקציר',
  keywords: ['בדיקה', 'טריוויה'], summary: 'התשובה הקצרה של המאמר.',
  sections: [{ h: 'פרק ראשון?', blocks: [{ p: 'פסקה עם **הדגשה** ו[קישור](/faq).' }, { ul: ['אחד', 'שתיים'] }, { table: { head: ['א', 'ב'], rows: [['1', '2']] } }] }],
  faq: [{ q: 'שאלה?', a: 'תשובה.' }, { q: 'בלי תשובה', a: '' }],
};

async function run() {
  const admin = new Client();
  const anon = new Client();
  const user = new Client();
  await admin.api('POST', '/api/login', { password: 'pw' });

  // ---------- המאמרים הראשונים ----------
  let r = await admin.get('/api/admin/blog');
  // המאמר לט"ו בשבט נכנס כטיוטה (services/seasonSeed.js) – נבדק ב-ready-games.js
  check('season article waits as a draft', r.data.posts?.filter((p) => p.status === 'draft').map((p) => p.slug).join() === 'tu-bishvat-trivia', r.data.posts?.length);
  r.data.posts = r.data.posts.filter((p) => p.slug !== 'tu-bishvat-trivia');
  check('seeded articles in the admin list, all published with a cover', r.data.posts?.length === COUNT
    && r.data.posts.every((p) => p.status === 'published' && p.image === `/blog-covers/${p.slug}.jpg`), r.data);
  r = await anon.get('/api/public/blog');
  check('public list = the seeded articles', r.data.posts?.length === COUNT && r.data.index?.title === SEED.index.title, r.data);

  // ---------- הרשאות ----------
  r = await anon.get('/api/admin/blog');
  check('admin API closed to visitors', r.status === 401 || r.status === 403, r.status);
  await user.api('POST', '/api/signup', { name: 'לקוח', email: 'u@test.local', password: 'pw123456', accept: true });
  r = await user.api('POST', '/api/admin/blog', NEW);
  check('admin API closed to a regular account', r.status === 401 || r.status === 403, r.status);

  // ---------- יצירה ----------
  r = await admin.api('POST', '/api/admin/blog', { ...NEW, slug: 'Bad Slug!' });
  check('bad slug rejected', r.status === 400, r);
  r = await admin.api('POST', '/api/admin/blog', { ...NEW, slug: SEED.articles[0].slug });
  check('duplicate slug rejected', r.status === 400 && /כבר יש/.test(r.data.error), r);
  r = await admin.api('POST', '/api/admin/blog', { ...NEW, status: 'published', summary: '' });
  check('publishing without the short answer rejected', r.status === 400 && /התשובה הקצרה/.test(r.data.error), r);
  r = await admin.api('POST', '/api/admin/blog', NEW);
  const post = r.data;
  check('draft created', r.status === 200 && post.id && post.status === 'draft' && !post.published, r);
  check('empty FAQ answer dropped, blocks kept, section id generated', post.faq?.length === 1 && post.sections[0].blocks.length === 3 && post.sections[0].id === 's1', post);

  // טיוטה – לא באתר
  r = await anon.get('/api/public/blog/test-post');
  check('draft hidden from the public API', r.status === 404, r.status);
  r = await anon.get('/blog/test-post');
  check('draft page: 404', r.status === 404, r.status);
  r = await anon.get('/api/public/blog/test-post?preview=1');
  check('preview not available to visitors', r.status === 404, r.status);
  r = await admin.get('/api/public/blog/test-post?preview=1');
  check('preview available to the admin', r.status === 200 && r.data.status === 'draft', r.status);
  r = await anon.get('/sitemap.xml');
  check('draft not in the sitemap', !String(r.data).includes('/blog/test-post'));

  // ---------- פרסום (המתג ברשימה) ----------
  r = await admin.api('PUT', `/api/admin/blog/${post.id}/status`, { status: 'published' });
  check('published via status toggle, publish date set', r.status === 200 && r.data.status === 'published' && /^\d{4}-\d\d-\d\d$/.test(r.data.published), r.data);
  r = await anon.get('/blog/test-post');
  check('published page: 200 with pre-rendered content', r.status === 200 && String(r.data).includes('<h1 class="ln-h1 ln-blog-title">מאמר בדיקה</h1>') && String(r.data).includes('<strong>הדגשה</strong>'), r.status);
  r = await anon.get('/sitemap.xml');
  check('published post in the sitemap', String(r.data).includes('http://app.test/blog/test-post'));
  r = await anon.get('/llms.txt');
  check('published post in llms.txt', String(r.data).includes('http://app.test/blog/test-post'));

  // ---------- עריכה + שינוי כתובת ----------
  r = await admin.api('PUT', `/api/admin/blog/${post.id}`, { ...NEW, status: 'published', slug: 'test-post-2', title: 'מאמר בדיקה מעודכן' });
  check('edited: new title and slug', r.status === 200 && r.data.slug === 'test-post-2' && r.data.title === 'מאמר בדיקה מעודכן', r.data);
  r = await anon.get('/blog/test-post');
  check('old slug → 301 to the new one', r.status === 301 && r.location === '/blog/test-post-2', r);

  // ---------- תמונה ----------
  r = await admin.api('POST', `/api/admin/blog/${post.id}/image`, undefined, { form: imageForm(Buffer.from('not an image')) });
  check('non-image upload rejected', r.status === 400, r);
  r = await admin.api('POST', `/api/admin/blog/${post.id}/image`, undefined, { form: imageForm(png(1200, 630)) });
  const img = r.data.image;
  check('image uploaded with its size', r.status === 200 && /^\/blog-images\/blog-[a-f0-9]{20}\.png$/.test(img) && r.data.image_w === 1200 && r.data.image_h === 630, r.data);
  r = await anon.get(img);
  check('uploaded image served', r.status === 200);
  r = await anon.get('/blog/test-post-2');
  check('og:image = the cover, large twitter card', String(r.data).includes(`<meta property="og:image" content="http://app.test${img}">`) && String(r.data).includes('summary_large_image'));
  r = await admin.api('DELETE', `/api/admin/blog/${post.id}/image`);
  check('image removed', r.status === 200 && r.data.image === null, r.data);
  r = await anon.get(img);
  check('removed upload deleted from disk', r.status === 404, r.status);
  // הסרת תמונה מובנית של מאמר ראשון – הקובץ של האתר לא נמחק
  const first = (await admin.get('/api/admin/blog')).data.posts.find((p) => p.slug === SEED.articles[0].slug);
  r = await admin.api('DELETE', `/api/admin/blog/${first.id}/image`);
  check('built-in cover can be removed from a post', r.status === 200 && r.data.image === null, r.data);

  // ---------- הגדרות דף הבלוג ----------
  r = await admin.api('PUT', '/api/admin/blog/index', { title: 'הבלוג החדש', metaTitle: 'בלוג | 7-בום', description: 'תיאור', lead: 'פתיח' });
  check('index settings saved', r.data.title === 'הבלוג החדש', r.data);
  r = await anon.get('/blog');
  check('blog page uses the edited title', String(r.data).includes('<title>בלוג | 7-בום</title>') && String(r.data).includes('הבלוג החדש'));

  // ---------- טיוטה ומחיקה ----------
  r = await admin.api('PUT', `/api/admin/blog/${post.id}/status`, { status: 'draft' });
  r = await anon.get('/blog/test-post-2');
  check('back to draft → gone from the site', r.status === 404, r.status);
  r = await admin.api('DELETE', `/api/admin/blog/${post.id}`);
  check('deleted', r.status === 200);
  r = await admin.get(`/api/admin/blog/${post.id}`);
  check('deleted post not found', r.status === 404, r.status);
  r = await admin.get('/api/admin/blog');
  check('list back to the seeded articles', r.data.posts.length === COUNT + 1, r.data.posts.length);
}

(async () => {
  try {
    await startServer();
    await run();
  } catch (e) {
    check('no exception', false, String(e.stack || e));
  } finally {
    if (child) { child.kill(); await new Promise((r) => child.once('exit', r)); }
    const failed = results.filter((x) => !x.ok).length;
    if (failed && child) { console.log('---- server log ----'); console.log(child.log.slice(-3000)); }
    console.log(`\n${results.length - failed}/${results.length} blog-admin checks passed`);
    try { fs.rmSync(TMP, { recursive: true, force: true }); } catch { /* Windows: הקובץ עוד נעול – התיקייה הזמנית תימחק בניקוי של המערכת */ }
    process.exit(failed ? 1 : 0);
  }
})();
