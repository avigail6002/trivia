// תמונת השער של משחק מוכן: מה שנבחר בניהול, ואם לא נבחר – תמונה לפי נושא המשחק (צילומים וסריקות של חפצים אמיתיים, tools/covers)
import TONES from '../assets/covers/tones.json';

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
// התמונות הכלליות, לפי קבוצות (צילומים אמיתיים). כל השאר – "לפי נושא"
const GROUPS = [
  ['חפצים קלאסיים', { 't-chess': 'שחמט', 't-books': 'ספרים לאור הנר', 't-clocks': 'נגד השעון', 't-science': 'מדע וגילויים', 't-mystery': 'תיבת החידות', 't-voyage': 'יוצאים לטיול', 't-table': 'שולחן חג', 't-party': 'שמחה ומסיבה', 't-toys': 'משחקי ילדים', 't-harvest': 'סלסלת פירות' }],
  ['פרחים', { roses: 'ורדים', bouquet: 'זר ורדים', peony: 'אדמונית', peonies: 'אדמוניות', magnolias: 'מגנוליה', magnolia: 'ענפי מגנוליה', pinkbloom: 'פריחה ורודה', whitebloom: 'פריחה לבנה', tulips: 'צבעונים', lavender: 'לבנדר', lavenders: 'שדה לבנדר', heather: 'פריחה בערב', pinkmeadow: 'אחו ורוד', sunflower: 'חמנייה' }],
  ['עלים וטבע', { canopy: 'עלים ירוקים', path: 'שביל ירוק', pines: 'יער בערפל', autumn: 'עלי שלכת', willow: 'עץ זהוב', snow: 'יער מושלג' }],
  ['נוף וים', { sea: 'זריחה בים', mist: 'זריחה בערפל', dawnlake: 'אגם בבוקר', dusk: 'הרים בשקיעה', pinksky: 'עננים ורודים', bay: 'מפרץ שקט', brook: 'מפל ונחל', rainbow: 'מפל וקשת בענן', iceberg: 'אגם קרח', snowdawn: 'שלג בזריחה', dunes: 'דיונות', hills: 'גבעות ירוקות' }],
  ['אור ונצנצים', { 't-boom': 'בום של אש וקרח', sparkle: 'נצנצי זהב', rosegold: 'נצנצים ורודים', icespark: 'נצנצי קרח', stars: 'שמי כוכבים', rings: 'טבעות ונרות' }],
];
const GROUP_OF = Object.fromEntries(GROUPS.flatMap(([g, list]) => Object.keys(list).map((id) => [id, g])));
Object.assign(NAMES, ...GROUPS.map(([, list]) => list));
export const COVERS = [...new Set([...Object.keys(NAMES), ...Object.keys(FILES).map((f) => f.split('/').pop().slice(0, -5))])]
  .filter((id) => id !== NO_COVER && fileOf(id)).map((id) => ({ id, name: NAMES[id] || id, src: fileOf(id), group: GROUP_OF[id] || 'לפי נושא' }));

// cover: מה שנבחר בניהול – שם מהגלריה או תמונה שהועלתה. ריק (או תמונה שכבר לא קיימת) – לפי הנושא
export const isUpload = (cover) => String(cover || '').startsWith('/blog-images/');
// התמונה שמוצגת בפועל, אותה אחת בכל המקומות: שם מהגלריה או כתובת של תמונה שהועלתה.
// p – משחק מוכן, או פרסום (services/promos.js: name, about). כותרת משותפת בלי תמונה – לפי השם שלה, ואז לפי המשחק הראשון
export const coverId = (p, cover = p.cover) => {
  if (isUpload(cover) || fileOf(cover)) return cover;
  const title = p.name || p.title || '';
  if (p.games?.length) return topicOf([title]) || coverId(p.games[0]);
  return coverOf({ title, category: p.category, description: p.about ?? p.description });
};
export const srcOf = (id) => (isUpload(id) ? id : fileOf(id));
export const coverSrc = (pack, cover = pack.cover) => srcOf(coverId(pack, cover));
export const isTopic = (id) => Boolean(fileOf(id)) && !GROUP_OF[id];   // תמונת חפצים על רקע בהיר ונקי
export const toneOf = (id) => TONES[id] || '#14192e';                 // גוון כהה של התמונה, לרקע כרטיס הפרסום

export default function PackCover({ pack }) {
  return <img className="pack-cover" src={coverSrc(pack)} alt="" loading="lazy" draggable={false} />;
}
