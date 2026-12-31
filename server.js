// שרת המשחק: מערכת ניהול, מסך הקרנה ונקודת קצה לימות המשיח
require('dotenv').config();
require('./tz');   // שעון ישראל לכל התהליך – לפני כל השאר
// ב-Railway זה תמיד אתר חי: אם NODE_ENV נשכח, מצב הפיתוח (כולל דף התשלום המדומה) לא ייפתח לציבור
if (!process.env.NODE_ENV && (process.env.RAILWAY_ENVIRONMENT_ID || process.env.RAILWAY_ENVIRONMENT_NAME || process.env.RAILWAY_PROJECT_ID)) {
  process.env.NODE_ENV = 'production';
}
const path = require('node:path');
const http = require('node:http');
const express = require('express');
const session = require('express-session');
const { Server } = require('socket.io');
const { db, AVATAR_DIR, MEDIA_DIR, BRAND_DIR, BLOG_DIR } = require('./db');

const PORT = Number(process.env.PORT) || 3000;
const app = express();
// ימות המשיח שולחת בכל בקשה את כל הערכים שנאספו בשיחה – ה-URL מתארך במהלך ערב. מגבלה גבוהה (ברירת המחדל 16KB)
const server = http.createServer({ maxHeaderSize: 256 * 1024 }, app);
const io = new Server(server);
app.set('io', io); // נגיש לנתיבים: req.app.get('io')

if (process.execArgv.some((a) => a.startsWith('--watch'))) {
  console.warn('⚠ השרת רץ במצב פיתוח (node --watch): כל שמירת קובץ מאתחלת אותו. בערב משחק אמיתי הריצי npm start');
}

const PROD = process.env.NODE_ENV === 'production';
// מאחורי פרוקסי (Railway וכד'): IP אמיתי להגבלת ניסיונות, ועוגייה מאובטחת
if (PROD) { const proxy = require('./services/proxyTrust'); app.set('trust proxy', proxy.trust); app.use(proxy.realIp); }
if (PROD && (!process.env.SESSION_SECRET || process.env.SESSION_SECRET === 'change-me')) {
  // מפתח ידוע מראש היה מאפשר לזייף עוגיית כניסה: במקומו – מפתח אקראי שנשמר ליד מסד הנתונים
  process.env.SESSION_SECRET = require('./services/sessionSecret').load();
  console.warn('⚠ SESSION_SECRET לא הוגדר – נוצר מפתח אקראי. מומלץ להגדיר מחרוזת אקראית משלכם');
}
if (PROD && !process.env.YEMOT_TOKEN) console.warn('⚠ YEMOT_TOKEN לא הוגדר – כל אחד יכול להתחזות לשיחה מימות המשיח');
if (PROD && process.env.PAYMENT_PROVIDER === 'mock') console.warn('⚠ PAYMENT_PROVIDER=mock בייצור – תשלום דמה חסום, ואין תשלום באתר. יש להסיר את המשתנה');

if (PROD && String(process.env.ADMIN_PASSWORD || '').length < 20) {
  console.warn('⚠ ADMIN_PASSWORD קצרה מ-20 תווים – מומלץ סיסמה אקראית ארוכה (ממנהל סיסמאות)');
}
if (PROD && process.env.PASSWORD_POLICY === 'test') {
  console.warn('⚠ PASSWORD_POLICY=test מוגדר בייצור – כלל הסיסמאות החלש של הבדיקות פעיל! יש להסיר את המשתנה');
}

// ---------- כותרות אבטחה (במקום helmet) ----------
app.disable('x-powered-by');
const securityHeaders = require('./middleware/securityHeaders');
app.use(securityHeaders.site({ hsts: PROD }));
// הכתובת של Railway (…up.railway.app) משמשת רק את ימות המשיח, בלי Cloudflare באמצע. האתר עצמו עונה רק בדומיין
app.use(require('./middleware/phoneHost'));

app.use(express.json());
// ימות המשיח: הגוף נשמר כטקסט גולמי, ונקודת הקצה מפענחת אותו בעצמה (שיחה ארוכה שולחת הרבה ערכים, ומשתנים שחוזרים)
app.use('/yemot', express.text({ type: 'application/x-www-form-urlencoded', limit: '2mb', verify: (req, res, buf) => { req.rawBody = buf.toString('utf8'); } }));
// טפסים בשאר האתר: קטנים ובלי מבנים מקוננים. פענוח של טופס ענק ומקונן היה תוקע את כל השרת, גם בלי כניסה לאתר
app.use(express.urlencoded({ extended: false, limit: '20kb', parameterLimit: 200 }));
const SqliteStore = require('./middleware/sessionStore');
const sessionMiddleware = session({
  secret: process.env.SESSION_SECRET || 'change-me',
  store: new SqliteStore(),
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax', secure: PROD, maxAge: 14 * 24 * 60 * 60 * 1000 },
});
app.use(sessionMiddleware);
// אותו חיבור גם ב-socket.io (מסך הקרנה של בעל המשחק בלי מפתח)
io.engine.use(sessionMiddleware);

const { requireAccount, requireAdmin, sessionOwnsGame } = require('./middleware/auth');
const accounts = require('./services/accounts');
const game = require('./services/game');
const purchases = require('./services/purchases');
// חשבון המנהלת + שיוך נתונים קיימים (לפני שמתחילים לקבל בקשות)
accounts.ensureAdmin();
game.init(io);
// משחקים פעילים נטושים (24 שעות בלי פעילות ובלי טלפון מחובר) – מסתיימים (לא נמחקים). בהפעלה וכל 30 דקות
const sweepIdle = () => { try { game.sweepIdle(); } catch (err) { console.error('sweepIdle', err); } };
sweepIdle();
setInterval(sweepIdle, 30 * 60 * 1000).unref();
// רכישות שלא שולמו תוך שעתיים – נכשלות ומשחררות את הקופון
setInterval(() => { try { purchases.expireStale(); } catch (err) { console.error('expireStale', err); } }, 10 * 60 * 1000).unref();
// יומן הכניסות: מחיקת רשומות ישנות (בהפעלה ופעם ביום)
const authLog = require('./services/authLog');
authLog.prune();
require('./services/visits').prune();
setInterval(() => { try { authLog.prune(); require('./services/visits').prune(); } catch (err) { console.error('authLog.prune', err); } }, 24 * 60 * 60 * 1000).unref();

// קבצים שמשתמשים העלו: לעולם לא רצים כדף באתר – nosniff + CSP sandbox, ורק סיומות מדיה מוכרות מוגשות
// (שכבת הגנה שנייה – ההעלאה עצמה כבר מקבלת רק מדיה אמיתית, ראו services/mediaType)
const { SAFE_EXT } = require('./services/mediaType');
const uploadsOnly = (req, res, next) => {
  if (!SAFE_EXT.has(path.extname(req.path).toLowerCase())) return res.status(404).json({ error: 'הקובץ לא נמצא' });
  next();
};
const uploadStatic = (dir, opts) => express.static(dir, { ...opts, fallthrough: false, setHeaders: securityHeaders.upload });
// תמונות האייקונים של השחקנים – ציבוריות (מוצגות במסך ההקרנה)
app.use('/avatars', uploadsOnly, uploadStatic(AVATAR_DIR, { maxAge: '7d' }));
// קבצי מדיה של השאלות (תמונה / וידאו / אודיו) – מוצגים במסך ההקרנה
app.use('/media', uploadsOnly, uploadStatic(MEDIA_DIR, { maxAge: '7d' }));
// לוגו המיילים שהועלה בניהול (ציבורי – תוכנות הדואר טוענות אותו). שם הקובץ כולל את תוכנו, ולכן אפשר לשמור במטמון לתמיד
app.use('/brand-assets', uploadsOnly, uploadStatic(BRAND_DIR, { maxAge: '365d', immutable: true }));
// תמונות השער של מאמרי הבלוג שהועלו בניהול (ציבוריות). שם הקובץ כולל את תוכנו – מטמון לתמיד
app.use('/blog-images', uploadsOnly, uploadStatic(BLOG_DIR, { maxAge: '365d', immutable: true }));
// בהפעלה: קבצים בתיקיות ההעלאה שאינם מדיה אמיתית (HTML, SVG, סקריפטים, קבצים מוסווים) מועברים להסגר (לא נמחקים, לא מוגשים)
require('./services/mediaQuarantine').sweep([MEDIA_DIR, AVATAR_DIR, BLOG_DIR]);

app.use('/api', require('./routes/auth'));
// נתוני הפתיחה שנכנסים לתוך index.html (services/boot.js)
const boot = require('./services/boot');
// מצב האתר: SITE_MODE=soon – דף "בקרוב" לציבור וההרשמה סגורה (הכניסה, המשחק והטלפון עובדים כרגיל)
app.get('/api/public/config', (req, res) => res.json(boot.siteConfig()));
// נתוני הפתיחה של דף מסוים (כולל מצב הכניסה של החיבור) – בשביל שרת הפיתוח (Vite), שמכניס אותם לדף בעצמו (vite.config.mjs)
app.get('/api/boot', (req, res) => {
  res.set('Cache-Control', 'no-store').json(boot.bootData(String(req.query.path || '/'), req.session));
});
// תוכן דף הנחיתה (הטקסטים והאזורים שהמנהלת ערכה) והאם יש ניסיון חינם – ציבורי
app.get('/api/public/landing', (req, res) => res.json(require('./services/landing').publicView()));
// מסמכים משפטיים (תנאי שימוש / פרטיות / נגישות) – ציבורי
app.get('/api/public/legal/:doc', (req, res) => {
  const doc = require('./services/legal').publicDoc(req.params.doc);
  if (!doc) return res.status(404).json({ error: 'not_found' });
  res.json(doc);
});
// "צור קשר" בלי להתחבר (הדף ‎/contact): טוקן לטופס ושליחת פנייה עם קבצים. ההגנות – בתוך routes/contact.js
app.use('/api/public/contact', require('./routes/contact'));
// הבלוג – ציבורי: הגדרות הדף ורשימת המאמרים שפורסמו, ומאמר אחד. ?preview=1 – גם טיוטה, למנהלת בלבד (תצוגה מקדימה מהניהול)
const blogStore = require('./services/blogStore');
app.get('/api/public/blog', (req, res) => res.json(boot.blogList()));
app.get('/api/public/blog/:slug', (req, res) => {
  const admin = req.query.preview === '1' && require('./middleware/auth').accountOf(req.session)?.role === 'admin';
  const post = blogStore.bySlug(req.params.slug, { all: admin });
  if (!post) return res.status(404).json({ error: 'המאמר לא נמצא' });
  if (admin) res.set('Cache-Control', 'no-store');
  res.json(blogStore.publicPost(post));
});
// מחירים לדף הנחיתה – ציבורי
app.get('/api/public/products', (req, res) => {
  const products = require('./services/products');
  res.json(products.listActive().map(products.publicView));
});
// המשחקים המוכנים שמפורסמים בדף הבית, ומשחק אחד (לכרטיס במאמר ולדף ההרשמה)
const promos = require('./services/promos');
require('./services/seasonSeed').run();   // המשחקים והמאמר לט"ו בשבט: נכנסים פעם אחת, כבויים, עד שהמנהלת מפעילה
require('./services/pictureSeed').run();   // שאלות שהתשובות שלהן תמונות: נכנסות פעם אחת, כבויות
require('./services/orgSeed').run();   // המאמר לבתי ספר ומוסדות: נכנס פעם אחת, מפורסם
require('./services/librarySeed').run();   // משחקים מוכנים ומאגר שאלות לפי נושאים: נכנסים פעם אחת, לא מפורסמים
require('./services/packTags').run();   // פעם אחת: איחוד שמות הקטגוריות ותיוג המשחקים המוכנים הקיימים
require('./services/promoCovers').run();   // פעם אחת: גלריית תמונות אחת למשחקים ולפרסומת
require('./services/wording').run();   // פעם אחת: "לשניים" במקום "לזוג" בתוכן הקיים
app.get('/api/public/promos', (req, res) => res.json(promos.home()));
app.get('/api/public/promos/:id', (req, res) => {
  const card = promos.card(req.params.id);
  if (!card) return res.status(404).json({ error: 'המשחק לא נמצא' });
  res.json(card);
});
app.use('/api/questions', requireAccount, require('./routes/questions'));
app.use('/api/players', requireAccount, require('./routes/players'));
app.use('/api/institutions', requireAccount, require('./routes/institutions'));
app.use('/api/big', requireAccount, require('./routes/bigGames'));
app.use('/api/games', requireAccount, require('./routes/games'));
app.use('/api/billing', require('./routes/billing'));
app.use('/api/ideas', requireAccount, require('./routes/ideas'));
app.use('/api/tickets', requireAccount, require('./routes/tickets'));
app.use('/api/admin', requireAccount, requireAdmin, require('./routes/admin'));

// מפתח המסך נכון? (השוואה בזמן קבוע)
const keyOk = (g, k) => Boolean(g && k && g.screen_key) && accounts.safeEqual(String(k), g.screen_key);

// מסך ההקרנה: עם המפתח (?k=) או לבעל המשחק / למנהלת המחוברים. בלי לחשוף את האחוזים עד החשיפה
app.get('/api/screen/:id', (req, res) => {
  try {
    const g = game.getGame(Number(req.params.id));
    // משחק שלא קיים ומפתח שגוי / חסר – אותה תשובה בדיוק, כדי שאי אפשר יהיה לספור משחקים לפי המספרים
    if (!g || (!keyOk(g, req.query.k) && !sessionOwnsGame(req.session, g))) {
      return res.status(404).json({ error: 'המשחק לא נמצא או שהקישור למסך אינו תקין. פתחו את הקישור למסך מלוח המנחה' });
    }
    game.wakeDraft(g.id); // מסך ההקרנה של טיוטה פתוח = פעילות
    const snap = game.snapshot(g.id);
    res.json(purchases.gameLocked(g) ? purchases.hideJoinCode(snap) : snap);
  } catch (err) {
    res.status(err.status || 500).json({ error: err.status ? err.message : 'שגיאה בשרת' });
  }
});

// ימות המשיח
app.use('/yemot', require('./routes/yemot'));

// בדיקת תקינות: מאשר שהשרת ומסד הנתונים עובדים (בלי לחשוף נתונים)
app.get('/api/health', (req, res) => {
  try {
    db.prepare('SELECT 1').get();
    res.json({ ok: true });
  } catch {
    res.status(503).json({ ok: false });
  }
});

// האתר נפתח בדפדפן של המבקר (client/src/main.jsx) – כך מבדילים אנשים מבוטים. auto = הדפדפן אומר שתוכנה מפעילה אותו
app.post('/api/public/visit', (req, res) => {
  try { if (req.body?.auto !== true) require('./services/visits').confirm(req.body?.t); } catch (err) { console.error('visit', err); }
  res.status(204).end();
});

// כתובת API שלא קיימת מחזירה שגיאה ברורה ולא את דף האתר
app.use('/api', (req, res) => res.status(404).json({ error: 'כתובת לא קיימת' }));

// קידום בגוגל: מפת האתר (הדפים הציבוריים שמוצגים כרגע) והנחיות לסורקים (services/seo.js)
const seo = require('./services/seo');
const visits = require('./services/visits');
app.get('/sitemap.xml', (req, res) => res.set('Cache-Control', 'public, max-age=3600').type('application/xml').send(seo.sitemap(seo.siteUrl(req))));
app.get('/robots.txt', (req, res) => res.set('Cache-Control', 'public, max-age=3600').type('text/plain').send(seo.robots(seo.siteUrl(req))));
// מנועי AI: תקציר האתר (llms.txt), ופיד RSS של הבלוג
app.get('/llms.txt', (req, res) => res.set('Cache-Control', 'public, max-age=3600').type('text/plain; charset=utf-8').send(seo.llms(seo.siteUrl(req))));
app.get('/blog/rss.xml', (req, res) => res.set('Cache-Control', 'public, max-age=3600').type('application/rss+xml').send(seo.rss(seo.siteUrl(req))));

// כתובות ישנות (‎/admin/account → ‎/account, ‎/admin/manage → ‎/admin…) – הפניה קבועה, כולל מה שאחרי ה-?
const { moved } = require('./services/sitePaths');
app.get('/admin/{*rest}', (req, res, next) => {
  const to = moved(req.path.replace(/\/+$/, ''));
  if (!to) return next();
  const q = req.originalUrl.indexOf('?');
  res.redirect(301, to + (q < 0 ? '' : req.originalUrl.slice(q)));
});

// אתר הריאקט הבנוי (npm run build). כל כתובת אחרת מחזירה את index.html והריאקט מנתב בעצמו.
// index.html לא מוגש כקובץ סטטי (index: false): השרת מכניס לתוכו את נתוני הפתיחה, כדי שהדף לא יהבהב.
// הקובץ נקרא בכל בקשה (הוא קטן) – כך בנייה חדשה בזמן שהשרת רץ נקלטת מיד
const DIST = path.join(__dirname, 'client', 'dist');
// קבצי ה-assets נקראים לפי התוכן שלהם, ולכן נשמרים בדפדפן לתמיד. קובץ מגרסה קודמת – 404 ולא דף HTML (הדפדפן מרענן לבד, client/src/lazyPage.jsx)
app.use('/assets', express.static(path.join(DIST, 'assets'), { index: false, maxAge: '365d', immutable: true }), (req, res) => res.status(404).set('Cache-Control', 'no-store').type('text').send('הקובץ הוחלף בגרסה חדשה'));
app.use(express.static(DIST, { index: false }));
app.get('/{*splat}', async (req, res) => {
  let html;
  try {
    html = await require('node:fs/promises').readFile(path.join(DIST, 'index.html'), 'utf8');
  } catch {
    return res.status(404).send('האתר עדיין לא נבנה. הריצי npm run build, או בפיתוח: npm run dev ופתחי http://localhost:5173');
  }
  // תקלה בנתונים – הדף עדיין יוצג, והלקוח יטען אותם בעצמו
  try { html = boot.injectBoot(html, boot.bootData(req.path, req.session)); } catch (err) { console.error('boot data', err); }
  // הכותרת והתיאור של הדף (לגוגל ולשיתוף) – כבר בתוך ה-HTML. תקלה – הכותרת הכללית שב-index.html נשארת
  try { html = seo.injectHead(html, req.path, seo.siteUrl(req)); } catch (err) { console.error('seo head', err); }
  // הדף כולל את מצב הכניסה של המשתמש – לא נשמר במטמון בכלל (גם לא בדפדפן, למשל בחזרה אחורה אחרי יציאה)
  // כתובת שאינה דף (או מאמר שלא קיים) – 404 אמיתי, ואזורים פרטיים / דפי כניסה – noindex (X-Robots-Tag),
  // כדי שגוגל לא יאנדקס כתובות שגויות או את אזור הניהול. הדף עצמו עדיין מוגש – הריאקט מציג "לא נמצא" או מפנה
  let page = { status: 200, robots: null };
  let head = null;
  try { head = seo.headFor(req.path, seo.siteUrl(req)); page = seo.pageStatus(req.path, head); } catch (err) { console.error('page status', err); }
  // מאמר שהכתובת שלו שונתה – הפניה קבועה לכתובת החדשה (שומרת את הדירוג בגוגל)
  if (head?.redirect) return res.redirect(301, head.redirect);
  if (page.robots) res.set('X-Robots-Tag', page.robots);
  // מונה הכניסות: רק דפים ציבוריים קיימים, ובלי המנהלת. תקלה בספירה לא מפילה את הדף
  if (page.status === 200 && head && !req.session?.admin && req.method === 'GET' && !/prefetch|prerender/.test(req.get('sec-purpose') || req.get('purpose') || '')) {
    try {
      const token = visits.record({ path: head.path, ip: visits.visitorIp(req), ua: req.get('user-agent'), referrer: req.get('referer'), utm: req.query.utm_source, host: req.get('host'),
        account: require('./middleware/auth').accountOf(req.session)?.id, mine: visits.isMine(req.headers.cookie) });
      html = visits.injectToken(html, token);
    } catch (err) { console.error('visits', err); }
  }
  res.status(page.status).set('Cache-Control', 'no-store').type('html').send(html);
});

// קובץ אייקון שלא נמצא וכד' – תשובה קצרה במקום דף שגיאה
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  // כתובת עם קידוד שבור (למשל ‎/%E0%A4%A) – 400 ברור במקום קריסה
  const status = err instanceof URIError ? 400 : err.status || err.statusCode || 500;
  if (status >= 500) console.error(err);
  const error = status === 404 ? 'הקובץ לא נמצא' : status === 400 ? 'בקשה לא תקינה' : status === 413 ? 'הבקשה גדולה מדי' : 'שגיאה בשרת';
  res.status(status).json({ error });
});

io.on('connection', (socket) => {
  // {id, k} – עם מפתח המסך; מספר בלבד – רק לבעל המשחק / למנהלת המחוברים
  socket.on('watch', (arg) => {
    try {
      const obj = arg && typeof arg === 'object';
      const g = game.getGame(Number(obj ? arg.id : arg));
      if (!g) return;
      if ((obj && keyOk(g, arg.k)) || sessionOwnsGame(socket.request.session, g)) socket.join('game:' + g.id);
    } catch (err) { console.error('watch', err); }
  });
});

server.listen(PORT, process.env.LISTEN_ONLY, () => {
  console.log(`שרת הטריוויה פועל: http://localhost:${PORT}`);
});
