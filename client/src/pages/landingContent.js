import DEF from '../../../shared/landing-content.json';

// תוכן דף הנחיתה: ברירות המחדל (shared/landing-content.json) + השינויים של המנהלת מהשרת.
// overrides: { sections: {id: true/false}, blocks: {key: true/false}, text: {"key.field": "..."}, tones: {key: "cold"} }
// אזור עם "hidden": true (המחירים) מוסתר עד שהמנהלת מציגה אותו. tones – צבע כרטיס מתוך TONES (חם → קר)

export const SECTIONS = DEF.sections;
export const TONES = DEF.tones || [];
const SECTION_BY_ID = new Map(SECTIONS.map((s) => [s.id, s]));
// הדפים הנפרדים: אזור עם "page" (הכתובת שלו) – ‎/how-it-works, ‎/boom, ‎/pricing, ‎/faq, ‎/contact.
// explore: false – בלי כרטיס בדף הבית ("צור קשר" – בתפריט ובתחתית הדף בלבד)
export const PAGES = SECTIONS.filter((s) => s.page).map((s) => ({ id: s.id, path: s.page, explore: s.explore !== false, menu: s.menu !== false }));
const BLOCKS = new Map(SECTIONS.flatMap((s) => s.blocks.map((b) => [b.key, b])));

export const defaultText = (key, field) => BLOCKS.get(key)?.fields[field]?.text ?? '';
export const defaultShown = (key) => !BLOCKS.get(key)?.hidden;
export const defaultSectionShown = (id) => !SECTION_BY_ID.get(id)?.hidden;
export const defaultTone = (key) => BLOCKS.get(key)?.tone || null;
export const toneInfo = (id) => TONES.find((t) => t.id === id) || null;

// הטקסט שאחרי קישור ("טקסט <קישור> אחרי"): רווח לפניו, חוץ מכשהוא מתחיל בסימן פיסוק (", והפנייה…")
export const glue = (after) => (!after || /^[\s,.;:!?)]/.test(after) ? after : ` ${after}`);

export function makeContent(overrides, trialPlayers = 0, hasPromos = false) {
  const o = { sections: {}, blocks: {}, text: {}, tones: {}, ...(overrides || {}) };
  const fill = (s) => String(s).replaceAll('{trial}', String(trialPlayers));
  const t = (key, field = 'text') => fill(o.text[`${key}.${field}`] ?? defaultText(key, field));
  const show = (key) => o.blocks[key] ?? defaultShown(key);
  const section = (id) => o.sections[id] ?? defaultSectionShown(id);
  // הצבע של כרטיס – קבוע לכל כרטיס (לא לפי המיקום), כך שהסתרת כרטיס לא מזיזה את הצבעים של האחרים
  const tone = (key) => o.tones?.[key] ?? defaultTone(key);
  // הפריטים הממוספרים של אזור (how.1, how.2 …) שמוצגים. required – שדה שחייב תוכן (למשל השאלה ב-FAQ)
  const items = (prefix, required = null) => [...BLOCKS.keys()]
    .filter((k) => new RegExp(`^${prefix}\\.\\d+$`).test(k) && show(k) && (!required || t(k, required).trim()));
  // דף נפרד קיים: האזור שלו מוצג, ואם הדף בנוי מפריטים (שלבים / שאלות) – יש לפחות אחד. כמו pageShown בשרת (services/landing.js)
  const pageShown = (id) => {
    const s = SECTION_BY_ID.get(id);
    if (!s?.page || !section(id)) return false;
    if (s.needs === 'promos' && !hasPromos) return false;   // דף המשחקים המוכנים – רק כשיש משחק מפורסם
    return !s.pageItems || items(id, s.pageItems === true ? null : s.pageItems).length > 0;
  };
  return { t, show, section, items, tone, pageShown };
}
