// קידום בגוגל: לכל דף ציבורי כתובת משלו, ובתוך ה-HTML שהשרת שולח (לפני שהריאקט עולה) –
// הכותרת והתיאור של הדף (נערכים בניהול ← דף הנחיתה ← "גוגל ושיתוף"), כתובת קנונית ותגיות השיתוף (og).
// בדף השאלות הנפוצות גם נתונים מובנים (FAQPage) – כך גוגל מבין שאלה ותשובה.
// בנוסף: ‎/sitemap.xml (רק הדפים שמוצגים כרגע) ו-‎/robots.txt (בלי אזור הניהול, ה-API הפרטי ומסכי המשחק)
const landing = require('./landing');
const legal = require('./legal');
const boot = require('./boot');

const LEGAL_PATHS = { '/terms': 'terms', '/privacy': 'privacy', '/accessibility': 'accessibility' };

// כתובת האתר (לכתובות המלאות): PUBLIC_URL, ואם לא הוגדרה – הכתובת שממנה הגיעה הבקשה
function siteUrl(req) {
  const env = String(process.env.PUBLIC_URL || '').trim().replace(/\/+$/, '');
  if (env) return env;
  const host = String(req?.get?.('host') || 'localhost').replace(/[^a-zA-Z0-9.:-]/g, '');
  return `${req?.protocol || 'http'}://${host}`;
}

// כתובת בלי / בסוף (חוץ מדף הבית) – כך ‎/faq/ ו-‎/faq הם אותו דף
const normPath = (p) => (String(p || '/').replace(/\/+$/, '') || '/');

// הדפים הציבוריים שמוצגים כרגע (דף הבית תמיד; דף של אזור מוסתר – לא)
function landingPages(c = landing.content()) {
  return [{ id: 'home', path: '/' }, ...landing.PAGES.filter((p) => c.pageShown(p.id))];
}

// מה נכנס לראש הדף של כתובת מסוימת – null לכתובת שאינה דף ציבורי (ניהול, מסך, כניסה...)
function headFor(pathname) {
  const path = normPath(pathname);
  const c = landing.content();
  const page = landingPages(c).find((p) => p.path === path);
  if (page) {
    const key = page.id === 'home' ? 'meta' : `meta.${page.id}`;
    const head = { path, title: c.t(key, 'title'), description: c.t(key, 'description') };
    if (page.id === 'faq') {
      head.jsonLd = {
        '@context': 'https://schema.org',
        '@type': 'FAQPage',
        mainEntity: c.items('faq', 'q').map((k) => ({
          '@type': 'Question', name: c.t(k, 'q'), acceptedAnswer: { '@type': 'Answer', text: c.t(k, 'a') },
        })),
      };
    }
    return head;
  }
  if (LEGAL_PATHS[path]) {
    const doc = legal.publicDoc(LEGAL_PATHS[path]);
    if (doc) return { path, title: `${doc.title} – 7-בום`, description: clip(doc.intro, 160) };
  }
  return null;
}

const clip = (s, n) => {
  const t = String(s || '').replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t;
};
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// מחליף את הכותרת והתיאור שב-index.html בשל הדף, ומוסיף כתובת קנונית ו-og:url.
// כתובת שאינה דף ציבורי – ה-HTML נשאר כמו שהוא. החלפה בפונקציה – כדי ש-"$&" וכד' בטקסט לא יתפרשו כתבנית
function injectHead(html, pathname, base) {
  const head = headFor(pathname);
  if (!head) return html;
  const url = base + (head.path === '/' ? '/' : head.path);
  const title = esc(head.title);
  const desc = esc(head.description);
  let out = html
    .replace(/<title>[\s\S]*?<\/title>/, () => `<title>${title}</title>`)
    .replace(/<meta name="description" content="[^"]*">/, () => `<meta name="description" content="${desc}">`)
    .replace(/<meta property="og:title" content="[^"]*">/, () => `<meta property="og:title" content="${title}">`)
    .replace(/<meta property="og:description" content="[^"]*">/, () => `<meta property="og:description" content="${desc}">`)
    .replace(/<meta property="og:image" content="[^"]*">/, () => `<meta property="og:image" content="${esc(base)}/icon-512.png">`);
  const extra = [
    `<link rel="canonical" href="${esc(url)}">`,
    `<meta property="og:url" content="${esc(url)}">`,
    // הנתונים המובנים: "<" נכתב כ-\u003c, כך שטקסט של המנהלת לא יכול לסגור את הבלוק. לא רץ כסקריפט – ה-CSP לא חוסם
    head.jsonLd && `<script type="application/ld+json">${JSON.stringify(head.jsonLd).replace(/</g, '\\u003c')}</script>`,
  ].filter(Boolean).map((l) => `  ${l}\n`).join('');
  out = out.replace('</head>', () => `${extra}</head>`);
  return out;
}

// מפת האתר: הדפים הציבוריים שמוצגים. במצב "בקרוב" – רק דף הבית (שאר הדפים מציגים "בקרוב")
function sitemap(base) {
  const pages = boot.siteConfig().mode === 'soon' ? [{ path: '/' }] : landingPages();
  const urls = pages.map((p) => `  <url><loc>${esc(base + p.path)}</loc></url>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

// ה-API הציבורי (/api/public/) פתוח: המסמכים המשפטיים נטענים ממנו, וגוגל צריך לראות אותם כמו מבקר
function robots(base) {
  return [
    'User-agent: *',
    'Disallow: /admin',
    'Disallow: /api/',
    'Allow: /api/public/',
    'Disallow: /screen/',
    'Disallow: /billing/',
    'Disallow: /reset/',
    'Disallow: /dev/',
    'Disallow: /yemot',
    '',
    `Sitemap: ${base}/sitemap.xml`,
    '',
  ].join('\n');
}

module.exports = { siteUrl, headFor, injectHead, sitemap, robots, landingPages };
