// ניקוד של שאלת מילה – משותף לשרת (services/scoring.js, services/teams.js) ולמסך/להדגמות (client, דרך Vite).
// docs/SPEC-modes.md סעיף 5.
//
// נרמול: הסרת ניקוד וטעמים (U+0591–U+05C7), סופיות → רגילות (ם→מ …), אנגלית → אותיות גדולות, כל מה שאינו אות – נמחק.
// דמיון (A = התשובה, n אותיות; G = הניחוש, m אותיות):
//   h = מקומות i < min(n, m) עם G[i] = A[i]
//   p = חפיפת מולטי־סט של שאר האותיות (בלי מקומות h, בלי ספירה כפולה)
//   score = (h + 0.5·p) / max(n, m)        percent = exact ? 100 : min(99, round(100·score))
//   marks[i] לכל אות בניחוש: hit | near | miss (near מוקצה לפי סדר הקריאה, עד שנגמרים המופעים)
const EPS = 1e-9;

export const FINAL_TO_BASE = Object.freeze({ 'ם': 'מ', 'ן': 'נ', 'ץ': 'צ', 'ף': 'פ', 'ך': 'כ' });
export const BASE_TO_FINAL = Object.freeze({ 'מ': 'ם', 'נ': 'ן', 'צ': 'ץ', 'פ': 'ף', 'כ': 'ך' });

const MARKS = /[֑-ׇ]/g;          // ניקוד, טעמים וסימנים
const LETTER = /^[א-תA-Za-z]$/;

// אות אחת (בלי ניקוד) → האות הבסיסית, או '' אם אינה אות
const baseLetter = (ch) => {
  if (!LETTER.test(ch)) return '';
  return FINAL_TO_BASE[ch] || (ch <= 'z' ? ch.toUpperCase() : ch);
};

// טקסט → מערך האותיות הבסיסיות
export function normalizeLetters(str) {
  const out = [];
  for (const ch of String(str ?? '').replace(MARKS, '')) {
    const b = baseLetter(ch);
    if (b) out.push(b);
  }
  return out;
}

// מערך אותיות (או טקסט) → טקסט לתצוגה: האות האחרונה בצורתה הסופית
export function withFinal(letters) {
  const a = typeof letters === 'string' ? [...letters] : Array.from(letters ?? []);
  return a.map((l, i) => (i === a.length - 1 && BASE_TO_FINAL[l]) || l).join('');
}

// טקסט → אותיות מנורמלות. מערך → אות לכל מקום (שומר על המיקומים; מקום שאינו אות = '' שלא מתאים לשום דבר)
const lettersFrom = (x) => (Array.isArray(x)
  ? x.map((c) => normalizeLetters(c)[0] ?? '')
  : normalizeLetters(x));

// דמיון בין ניחוש לתשובה (טקסט או מערך אותיות)
export function wordSimilarity(guess, answer) {
  const G = lettersFrom(guess);
  const A = lettersFrom(answer);
  const m = G.length;
  const n = A.length;
  const marks = G.map(() => 'miss');
  if (!n) return { score: 0, percent: 0, exact: false, hits: 0, nears: 0, marks, n, m };
  let hits = 0;
  const k = Math.min(n, m);
  for (let i = 0; i < k; i++) if (G[i] && G[i] === A[i]) { marks[i] = 'hit'; hits++; }
  const left = {};
  for (let j = 0; j < n; j++) if (!(j < m && marks[j] === 'hit')) left[A[j]] = (left[A[j]] || 0) + 1;
  let nears = 0;
  for (let i = 0; i < m; i++) {
    if (marks[i] === 'hit' || !G[i] || !(left[G[i]] > 0)) continue;
    marks[i] = 'near';
    left[G[i]]--;
    nears++;
  }
  const score = (hits + 0.5 * nears) / Math.max(n, m);
  const exact = n === m && hits === n;
  const percent = exact ? 100 : Math.min(99, Math.round(100 * score));
  return { score, percent, exact, hits, nears, marks, n, m };
}

// מגמה ביחס לניחוש הקודם (לפי הדמיון)
export function wordTrend(prevScore, score) {
  if (prevScore == null) return null;
  const d = Number(score) - Number(prevScore);
  if (d > EPS) return 'warmer';
  if (d < -EPS) return 'colder';
  return 'same';
}
