// המאמר לבתי ספר ומוסדות (shared/org-article.json), שהפרסומת למוסדות מובילה אליו. נכנס פעם אחת, מפורסם.
// מכאן הוא נערך בניהול ← בלוג, ואם נמחק הוא לא חוזר
const settings = require('./settings');
const blog = require('./blogStore');

const KEY = 'org_article_seed';

function run() {
  if (settings.getJson(KEY, null)) return;
  const a = require('../shared/org-article.json');
  require('./game').tx(() => {
    if (!blog.bySlug(a.slug, { all: true })) {
      const post = blog.create({ ...a, status: 'published' });
      blog.setImage(post.id, { url: `/blog-covers/${a.slug}.jpg`, width: 1200, height: 630 });
    }
    settings.setJson(KEY, { done: true });
  });
}

module.exports = { run };
