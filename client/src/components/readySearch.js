// חיפוש במשחקים המוכנים (pages/Games.jsx): לפי מילים ולפי קטגוריה
export const FREE = '*free';   // הבחירה "חינם" – לא קטגוריה, אלא מה שאפשר לשחק בלי חבילה

// בלי ניקוד, גרשיים וסימנים: "טו בשבט" מוצא גם ט"ו בשבט
export const plain = (t) => String(t || '').normalize('NFKD').replace(/[\u0591-\u05C7\u200e\u200f"'״׳`]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().toLowerCase();

// extra – מה שכתוב על הכרטיס ואינו בשדות של המשחק (כמו "שדה מוקשים")
export const searchText = (p, extra = []) => plain([p.title, p.description, p.category, p.group?.title, p.group?.text, p.free_players > 0 && 'חינם', ...extra].filter(Boolean).join(' '));

export const inCategory = (p, cat) => !cat || (cat === FREE ? p.free_players > 0 : p.category === cat);

// כל המילים צריכות להופיע, בכל סדר. גם בלי אות השימוש שבראש המילה: "לילדים" מוצא "ילדים"
export function matches(text, query) {
  return plain(query).split(' ').every((w) => text.includes(w) || (w.length > 3 && /^[ולבהמשכ]/.test(w) && text.includes(w.slice(1))));
}

// הקטגוריות שיש בפועל, מהגדולה לקטנה, ובראשן "חינם" אם יש
export function categoriesOf(packs) {
  const n = new Map();
  for (const p of packs) if (p.category) n.set(p.category, (n.get(p.category) || 0) + 1);
  const cats = [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'he')).map(([id]) => ({ id, label: id }));
  return packs.some((p) => p.free_players > 0) ? [{ id: FREE, label: 'חינם' }, ...cats] : cats;
}
