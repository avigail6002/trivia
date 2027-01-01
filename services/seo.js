// קידום בגוגל: לכל דף ציבורי כתובת משלו, ובתוך ה-HTML שהשרת שולח (לפני שהריאקט עולה) –
// הכותרת והתיאור של הדף (נערכים בניהול ← דף הנחיתה ← "גוגל ושיתוף"), כתובת קנונית ותגיות השיתוף (og).
// בדף השאלות הנפוצות גם נתונים מובנים (FAQPage) – כך גוגל מבין שאלה ותשובה.
// בנוסף: ‎/sitemap.xml (רק הדפים שמוצגים כרגע) ו-‎/robots.txt (בלי אזור הניהול, ה-API הפרטי ומסכי המשחק)
const landing = require('./landing');
const legal = require('./legal');
const boot = require('./boot');
const blog = require('./blog');
const prerender = require('./prerender');
const products = require('./products');
const { isArea } = require('./sitePaths');
const { plain } = require('../shared/blogMarkup.mjs');

const LEGAL_PATHS = { '/terms': 'terms', '/privacy': 'privacy', '/accessibility': 'accessibility' };
// דפי הכניסה: כותרת משלהם, אבל לא לאינדקס (אין בהם תוכן לחיפוש) – הקישורים מהם כן נסרקים
const AUTH_PAGES = { '/login': 'login.page', '/signup': 'signup.page', '/forgot': 'forgot.page' };
// אזורים פרטיים: לא לאינדקס בכלל (robots.txt לבד לא מונע הופעה של הכתובת בגוגל). דפי הלקוח – services/sitePaths.js
const PRIVATE_PREFIXES = ['/admin', '/screen/', '/billing/', '/reset/', '/dev/'];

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
function headFor(pathname, base = '') {
  const path = normPath(pathname);
  // הבלוג (services/blog.js) – במצב "בקרוב" הוא סגור כמו שאר דפי האתר
  if (path === '/blog' || path.startsWith('/blog/')) return boot.siteConfig().mode === 'soon' ? null : blog.headFor(path, base);
  const c = landing.content();
  if (AUTH_PAGES[path]) return { path, title: `${c.t(AUTH_PAGES[path], 'title')} – 7-בום`, description: c.t('meta', 'description'), noindex: true };
  const page = landingPages(c).find((p) => p.path === path);
  if (page) {
    const key = page.id === 'home' ? 'meta' : `meta.${page.id}`;
    const head = { path, title: c.t(key, 'title'), description: c.t(key, 'description') };
    // דף הבית: מי אנחנו (Organization), מה האתר (WebSite) ומה המוצר – עוזר לגוגל ולמנועי ה-AI לזהות את המותג
    if (page.id === 'home') {
      head.jsonLd = {
        '@context': 'https://schema.org',
        '@graph': [
          { ...blog.orgNode(base), description: c.t(key, 'description') },
          { '@type': 'WebSite', '@id': `${base}/#site`, name: '7-בום', alternateName: ['7 בום', '7בום', 'שבע בום', 'play7boom'], url: `${base}/`, inLanguage: 'he-IL', publisher: { '@id': `${base}/#org` } },
          {
            '@type': 'SoftwareApplication', name: '7-בום', applicationCategory: 'GameApplication', operatingSystem: 'Web',
            url: `${base}/`, description: c.t(key, 'description'), inLanguage: 'he-IL', publisher: { '@id': `${base}/#org` },
            ...offers(),
          },
        ],
      };
    }
    // עמוד המחירים: השירות וההצעות שלו – אותן חבילות שמוצגות בדף
    if (page.id === 'pricing') {
      const url = `${base}/pricing`;
      const list = [
        ...(c.trial > 0 && c.show('pricing.trial') ? [{ name: c.t('pricing.trial', 'title'), description: c.t('pricing.trial', 'text'), max_players: c.trial, price_agorot: 0 }] : []),
        ...products.publicOffers(),
      ];
      head.jsonLd = {
        '@context': 'https://schema.org', '@type': 'Service', name: head.title.split(' | ')[0], serviceType: 'משחק טריוויה לאירועים', url,
        description: head.description, provider: blog.orgNode(base),
        offers: list.map((p) => ({
          '@type': 'Offer', name: p.name, ...(p.description || p.per ? { description: [p.description, p.per].filter(Boolean).join(', ') } : {}), price: (p.price_agorot / 100).toFixed(2), priceCurrency: 'ILS', url,
          ...(p.max_players ? { eligibleQuantity: { '@type': 'QuantitativeValue', maxValue: p.max_players, unitText: 'משתתפים' } } : {}),
        })),
      };
    }
    if (page.id === 'faq') {
      head.jsonLd = {
        '@context': 'https://schema.org',
        '@type': 'FAQPage',
        mainEntity: c.items('faq', 'q').map((k) => ({
          '@type': 'Question', name: c.t(k, 'q'), acceptedAnswer: { '@type': 'Answer', text: plain(c.t(k, 'a')) },
        })),
      };
    }
    return head;
  }
  if (LEGAL_PATHS[path]) {
    const doc = legal.publicDoc(LEGAL_PATHS[path]);
    if (doc) return { path, title: `${doc.title} – 7-בום`, description: clip(doc.intro, 150) };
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
  const head = headFor(pathname, base);
  if (!head) {
    return pageStatus(pathname, null).status === 404 ? html.replace(/<title>[\s\S]*?<\/title>/, '<title>הדף לא נמצא | 7-בום</title>') : html;
  }
  const url = base + (head.path === '/' ? '/' : head.path);
  const title = esc(head.title);
  const desc = esc(head.description);
  let out = html
    .replace(/<title>[\s\S]*?<\/title>/, () => `<title>${title}</title>`)
    .replace(/<meta name="description" content="[^"]*">/, () => `<meta name="description" content="${desc}">`)
    .replace(/<meta property="og:title" content="[^"]*">/, () => `<meta property="og:title" content="${title}">`)
    .replace(/<meta property="og:description" content="[^"]*">/, () => `<meta property="og:description" content="${desc}">`)
    .replace(/<meta property="og:image" content="[^"]*">/, () => `<meta property="og:image" content="${esc(head.image?.url || `${base}/og.jpg`)}">`)
    .replace(/<meta property="og:type" content="[^"]*">/, () => `<meta property="og:type" content="${head.type === 'article' ? 'article' : 'website'}">`);
  const extra = [
    !head.noindex && `<link rel="canonical" href="${esc(url)}">`,
    !head.noindex && `<meta property="og:url" content="${esc(url)}">`,
    '<meta property="og:locale" content="he_IL">',
    '<meta property="og:site_name" content="7-בום">',
    // תמונת השיתוף: השער של המאמר, ובשאר הדפים ‎/og.jpg. שתיהן רחבות – כרטיס שיתוף גדול
    '<meta name="twitter:card" content="summary_large_image">',
    !head.image && '<meta property="og:image:width" content="1200">',
    !head.image && '<meta property="og:image:height" content="630">',
    head.image?.width && `<meta property="og:image:width" content="${head.image.width}">`,
    head.image?.height && `<meta property="og:image:height" content="${head.image.height}">`,
    head.image && `<meta property="og:image:alt" content="${esc(head.image.alt)}">`,
    `<link rel="alternate" type="application/rss+xml" title="הבלוג של 7-בום" href="${esc(base)}/blog/rss.xml">`,
    head.noindex && '<meta name="robots" content="noindex, follow">',
    head.published && `<meta property="article:published_time" content="${esc(head.published)}">`,
    head.modified && `<meta property="article:modified_time" content="${esc(head.modified)}">`,
    // הנתונים המובנים: "<" נכתב כ-\u003c, כך שטקסט של המנהלת לא יכול לסגור את הבלוק. לא רץ כסקריפט – ה-CSP לא חוסם
    head.jsonLd && `<script type="application/ld+json">${JSON.stringify(head.jsonLd).replace(/</g, '\\u003c')}</script>`,
  ].filter(Boolean).map((l) => `  ${l}\n`).join('');
  out = out.replace('</head>', () => `${extra}</head>`);
  // התוכן של הדף עצמו בתוך #root (services/prerender.js) – גם סורק שלא מריץ JavaScript (חלק ממנועי ה-AI) קורא אותו
  // במצב "בקרוב" הדפים סגורים לציבור – בלי התוכן
  const body = head.noindex || boot.siteConfig().mode === 'soon' ? null : prerender.bodyHtml(head.path);
  if (body) {
    out = out.replace('<div id="root"></div>', () => `<div id="root">${body}</div>`);
    // בלי JavaScript התוכן הזה הוא הדף, ולכן הוא מוצג
    out = out.replace('</head>', () => '  <noscript><style>.ln-root[data-pre] * { visibility: visible !important; animation: none !important; }</style></noscript>\n</head>');
  }
  return out;
}

// מפת האתר: הדפים הציבוריים שמוצגים. במצב "בקרוב" – רק דף הבית (שאר הדפים מציגים "בקרוב")
function sitemap(base) {
  const soon = boot.siteConfig().mode === 'soon';
  const pages = soon ? [{ path: '/' }] : [...landingPages(), ...blog.sitemapEntries(), { path: '/terms' }, { path: '/privacy' }, { path: '/accessibility' }];
  const urls = pages.map((p) => `  <url><loc>${esc(base + p.path)}</loc>${p.lastmod ? `<lastmod>${esc(p.lastmod)}</lastmod>` : ''}</url>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

// ה-API הציבורי (/api/public/) פתוח: המסמכים המשפטיים נטענים ממנו, וגוגל צריך לראות אותם כמו מבקר.
// הדפים הפרטיים (האזור האישי, הניהול, המסכים, איפוס סיסמה) לא נחסמים כאן בכוונה: כדי שגוגל יוציא כתובת מהחיפוש הוא חייב
// להיכנס אליה ולראות את ה-noindex שלה (pageStatus). כתובת חסומה עלולה להופיע בגוגל כשורה ריקה. המידע עצמו מוגן ב-API
// מנועי ה-AI מקבלים קבוצה מפורשת (אותם כללים): קבוצה עם שם לא יורשת את "*", ולכן הכללים חוזרים בכל אחת
const AI_BOTS = ['GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'ClaudeBot', 'Claude-SearchBot', 'PerplexityBot', 'Google-Extended', 'Applebot-Extended'];
const RULES = ['Allow: /', 'Disallow: /api/', 'Allow: /api/public/', 'Disallow: /yemot'];
function robots(base) {
  return [
    'User-agent: *', ...RULES, '',
    ...AI_BOTS.map((b) => `User-agent: ${b}`), ...RULES, '',
    `Sitemap: ${base}/sitemap.xml`,
    '',
  ].join('\n');
}

// הסטטוס והנחיית הסורקים (X-Robots-Tag) של דף שהשרת מגיש מתוך index.html:
// אזור פרטי – noindex, nofollow; דף ציבורי – 200 (או 404 של מאמר חסר); כתובת שאינה דף (או דף מוסתר, למשל המחירים) – 404
function pageStatus(pathname, head) {
  const path = normPath(pathname);
  if (isArea(path) || PRIVATE_PREFIXES.some((p) => path === p.replace(/\/$/, '') || path.startsWith(p.endsWith('/') ? p : `${p}/`))) return { status: 200, robots: 'noindex, nofollow' };
  if (head) return { status: head.status || 200, robots: head.noindex ? 'noindex, follow' : null };
  return { status: 404, robots: 'noindex, follow' };
}

// המחירים כנתונים מובנים (AggregateOffer) – רק כשהחבילות מוצגות באתר (ההגדרה בניהול), מהחבילות הפעילות
function offers() {
  try {
    if (!landing.showPricing()) return {};
    const prices = products.listActive().map((p) => (Number(p.price_agorot) || 0) / 100).filter((p) => p > 0);
    if (!prices.length) return {};
    return { offers: { '@type': 'AggregateOffer', priceCurrency: 'ILS', lowPrice: Math.min(...prices), highPrice: Math.max(...prices), offerCount: prices.length } };
  } catch { return {}; }
}

// ‎/llms.txt – תקציר של האתר למנועי AI (ChatGPT, Perplexity, Gemini…): מה זה 7-בום, הדפים החשובים והמאמרים
function llms(base) {
  const c = landing.content();
  const pages = landingPages(c).filter((p) => p.id !== 'home');
  return [
    '# 7-בום',
    '',
    `> ${c.t('meta', 'description')}`,
    '',
    '7-בום הוא משחק טריוויה חי לשמחות ולמפגשים (שבע ברכות, בר מצווה ובת מצווה, מפגשים משפחתיים, חגים ובתי ספר).',
    'השאלות, הרמזים והניקוד מוקרנים על מסך אחד מהמחשב של המארגנים, וכל משתתף עונה בשיחת טלפון רגילה במקשי הטלפון –',
    'בלי אפליקציה ובלי אינטרנט אצל המשתתפים.',
    'סוגי שאלות: אמריקאית, מספרית (ניקוד לפי דיוק), סקר, שאלת הבום (מספר סודי לפי חם וקר), שדה מוקשים, ניחוש מילה, ושאלות קבוצתיות אש נגד קרח.',
    'ההרשמה והבנייה של המשחק נעשות באתר; רק מי שמארגן את המשחק נרשם.',
    '',
    '## עובדות קצרות',
    '',
    ...facts(c).map((f) => `- ${f}`),
    '',
    ...priceLines(c, base),
    '## דפים',
    '',
    `- [דף הבית](${base}/): ${c.t('meta', 'description')}`,
    ...pages.map((p) => `- [${c.t(`nav.${p.id}`)}](${base}${p.path}): ${c.t(`meta.${p.id}`, 'description')}`),
    `- [בלוג](${base}/blog): ${blog.index().description}`,
    '',
    '## מאמרים',
    '',
    ...blog.list().map((a) => `- [${a.title}](${base}/blog/${a.slug}): ${a.description}`),
    '',
    '## מסמכים',
    '',
    `- [תנאי שימוש](${base}/terms)`,
    `- [מדיניות פרטיות](${base}/privacy)`,
    `- [הצהרת נגישות](${base}/accessibility)`,
    '',
  ].join('\n');
}

// המחירים ל-llms.txt – רק כשעמוד המחירים מוצג
function priceLines(c, base) {
  if (!c.pageShown('pricing')) return [];
  const list = products.publicOffers();
  const line = (p) => `- ${p.name}: ${p.price} ₪${p.per ? ` ${p.per}` : ''}${p.max_players ? `, עד ${p.max_players} משתתפים` : ''}`;
  const trial = c.trial > 0 && c.show('pricing.trial') ? [line({ name: c.t('pricing.trial', 'title'), price: '0', max_players: c.trial })] : [];
  if (!trial.length && !list.length) return [];
  return ['## מחירים', '', ...trial, ...list.map(line), ...(c.show('pricing.note') ? ['', c.t('pricing.note').replace(/\s+/g, ' ')] : []), '', `המחירים המעודכנים: ${base}/pricing`, ''];
}

// עובדות קצרות ל-llms.txt – מתוך ההגדרות והמוצרים הפעילים, כך שהן תמיד נכונות
function facts(c) {
  const out = [
    'משחקים מכל טלפון שאפשר להתקשר ממנו ולהקיש ספרות: כשר, קווי או חכם.',
    'המשתתפים לא צריכים אינטרנט, סמארטפון, אפליקציה או הרשמה – רק שיחת טלפון וקוד המשחק שעל המסך.',
    'כדי להקרין צריך מחשב עם דפדפן, מחובר למקרן או לטלוויזיה (רק הוא צריך חיבור לרשת).',
    'אפשר לכתוב שאלות משלכם, לייבא מקובץ אקסל או CSV, או להעתיק מרשימות רעיונות מוכנות.',
    'הממשק כולו בעברית.',
  ];
  try {
    const max = Math.max(0, ...products.listActive().map((p) => Number(p.max_players) || 0));
    if (max > 0) out.push(`משחק אחד: מ-2 משתתפים ועד ${max} משתתפים, לפי החבילה.`);
  } catch { /* בלי המוצרים – בלי השורה */ }
  const trial = Number(landing.publicView().trial_players) || 0;
  if (trial > 0) out.push(`יש ניסיון חינם עד ${trial} משתתפים.`);
  const email = boot.siteConfig().contact;
  if (email) out.push(`יצירת קשר: ${email} או ${'/contact'} באתר.`);
  return out;
}

// פיד RSS של הבלוג
function rss(base) {
  const items = blog.list().map((a) => [
    '    <item>',
    `      <title>${esc(a.title)}</title>`,
    `      <link>${esc(`${base}/blog/${a.slug}`)}</link>`,
    `      <guid isPermaLink="true">${esc(`${base}/blog/${a.slug}`)}</guid>`,
    `      <pubDate>${new Date(`${a.published}T08:00:00Z`).toUTCString()}</pubDate>`,
    `      <description>${esc(a.description)}</description>`,
    '    </item>',
  ].join('\n')).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0">\n  <channel>\n    <title>${esc(blog.index().title)}</title>\n    <link>${esc(base)}/blog</link>\n`
    + `    <description>${esc(blog.index().description)}</description>\n    <language>he</language>\n${items}\n  </channel>\n</rss>\n`;
}

module.exports = { siteUrl, headFor, injectHead, sitemap, robots, landingPages, llms, rss, pageStatus };
