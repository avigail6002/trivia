// חיפוש במשחקים המוכנים (pages/Games.jsx): לפי מילים, נושא (topic) ולמי מתאים (who). השורות מצטרפות ב"גם וגם"
const WHO = ['ילדים', 'משפחה', 'מבוגרים', 'לשניים', 'שמחות'];

// התגיות של משחק; כל עוד לא אושרו בניהול – הקטגוריה הישנה שלו, בשורה שלה
export const tagsOf = (p) => p.tags || { topic: p.category && !WHO.includes(p.category) ? [p.category] : [], who: WHO.includes(p.category) ? [p.category] : [] };

// בלי ניקוד, גרשיים וסימנים: "טו בשבט" מוצא גם ט"ו בשבט
export const plain = (t) => String(t || '').normalize('NFKD').replace(/[\u0591-\u05C7\u200e\u200f"'״׳`]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().toLowerCase();

// extra – מה שכתוב על הכרטיס ואינו בשדות של המשחק (כמו "שדה מוקשים")
export const searchText = (p, extra = []) => plain([p.title, p.description, p.category, ...tagsOf(p).topic, ...tagsOf(p).who, p.group?.title, p.group?.text, p.free_players > 0 && 'חינם', ...extra].filter(Boolean).join(' '));

// f: { topic, who, free } – ריק = הכול
export const fits = (p, f) => (!f.topic || tagsOf(p).topic.includes(f.topic)) && (!f.who || tagsOf(p).who.includes(f.who)) && (!f.free || p.free_players > 0);

// כל המילים צריכות להופיע, בכל סדר. גם בלי אות השימוש שבראש המילה: "לילדים" מוצא "ילדים"
export function matches(text, query) {
  return plain(query).split(' ').every((w) => text.includes(w) || (w.length > 3 && /^[ולבהמשכ]/.test(w) && text.includes(w.slice(1))));
}

// התגיות שיש בפועל בשורה (key: topic / who), מהנפוצה לנדירה
export function facetsOf(packs, key) {
  const n = new Map();
  for (const p of packs) for (const t of tagsOf(p)[key]) n.set(t, (n.get(t) || 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'he')).map(([t]) => t);
}
