// קבועים ונוסחאות משותפים למערכת הניהול (לפי docs/SPEC-v3.md)
// הנוסחאות כאן משמשות לתצוגה מקדימה בלבד – החישוב המחייב נעשה בשרת (services/scoring.js)

// 100% בדיוק = "אש" (רק עליו V). 90–99 = רותח
export const BANDS = [
  { min: 100, name: 'אש', color: '#FFB800', ink: '#2A1600' },
  { min: 90, name: 'רותח', color: '#FF5A0A', ink: '#fff' },
  { min: 70, name: 'חם', color: '#FF8A1F', ink: '#fff' },
  { min: 40, name: 'פושר', color: '#F2C14E', ink: '#3a2a00' },
  { min: 15, name: 'קר', color: '#4FB3E8', ink: '#06283d' },
  { min: 0, name: 'קפוא', color: '#2F6FD6', ink: '#fff' },
];

// percent: 0–100
export function bandOf(percent) {
  const p = Number(percent) || 0;
  return BANDS.find((b) => p >= b.min) || BANDS[BANDS.length - 1];
}
// acc / heat: 0–1
export const bandOfAcc = (acc) => bandOf((Number(acc) || 0) * 100);

// ---------- סוגי שאלות (§2) ----------
export const QTYPES = {
  choice: { label: 'אמריקאית', icon: '🎯', desc: '2–4 תשובות, לכל תשובה אחוז קרבה' },
  number: { label: 'שאלת מספר', icon: '🔢', desc: 'מקישים מספר וסולמית · הדיוק לפי המרחק מהאמת' },
  word: { label: 'שאלת מילה', icon: '🔤', desc: 'רמז + 9 אותיות על מקשי הטלפון · מקישים את המילה' },
  poll: { label: 'סקר', icon: '📊', desc: 'מצביעים, ואז מעריכים כמה אחוז בחרו בתשובה מסוימת' },
  boom: { label: 'בום', icon: '💥', desc: 'מספר סודי (4 ספרות או יותר) · מסיים את הפרק' },
  mines: { label: 'שדה מוקשים', icon: '💣', desc: 'מאגר של נכונות ומוקשים · 9 על הלוח, כמו מקשי הטלפון' },
  // "סוג בפועל" במשחק (docs/SPEC-modes.md §3): שאלת מספר / מילה באופן "ניחוש קבוצתי" – סבב אש נגד קרח
  team_number: { label: 'מספר – ניחוש קבוצתי', icon: '🔥', desc: 'שאלת מספר באופן ניחוש קבוצתי · אש נגד קרח', team: true },
  team_word: { label: 'מילה – ניחוש קבוצתי', icon: '🔥', desc: 'שאלת מילה באופן ניחוש קבוצתי · אש נגד קרח', team: true },
};
// הסוגים "הרגילים" (בלי "שדה מוקשים" ובלי שאלת מילה)
export const TYPE_ORDER = ['choice', 'number', 'poll', 'boom'];
// "סוג בפועל" של ניחוש קבוצתי (סבב אחד של אש נגד קרח). לא שאלת הדחה ולא בום – נספרות רק בטבלת הערב
export const TEAM_TYPES = ['team_number', 'team_word'];
// שאלות מספר / מילה: שאלה אחת במאגר, ובכל משחק בוחרים לה אופן (בום / ניחוש אישי / ניחוש קבוצתי)
export const OPEN_TYPES = ['number', 'word'];
// הסוגים שאפשר לשבץ במשחק: גם "שדה מוקשים" (סוג של שאלת בום) ושאלת מילה
export const GAME_TYPES = ['choice', 'number', 'word', 'poll', 'boom', 'mines'];
// הסוגים במאגר השאלות, ברשימות הרעיונות, בסינון לפי סוג ובייבוא מקובץ – כל הסוגים
export const BANK_TYPES = GAME_TYPES;
// קבוצות הסוגים בבורר של טופס השאלה: הרגילים, ואחריהם – בנפרד – שאלות המספר והמילה (שלושה אופנים במשחק)
export const TYPE_GROUPS = [
  { key: 'main', types: ['choice', 'poll', 'boom', 'mines'] },
  { key: 'open', title: 'שאלת מספר · שאלת מילה', sub: 'שאלה אחת – שלושה אופנים: במשחק בוחרים לה בום (סיום פרק) / ניחוש אישי / ניחוש קבוצתי', types: OPEN_TYPES },
];
// אופן השאלה במשחק (game_questions.mode) – רק לשאלות מספר / מילה
export const MODES = {
  boom: { label: 'בום (סיום פרק)', short: 'בום', icon: '💥', desc: 'שחקני הגמר מנחשים בתורות, עם חום – כמו שאלת בום. מסיים את הפרק' },
  individual: { label: 'ניחוש אישי', short: 'אישי', icon: '👤', desc: 'כל שחקן מנחש פעם אחת – שאלת הדחה רגילה' },
  team: { label: 'ניחוש קבוצתי', short: 'קבוצתי', icon: '🔥', desc: 'סבב אש נגד קרח – ניחוש אחד לכל שחקן, ציון הקבוצה = הממוצע' },
};
export const MODE_ORDER = ['boom', 'individual', 'team'];

// ---------- שדה מוקשים ----------
// מאגר של 9–60 תשובות (נכונות + מוקשים). על הלוח 9 בכל רגע (מקשים 1–9); כל תשובה שנחשפת מתחלפת באחרת מהמאגר,
// ואף פעם לא כל הלוח מוקשים. השורדים מתחלקים ב-POOL נקודות; אין שורדים – אף אחד לא זוכה
export const MINES = {
  CELLS: 9, MIN_ANSWERS: 9, MAX_ANSWERS: 60, POOL: 200, POOL_MAX: 10000, TURN_SEC: 10, MIN_TURN: 5, MAX_TURN: 60,
  TEXT_MAX: 24, WHY_MAX: 80, PLAYERS: 4, MIN_PLAYERS: 2, MAX_PLAYERS: 12,
};
// סדר התורות
export const MINES_TURNS = {
  order: { label: 'לפי הסדר', icon: '↻', desc: 'הסדר נקבע בהגרלה בתחילת השאלה ונשמר עד הסוף. משחק מסודר.' },
  random: { label: 'הגרלה בכל תור', icon: '🎲', desc: 'לפני כל תור מגרילים מי עונה – יותר לחץ ומתח. אף אחד לא מקבל תור שלישי לפני שכולם היו פעם אחת.' },
};
export const minesShare = (pool, survivors) => (survivors > 0 ? pool / survivors : 0);
// קישור להדמיה של שאלה (גם לפני שנשמרה): q = { text, options: [{text, ok, why}], pool, time_limit_sec, players, turn_mode }
export function minesDemoUrl(q) {
  const data = {
    q: q.text || '',
    cells: (q.options || []).filter((c) => String(c.text || '').trim()).map((c) => ({ t: c.text.trim(), ok: Boolean(c.ok), why: c.why || '' })),
    pool: Number(q.pool) || MINES.POOL,
    sec: Number(q.time_limit_sec) || MINES.TURN_SEC,
    players: Number(q.players) || MINES.PLAYERS,
    turns: q.turn_mode === 'random' ? 'random' : 'order',
  };
  return `/screen/demo-mines#q=${encodeURIComponent(JSON.stringify(data))}`;
}
// תאימות לנתונים ישנים: scored → choice
export const typeOf = (t) => (t === 'scored' || !t ? 'choice' : t);
export const isBoom = (q) => typeOf(q?.type) === 'boom';
// שאלה "מסוג בום": בום, או שדה מוקשים (משחקים בה שחקני הגמר, באותו מקום בפרק)
export const isBoomKind = (t) => { const x = typeOf(t); return x === 'boom' || x === 'mines'; };
// "סוג בפועל" של ניחוש קבוצתי (team_number / team_word – במשחק, או סוג ישן לפני ההגירה)
export const isTeamKind = (t) => TEAM_TYPES.includes(typeOf(t));
// הסוג במאגר: סוגים ישנים team_number / team_word → number / word
const LEGACY_BASE = { team_number: 'number', team_word: 'word' };
export const baseType = (t) => { const x = typeOf(t); return LEGACY_BASE[x] || x; };
// ספירת השאלות לפי סוג – סוגים ישנים (team_number / team_word) נספרים כשאלת מספר / מילה
export const typeCounts = (counts) => Object.entries(counts || {}).reduce((acc, [t, n]) => {
  const k = baseType(t);
  acc[k] = (acc[k] || 0) + Number(n || 0);
  return acc;
}, {});
// שאלת מספר / מילה (יש לה אופן במשחק)
export const isOpenKind = (t) => OPEN_TYPES.includes(baseType(t));
// האופן בפועל (כמו modeOf בשרת): מספר / מילה – הערך אם תקין, אחרת ניחוש אישי (סוג ישן קבוצתי – ניחוש קבוצתי). אחר – null
export const modeOf = (type, mode) => {
  if (!isOpenKind(type)) return null;
  if (MODES[mode]) return mode;
  return isTeamKind(type) ? 'team' : 'individual';
};
// "הסוג בפועל" לפי האופן (docs/SPEC-modes.md §3) – כך כל הבדיקות (isBoomKind, isTeamKind, חלוקה לפרקים) עובדות כרגיל
export const kindOf = (type, mode) => {
  const b = baseType(type);
  const m = modeOf(type, mode);
  if (m === 'boom') return 'boom';
  if (m === 'team') return b === 'word' ? 'team_word' : 'team_number';
  return b;
};
// שאלת מספר שאפשר לשבץ כבום: תשובה שלמה 0..999,999,999 (חייבים לפגוע בה בדיוק בהקשה)
export const boomReady = (q) => {
  if (baseType(q?.type) !== 'number') return true;
  const v = q?.answer_value;
  const n = Number(v);
  return v !== '' && v != null && Number.isInteger(n) && n >= 0 && n <= 999999999;
};

// ---------- שאלות קבוצתיות: אש נגד קרח ----------
// האש בימין המסך, הקרח בשמאל. כל שאלה קבוצתית = סבב אחד; פגיעה מדויקת לוקחת את הסבב, ובסוף הזמן – הקבוצה הקרובה
export const TEAM = {
  fire: { name: 'קבוצת האש', short: 'אש', icon: '🔥', color: '#FF5A0A', pale: '#FFF1E6', ink: '#A2470F', seek: 'מחפשים חום' },
  ice: { name: 'קבוצת הקרח', short: 'קרח', icon: '❄', color: '#2F6FD6', pale: '#EAF3FC', ink: '#1D4A80', seek: 'מחפשים קור' },
};
export const TEAM_KEYS = ['fire', 'ice'];
// גבולות וברירות מחדל לשאלה קבוצתית (כמו בשרת – services/questions.js)
export const TEAM_Q = {
  SEC: 90, MIN_SEC: 30, MAX_SEC: 300,          // אורך הסבב
  POINTS: 100, BONUS: 50, PTS_MAX: 10000,      // נקודות לקבוצה המנצחת / בונוס פגיעה
  BURN: 13, BURN_MIN: 5, BURN_MAX: 60,         // מילה: כל כמה שניות נעלמת אות מסיחה (0 = כבוי)
  ANS_MAX: 999999999, WORD_MIN: 2, WORD_MAX: 6, TILES: 9,
};
// אופן החלוקה לקבוצות (settings.team_mode) ומי משחק (settings.team_who)
export const TEAM_MODES = {
  auto: { label: 'אוטומטית', short: 'אוטומטית', icon: '⚖', rec: true, desc: 'כל מצטרף נכנס לקבוצה הקטנה יותר (לסירוגין). אפשר להעביר שחקנים בלוח המנחה בכל רגע.' },
  manual: { label: 'המנחה מחלק', short: 'המנחה מחלק', icon: '✋', desc: 'מצטרפים חדשים ממתינים לשיבוץ, ואתם משבצים אותם בלוח המנחה. מי שלא שובץ עד השאלה הקבוצתית – נכנס לקבוצה הקטנה.' },
  draw_once: { label: 'הגרלה אחת לכל המשחק', short: 'הגרלה אחת', icon: '🎲', desc: 'בפעם הראשונה שמגיעים לחלק הקבוצתי המערכת מגרילה שתי קבוצות שוות, והמסך מציג את ההגרלה. הקבוצות נשארות כך עד סוף המשחק (מצטרפים חדשים – לקבוצה הקטנה).' },
  draw: { label: 'הגרלה מחדש בכל פעם', short: 'הגרלה בכל פעם', icon: '🔁', desc: 'לפני כל פרק קבוצתי (ולפני כל שאלה קבוצתית בפרק אישי) המערכת מגרילה מחדש שתי קבוצות שוות, והמסך מציג את ההגרלה.' },
};
export const TEAM_WHO = {
  all: { label: 'כל השחקנים', rec: true, desc: 'גם מי שהודח בפרק משחק בשאלות הקבוצתיות.' },
  active: { label: 'רק מי שפעיל בפרק', desc: 'מי שהודח בפרק צופה בסבב ולא מנחש.' },
};
// המילים ששומעים אחרי ניחוש: באש מחפשים חום, בקרח – קור (המילים הפוכות)
const TEAM_LOS = [0.9, 0.7, 0.4, 0.15, 0];
const TEAM_BANDS = { fire: ['רותח', 'חם', 'פושר', 'קר', 'קפוא'], ice: ['קפוא', 'קר', 'פושר', 'חם', 'רותח'] };
export const TEAM_WORD_COLOR = { 'רותח': '#FF5A0A', 'חם': '#FF8A1F', 'פושר': '#F2C14E', 'קר': '#4FB3E8', 'קפוא': '#2F6FD6' };
export function teamBandWord(team, heat) {
  const h = Number(heat) || 0;
  if (h >= 1) return 'פגיעה!';
  const list = TEAM_BANDS[team] || TEAM_BANDS.fire;
  return list[TEAM_LOS.findIndex((lo) => h >= lo - 1e-9)] ?? list[list.length - 1];
}
// חום של ניחוש מספר (כמו בבום): 1 − |ניחוש − תשובה| ÷ תשובה, לא פחות מ-0
export const teamNumberHeat = (guess, ans) => boomHeat(Number(guess), Number(ans));

// ---------- מילה קבוצתית: אותיות (עברית או אנגלית – כמו בשרת, services/teams.js) ----------
const FINAL_TO_BASE = { 'ם': 'מ', 'ן': 'נ', 'ץ': 'צ', 'ף': 'פ', 'ך': 'כ' };
// הצורה שעל המקש: סופית → רגילה, אנגלית → אות גדולה
export const baseLetter = (ch) => FINAL_TO_BASE[ch] || String(ch).toUpperCase();
const BASE_TO_FINAL = { 'מ': 'ם', 'נ': 'ן', 'צ': 'ץ', 'פ': 'ף', 'כ': 'ך' };
// אותיות (בצורה הרגילה) → מילה לתצוגה: האות האחרונה בצורתה הסופית
export const withFinal = (letters) => letters.map((l, i) => (i === letters.length - 1 && BASE_TO_FINAL[l]) || l).join('');
const LETTERS = /^[א-תA-Za-z]+$/;
const HEB_CH = /[א-ת]/;
const LAT_CH = /[A-Za-z]/;
// מילה באנגלית – נכתבת משמאל לימין
export const isLatinWord = (w) => LAT_CH.test(String(w || ''));
// המילה כפי שנכתבה (עם סופיות), בלי רווחים. באנגלית – באותיות גדולות
export const cleanWord = (w) => String(w || '').replace(/[\s‎‏]/g, '').toUpperCase();
// האותיות המסיחות: בלי רווחים / פסיקים, בצורה הרגילה (לא סופית), כל אות פעם אחת
export const cleanDecoys = (d) => [...new Set([...String(d || '').replace(/[\s,،;.\-–‎‏]/g, '')].map(baseLetter))].join('');
// קוד התשובה: רק הספרות (בלי רווחים / מקפים)
export const cleanCode = (c) => String(c ?? '').replace(/[\s,.\-–_/|]+/g, '');
// סדר קבוע של אותיות להשלמת הלוח בתצוגה המקדימה (השרת משלים בעצמו)
const FILL_ORDER = 'שרלמנתקבדגהוזחטיכסעפצא';
const FILL_ORDER_EN = 'ETAOINSRHLDCUMFPGWYBVK';
// בעיה במילה / במסיחים (כמו הבדיקה בשרת), או '' אם תקין
export function teamWordProblem(word, decoys) {
  const w = cleanWord(word);
  if (!w) return 'יש לכתוב את המילה';
  if (!LETTERS.test(w)) return 'המילה – אותיות בלבד, בעברית או באנגלית (בלי רווחים, ניקוד, מספרים או סימנים)';
  if (HEB_CH.test(w) && LAT_CH.test(w)) return 'המילה – כולה בעברית או כולה באנגלית';
  if (w.length < TEAM_Q.WORD_MIN || w.length > TEAM_Q.WORD_MAX) return `המילה – בין ${TEAM_Q.WORD_MIN} ל-${TEAM_Q.WORD_MAX} אותיות`;
  const raw = String(decoys || '').replace(/[\s,،;.\-–‎‏]/g, '');
  if (raw && !LETTERS.test(raw)) return 'האותיות המסיחות – אותיות בלבד (עברית או אנגלית)';
  const letters = new Set([...w].map(baseLetter));
  const bad = [...cleanDecoys(raw)].filter((ch) => letters.has(ch));
  if (bad.length) return `אות מסיחה לא יכולה להיות אות שבמילה: ${bad.join(', ')}`;
  const room = TEAM_Q.TILES - letters.size;
  if (cleanDecoys(raw).length > room) return `יש מקום ל-${room} אותיות מסיחות בלבד (9 מקשים פחות ${letters.size} האותיות השונות במילה)`;
  return '';
}
// בעיה בקוד התשובה (כמו בשרת), או '' אם תקין / ריק. word – מילה תקינה
export function teamCodeProblem(word, code) {
  const c = cleanCode(code);
  if (!c) return '';
  const letters = [...cleanWord(word)].map(baseLetter);
  if (!/^[1-9]+$/.test(c)) return 'קוד התשובה – ספרות 1 עד 9 בלבד';
  if (c.length !== letters.length) return `קוד התשובה – ספרה לכל אות במילה: ${letters.length} ספרות (נכתבו ${c.length})`;
  const digitOf = {};
  const letterOf = {};
  for (let i = 0; i < c.length; i++) {
    const l = letters[i];
    const d = c[i];
    if (digitOf[l] && digitOf[l] !== d) return `האות ${l} חוזרת במילה – צריך להקיש אותה באותה ספרה בכל פעם (${digitOf[l]})`;
    if (letterOf[d] && letterOf[d] !== l) return `הספרה ${d} כבר של האות ${letterOf[d]} – לכל אות אחרת ספרה אחרת`;
    digitOf[l] = d;
    letterOf[d] = l;
  }
  return '';
}
// לוח לדוגמה (9 אריחים): האותיות השונות של המילה + המסיחים + השלמה. seed – לסידור "אקראי" שחוזר על עצמו.
// code – קוד התשובה (תקין): אותיות המילה על המקשים שלו, ורק שאר האותיות מעורבבות (כמו במשחק)
export function teamPreviewTiles(word, decoys, seed = 1, code = '') {
  const letters = [...cleanWord(word)].map(baseLetter);
  const uniq = [...new Set(letters)];
  const dec = [...cleanDecoys(decoys)].filter((ch) => !uniq.includes(ch)).slice(0, Math.max(0, TEAM_Q.TILES - uniq.length));
  const order = isLatinWord(letters.join('')) ? FILL_ORDER_EN : FILL_ORDER;
  const fill = [...order].filter((ch) => !uniq.includes(ch) && !dec.includes(ch)).slice(0, Math.max(0, TEAM_Q.TILES - uniq.length - dec.length));
  const others = [...dec.map((l) => ({ l, kind: 'decoy' })), ...fill.map((l) => ({ l, kind: 'auto' }))];
  // ערבוב דטרמיניסטי לפי seed (mulberry32 – מתערבב טוב גם כש-seed קטן: 7, 8, 9...)
  let a = Math.round(Number(seed) || 0) | 0;
  const rnd = () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const shuffle = (arr) => {
    const x = [...arr];
    for (let i = x.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [x[i], x[j]] = [x[j], x[i]]; }
    return x;
  };
  const c = cleanCode(code);
  let tiles;
  if (c && !teamCodeProblem(word, c)) {
    const rest = shuffle(others);
    tiles = Array.from({ length: TEAM_Q.TILES }, () => null);
    letters.forEach((l, i) => { tiles[Number(c[i]) - 1] = { l, kind: 'word' }; });
    tiles = tiles.map((t) => t || rest.shift() || { l: '', kind: 'auto' });
  } else tiles = shuffle([...uniq.map((l) => ({ l, kind: 'word' })), ...others]);
  return { tiles, keys: letters.map((l) => tiles.findIndex((t) => t.l === l) + 1) };
}
// קישור להדמיה "איך זה נראה" (גם לפני שהשאלה נשמרה)
export function teamDemoUrl(q) {
  const t = baseType(q?.type);
  const data = t === 'word'
    ? { kind: 'word', word: cleanWord(q.word), clue: q.text || '', decoys: cleanDecoys(q.decoys), code: teamCodeProblem(q.word, q.code) ? '' : cleanCode(q.code) }
    : {
      kind: 'number', q: q?.text || '', ans: Number(q?.answer_value) || 0,
      min: q?.range_min === '' || q?.range_min == null ? null : Number(q.range_min),
      max: q?.range_max === '' || q?.range_max == null ? null : Number(q.range_max),
    };
  return `/screen/demo-fireice#q=${encodeURIComponent(JSON.stringify(data))}`;
}

// ---------- סולמות לשאלה מספרית (§3) ----------
export const SCALES = {
  percent: {
    label: 'אחוז קרבה', def: 100, tolLabel: 'אחוז טעות שבו הדיוק מגיע ל-0 (T)', tolUnit: '%',
    explain: 'כל שחקן מנוקד לפי כמה אחוזים הוא רחוק מהתשובה. עם T=100%, מי שטעה בכפליים או יותר מקבל 0. מתאים לרוב השאלות.',
  },
  log: {
    label: 'יחסי (לוגריתמי)', def: 10, tolLabel: 'פי כמה צריך לטעות כדי לקבל 0 (K)', tolUnit: 'פי',
    explain: 'לכמויות שנעות בין סדרי גודל – אוכלוסייה, מרחק, מחיר. טעות "פי 2" שווה בכל גודל. עם K=10, מי שטעה פי 10 מקבל 0.',
  },
  linear: {
    label: 'ליניארי', def: null, tolLabel: 'טווח – המרחק שבו הדיוק מגיע ל-0', tolUnit: 'יחידות',
    explain: 'לטווח סגור – שנה, גיל, אחוזים. כל יחידה של טעות מורידה אותו דבר. חובה לקבוע טווח (למשל 50 שנה).',
  },
};

const clamp01 = (x) => Math.max(0, Math.min(1, x));

// דיוק בשאלה מספרית. מחזיר 0–1, או null אם אי אפשר לחשב
export function numberAccuracy({ answer_value, scale = 'percent', tolerance }, guess) {
  const t = Number(answer_value);
  const g = Number(guess);
  if (answer_value === '' || answer_value == null || Number.isNaN(t) || guess === '' || guess == null || Number.isNaN(g)) return null;
  const tol = tolerance === '' || tolerance == null ? null : Number(tolerance);
  if (scale === 'log') {
    const K = tol || SCALES.log.def;
    if (g <= 0 || t <= 0 || K <= 1) return 0;
    return clamp01(1 - Math.abs(Math.log(g / t)) / Math.log(K));
  }
  if (scale === 'linear' || (scale === 'percent' && t === 0)) {
    const range = tol;
    if (!range || range <= 0) return null;
    return clamp01(1 - Math.abs(g - t) / range);
  }
  const T = tol || SCALES.percent.def;
  return clamp01(1 - Math.abs(g - t) / (Math.abs(t) * (T / 100)));
}

// ניקוד (§4): 1000 נקודות – 85% דיוק ו-15% מהירות
export const MAX_POINTS = 1000;
const ACC_SHARE = 0.85;
const SPEED_SHARE = 0.15;

// מהירות (0–1): עד 2 שניות – מלאה, ויורדת עד 0 בסוף הזמן
export function speedOf(ms, limitSec = 20) {
  if (ms <= 2000) return 1;
  const limit = limitSec * 1000;
  return limit <= 2000 ? 0 : clamp01((limit - ms) / (limit - 2000));
}

export function pointsFor(acc, speed = 0, exactBonus = 200) {
  if (!(acc > 0)) return 0;
  return MAX_POINTS * (ACC_SHARE * acc + SPEED_SHARE * speed) + (acc === 1 ? exactBonus : 0);
}

// כמה מודחים בשאלה (§5)
export function elimQuota(n, r, finalists = 2) {
  if (!r || n <= finalists) return 0;
  return Math.max(0, Math.min(n - finalists, Math.round((n - finalists) / r)));
}

// חום בבום (§6): יחסי למרחק מהתשובה, ביחס לתשובה עצמה. 0 = רחוק ממנה כגודלה (0, או כפול ממנה ומעלה)
export function boomHeat(guess, target) {
  const t = Math.abs(target);
  return clamp01(1 - Math.abs(guess - t) / (t || 9));
}

export const DEFAULT_SETTINGS = { eliminated_mode: 'out', exact_bonus: 200, boom_bonus: 500, boom_guess_sec: 10, finalists: 2 };
export const ELIM_PER_CHAPTER = 6;

export const fmt = (x) => (x == null || Number.isNaN(Number(x)) ? '—' : Math.round(Number(x)).toLocaleString('he-IL'));
export const fmtNum = (x) => (x == null || x === '' ? '—' : Number(x).toLocaleString('he-IL', { maximumFractionDigits: 4 }));
export const pct = (acc) => (acc == null ? '—' : `${Math.round(Number(acc) * 100)}%`);

export function isPrime(n) {
  if (!Number.isInteger(n) || n < 2) return false;
  for (let i = 2; i * i <= n; i += 1) if (n % i === 0) return false;
  return true;
}

export const DIFFICULTY = { 1: 'קל', 2: 'בינוני', 3: 'קשה' };
export const STATUS = { draft: 'טיוטה', live: 'פעיל', ended: 'הסתיים' };

// אפשרויות ממוינות מהחם לקר (לשאלות אמריקאיות)
export function hottestFirst(options = []) {
  return options
    .map((o, i) => ({ ...o, n: o.n ?? i + 1 }))
    .sort((a, b) => (Number(b.percent) || 0) - (Number(a.percent) || 0));
}
