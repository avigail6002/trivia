// תמונת השער של משחק מוכן: מה שנבחר בניהול, ואם לא נבחר – ציור לפי נושא המשחק (הציורים נבנים ב-tools/icons)
const FILES = import.meta.glob('../assets/covers/*.svg', { eager: true, query: '?url&no-inline', import: 'default' });

// הנושא נקבע לפי מילים בשם, ואם אין – לפי הקטגוריה והתיאור. הראשון שמתאים
const RULES = [
  [/שבט.*(קטנ|ילד)|(קטנ|ילד).*שבט/, 'shvatkids'], [/שבעת המינים/, 'species'], [/שבט|שקדי/, 'shvat'],
  [/פורים|מגיל|אסתר/, 'purim'], [/פסח|יציאת מצרים|ים סוף/, 'pesach'],
  [/זוג|לשניים/, 'duo'], [/שבע ברכות|חתונה|אירוסין|מצווה|שמח/, 'simcha'],
  [/ארץ ישראל|ירושלים|הארץ/, 'israel'], [/החי|חיות|בעלי חיים/, 'animals'], [/עצים|פרחים|צמח|גינה/, 'trees'],
  [/עולם|יבשות|בירות|מדינות/, 'world'], [/כתובים|תנ"ך|תנ״ך|תורה|נביא|פרש/, 'tanach'],
  [/קטנ|ילד|נוער/, 'kids'], [/אינטליגנט|חשיבה|חידות|היגיון/, 'smart'], [/קרוב|מספר|חשבון/, 'numbers'],
  [/משפח/, 'family'], [/ידע|אלופ|מדע/, 'general'], [/טבע/, 'trees'],
];
export function coverOf({ title = '', category = '', description = '' }) {
  for (const text of [title, category, description]) {
    const hit = RULES.find(([re]) => re.test(text || ''));
    if (hit) return hit[1];
  }
  return 'boom';
}

const fileOf = (name) => FILES[`../assets/covers/${name}.svg`];

// הגלריה לבחירה בניהול. ציור חדש ב-assets/covers מופיע בה לבד (בלי שם – עם שם הקובץ)
const NAMES = {
  shvat: 'ט"ו בשבט', species: 'שבעת המינים', shvatkids: 'ט"ו בשבט לקטנים', purim: 'פורים', pesach: 'פסח', family: 'משפחה', simcha: 'שמחה',
  duo: 'אש וקרח', kids: 'ילדים', tanach: 'תנ"ך', israel: 'ארץ ישראל', world: 'עולם', trees: 'עצים וצמחים', animals: 'בעלי חיים',
  smart: 'חשיבה', numbers: 'מספרים', general: 'ידע כללי', boom: 'בום',
};
export const COVERS = [...new Set([...Object.keys(NAMES), ...Object.keys(FILES).map((f) => f.split('/').pop().slice(0, -4))])]
  .filter(fileOf).map((id) => ({ id, name: NAMES[id] || id, src: fileOf(id) }));

// cover: מה שנבחר בניהול – שם מהגלריה או תמונה שהועלתה. ריק (או ציור שכבר לא קיים) – לפי הנושא
export const isUpload = (cover) => String(cover || '').startsWith('/blog-images/');
export const coverSrc = (pack, cover = pack.cover) => (isUpload(cover) ? cover : fileOf(cover) || fileOf(coverOf(pack)));

export default function PackCover({ pack }) {
  return <img className="pack-cover" src={coverSrc(pack)} alt="" loading="lazy" draggable={false} />;
}
