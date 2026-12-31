// המאמר לבתי ספר ומוסדות (shared/org-article.json), שהפרסומת למוסדות מובילה אליו. נכנס פעם אחת, מפורסם.
// מכאן הוא נערך בניהול ← בלוג, ואם נמחק הוא לא חוזר
const settings = require('./settings');
const blog = require('./blogStore');

const KEY = 'org_article_seed';

const { QUOTE_PATH } = require('../shared/blogMarkup.mjs');

// פעם אחת, במאמר שכבר נכנס: כפתורי "להצעת מחיר" בסוף הפרקים שלהם, בלי לגעת בשאר הטקסט (אולי כבר נערך)
function addQuote(a) {
  const isButton = (b) => b.p?.endsWith(`](${QUOTE_PATH})`) && b.p.startsWith('[');
  const post = blog.bySlug(a.slug, { all: true });
  if (post) {
    const sections = post.sections.map((s) => {
      const button = a.sections.find((x) => x.id === s.id)?.blocks.find(isButton);
      const blocks = s.blocks.map((b) => (b.p ? { p: b.p.replaceAll('](/contact)', `](${QUOTE_PATH})`) } : b));
      return { ...s, blocks: button && !blocks.some(isButton) ? [...blocks, button] : blocks };
    });
    blog.update(post.id, { ...post, sections });
  }
  settings.setJson(KEY, { done: true, quote: true });
}

// פעם אחת: "כתבו לנו" בשאלות שבסוף המאמר הופך לקישור לפנייה. תשובה שנערכה – לא משתנה
function addLinks(a) {
  const post = blog.bySlug(a.slug, { all: true });
  if (post) {
    const old = (t) => t.replace(`[כתבו לנו](${QUOTE_PATH})`, 'כתבו לנו');
    const faq = post.faq.map((f) => {
      const now = a.faq.find((x) => x.q === f.q)?.a;
      return now && [old(now), old(now).replace('כתבו לנו כמה משתתפים', 'כתבו לנו בדף צור קשר כמה משתתפים')].includes(f.a) ? { ...f, a: now } : f;
    });
    blog.update(post.id, { ...post, faq });
  }
  settings.setJson(KEY, { done: true, quote: true, links: true });
}

// פעם אחת: הפרק על התחרות האישית (מי עולה לבום), אחרי החלוקה לקבוצות. משפט שנערך – לא משתנה
const STEP = 'נציג מכל קבוצה עולה ל[שאלת הבום](/boom), וכל הקבוצה מעודדת אותו.';
function addLeaders(a) {
  const post = blog.bySlug(a.slug, { all: true });
  const fresh = a.sections.find((s) => s.id === 'leaders');
  if (post && !post.sections.some((s) => s.id === fresh.id || s.h === fresh.h)) {
    const step = a.sections.find((s) => s.id === 'how').blocks.find((b) => b.ol).ol[3];
    const sections = post.sections.map((s) => ({ ...s, blocks: s.blocks.map((b) => (b.ol ? { ol: b.ol.map((x) => (x === STEP ? step : x)) } : b)) }));
    const i = sections.findIndex((s) => s.id === 'groups');
    sections.splice(i < 0 ? sections.length : i + 1, 0, fresh);
    blog.update(post.id, { ...post, sections });
  }
  settings.setJson(KEY, DONE);
}

const DONE = { done: true, quote: true, links: true, leaders: true };
function run() {
  const a = require('../shared/org-article.json');
  const done = settings.getJson(KEY, null);
  if (done) { if (!done.quote) addQuote(a); if (!done.links) addLinks(a); if (!done.leaders) addLeaders(a); return; }
  require('./game').tx(() => {
    if (!blog.bySlug(a.slug, { all: true })) {
      const post = blog.create({ ...a, status: 'published' });
      blog.setImage(post.id, { url: `/blog-covers/${a.slug}.jpg`, width: 1200, height: 630 });
    }
    settings.setJson(KEY, DONE);
  });
}

module.exports = { run };
