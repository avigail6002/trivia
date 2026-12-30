// התגיות של משחק מוכן: נושא (topic) ולמי מתאים (who), כמה שרוצים בכל אחד. נשמרות ב-idea_packs.promo.tags.
// משחק שעוד לא אושרו לו תגיות (null) – הלקוחות מוצאים אותו לפי הקטגוריה הישנה, ובניהול מוצגת הצעה (suggest) לאישור
const MAX = 8;
const DEFAULTS = {
  topic: ['חגים', 'ט"ו בשבט', 'פורים', 'פסח', 'תנ"ך', 'ארץ ישראל', 'טבע', 'ידע כללי', 'ידע עולם', 'חשיבה ומספרים'],
  who: ['ילדים', 'משפחה', 'מבוגרים', 'לשניים', 'שמחות'],
};

// שם אחד לכל קטגוריה, בתוכן המוכן: מה שנכתב אחרת נשמר בשם הקבוע
const SAME = {
  משפחה: ['משפחתי', 'משפחתית', 'משפחות', 'למשפחה', 'לכל המשפחה', 'המשפחה שלנו', 'ערב משפחתי'],
  לשניים: ['זוגות', 'זוג', 'זוגי', 'לזוג', 'לזוגות', 'שניים'],
  ילדים: ['ילד', 'לילדים', 'קטנים', 'לקטנים'],
  שמחות: ['שמחה', 'לשמחות', 'שבע ברכות'],
  'ידע כללי': ['כללי', 'כללית', 'ידע'],
  'ידע עולם': ['ידע העולם', 'עולם', 'גאוגרפיה', 'גיאוגרפיה'],
  טבע: ['בעלי חיים', 'חיות', 'טבע וחי'],
  חגים: ['חג', 'לחגים', 'חגי ישראל'],
  'ט"ו בשבט': ['טו בשבט'],
  'תנ"ך': ['תנך'],
  מספרים: ['חשבון'],
};
const plain = (t) => String(t).replace(/["'״׳]/g, '');
const NAMES = new Map(Object.entries(SAME).flatMap(([name, list]) => [name, ...list].map((x) => [plain(x), name])));
const canon = (t) => { const s = String(t ?? '').replace(/\s+/g, ' ').trim(); return NAMES.get(plain(s)) || s; };

// נושאים שהם בעצם אותו דבר במשחקים מוכנים: אחד בשורת הסינון ובכרטיס, במקום שניים שמובילים לאותם משחקים
const TOPIC = { חשיבה: 'חשיבה ומספרים', מספרים: 'חשיבה ומספרים' };

function clean(list, same = {}) {
  const out = [];
  for (const x of Array.isArray(list) ? list : []) {
    const name = canon(x);
    const t = (same[name] || name).slice(0, 30);
    if (t && !out.some((y) => plain(y) === plain(t))) out.push(t);
  }
  return out.slice(0, MAX);
}
const read = (tags) => (tags && typeof tags === 'object' ? { topic: clean(tags.topic, TOPIC), who: clean(tags.who) } : null);

// ההצעה: משחקי הספרייה לפי השם, והשאר לפי מילים בשם, בתיאור ובקטגוריה
const KNOWN = {
  'טריוויה לט"ו בשבט': [['ט"ו בשבט', 'חגים', 'תנ"ך'], ['משפחה']],
  'שבעת המינים': [['ט"ו בשבט', 'חגים', 'תנ"ך'], ['משפחה']],
  'ט"ו בשבט לקטנים': [['ט"ו בשבט', 'חגים', 'טבע'], ['ילדים']],
  'טריוויה לפורים': [['פורים', 'חגים', 'תנ"ך'], ['משפחה']],
  'טריוויה לפסח': [['פסח', 'חגים', 'תנ"ך'], ['משפחה']],
  'ערב משפחתי כיף': [['ידע כללי'], ['משפחה', 'ילדים']],
  'שבע ברכות': [['תנ"ך'], ['שמחות', 'משפחה']],
  'עולם וטבע': [['ידע עולם', 'טבע'], ['משפחה', 'מבוגרים']],
  'מתוך הכתובים': [['תנ"ך'], ['משפחה', 'מבוגרים']],
  'משחק לאינטליגנטים': [['חשיבה', 'מספרים', 'ידע כללי'], ['מבוגרים']],
  'ארץ ישראל': [['ארץ ישראל', 'תנ"ך'], ['משפחה', 'מבוגרים']],
  'לקטנים ולגדולים': [['ידע כללי'], ['ילדים', 'משפחה']],
  'מי הכי קרוב?': [['מספרים', 'ידע כללי'], ['משפחה', 'מבוגרים']],
  'עצים ופרחים': [['טבע', 'ט"ו בשבט'], ['משפחה']],
  'עולם החי': [['טבע'], ['משפחה']],
  'אלופי הידע הכללי': [['ידע כללי', 'ידע עולם'], ['מבוגרים', 'משפחה']],
  'שאלות בתמונות': [['ידע כללי'], ['משפחה']],
  'משחק לשניים': [[], ['לשניים']],
  'כמה אנחנו מכירים? משחק לשניים': [[], ['לשניים']],
};
const RULES = {
  topic: [
    ['ט"ו בשבט', /טו בשבט/], ['פורים', /פורים|מגילת אסתר/], ['פסח', /פסח|יציאת מצרים/], ['חגים', /חגים|חנוכה|סוכות|שבועות|ראש השנה|טו בשבט|פורים|פסח/],
    ['תנ"ך', /תנך|פסוקים/], ['ארץ ישראל', /ארץ ישראל/], ['טבע', /טבע|חיות|פרחים|עצים/], ['ידע עולם', /ידע עולם|מדינות|בירות/], ['ידע כללי', /ידע כללי/], ['חשיבה', /חשיבה|היגיון|חידות/], ['מספרים', /מספרים|חשבון/],
  ],
  who: [['ילדים', /ילדים|קטנים/], ['לשניים', /זוג|לשניים/], ['שמחות', /שמחות|שבע ברכות|חתונה|אירוסין/], ['משפחה', /משפח/], ['מבוגרים', /מבוגרים|אינטליגנטים/]],
};
function suggest(p) {
  const known = KNOWN[p.title.trim()];
  if (known) return { topic: clean(known[0], TOPIC), who: [...known[1]] };
  const text = plain([p.title, p.description, p.category].join(' '));
  const out = Object.fromEntries(Object.entries(RULES).map(([k, rules]) => [k, rules.filter(([, re]) => re.test(text)).map(([t]) => t)]));
  if (p.category && !out.topic.includes(p.category) && !out.who.includes(p.category)) out.topic.unshift(p.category);
  if (!out.who.length) out.who.push('משפחה');
  return { topic: clean(out.topic, TOPIC), who: clean(out.who) };
}

// האפשרויות לבחירה: הקבועות, ומה שכבר משמש במשחקים
function options() {
  const used = require('./ideas').listPacks({ activeOnly: false, kind: 'game' }).map((p) => p.tags).filter(Boolean);
  return Object.fromEntries(Object.entries(DEFAULTS).map(([k, list]) => [k, [...new Set([...list, ...used.flatMap((t) => t[k])])]]));
}

// פעם אחת: שמות הקטגוריות של התוכן המוכן מתאחדים, וכל המשחקים המוכנים שכבר קיימים מקבלים את התגיות המוצעות.
// השאלות האישיות של הלקוחות ושל המנהלת לא משתנות
function run() {
  const settings = require('./settings');
  if (settings.getJson('pack_tags_1', null)) return;
  const { db } = require('../db');
  const ideas = require('./ideas');
  require('./game').tx(() => {
    for (const table of ['idea_questions', 'idea_packs']) {
      const save = db.prepare(`UPDATE ${table} SET category = ? WHERE category = ?`);
      for (const { category: c } of db.prepare(`SELECT DISTINCT category FROM ${table}`).all()) if (c && canon(c) !== c) save.run(canon(c), c);
    }
    const save = db.prepare('UPDATE idea_packs SET promo = ? WHERE id = ?');
    for (const p of ideas.listPacks({ activeOnly: false, kind: 'game' })) if (!p.tags) save.run(JSON.stringify({ ...p.promo, tags: read(suggest(p)) }), p.id);
    settings.setJson('pack_tags_1', { done: true });
  });
}

module.exports = { DEFAULTS, canon, read, suggest, options, run };
