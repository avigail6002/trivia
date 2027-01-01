// התוכן של הדפים הציבוריים כ-HTML פשוט, בתוך #root – בשביל סורקים שלא מריצים JavaScript (חלק ממנועי ה-AI:
// GPTBot, ClaudeBot, PerplexityBot…) ובשביל הצצה ראשונה של גוגל. הריאקט (createRoot) מחליף את התוכן הזה כשהוא עולה,
// ולכן כאן רק מבנה סמנטי עם אותן מחלקות כמו בריאקט (Landing.jsx, Blog.jsx, Legal.jsx) – בלי אנימציות ובלי טפסים.
// הטקסטים – מאותו מקור כמו בדפדפן: landing.content() (כולל השינויים של המנהלת), legal.publicDoc() ו-shared/blog-articles.json
const landing = require('./landing');
const legal = require('./legal');
const blog = require('./blog');
const products = require('./products');

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const LEGAL_PATHS = { '/terms': 'terms', '/privacy': 'privacy', '/accessibility': 'accessibility' };

function shell(c, inner, mainClass = 'ln-wrap') {
  const pages = landing.PAGES.filter((p) => c.pageShown(p.id));
  const nav = [...pages.filter((p) => p.menu && c.show(`nav.${p.id}`)).map((p) => `<a href="${esc(p.path)}">${esc(c.t(`nav.${p.id}`))}</a>`),
    c.show('nav.blog') ? `<a href="/blog">${esc(c.t('nav.blog'))}</a>` : ''].join('');
  const articles = blog.list().map((a) => `<a href="/blog/${esc(a.slug)}">${esc(a.title)}</a>`).join('');
  // data-pre: המבקר לא רואה את הגרסה הפשוטה הזו לפני שהאתר עולה, רק את צבע הסרגל והרקע (landing.css)
  return '<div class="ln-root" data-pre dir="rtl" lang="he">'
    + `<header class="ln-header"><div class="ln-wrap ln-header-in ln-header-site"><a href="/" class="ln-brand">7-בום</a><nav class="ln-nav ln-nav-pages" aria-label="ניווט ראשי">${nav}</nav>`
    + `<div class="ln-nav ln-nav-account"><a href="/login">${esc(c.t('nav.login'))}</a><a href="/signup" class="ln-btn ln-btn-primary ln-btn-sm">${esc(c.t('nav.signup'))}</a></div></div></header>`
    + `<main id="main" class="${mainClass}">${inner}</main>`
    + '<footer class="ln-footer"><div class="ln-wrap ln-footer-in">'
    + `<nav class="ln-footer-nav" aria-label="דפי האתר"><a href="/">${esc(c.t('footer.links', 'home'))}</a>${pages.map((p) => `<a href="${esc(p.path)}">${esc(c.t(`nav.${p.id}`))}</a>`).join('')}<a href="/blog">${esc(c.t('footer.links', 'blog'))}</a></nav>`
    + `<nav class="ln-footer-nav" aria-label="מאמרים">${articles}</nav>`
    + `<nav class="ln-footer-nav" aria-label="מסמכים"><a href="/terms">${esc(c.t('footer.links', 'terms'))}</a><a href="/privacy">${esc(c.t('footer.links', 'privacy'))}</a><a href="/accessibility">הצהרת נגישות</a></nav>`
    + `${c.show('footer.copy') ? `<p class="ln-copy">${esc(c.t('footer.copy').replaceAll('{year}', String(new Date().getFullYear())))}</p>` : ''}`
    + '</div></footer></div>';
}

const sec = (id, title, body, alt = false) => `<section class="ln-section${alt ? ' ln-section-alt' : ''}" id="${id}"><div class="ln-wrap">${title}${body}</div></section>`;
const lead = (c, key) => (c.show(key) ? `<p class="ln-lead">${esc(c.t(key))}</p>` : '');

// מהבלוג – שלושת המאמרים החדשים (גם בדף הבית בריאקט: BlogTeaser ב-Landing.jsx)
function blogTeaser() {
  if (!blog.list().length) return '';
  return sec('blog-teaser', '<h2 class="ln-h2">מהבלוג</h2>',
    `<ul class="ln-blog-list">${blog.list().slice(0, 3).map((a) => `<li><article class="ln-blog-card"><h3><a href="/blog/${esc(a.slug)}">${esc(a.title)}</a></h3><p>${esc(a.excerpt)}</p></article></li>`).join('')}</ul>`
    + '<p><a href="/blog">לכל המאמרים</a></p>');
}

function home(c) {
  const hero = `<section class="ln-hero"><div class="ln-wrap ln-hero-in"><h1 class="ln-h1">${esc(c.t('hero.title'))}</h1>`
    + `${c.show('hero.sub') ? `<p class="ln-hero-sub">${esc(c.t('hero.sub'))}</p>` : ''}`
    + `<div class="ln-cta">${c.show('hero.cta') ? `<a href="/signup" class="ln-btn ln-btn-primary ln-btn-lg">${esc(c.t('hero.cta'))}</a>` : ''}</div></div></section>`;
  const types = ['boom', 'mines', 'teams', 'word'].filter((k) => c.show(`boom.${k}`));
  const unique = c.section('boom') && c.section('unique') && types.length
    ? sec('unique', `<h2 class="ln-h2">${esc(c.t('unique.title'))}</h2>`, lead(c, 'unique.lead')
      + `<ul>${types.map((k) => `<li><h3><a href="/boom">${esc(c.t(`boom.${k}`, 'title'))}</a></h3><p>${esc(c.t(`boom.${k}`, 'short'))}</p></li>`).join('')}</ul>`)
    : '';
  const features = c.section('features') && c.items('features').length
    ? sec('features', `<h2 class="ln-h2">${esc(c.t('features.title'))}</h2>`,
      `<ul class="ln-features">${c.items('features').map((k) => `<li class="ln-feature"><h3>${esc(c.t(k, 'title'))}</h3><p>${esc(c.t(k, 'text'))}</p></li>`).join('')}</ul>`, true)
    : '';
  const pages = landing.PAGES.filter((p) => p.explore && c.pageShown(p.id));
  const explore = c.section('explore') && pages.length
    ? sec('more', `<h2 class="ln-h2">${esc(c.t('explore.title'))}</h2>`,
      `<ul class="ln-explore">${pages.map((p) => `<li><a href="${esc(p.path)}" class="ln-explore-card"><h3>${esc(c.t(`nav.${p.id}`))}</h3><p>${esc(c.t(`meta.${p.id}`, 'description'))}</p></a></li>`).join('')}</ul>`)
    : '';
  const promo = c.pageShown('promo') && c.show('promo.chip')
    ? `<p><a href="/ready-games">${esc(c.t('nav.promo'))}</a></p>`
    : '';
  return hero + promo + unique + features + explore + blogTeaser();
}

// החבילות והמחירים: מהמוצרים הפעילים בכל בקשה, ולכן שינוי מחיר בניהול מופיע כאן מיד. אותו מבנה כמו Pricing ב-Landing.jsx
function pricing(c) {
  const list = products.publicOffers();
  const card = (kind, players, name, price, per, text, href, cta) => `<article class="ln-price-card ln-price-${esc(kind)}"><h2 class="ln-price-head">${players ? `<span class="ln-price-players">${esc(players)}</span> ` : ''}<span class="ln-price-name">${esc(name)}</span></h2>`
    + `<p class="ln-price"><span class="ln-price-num">${esc(price)}</span> ₪${per ? `<span class="ln-price-per"> ${esc(per)}</span>` : ''}</p>${text ? `<p class="ln-price-desc">${esc(text)}</p>` : ''}<a href="${esc(href)}"${href === '/signup' ? '' : ' rel="nofollow"'}>${esc(cta)}</a></article>`;
  const trial = c.trial > 0 && c.show('pricing.trial')
    ? card('trial', c.t('pricing.trial', 'meta'), c.t('pricing.trial', 'title'), '0', '', c.t('pricing.trial', 'text'), '/signup', c.t('pricing.trial', 'cta')) : '';
  return sec('pricing', `<h1 class="ln-h2 ln-page-title">${esc(c.t('pricing.title'))}</h1>`, lead(c, 'pricing.lead')
    + `<div class="ln-price-grid">${trial}${list.map((p) => card(p.kind, p.max_players ? c.t('pricing.cta', 'players').replaceAll('{players}', String(p.max_players)) : '', p.name, p.price, p.per, p.description,
      `/account?${p.coupon_only ? 'request' : 'buy'}=${p.id}`, c.t('pricing.cta'))).join('')}</div>`
    + (list.some((p) => p.coupon_only) ? `<p class="ln-pay-line">${esc(c.t('pricing.transfer', 'note'))}</p>` : '')
    + (c.show('pricing.org') ? `<p class="ln-price-org">${esc(c.t('pricing.org'))} ${esc(c.t('pricing.org', 'after'))} <a href="/contact?topic=org">${esc(c.t('pricing.org', 'link'))}</a></p>` : '')
    + (c.show('pricing.note') ? `<p class="ln-small">${esc(c.t('pricing.note'))}</p>` : ''));
}

const PAGE = {
  how: (c) => sec('how', `<h1 class="ln-h2 ln-page-title">${esc(c.t('how.title'))}</h1>`, lead(c, 'how.lead')
    + `<ol class="ln-steps">${c.items('how').map((k) => `<li class="ln-step"><h2>${esc(c.t(k, 'title'))}</h2><p>${esc(c.t(k, 'text'))}</p></li>`).join('')}</ol>`),
  boom: (c) => sec('boom', `<h1 class="ln-h2 ln-page-title">${esc(c.t('boom.title'))}</h1>`, lead(c, 'boom.lead')
    + ['boom', 'mines', 'teams', 'word'].filter((k) => c.show(`boom.${k}`)).map((k) => {
      const key = `boom.${k}`;
      const steps = ['s1', 's2', 's3', 's4'].map((s) => c.t(key, s)).filter(Boolean);
      return `<article class="ln-qcard"><h2>${esc(c.t(key, 'title'))}</h2><p>${esc(c.t(key, 'tag'))}</p><p>${esc(c.t(key, 'text'))}</p>`
        + `${steps.length ? `<ol>${steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>` : ''}</article>`;
    }).join('')
    + (c.show('boom.groups') ? `<h2>${esc(c.t('boom.groups', 'title'))}</h2><p>${esc(c.t('boom.groups', 'text'))} <a href="/contact">${esc(c.t('boom.groups', 'link'))}</a></p>` : '')),
  promo: (c) => sec('promo', `<h1 class="ln-h2 ln-page-title">${esc(c.t('promo.title'))}</h1>`, lead(c, 'promo.lead')
    + `<ul>${require('./promos').home().map((p) => `<li><h2>${esc(p.title)}</h2><p>${esc(p.text)}</p>${p.games ? `<ul>${p.games.map((g) => `<li><b>${esc(g.title)}</b> ${esc(g.text)}</li>`).join('')}</ul>` : ''}</li>`).join('')}</ul>`),
  institutions: (c) => {
    const cards = (prefix) => `<ul class="ln-features">${c.items(prefix).map((k) => `<li class="ln-feature"><h3>${esc(c.t(k, 'title'))}</h3><p>${esc(c.t(k, 'text'))}</p></li>`).join('')}</ul>`;
    const h2 = (key) => `<h2 class="ln-h2">${esc(c.t(key))}</h2>`;
    return sec('institutions', `<h1 class="ln-h2 ln-page-title">${esc(c.t('institutions.title'))}</h1>`, lead(c, 'institutions.lead')
      + `<p><a href="/contact?topic=org">${esc(c.t('institutions.cta'))}</a></p>${h2('institutions.why')}${cards('institutions')}${h2('institutions.steps')}${cards('institutions.how')}${h2('institutions.run')}${cards('institutions.run')}`
      + `${h2('institutions.faq')}${c.items('institutions.faq', 'q').map((k) => `<h3>${esc(c.t(k, 'q'))}</h3><p>${blog.inlineHtml(c.t(k, 'a'))}</p>`).join('')}`);
  },
  faq: (c) => sec('faq', `<h1 class="ln-h2 ln-page-title">${esc(c.t('faq.title'))}</h1>`,
    `<div class="ln-faq">${c.items('faq', 'q').map((k) => `<div class="ln-faq-item"><h2 class="ln-faq-q">${esc(c.t(k, 'q'))}</h2><p>${blog.inlineHtml(c.t(k, 'a'))}</p></div>`).join('')}</div>`, true),
  pricing,
  contact: (c) => sec('contact', `<h1 class="ln-h2 ln-page-title">${esc(c.t('contact.title'))}</h1>`, lead(c, 'contact.lead')),
};

function legalHtml(id) {
  const d = legal.publicDoc(id);
  if (!d) return null;
  return `<h1 class="ln-h1 ln-legal-title">${esc(d.title)}</h1><p class="ln-legal-updated">עדכון אחרון: ${esc(d.updated)}</p><p class="ln-legal-intro">${esc(d.intro)}</p>`
    + d.sections.map((s, i) => `<section class="ln-legal-sec"><h2>${i + 1}. ${esc(s.h)}</h2>${s.p.map((t) => `<p>${esc(t)}</p>`).join('')}</section>`).join('');
}

// התוכן של כתובת (אחרי normPath) – null לכתובת שאין לה תוכן ציבורי
function bodyHtml(path) {
  const c = landing.content();
  if (path === '/blog' || path.startsWith('/blog/')) {
    const inner = blog.innerHtml(path);
    return inner ? shell(c, inner, path === '/blog' ? 'ln-wrap ln-blog is-index' : 'ln-wrap ln-blog') : null;
  }
  if (LEGAL_PATHS[path]) {
    const inner = legalHtml(LEGAL_PATHS[path]);
    return inner ? shell(c, inner, 'ln-wrap ln-legal') : null;
  }
  if (path === '/') return shell(c, home(c), '');
  const page = landing.PAGES.find((p) => p.path === path);
  if (!page || !c.pageShown(page.id) || !PAGE[page.id]) return null;
  return shell(c, PAGE[page.id](c), '');
}

module.exports = { bodyHtml };
