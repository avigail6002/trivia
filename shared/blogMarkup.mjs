// סימון פשוט בתוך טקסט של מאמר בבלוג (shared/blog-articles.json) – משותף לשרת (services/blog.js, שמכניס את המאמר
// ל-HTML בשביל גוגל ומנועי ה-AI) ולדפדפן (client/src/pages/Blog.jsx), כך ששניהם מציגים בדיוק אותו דבר:
//   **מודגש**           → <strong>
//   [טקסט](/כתובת)      → קישור. כתובת שמתחילה ב-/ – קישור פנימי באתר; אחרת – קישור חיצוני (https בלבד)
// כל השאר – טקסט רגיל. הפונקציה מחזירה רשימת חלקים, וכל צד מציג אותם בדרכו (בלי HTML גולמי מהקובץ)

const TOKEN = /\*\*(.+?)\*\*|\[([^\]]+)\]\(([^)\s]+)\)/g;

export function inline(text) {
  const out = [];
  const s = String(text ?? '');
  let last = 0;
  for (const m of s.matchAll(TOKEN)) {
    if (m.index > last) out.push({ t: 'text', v: s.slice(last, m.index) });
    if (m[1] !== undefined) out.push({ t: 'b', v: m[1] });
    else {
      const href = m[3];
      const internal = href.startsWith('/') && !href.startsWith('//');
      if (internal || /^https:\/\//.test(href)) out.push({ t: 'a', v: m[2], href, internal });
      else out.push({ t: 'text', v: m[2] });
    }
    last = m.index + m[0].length;
  }
  if (last < s.length) out.push({ t: 'text', v: s.slice(last) });
  return out;
}

// פסקה שכולה קישור פנימי אחד מוצגת ככפתור: מחזיר את הקישור, או null
export function buttonOf(text) {
  const [a, ...rest] = inline(String(text ?? '').trim());
  return a?.internal && !rest.length ? a : null;
}

// הפנייה להצעת מחיר למוסדות (הטופס נפתח עם נוסח מוכן)
export const QUOTE_PATH = '/contact?topic=org';

// הטקסט בלי הסימון (לתיאורים, לנתונים המובנים ולספירת המילים)
export const plain = (text) => inline(text).map((p) => p.v).join('');

// זמן קריאה משוער (כ-200 מילים לדקה בעברית), לפחות דקה
export function readMinutes(article) {
  const all = [article.summary, ...(article.sections || []).flatMap((s) => [s.h, ...(s.blocks || []).flatMap(blockTexts)]),
    ...(article.faq || []).flatMap((f) => [f.q, f.a])].map(plain).join(' ');
  return Math.max(1, Math.round(all.split(/\s+/).filter(Boolean).length / 200));
}

export function blockTexts(b) {
  if (b.p) return [b.p];
  if (b.ul) return b.ul;
  if (b.ol) return b.ol;
  if (b.tip) return [b.tip];
  if (b.table) return [...b.table.head, ...b.table.rows.flat()];
  return [];
}
