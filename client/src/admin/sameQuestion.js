import { baseType } from './heat.js';

// נוסח שאלה להשוואה: בלי סימני פיסוק, רווחים כפולים והבדלי אותיות גדולות/קטנות
export const normText = (t) => String(t || '').replace(/[\u200e\u200f]/g, '').replace(/[?!.,:;"'״׳()\-–—]/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();

// מה שונה בין שתי שאלות באותו נוסח (תוכן והגדרות)
const DIFF_FIELDS = [
  ['ניסוח', (q) => String(q.text || '').replace(/\s+/g, ' ').trim()],
  ['סוג', (q) => baseType(q.type)],
  ['אפשרויות', (q) => (q.options || []).map((o) => [String(o.text || '').trim(), o.media?.file || '', o.ok ? 'ok' : ''].filter(Boolean).join(' '))],
  ['אחוזים', (q) => (q.options || []).map((o) => o.percent ?? null)],
  ['תשובה', (q) => [q.answer_value ?? null, q.unit || '']],
  ['טווח הדיוק', (q) => [q.scale ?? null, q.tolerance ?? null]],
  ['שואלים על', (q) => q.ask_option ?? null],
  ['יעד הבום', (q) => [q.target ?? null, Boolean(q.target_prime)]],
  ['טווח לרמז', (q) => [q.range_min ?? null, q.range_max ?? null]],
  ['המילה', (q) => [q.word || '', q.decoys || '', q.code || '']],
  ['זמן מענה', (q) => q.time_limit_sec ?? null],
  ['זמני הצגה', (q) => [q.show_sec ?? null, q.options_sec ?? null]],
  ['מדיה', (q) => (q.media || []).map((m) => [m.file, m.mode, m.sec || 0, m.caption || ''])],
  ['קטגוריה', (q) => q.category || ''],
  ['קושי', (q) => q.difficulty ?? null],
  ['הגדרות', (q) => [q.players ?? null, q.pool ?? null, q.turn_mode ?? null, Boolean(q.needs_edit)]],
];
export function questionDiff(a, b) {
  const diff = DIFF_FIELDS.filter(([, f]) => JSON.stringify(f(a)) !== JSON.stringify(f(b))).map(([label]) => label);
  return diff.includes('סוג') ? ['סוג'] : diff; // סוג אחר – כל השאר ממילא שונה
}

// שאלות שחוזרות ברשימה אחת. byId: לכל שאלה כזו – same: כל השאלות באותו נוסח, twinOf: בעותק זהה לגמרי – השאלה הוותיקה שנשארת, twins: כמה זהות לה, diff: מה שונה מהוותיקה בנוסח.
// texts – כמה נוסחים חוזרים, extra – העותקים הזהים המיותרים
export function findRepeats(questions) {
  const byText = new Map();
  for (const q of questions || []) {
    const t = normText(q.text);
    if (t) byText.set(t, [...(byText.get(t) || []), q]);
  }
  const byId = new Map();
  const extra = [];
  let texts = 0;
  for (const group of byText.values()) {
    if (group.length < 2) continue;
    texts++;
    const same = [...group].sort((a, b) => a.id - b.id);
    const kept = [];   // אחת מכל גרסה שונה, הוותיקה
    for (const q of same) {
      const root = kept.find((k) => !questionDiff(q, k).length);
      if (root) { byId.get(root.id).twins++; extra.push(q); } else kept.push(q);
      byId.set(q.id, { same, twinOf: root?.id ?? null, twins: 0, diff: root || q === same[0] ? [] : questionDiff(q, same[0]) });
    }
  }
  return { byId, texts, extra };
}
