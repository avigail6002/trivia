// תמונת השער של משחק מוכן: מה שנבחר בניהול, ואם לא נבחר – תמונה לפי נושא המשחק (צילומים וסריקות של חפצים אמיתיים, tools/covers)
const FILES = import.meta.glob('../assets/covers/*.webp', { eager: true, query: '?url&no-inline', import: 'default' });

// הנושא נקבע לפי מילים בשם, ואם אין – לפי הקטגוריה והתיאור. הראשון שמתאים
const RULES = [
  [/בתמונות/, 'nature'], [/שבט.*(קטנ|ילד)|(קטנ|ילד).*שבט/, 'shvatkids'], [/שבעת המינים/, 'species'], [/שבט|שקדי/, 'shvat'],
  [/פורים|מגיל|אסתר/, 'purim'], [/פסח|יציאת מצרים|ים סוף/, 'pesach'],
  [/חנוכה|חנוכי/, 'hanuka'], [/ראש השנה|תפוח בדבש/, 'rosh'], [/שבת(?![א-ת])/, 'shabbat'],
  [/בין הזמנים|חופש|טיול|קיץ/, 'vacation'], [/ישיב|בחורים|כולל|בין הסדרים/, 'yeshiva'], [/לבנות|נשים|סמינר/, 'girls'],
  [/זוג|לשניים/, 'duo'], [/שבע ברכות|חתונה|אירוסין|מצווה|שמח/, 'simcha'],
  [/ארץ ישראל|ירושלים|הארץ/, 'israel'], [/החי(?![א-ת])|חיות|בעלי חיים/, 'animals'], [/פירות/, 'fruits'], [/עצים|פרחים|צמח|גינה/, 'trees'],
  [/גאוגרפ|גיאוגרפ|יבשות|בירות|מדינות/, 'geo'], [/עולם|מסע/, 'world'], [/מוזיק|ניגון|שירים|נגינה/, 'music'], [/מדע|ניסוי|המצאות/, 'science'], [/אינטלי?גנציה/, 'iq'], [/כתובים|תנ"ך|תנ״ך|תורה|נביא|פרש/, 'tanach'],
  [/קטנ|ילד|נוער/, 'kids'], [/אינטליגנט|חשיבה|חידות|היגיון/, 'smart'], [/קרוב|מספר|חשבון/, 'numbers'],
  [/משפח/, 'family'], [/ידע|אלופ/, 'general'], [/טבע/, 'nature'],
];
const topicOf = (texts) => {
  for (const text of texts) {
    const hit = RULES.find(([re]) => re.test(text || ''));
    if (hit) return hit[1];
  }
  return null;
};
export const coverOf = ({ title = '', category = '', description = '' }) => topicOf([title, category, description]) || 'boom';

const fileOf = (name) => FILES[`../assets/covers/${name}.webp`];

// תמונה לפי שם של משחק, או null כשהשם לא מזכיר נושא מוכר
export const topicCover = (name) => { const t = topicOf([name]); return t ? fileOf(t) : null; };

// הגלריה לבחירה בניהול. תמונה חדשה ב-assets/covers מופיעה בה לבד (בלי שם ב-NAMES – עם שם הקובץ)
// none – "ללא": בלי תמונה לנושא, רק הרקע של 7-בום. בגלריה הוא מוצג בנפרד, בראש הרשימה
export const NO_COVER = 'none';
const NAMES = {
  shvat: 'ט"ו בשבט', species: 'שבעת המינים', fruits: 'פירות', shvatkids: 'ט"ו בשבט לקטנים', purim: 'פורים', pesach: 'פסח', family: 'משפחה', simcha: 'שמחה',
  duo: 'לשניים', kids: 'ילדים', tanach: 'תנ"ך', israel: 'ארץ ישראל', world: 'עולם', trees: 'עצים וצמחים', animals: 'בעלי חיים',
  smart: 'חשיבה', numbers: 'מספרים', general: 'ידע כללי', boom: 'בום',
  vacation: 'בין הזמנים', yeshiva: 'בני ישיבה', girls: 'ערב לבנות', iq: 'אינטליגנציה', geo: 'גאוגרפיה', nature: 'טבע', science: 'מדע', music: 'נגינה',
  shabbat: 'שבת', hanuka: 'חנוכה', rosh: 'ראש השנה', trophy: 'אליפות', phone: 'טלפון',
};
export const COVERS = [...new Set([...Object.keys(NAMES), ...Object.keys(FILES).map((f) => f.split('/').pop().slice(0, -5))])]
  .filter((id) => id !== NO_COVER && fileOf(id)).map((id) => ({ id, name: NAMES[id] || id, src: fileOf(id) }));

// cover: מה שנבחר בניהול – שם מהגלריה או תמונה שהועלתה. ריק (או תמונה שכבר לא קיימת) – לפי הנושא
export const isUpload = (cover) => String(cover || '').startsWith('/blog-images/');
export const coverSrc = (pack, cover = pack.cover) => (isUpload(cover) ? cover : fileOf(cover) || fileOf(coverOf(pack)));

export default function PackCover({ pack }) {
  return <img className="pack-cover" src={coverSrc(pack)} alt="" loading="lazy" draggable={false} />;
}
