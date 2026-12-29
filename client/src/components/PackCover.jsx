// תמונת השער של משחק מוכן: ציור לפי נושא המשחק (הציורים נבנים ב-tools/icons)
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

export default function PackCover({ pack }) {
  return <img className="pack-cover" src={FILES[`../assets/covers/${coverOf(pack)}.svg`]} alt="" loading="lazy" draggable={false} />;
}
