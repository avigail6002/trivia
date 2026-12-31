// הבלוג: ‎/blog (רשימת המאמרים) ו-‎/blog/<slug> (מאמר). התוכן – במסד (services/blogStore.js, נערך בניהול).
// בשביל גוגל ומנועי ה-AI (שחלקם לא מריצים JavaScript) השרת מכניס לתוך ה-HTML לא רק את הכותרת והתיאור אלא את
// המאמר עצמו (בתוך #root – הריאקט מחליף אותו כשהוא עולה, עם אותו תוכן: client/src/pages/Blog.jsx),
// ונתונים מובנים: BlogPosting + BreadcrumbList + FAQPage למאמר, Blog + ItemList לרשימה
const store = require('./blogStore');
const { buttonOf, inline, plain, blockTexts } = require('../shared/blogMarkup.mjs');

const SITE_NAME = '7-בום';
const AUTHOR = 'צוות 7-בום';
// המאמרים שפורסמו, מהחדש לישן
const list = () => store.list();
const get = (slug) => store.bySlug(slug);
const index = () => store.index();
// כתובת מלאה של תמונה (‎/blog-covers/x.jpg → https://site/blog-covers/x.jpg)
const abs = (base, url) => (/^https?:\/\//.test(url) ? url : base + url);

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// הכתובת של דף בבלוג: { kind: 'index' } / { kind: 'article', article } / { kind: 'missing' } / null (לא בבלוג)
function route(path) {
  if (path === '/blog') return { kind: 'index' };
  const m = /^\/blog\/([^/]+)$/.exec(path);
  if (!m) return path.startsWith('/blog/') ? { kind: 'missing' } : null;
  let slug;
  try { slug = decodeURIComponent(m[1]); } catch { return { kind: 'missing' }; }
  const article = get(slug);
  if (article) return { kind: 'article', article };
  // כתובת ישנה של מאמר שהכתובת שלו שונתה – הפניה קבועה לחדשה
  const moved = store.byOldSlug(slug);
  return moved ? { kind: 'moved', to: `/blog/${moved.slug}` } : { kind: 'missing' };
}

// הארגון – ישות אחת בכל האתר (@id זהה לזה שבדף הבית, services/seo.js), ובכל דף בבלוג גם הצומת המלא שלו
const orgRef = (base) => ({ '@id': `${base}/#org` });
function orgNode(base) {
  const email = String(process.env.CONTACT_EMAIL || '').trim();
  return {
    '@type': 'Organization', '@id': `${base}/#org`, name: SITE_NAME, url: `${base}/`,
    logo: { '@type': 'ImageObject', url: `${base}/icon-512.png`, width: 512, height: 512 },
    ...(email ? { email, contactPoint: { '@type': 'ContactPoint', contactType: 'customer support', email, availableLanguage: 'he' } } : {}),
  };
}

function crumbs(base, items) {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: items.map((it, i) => ({ '@type': 'ListItem', position: i + 1, name: it.name, item: base + it.path })),
  };
}

// מה נכנס לראש הדף (כמו headFor ב-services/seo.js) – null לכתובת שאינה בבלוג
function headFor(path, base) {
  const r = route(path);
  if (!r) return null;
  if (r.kind === 'moved') return { path, redirect: r.to, noindex: true };
  if (r.kind === 'missing') return { path, title: `הדף לא נמצא – הבלוג של ${SITE_NAME}`, description: index().description, noindex: true, status: 404 };
  if (r.kind === 'index') {
    const items = list();
    return {
      path,
      title: index().metaTitle,
      description: index().description,
      jsonLd: {
        '@context': 'https://schema.org',
        '@graph': [
          {
            '@type': 'Blog', '@id': `${base}/blog#blog`, name: index().title, description: index().description,
            url: `${base}/blog`, inLanguage: 'he-IL', publisher: orgRef(base),
            blogPost: items.map((a) => ({ '@type': 'BlogPosting', headline: a.title, url: `${base}/blog/${a.slug}`, datePublished: a.published, dateModified: a.updated || a.published })),
          },
          crumbs(base, [{ name: 'דף הבית', path: '/' }, { name: 'בלוג', path: '/blog' }]),
          orgNode(base),
        ],
      },
    };
  }
  const a = r.article;
  const url = `${base}/blog/${a.slug}`;
  const image = a.image
    ? { url: abs(base, a.image), width: a.image_w || undefined, height: a.image_h || undefined, alt: a.image_alt || a.title }
    : { url: `${base}/icon-512.png`, width: 512, height: 512, alt: SITE_NAME };
  const words = [a.summary, ...a.sections.flatMap((s) => [s.h, ...s.blocks.flatMap(blockTexts)]), ...(a.faq || []).flatMap((f) => [f.q, f.a])]
    .map(plain).join(' ').split(/\s+/).filter(Boolean).length;
  const graph = [
    {
      '@type': 'BlogPosting',
      '@id': `${url}#article`,
      headline: a.title,
      description: a.description,
      abstract: plain(a.summary),
      url,
      mainEntityOfPage: url,
      inLanguage: 'he-IL',
      datePublished: a.published,
      dateModified: a.updated || a.published,
      keywords: (a.keywords || []).join(', '),
      wordCount: words,
      timeRequired: `PT${a.minutes}M`,
      image: { '@type': 'ImageObject', url: image.url, width: image.width, height: image.height, caption: image.alt },
      author: orgRef(base),
      publisher: orgRef(base),
      isPartOf: { '@id': `${base}/blog#blog` },
      articleSection: 'מדריכים',
    },
    orgNode(base),
    crumbs(base, [{ name: 'דף הבית', path: '/' }, { name: 'בלוג', path: '/blog' }, { name: a.title, path: `/blog/${a.slug}` }]),
  ];
  if (a.faq?.length) {
    graph.push({
      '@type': 'FAQPage',
      mainEntity: a.faq.map((f) => ({ '@type': 'Question', name: plain(f.q), acceptedAnswer: { '@type': 'Answer', text: plain(f.a) } })),
    });
  }
  return {
    path,
    title: a.metaTitle || a.title,
    description: a.description,
    type: 'article',
    published: a.published,
    modified: a.updated || a.published,
    image: a.image ? image : null,
    keywords: a.keywords,
    jsonLd: { '@context': 'https://schema.org', '@graph': graph },
  };
}

// ---------- המאמר כ-HTML (לסורקים, לפני שהריאקט עולה) ----------

const inlineHtml = (text) => inline(text).map((p) => {
  if (p.t === 'b') return `<strong>${esc(p.v)}</strong>`;
  if (p.t === 'a') return `<a href="${esc(p.href)}"${p.internal ? '' : ' rel="noopener"'}>${esc(p.v)}</a>`;
  return esc(p.v);
}).join('');

function blockHtml(b) {
  const button = b.p && buttonOf(b.p);
  if (button) return `<p class="ln-blog-go"><a href="${esc(button.href)}" class="ln-btn ln-btn-primary">${esc(button.v)}</a></p>`;
  if (b.p) return `<p>${inlineHtml(b.p)}</p>`;
  if (b.ul) return `<ul>${b.ul.map((t) => `<li>${inlineHtml(t)}</li>`).join('')}</ul>`;
  if (b.ol) return `<ol>${b.ol.map((t) => `<li>${inlineHtml(t)}</li>`).join('')}</ol>`;
  if (b.tip) return `<aside class="ln-blog-tip"><strong>טיפ:</strong> ${inlineHtml(b.tip)}</aside>`;
  if (b.table) {
    return `<div class="ln-blog-table"><table><thead><tr>${b.table.head.map((h) => `<th scope="col">${inlineHtml(h)}</th>`).join('')}</tr></thead>`
      + `<tbody>${b.table.rows.map((r) => `<tr>${r.map((c) => `<td>${inlineHtml(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  }
  return '';
}

const dateHe = (iso) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('he-IL', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

// הכרטיס של המשחק המוכן שבמאמר (בדפדפן – PromoCard)
function promoHtml(a) {
  const p = a.promo_pack ? require('./promos').card(a.promo_pack) : null;
  return p ? `<aside><h2>${esc(p.title)}</h2><p>${esc(p.text)}</p></aside>` : '';
}

function articleHtml(a) {
  const related = (a.related || []).map(get).filter(Boolean);
  return [
    `<nav class="ln-crumbs" aria-label="פירורי לחם"><ol><li><a href="/">דף הבית</a></li><li><a href="/blog">בלוג</a></li><li aria-current="page">${esc(a.title)}</li></ol></nav>`,
    '<article class="ln-blog-article">',
    `<header><h1 class="ln-h1 ln-blog-title">${esc(a.title)}</h1>`,
    `<p class="ln-blog-meta">${esc(AUTHOR)} · <time datetime="${esc(a.published)}">${esc(dateHe(a.published))}</time>`
      + `${a.updated && a.updated !== a.published ? ` · עודכן <time datetime="${esc(a.updated)}">${esc(dateHe(a.updated))}</time>` : ''} · ${a.minutes} דקות קריאה</p></header>`,
    a.image ? `<figure class="ln-blog-cover"><img src="${esc(a.image)}" alt="${esc(a.image_alt || a.title)}"${a.image_w ? ` width="${a.image_w}" height="${a.image_h}"` : ''}></figure>` : '',
    `<div class="ln-blog-summary"><h2>התשובה הקצרה</h2><p>${inlineHtml(a.summary)}</p></div>`,
    `<nav class="ln-blog-toc" aria-label="תוכן העניינים"><h2>במאמר</h2><ol>${a.sections.map((s) => `<li><a href="#${esc(s.id)}">${esc(s.h)}</a></li>`).join('')}${a.faq?.length ? '<li><a href="#faq">שאלות נפוצות</a></li>' : ''}</ol></nav>`,
    promoHtml(a),
    ...a.sections.map((s) => `<section id="${esc(s.id)}"><h2>${esc(s.h)}</h2>${s.blocks.map(blockHtml).join('')}</section>`),
    a.faq?.length ? `<section id="faq" class="ln-blog-faq"><h2>שאלות נפוצות</h2>${a.faq.map((f) => `<h3>${inlineHtml(f.q)}</h3><p>${inlineHtml(f.a)}</p>`).join('')}</section>` : '',
    '</article>',
    related.length ? `<aside class="ln-blog-related"><h2>עוד מהבלוג</h2><ul>${related.map((r) => `<li><a href="/blog/${esc(r.slug)}">${esc(r.title)}</a></li>`).join('')}</ul></aside>` : '',
  ].join('\n');
}

function indexHtml() {
  return [
    '<nav class="ln-crumbs" aria-label="פירורי לחם"><ol><li><a href="/">דף הבית</a></li><li aria-current="page">בלוג</li></ol></nav>',
    `<h1 class="ln-h1 ln-blog-title">${esc(index().title)}</h1>`,
    `<p class="ln-lead">${esc(index().lead)}</p>`,
    ...[list()].map(([top, ...rest]) => (top ? card(top, true) : '') + `<ul class="ln-blog-list">${rest.map((a) => `<li>${card(a)}</li>`).join('')}</ul>`),
  ].join('\n');
}
// כרטיס בדף הבלוג (IndexCard ב-client/src/pages/Blog.jsx)
function card(a, top = false) {
  return `<article class="ln-blog-card${top ? ' is-top' : ''}">${a.image ? `<img class="ln-blog-thumb" src="${esc(a.image)}" alt="" loading="${top ? 'eager' : 'lazy'}"${a.image_w ? ` width="${a.image_w}" height="${a.image_h}"` : ''}>` : ''}<h2><a href="/blog/${esc(a.slug)}">${esc(a.title)}</a></h2><p>${esc(a.excerpt)}</p>`
      + `<p class="ln-blog-meta"><time datetime="${esc(a.published)}">${esc(dateHe(a.published))}</time> · ${a.minutes} דקות קריאה</p></article>`;
}

// התוכן של דף בבלוג (בלי הסרגל והתחתית – אותם מוסיף services/prerender.js)
function innerHtml(path) {
  const r = route(path);
  if (!r || r.kind === 'missing') return null;
  return r.kind === 'index' ? indexHtml() : articleHtml(r.article);
}

// מפת האתר: הבלוג וכל המאמרים, עם תאריך העדכון
function sitemapEntries() {
  const items = list();
  const newest = items.reduce((m, a) => ((a.updated || a.published) > m ? a.updated || a.published : m), '');
  return [{ path: '/blog', lastmod: newest }, ...items.map((a) => ({ path: `/blog/${a.slug}`, lastmod: a.updated || a.published }))];
}

module.exports = { inlineHtml, list, get, index, route, headFor, innerHtml, sitemapEntries, orgNode };
