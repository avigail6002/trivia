// ===== משחק קבוצות ("קבוצות מרובות") – זהויות הקבוצות וחישובים משותפים למסך =====
// כרגע בשימוש בהדמיה (/screen/demo-squads). במשחק האמיתי השרת ישלח את אותו מבנה:
// players[i].squad = { key, name, logo, color } · state.squads = { list: [...], ... } · state.squad = הסצנה הנוכחית

// 12 זהויות. הסדר נבחר כך שגם 2–4 הראשונות שונות מאוד זו מזו (זהב / כחול / ירוק / ורוד).
// הצבע תמיד מופיע יחד עם הלוגו – כדי שאפשר יהיה להבחין גם בלי להבדיל בין צבעים
export const SQUADS = [
  { key: 'lions', name: 'אריות', logo: '🦁', color: '#F5B700' },
  { key: 'dolphins', name: 'דולפינים', logo: '🐬', color: '#1E9BF0' },
  { key: 'frogs', name: 'צפרדעים', logo: '🐸', color: '#3DBB4E' },
  { key: 'flamingos', name: 'פלמינגו', logo: '🦩', color: '#F062B0' },
  { key: 'owls', name: 'ינשופים', logo: '🦉', color: '#9B6BFF' },
  { key: 'foxes', name: 'שועלים', logo: '🦊', color: '#FF6B1A' },
  { key: 'turtles', name: 'צבים', logo: '🐢', color: '#14B8A6' },
  { key: 'bugs', name: 'חיפושיות', logo: '🐞', color: '#E5484D' },
  { key: 'whales', name: 'לווייתנים', logo: '🐳', color: '#5B7CFA' },
  { key: 'wolves', name: 'זאבים', logo: '🐺', color: '#A3B1C6' },
  { key: 'bears', name: 'דובים', logo: '🐻', color: '#C08552' },
  { key: 'parrots', name: 'תוכים', logo: '🦜', color: '#A3D10F' },
];
export const SQUADS_MAX = SQUADS.length;
export const PER_MAX = 60;           // שחקנים בקבוצה
export const FINALISTS_MAX = 16;     // שחקני גמר בבום, מכל הקבוצות יחד
// בבום מילה (מעגל סביב המילה) ובשדה מוקשים (שורת תורות) – מעל 12 השמות כבר נדחסים
export const finalistsMax = (boom) => (boom === 'number' ? FINALISTS_MAX : 12);

// own – קבוצה עם שם שבחרו במוסד ("הנשרים", "קבוצה 5"): השם כמו שהוא
export const squadName = (s) => (!s ? '' : !s.own ? `קבוצת ה${s.name}` : /^קבוצ[הת]\s/.test(s.name) ? s.name : `קבוצת ${s.name}`);
export const squadMark = (s) => (s && !s.own ? s.logo : '');

// ---- סידור אריחים ברשת: כמה עמודות לכמה פריטים, כך שיהיו הכי גדולים שאפשר בשטח W×H ----
// aspect – יחס רוחב/גובה רצוי לאריח
export function bestGrid(n, W, H, aspect = 1.6, maxCols = n > 24 ? 10 : n > 12 ? 8 : 6) {
  let best = { cols: 1, rows: n, w: 0, h: 0 };
  for (let cols = 1; cols <= Math.min(n, maxCols); cols++) {
    const rows = Math.ceil(n / cols);
    let w = W / cols;
    let h = w / aspect;
    if (h * rows > H) { h = H / rows; w = h * aspect; }
    if (w * h > best.w * best.h) best = { cols, rows, w, h };
  }
  return best;
}

// ---- צפיפות "מסלולי הקבוצות" בחשיפה ----
// lane – גובה שורה (rem) · member – איך מוצג כל שחקן: avatar | dot | cloud · size – גודל (rem)
export function laneLayout(nTeams, per, areaH) {
  const gap = nTeams <= 4 ? 1.2 : nTeams <= 8 ? 0.8 : 0.5;
  const lane = Math.min(10.5, (areaH - gap * (nTeams - 1)) / nTeams);
  let member = 'avatar';
  if (lane < 6 || per > 8) member = 'dot';
  if (per > 25) member = 'cloud';
  const size = member === 'avatar' ? Math.min(5, lane * 0.5)
    : member === 'dot' ? Math.max(0.9, Math.min(1.9, lane * 0.32))
      : Math.max(0.7, Math.min(1.25, lane * 0.22));
  return { lane, gap, member, size, names: nTeams <= 6 };
}

// ---- גודל האייקון בכרטיס קבוצה (לובי / הצגת הקבוצות) ----
// האייקון הכי גדול שעדיין נכנסים בו כל השחקנים בשורות (w×h ב-rem, רווח gap בין אייקונים)
export function rosterCell(per, w, h, gap = 0.3) {
  let lo = 0.5, hi = 5.6;
  for (let k = 0; k < 20; k++) {
    const s = (lo + hi) / 2;
    const fit = Math.floor((w + gap) / (s + gap)) * Math.floor((h + gap) / (s + gap));
    if (fit >= Math.max(1, per)) lo = s; else hi = s;
  }
  return lo;
}

export const avg = (arr) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0);
export const pct = (x) => `${Math.round((Number(x) || 0) * 100)}%`;
export const fmtPts = (x) => Math.round(Number(x) || 0).toLocaleString('en-US');

// דירוג לפי ניקוד (שוויון – לפי סדר הקבוצות)
export function rankOf(list, val) {
  const order = [...list].sort((a, b) => val(b) - val(a) || a.i - b.i);
  return new Map(order.map((s, i) => [s.key, i + 1]));
}

// חום של ניחוש מילה (כמו בשרת): אות במקום – 1, אות נכונה במקום אחר – חצי
export function wordHeat(g, ans) {
  let exact = 0;
  const left = {};
  const rest = [];
  ans.forEach((a, i) => { if (g[i] === a) exact++; else { left[a] = (left[a] || 0) + 1; rest.push(g[i]); } });
  let mis = 0;
  for (const x of rest) if (left[x] > 0) { mis++; left[x]--; }
  return (exact + 0.5 * mis) / ans.length;
}

// ---- אותיות (כמו services/teams.js) ----
const FINAL_TO_BASE = { 'ם': 'מ', 'ן': 'נ', 'ץ': 'צ', 'ף': 'פ', 'ך': 'כ' };
const BASE_TO_FINAL = { 'מ': 'ם', 'נ': 'ן', 'צ': 'ץ', 'פ': 'ף', 'כ': 'ך' };
export const lettersOf = (w) => [...String(w || '')].filter((c) => /^[א-ת]$/.test(c)).map((c) => FINAL_TO_BASE[c] || c);
export const withFinal = (ls) => ls.map((l, i) => (i === ls.length - 1 && BASE_TO_FINAL[l]) || l).join('');
// התמונה שהעלו לקבוצה
export const squadImg = (s) => (!s?.file ? null : s.file.startsWith('data:') ? s.file : `/brand-assets/${encodeURIComponent(s.file)}`);
