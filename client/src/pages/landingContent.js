import DEF from '../../../shared/landing-content.json';

// תוכן דף הנחיתה: ברירות המחדל (shared/landing-content.json) + השינויים של המנהלת מהשרת.
// overrides: { sections: {id: true/false}, blocks: {key: true/false}, text: {"key.field": "..."}, tones: {key: "cold"} }
// אזור עם "hidden": true (המחירים) מוסתר עד שהמנהלת מציגה אותו. tones – צבע כרטיס מתוך TONES (חם → קר)

export const SECTIONS = DEF.sections;
export const TONES = DEF.tones || [];
const SECTION_BY_ID = new Map(SECTIONS.map((s) => [s.id, s]));
const BLOCKS = new Map(SECTIONS.flatMap((s) => s.blocks.map((b) => [b.key, b])));

export const defaultText = (key, field) => BLOCKS.get(key)?.fields[field]?.text ?? '';
export const defaultShown = (key) => !BLOCKS.get(key)?.hidden;
export const defaultSectionShown = (id) => !SECTION_BY_ID.get(id)?.hidden;
export const defaultTone = (key) => BLOCKS.get(key)?.tone || null;
export const toneInfo = (id) => TONES.find((t) => t.id === id) || null;

export function makeContent(overrides, trialPlayers = 0) {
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
  return { t, show, section, items, tone };
}
