// תוכן דף הנחיתה: ברירות המחדל ב-shared/landing-content.json, והשינויים של המנהלת במסד (app_settings.landing).
// נשמרים רק ההבדלים מברירת המחדל: { sections: {id: true/false}, blocks: {key: true/false}, text: {"key.field": "..."}, tones: {key: "cold"} }
// אזור עם "hidden": true (למשל המחירים) מוסתר כברירת מחדל ונשמר true כשהמנהלת מציגה אותו. tones – צבע הכרטיס מתוך DEF.tones
// כך שינוי טקסט בקוד (ברירת מחדל חדשה) מגיע לאתר, אלא אם המנהלת כבר שינתה את אותו טקסט
const DEF = require('../shared/landing-content.json');
const settings = require('./settings');

const KEY = 'landing';
const MAX_TEXT = 3000;

const SECTIONS = new Map(DEF.sections.map((s) => [s.id, s]));
const BLOCKS = new Map(DEF.sections.flatMap((s) => s.blocks.map((b) => [b.key, b])));
const TONES = new Set((DEF.tones || []).map((t) => t.id));
const FIELDS = new Map([...BLOCKS.values()].flatMap((b) => Object.entries(b.fields).map(([f, def]) => [`${b.key}.${f}`, def])));

const EMPTY = () => ({ sections: {}, blocks: {}, text: {}, tones: {} });

// השינויים השמורים, אחרי ניקוי מפתחות שכבר לא קיימים
function get() {
  const raw = settings.getJson(KEY, null);
  return raw ? normalize(raw) : EMPTY();
}

// קלט מהמנהלת (או מהמסד) → רק מפתחות מוכרים, ורק מה ששונה מברירת המחדל
function normalize(input = {}) {
  const out = EMPTY();
  for (const [id, show] of Object.entries(input.sections || {})) {
    const s = SECTIONS.get(id);
    if (s && s.hideable !== false && Boolean(show) !== !s.hidden) out.sections[id] = Boolean(show);
  }
  for (const [key, show] of Object.entries(input.blocks || {})) {
    const b = BLOCKS.get(key);
    if (!b || b.hideable === false) continue;
    const defaultShow = !b.hidden;
    if (Boolean(show) !== defaultShow) out.blocks[key] = Boolean(show);
  }
  for (const [key, value] of Object.entries(input.text || {})) {
    const f = FIELDS.get(key);
    if (!f || typeof value !== 'string') continue;
    const text = value.replace(/\r\n/g, '\n').trim().slice(0, MAX_TEXT);
    if (f.options && !f.options.some((o) => o.id === text)) continue;   // שדה בחירה: רק ערך מהרשימה
    if (text !== f.text) out.text[key] = text;
  }
  for (const [key, tone] of Object.entries(input.tones || {})) {
    const b = BLOCKS.get(key);
    if (b?.tone && TONES.has(tone) && tone !== b.tone) out.tones[key] = tone;
  }
  return out;
}

function save(input) {
  const clean = normalize(input);
  settings.setJson(KEY, clean);
  return clean;
}

// האם להציג את החבילות (אזור המחירים) בדף הנחיתה – לפי ההגדרה של המנהלת בלבד, בלי קשר לניסיון החינמי
function showPricing(content = get()) {
  return content.sections.pricing ?? !SECTIONS.get('pricing')?.hidden;
}

// לאן מובילה הפרסומת למוסדות. מאמר שהוסר או חזר לטיוטה – לדף צור קשר, כדי שהפרסומת לא תוביל לדף שלא קיים
function orgTarget(content) {
  const to = content.text['org.ad.to'] ?? FIELDS.get('org.ad.to').text;
  if (to === '/institutions') return content.sections.institutions === false ? '/contact?topic=org' : to;
  return to.startsWith('/blog/') && !require('./blogStore').bySlug(to.slice(6)) ? '/contact?topic=org' : to;
}

// למבקרים בדף הנחיתה: השינויים, האם להציג את החבילות, ומספר המשתתפים בניסיון (0 = בלי כרטיס הניסיון)
function publicView() {
  const content = get();
  return { content, show_pricing: showPricing(content), trial_players: settings.trialPlayers(), has_promos: require('./promos').home().length > 0, org_to: orgTarget(content) };
}

// הטקסטים וההצגה אחרי השינויים – כמו makeContent אצל הלקוח (client/src/pages/landingContent.js), בשביל השרת:
// הכותרת והתיאור של כל דף בתוך ה-HTML, ומפת האתר (services/seo.js)
function content(view = publicView()) {
  const o = view.content;
  const fill = (s) => String(s).replaceAll('{trial}', String(view.trial_players || 0));
  const t = (key, field = 'text') => fill(o.text[`${key}.${field}`] ?? FIELDS.get(`${key}.${field}`)?.text ?? '');
  const show = (key) => o.blocks[key] ?? !BLOCKS.get(key)?.hidden;
  const section = (id) => o.sections[id] ?? !SECTIONS.get(id)?.hidden;
  const items = (prefix, required = null) => [...BLOCKS.keys()]
    .filter((k) => new RegExp(`^${prefix}\\.\\d+$`).test(k) && show(k) && (!required || t(k, required).trim()));
  // לאזור שהוא דף משלו: מוצג, ואם הדף בנוי מפריטים (שלבים / שאלות) – יש לפחות אחד
  const pageShown = (id) => {
    const s = SECTIONS.get(id);
    if (!s?.page || !section(id)) return false;
    if (s.needs === 'promos' && !view.has_promos) return false;   // דף המשחקים המוכנים – רק כשיש משחק מפורסם
    return !s.pageItems || items(id, s.pageItems === true ? null : s.pageItems).length > 0;
  };
  return { t, show, section, items, pageShown, trial: Number(view.trial_players) || 0 };
}

// הדפים הנפרדים (אזור עם "page" ב-landing-content.json): { id, path, explore } (explore: false – בלי כרטיס בדף הבית)
const PAGES = DEF.sections.filter((s) => s.page).map((s) => ({ id: s.id, path: s.page, explore: s.explore !== false, menu: s.menu !== false }));

module.exports = { get, save, normalize, publicView, showPricing, content, PAGES };
