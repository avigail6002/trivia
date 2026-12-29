// נתוני הפתיחה של האתר: השרת מכניס אותם לתוך index.html, כך שהדף מוצג מהרגע הראשון עם התוכן הנכון –
// בלי הבהוב של ברירות המחדל ובלי לחכות לבקשות ל-API אחרי שהריאקט עולה (הלקוח: client/src/boot.js).
// בלוק JSON (type="application/json") – הדפדפן לא מריץ אותו, ולכן ה-CSP (script-src 'self') לא חוסם אותו
const landing = require('./landing');
const products = require('./products');
const { meOf } = require('./me');
const blogStore = require('./blogStore');
const legal = require('./legal');
const { isArea, isAdmin } = require('./sitePaths');

// הבלוג: הגדרות הדף + הכרטיסים של המאמרים שפורסמו (כמו GET /api/public/blog)
const blogList = () => ({ index: blogStore.index(), posts: blogStore.list().map(blogStore.summaryOf) });

// מצב האתר: SITE_MODE=soon – דף "בקרוב" לציבור וההרשמה סגורה
const siteConfig = () => ({ mode: process.env.SITE_MODE === 'soon' ? 'soon' : 'live', contact: process.env.CONTACT_EMAIL || '' });

// דף הבית והדפים הנפרדים של דף הנחיתה (‎/how-it-works, ‎/boom, ‎/pricing, ‎/faq)
const LANDING_PATHS = new Set(['/', ...landing.PAGES.map((p) => p.path)]);
// דפי הכניסה (client/src/pages/Login.jsx) – עם התפריט העליון של האתר, שבנוי מתוכן דף הנחיתה
const AUTH_PATHS = new Set(['/login', '/signup', '/forgot']);

// המסמכים המשפטיים – התפריט העליון והמסמך עצמו (client/src/pages/Legal.jsx)
const LEGAL_PATHS = new Map(legal.DOCS.map((id) => [`/${id}`, id]));

// כל מפתח = בדיוק התשובה של הכתובת המקבילה (/api/me, /api/public/config / landing / products),
// כי כשאין נתוני פתיחה הלקוח טוען אותם משם. me – מצב הכניסה של החיבור, לכל דף.
// דפי הנחיתה מקבלים גם את התוכן ואת המחירים (גם דף שאינו "מחירים" – כדי שמעבר אליו לא ימתין לטעינה)
function bootData(pathname, session) {
  const data = { me: meOf(session), config: siteConfig() };
  const path = String(pathname || '/').replace(/\/+$/, '') || '/';
  if (LANDING_PATHS.has(path)) {
    data.landing = landing.publicView();
    data.products = products.listActive().map(products.publicView);
    if (path === '/') data.blog = blogList();   // "מהבלוג" בדף הבית
    if (path === '/' || path === '/ready-games') data.promos = require('./promos').home();   // המשחקים המוכנים
  } else if (LEGAL_PATHS.has(path)) {
    const id = LEGAL_PATHS.get(path);
    data.landing = landing.publicView();
    data[`legal:${id}`] = legal.publicDoc(id);   // כמו GET /api/public/legal/<id>
  } else if (AUTH_PATHS.has(path) || path.startsWith('/reset/') || path === '/blog' || path.startsWith('/blog/')
    || isArea(path) || isAdmin(path) || path === '/contact') {
    data.landing = landing.publicView();   // בשביל התפריט העליון בלבד (דפי הכניסה, הבלוג והאזור האישי) – בלי המחירים
    if (path === '/blog') data.blog = blogList();
    const m = /^\/blog\/([a-z0-9-]+)$/.exec(path);
    const post = m && blogStore.bySlug(m[1]);
    if (post) data[`blog:${post.slug}`] = blogStore.publicPost(post);   // כמו GET /api/public/blog/<slug>
  } else if (!/^\/(screen|billing|dev)\//.test(path)) {
    data.landing = landing.publicView();   // כתובת שלא קיימת – דף 404 עם התפריט של האתר (client/src/pages/NotFound.jsx)
  }
  return data;
}

// "<" נכתב כ-<: טקסט שהמנהלת כתבה (למשל "</script>") לא יכול לסגור את הבלוק מוקדם.
// החלפה בפונקציה ולא במחרוזת – כדי ש-"$&" וכד' בטקסט לא יתפרשו כתבנית של replace
function injectBoot(html, data) {
  const json = JSON.stringify(data).replace(/</g, '\\u003c');
  return html.replace('</head>', () => `  <script type="application/json" id="boot-data">${json}</script>\n</head>`);
}

module.exports = { siteConfig, bootData, injectBoot, blogList };
