// תוכן מוכן לט"ו בשבט ולמשחק הזוגי (shared/season-packs.json): שני משחקים מוכנים ומאמר לבלוג.
// נכנס פעם אחת, כבוי (משחקים מושבתים, מאמר בטיוטה) – שום דבר לא מוצג באתר עד שהמנהלת מפעילה. מה שנמחק לא חוזר
const { db } = require('../db');
const settings = require('./settings');
const ideas = require('./ideas');
const blog = require('./blogStore');
const Q = require('./questions');

const KEY = 'season_seed_2027_shvat';

function run() {
  if (settings.getJson(KEY, null)) return;
  const seed = require('../shared/season-packs.json');
  const ids = {};
  require('./game').tx(() => {
    for (const p of seed.packs) {
      const pack = ideas.createPack({ title: p.title, description: p.description, category: p.category, active: 0, sort: null, kind: 'game' });
      ids[p.key] = pack.id;
      for (const item of p.questions) {
        const { q, errors } = Q.validate(item);
        if (errors.length) throw new Error(`${KEY}: ${item.text} – ${errors.join(', ')}`);
        ideas.insertIdea(pack.id, q, null, null, item.mode || null);
      }
      // הפרסום מוכן מראש: ברגע שהמשחק מופעל הוא מופיע. תאריך שכבר עבר לא נשמר
      const { until, ...boost } = p.boost;
      const late = until && until < require('../tz').localDate();
      ideas.setBoost(pack.id, late ? { ...boost, on: false, home: false } : { ...boost, until: until || '' });
    }
    const a = seed.article;
    if (!blog.bySlug(a.slug, { all: true })) {
      const post = blog.create({ ...a, status: 'draft', promo_pack: ids[a.promo] });
      blog.setImage(post.id, { url: `/blog-covers/${a.slug}.jpg`, width: 1200, height: 630 });
    }
    // המאמר הקיים על משחק לזוג: הכרטיס של המשחק הזוגי יופיע בו כשהמשחק יופעל
    const row = db.prepare(`SELECT id, content FROM blog_posts WHERE slug = 'trivia-for-couples'`).get();
    if (row) db.prepare('UPDATE blog_posts SET content = ? WHERE id = ?').run(JSON.stringify({ ...JSON.parse(row.content), promo_pack: ids.couple }), row.id);
    settings.setJson(KEY, { done: true });
  });
}

module.exports = { run };
