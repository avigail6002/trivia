// בדיקת: לוגו אישי למשחק (העלאה, שמירה, מסך, משחק מוכן), מפתח עוגיות אקראי בייצור, מצב ייצור ב-Railway,
// והעדכון החד-פעמי של הבלוג (מאמר לשניים + שבע ברכות) באתר שכבר פעל. מסד זמני ופורט 3921 – לא נוגע במסד האמיתי
// הפעלה: node tests/site-update.js
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { DatabaseSync } = require('node:sqlite');

const ROOT = path.join(__dirname, '..');
const PORT = 3921;
const BASE = `http://127.0.0.1:${PORT}`;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'trivia-siteupd-'));
const DB = path.join(TMP, 't.db');
const ADMIN_PW = 'long-admin-pass-for-tests-1';
const BASE_ENV = {
  ...process.env, PORT: String(PORT), DB_FILE: DB, ADMIN_PASSWORD: ADMIN_PW, ADMIN_EMAIL: 'boss@test.local',
  QUESTION_FLOW: 'off', YEMOT_TOKEN: 'tok', YEMOT_QUIET: '1', PUBLIC_URL: BASE, BREVO_API_KEY: '', PAYMENT_PROVIDER: '',
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, c, d) => { results.push(Boolean(c)); console.log(`${c ? 'PASS' : 'FAIL'}  ${name}${c ? '' : '  →  ' + String(JSON.stringify(d)).slice(0, 500)}`); };

let child = null;
async function start(env) {
  child = spawn(process.execPath, ['server.js'], { cwd: ROOT, env });
  child.log = '';
  child.stdout.on('data', (d) => { child.log += d; });
  child.stderr.on('data', (d) => { child.log += d; });
  for (let i = 0; i < 100; i++) {
    try { await fetch(`${BASE}/api/me`); return; } catch { await sleep(100); }
  }
  throw new Error('server did not start\n' + child.log);
}
async function stop() {
  if (!child) return;
  const done = new Promise((r) => child.once('exit', r));
  child.kill();
  await done;
  child = null;
}
function client() {
  let cookie = '';
  return async (method, url, body) => {
    const form = body instanceof FormData;
    const res = await fetch(BASE + url, {
      method, headers: { cookie, ...(body && !form ? { 'content-type': 'application/json' } : {}) },
      body: form ? body : body && JSON.stringify(body),
    });
    const set = res.headers.getSetCookie();
    if (set.length) cookie = set.map((c) => c.split(';')[0]).join('; ');
    const text = await res.text();
    try { return { status: res.status, data: JSON.parse(text), headers: res.headers }; } catch { return { status: res.status, data: text, headers: res.headers }; }
  };
}
const file = (buf, name) => { const f = new FormData(); f.append('logo', new Blob([buf]), name); return f; };

(async () => {
  try {
    // ---------- לוגו אישי ----------
    await start({ ...BASE_ENV, SESSION_SECRET: 's', NODE_ENV: 'test', PASSWORD_POLICY: 'test' });
    const png = fs.readFileSync(path.join(ROOT, 'client/public/icon-512.png'));
    const c = client();
    check('logo upload needs login', (await client()('POST', '/api/games/logo', file(png, 'a.png'))).status === 401);
    await c('POST', '/api/signup', { email: 'c@test.local', name: 'C', phone: '0501234567', password: 'good-pass-1', accept: true });
    let r = await c('POST', '/api/games/logo', file(png, 'a.png'));
    const logo = r.data.file;
    check('logo upload → file name', r.status === 201 && /^game-logo-[a-f0-9]{24}\.png$/.test(logo), r);
    check('logo is served', (await fetch(`${BASE}/brand-assets/${logo}`)).headers.get('content-type') === 'image/png');
    r = await c('POST', '/api/games/logo', file(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>1</script></svg>'), 'a.png'));
    check('logo: not an image → refused', r.status === 400, r);
    r = await c('POST', '/api/games/logo', file(Buffer.concat([png, Buffer.alloc(3.2 * 1024 * 1024)]), 'a.png'));
    check('logo: too big → refused', r.status === 400, r);
    const q = await c('POST', '/api/questions', { type: 'number', text: 'כמה?', answer_value: 7, scale: 'percent', tolerance: 50, time_limit_sec: 15 });
    r = await c('POST', '/api/games', { name: 'ערב', items: [{ question_id: q.data.id, chapter: 1 }], settings: { logo } });
    const id = r.data.id;
    check('logo saved with the game', r.data.settings?.logo === logo, r.data);
    r = await c('PUT', `/api/games/${id}`, { name: 'ערב', settings: { logo_view: { x: 0.3, y: 9, z: 1.5, r: 2, bg: 'url(x)', extra: 1 } } });
    check('logo focus: saved, clamped and cleaned', JSON.stringify(r.data.settings?.logo_view) === '{"x":0.3,"y":1,"z":1.5,"r":2,"bg":"#ffffff"}', r.data.settings);
    r = await c('PUT', `/api/games/${id}`, { name: 'ערב', settings: { logo_view: { x: 'a', y: 0, z: 1, r: 1 } } });
    check('logo focus: not a number → refused', r.status === 400, r);
    r = await c('PUT', `/api/games/${id}`, { name: 'ערב', settings: { exact_bonus: 300 } });
    check('logo focus kept when other settings change', r.data.settings?.logo_view?.x === 0.3, r.data);
    check('logo kept when other settings change', r.data.settings?.logo === logo && r.data.settings.exact_bonus === 300, r.data);
    for (const bad of ['../../etc/passwd', 'https://evil.example/x.png', `game-logo-${'0'.repeat(24)}.png`]) {
      r = await c('PUT', `/api/games/${id}`, { name: 'ערב', settings: { logo: bad } });
      check(`logo: "${bad.slice(0, 24)}" → refused`, r.status === 400, r);
    }
    const boss = client();
    await boss('POST', '/api/login', { password: ADMIN_PW });
    await boss('POST', '/api/admin/ideas/from-game', { game_id: id });
    await stop();
    let db = new DatabaseSync(DB);
    const packs = db.prepare("SELECT settings FROM idea_packs WHERE kind = 'game' AND source_game_id = ?").all(id);
    check('ready game does not carry the personal logo', packs.length === 1 && !packs[0].settings.includes('logo'), packs);

    // ---------- הבלוג באתר שכבר פעל ----------
    const seed = require('../shared/blog-articles.json');
    const pairs = seed.revisions['sheva-brachot-trivia'];
    const inJson = (t) => JSON.stringify(t).slice(1, -1);
    const cur = db.prepare("SELECT content FROM blog_posts WHERE slug = 'sheva-brachot-trivia'").get().content;
    check('new site: article has no old text', pairs.every(([from]) => !cur.includes(inJson(from))));
    const old = [...pairs].reverse().reduce((t, [from, to]) => t.replaceAll(inJson(to), inJson(from)), cur)
      .replace('"excerpt":"', '"excerpt":"עריכה ידנית. ');
    db.prepare("UPDATE blog_posts SET content = ?, updated = '2026-12-26' WHERE slug = 'sheva-brachot-trivia'").run(old);
    db.prepare("DELETE FROM blog_posts WHERE slug = 'trivia-for-couples'").run();
    db.prepare("DELETE FROM app_settings WHERE key = 'blog_rev_2026_12_27'").run();
    // ניסוח ישן בתוכן קיים (services/wording.js)
    const pk = db.prepare("SELECT id FROM idea_packs WHERE title = 'משחק לשניים'").get().id;
    db.prepare("UPDATE idea_packs SET title = 'משחק לזוג', promo = '{\"title\":\"חינם לזוג\",\"text\":\"הזוג שלי\"}' WHERE id = ?").run(pk);
    db.prepare("DELETE FROM app_settings WHERE key = 'wording_two_1'").run();
    // עיצוב ישן של פרסומת (services/promoCovers.js): משחק מפורסם עם עיצוב, ואחד שנבחרה לו תמונה
    const [ga, gb] = db.prepare("SELECT id FROM idea_packs WHERE kind = 'game' AND id <> ? ORDER BY id LIMIT 2").all(pk).map((r) => r.id);
    db.prepare("UPDATE idea_packs SET home = 1, promo = '{\"theme\":\"chess\"}' WHERE id = ?").run(ga);
    db.prepare("UPDATE idea_packs SET home = 1, promo = '{\"theme\":\"sea\",\"cover\":\"roses\"}' WHERE id = ?").run(gb);
    db.prepare("INSERT INTO app_settings (key, value) VALUES ('pack_groups', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(JSON.stringify([{ id: 1, title: 'א', theme: 'blossom' }, { id: 2, title: 'ב', theme: 'gold', cover: 'theme' }]));
    db.prepare("DELETE FROM app_settings WHERE key = 'promo_covers_1'").run();
    db.close();

    // ---------- ייצור ב-Railway בלי NODE_ENV ובלי SESSION_SECRET ----------
    const prod = { ...BASE_ENV, RAILWAY_ENVIRONMENT_NAME: 'production' };
    delete prod.NODE_ENV; delete prod.SESSION_SECRET; delete prod.PASSWORD_POLICY;
    prod.PAYMENT_PROVIDER = '';
    await start(prod);
    const secretFile = path.join(TMP, 'session-secret');
    const secret = fs.existsSync(secretFile) ? fs.readFileSync(secretFile, 'utf8') : '';
    check('no SESSION_SECRET in production → random secret is kept', /^[a-f0-9]{64}$/.test(secret), secret.length);
    check('the secret is never served', !(await (await fetch(`${BASE}/brand-assets/session-secret`)).text()).includes(secret));
    check('Railway without NODE_ENV → production (HSTS / warning)', child.log.includes('SESSION_SECRET'), child.log);
    const art = await (await fetch(`${BASE}/blog/trivia-for-couples`)).text();
    check('existing site: couples article is live', art.includes('משחק לשניים'));
    await stop();
    db = new DatabaseSync(DB);
    const two = db.prepare('SELECT title, promo FROM idea_packs WHERE id = ?').get(pk);
    check('existing site: wording replaced, the rest kept', two.title === 'משחק לשניים' && two.promo.includes('חינם לשניים') && two.promo.includes('הזוג שלי'), two);
    const promo = (id) => JSON.parse(db.prepare('SELECT promo FROM idea_packs WHERE id = ?').get(id).promo);
    const gr = JSON.parse(db.prepare("SELECT value FROM app_settings WHERE key = 'pack_groups'").get().value);
    check('existing site: ad designs became gallery images', promo(ga).cover === 't-chess' && promo(gb).cover === 'roses' && !('theme' in promo(ga)) && gr.map((g) => g.cover).join() === 'shvat,rings', [promo(ga), promo(gb), gr]);
    const now = db.prepare("SELECT content, updated FROM blog_posts WHERE slug = 'sheva-brachot-trivia'").get();
    check('existing site: old sentences replaced', pairs.every(([from]) => !now.content.includes(inJson(from))) && now.updated === '2026-12-27', now.updated);
    check('existing site: manual edits kept', now.content.includes('עריכה ידנית. '));
    db.prepare("DELETE FROM blog_posts WHERE slug = 'trivia-for-couples'").run();
    db.close();
    await start(prod);
    check('secret is stable after restart', fs.readFileSync(secretFile, 'utf8') === secret);
    await stop();
    db = new DatabaseSync(DB);
    check('a deleted article does not come back', !db.prepare("SELECT 1 FROM blog_posts WHERE slug = 'trivia-for-couples'").get());
    db.close();
  } catch (err) {
    check('no exception', false, err.stack);
    if (child) console.log(child.log.slice(-2000));
  } finally {
    await stop();
    const ok = results.filter(Boolean).length;
    console.log(`\n${ok}/${results.length} site update checks passed`);
    fs.rmSync(TMP, { recursive: true, force: true });
    process.exit(ok === results.length ? 0 : 1);
  }
})();
