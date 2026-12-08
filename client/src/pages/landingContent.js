import DEF from '../../../shared/landing-content.json';

// תוכן דף הנחיתה: ברירות המחדל (shared/landing-content.json) + השינויים של המנהלת מהשרת.
// overrides: { sections: {id: false}, blocks: {key: true/false}, text: {"key.field": "..."} }

export const SECTIONS = DEF.sections;
const BLOCKS = new Map(SECTIONS.flatMap((s) => s.blocks.map((b) => [b.key, b])));

export const defaultText = (key, field) => BLOCKS.get(key)?.fields[field]?.text ?? '';
export const defaultShown = (key) => !BLOCKS.get(key)?.hidden;

export function makeContent(overrides, trialPlayers = 0) {
  const o = { sections: {}, blocks: {}, text: {}, ...(overrides || {}) };
  const fill = (s) => String(s).replaceAll('{trial}', String(trialPlayers));
  const t = (key, field = 'text') => fill(o.text[`${key}.${field}`] ?? defaultText(key, field));
  const show = (key) => o.blocks[key] ?? defaultShown(key);
  const section = (id) => o.sections[id] !== false;
  // הפריטים הממוספרים של אזור (how.1, how.2 …) שמוצגים. required – שדה שחייב תוכן (למשל השאלה ב-FAQ)
  const items = (prefix, required = null) => [...BLOCKS.keys()]
    .filter((k) => new RegExp(`^${prefix}\\.\\d+$`).test(k) && show(k) && (!required || t(k, required).trim()));
  return { t, show, section, items };
}
