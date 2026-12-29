// מאמרי הבלוג במסד (טבלת blog_posts) – קריאה, אימות ושמירה. נערך בניהול מערכת ← תוכן והגדרות ← בלוג
// (client/src/manage/BlogEditor.jsx, routes/admin.js). התצוגה וקידום האתר – services/blog.js.
// המאמרים הראשונים נכנסים פעם אחת מ-shared/blog-articles.json (db.js). הגדרות דף הבלוג (כותרת, תיאור, פתיח) –
// app_settings.blog_index, וברירת המחדל שלהן ב-shared/blog-articles.json (index)
const fs = require('node:fs');
const path = require('node:path');
const { db, BLOG_DIR } = require('../db');
const settings = require('./settings');
const { localDate } = require('../tz');
const { readMinutes } = require('../shared/blogMarkup.mjs');
const SEED = require('../shared/blog-articles.json');

const httpError = (status, message) => Object.assign(new Error(message), { status });
const bad = (m) => httpError(400, m);

const LIMIT = {
  title: 200, metaTitle: 120, description: 320, excerpt: 600, summary: 3000, keyword: 80, keywords: 20,
  sections: 40, heading: 200, blocks: 60, text: 6000, items: 60, rows: 60, cols: 8, faq: 40, q: 400, a: 3000, alt: 200, related: 10,
};
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const str = (v, max) => (typeof v === 'string' ? v.replace(/\r\n/g, '\n').trim().slice(0, max) : '');
const lines = (v, max) => (Array.isArray(v) ? v : String(v ?? '').split('\n')).map((t) => str(String(t ?? ''), LIMIT.text)).filter(Boolean).slice(0, max);
const validDate = (v) => (typeof v === 'string' && DATE_RE.test(v) && !Number.isNaN(Date.parse(`${v}T12:00:00Z`)) ? v : null);

// ---------- קריאה ----------

function fromRow(r) {
  if (!r) return null;
  let c = {};
  try { c = JSON.parse(r.content || '{}'); } catch { c = {}; }
  const post = {
    title: '', metaTitle: '', description: '', excerpt: '', keywords: [], summary: '', sections: [], faq: [], related: [], image_alt: '', old_slugs: [], promo_pack: null,
    ...c,
    id: r.id, slug: r.slug, status: r.status, published: r.published, updated: r.updated || r.published,
    image: r.image || null, image_w: r.image_w || null, image_h: r.image_h || null, pinned: Boolean(r.pinned), changed_at: r.changed_at,
  };
  post.minutes = readMinutes(post);
  return post;
}

// המאמר שבראש, אחריו הסדר שנקבע בניהול; מאמר חדש שעוד לא סודר (sort ריק) – לפני המסודרים, מהחדש לישן
const ORDER = 'ORDER BY pinned DESC, sort IS NOT NULL, sort, COALESCE(published, \'9999\') DESC, id DESC';
// all: גם טיוטות (לניהול)
function list({ all = false } = {}) {
  const rows = db.prepare(`SELECT * FROM blog_posts ${all ? '' : "WHERE status = 'published'"} ${ORDER}`).all();
  return rows.map(fromRow);
}
const byId = (id) => fromRow(db.prepare('SELECT * FROM blog_posts WHERE id = ?').get(Number(id)));
function bySlug(slug, { all = false } = {}) {
  const p = fromRow(db.prepare('SELECT * FROM blog_posts WHERE slug = ?').get(String(slug || '')));
  return p && (all || p.status === 'published') ? p : null;
}
// כתובת ישנה של מאמר שהכתובת שלו שונתה – בשביל הפניה קבועה (301) לכתובת החדשה
function byOldSlug(slug) {
  const s = String(slug || '');
  if (!SLUG_RE.test(s)) return null;
  return list().find((p) => (p.old_slugs || []).includes(s)) || null;
}

// הכרטיס של מאמר ברשימות (בלי הפרקים)
const summaryOf = (p) => ({
  id: p.id, slug: p.slug, status: p.status, title: p.title, excerpt: p.excerpt, description: p.description, published: p.published, updated: p.updated,
  image: p.image, image_w: p.image_w, image_h: p.image_h, image_alt: p.image_alt, minutes: p.minutes, pinned: p.pinned,
});
// מה שהדפדפן מקבל על מאמר (בלי השדות הפנימיים)
const publicPost = (p) => {
  const { old_slugs: _old, changed_at: _ch, promo_pack: pack, ...rest } = p;
  return { ...rest, promo: pack ? require('./promos').card(pack) : null };
};

// ---------- דף הבלוג (כותרת, תיאור, פתיח) ----------

const INDEX_FIELDS = { title: 120, metaTitle: 120, description: 320, lead: 1000 };
function index() {
  const saved = settings.getJson('blog_index', null) || {};
  return Object.fromEntries(Object.entries(INDEX_FIELDS).map(([k]) => [k, typeof saved[k] === 'string' && saved[k] ? saved[k] : SEED.index[k]]));
}
function saveIndex(input = {}) {
  const out = {};
  for (const [k, max] of Object.entries(INDEX_FIELDS)) {
    const v = str(input[k], max);
    if (v && v !== SEED.index[k]) out[k] = v;
  }
  settings.setJson('blog_index', out);
  return index();
}

// ---------- אימות ----------

function normalizeBlock(b) {
  if (!b || typeof b !== 'object') return null;
  if (typeof b.p === 'string') { const v = str(b.p, LIMIT.text); return v ? { p: v } : null; }
  if (typeof b.tip === 'string') { const v = str(b.tip, LIMIT.text); return v ? { tip: v } : null; }
  if (b.ul !== undefined) { const v = lines(b.ul, LIMIT.items); return v.length ? { ul: v } : null; }
  if (b.ol !== undefined) { const v = lines(b.ol, LIMIT.items); return v.length ? { ol: v } : null; }
  if (b.table && typeof b.table === 'object') {
    const head = (Array.isArray(b.table.head) ? b.table.head : []).map((h) => str(String(h ?? ''), 200)).slice(0, LIMIT.cols);
    const rows = (Array.isArray(b.table.rows) ? b.table.rows : []).slice(0, LIMIT.rows)
      .map((r) => (Array.isArray(r) ? r : []).map((c) => str(String(c ?? ''), 500)).slice(0, LIMIT.cols))
      .filter((r) => r.some(Boolean));
    if (!head.some(Boolean) && !rows.length) return null;
    const cols = Math.max(head.length, ...rows.map((r) => r.length));
    const pad = (r) => [...r, ...Array(cols - r.length).fill('')];
    return { table: { head: pad(head), rows: rows.map(pad) } };
  }
  return null;
}

// קלט מהניהול → מאמר תקין. publish – בדיקות החובה של מאמר שמתפרסם
function normalize(input = {}, { selfSlug = null } = {}) {
  const slug = str(input.slug, 80).toLowerCase();
  if (!SLUG_RE.test(slug)) throw bad('הכתובת (slug) צריכה להיות באנגלית: אותיות קטנות, ספרות ומקפים בלבד, למשל my-new-article');
  const status = input.status === 'published' ? 'published' : 'draft';
  const used = new Set(['faq']);
  const sections = (Array.isArray(input.sections) ? input.sections : []).slice(0, LIMIT.sections).map((s, i) => {
    const h = str(s?.h, LIMIT.heading);
    const blocks = (Array.isArray(s?.blocks) ? s.blocks : []).slice(0, LIMIT.blocks).map(normalizeBlock).filter(Boolean);
    let id = str(s?.id, 60).toLowerCase();
    if (!SLUG_RE.test(id) || used.has(id)) id = `s${i + 1}`;
    while (used.has(id)) id = `${id}-x`;
    used.add(id);
    return { id, h, blocks };
  }).filter((s) => s.h || s.blocks.length);
  const faq = (Array.isArray(input.faq) ? input.faq : []).slice(0, LIMIT.faq)
    .map((f) => ({ q: str(f?.q, LIMIT.q), a: str(f?.a, LIMIT.a) })).filter((f) => f.q && f.a);
  const keywords = (Array.isArray(input.keywords) ? input.keywords : String(input.keywords ?? '').split(','))
    .map((k) => str(String(k ?? ''), LIMIT.keyword)).filter(Boolean).slice(0, LIMIT.keywords);
  const related = [...new Set((Array.isArray(input.related) ? input.related : []).map((r) => String(r)).filter((r) => SLUG_RE.test(r) && r !== slug))].slice(0, LIMIT.related);
  const post = {
    slug, status,
    published: validDate(input.published),
    updated: validDate(input.updated),
    content: {
      title: str(input.title, LIMIT.title),
      metaTitle: str(input.metaTitle, LIMIT.metaTitle),
      description: str(input.description, LIMIT.description),
      excerpt: str(input.excerpt, LIMIT.excerpt),
      keywords, summary: str(input.summary, LIMIT.summary), sections, faq, related,
      image_alt: str(input.image_alt, LIMIT.alt),
      promo_pack: Number(input.promo_pack) > 0 ? Number(input.promo_pack) : null,   // כרטיס של משחק מוכן בתוך המאמר (services/promos.js)
    },
  };
  if (!post.content.title) throw bad('חסרה כותרת למאמר');
  if (status === 'published') {
    const missing = [
      !post.content.description && 'תיאור לגוגל',
      !post.content.summary && 'התשובה הקצרה',
      !sections.some((s) => s.h && s.blocks.length) && 'לפחות פרק אחד עם כותרת ותוכן',
    ].filter(Boolean);
    if (missing.length) throw bad(`כדי לפרסם חסר: ${missing.join(', ')}. אפשר לשמור כטיוטה`);
  }
  const clash = db.prepare('SELECT id FROM blog_posts WHERE slug = ?').get(slug);
  if (clash && slug !== selfSlug) throw bad('כבר יש מאמר עם הכתובת הזו – בחרו כתובת אחרת');
  return post;
}

// ---------- שמירה ----------

function create(input) {
  const p = normalize(input);
  const today = localDate();
  const published = p.status === 'published' ? p.published || today : p.published;
  const r = db.prepare(`INSERT INTO blog_posts (slug, status, content, published, updated) VALUES (?, ?, ?, ?, ?)`)
    .run(p.slug, p.status, JSON.stringify(p.content), published, p.updated || published || null);
  return byId(r.lastInsertRowid);
}

function update(id, input) {
  const before = byId(id);
  if (!before) throw httpError(404, 'המאמר לא נמצא');
  const p = normalize(input, { selfSlug: before.slug });
  const today = localDate();
  // כתובת ששונתה במאמר שכבר פורסם – הישנה נשמרת, כדי שקישורים קיימים יופנו לחדשה (301)
  const old = new Set(before.old_slugs || []);
  if (p.slug !== before.slug && before.published) old.add(before.slug);
  old.delete(p.slug);
  p.content.old_slugs = [...old].slice(-20);
  const strip = (x) => JSON.stringify({ ...x, old_slugs: undefined });
  const prevContent = { title: before.title, metaTitle: before.metaTitle, description: before.description, excerpt: before.excerpt, keywords: before.keywords,
    summary: before.summary, sections: before.sections, faq: before.faq, related: before.related, image_alt: before.image_alt, promo_pack: before.promo_pack ?? null };
  const contentChanged = strip(p.content) !== strip(prevContent);
  const published = p.published || before.published || (p.status === 'published' ? today : null);
  // תאריך העדכון: מה שהמנהלת קבעה; אחרת – היום, כשהתוכן של מאמר שפורסם השתנה
  const updated = p.updated && p.updated !== before.updated ? p.updated
    : contentChanged && before.status === 'published' ? today : before.updated || published;
  db.prepare(`UPDATE blog_posts SET slug = ?, status = ?, content = ?, published = ?, updated = ?, changed_at = il_now() WHERE id = ?`)
    .run(p.slug, p.status, JSON.stringify(p.content), published, updated, before.id);
  return { before, after: byId(before.id) };
}

// הסדר בבלוג: { ids } – כל המאמרים, מהראשון לאחרון. null – חזרה לסדר לפי תאריך הפרסום
function setOrder(ids) {
  const all = db.prepare('SELECT id FROM blog_posts').all().map((r) => r.id);
  if (ids !== null) {
    const want = Array.isArray(ids) ? ids.map(Number) : [];
    if (want.length !== all.length || new Set(want).size !== all.length || want.some((id) => !all.includes(id))) throw httpError(409, 'רשימת המאמרים השתנתה. רעננו את הדף ונסו שוב');
    ids = want;
  }
  const put = db.prepare('UPDATE blog_posts SET sort = ? WHERE id = ?');
  db.exec('BEGIN');
  try {
    all.forEach((id) => put.run(ids ? ids.indexOf(id) + 1 : null, id));
    db.exec('COMMIT');
  } catch (err) { db.exec('ROLLBACK'); throw err; }
}

const isOrdered = () => Boolean(db.prepare('SELECT 1 FROM blog_posts WHERE sort IS NOT NULL LIMIT 1').get());

// המאמר הרחב שבראש הבלוג: אחד לכל היותר. id ריק – בלי
function setPinned(id) {
  const p = id ? byId(id) : null;
  if (id && !p) throw httpError(404, 'המאמר לא נמצא');
  db.prepare('UPDATE blog_posts SET pinned = (id = ?)').run(p ? p.id : 0);
  return p;
}

// סטטוס בלבד (המתג ברשימה)
function setStatus(id, status) {
  const p = byId(id);
  if (!p) throw httpError(404, 'המאמר לא נמצא');
  return update(id, { ...p, status });
}

// קובץ שהועלה (‎/blog-images/...) נמחק מהדיסק כשאף מאמר כבר לא משתמש בו. התמונות המובנות (‎/blog-covers) – קבצי האתר, לא נמחקות
function dropUnusedImage(url) {
  const m = /^\/blog-images\/(blog-[a-f0-9]{20}\.(?:png|jpg|gif))$/.exec(String(url || ''));
  if (!m) return;
  if (db.prepare('SELECT 1 FROM blog_posts WHERE image = ?').get(url)) return;
  fs.rmSync(path.join(BLOG_DIR, m[1]), { force: true });
}

function setImage(id, { url, width, height }) {
  const p = byId(id);
  if (!p) throw httpError(404, 'המאמר לא נמצא');
  db.prepare('UPDATE blog_posts SET image = ?, image_w = ?, image_h = ?, changed_at = il_now() WHERE id = ?').run(url || null, width || null, height || null, p.id);
  if (p.image && p.image !== url) dropUnusedImage(p.image);
  return { before: p, after: byId(p.id) };
}

function remove(id) {
  const p = byId(id);
  if (!p) throw httpError(404, 'המאמר לא נמצא');
  db.prepare('DELETE FROM blog_posts WHERE id = ?').run(p.id);
  dropUnusedImage(p.image);
  return p;
}

module.exports = { list, byId, bySlug, byOldSlug, summaryOf, publicPost, index, saveIndex, normalize, create, update, setStatus, setOrder, isOrdered, setPinned, setImage, remove, LIMIT };
