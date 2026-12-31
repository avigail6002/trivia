// מנוע המשחק "חם וקר" v3: פרקים, שאלות הדחה, סקר + הערכה, בום, ושידור עדכונים למסכים
//
// מצב המשחק:  draft (טיוטה) → live (פעיל) → ended (הסתיים)
// שלב (stage, נשמר ב-q_state):
//   idle (לובי / תחילת פרק, לפני פתיחת הפריט)
//   לפני המענה (כל הסוגים):  intro (מסך הסבר, בפעם הראשונה של כל סוג) → media → show (השאלה) → options (האפשרויות) → open / boom
//     ההקשות נקלטות רק ב-open, ו-LEAD_MS לפניו (שהטלפונים יהיו מוכנים לפני שהמסך מציג "הקישו") – ראו phoneView
//   שאלה (choice / number):  open → closed → revealed
//   סקר (poll):               open → closed → est_show → est_open → est_closed → poll_result (תוצאות הסקר) → revealed (הדחה)
//   בום:                      boom → chapter_end (בום שמכריע פרק עם הדחות) | boom_end (דו־קרב בונוס, הפרק ממשיך)
//   שדה מוקשים (mines):        סוג של שאלת בום – אותם שלבים ואותו מקום בפרק, אבל במקום ניחוש המספר הסודי
//                              שחקני הגמר מקישים בתורם משבצת 1–9 (services/mines.js). השורדים מתחלקים בנקודות השאלה,
//                              וכשהלוח מכריע פרק – כל השורדים הם מנצחי הפרק (winner_id = המוביל מביניהם, final_rank = 1 לכולם)
//   שאלה קבוצתית ("אש נגד קרח", team_number / team_word – docs/SPEC-teams.md):
//                              intro? → teams? (מסך הקבוצות) → show? → team (הסבב החי, טיימר בשרת) → team_end (התוצאה)
//                              לא שאלת הדחה ולא בום: לא נספרת בהדחות ולא בניקוד הפרק – רק בטבלת הערב. החוקים – services/teams.js
//                              ניחוש אחד לשחקן (single); ציון הקבוצה = ממוצע הנקודות של חבריה, וכל מי שניחש מקבל אותו
// שאלת מספר / מילה – אופן לכל משחק (game_questions.mode, docs/SPEC-modes.md): boom | individual | team.
//   items() מחזיר "סוג בפועל" (question.type): number+boom / word+boom → boom, number+team → team_number,
//   word+team → team_word, אחרת number / word. question.base = הסוג הגלובלי, question.mode = האופן.
//   מילה: question.board = לוח 9 האותיות (teams.boardFor, דטרמיניסטי לפי "<משחק>:<שאלה>") – בשרת בלבד
// הפרקים נקבעים בעורך (game_questions.chapter). אפשר כמה בומים בפרק, ופרק בלי בום.
// לכל פרק: עם הדחות (לקראת הבום האחרון בפרק) או בלי הדחות (שחקני כל בום מוגרלים). ראו docs/SPEC-v3.md סעיפים 5–7, 14
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { db, BRAND_DIR } = require('../db');
const tz = require('../tz');
const scoring = require('./scoring');
const { toQuestion, BOOM_MAX, optionTour } = require('./questions');
const mines = require('./mines');
const teams = require('./teams');
const squads = require('./squads');
const { avatarOf, seenBy, setLook, ensureOwn, autoName, byName } = require('./players');
const questionFlow = require('./questionFlow');
const ICONS = require('../shared/icons.json');
const BACKDROPS = require('../shared/backdrops.json');
const WAIT_PAGE = require('../shared/wait-page.json');

const GRACE_MS = 1500;            // זמן חסד לעיכוב של ימות המשיח אחרי שהשעון על המסך הגיע לאפס
// כולם ענו: השאלה נסגרת בלי לחכות לסוף הטיימר – אחרי רגע קצר, שבו רואים במסך את התשובה האחרונה נכנסת
const ALL_ANSWERED_MS = Number(process.env.ALL_ANSWERED_MS ?? 1000);
const BOOM_GRACE_MS = 3000;       // גיבוי בשרת: עוד 3 שניות חסד אחרי שעון הניחוש (סעיף 14.5)
const BOOM_FIRST_LEAD_MS = Number(process.env.BOOM_FIRST_LEAD_MS) || 12000; // עד שהטלפון יקבל את הוראת הבום הראשונה
// בום עם הגרלה: המסך מציג את סצנת ההגרלה (~7 שניות) ואחריה את כרטיס הבום (~3.3 שניות).
// עד שהן נגמרות הטלפונים ממתינים – הבום לא מתחיל לפני שכולם ראו את ההגרלה
const BOOM_DRAW_SHOW_MS = Number(process.env.BOOM_DRAW_SHOW_MS) || 10500;
// שאלת בום: שלב show מתחיל בכרטיס "בום!" במסך, ורק אחריו מוצגת השאלה עם הטיימר (boom_show_sec)
// כמה זמן המסך מציג את ההגרלה; במשחק מורחב – את הנציגים של הקבוצות
// במשחק מוסד השאלה נחשפת רק אחרי הנציגים, ושנייה אחר כך כבר עונים – כדי שלא יהיה זמן להתכונן
const pickShowMs = (s) => (s.squads ? squads.PICK_MS + squads.ASK_MS : BOOM_DRAW_SHOW_MS);
const BOOM_CARD_MS = Number(process.env.BOOM_CARD_MS ?? 3300);
const BOOM_TICK_MS = 250;
const GUESS_POINTS = 20;          // נקודות ערב לכל ניחוש של שחקן גמר שלא ניצח
// שדה מוקשים: הטלפון של מי שבתור מקבל את ההוראה עד כך אחרי תחילת התור (אחרת – גיבוי בשרת: לא הקיש בזמן).
// מי שלא מחובר בטלפון – בלי ההמתנה הזו. הקשה עד MINES_EARLY_MS לפני שהמסך מציג "תורך" – נקלטת
const MINES_PROMPT_LEAD = Number(process.env.MINES_PROMPT_LEAD_MS) || 6000;
const MINES_SLACK_MS = 3000;      // גיבוי בשרת: עוד 3 שניות אחרי הדדליין (שכבר כולל 3 שניות חסד) – ואז "לא הקיש בזמן"
const MINES_EARLY_MS = 1500;
const FINALISTS_MAX = 12;         // שחקני גמר לבום / לשדה מוקשים (בבום העורך מגביל ל-10)
// שאלות קבוצתיות: כמה שניות מוצג מסך הקבוצות לפני השאלה (0 = עד הלחיצה של המנחה), והארכת סבב מלוח המנחה
const TEAMS_SHOW_SEC = Number(process.env.TEAMS_SHOW_SEC ?? 10);
const TEAM_EXTEND_MIN = 5;
const TEAM_EXTEND_MAX = 300;
// חלוקה: אוטומטית בהצטרפות / המנחה מחלק / הגרלה לפני כל שאלה קבוצתית (בפרק קבוצתי – בכל פרק) / הגרלה אחת לכל המשחק
const TEAM_MODES = ['auto', 'manual', 'draw', 'draw_once'];
const TEAM_WHO = ['all', 'active'];              // מי משחק: כל השחקנים / רק מי שעדיין פעיל בפרק
const TIMED = ['open', 'est_open'];
const PRE_STAGES = ['intro', 'teams', 'show', 'options', 'est_show'];   // שלבי ההצגה שלפני המענה
const { LEAD_MS } = questionFlow;
const DEFAULT_SETTINGS = Object.freeze({
  eliminated_mode: 'out', exact_bonus: 200, boom_bonus: 500, boom_guess_sec: 10, finalists: 2,
  autoplay: false,   // ריצה אוטומטית של השאלות
  stops: [],         // question_id של שאלות שלפניהן הריצה האוטומטית עוצרת ומחכה למנחה
  show_sec: null,    // זמן הצגת השאלה לפני האפשרויות / המענה (null = ברירת המחדל מאזור הניהול)
  options_sec: null, // זמן הצגת האפשרויות לפני המענה (כנ"ל)
  team_mode: 'auto', // שאלות קבוצתיות: auto | manual | draw | draw_once (ראו TEAM_MODES)
  team_who: 'all',   // שאלות קבוצתיות: all | active
  teams: false,      // משחק עם קבוצות (אש נגד קרח) – רק אז מותר אופן team
  rep_pick: 'best',  // משחק מורחב, הנציגים לבום: best – המוביל בכל קבוצה, draw – הגרלה בכל קבוצה
  rep_once: false,   // מי שכבר היה בבום במשחק הזה לא עולה שוב
  backdrop: '',      // רקע ניטרלי למסך ההקרנה (shared/backdrops.json), או קובץ שהועלה למשחק מורחב. ריק = אש וקרח
  team_chapters: [], // פרקים קבוצתיים (מספרי פרקים, רק כש-teams דולק) – docs/SPEC-modes.md סעיף 9
});
// אופני שאלת מספר / מילה (docs/SPEC-modes.md): בום · ניחוש אישי · ניחוש קבוצתי
const MODES = ['boom', 'individual', 'team'];
const MODE_BASES = ['number', 'word'];
const TEAM_TYPES = ['team_number', 'team_word'];                       // הסוג בפועל של פריט קבוצתי
const LEGACY_TEAM = Object.freeze({ team_number: 'number', team_word: 'word' });   // סוג ישן במאגר → number / word באופן team
const RESPONSE_KINDS = ['answer', 'vote', 'estimate', 'gallery'];

let io = null;
const timers = new Map();        // gameId → טיימר לסגירה אוטומטית של השלב המתוזמן
const boomTickers = new Map();   // gameId → בדיקת דדליינים בבום
const boardShown = new Map();    // gameId → האם המסך מציג עכשיו את טבלת המובילים
const avatarPick = new Map();    // gameId → האם מסך בחירת האייקונים פתוח
const pending = new Map();       // gameId → השהיית שידור קצרה, כדי לא לשדר על כל הקשה בנפרד
const paused = new Map();        // gameId → { at } – המשחק מוקפא (שעונים עומדים, לא קולטים הקשות)
const waitPage = new Map();      // gameId → { froze } – דף ההמתנה מוצג במסך. froze: ההקפאה שלו, וירד יחד איתו
const autoRun = new Map();       // gameId → true/false – הפעלה/עצירה של הריצה האוטומטית מלוח המנחה (גובר על ההגדרה)
const autoTimers = new Map();    // gameId → טיימר הצעד האוטומטי הבא
const autoInfo = new Map();      // gameId → { at, label } או { hold } – לתצוגה בלוח המנחה
const allDone = new Map();       // gameId → השלב שנסגר כי כולם ענו (stageKey) – למסכים ("כולם ענו")

// ריצה אוטומטית: כמה זמן מחכים בכל שלב לפני הצעד הבא (AUTO_SCALE – להאצה בבדיקות)
const AUTO_SCALE = Number(process.env.AUTO_SCALE) || 1;
const AUTO_MS = {
  chapterIntro: 7000, wait: 3500, closed: 4000, media: 10000, chapterEnd: 15000, boomEnd: 9000, pollResult: 8000,
  intro: 12000,   // מסך הסבר שהוגדר "עד הלחיצה"
  teams: 10000,   // מסך הקבוצות שהוגדר "עד הלחיצה" (TEAMS_SHOW_SEC=0)
  teamEnd: 10000, // תוצאת סבב קבוצתי
  teamFinal: 16000,   // אחרי השאלה הקבוצתית האחרונה במשחק – גם מסך הניצחון של הקבוצה
};
// אחרי החשיפה: אנימציית החשיפה על המסך עד שהמודחים נופלים (REVEAL_SCHEDULE במסך, שלב 4),
// ואז המתנה על ההדחה – חצי שנייה לכל מודח, לפחות 5 שניות ולכל היותר 10
const REVEAL_ANIM_MS = 8100;
const BIG_TABLE_MS = 7500;   // ובריצה אוטומטית: טבלת הקבוצות אחרי כל בום (כמו בהדמיה)
const BIG_REVEAL_MS = 16500;   // משחק מוסד: התוצאות של הקבוצות והמשפט שבסוף (EventAsk במסך)
const ELIM_MS_EACH = 500, ELIM_MS_MIN = 5000, ELIM_MS_MAX = 10000;
const elimHoldMs = (count) => Math.min(ELIM_MS_MAX, Math.max(ELIM_MS_MIN, count * ELIM_MS_EACH));

const MAX_QUESTIONS = require('../shared/game-limits.json').max_questions;
const { MAX_PLAYERS, bigCapacity } = require('./playerCap');

class GameError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

// טרנזקציה (לא מקוננת: אם כבר בתוך טרנזקציה – פשוט מריצים)
let txDepth = 0;
function tx(fn) {
  if (txDepth) return fn();
  db.exec('BEGIN');
  txDepth++;
  try {
    const result = fn();
    txDepth--;
    db.exec('COMMIT');
    return result;
  } catch (err) {
    txDepth--;
    db.exec('ROLLBACK');
    throw err;
  }
}

// מודיע למסכים (הקרנה ומנחה) שהמצב השתנה. הם טוענים את המצב החדש מהשרת
// slow: שינוי קטן שמגיע מכל טלפון (הצטרפות, תשובה, חיבור). במשחק מורחב מאות כאלה מגיעים יחד, ולכן הם מתאספים לשידור אחד.
// מעבר שלב משודר תמיד מיד, גם אם כבר מחכה שידור איטי
const SLOW_MS = 700;
function notify(gameId, slow = false) {
  if (!io) return;
  const at = Date.now() + (slow && squads.count(gameId) ? SLOW_MS : 150);
  const cur = pending.get(gameId);
  if (cur && cur.at <= at) return;
  if (cur) clearTimeout(cur.timer);
  pending.set(gameId, { at, timer: setTimeout(() => {
    pending.delete(gameId);
    io.to('game:' + gameId).emit('changed');
  }, at - Date.now()) });
}

// ---------- מי מחובר כרגע בטלפון ----------
// בזיכרון בלבד (לא במסד): כל בקשה מימות מעדכנת, ניתוק (hangup) מוחק. שיחה שנעלמה בלי הודעת ניתוק
// נחשבת מנותקת אחרי ONLINE_MS בלי בקשות (ההמתנה בימות שולחת בקשה בערך כל 12 שניות, ושאלה ארוכה – עד כמה דקות)
const ONLINE_MS = 4 * 60 * 1000;
const presence = new Map(); // gameId -> Map(playerId -> { since, last })
function touchPresence(gameId, playerId) {
  if (!gameId || !playerId) return;
  let m = presence.get(gameId);
  if (!m) presence.set(gameId, (m = new Map()));
  const now = Date.now();
  const cur = m.get(playerId);
  if (cur && now - cur.last < ONLINE_MS) { cur.last = now; return; }
  m.set(playerId, { since: now, last: now });
  notify(gameId, true); // התחבר / חזר – המסכים מתעדכנים
}
function dropPresence(gameId, playerId) {
  const m = presence.get(gameId);
  if (m && m.delete(playerId)) notify(gameId, true);
}
function onlineOf(gameId) {
  const m = presence.get(gameId);
  const out = new Map();
  if (!m) return out;
  const now = Date.now();
  for (const [pid, v] of m) if (now - v.last < ONLINE_MS) out.set(pid, v.since);
  return out;
}

// ---------- שליפות ----------
const getGame = (id) => db.prepare('SELECT * FROM games WHERE id = ?').get(id);

function mustGame(id) {
  const g = getGame(id);
  if (!g) throw new GameError('המשחק לא נמצא', 404);
  return g;
}

function parseJson(text, fallback) {
  try {
    const v = JSON.parse(text || '');
    return v && typeof v === 'object' ? v : fallback;
  } catch {
    return fallback;
  }
}

// squads – כמה קבוצות במשחק מורחב (0 – משחק רגיל). אין בו אש וקרח
const settingsOf = (g) => {
  const n = g ? squads.count(g.id) : 0;
  return { ...DEFAULT_SETTINGS, ...parseJson(g && g.settings, {}), squads: n, ...(n ? { teams: false, team_chapters: [] } : {}) };
};
const chapterTitles = (g) => parseJson(g.chapter_titles, {});

// שאלות "מסוג בום": בום, ושדה מוקשים (משחקים בה שחקני הגמר, באותו מקום בפרק)
const BOOM_TYPES = ['boom', 'mines'];

// מספרי פרקים לפי הסגנון הישן (משחק שנשמר בלי פרקים מפורשים): כל שאלת בום סוגרת את הפרק שלה
function chaptersFor(types) {
  let chapter = 1;
  return types.map((t) => {
    const c = chapter;
    if (BOOM_TYPES.includes(t)) chapter++;
    return c;
  });
}

// מספרי הפרקים שנשלחו מהעורך → 1, 2, 3... ברצף לפי הסדר (כל שינוי בערך = פרק חדש).
// אם לפריט כלשהו אין פרק – כל המשחק מחולק בשיטה הישנה (לפי הבומים)
function chapterNumbers(list) {
  if (!list.length || list.some((it) => !(Number.isInteger(it.chapter) && it.chapter >= 1))) {
    return chaptersFor(list.map((it) => it.type));
  }
  let n = 0;
  let prev = null;
  return list.map((it) => {
    if (it.chapter !== prev) { n++; prev = it.chapter; }
    return n;
  });
}

// הסוג הגלובלי והאופן של פריט: number / word – האופן השמור אם תקין, אחרת individual; סוג ישן team_number /
// team_word – number / word באופן team (אם לא נשמר אחר); כל סוג אחר – בלי אופן
function baseMode(type, mode) {
  const base = LEGACY_TEAM[type] || type;
  if (!MODE_BASES.includes(base)) return { base, mode: null };
  return { base, mode: MODES.includes(mode) ? mode : LEGACY_TEAM[type] ? 'team' : 'individual' };
}
// "הסוג בפועל" במנוע (docs/SPEC-modes.md סעיף 3)
const effectiveType = (base, mode) => (mode === 'boom' ? 'boom'
  : mode === 'team' ? (base === 'word' ? 'team_word' : 'team_number') : base);

// השאלה כפי שהמנוע מריץ אותה במשחק הזה: הסוג בפועל + base / mode, ובמילה – הלוח (בשרת בלבד: כולל התשובה)
function modeQuestion(gameId, q, base, mode) {
  const out = { ...q, type: effectiveType(base, mode), base, mode };
  if (base === 'word') out.board = teams.boardFor(q.word, q.decoys, q.code, `${gameId}:${q.id}`);
  if (mode === 'boom') {
    out.target = base === 'number' ? q.answer_value : null;   // בום מספר: היעד = התשובה. בום מילה – לפי הלוח
    out.target_prime = 0;
  }
  return out;
}

// כל פריטי המשחק לפי הסדר, עם השאלה המלאה, האופן והפרק
function items(gameId) {
  const rows = db.prepare(`
    SELECT gq.position, gq.question_id, gq.chapter AS gq_chapter, gq.mode AS gq_mode, q.*
    FROM game_questions gq JOIN questions q ON q.id = gq.question_id
    WHERE gq.game_id = ? ORDER BY gq.position`).all(gameId);
  const qs = rows.map((r) => {
    const q = toQuestion({ ...r, id: r.question_id });
    const { base, mode } = baseMode(LEGACY_TEAM[r.type] ? r.type : q.type, r.gq_mode);
    return modeQuestion(gameId, q, base, mode);
  });
  const chapters = chapterNumbers(rows.map((r, i) => ({ type: qs[i].type, chapter: r.gq_chapter })));
  return rows.map((r, i) => ({
    index: i,
    position: r.position,
    question_id: r.question_id,
    chapter: chapters[i],
    mode: qs[i].mode,
    question: qs[i],
  }));
}

function currentItem(g, list = null) {
  if (!g || g.current_q_index < 0) return null;
  return (list || items(g.id))[g.current_q_index] || null;
}

const currentChapter = (g) => (g && g.chapter_no > 0
  ? db.prepare('SELECT * FROM chapters WHERE game_id = ? AND number = ?').get(g.id, g.chapter_no) || null
  : null);

const chapterItems = (list, number) => list.filter((i) => i.chapter === number);
// בום או שדה מוקשים – כל מה שקשור למקום בפרק, לשחקני הגמר ולסיום (boom → chapter_end / boom_end)
const isBoom = (item) => Boolean(item && BOOM_TYPES.includes(item.question.type));
// שדה מוקשים בלבד (המשחק עצמו: לוח ותורות במקום ניחוש המספר הסודי)
const isMines = (item) => Boolean(item && item.question.type === 'mines');
const isNumberBoom = (item) => isBoom(item) && !isMines(item);
// שאלה קבוצתית ("אש נגד קרח"): לא בום ולא שאלת הדחה
const isTeam = (item) => Boolean(item && TEAM_TYPES.includes(item.question.type));
// שאלת מילה (בכל אופן) / בום מילה
const isWord = (item) => Boolean(item && item.question.base === 'word' && item.question.board);
const isWordBoom = (item) => isNumberBoom(item) && isWord(item);
// כמה ספרות מקישים במילה (אורך המילה)
const wordLen = (q) => (q && q.board ? q.board.letters.length : 0);
// הלוח למסך ולטלפון – בלי התשובה
const boardOut = (q) => (q && q.board ? { tiles: q.board.tiles, length: q.board.letters.length, latin: Boolean(q.board.latin) } : null);
// ניחוש מילה שנשמר (הספרות כמספר) → { text, marks, percent } לתצוגה, או null
function wordView(q, value) {
  if (!q || !q.board || value == null) return null;
  const w = scoring.wordScore(q.board, String(Math.trunc(Number(value))));
  return w ? { text: w.text, marks: w.marks, percent: w.percent } : null;
}

// המדיה של הפריט לפי מועד: before | with | after (אפשר כמה יחד). בבום – כל מדיה מוצגת לפני הבום
function mediaFor(item, slot) {
  const list = (item && item.question.media) || [];
  if (!list.length) return null;
  if (isBoom(item)) return slot === 'before' ? list[0] : null;
  return list.find((m) => m.mode === slot) || null;
}
const MEDIA_STAGES = ['media', 'media_after'];
const slotOfStage = (stage) => (stage === 'media' ? 'before' : stage === 'media_after' ? 'after' : 'with');
// זמן ההצגה של תמונה עם טיימר (0 = עד הלחיצה הבאה; וידאו ואודיו – תמיד 0)
const mediaSec = (item, slot) => {
  const m = mediaFor(item, slot);
  return m && m.kind === 'image' ? Number(m.sec) || 0 : 0;
};
const mediaOut = (m, mode) => (m ? { url: m.url, kind: m.kind, mode, sec: m.sec || 0, caption: m.caption || '' } : null);

// ---------- מהלך הצגת שאלה (לפני המענה) ----------
const STEP_RANK = { idle: 0, intro: 1, teams: 1.5, media: 2, show: 3, options: 4, open: 5, boom: 5, team: 5 };

// מסך הקבוצות לפני פריט קבוצתי: במצב "גורל" – לפני כל פריט קבוצתי; אחרת – רק לפני הפריט הקבוצתי הראשון במשחק
// פרק קבוצתי: לפני הפריט הראשון של כל פרק קבוצתי (במצב "גורל" – שם גם מוגרלות הקבוצות מחדש, ולא לפני כל שאלה בו)
function teamsStageOf(s, list, item) {
  if (!teamScored(s, item)) return false;
  if (isTeamChapter(s, item.chapter)) return list.find((i) => i.chapter === item.chapter)?.index === item.index;
  return s.team_mode === 'draw' || list.find((i) => teamScored(s, i))?.index === item.index;
}

// מסך ההסבר של הפריט – רק אם זו הפעם הראשונה במשחק של סוג השאלה הזה, והמנהלת לא כיבתה אותו. אחרת null
// מפתח מסך ההסבר: הסוג בפועל; בום על שאלת מילה – word_boom (סוג בפני עצמו)
const introKey = (item) => (isWordBoom(item) ? 'word_boom' : item.question.type);
function introOf(list, item) {
  if (!item) return null;
  const type = introKey(item);
  if (list.some((i) => i.index < item.index && introKey(i) === type)) return null;
  const x = questionFlow.get().intro[type];
  return x && x.on && (x.title || x.text) ? x : null;
}

// נוסח ההסבר. {n}: מספר האפשרויות (בשדה מוקשים – מספר המתמודדים, במילה – מספר האותיות)
// {sec}: שניות לניחוש בבום / לכל תור בשדה מוקשים / אורך הסבב בשאלה קבוצתית
function introText(x, s, item, players) {
  const q = item.question;
  const n = isMines(item) ? boomSize(s, item, players) : isWord(item) ? wordLen(q) : q.options.length;
  const sec = isNumberBoom(item) ? s.boom_guess_sec : q.time_limit_sec;
  const fill = (text) => text.replaceAll('{n}', String(n)).replaceAll('{sec}', String(sec));
  return { type: q.type, key: introKey(item), title: fill(x.title), text: fill(x.text) };
}

// להדמיה: מה מוצג לפני כל שאלה וכמה זמן, בדיוק לפי ההגדרות שהמשחק ירוץ בהן. sec 0 = עד הלחיצה של המנחה
function flowOf(id, players) {
  const g = mustGame(id);
  const s = settingsOf(g);
  const list = items(id);
  return list.map((item) => ({
    steps: stepsOf(s, list, item).slice(0, -1).map((stage) => {
      const card = boomCardMs(stage, item);
      return { stage, sec: card ? boomShowSec(item) : stageSec(stage, s, list, item), card_ms: card, ...(stage === 'intro' ? { intro: introText(introOf(list, item), s, item, players) } : {}) };
    }),
    media: Object.fromEntries(['before', 'with', 'after'].map((k) => [k, mediaOut(mediaFor(item, k), k)])),
    warning: questionFlow.get().warning,
  }));
}

// שאלת בום: כמה שניות מוצגת השאלה עם הטיימר (בלי כרטיס "בום!" שלפניה). זמני ההצגה של המשחק לא חלים על הבום
const boomShowSec = (item) => item.question.show_sec ?? questionFlow.get().boom_show_sec;
// כרטיס "בום!" בתחילת שלב show של בום (0 = אין)
const boomCardMs = (stage, item) => (stage === 'show' && isBoom(item) && boomShowSec(item) > 0 ? BOOM_CARD_MS : 0);

// הסבב של הצגת התשובות (רק בשאלה אמריקאית עם אודיו / וידאו בתשובות), או null
const tourOf = (item) => (item && item.question.type === 'choice' ? optionTour(item.question.options) : null);

// כמה שניות נמשך כל שלב לפני המענה (0 = אין שלב כזה; ב-intro / media – עד הלחיצה של המנחה)
function stageSec(stage, s, list, item) {
  const q = item.question;
  const flow = questionFlow.get();
  switch (stage) {
    case 'intro': return introOf(list, item)?.sec || 0;
    case 'teams': return TEAMS_SHOW_SEC > 0 ? TEAMS_SHOW_SEC : 0;
    case 'media': return mediaSec(item, 'before');
    case 'show': if (isBoom(item) && s.squads) return 0;   // משחק מוסד: השאלה מוצגת רק אחרי הנציגים (pickShowMs)
      if (isBoom(item)) return boomShowSec(item) > 0 ? boomShowSec(item) + boomCardMs(stage, item) / 1000 : 0;
    // falls through
    case 'est_show': return q.show_sec ?? s.show_sec ?? flow.show_sec;
    // בשדה מוקשים options הן מאגר התשובות של הלוח – לא שלב "אפשרויות"
    // תשובות עם אודיו / וידאו: השלב נמשך עד סוף הסבב – כל קטע מתנגן עד הסוף
    case 'options': return q.options.length && !isBoom(item) ? tourOf(item)?.sec ?? q.options_sec ?? s.options_sec ?? flow.options_sec : 0;
    default: return 0;
  }
}

// השלבים של פריט לפי הסדר, עד פתיחת המענה
function stepsOf(s, list, item) {
  return [
    introOf(list, item) && 'intro',
    teamsStageOf(s, list, item) && 'teams',
    mediaFor(item, 'before') && 'media',
    stageSec('show', s, list, item) > 0 && 'show',
    stageSec('options', s, list, item) > 0 && 'options',
    isBoom(item) ? 'boom' : isTeam(item) ? 'team' : 'open',
  ].filter(Boolean);
}
const stepAfter = (stage, s, list, item) => stepsOf(s, list, item).find((x) => STEP_RANK[x] > (STEP_RANK[stage] ?? 0));

// מתי (במילישניות) ייפתח המענה (בשאלה קבוצתית – הסבב) לפי השלב הנוכחי, או null אם זה תלוי בלחיצה של המנחה / כבר פתוח
function answersAt(g, s, list, item) {
  if (!item || g.q_opened_at == null) return null;
  let stage = g.q_state;
  if (stage !== 'media' && !PRE_STAGES.includes(stage)) return null;
  let at = g.q_opened_at;
  while (stage !== 'open' && stage !== 'boom' && stage !== 'team') {
    const sec = stageSec(stage, s, list, item);
    if (!(sec > 0)) return null;
    at += sec * 1000;
    if (stage === 'est_show') break;
    stage = stepAfter(stage, s, list, item);
  }
  return at;
}

// המשחק כפי שהטלפונים רואים אותו: LEAD_MS לפני שהמסך מציג "הקישו עכשיו" – המענה כבר פתוח בשרת ובימות,
// כך שמי שמקיש ברגע שהמסך מתחלף נקלט מיד. q_opened_at = הרגע שבו המסך יציג את המענה
function phoneView(g) {
  if (!LEAD_MS || !g || g.status !== 'live' || !(g.q_state === 'media' || PRE_STAGES.includes(g.q_state))) return g;
  const list = items(g.id);
  const item = currentItem(g, list);
  if (!item || isBoom(item) || isTeam(item)) return g;   // בשאלה קבוצתית הטלפון עובר לסבב לפי teamPhone
  const at = answersAt(g, settingsOf(g), list, item);
  if (at == null || Date.now() < at - LEAD_MS) return g;
  return { ...g, q_state: g.q_state === 'est_show' ? 'est_open' : 'open', q_opened_at: at };
}

// בעוד כמה מילישניות הטלפונים צריכים להיות מוכנים להקשה (null = לא ידוע / לא בשלב הצגה)
function answersDueMs(g, list, item) {
  if (!g || g.status !== 'live') return null;
  const at = answersAt(g, settingsOf(g), list, item);
  return at == null ? null : Math.max(0, at - (isBoom(item) || isTeam(item) ? 0 : LEAD_MS) - Date.now());
}

// מספר הפריט בפרק (1..)
function itemNo(list, item) {
  if (!item) return null;
  const first = list.find((i) => i.chapter === item.chapter);
  return item.index - first.index + 1;
}

// הבום האחרון בפרק (אליו מכוונות ההדחות), או null
function lastBoomOf(list, chapterNo) {
  const booms = chapterItems(list, chapterNo).filter(isBoom);
  return booms.length ? booms[booms.length - 1] : null;
}
// בום שהוא הפריט האחרון בפרק
const isFinalBoom = (list, item) => isBoom(item) && !list.some((i) => i.chapter === item.chapter && i.index > item.index);

// r: שאלות ההדחה שנשארו בפרק, כולל הנוכחית – שאלות (לא בום ולא קבוצתיות) עד הבום האחרון בפרק
const isElimItem = (i) => !isBoom(i) && !isTeam(i);
function elimLeft(list, item) {
  if (!item) return 0;
  const last = lastBoomOf(list, item.chapter);
  if (!last) return 0;
  return list.filter((i) => i.chapter === item.chapter && i.index >= item.index && i.index < last.index && isElimItem(i)).length;
}

// ---------- פרק קבוצתי (docs/SPEC-modes.md סעיף 9) ----------
// פרק שסומן בעורך כקבוצתי (settings.team_chapters, רק במשחק עם קבוצות): אין בו הדחות; כל שאלה רגילה בו נמדדת
// כסבב אש נגד קרח (ממוצע הנקודות של חברי כל קבוצה), ולבום / לשדה המוקשים בו עולים N מכל קבוצה
const isTeamChapter = (s, chapterNo) => Boolean(s && s.teams && Array.isArray(s.team_chapters) && s.team_chapters.includes(chapterNo));
// פריט שנספר בתוצאת הקבוצות: פריט קבוצתי (אופן team), או כל פריט בפרק קבוצתי
const teamScored = (s, item) => Boolean(item && (isTeam(item) || isTeamChapter(s, item.chapter)));
// שאלה רגילה (לא בום ולא סבב קבוצתי) בפרק קבוצתי
const isTeamChapterQ = (s, item) => Boolean(item && !isBoom(item) && !isTeam(item) && isTeamChapter(s, item.chapter));

// "כל השחקנים" בבום / בשדה מוקשים (boom_finalists = 'all')
const FIN_ALL = 999;
// כמה שחקנים משתתפים בבום מסוים: לפי ההגדרה של שאלת הבום במשחק (boom_finalists), אחרת ברירת המחדל של המשחק.
// שדה מוקשים: אם לא הוגדר אחרת במשחק – מספר המתמודדים שנקבע בשאלה עצמה. בפרק קבוצתי – המספר הוא לכל קבוצה
function finalistsOf(s, boomItem) {
  if (s.squads) return squads.finalists(s);
  if (s.boom_finalists && s.boom_finalists[boomItem.question_id] === 'all') return FIN_ALL;
  const n = Number(s.boom_finalists && s.boom_finalists[boomItem.question_id]);
  if (Number.isInteger(n) && n >= 1 && n <= FINALISTS_MAX) return n;
  return isMines(boomItem) ? boomItem.question.players || s.finalists : s.finalists;
}
// כמה שחקנים יהיו בבום בפועל (לתצוגה): "כולם" – מספר השחקנים; בפרק קבוצתי – N מכל קבוצה
function boomSize(s, boomItem, players) {
  const n = finalistsOf(s, boomItem);
  if (n >= FIN_ALL) return players;
  return Math.min(players || Infinity, isTeamChapter(s, boomItem.chapter) ? n * 2 : n);
}
// כמה יגיעו לבום האחרון בפרק (יעד ההדחות). פרק בלי בום – null
function finalistsFor(s, list, chapterNo) {
  const boom = lastBoomOf(list, chapterNo);
  return boom ? finalistsOf(s, boom) : null;
}

// הגרלת שחקני הבום: {from, top, ids} לפי הגדרת שאלת הבום, או null.
// from: all = מכל השחקנים · top = מבין N המובילים בערב · chapter_top = מבין N המובילים בפרק · list = מרשימת שמות
const DRAW_FROM = ['all', 'top', 'chapter_top', 'list'];
function drawOf(s, boomItem) {
  const d = boomItem && s.boom_draw && s.boom_draw[boomItem.question_id];
  return d && DRAW_FROM.includes(d.from) ? d : null;
}

// האם יש הדחות בפרק. no_elim = רשימת הפרקים בלי הדחות (מהעורך).
// משחק ישן בלי no_elim: פרק שבו לבום האחרון הוגדרה הגרלה – בלי הדחות
function chapterElim(s, list, chapterNo) {
  if (s.squads || isTeamChapter(s, chapterNo)) return false;   // משחק מורחב, פרק קבוצתי – תמיד בלי הדחות
  if (Array.isArray(s.no_elim)) return !s.no_elim.includes(chapterNo);
  return !drawOf(s, lastBoomOf(list, chapterNo));
}

// יעד ההדחות בפרק: מספר השחקנים לבום האחרון. בפרק בלי הדחות או בלי בום – null (אין הדחות)
const elimTarget = (s, list, chapterNo) => (chapterElim(s, list, chapterNo) ? finalistsFor(s, list, chapterNo) : null);

// איך נבחרים שחקני בום מסוים:
//   actives – מי שנשאר פעיל (הבום האחרון בפרק עם הדחות – ההדחות כבר צמצמו)
//   draw    – הגרלה לפי ההגדרה (בפרק בלי הדחות תמיד; ברירת המחדל: מכל השחקנים)
//   top     – N המובילים בפרק מבין הפעילים (דו־קרב באמצע פרק עם הדחות, בלי הגרלה מוגדרת)
//   perTeam – בפרק קבוצתי: ההגרלה נעשית בנפרד בכל קבוצה (N מכל קבוצה)
function boomPickOf(s, list, item) {
  if (!chapterElim(s, list, item.chapter)) {
    return { mode: 'draw', d: drawOf(s, item) || { from: 'all' }, activesOnly: false, perTeam: isTeamChapter(s, item.chapter), squads: s.squads > 0 };
  }
  if (lastBoomOf(list, item.chapter)?.index === item.index) return { mode: 'actives' };
  const d = drawOf(s, item);
  return d ? { mode: 'draw', d, activesOnly: true } : { mode: 'top' };
}

// מנצח הבום הנוכחי: בדו־קרב – שורת הבונוס שלו; בבום שהכריע פרק עם הדחות – מנצח הפרק
function boomWinnerOf(g, item, ch, s, list) {
  if (!item || !ch || isMines(item)) return null;   // בשדה מוקשים – כל השורדים (minesSnap / chapterWinners)
  const b = db.prepare(`SELECT player_id FROM answers WHERE game_id = ? AND question_id = ? AND kind = 'bonus' LIMIT 1`)
    .get(g.id, item.question_id);
  if (b) return b.player_id;
  if (g.q_state === 'chapter_end' && isFinalBoom(list, item) && chapterElim(s, list, item.chapter)) return ch.winner_id ?? null;
  return null;
}

// מנצחי הפרק: המנצח (winner_id), ובשדה מוקשים שהכריע את הפרק – כל השורדים (final_rank = 1). המנצח ראשון
function chapterWinners(ch) {
  if (!ch || ch.status !== 'ended') return [];
  const ids = db.prepare('SELECT player_id FROM chapter_players WHERE chapter_id = ? AND final_rank = 1 ORDER BY player_id')
    .all(ch.id).map((r) => r.player_id);
  if (ch.winner_id == null) return ids;
  return [ch.winner_id, ...ids.filter((pid) => pid !== ch.winner_id)];
}

const cpRows = (chapterId) => db.prepare('SELECT * FROM chapter_players WHERE chapter_id = ?').all(chapterId);
const cpOf = (chapterId, playerId) => db.prepare(
  'SELECT * FROM chapter_players WHERE chapter_id = ? AND player_id = ?').get(chapterId, playerId);

// ניקוד הפרק: נקודות של answer/estimate ובונוסי דו־קרב הבום (bonus) בשאלות הפרק (לא יציע ולא נקודות ניחוש)
function chapterScores(gameId, list, number) {
  const ids = chapterItems(list, number).map((i) => i.question_id);
  const map = new Map();
  if (!ids.length) return map;
  const rows = db.prepare(`SELECT player_id, SUM(points) AS s FROM answers
    WHERE game_id = ? AND kind IN ('answer','estimate','bonus') AND question_id IN (${ids.map(() => '?').join(',')})
    GROUP BY player_id`).all(gameId, ...ids);
  for (const r of rows) map.set(r.player_id, r.s || 0);
  return map;
}

// התוצאה של כל שחקן בשאלה אחת – לפיה נקבעת ההדחה: נקודות, ולשובר שוויון – דיוק, האם ענה, וזמן התגובה
const NO_ANSWER = { score: 0, acc: 0, cnt: 0, ms: 0 };
function questionResults(gameId, questionId) {
  const rows = db.prepare(`SELECT player_id, points, accuracy, ms FROM answers
    WHERE game_id = ? AND question_id = ? AND kind IN ('answer','estimate')`).all(gameId, questionId);
  return new Map(rows.map((r) => [r.player_id, { score: r.points || 0, acc: r.accuracy || 0, cnt: 1, ms: r.ms || 0 }]));
}
const EPS = 1e-9;
// <0: a טוב יותר מ-b · 0: שוויון מלא (למשל שניהם לא ענו)
function compareResults(a, b) {
  if (a.score !== b.score) return b.score - a.score;
  if (Math.abs(a.acc - b.acc) > EPS) return b.acc - a.acc;
  if (a.cnt !== b.cnt) return b.cnt - a.cnt;
  if (a.cnt && a.ms !== b.ms) return a.ms - b.ms;
  return 0;
}

// משחק מורחב: השם שנרשם במשחק הזה, והניקוד בסיכום אחד לכל השחקנים (מאות)
function squadRows(g) {
  const names = new Map(squads.placed(g.id).map((r) => [r.player_id, r.name]));
  const sum = new Map(db.prepare('SELECT player_id, SUM(points) AS n FROM answers WHERE game_id = ? GROUP BY player_id').all(g.id).map((r) => [r.player_id, r.n]));
  return db.prepare(`SELECT p.id, p.phone, gp.joined_at, n.avatar_text, n.avatar_color, n.avatar_file FROM game_players gp JOIN players p ON p.id = gp.player_id
    LEFT JOIN player_names n ON n.player_id = p.id AND n.owner_id = ? WHERE gp.game_id = ?`).all(g.owner_id, g.id)
    .map((r) => ({ ...r, name: names.get(r.id) || autoName(r.phone), evening_score: sum.get(r.id) || 0, chapter_wins: 0 }));
}
// כל שחקני המשחק עם ניקוד ערב, ניצחונות, מצב בפרק ודירוגים
function playerRows(g, list = null, ch = undefined) {
  list = list || items(g.id);
  if (ch === undefined) ch = currentChapter(g);
  // פרק קבוצתי: הנקודות האישיות בשאלות הרגילות לא נכנסות לטבלת הערב – במקומן כל מי שענה מקבל את ציון הקבוצה ('team')
  const s = settingsOf(g);
  const tq = list.filter((i) => isTeamChapterQ(s, i)).map((i) => Number(i.question_id));
  const notTeamQ = tq.length ? `AND NOT (a.kind IN ('answer','estimate','gallery') AND a.question_id IN (${tq.join(',')}))` : '';
  const rows = s.squads ? squadRows(g) : db.prepare(`
    SELECT p.id, p.name, p.phone, p.avatar_text, p.avatar_color, p.avatar_file, gp.joined_at,
      COALESCE((SELECT SUM(a.points) FROM answers a WHERE a.game_id = gp.game_id AND a.player_id = p.id ${notTeamQ}), 0)
      + COALESCE((SELECT SUM(c.winner_bonus) FROM chapters c WHERE c.game_id = gp.game_id AND c.winner_id = p.id), 0)
        AS evening_score,
      (SELECT COUNT(*) FROM chapters c WHERE c.game_id = gp.game_id AND (c.winner_id = p.id
        OR EXISTS (SELECT 1 FROM chapter_players w WHERE w.chapter_id = c.id AND w.player_id = p.id AND w.final_rank = 1))) AS chapter_wins
    FROM game_players gp JOIN players p ON p.id = gp.player_id
    WHERE gp.game_id = ?`).all(g.id).map((r) => seenBy(g.owner_id, r));
  const cps = new Map(ch ? cpRows(ch.id).map((r) => [r.player_id, r]) : []);
  const scores = ch ? chapterScores(g.id, list, ch.number) : new Map();
  for (const r of rows) {
    const cp = cps.get(r.id);
    r.status = cp ? cp.status : (ch && ch.status === 'live' ? 'spectator' : 'active');
    r.eliminated_at = cp ? cp.eliminated_at : null;
    r.eliminated_reason = cp ? cp.eliminated_reason : null;
    r.boom_deadline = cp ? cp.boom_deadline : null;
    r.in_chapter = Boolean(cp) && cp.status !== 'spectator' && !(cp.status === 'gallery' && cp.eliminated_at == null);
    r.chapter_score = scores.get(r.id) || 0;
  }
  // טבלת הערב: לפי נקודות הערב (כולל בונוס הבום); בשוויון – ניצחונות בפרקים
  rows.sort((a, b) => b.evening_score - a.evening_score || b.chapter_wins - a.chapter_wins
    || a.name.localeCompare(b.name) || a.id - b.id);
  rows.forEach((r, i) => {
    const prev = rows[i - 1];
    r.rank = prev && prev.chapter_wins === r.chapter_wins && prev.evening_score === r.evening_score ? prev.rank : i + 1;
  });
  // דירוג בפרק: מנצח / פעילים לפי ניקוד, ואחריהם המודחים (מי שהודח מאוחר יותר – גבוה יותר)
  const winner = ch ? ch.winner_id : null;
  const inCh = rows.filter((r) => r.in_chapter).sort((a, b) => (b.id === winner) - (a.id === winner)
    || (a.status === 'active' ? 0 : 1) - (b.status === 'active' ? 0 : 1)
    || (b.eliminated_at ?? Infinity) - (a.eliminated_at ?? Infinity)
    || b.chapter_score - a.chapter_score || a.id - b.id);
  inCh.forEach((r, i) => { r.chapter_rank = i + 1; });
  for (const r of rows) if (!r.in_chapter) r.chapter_rank = null;
  return rows;
}

const leaderboard = (gameId) => playerRows(mustGame(gameId));

function pollResult(gameId, item) {
  const votes = item.question.options.map(() => 0);
  for (const r of db.prepare(`SELECT digit, COUNT(*) AS n FROM answers
      WHERE game_id = ? AND question_id = ? AND kind = 'vote' GROUP BY digit`).all(gameId, item.question_id)) {
    if (r.digit >= 1 && r.digit <= votes.length) votes[r.digit - 1] = r.n;
  }
  const total = votes.reduce((a, b) => a + b, 0);
  const percents = votes.map((v) => (total ? (v / total) * 100 : 0));
  const ask = item.question.ask_option || 1;
  return { votes, percents, total, ask_option: ask, actual: percents[ask - 1] ?? 0 };
}

const answersOf = (gameId, questionId) => db.prepare(`
  SELECT * FROM answers WHERE game_id = ? AND question_id = ? ORDER BY ms, id`).all(gameId, questionId);

const guessesOf = (gameId, questionId) => db.prepare(`
  SELECT * FROM answers WHERE game_id = ? AND question_id = ? AND kind = 'guess' ORDER BY id`).all(gameId, questionId);

// תוצאת ההדחה בפריט שנחשף (מחושב מחדש מהמסד)
function eliminationInfo(g, list, item, ch, rows, s) {
  if (!ch || !item || isBoom(item) || s.squads) return null;
  const no = itemNo(list, item);
  const pool = rows.filter((r) => r.in_chapter
    && (r.status === 'active' || (r.eliminated_at != null && r.eliminated_at >= no)));
  const eliminated = pool.filter((r) => r.eliminated_at === no && r.eliminated_reason === 'score').map((r) => r.id);
  const outNow = (r) => (r.eliminated_at === no && r.eliminated_reason === 'score' ? 1 : 0);
  const results = questionResults(g.id, item.question_id);
  const res = (r) => results.get(r.id) || NO_ANSWER;
  const ranking = pool.slice().sort((a, b) => compareResults(res(a), res(b)) || outNow(a) - outNow(b) || a.id - b.id)
    .map((r) => ({ player_id: r.id, score: res(r).score, chapter_score: r.chapter_score }));
  const fin = elimTarget(s, list, item.chapter);
  return {
    quota: fin == null ? 0 : scoring.elimQuota(pool.length, elimLeft(list, item), fin),
    eliminated, ranking, finalists: finalistsFor(s, list, item.chapter),
  };
}

// ---------- שדה מוקשים: המצב השמור (chapters.mines) ----------
// המצב של הלוח הנוכחי בפרק, רק אם הוא של הפריט הזה (אחרת – null)
function minesOf(ch, item) {
  if (!ch || !item) return null;
  const st = parseJson(ch.mines, null);
  return st && st.qid === item.question_id && st.idx === item.index ? st : null;
}
const saveMines = (chId, st) => db.prepare('UPDATE chapters SET mines = ? WHERE id = ?').run(st ? JSON.stringify(st) : null, chId);

// הלוח למסכים. במסך ההקרנה לא נשלח מה מוקש ומה נכון על הלוח (רק מה שכבר נחשף), עד סוף הלוח
// (end_at – אין יותר תורות, והמסך כבר יכול לחשוף את כל הלוח)
function minesSnap(g, ch, item, s, list, rows, { host, no, stage }) {
  const st = minesOf(ch, item);
  if (!st) return null;
  const done = Boolean(st.result) || st.end_at != null;
  const cell = (it) => st.cells[it] || { t: '', ok: false, why: '' };
  const tile = (it) => {
    if (it == null) return null;
    const c = cell(it);
    return host || done ? { text: c.t, ok: c.ok, why: c.why } : { text: c.t };
  };
  const cur = st.cur != null ? rows.find((r) => r.id === st.cur) : null;
  const pick = boomPickOf(s, list, item);
  return {
    points: st.points,
    sec: st.sec,
    mode: st.mode,                                         // order | random
    final: isFinalBoom(list, item) && chapterElim(s, list, item.chapter),   // מכריע את הפרק (אחרת – דו־קרב בונוס)
    drawn: pick.mode === 'draw' && !pick.squads,
    // המועמדים בהגרלת שחקני הגמר (לסצנת ההגרלה במסך) – רק בתחילת השדה, לפני ההקשה הראשונה
    draw_pool: pick.mode === 'draw' && !pick.squads && stage === 'boom' && !st.log.length ? drawPoolSnapshot(g, ch, list, pick, rows, no) : null,
    players: st.players,                                   // המתמודדים (בסדר התורות כשהוא לפי הסדר)
    alive: st.alive,
    turns: st.turns,
    board: st.board.map(tile),                             // 9 משבצות (מקשים 1–9) – אחרי ההחלפה; null = ריקה
    last: st.last ? {
      pid: st.last.pid, slot: st.last.slot, ok: st.last.ok, timeout: st.last.timeout, at: st.last.at,
      text: st.last.it == null ? null : cell(st.last.it).t, why: st.last.it == null || st.last.ok ? '' : cell(st.last.it).why,
      fresh: st.last.fresh != null,
    } : null,
    log: st.log.map((e) => ({
      pid: e.pid, slot: e.slot, ok: e.ok, timeout: e.timeout, at: e.at,
      text: e.it == null ? null : cell(e.it).t, why: e.it == null || e.ok ? '' : cell(e.it).why,
    })),
    cur: st.cur,
    turn_at: st.turn_at,
    draw_from: st.draw_from,                               // הגרלה בכל תור: מתי מתחילה ה"רולטה" (נגמרת ב-turn_at)
    eligible: st.eligible,
    deadline: cur && cur.status === 'active' ? cur.boom_deadline ?? null : null,
    board_at: st.board_at,
    end_at: st.end_at,
    totals: mines.totals(st),
    deck_left: st.deck.length,
    result: st.result,                                     // {survivors, share} – בסוף
    timing: mines.TIMING,
  };
}

// מה נחשב "ענה" בשלב הזה: תשובה, ובסקר – הצבעה או הערכה
const answerKind = (q, stage) => (q.type !== 'poll' ? 'answer' : ['open', 'closed', 'idle', 'intro', 'show', 'options'].includes(stage) ? 'vote' : 'estimate');

// ---------- תמונת מצב למסכים ----------
// host=true: הכול גלוי. אחרת (מסך הקרנה) – מוסתר מה שעלול לגלות את התשובה לפני החשיפה
function snapshot(id, { host = false } = {}) {
  const g = mustGame(id);
  const s = settingsOf(g);
  const list = items(id);
  const index = g.current_q_index;
  const item = index >= 0 ? list[index] || null : null;
  const stage = g.q_state;
  const ch = currentChapter(g);
  const q = item ? item.question : null;
  const revealed = stage === 'revealed';
  const chapterEnd = stage === 'chapter_end';
  const boomDone = chapterEnd || stage === 'boom_end';   // הבום הוכרע (סוף פרק, או דו־קרב באמצע פרק)
  const titles = chapterTitles(g);
  const rows = playerRows(g, list, ch);
  const no = itemNo(list, item);
  // משחק עם קבוצות (הגדרה, או פריטים קבוצתיים): הקבוצה של כל שחקן והמצב השמור
  const hasTeams = Boolean(s.teams) || list.some(isTeam);
  const ts = hasTeams ? teamStateOf(g) : null;
  // במסך (לא למנחה) במשחק משולב – הקבוצות נחשפות רק בחלק הקבוצתי (teamsVisible)
  const tall = hasTeams ? teamMap(id) : null;
  const tmap = tall && (host || teamsVisible(s, list, item, stage, ts)) ? tall : null;

  const online = onlineOf(id);
  // משחק מורחב: הניקוד והמסכים של הקבוצות
  const sq = s.squads ? squads.view({
    g, s, item, q, ch, no, stage, rows, online, of: chapterItems(list, ch?.number).length,
    answers: item && !isBoom(item) ? answersOf(id, item.question_id).filter((a) => a.kind === answerKind(q, stage)) : [],
    poll: q?.type === 'poll' && revealed ? pollResult(id, item) : null, board: Boolean(boardShown.get(id)),
    winner: chapterEnd && isNumberBoom(item) ? boomWinnerOf(g, item, ch, s, list) : null,
    word: isWord(item) ? teams.withFinal(q.board.letters) : null,
  }) : null;
  const players = rows.map((r) => {
    const p = {
      id: r.id,
      name: r.name,
      avatar: avatarOf(r),
      team: tmap ? tmap.get(r.id) || null : null,   // fire | ice | null
      status: r.status,
      squad: sq ? squads.KEY(sq.of.get(r.id)) : undefined,   // משחק מורחב: הקבוצה (הפרטים שלה – ב-squads.list)
      chapter_score: r.chapter_score,
      evening_score: r.evening_score,
      chapter_wins: r.chapter_wins,
      rank: r.rank,
      chapter_rank: r.chapter_rank,
      eliminated_at: r.eliminated_at ?? null,
      online: online.has(r.id),                 // מחובר כרגע בטלפון
      online_since: online.get(r.id) ?? null,
    };
    if (host) Object.assign(p, { phone: r.phone, avatar_text: r.avatar_text || '', avatar_color: r.avatar_color || '' });   // לעריכה מלוח המנחה
    return p;
  });

  const chapterCount = list.length ? list[list.length - 1].chapter : 0;
  let chapter = null;
  if (ch) {
    const chItems = chapterItems(list, ch.number);
    const elim = chapterElim(s, list, ch.number);
    const pick = isBoom(item) ? boomPickOf(s, list, item) : null;
    chapter = {
      number: ch.number,
      title: titles[ch.number] || '',
      count: chapterCount,
      first: no === 1,
      first_index: chItems.length ? chItems[0].index : null,
      item_no: no,
      items: chItems.length,
      // בפרק רק שאלות קבוצתיות, או פרק קבוצתי (נגמר בלי מנצח אישי – במסך תוצאת הקבוצות)
      team_only: isTeamChapter(s, ch.number) || (chItems.length > 0 && chItems.every(isTeam)),
      team: isTeamChapter(s, ch.number),                      // פרק קבוצתי (docs/SPEC-modes.md סעיף 9)
      per_team: isBoom(item) && isTeamChapter(s, ch.number),  // לבום הנוכחי עולים N מכל קבוצה
      elim,                                                   // יש הדחות בפרק
      elim_left: elimLeft(list, item),
      finalists: finalistsFor(s, list, ch.number),
      // פרק בלי הדחות: שחקני הבום מוגרלים (אופן ההגרלה של הבום הנוכחי / הבא)
      draw: elim ? null : (drawOf(s, isBoom(item) ? item : lastBoomOf(list, ch.number))?.from || 'all'),
      boom_nos: chItems.filter(isBoom).map((i) => i.index - chItems[0].index + 1),   // מספרי הבומים בפרק (גם שדה מוקשים)
      mines_nos: chItems.filter(isMines).map((i) => i.index - chItems[0].index + 1), // מתוכם – שדה מוקשים
      boom_final: isBoom(item) ? isFinalBoom(list, item) && elim : null,              // הבום הנוכחי מכריע את הפרק
      boom_pick: pick ? pick.mode : null,
      boom_size: isBoom(item) ? boomSize(s, item, rows.length) : null,
      winner_id: ch.winner_id ?? null,
      winners: chapterWinners(ch),                            // כל מנצחי הפרק (בשדה מוקשים – כל השורדים)
      status: ch.status,
    };
  }

  // שלבי ההצגה לפני המענה: כמה זמן, מתי נגמר ומה בא אחריו. במסך – בלי מה שעוד לא הגיע זמנו להיחשף
  let pre = null;
  let intro = null;
  if (item && PRE_STAGES.includes(stage)) {
    const sec = stageSec(stage, s, list, item);
    const card = boomCardMs(stage, item);
    pre = {
      sec: card ? boomShowSec(item) : sec,   // אורך הטיימר (בבום – אחרי הכרטיס)
      card_ms: card,                         // בבום: כרטיס "בום!" בתחילת השלב, לפני השאלה והטיימר
      ends_at: sec > 0 && g.q_opened_at != null ? g.q_opened_at + sec * 1000 : null,   // null = עד הלחיצה של המנחה
      next: stage === 'est_show' ? 'est_open' : stepAfter(stage, s, list, item),
      answers_at: answersAt(g, s, list, item),
      warning: questionFlow.get().warning,
      tour: stage === 'options' ? tourOf(item)?.items ?? null : null,
    };
    const x = stage === 'intro' ? introOf(list, item) : null;
    if (x) {
      intro = introText(x, s, item, rows.length);
    }
  }
  // במסך: בזמן מסך ההסבר ומסך הקבוצות – בלי נוסח השאלה
  const hideText = !host && (stage === 'intro' || stage === 'teams');
  const hideOptions = hideText || (!host && stage === 'show' && stepAfter(stage, s, list, item) === 'options');

  const showQuestion = q && (host || stage !== 'idle');
  // מילה: התשובה גלויה למנחה, ובמסך – רק אחרי ההכרעה (חשיפה / סוף הבום / סוף הסבב)
  const wordShown = host || revealed || boomDone || (isTeam(item) && Boolean(teamCurOf(ts, item)?.result));
  const question = showQuestion ? {
    id: q.id,
    number: no,
    type: q.type,
    base: q.base,
    mode: q.mode ?? null,
    board: isWord(item) && !hideText ? boardOut(q) : null,
    word: isWord(item) && wordShown ? teams.withFinal(q.board.letters) : null,
    text: hideText ? '' : q.text,
    category: hideText ? '' : q.category,
    unit: q.unit || '',
    scale: q.scale,
    // שדה מוקשים: מאגר התשובות לא נשלח כאן (מה שעל הלוח – ב-mines, בלי לגלות מה מוקש)
    options: (hideOptions || isMines(item) ? [] : q.options).map((o, i) => ({
      n: i + 1,
      text: o.text,
      percent: q.type === 'choice' && (host || revealed) ? o.percent : null,
      media: o.media || null,
    })),
    // תשובות עם מדיה: המסך טוען את הקבצים מראש, כדי שיופיעו ויתנגנו בלי המתנה. can_replay – "הצגת התשובות שוב"
    preload: hideText || q.type !== 'choice' ? [] : q.options.filter((o) => o.media).map((o) => ({ url: o.media.url, kind: o.media.kind })),
    can_replay: ['options', 'open'].includes(stage) && Boolean(tourOf(item)),
    answer_value: q.type === 'number' && (host || revealed) ? q.answer_value : null,
    ask_option: q.type === 'poll' ? q.ask_option : null,
    target: q.type === 'boom' && (host || boomDone) ? (ch && ch.boom_target != null ? ch.boom_target : q.target) : null,
    // שדה מוקשים: תקציר (בלי התשובות עצמן) – כמה מתמודדים, זמן לתור, נקודות לשורדים, סדר התורות וגודל המאגר
    mines_info: isMines(item) ? {
      players: boomSize(s, item, rows.length), all: finalistsOf(s, item) >= FIN_ALL, sec: q.time_limit_sec, points: q.pool, mode: q.turn_mode === 'random' ? 'random' : 'order',
      safe: q.options.filter((o) => o.ok).length, mines: q.options.filter((o) => !o.ok).length,
    } : undefined,
    // המדיה של השלב הנוכחי: בשלב media – של "לפני", ב-media_after – של "אחרי", אחרת – זו שמוצגת עם השאלה
    media: stage === 'intro' ? null : mediaOut(mediaFor(item, slotOfStage(stage)), slotOfStage(stage)),
    media_before: Boolean(mediaFor(item, 'before')),
    // כל המדיה של השאלה (ללוח המנחה)
    media_list: host ? ['before', 'with', 'after'].map((k) => mediaOut(mediaFor(item, k), k)).filter(Boolean) : undefined,
  } : null;

  let responses = [];
  if (item && !isBoom(item) && !isTeam(item)) {
    const hide = !host && !revealed;
    responses = answersOf(id, item.question_id).filter((a) => RESPONSE_KINDS.includes(a.kind)).map((a) => {
      const r = {
        player_id: a.player_id,
        kind: a.kind,
        digit: hide ? null : a.digit,
        value: hide ? null : a.value,
        accuracy: hide ? null : a.accuracy,
        points: hide ? null : a.points,
        correct: hide ? null : Boolean(a.correct),
        ms: a.ms,
      };
      // מילה: הניחוש כמילה, סימון לכל אות ואחוז הדמיון
      const w = !hide && isWord(item) ? wordView(q, a.value) : null;
      if (w) Object.assign(r, w);
      return r;
    });
  }

  const relevantKind = !q || isBoom(item) || isTeam(item) ? null : answerKind(q, stage);
  const activeIds = new Set(rows.filter((r) => r.status === 'active').map((r) => r.id));
  const counts = {
    players: rows.length,
    active: activeIds.size,
    answered: relevantKind ? responses.filter((r) => r.kind === relevantKind && activeIds.has(r.player_id)).length : 0,
    gallery: responses.filter((r) => r.kind === 'gallery').length,
  };
  // במשחק מורחב: "ענו X מתוך Y" – מתוך המחוברים עכשיו, והתשובות עצמן לא נשלחות (מאות שורות). המסכים מקבלים סיכום לכל קבוצה
  if (sq) {
    const done = new Set(relevantKind ? responses.filter((r) => r.kind === relevantKind).map((r) => r.player_id) : []);
    counts.active = rows.filter((r) => activeIds.has(r.id) && (online.has(r.id) || done.has(r.id))).length;
    counts.online = online.size;
    responses = [];
  }

  let poll = null;
  if (q && q.type === 'poll' && (host || revealed || stage === 'poll_result')) {
    const pr = pollResult(id, item);
    poll = { votes: pr.votes, percents: pr.percents, total: pr.total, ask_option: pr.ask_option };
  }

  const elimination = revealed ? eliminationInfo(g, list, item, ch, rows, s) : null;

  let boom = null;
  const minesView = isMines(item) && ch && (stage === 'boom' || boomDone) ? minesSnap(g, ch, item, s, list, rows, { host, no, stage }) : null;
  if (isNumberBoom(item) && ch && (stage === 'boom' || boomDone)) {
    const target = ch.boom_target;
    const word = isWord(item);
    const boomWinner = boomWinnerOf(g, item, ch, s, list);
    const last = new Map();
    const guesses = guessesOf(id, item.question_id).map((a) => {
      const prev = last.get(a.player_id);
      last.set(a.player_id, a);
      const out = {
        player_id: a.player_id, seq: a.seq, value: a.value, heat: a.accuracy,
        // מגמה ביחס לניחוש הקודם של אותו שחקן: במספר – לפי המרחק, במילה – לפי הדמיון
        trend: word ? scoring.trend(prev ? prev.accuracy : null, a.accuracy) : scoring.boomTrend(prev ? prev.value : null, a.value, target),
        at: (g.q_opened_at || 0) + a.ms,
      };
      if (word) Object.assign(out, wordView(q, a.value) || {});
      return out;
    });
    // שחקני הבום: הפעילים, ומי שיצא בבום עצמו (לא מי שלא עלה בהגרלה / לא מהמובילים)
    const inBoom = (r) => r.status === 'active'
      || (r.eliminated_at === no && !['draw', 'score'].includes(r.eliminated_reason));
    const finalists = chapterEnd && !boomWinner
      ? [] : rows.filter((r) => r.in_chapter && inBoom(r));
    const deadlines = {};
    if (stage === 'boom') for (const r of finalists) if (r.status === 'active' && r.boom_deadline) deadlines[r.id] = r.boom_deadline;
    const pick = boomPickOf(s, list, item);
    boom = {
      guesses,
      deadlines,
      out: finalists.filter((r) => r.status !== 'active' && r.id !== boomWinner).map((r) => r.id),
      finalists: finalists.map((r) => r.id),
      winner_id: boomWinner,
      target: host || boomDone ? target : null,
      bonus: s.boom_bonus,
      guess_sec: s.boom_guess_sec,
      drawn: pick.mode === 'draw' && !pick.squads,      // שחקני הבום נבחרו בהגרלה
      // המועמדים בהגרלה (לסצנת ההגרלה במסך) – רק בתחילת הבום, לפני הניחוש הראשון
      pool: pick.mode === 'draw' && !pick.squads && stage === 'boom' && !guesses.length ? drawPoolSnapshot(g, ch, list, pick, rows, no) : null,
      final: isFinalBoom(list, item) && chapterElim(s, list, item.chapter),   // הבום מכריע את הפרק (אחרת – דו־קרב בונוס)
      kind: word ? 'word' : 'number',
      // בום מילה: לוח האותיות, והמילה – למנחה / בסיום
      board: word ? boardOut(q) : null,
      word: word && (host || boomDone) ? teams.withFinal(q.board.letters) : null,
      // משחק עם קבוצות: הקבוצה של כל שחקן גמר
      teams: tmap ? Object.fromEntries(finalists.map((r) => [r.id, tmap.get(r.id) || null])) : null,
    };
  }
  // שדה מוקשים במשחק עם קבוצות: הקבוצה של כל מתמודד
  if (minesView) minesView.teams = tmap ? Object.fromEntries(minesView.players.map((pid) => [pid, tmap.get(pid) || null])) : null;

  const nextIt = item && ['revealed', 'idle', 'media_after', 'boom_end', 'team_end'].includes(stage)
    ? (stage === 'idle' ? item : list[index + 1] || null) : null;
  return {
    game: { id: g.id, name: g.name, join_code: g.join_code, status: g.status, settings: s },
    server_now: Date.now(),
    yemotPhone: process.env.YEMOT_PHONE || '',
    stage,
    index,
    total: list.length,
    opened_at: item ? g.q_opened_at : null,
    time_limit_sec: q && !isBoom(item) ? q.time_limit_sec : null,
    pre,
    intro,
    chapter,
    question,
    players,
    responses,
    counts,
    poll,
    elimination,
    boom,
    mines: minesView,
    // שאלות קבוצתיות (docs/SPEC-teams.md B5): הקבוצות ותוצאת הסבבים (כשיש במשחק פריטים קבוצתיים), והפריט הקבוצתי הנוכחי
    ...(sq ? { squads: sq.squads, squad: sq.squad } : {}),
    teams: hasTeams ? teamsSnap(g, list, rows, tall, ts, s, host) : null,
    team: isTeam(item) ? teamSnap(list, item, ts, host) : null,
    next_item: nextIt ? {
      index: nextIt.index, type: nextIt.question.type, chapter: nextIt.chapter,
      base: nextIt.question.base, mode: nextIt.question.mode ?? null,
      text: host ? nextIt.question.text : null,
      same_chapter: !ch || nextIt.chapter === ch.number,
    } : null,
    // ללוח המנחה: כל פריטי המשחק – לבחירת "מעבר לשאלה"
    outline: host ? {
      titles,
      items: list.map((i) => ({
        index: i.index, chapter: i.chapter, no: itemNo(list, i), type: i.question.type, base: i.question.base, mode: i.mode ?? null,
        text: String(i.question.text || '').slice(0, 80),
      })),
    } : undefined,
    showLeaderboard: Boolean(boardShown.get(id)),
    avatarPick: Boolean(avatarPick.get(id)),
    media_after: Boolean(mediaFor(item, 'after')),
    paused: paused.has(id) ? { at: paused.get(id).at } : null,
    wait: waitPage.has(id) ? { kind: ch ? 'break' : 'before', froze: waitPage.get(id).froze } : null,   // הטקסטים: settings.wait
    all_answered: allDone.get(id) === stageKey(g),   // השאלה נסגרה לפני סוף הטיימר כי כולם ענו
    auto: {
      on: autoOn(id, s),
      next_at: autoInfo.get(id)?.at ?? null,
      label: autoInfo.get(id)?.label ?? null,
      hold: autoInfo.get(id)?.hold ?? null,
    },
    boom_digits: !isNumberBoom(item) || !ch || !(stage === 'boom' || boomDone) ? null
      : isWord(item) ? wordLen(q) : ch.boom_target != null ? String(Math.abs(ch.boom_target)).length : null,

  };
}

// ---------- עזרים לשינוי מצב ----------
function update(id, fields) {
  const keys = Object.keys(fields);
  db.prepare(`UPDATE games SET ${keys.map((k) => k + ' = ?').join(', ')}, touched_at = il_now() WHERE id = ?`)
    .run(...keys.map((k) => fields[k]), id);
  notify(id);
  queuePlan(id);
}

// ---------- הקפאה ----------
const isPaused = (id) => paused.has(id);
function notPaused(id) {
  if (waitPage.has(id)) throw new GameError('דף ההמתנה מוצג – יש להוריד אותו קודם');
  if (paused.has(id)) throw new GameError('המשחק מוקפא – יש להמשיך קודם');
}

function pause(id) {
  const g = mustGame(id);
  mustLive(g);
  if (paused.has(id)) throw new GameError('המשחק כבר מוקפא');
  paused.set(id, { at: Date.now() });
  clearTimer(id);
  stopBoomTicker(id);
  clearAuto(id);
  notify(id);
}

// המשך: כל השעונים זזים קדימה במשך ההקפאה, כך שלאף אחד לא "נגנב" זמן
function resume(id) {
  const g = mustGame(id);
  const p = paused.get(id);
  if (!p) throw new GameError('המשחק אינו מוקפא');
  paused.delete(id);
  waitPage.delete(id);
  const dur = Date.now() - p.at;
  const stage = g.q_state;
  const item = currentItem(g);
  if (g.status !== 'live' || !item || g.q_opened_at == null) { notify(id); queuePlan(id); return; }
  const openedAt = g.q_opened_at + dur;
  if (TIMED.includes(stage)) {
    update(id, { q_opened_at: openedAt });
    scheduleAt(id, openedAt + item.question.time_limit_sec * 1000 + GRACE_MS);
    checkAllAnswered(id);   // כולם ענו לפני ההקפאה – הסגירה המוקדמת בוטלה בהקפאה ומתוזמנת מחדש
  } else if (MEDIA_STAGES.includes(stage)) {
    update(id, { q_opened_at: openedAt });
    const sec = mediaSec(item, slotOfStage(stage));
    if (sec > 0) scheduleMedia(id, sec, openedAt);
  } else if (PRE_STAGES.includes(stage)) {
    update(id, { q_opened_at: openedAt });
    const sec = stageSec(stage, settingsOf(g), items(id), item);
    if (sec > 0) scheduleMedia(id, sec, openedAt);
  } else if (stage === 'boom') {
    const ch = currentChapter(g);
    if (ch) {
      db.prepare(`UPDATE chapter_players SET boom_deadline = boom_deadline + ?
        WHERE chapter_id = ? AND status = 'active' AND boom_deadline IS NOT NULL`).run(dur, ch.id);
      // שדה מוקשים: התור, החשיפה האחרונה וסוף הלוח זזים קדימה
      const st = isMines(item) ? minesOf(ch, item) : null;
      if (st) saveMines(ch.id, mines.shift(st, dur));
    }
    update(id, { q_opened_at: openedAt });
    startBoomTicker(id);
  } else if (stage === 'team') {
    // סבב קבוצתי: סוף הסבב, העלמת האות הבאה וכל זמני הסבב זזים קדימה
    const ts = teamStateOf(g);
    if (ts.cur && !ts.cur.result) {
      ts.cur = teams.shift(ts.cur, dur);
      saveTeamState(id, ts);
    }
    update(id, { q_opened_at: openedAt });
    startTeamTicker(id);
  } else {
    notify(id);
    queuePlan(id);
  }
}

// ---------- דף ההמתנה ----------
// מכסה את מסך ההקרנה בזמן ההתארגנות או בעצירה. באמצע פרק הוא גם מקפיא את המשחק, וכשהוא יורד ממשיכים מאותה נקודה.
// לפני פרק 1 אין מה להקפיא: השחקנים ממשיכים להצטרף מאחוריו. משחק שהוקפא קודם נשאר מוקפא גם אחריו
function showWait(id, show) {
  const g = mustGame(id);
  const shown = waitPage.get(id);
  if (Boolean(show) === Boolean(shown)) return;
  if (!show) {
    waitPage.delete(id);
    if (shown.froze && paused.has(id)) resume(id);
    else notify(id);
    return;
  }
  if (g.status === 'ended') throw new GameError('המשחק הסתיים');
  const froze = g.status === 'live' && Boolean(currentChapter(g)) && !paused.has(id);
  waitPage.set(id, { froze });
  if (froze) pause(id);
  else notify(id);
}

// הטקסטים של הדף (settings.wait): { before, break: { title, text }, join }. כותרת ריקה = ברירת המחדל (shared/wait-page.json)
function readWait(v) {
  const line = (x, max) => String(x ?? '').trim().slice(0, max);
  const part = (p) => ({ title: line(p?.title, WAIT_PAGE.title_max), text: line(p?.text, WAIT_PAGE.text_max) });
  return { before: part(v?.before), break: part(v?.break), join: v?.join !== false };
}
// בלי update(): עריכת הטקסט לא נוגעת בתזמון של המשחק
function saveWait(id, page) {
  const g = mustGame(id);
  db.prepare('UPDATE games SET settings = ? WHERE id = ?').run(JSON.stringify({ ...parseJson(g.settings, {}), wait: readWait(page) }), id);
  notify(id);
}

// ---------- ריצה אוטומטית ----------
function clearAuto(id) {
  clearTimeout(autoTimers.get(id));
  autoTimers.delete(id);
  autoInfo.delete(id);
}
const autoOn = (id, s) => (autoRun.has(id) ? autoRun.get(id) : Boolean(s.autoplay));

function queuePlan(id) {
  queueMicrotask(() => {
    try { planAuto(id); } catch (err) { console.error('autoplay plan', err); }
  });
}

function setAutoRun(id, on) {
  mustGame(id);
  autoRun.set(id, Boolean(on));
  notify(id);
  queuePlan(id);
}

// מחליט מה הצעד האוטומטי הבא ומתזמן אותו (או מסמן למה עוצרים)
function planAuto(id) {
  clearAuto(id);
  const g = getGame(id);
  if (!g || g.status !== 'live') return;
  const s = settingsOf(g);
  if (!autoOn(id, s) || paused.has(id)) return;
  const hold = (text) => { autoInfo.set(id, { hold: text }); notify(id); };
  if (avatarPick.has(id)) return hold('מסך בחירת האייקונים פתוח');
  const ch = currentChapter(g);
  if (!ch) return hold('פתחו את פרק 1 – משם הכול רץ לבד');
  const list = items(id);
  const item = currentItem(g, list);
  const stops = new Set((s.stops || []).map(Number));
  const stopAt = (it) => it && it.chapter === ch.number && stops.has(it.question_id);
  const stage = g.q_state;
  let ms = null; let label = ''; let run = null;

  if (stage === 'idle' && item) {
    if (stopAt(item)) return hold('שאלה מסומנת לעצירה – לחצו כדי לפתוח אותה');
    ms = itemNo(list, item) === 1 ? AUTO_MS.chapterIntro : AUTO_MS.wait;
    label = 'פתיחת השאלה'; run = () => next(id);
  } else if (stage === 'media' || stage === 'media_after') {
    const slot = slotOfStage(stage);
    if (mediaSec(item, slot) > 0) return;                 // מדיה עם זמן מוגדר – עוברת לבד
    if (mediaFor(item, slot)?.kind !== 'image') return hold('וידאו / אודיו – לחצו כשהוא נגמר');
    if (stage === 'media_after' && stopAt(list[item.index + 1])) return hold('השאלה הבאה מסומנת לעצירה');
    ms = AUTO_MS.media; label = stage === 'media' ? 'פתיחת השאלה' : 'השאלה הבאה'; run = () => next(id);
  } else if (stage === 'intro') {
    if (stageSec('intro', s, list, item) > 0) return;     // הסבר עם זמן מוגדר – עובר לבד (וכך גם שאר שלבי ההצגה)
    ms = AUTO_MS.intro; label = 'הצגת השאלה'; run = () => next(id);
  } else if (stage === 'teams') {
    if (stageSec('teams', s, list, item) > 0) return;     // מסך הקבוצות עם זמן – עובר לבד
    ms = AUTO_MS.teams; label = 'הצגת השאלה'; run = () => next(id);
  } else if (stage === 'team_end') {
    // תוצאת הסבב הקבוצתי; אחרי השאלה הקבוצתית האחרונה במשחק – גם מסך הניצחון של הקבוצה (יותר זמן)
    const nxt = list[item.index + 1];
    if (nxt && nxt.chapter === ch.number && stopAt(nxt)) return hold('השאלה הבאה מסומנת לעצירה');
    ms = isLastTeam(list, item) ? AUTO_MS.teamFinal : AUTO_MS.teamEnd;
    label = nxt && nxt.chapter === ch.number ? 'השאלה הבאה' : 'סיום הפרק'; run = () => next(id);
  } else if (stage === 'closed') {
    ms = AUTO_MS.closed;
    if (item.question.type === 'poll') { label = 'פתיחת שלב ההערכה'; run = () => openEstimate(id); }
    else { label = 'חשיפה'; run = () => reveal(id); }
  } else if (stage === 'est_closed') {
    ms = AUTO_MS.closed; label = 'תוצאות הסקר'; run = () => reveal(id);
  } else if (stage === 'poll_result') {
    ms = AUTO_MS.pollResult; label = 'חשיפה'; run = () => reveal(id);
  } else if (stage === 'boom_end') {
    const nxt = list[item.index + 1];
    if (nxt && nxt.chapter === ch.number && stopAt(nxt)) return hold('השאלה הבאה מסומנת לעצירה');
    ms = AUTO_MS.boomEnd; label = nxt && nxt.chapter === ch.number ? 'השאלה הבאה' : 'סיום הפרק'; run = () => next(id);
    // משחק מוסד: אחרי בום באמצע פרק – טבלת הקבוצות. בבום שסוגר פרק מסך סוף הפרק מציג אותה
    if (bigCapacity(id) && boardShown.get(id)) ms = BIG_TABLE_MS;
    else if (bigCapacity(id) && nxt?.chapter === ch.number) { label = 'טבלת הקבוצות'; run = () => { toggleLeaderboard(id, true); queuePlan(id); }; }
  } else if (stage === 'revealed') {
    const afterMedia = Boolean(mediaFor(item, 'after'));
    if (!afterMedia && stopAt(list[item.index + 1])) return hold('השאלה הבאה מסומנת לעצירה');
    const no = itemNo(list, item);
    const outNow = cpRows(ch.id).filter((r) => r.eliminated_at === no && r.eliminated_reason === 'score').length;
    ms = bigCapacity(id) ? BIG_REVEAL_MS : REVEAL_ANIM_MS + elimHoldMs(outNow);
    label = afterMedia ? 'הצגת המדיה' : 'השאלה הבאה'; run = () => next(id);
  } else if (stage === 'chapter_end') {
    if (!list.some((i) => i.chapter === ch.number + 1)) return hold('סוף הערב – לחצו לסיום והכרזה');
    ms = AUTO_MS.chapterEnd; label = `פתיחת פרק ${ch.number + 1}`; run = () => openChapter(id);
  }
  if (!run) return;

  ms = Math.round(ms * AUTO_SCALE);
  const key = `${g.current_q_index}:${stage}:${g.chapter_no}`;
  autoInfo.set(id, { at: Date.now() + ms, label });
  autoTimers.set(id, setTimeout(() => {
    autoTimers.delete(id);
    autoInfo.delete(id);
    const now = getGame(id);
    // השלב השתנה בינתיים (המנחה לחצה בעצמה) – לא עושים כלום
    if (!now || paused.has(id) || `${now.current_q_index}:${now.q_state}:${now.chapter_no}` !== key) return;
    try { run(); } catch (err) {
      if (!(err instanceof GameError)) console.error('autoplay', err);
      notify(id);
    }
  }, ms));
  notify(id);
}

function clearTimer(id) {
  clearTimeout(timers.get(id));
  timers.delete(id);
}

// סגירה אוטומטית של השלב המתוזמן בזמן מסוים (גם אחרי הקפאה)
function scheduleAt(id, at) {
  clearTimer(id);
  timers.set(id, setTimeout(() => {
    timers.delete(id);
    try { close(id, { silent: true }); } catch { /* המשחק נמחק בינתיים */ }
  }, Math.max(0, at - Date.now())));
}

// ---------- כולם ענו ----------
const stageKey = (g) => `${g.chapter_no}:${g.current_q_index}:${g.q_state}`;

// האם כל מי שיכול לענות עכשיו כבר ענה: השחקנים הפעילים וביציע שמחוברים בטלפון.
// מי שניתק לא יענה – לא מחכים לו. מי שהמספר שלו אולי נקטע באמצע – מחכים לו רגע (stillTyping)
function everyoneAnswered(g, item) {
  const ch = currentChapter(g);
  if (!ch) return false;
  const online = onlineOf(g.id);
  const waiting = db.prepare(`SELECT cp.player_id FROM chapter_players cp
    JOIN game_players gp ON gp.game_id = ? AND gp.player_id = cp.player_id
    WHERE cp.chapter_id = ? AND cp.status IN ('active', 'gallery')`).all(g.id, ch.id)
    .map((r) => r.player_id).filter((pid) => online.has(pid));
  if (!waiting.length) return false;
  // ביציע התשובה נשמרת כ-gallery (חוץ מהצבעה בסקר, שנשארת vote)
  const kinds = g.q_state === 'est_open' ? ['estimate', 'gallery'] : item.question.type === 'poll' ? ['vote'] : ['answer', 'gallery'];
  const done = new Set(db.prepare(`SELECT player_id FROM answers WHERE game_id = ? AND question_id = ?
    AND kind IN (${kinds.map(() => '?').join(',')})`).all(g.id, item.question_id, ...kinds).map((r) => r.player_id));
  return waiting.every((pid) => done.has(pid) && !stillTyping(g.id, pid));
}

// אם כולם ענו – השאלה נסגרת אחרי ALL_ANSWERED_MS (במקום בסוף הטיימר), והמסכים מציגים "כולם ענו"
function checkAllAnswered(id) {
  const g = getGame(id);
  if (!g || g.status !== 'live' || !TIMED.includes(g.q_state) || paused.has(id) || g.q_opened_at == null) return;
  const item = currentItem(g);
  if (!item || isBoom(item) || !everyoneAnswered(g, item)) return;
  const key = stageKey(g);
  const end = g.q_opened_at + item.question.time_limit_sec * 1000 + GRACE_MS;
  clearTimer(id);
  timers.set(id, setTimeout(() => {
    timers.delete(id);
    const now = getGame(id);
    if (!now || paused.has(id) || stageKey(now) !== key) return;   // נסגרה בינתיים (המנחה) / הוקפאה
    try { close(id, { silent: true, all: true }); } catch { /* המשחק נמחק בינתיים */ }
  }, Math.max(0, Math.min(Date.now() + ALL_ANSWERED_MS, end) - Date.now())));
}

// מדיה עם זמן מוגבל, ושלבי ההצגה שלפני המענה, עוברים אוטומטית לשלב הבא כשהטיימר של השרת מגיע לסוף.
// לפני השאלה – מתקדם עד פתיחת המענה; ל-media_after – עובר לפריט הבא.
function scheduleMedia(id, sec, openedAt) {
  clearTimer(id);
  const ms = Math.max(0, (openedAt + sec * 1000) - Date.now());
  timers.set(id, setTimeout(() => {
    timers.delete(id);
    try { next(id, { auto: true }); } catch (err) {
      if (!(err instanceof GameError)) console.error('stage advance', err);
    }
  }, ms));
}

function stopBoomTicker(id) {
  clearInterval(boomTickers.get(id));
  boomTickers.delete(id);
}

function startBoomTicker(id) {
  stopBoomTicker(id);
  boomTickers.set(id, setInterval(() => {
    try { boomTick(id); } catch (err) { console.error('boom tick', err); stopBoomTicker(id); }
  }, BOOM_TICK_MS));
}

function init(ioServer) {
  io = ioServer;
  // שלב מתוזמן שנשאר פתוח מהפעלה קודמת של השרת – נסגר
  db.prepare(`UPDATE games SET q_state = 'closed' WHERE q_state = 'open'`).run();
  db.prepare(`UPDATE games SET q_state = 'est_closed' WHERE q_state = 'est_open'`).run();
  // מדיה מתוזמנת שנשארה פתוחה – ממשיכה לפי זמן השרת המקורי
  for (const g of db.prepare(`SELECT * FROM games WHERE status = 'live' AND q_state IN ('media', 'media_after')`).all()) {
    const list = items(g.id);
    const sec = mediaSec(list[g.current_q_index], slotOfStage(g.q_state));
    if (sec > 0) scheduleMedia(g.id, sec, g.q_opened_at || Date.now());
  }
  // שלב הצגה שנקטע באמצע – ממשיך לפי הזמן המקורי
  for (const g of db.prepare(`SELECT * FROM games WHERE status = 'live' AND q_state IN (${PRE_STAGES.map((x) => `'${x}'`).join(',')})`).all()) {
    const list = items(g.id);
    const item = currentItem(g, list);
    const sec = item ? stageSec(g.q_state, settingsOf(g), list, item) : 0;
    if (sec > 0) scheduleMedia(g.id, sec, g.q_opened_at || Date.now());
  }
  // בום שנקטע: כל שחקני הגמר מקבלים דדליין חדש. שדה מוקשים – רק מי שבתור (הלוח עצמו שמור במסד)
  for (const g of db.prepare(`SELECT * FROM games WHERE q_state = 'boom' AND status = 'live'`).all()) {
    const ch = currentChapter(g);
    if (!ch) continue;
    const s = settingsOf(g);
    const item = currentItem(g);
    const st = isMines(item) ? minesOf(ch, item) : null;
    if (st) {
      db.prepare('UPDATE chapter_players SET boom_deadline = NULL WHERE chapter_id = ?').run(ch.id);
      if (st.cur != null) {
        db.prepare(`UPDATE chapter_players SET boom_deadline = ? WHERE chapter_id = ? AND player_id = ? AND status = 'active'`)
          .run(Math.max(Date.now(), st.turn_at || 0) + BOOM_FIRST_LEAD_MS + st.sec * 1000 + BOOM_GRACE_MS, ch.id, st.cur);
      }
    } else {
      db.prepare(`UPDATE chapter_players SET boom_deadline = ? WHERE chapter_id = ? AND status = 'active'`)
        .run(Date.now() + BOOM_FIRST_LEAD_MS + s.boom_guess_sec * 1000 + BOOM_GRACE_MS, ch.id);
    }
    startBoomTicker(g.id);
  }
  // סבב קבוצתי שנקטע: הטיימר ממשיך מהמצב השמור (סוף הסבב והעלמת האותיות לפי הזמנים המקוריים)
  for (const { id } of db.prepare(`SELECT id FROM games WHERE q_state = 'team' AND status = 'live'`).all()) startTeamTicker(id);
  for (const { id } of db.prepare('SELECT id FROM games').all()) fillChapters(id);
  // ריצה אוטומטית ממשיכה אחרי הפעלה מחדש של השרת
  for (const { id } of db.prepare(`SELECT id FROM games WHERE status = 'live'`).all()) queuePlan(id);
}

// שאלות במשחק שמחכות לתשובה של הלקוח (needs_edit) – המשחק לא מתחיל עד שמשלימים או מוציאים אותן
const unfinished = (id) => db.prepare(`SELECT q.id, q.text FROM game_questions gq JOIN questions q ON q.id = gq.question_id
  WHERE gq.game_id = ? AND q.needs_edit = 1 ORDER BY gq.position`).all(id);
function mustFinished(id) {
  const list = unfinished(id);
  if (!list.length) return;
  throw Object.assign(new GameError(list.length === 1 ? `השאלה "${list[0].text}" מחכה לתשובה שלכם` : `${list.length} שאלות במשחק מחכות לתשובה שלכם`), { unfinished: list });
}
// להתחיל בלי השאלות שלא הושלמו: הן יוצאות מהמשחק (ונשארות במאגר)
function dropUnfinished(id) {
  const g = mustGame(id);
  if (g.status !== 'draft') throw new GameError('המשחק כבר התחיל');
  const drop = new Set(unfinished(id).map((q) => q.id));
  if (!drop.size) return 0;
  const keep = items(id).filter((it) => !drop.has(it.question_id));
  if (!keep.length) throw new GameError('כל השאלות במשחק מחכות לתשובה. השלימו לפחות אחת');
  tx(() => {
    // מספרי הפרקים לפי הסדר, בלי פרק שהתרוקן
    const nums = [...new Set(keep.map((it) => it.chapter))].sort((a, b) => a - b);
    writeItems(id, keep.map((it) => ({ question_id: it.question_id, type: it.question.type, mode: it.mode, chapter: it.chapter })));
    if (nums.some((n, i) => n !== i + 1)) {
      const at = new Map(nums.map((n, i) => [n, i + 1]));
      const titles = Object.fromEntries(Object.entries(chapterTitles(g)).filter(([n]) => at.has(Number(n))).map(([n, t]) => [at.get(Number(n)), t]));
      const s = JSON.parse(g.settings || '{}');
      if (Array.isArray(s.no_elim)) s.no_elim = s.no_elim.filter((n) => at.has(n)).map((n) => at.get(n));
      db.prepare('UPDATE games SET chapter_titles = ?, settings = ? WHERE id = ?').run(JSON.stringify(titles), JSON.stringify(s), id);
    }
  });
  notify(id);
  return drop.size;
}

// ---------- פעולות מנחה ----------
function start(id) {
  const g = mustGame(id);
  if (g.status !== 'draft') throw new GameError('המשחק כבר התחיל');
  if (!items(id).length) throw new GameError('אין שאלות במשחק. אפשר להוסיף שאלות בעריכת המשחק');
  mustFinished(id);
  claimCode(g); // טיוטה רדומה: ייתכן שהקוד שלה ניתן בינתיים למשחק אחר
  update(id, { status: 'live', current_q_index: -1, q_state: 'idle', q_opened_at: null, chapter_no: 0 });
}

function mustLive(g) {
  if (g.status !== 'live') throw new GameError('המשחק אינו פעיל');
}

// פתיחת הפרק הבא: כל המצטרפים פעילים, ניקוד הפרק מתאפס, מעבר לפריט הראשון בשלב idle
function openChapter(id) {
  const g = mustGame(id);
  mustLive(g);
  notPaused(id);
  if (TIMED.includes(g.q_state)) throw new GameError('יש לסגור את השאלה הפתוחה קודם');
  if (g.q_state === 'boom') throw new GameError('הבום עדיין רץ');
  if (g.q_state === 'team') throw new GameError('הסבב הקבוצתי עדיין רץ');
  const list = items(id);
  const number = g.chapter_no + 1;
  const first = list.find((i) => i.chapter === number);
  if (!first) throw new GameError('אין עוד פרקים במשחק');
  clearTimer(id);
  stopBoomTicker(id);
  tx(() => {
    const cur = currentChapter(g);
    if (cur && cur.status === 'live') {
      db.prepare(`UPDATE chapters SET status = 'ended', ended_at = ? WHERE id = ?`).run(Date.now(), cur.id);
    }
    db.prepare('DELETE FROM chapters WHERE game_id = ? AND number = ?').run(id, number);
    const r = db.prepare(`INSERT INTO chapters (game_id, number, status, started_at) VALUES (?, ?, 'live', ?)`)
      .run(id, number, Date.now());
    const chId = Number(r.lastInsertRowid);
    db.prepare(`INSERT INTO chapter_players (chapter_id, player_id, status)
      SELECT ?, player_id, 'active' FROM game_players WHERE game_id = ?`).run(chId, id);
    boardShown.delete(id);
    avatarPick.delete(id);
    update(id, { chapter_no: number, current_q_index: first.index, q_state: 'idle', q_opened_at: null });
  });
}

function activeCount(chapterId) {
  return db.prepare(`SELECT COUNT(*) AS n FROM chapter_players WHERE chapter_id = ? AND status = 'active'`)
    .get(chapterId).n;
}

// נכנס לשלב שלפני המענה (הסבר / מדיה / השאלה / האפשרויות) ומתזמן את המעבר לשלב הבא
function enterStage(id, stage, s, list, item) {
  const openedAt = Date.now();
  update(id, { current_q_index: item.index, q_state: stage, q_opened_at: openedAt });
  const sec = stageSec(stage, s, list, item);
  if (sec > 0) scheduleMedia(id, sec, openedAt);
}

// לחיצה ידנית של המנחה בשלב האחרון לפני המענה: מקצרים ל-LEAD_MS ולא פותחים מיד, כדי שהטלפונים יספיקו להתכונן.
// false = אין מה לקצר (פותחים עכשיו)
function hurry(g, s, list, item) {
  if (!LEAD_MS || g.q_opened_at == null) return false;
  const ms = stageSec(g.q_state, s, list, item) * 1000;
  const left = g.q_opened_at + ms - Date.now();
  if (left < -500) return false;                    // הטיימר כבר היה אמור לפעול – לא נתקעים
  if (left > LEAD_MS) {
    const openedAt = Date.now() + LEAD_MS - ms;
    update(g.id, { q_opened_at: openedAt });
    scheduleMedia(g.id, ms / 1000, openedAt);
  }
  return true;
}

// פתיחת המענה (open / est_open). אחרי שלב הצגה – לפי הרגע שהוצג בטיימר, גם אם השרת התעכב קצת
function openAnswers(g, stage, s, list, item) {
  const now = Date.now();
  const due = answersAt(g, s, list, item);
  const openedAt = due != null && Math.abs(now - due) < 1000 ? due : now;
  clearTimer(g.id);
  update(g.id, { current_q_index: item.index, q_state: stage, q_opened_at: openedAt });
  scheduleAt(g.id, openedAt + item.question.time_limit_sec * 1000 + GRACE_MS);
  checkAllAnswered(g.id);   // כולם כבר ענו ב-LEAD_MS שלפני הפתיחה
}

// הצעד הבא בפרק: מתקדם בשלבי הצגת השאלה עד פתיחת המענה, ואחרי החשיפה – לפריט הבא.
// auto: נקרא מהטיימר של השרת (ולא בלחיצה של המנחה)
function next(id, { auto = false } = {}) {
  const g = mustGame(id);
  mustLive(g);
  notPaused(id);
  const ch = currentChapter(g);
  if (!ch) throw new GameError('יש לפתוח פרק קודם');
  if (g.q_state === 'chapter_end' || ch.status !== 'live') throw new GameError('הפרק הסתיים. פתחי פרק חדש');
  if (TIMED.includes(g.q_state)) throw new GameError('יש לסגור את השאלה הפתוחה קודם');
  if (g.q_state === 'boom') throw new GameError('הבום עדיין רץ');
  if (g.q_state === 'team') throw new GameError('הסבב הקבוצתי עדיין רץ – אפשר לסיים אותו ב"סיום הסבב והכרעה"');
  if (!['idle', 'revealed', 'boom_end', 'team_end', ...MEDIA_STAGES, ...PRE_STAGES].includes(g.q_state)) throw new GameError('יש לחשוף את התשובה קודם');
  const list = items(id);
  const s = settingsOf(g);
  avatarPick.delete(id);
  // סקר: אחרי הצגת שאלת ההערכה – פתיחת המענה עליה
  if (g.q_state === 'est_show') {
    const cur = list[g.current_q_index];
    if (!auto && hurry(g, s, list, cur)) return;
    return openAnswers(g, 'est_open', s, list, cur);
  }
  // אחרי דו־קרב בונוס: כל מי שלא עלה לבום או יצא בו – חוזר לשחק (מי שהודח בשאלות הפרק נשאר בחוץ)
  if (g.q_state === 'boom_end') {
    const no = itemNo(list, list[g.current_q_index]);
    db.prepare(`UPDATE chapter_players SET status = 'active', eliminated_at = NULL, eliminated_reason = NULL, boom_deadline = NULL
      WHERE chapter_id = ? AND eliminated_at = ? AND eliminated_reason IN ('draw', 'boom', 'timeout')`).run(ch.id, no);
  }
  // אחרי החשיפה: מדיה "אחרי השאלה" מוצגת כשלב בפני עצמו
  if (g.q_state === 'revealed' && mediaFor(list[g.current_q_index], 'after')) {
    boardShown.delete(id);
    const openedAt = Date.now();
    const sec = mediaSec(list[g.current_q_index], 'after');
    update(id, { q_state: 'media_after', q_opened_at: openedAt });
    if (sec > 0) scheduleMedia(id, sec, openedAt);
    return;
  }
  const sameItem = g.q_state === 'media' || g.q_state === 'idle' || PRE_STAGES.includes(g.q_state);
  let index = sameItem ? g.current_q_index : g.current_q_index + 1;
  let item = list[index];
  if (!item || item.chapter !== ch.number) {
    // פרק שלא נגמר בבום מכריע (בלי בום / בלי הדחות): מסתיים לפי ניקוד הפרק
    return finishChapterByScore(g, ch, list);
  }
  // גם עם מעט שחקנים (למשל 2) עוברים שאלה-שאלה; ההדחה פשוט לא מורידה אף אחד מתחת למספר שחקני הגמר
  // מסך הסבר → מדיה "לפני השאלה" → השאלה → האפשרויות → המענה (כל שלב – רק אם הוא קיים בפריט)
  const step = stepAfter(sameItem ? g.q_state : 'idle', s, list, item);
  if (step === 'open' && !auto && ['show', 'options'].includes(g.q_state) && hurry(g, s, list, item)) return;
  clearTimer(id);
  boardShown.delete(id);
  if (step === 'boom') return openBoom(g, ch, item, s);
  if (step === 'team') return openTeam(g, ch, item, s);
  if (step === 'open') return openAnswers(sameItem ? g : { ...g, q_state: 'idle' }, 'open', s, list, item);
  if (step === 'teams') return tx(() => { prepareTeams(g, ch, s); enterStage(id, step, s, list, item); });
  enterStage(id, step, s, list, item);
}

// "הצגת התשובות שוב": סבב נוסף של השמעת / הקרנת התשובות. אם המענה כבר נפתח – הוא נעצר בזמן הסבב,
// ונפתח שוב לזמן מלא אחריו (מי שכבר ענה – התשובה שלו נשמרת)
function replayOptions(id) {
  const g = mustGame(id);
  mustLive(g);
  notPaused(id);
  const list = items(id);
  const item = currentItem(g, list);
  if (!['options', 'open'].includes(g.q_state) || !tourOf(item)) throw new GameError('אפשר להציג שוב רק תשובות עם אודיו או וידאו, לפני שהשאלה נסגרה');
  clearTimer(id);
  enterStage(id, 'options', settingsOf(g), list, item);
}

// all: נסגרה לפני סוף הטיימר כי כולם ענו (ראו checkAllAnswered)
function close(id, { silent = false, all = false } = {}) {
  notPaused(id);
  const g = mustGame(id);
  if (!TIMED.includes(g.q_state)) {
    if (!silent) throw new GameError('אין שאלה פתוחה');
    return;
  }
  clearTimer(id);
  const q_state = g.q_state === 'open' ? 'closed' : 'est_closed';
  if (all) allDone.set(id, stageKey({ ...g, q_state }));
  else allDone.delete(id);
  update(id, { q_state });
}

function openEstimate(id) {
  const g = mustGame(id);
  mustLive(g);
  notPaused(id);
  const item = currentItem(g);
  if (!item || item.question.type !== 'poll') throw new GameError('שלב ההערכה קיים רק בשאלת סקר');
  if (g.q_state === 'open') throw new GameError('יש לסגור קודם את ההצבעה');
  if (g.q_state !== 'closed') throw new GameError('שלב ההערכה כבר נפתח');
  const list = items(id);
  const s = settingsOf(g);
  // קודם מוצגת שאלת ההערכה עם טיימר, ורק אחר כך מקישים (כמו בכל שאלה)
  if (stageSec('est_show', s, list, item) > 0) enterStage(id, 'est_show', s, list, item);
  else openAnswers(g, 'est_open', s, list, item);
}

// הנכונות קודמת למהירות: לפני ההדחה משלימים נקודות למי שדייק יותר אבל ענה לאט (ראו shared/accuracyFirst.mjs)
function levelScores(gameId, questionId) {
  const rows = db.prepare(`SELECT id, accuracy, points FROM answers WHERE game_id = ? AND question_id = ?
    AND kind IN ('answer','estimate','gallery') AND accuracy IS NOT NULL`).all(gameId, questionId);
  const set = db.prepare('UPDATE answers SET points = ? WHERE id = ?');
  for (const r of scoring.accuracyFirst(rows)) set.run(r.points, r.id);
}

// הדחה לפי הניקוד בשאלה הנוכחית בלבד (סעיף 5) – הצלחה בשאלות קודמות לא מגינה על מי שנכשל עכשיו
function eliminate(g, ch, list, item, s) {
  const active = cpRows(ch.id).filter((r) => r.status === 'active');
  const n = active.length;
  const fin = elimTarget(s, list, item.chapter);
  if (fin == null) return [];                              // פרק בלי בום בסופו, או פרק עם הגרלה – אין הדחות
  const quota = scoring.elimQuota(n, elimLeft(list, item), fin);
  if (!quota) return [];
  const results = questionResults(g.id, item.question_id);
  const ranking = active.map((r) => ({ id: r.player_id, ...(results.get(r.player_id) || NO_ANSWER) }))
    .sort((a, b) => compareResults(a, b) || a.id - b.id);   // הטובים קודם
  const cut = ranking[n - quota];                           // האחרון שנכנס למכסה
  // מי שבשוויון מלא איתו (למשל כולם לא ענו) – יוצא יחד איתו
  let out = ranking.filter((r) => compareResults(r, cut) >= 0);
  if (n - out.length < fin) out = ranking.filter((r) => compareResults(r, cut) > 0); // הגנה: לא פחות משחקני הגמר
  const status = s.eliminated_mode === 'gallery' ? 'gallery' : 'eliminated';
  const no = itemNo(list, item);
  const set = db.prepare(`UPDATE chapter_players SET status = ?, eliminated_at = ?, eliminated_reason = 'score'
    WHERE chapter_id = ? AND player_id = ?`);
  for (const r of out) set.run(status, no, ch.id, r.id);
  return out.map((r) => r.id);
}

function reveal(id) {
  const g0 = mustGame(id);
  notPaused(id);
  if (g0.q_state === 'boom') return forceBoomEnd(id);
  if (g0.q_state === 'team') return forceTeamEnd(id);   // "סיום הסבב והכרעה" – הניחוש הכי קרוב מנצח
  close(id, { silent: true });
  const g = mustGame(id);
  const list = items(id);
  const item = currentItem(g, list);
  const ch = currentChapter(g);
  if (!item || !ch || isBoom(item)) throw new GameError('אין שאלה לחשיפה');
  const poll = item.question.type === 'poll';
  const allowed = poll ? ['closed', 'est_closed', 'poll_result'] : ['closed'];
  if (!allowed.includes(g.q_state)) throw new GameError('אין שאלה לחשיפה');
  // סקר: קודם מוצגות תוצאות ההצבעה על המסך, ורק בלחיצה הבאה – החשיפה וההדחה לפי ההערכות
  if (poll && g.q_state !== 'poll_result') {
    update(id, { q_state: 'poll_result' });
    return;
  }
  tx(() => {
    const s = settingsOf(g);
    levelScores(id, item.question_id);
    eliminate(g, ch, list, item, s);
    if (s.squads) squads.scoreQuestion(id, item.question_id, questionResults(id, item.question_id), onlineOf(id));
    else if (isTeamChapterQ(s, item)) scoreTeamQuestion(g, item);
    update(id, { q_state: 'revealed' });
  });
}

// שאלה רגילה בפרק קבוצתי, בחשיפה: ציון כל קבוצה = ממוצע הנקודות של כל חבריה במשחק (מי שלא ענה = 0),
// הממוצע הגבוה מנצח בסבב (שוויון – תיקו). כל מי שענה מקבל את ציון הקבוצה שלו בטבלת הערב (שורת 'team'),
// והנקודות האישיות נשמרות לדוח (rounds[index].scores) – כמו בניחוש קבוצתי (finishTeamSingle)
function scoreTeamQuestion(g, item) {
  placeUnassigned(g.id);
  const tmap = teamMap(g.id);
  const results = questionResults(g.id, item.question_id);
  const members = db.prepare('SELECT player_id FROM game_players WHERE game_id = ? ORDER BY player_id').all(g.id)
    .map((r) => r.player_id).filter((pid) => tmap.get(pid));
  const of = (t) => members.filter((pid) => tmap.get(pid) === t);
  const per = (fn) => ({ fire: fn('fire'), ice: fn('ice') });
  const avg = per((t) => (of(t).length ? Math.round(of(t).reduce((a, pid) => a + (results.get(pid)?.score || 0), 0) / of(t).length) : 0));
  const team = avg.fire > avg.ice ? 'fire' : avg.ice > avg.fire ? 'ice' : null;
  const answered = members.filter((pid) => results.has(pid));
  db.prepare(`DELETE FROM answers WHERE game_id = ? AND question_id = ? AND kind = 'team'`).run(g.id, item.question_id);
  const ins = db.prepare(`INSERT INTO answers (game_id, question_id, player_id, kind, seq, value, accuracy, points, correct, ms)
    VALUES (?, ?, ?, 'team', 0, ?, ?, ?, ?, ?)`);
  for (const pid of answered) {
    const r = results.get(pid);
    ins.run(g.id, item.question_id, pid, teamValue(tmap.get(pid)), r.acc, avg[tmap.get(pid)], r.acc >= 1 - EPS ? 1 : 0, r.ms);
  }
  const ts = teamStateOf(getGame(g.id));
  ts.rounds[item.index] = {
    qid: item.question_id, kind: 'question', single: true, team, pid: null, timeout: false, heat: 0, value: '', at: Date.now(),
    avg,
    guesses: per((t) => of(t).filter((pid) => results.has(pid)).length),
    players: per((t) => of(t).length),
    winners: team ? of(team).filter((pid) => results.has(pid)).length : 0,
    scores: Object.fromEntries(answered.map((pid) => [pid, { team: tmap.get(pid), acc: results.get(pid).acc, pts: results.get(pid).score, text: '', exact: results.get(pid).acc >= 1 - EPS }])),
  };
  saveTeamState(g.id, ts);
}

// בום / שדה מוקשים בפרק קבוצתי: הסבב נזקף לקבוצה של המנצח (בשדה מוקשים – לקבוצה שיש לה יותר שורדים; שוויון – תיקו).
// המנצח מקבל גם את הבונוס האישי שלו (כמו בכל בום)
function recordBoomRound(g, s, item, winners, points = 0) {
  if (s.squads) return squads.scoreBoom(g.id, item.question_id, winners, points);
  if (!isTeamChapter(s, item.chapter)) return;
  const tmap = teamMap(g.id);
  const n = { fire: 0, ice: 0 };
  for (const pid of winners) if (tmap.get(pid) in n) n[tmap.get(pid)] += 1;
  const team = n.fire > n.ice ? 'fire' : n.ice > n.fire ? 'ice' : null;
  const ts = teamStateOf(getGame(g.id));
  ts.rounds[item.index] = {
    qid: item.question_id, kind: isMines(item) ? 'mines' : 'boom', team, pid: winners.length === 1 ? winners[0] : null,
    timeout: false, heat: 0, value: '', at: Date.now(), winners: winners.length,
  };
  saveTeamState(g.id, ts);
}

function toggleLeaderboard(id, show) {
  mustGame(id);
  boardShown.set(id, Boolean(show));
  notify(id);
}

// ---------- מסך בחירת אייקונים (שחקנים מקישים מספר 1–100) ----------
function toggleAvatarPick(id, show) {
  const g = mustGame(id);
  if (show && (TIMED.includes(g.q_state) || PRE_STAGES.includes(g.q_state) || g.q_state === 'boom' || g.q_state === 'team')) {
    throw new GameError('אי אפשר לפתוח את בחירת האייקונים בזמן שאלה פתוחה');
  }
  if (show) avatarPick.set(id, true);
  else avatarPick.delete(id);
  notify(id);
  queuePlan(id);
}
const isAvatarPick = (id) => Boolean(avatarPick.get(id));

// בחירת אייקון לפי מספר: ok | taken | invalid | closed. אייקון שתפוס בידי שחקן אחר במשחק – לא נבחר
function pickIcon(gameId, playerId, n) {
  if (!isAvatarPick(gameId)) return { status: 'closed' };
  const icon = ICONS.find((i) => i.n === Number(n));
  if (!icon) return { status: 'invalid' };
  const owner = getGame(gameId).owner_id;
  const taken = db.prepare(`SELECT p.* FROM players p JOIN game_players gp ON gp.player_id = p.id WHERE gp.game_id = ? AND p.id <> ?`)
    .all(gameId, playerId).map((p) => seenBy(owner, p)).some((p) => p.avatar_text === icon.e && !p.avatar_file);
  if (taken) return { status: 'taken', icon };
  setLook(owner, playerId, { avatar_text: icon.e, avatar_color: icon.c, avatar_file: null });
  notify(gameId);
  return { status: 'ok', icon };
}

function end(id) {
  const g = mustGame(id);
  mustLive(g);
  paused.delete(id);
  waitPage.delete(id);
  clearAuto(id);
  clearTimer(id);
  stopBoomTicker(id);
  boardShown.delete(id);
  update(id, { status: 'ended' });
}

// ניקוי המצב שבזיכרון של משחק (טיימרים, השהיה, הרצה אוטומטית...) – באיפוס, וגם כשהמשחק עובר לארכיון
function forget(id) {
  paused.delete(id);
  waitPage.delete(id);
  autoRun.delete(id);
  clearAuto(id);
  clearTimer(id);
  stopBoomTicker(id);
  boardShown.delete(id);
  avatarPick.delete(id);
}

// מחזיר את המשחק לטיוטה, לריצה חדשה ונקייה (לבדיקות ולחזרות).
// התוצאות לא הולכות לאיבוד: הריצה נשמרת קודם ב"ריצות קודמות" של המשחק (services/gameRuns.js), ורק אז מתנקה. by – מי איפס
function reset(id, by = null) {
  mustGame(id);
  forget(id);
  tx(() => {
    require('./gameRuns').save(id, 'reset', by);
    db.prepare('DELETE FROM answers WHERE game_id = ?').run(id);
    squads.undo(id);
    // שאלה ששינו לה את הסוג במאגר אחרי שהמשחק שיחק אותה (העתק שמור): הטיוטה חוזרת לגרסה שבמאגר
    require('./questions').releasePlayed(id);
    db.prepare('DELETE FROM chapter_players WHERE chapter_id IN (SELECT id FROM chapters WHERE game_id = ?)').run(id);
    db.prepare('DELETE FROM chapters WHERE game_id = ?').run(id);
    // אייקונים שהשחקנים בחרו במסך הבחירה מתאפסים (תמונות שהועלו ואייקונים שהוגדרו ידנית – לא)
    const emojis = ICONS.map((i) => i.e);
    const own = getGame(id).owner_id;
    for (const { player_id: pid } of db.prepare('SELECT player_id FROM game_players WHERE game_id = ?').all(id)) {
      const p = seenBy(own, db.prepare('SELECT * FROM players WHERE id = ?').get(pid));
      if (!p.avatar_file && emojis.includes(p.avatar_text)) setLook(own, pid, { avatar_text: '', avatar_color: '' });
    }
    db.prepare('DELETE FROM game_players WHERE game_id = ?').run(id);
    // הקבוצות: נשארות רק לרשומים מראש (השיבוץ המוקדם של המנחה); תוצאות הסבבים נמחקות
    db.prepare(`DELETE FROM game_teams WHERE game_id = ? AND player_id NOT IN (SELECT player_id FROM game_invites WHERE game_id = ?)`).run(id, id);
    update(id, { status: 'draft', current_q_index: -1, q_state: 'idle', q_opened_at: null, chapter_no: 0, team_state: null });
    claimCode(getGame(id)); // משחק שהסתיים: הקוד שלו אולי כבר ניתן למשחק אחר
  });
}

// מתחיל את המשחק מחדש ושומר את השחקנים (והאייקונים שלהם): מתנקים התשובות, הפרקים והניקוד – אחרי שהריצה נשמרה
// ב"ריצות קודמות". חוזרים ללובי
function restart(id, by = null) {
  mustGame(id);
  mustFinished(id);
  paused.delete(id);
  waitPage.delete(id);
  clearAuto(id);
  clearTimer(id);
  stopBoomTicker(id);
  boardShown.delete(id);
  avatarPick.delete(id);
  tx(() => {
    require('./gameRuns').save(id, 'restart', by);
    db.prepare('DELETE FROM answers WHERE game_id = ?').run(id);
    squads.undo(id);
    db.prepare('DELETE FROM chapter_players WHERE chapter_id IN (SELECT id FROM chapters WHERE game_id = ?)').run(id);
    db.prepare('DELETE FROM chapters WHERE game_id = ?').run(id);
    claimCode(getGame(id)); // משחק שהסתיים וחוזר לפעול: הקוד שלו אולי כבר ניתן למשחק אחר
    // הקבוצות נשמרות; תוצאות הסבבים הקבוצתיים נמחקות
    update(id, { status: 'live', current_q_index: -1, q_state: 'idle', q_opened_at: null, chapter_no: 0, team_state: null });
  });
}

// איפוס נקודות של שחקנים במשחק (ids – רשימה; null = כל שחקני המשחק): הנקודות בתשובות ובונוס הבום של פרקים שניצחו מתאפסים.
// התשובות, ההדחות והניצחונות בפרקים נשארים, והמשחק ממשיך מאותו מקום.
// נקודות הקבוצות (אש / קרח) שייכות לכל הקבוצה: מתאפסות רק באיפוס של כל השחקנים, או כשלאף שחקן לא נשארו נקודות.
// הסבבים שהקבוצות ניצחו נשארים (הסבב מסומן zeroed – teamTotals לא סופר את הנקודות שלו)
// לא באמצע שאלה או בום: הניקוד שלהם עוד מחושב (levelScores בחשיפה, ניחושי הבום בסופו) ומשפיע על ההדחה
const SCORING_STAGES = ['open', 'closed', 'est_show', 'est_open', 'est_closed', 'poll_result', 'boom', 'team'];
function resetPoints(id, ids = null) {
  const g = mustGame(id);
  if (g.status === 'live' && SCORING_STAGES.includes(g.q_state)) {
    throw new GameError('אי אפשר לאפס נקודות באמצע שאלה או בום. אפשר אחרי החשיפה, או לפני שפותחים את השאלה הבאה');
  }
  const inGame = db.prepare('SELECT player_id FROM game_players WHERE game_id = ?').all(id).map((r) => r.player_id);
  const wanted = ids == null ? null : new Set(ids.map(Number));
  const targets = wanted ? inGame.filter((p) => wanted.has(p)) : inGame;
  const players = [];   // מי שהיו לו נקודות ואופסו
  let teams = false;    // נקודות הקבוצות אופסו
  tx(() => {
    const pts = db.prepare('UPDATE answers SET points = 0 WHERE game_id = ? AND player_id = ? AND points <> 0');
    const bonus = db.prepare('UPDATE chapters SET winner_bonus = 0 WHERE game_id = ? AND winner_id = ? AND winner_bonus <> 0');
    for (const p of targets) if (pts.run(id, p).changes + bonus.run(id, p).changes > 0) players.push(p);
    if (!wanted) squads.zero(id);
    const left = () => db.prepare(`SELECT 1 FROM answers WHERE game_id = ? AND points <> 0
      UNION ALL SELECT 1 FROM chapters WHERE game_id = ? AND winner_bonus <> 0 LIMIT 1`).get(id, id);
    if (wanted && (!players.length || left())) return;
    const ts = teamStateOf(getGame(id));
    const before = teamTotals(Object.values(ts.rounds), settingsOf(g)).points;
    if (!before.fire && !before.ice) return;
    for (const r of Object.values(ts.rounds)) r.zeroed = true;
    saveTeamState(id, ts);
    teams = true;
  });
  if (players.length || teams) notify(id);
  return { reset: players.length, players, teams };
}

// חזרה אחורה: השאלה הנוכחית מסומנת כ"עוד לא נעשתה" (התשובות שלה וההדחות שבעקבותיה נמחקות).
// אם השאלה הנוכחית עוד לא נפתחה – חוזרים לשאלה שלפניה בפרק
function back(id) {
  const g = mustGame(id);
  mustLive(g);
  notPaused(id);
  const ch = currentChapter(g);
  const list = items(id);
  const cur = currentItem(g, list);
  if (!ch || !cur) throw new GameError('אין שאלה לחזור אליה');
  const target = g.q_state === 'idle' ? list[cur.index - 1] : cur;
  if (!target || target.chapter !== ch.number) throw new GameError('זו השאלה הראשונה בפרק – אין שאלה קודמת לחזור אליה');
  const no = itemNo(list, target);
  const undone = list.filter((i) => i.chapter === ch.number && i.index >= target.index).map((i) => i.question_id);
  clearTimer(id);
  stopBoomTicker(id);
  boardShown.delete(id);
  tx(() => {
    db.prepare(`DELETE FROM answers WHERE game_id = ? AND question_id IN (${undone.map(() => '?').join(',')})`).run(id, ...undone);
    squads.undo(id, undone);
    // מי שהודח בשאלה הזו או אחריה – חוזר למשחק
    db.prepare(`UPDATE chapter_players SET status = 'active', eliminated_at = NULL, eliminated_reason = NULL, final_rank = NULL
      WHERE chapter_id = ? AND eliminated_at >= ?`).run(ch.id, no);
    db.prepare('UPDATE chapter_players SET boom_deadline = NULL, final_rank = NULL WHERE chapter_id = ?').run(ch.id);
    // אם הפרק כבר הסתיים (בום / סוף פרק) – הוא נפתח שוב
    db.prepare(`UPDATE chapters SET status = 'live', ended_at = NULL, winner_id = NULL, winner_bonus = 0, boom_target = NULL, mines = NULL
      WHERE id = ?`).run(ch.id);
    // סבבים קבוצתיים של השאלה הזו ושל מה שאחריה בפרק – בוטלו
    dropTeamRounds(id, (idx) => idx >= target.index && list[idx]?.chapter === ch.number);
    update(id, { current_q_index: target.index, q_state: 'idle', q_opened_at: null });
  });
}

// מעבר ישיר לפריט במשחק (דילוג קדימה או חזרה אחורה, גם לפרק אחר). הפריט נפתח מההתחלה (idle).
//   - קדימה: שאלה שהייתה באמצע (עוד לא נחשפה / בום שרץ) – התשובות שלה נמחקות, כאילו לא נעשתה; מה שבדרך – פשוט מדולג.
//     מעבר לפרק אחר: הפרק הנוכחי נסגר בלי מנצח, ופרק היעד נפתח עם כל השחקנים
//   - אחורה: כמו back – התשובות של היעד ושל כל מה שאחריו נמחקות, מי שהודח בהם חוזר, ופרקים שאחרי פרק היעד נמחקים
const DONE_STAGES = ['idle', 'revealed', 'media_after', 'boom_end', 'team_end', 'chapter_end'];
function jump(id, index) {
  const g = mustGame(id);
  mustLive(g);
  notPaused(id);
  const list = items(id);
  const target = Number.isInteger(Number(index)) ? list[Number(index)] : null;
  if (!target) throw new GameError('השאלה לא נמצאה במשחק');
  const cur = currentItem(g, list);
  const ch = currentChapter(g);
  const backward = Boolean(cur && ch && target.index <= cur.index);
  const no = itemNo(list, target);
  clearTimer(id);
  stopBoomTicker(id);
  boardShown.delete(id);
  avatarPick.delete(id);
  allDone.delete(id);
  const newChapter = (number) => {
    db.prepare('DELETE FROM chapters WHERE game_id = ? AND number >= ?').run(id, number);
    const r = db.prepare(`INSERT INTO chapters (game_id, number, status, started_at) VALUES (?, ?, 'live', ?)`).run(id, number, Date.now());
    db.prepare(`INSERT INTO chapter_players (chapter_id, player_id, status)
      SELECT ?, player_id, 'active' FROM game_players WHERE game_id = ?`).run(Number(r.lastInsertRowid), id);
  };
  tx(() => {
    if (backward) {
      const undone = list.filter((i) => i.index >= target.index).map((i) => i.question_id);
      db.prepare(`DELETE FROM answers WHERE game_id = ? AND question_id IN (${undone.map(() => '?').join(',')})`).run(id, ...undone);
    squads.undo(id, undone);
      dropTeamRounds(id, (idx) => idx >= target.index);   // הסבבים הקבוצתיים מהיעד והלאה – בוטלו
      db.prepare('DELETE FROM chapters WHERE game_id = ? AND number > ?').run(id, target.chapter);
      const tch = db.prepare('SELECT * FROM chapters WHERE game_id = ? AND number = ?').get(id, target.chapter);
      if (!tch) newChapter(target.chapter);
      else {
        db.prepare(`UPDATE chapter_players SET status = 'active', eliminated_at = NULL, eliminated_reason = NULL
          WHERE chapter_id = ? AND eliminated_at >= ?`).run(tch.id, no);
        db.prepare('UPDATE chapter_players SET boom_deadline = NULL, final_rank = NULL WHERE chapter_id = ?').run(tch.id);
        // מי שהצטרף אחרי שהפרק התחיל – נכנס אליו כפעיל
        db.prepare(`INSERT OR IGNORE INTO chapter_players (chapter_id, player_id, status)
          SELECT ?, player_id, 'active' FROM game_players WHERE game_id = ?`).run(tch.id, id);
        db.prepare(`UPDATE chapters SET status = 'live', ended_at = NULL, winner_id = NULL, winner_bonus = 0, boom_target = NULL, mines = NULL
          WHERE id = ?`).run(tch.id);
      }
    } else {
      // השאלה הנוכחית באמצע – לא נעשתה: התשובות שלה נמחקות, ומי שיצא מהבום שלה (או לא עלה אליו) חוזר
      if (cur && ch && !DONE_STAGES.includes(g.q_state)) {
        db.prepare('DELETE FROM answers WHERE game_id = ? AND question_id = ?').run(id, cur.question_id);
        db.prepare('UPDATE chapters SET boom_target = NULL, mines = NULL WHERE id = ?').run(ch.id);
        dropTeamRounds(id, (idx) => idx === cur.index);   // סבב קבוצתי שהיה באמצע – לא נעשה
      }
      if (cur && ch && isBoom(cur) && ['boom', 'boom_end'].includes(g.q_state)) {
        db.prepare(`UPDATE chapter_players SET status = 'active', eliminated_at = NULL, eliminated_reason = NULL
          WHERE chapter_id = ? AND eliminated_at = ? AND eliminated_reason IN ('draw', 'boom', 'timeout')`).run(ch.id, itemNo(list, cur));
      }
      if (ch) db.prepare('UPDATE chapter_players SET boom_deadline = NULL WHERE chapter_id = ?').run(ch.id);
      if (ch && target.chapter === ch.number) {
        if (ch.status !== 'live') db.prepare(`UPDATE chapters SET status = 'live', ended_at = NULL WHERE id = ?`).run(ch.id);
      } else {
        if (ch && ch.status === 'live') db.prepare(`UPDATE chapters SET status = 'ended', ended_at = ? WHERE id = ?`).run(Date.now(), ch.id);
        newChapter(target.chapter);
      }
    }
    update(id, { chapter_no: target.chapter, current_q_index: target.index, q_state: 'idle', q_opened_at: null });
  });
}

// ---------- סוף פרק ----------
function endChapter(g, ch, winnerId, bonus, list, boomItem) {
  const no = boomItem ? itemNo(list, boomItem) : null;
  tx(() => {
    if (boomItem) {
      // שאר שחקני הגמר מודחים; כל ניחוש של מי שלא ניצח שווה 20 נקודות ערב
      db.prepare(`UPDATE chapter_players SET status = 'eliminated', eliminated_at = ?, eliminated_reason = 'boom'
        WHERE chapter_id = ? AND status = 'active' AND player_id IS NOT ?`).run(no, ch.id, winnerId ?? null);
      db.prepare(`UPDATE answers SET points = CASE WHEN player_id IS ? THEN 0 ELSE ? END
        WHERE game_id = ? AND question_id = ? AND kind = 'guess'`).run(winnerId ?? null, GUESS_POINTS, g.id, boomItem.question_id);
      db.prepare('UPDATE chapter_players SET boom_deadline = NULL WHERE chapter_id = ?').run(ch.id);
    }
    if (winnerId != null) {
      db.prepare('UPDATE chapter_players SET final_rank = 1 WHERE chapter_id = ? AND player_id = ?').run(ch.id, winnerId);
    }
    db.prepare(`UPDATE chapters SET status = 'ended', ended_at = ?, winner_id = ?, winner_bonus = ? WHERE id = ?`)
      .run(Date.now(), winnerId ?? null, winnerId != null ? bonus : 0, ch.id);
    update(g.id, { q_state: 'chapter_end' });
  });
  stopBoomTicker(g.id);
}

// סוף בום שלא מכריע פרק (דו־קרב בונוס): המנצח מקבל את בונוס הבום (נספר גם בניקוד הפרק),
// שאר שחקני הבום יוצאים ממנו עם 20 נקודות לכל ניחוש, והפרק ממשיך אחרי לחיצה (boom_end → next)
function endBoomRound(ctx, winnerId) {
  const { g, ch, item, s, no } = ctx;
  tx(() => {
    db.prepare(`UPDATE chapter_players SET status = 'eliminated', eliminated_at = ?, eliminated_reason = 'boom', boom_deadline = NULL
      WHERE chapter_id = ? AND status = 'active' AND player_id IS NOT ?`).run(no, ch.id, winnerId ?? null);
    db.prepare(`UPDATE answers SET points = CASE WHEN player_id IS ? THEN 0 ELSE ? END
      WHERE game_id = ? AND question_id = ? AND kind = 'guess'`).run(winnerId ?? null, GUESS_POINTS, g.id, item.question_id);
    db.prepare('UPDATE chapter_players SET boom_deadline = NULL WHERE chapter_id = ?').run(ch.id);
    db.prepare(`DELETE FROM answers WHERE game_id = ? AND question_id = ? AND kind = 'bonus'`).run(g.id, item.question_id);
    if (winnerId != null) {
      db.prepare(`INSERT INTO answers (game_id, question_id, player_id, kind, seq, value, accuracy, points, correct, ms)
        VALUES (?, ?, ?, 'bonus', 0, ?, 1, ?, 1, 0)`).run(g.id, item.question_id, winnerId, ch.boom_target, s.boom_bonus);
    }
    recordBoomRound(g, s, item, winnerId != null ? [winnerId] : [], s.boom_bonus);
    update(g.id, { q_state: 'boom_end' });
  });
  stopBoomTicker(g.id);
}

// הבום הוכרע: בום אחרון בפרק עם הדחות – מנצח הפרק; כל בום אחר – דו־קרב בונוס
function finishBoom(ctx, winnerId) {
  if (isFinalBoom(ctx.list, ctx.item) && chapterElim(ctx.s, ctx.list, ctx.ch.number)) {
    return endChapter(ctx.g, ctx.ch, winnerId, ctx.s.boom_bonus, ctx.list, ctx.item);
  }
  return endBoomRound(ctx, winnerId);
}

function finishChapterByScore(g, ch, list) {
  // פרק שיש בו רק שאלות קבוצתיות, או פרק קבוצתי – נגמר בלי מנצח אישי (במסך – תוצאת הקבוצות)
  if (settingsOf(g).squads || isTeamChapter(settingsOf(g), ch.number) || !chapterItems(list, ch.number).some((i) => !isTeam(i))) return endChapter(g, ch, null, 0, list, null);
  const scores = chapterScores(g.id, list, ch.number);
  const active = cpRows(ch.id).filter((r) => r.status === 'active')
    .sort((a, b) => (scores.get(b.player_id) || 0) - (scores.get(a.player_id) || 0) || a.player_id - b.player_id);
  endChapter(g, ch, active.length ? active[0].player_id : null, 0, list, null);
}

// ---------- בום (סעיף 6) ----------
// מאגר ההגרלה לפי ההגדרה. ריק (למשל אף אחד מהרשימה לא הצטרף) – כל השחקנים
// team – רק מבין שחקני הקבוצה הזו (פרק קבוצתי: "המובילים" – המובילים בקבוצה)
function drawPool(g, ch, list, d, team = null) {
  let rows = playerRows(g, list, ch);            // ממוין לפי טבלת הערב
  if (team) {
    const tmap = teamMap(g.id);
    rows = rows.filter((r) => tmap.get(r.id) === team);
  }
  let pool;
  if (d.from === 'top') pool = rows.slice(0, Math.max(1, Number(d.top) || 1));
  else if (d.from === 'chapter_top') {
    pool = rows.slice().sort((a, b) => b.chapter_score - a.chapter_score || a.rank - b.rank)
      .slice(0, Math.max(1, Number(d.top) || 1));
  } else if (d.from === 'list') {
    const want = new Set((d.ids || []).map(Number));
    pool = rows.filter((r) => want.has(r.id));
  } else pool = rows;
  return (pool.length ? pool : rows).map((r) => r.id);
}

// מאגר ההגרלה כפי שהיה ברגע ההגרלה (למסך). activesOnly – מי שהיה פעיל לפני ההגרלה:
// הפעילים עכשיו + מי ש"לא עלה בהגרלה" בפריט הזה
function drawPoolSnapshot(g, ch, list, pick, rows, no) {
  let pool = pick.perTeam ? teams.TEAMS.flatMap((t) => drawPool(g, ch, list, pick.d, t)) : drawPool(g, ch, list, pick.d);
  if (pick.activesOnly) {
    const before = new Set(rows.filter((r) => r.status === 'active'
      || (r.eliminated_at === no && r.eliminated_reason === 'draw')).map((r) => r.id));
    const only = pool.filter((pid) => before.has(pid));
    pool = only.length ? only : [...before];
  }
  return pool;
}

// הגרלת שחקני הבום: הנבחרים פעילים, כל השאר "לא עלו בהגרלה" (מודחים בפריט הבום, סיבה draw).
// activesOnly – רק מבין מי שעדיין פעיל בפרק (בפרק עם הדחות); מי שכבר הודח לא נוגעים בו
// perTeam – בפרק קבוצתי: n מכל קבוצה, כל קבוצה בהגרלה משלה
function drawFinalists(g, ch, list, item, s, d, activesOnly = false, perTeam = false, reps = false) {
  if (reps) return setBoomPlayers(g, ch, list, item, new Set(squads.representatives(g.id, item.question_id, s, playerRows(g, list, ch), onlineOf(g.id))), null);
  const n = finalistsOf(s, item);
  if (perTeam) {
    placeUnassigned(g.id);
    const picked = new Set();
    for (const t of teams.TEAMS) for (const pid of cryptoShuffle(drawPool(g, ch, list, d, t)).slice(0, n)) picked.add(pid);
    return setBoomPlayers(g, ch, list, item, picked, null);
  }
  const actives = new Set(cpRows(ch.id).filter((r) => r.status === 'active').map((r) => r.player_id));
  let pool = drawPool(g, ch, list, d);
  if (activesOnly) {
    const only = pool.filter((pid) => actives.has(pid));
    pool = only.length ? only : [...actives];
  }
  for (let i = pool.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  setBoomPlayers(g, ch, list, item, new Set(pool.slice(0, n)), activesOnly ? actives : null);
}

// N המובילים בפרק מבין הפעילים (דו־קרב באמצע פרק עם הדחות)
function topFinalists(g, ch, list, item, s) {
  const n = finalistsOf(s, item);
  const scores = chapterScores(g.id, list, ch.number);
  const actives = cpRows(ch.id).filter((r) => r.status === 'active').map((r) => r.player_id)
    .sort((a, b) => (scores.get(b) || 0) - (scores.get(a) || 0) || a - b);
  setBoomPlayers(g, ch, list, item, new Set(actives.slice(0, n)), new Set(actives));
}

// picked – משתתפים בבום; השאר (או רק מי שב-limit) "לא עלו לבום" עד סופו
function setBoomPlayers(g, ch, list, item, picked, limit = null) {
  const no = itemNo(list, item);
  const upIn = db.prepare(`INSERT INTO chapter_players (chapter_id, player_id, status) VALUES (?, ?, 'active')
    ON CONFLICT (chapter_id, player_id) DO UPDATE SET status = 'active', eliminated_at = NULL, eliminated_reason = NULL`);
  const setOut = db.prepare(`UPDATE chapter_players SET status = 'eliminated', eliminated_at = ?, eliminated_reason = 'draw'
    WHERE chapter_id = ? AND player_id = ? AND status <> 'spectator'`);
  for (const { player_id: pid } of db.prepare('SELECT player_id FROM game_players WHERE game_id = ?').all(g.id)) {
    if (picked.has(pid)) upIn.run(ch.id, pid);
    else if (!limit || limit.has(pid)) setOut.run(no, ch.id, pid);
  }
}

function openBoom(g, ch, item, s) {
  if (isMines(item)) return openMines(g, ch, item, s);
  const q = item.question;
  // בום מילה: אין מספר סודי (הניחושים נמדדים מול הלוח). בום משאלת מספר: היעד = התשובה (items)
  const target = isWord(item) ? null : q.target != null ? q.target : scoring.drawTarget(Boolean(q.target_prime));
  const now = Date.now();
  const list = items(g.id);
  const pick = boomPickOf(s, list, item);
  tx(() => {
    if (pick.mode === 'draw') drawFinalists(g, ch, list, item, s, pick.d, pick.activesOnly, pick.perTeam, pick.squads);
    else if (pick.mode === 'top') topFinalists(g, ch, list, item, s);
    db.prepare('UPDATE chapters SET boom_target = ? WHERE id = ?').run(target, ch.id);
    const show = pick.mode === 'draw' ? pickShowMs(s) : 0;   // זמן סצנת ההגרלה במסך
    db.prepare(`UPDATE chapter_players SET boom_deadline = ? WHERE chapter_id = ? AND status = 'active'`)
      .run(now + show + BOOM_FIRST_LEAD_MS + s.boom_guess_sec * 1000 + BOOM_GRACE_MS, ch.id);
    update(g.id, { current_q_index: item.index, q_state: 'boom', q_opened_at: now });
  });
  // הבום נפתח תמיד – גם בלי שחקנים או עם שחקן אחד (לבדיקה / משחק לבד). סגירה ידנית: "סגירת הבום והכרעה"
  startBoomTicker(g.id);
}

// הקשר הבום הנוכחי, או null אם המשחק לא בשלב בום
function boomContext(gameId) {
  const g = getGame(gameId);
  if (!g || g.status !== 'live' || g.q_state !== 'boom') return null;
  const list = items(gameId);
  const item = currentItem(g, list);
  const ch = currentChapter(g);
  if (!isBoom(item) || !ch || ch.status !== 'live') return null;
  const ctx = { g, list, item, ch, s: settingsOf(g), no: itemNo(list, item) };
  if (isMines(item)) ctx.state = minesOf(ch, item);
  return ctx;
}

// הניחוש הקרוב ביותר מבין השחקנים: מספר – המרחק הקטן מהיעד; מילה – הדמיון הגבוה (accuracy). שוויון: המוקדם (id קטן)
const closestGuess = (gameId, item, target, playerIds) => {
  const ids = new Set(playerIds);
  const word = isWord(item);
  let best = null;
  for (const a of guessesOf(gameId, item.question_id)) {
    if (!ids.has(a.player_id)) continue;
    const d = word ? -(a.accuracy || 0) : Math.abs(a.value - target);
    if (!best || d < best.d - (word ? EPS : 0)) best = { d, player_id: a.player_id };
  }
  return best ? best.player_id : null;
};

// כל שחקני הגמר (פעילים או שהודחו בפריט הבום)
const finalistIds = (ctx) => cpRows(ctx.ch.id)
  .filter((r) => r.status === 'active'
    || (r.eliminated_at === ctx.no && r.eliminated_reason !== 'score' && r.eliminated_reason !== 'draw'))
  .map((r) => r.player_id);

// אחרי הדחה/ניחוש: האם הבום הוכרע
function resolveBoom(ctx, batch = []) {
  const alive = cpRows(ctx.ch.id).filter((r) => r.status === 'active');
  const guessCount = (pid) => db.prepare(`SELECT COUNT(*) AS n FROM answers
    WHERE game_id = ? AND question_id = ? AND player_id = ? AND kind = 'guess'`).get(ctx.g.id, ctx.item.question_id, pid).n;
  // נשאר אחד מתוך כמה שחקני גמר – הוא המנצח. שחקן גמר יחיד מלכתחילה (משחק לבד) ממשיך לנחש עד פגיעה
  if (alive.length === 1 && finalistIds(ctx).length > 1 && guessCount(alive[0].player_id) > 0) {
    return finishBoom(ctx, alive[0].player_id);
  }
  if (alive.length === 0) {
    const target = ctx.ch.boom_target;
    // כולם נפסלו באותו רגע: הניחוש הקרוב ביותר (מבין שנפסלו אחרונים, ואם לא ניחשו – מכל שחקני הגמר)
    let winner = closestGuess(ctx.g.id, ctx.item, target, batch);
    if (winner == null) winner = closestGuess(ctx.g.id, ctx.item, target, finalistIds(ctx));
    if (winner == null) {
      // אף אחד לא הקיש: הניקוד המצטבר הגבוה בפרק
      const scores = chapterScores(ctx.g.id, ctx.list, ctx.ch.number);
      const pool = (batch.length ? batch : finalistIds(ctx)).slice()
        .sort((a, b) => (scores.get(b) || 0) - (scores.get(a) || 0) || a - b);
      winner = pool.length ? pool[0] : null;
    }
    return finishBoom(ctx, winner);
  }
  return null;
}

function knockOut(ctx, playerIds) {
  const set = db.prepare(`UPDATE chapter_players SET status = 'eliminated', eliminated_at = ?, eliminated_reason = 'timeout',
    boom_deadline = NULL WHERE chapter_id = ? AND player_id = ? AND status = 'active'`);
  for (const pid of playerIds) set.run(ctx.no, ctx.ch.id, pid);
  notify(ctx.g.id);
}

// טיימר השרת הוא רק גיבוי לטלפון שנעלם בלי לנתק: ההדחה הרגילה היא ה"אין הקשה" (None) שימות שולחת בעצמה.
// שחקן שעדיין מקיש מספר ארוך (או שהקו איטי) לא יודח – מחכים עוד שעון ניחוש שלם + 5 שניות אחרי הדדליין המוצג
const boomSlackMs = (s) => s.boom_guess_sec * 1000 + 5000;

// טיימר השרת: מי שעבר את הדדליין (כולל המרווח) מודח
function boomTick(gameId) {
  const ctx = boomContext(gameId);
  if (!ctx) return stopBoomTicker(gameId);
  if (isMines(ctx.item)) return minesTick(ctx);
  const late = db.prepare(`SELECT player_id FROM chapter_players
    WHERE chapter_id = ? AND status = 'active' AND boom_deadline IS NOT NULL AND boom_deadline < ?`)
    .all(ctx.ch.id, Date.now() - boomSlackMs(ctx.s)).map((r) => r.player_id);
  if (!late.length) return;
  tx(() => {
    knockOut(ctx, late);
    resolveBoom(ctx, late);
  });
}

// ניחוש בבום. value: מספר; בבום מילה – הספרות (בדיוק אורך המילה, 1–9). מחזיר status: ok | win | out | closed | invalid
// (+ seq, heat, trend; במילה גם text, marks, percent)
function boomGuess(gameId, playerId, value) {
  if (paused.has(gameId)) return { status: 'closed' };
  const ctx = boomContext(gameId);
  if (!ctx || isMines(ctx.item)) return { status: 'closed' };
  const cp = cpOf(ctx.ch.id, playerId);
  if (!cp || cp.status !== 'active') {
    return { status: cp && cp.eliminated_at === ctx.no ? 'out' : 'closed' };
  }
  // מילה: הספרות → אותיות הלוח; החום = הדמיון למילה
  const w = isWord(ctx.item) ? scoring.wordScore(ctx.item.question.board, typeof value === 'number' ? value : String(value ?? '').trim()) : null;
  if (isWord(ctx.item) && !w) return { status: 'invalid' };
  const v = w ? Number(w.digits) : Number(value);
  if (!Number.isInteger(v) || v < 0 || v > BOOM_MAX) return { status: 'invalid' };
  const target = ctx.ch.boom_target;
  const prev = db.prepare(`SELECT * FROM answers WHERE game_id = ? AND question_id = ? AND player_id = ? AND kind = 'guess'
    ORDER BY seq DESC LIMIT 1`).get(gameId, ctx.item.question_id, playerId);
  const seq = prev ? prev.seq + 1 : 1;
  const heat = w ? w.score : scoring.boomHeat(v, target);
  const hit = w ? w.exact : v === target;
  const now = Date.now();
  return tx(() => {
    db.prepare(`INSERT INTO answers (game_id, question_id, player_id, kind, seq, value, accuracy, points, correct, ms)
      VALUES (?, ?, ?, 'guess', ?, ?, ?, 0, ?, ?)`)
      .run(gameId, ctx.item.question_id, playerId, seq, v, heat, hit ? 1 : 0, now - (ctx.g.q_opened_at || now));
    // דדליין זמני עד שהטלפון יקבל את המשוב (נקודת הקצה של ימות מעדכנת לפי זמן ההשמעה)
    db.prepare('UPDATE chapter_players SET boom_deadline = ? WHERE chapter_id = ? AND player_id = ?')
      .run(now + 2000 + ctx.s.boom_guess_sec * 1000 + BOOM_GRACE_MS, ctx.ch.id, playerId);
    notify(gameId);
    const result = {
      status: hit ? 'win' : 'ok', seq, heat,
      trend: w ? scoring.trend(prev ? prev.accuracy : null, heat) : scoring.boomTrend(prev ? prev.value : null, v, target),
      ...(w ? { kind: 'word', text: w.text, marks: w.marks, percent: w.percent } : {}),
    };
    if (hit) finishBoom(ctx, playerId);
    else resolveBoom(ctx);
    const g = getGame(gameId);
    if (!hit && ['chapter_end', 'boom_end'].includes(g.q_state)) {
      result.status = boomWinnerOf(g, ctx.item, currentChapter(g), ctx.s, ctx.list) === playerId ? 'win' : 'ok';
    }
    result.round = g.q_state === 'boom_end';   // דו־קרב בונוס (הפרק ממשיך) – "ניצחת בבום" ולא "ניצחת בפרק"
    return result;
  });
}

// כמה זמן עוד הטלפונים ממתינים לפני הוראת הבום: בזמן סצנת ההגרלה במסך (רק אם באמת היה ממי להגריל –
// מישהו "לא עלה בהגרלה"; אחרת המסך לא מציג הגרלה). 0 = אפשר להתחיל
const boomHoldMs = (gameId) => Math.max(0, boomShowLeft(gameId) - LEAD_MS);
// כמה זמן עוד נמשכת סצנת ההגרלה במסך (הטלפונים מוכנים LEAD_MS לפני סופה)
function boomShowLeft(gameId) {
  const ctx = boomContext(gameId);
  if (!ctx || isMines(ctx.item) || boomPickOf(ctx.s, ctx.list, ctx.item).mode !== 'draw') return 0;
  const left = (ctx.g.q_opened_at || 0) + pickShowMs(ctx.s) - Date.now();
  if (left <= 0) return 0;
  if (ctx.s.squads) return left;
  const someoneOut = db.prepare(`SELECT 1 FROM chapter_players WHERE chapter_id = ? AND eliminated_at = ? AND eliminated_reason = 'draw' LIMIT 1`)
    .get(ctx.ch.id, ctx.no);
  return someoneOut ? left : 0;
}

// כמה ספרות יש למספר הסודי בבום הנוכחי (לטלפון: ההקשה נשלחת אוטומטית באורך הזה). בום מילה – אורך המילה
// item – שאלת הבום הבאה, גם לפני שנפתחה (אז לפי התשובה שבשאלה)
function boomDigits(gameId, item = null) {
  const ctx = boomContext(gameId);
  if (!ctx && item) return isWord(item) ? wordLen(item.question) : item.question.target == null ? 4 : String(Math.abs(item.question.target)).length;
  if (ctx && isWord(ctx.item)) return wordLen(ctx.item.question);
  const t = ctx ? ctx.ch.boom_target : null;
  return t == null ? 4 : String(Math.abs(t)).length;
}

// הטלפון השמיע לשחקן הוראה/משוב: הדדליין = עכשיו + זמן ההשמעה + שעון הניחוש + חסד
function boomPrompted(gameId, playerId, playbackMs = 0) {
  const ctx = boomContext(gameId);
  if (!ctx || isMines(ctx.item)) return null;
  const deadline = Date.now() + Math.max(0, playbackMs) + ctx.s.boom_guess_sec * 1000 + BOOM_GRACE_MS;
  const r = db.prepare(`UPDATE chapter_players SET boom_deadline = ? WHERE chapter_id = ? AND player_id = ? AND status = 'active'`)
    .run(deadline, ctx.ch.id, playerId);
  if (r.changes) notify(gameId);
  return r.changes ? deadline : null;
}

// ערך ריק (None) מהטלפון בבום = הדחה
function boomTimeout(gameId, playerId) {
  const ctx = boomContext(gameId);
  if (!ctx || isMines(ctx.item)) return { status: 'closed' };
  if (paused.has(gameId)) return { status: 'paused' };   // בזמן הקפאה לא מדיחים
  const cp = cpOf(ctx.ch.id, playerId);
  if (!cp || cp.status !== 'active') return { status: 'closed' };
  // "אין הקשה" שהגיע הרבה לפני שתם זמן הניחוש (תקלה בהשמעה / בקו) – לא מדיחים; הטלפון יקבל שוב את ההקשה
  const early = cp.boom_deadline ? cp.boom_deadline - BOOM_GRACE_MS - ctx.s.boom_guess_sec * 500 - Date.now() : 0;
  if (early > 0) return { status: 'early', remainingMs: cp.boom_deadline - BOOM_GRACE_MS - Date.now() };
  tx(() => {
    knockOut(ctx, [playerId]);
    resolveBoom(ctx, [playerId]);
  });
  return { status: 'out' };
}

// המנחה סוגרת את הבום ידנית: הניחוש הקרוב ביותר, ואם אין – הניקוד הגבוה בפרק
function forceBoomEnd(id) {
  const ctx = boomContext(id);
  if (!ctx) throw new GameError('אין בום פעיל');
  if (isMines(ctx.item)) return finishMines(ctx);   // שדה מוקשים: מי שעדיין בשדה – שורד
  const ids = finalistIds(ctx);
  let winner = closestGuess(id, ctx.item, ctx.ch.boom_target, ids);

  if (winner == null) {
    const scores = chapterScores(id, ctx.list, ctx.ch.number);
    winner = ids.slice().sort((a, b) => (scores.get(b) || 0) - (scores.get(a) || 0) || a - b)[0] ?? null;
  }
  finishBoom(ctx, winner);
}

// ---------- שדה מוקשים (סוג של שאלת בום) ----------
// הלוח והתורות – services/mines.js; המצב נשמר ב-chapters.mines. כאן: בחירת השחקנים (כמו בבום), דדליינים,
// הקשות מהטלפון והסיום. כל חשיפה נשמרת גם כשורה ב-answers (kind = 'pick', seq = מספר החשיפה, digit = המקש,
// value = מספר התשובה במאגר, correct = 1 נכונה / 0 מוקש או לא הקיש בזמן) – ליומן ולדוח.
// בסוף: לכל שורד שורת 'bonus' עם החלק שלו בנקודות (value = כמה תשובות נכונות מצא)

function openMines(g, ch, item, s) {
  const q = item.question;
  const now = Date.now();
  const list = items(g.id);
  const pick = boomPickOf(s, list, item);
  const no = itemNo(list, item);
  tx(() => {
    if (pick.mode === 'draw') drawFinalists(g, ch, list, item, s, pick.d, pick.activesOnly, pick.perTeam, pick.squads);
    else if (pick.mode === 'top') topFinalists(g, ch, list, item, s);
    db.prepare(`DELETE FROM answers WHERE game_id = ? AND question_id = ? AND kind IN ('pick', 'bonus')`).run(g.id, item.question_id);
    const players = cpRows(ch.id).filter((r) => r.status === 'active').map((r) => r.player_id).sort((a, b) => a - b);
    // לפני הלוח המסך עוד מציג את סצנת ההגרלה (אם מישהו לא עלה בה), או את כרטיס הפתיחה (אם לא הוצג כבר לפני השאלה)
    const drawnOut = pick.mode === 'draw' && Boolean(db.prepare(`SELECT 1 FROM chapter_players
      WHERE chapter_id = ? AND eliminated_at = ? AND eliminated_reason = 'draw' LIMIT 1`).get(ch.id, no));
    const cardShown = stepsOf(s, list, item).includes('show');
    const lead = s.squads ? squads.PICK_MS : drawnOut ? pickShowMs(s) : cardShown ? 0 : BOOM_CARD_MS;
    const st = mines.open({
      qid: item.question_id, idx: item.index, cells: q.options, players,
      seed: crypto.randomInt(2 ** 31 - 1), mode: q.turn_mode, sec: q.time_limit_sec, points: q.pool, now, lead,
    });
    saveMines(ch.id, st);
    syncMinesDeadline(g.id, ch.id, st);
    update(g.id, { current_q_index: item.index, q_state: 'boom', q_opened_at: now });
  });
  // נפתח תמיד – גם בלי שחקנים (אז נגמר מיד בלי שורדים). סגירה ידנית: "סגירת הבום והכרעה"
  startBoomTicker(g.id);
}

// הדדליין של מי שבתור (גיבוי בשרת, עד שהטלפון שלו מקבל את ההוראה – minesPrompted). לשאר – אין דדליין
function syncMinesDeadline(gameId, chId, st) {
  db.prepare('UPDATE chapter_players SET boom_deadline = NULL WHERE chapter_id = ?').run(chId);
  if (st.cur == null || st.end_at != null || st.result) return;
  const lead = onlineOf(gameId).has(st.cur) ? MINES_PROMPT_LEAD : 0;
  db.prepare(`UPDATE chapter_players SET boom_deadline = ? WHERE chapter_id = ? AND player_id = ? AND status = 'active'`)
    .run(st.turn_at + lead + st.sec * 1000 + BOOM_GRACE_MS, chId, st.cur);
}

// חשיפה (הקשה / לא הקיש בזמן): שורת pick, הקפאה של מי שעלה על מוקש, והמצב החדש
function minesStep(ctx, pid, now, r, digit) {
  const { g, ch, item } = ctx;
  tx(() => {
    db.prepare(`INSERT INTO answers (game_id, question_id, player_id, kind, seq, digit, value, accuracy, points, correct, ms)
      VALUES (?, ?, ?, 'pick', ?, ?, ?, NULL, 0, ?, ?)`)
      .run(g.id, item.question_id, pid, r.state.log.length, digit ?? null, r.it ?? null, r.status === 'safe' ? 1 : 0,
        Math.max(0, now - (g.q_opened_at || now)));
    if (r.status !== 'safe') {
      db.prepare(`UPDATE chapter_players SET status = 'eliminated', eliminated_at = ?, eliminated_reason = ?, boom_deadline = NULL
        WHERE chapter_id = ? AND player_id = ? AND status = 'active'`).run(ctx.no, r.status === 'out' ? 'timeout' : 'boom', ch.id, pid);
    }
    saveMines(ch.id, r.state);
    syncMinesDeadline(g.id, ch.id, r.state);
  });
  ctx.state = r.state;
  notify(g.id);
}

// הקשה מהטלפון. status: safe | mine | invalid (לא 1–9, או משבצת ריקה) | wait (לא תורו) | out | closed
function minesPress(gameId, playerId, digit) {
  if (paused.has(gameId)) return { status: 'closed' };
  const ctx = boomContext(gameId);
  if (!ctx || !isMines(ctx.item) || !ctx.state) return { status: 'closed' };
  const st = ctx.state;
  if (!st.players.includes(playerId)) return { status: 'closed' };   // לא משתתף בשדה (צופה)
  if (!st.alive.includes(playerId)) return { status: 'out' };        // כבר קפא
  const cp = cpOf(ctx.ch.id, playerId);
  if (!cp || cp.status !== 'active') return { status: 'closed' };
  const now = Date.now();
  if (st.cur !== playerId || st.end_at != null || now < st.turn_at - MINES_EARLY_MS) return { status: 'wait' };
  const d = Number(digit);
  if (!Number.isInteger(d) || d < 1 || d > mines.CELLS) return { status: 'invalid' };
  const r = mines.press(st, playerId, d - 1, now);
  if (r.status === 'invalid') return { status: 'invalid' };
  if (r.status === 'not_turn') return { status: 'wait' };
  minesStep(ctx, playerId, now, r, d);
  const c = st.cells[r.it];
  return { status: r.status, text: c.t, why: c.why };
}

// ערך ריק (None) מהטלפון של מי שבתור = לא הקיש בזמן (קופא). "אין הקשה" מוקדם מדי (תקלה בקו) – לא מקפיאים
function minesTimeout(gameId, playerId) {
  const ctx = boomContext(gameId);
  if (!ctx || !isMines(ctx.item) || !ctx.state) return { status: 'closed' };
  if (paused.has(gameId)) return { status: 'paused' };
  const st = ctx.state;
  const cp = cpOf(ctx.ch.id, playerId);
  if (!cp || cp.status !== 'active' || st.cur !== playerId || st.end_at != null) return { status: 'closed' };
  const early = cp.boom_deadline ? cp.boom_deadline - BOOM_GRACE_MS - st.sec * 500 - Date.now() : 0;
  if (early > 0) return { status: 'early', remainingMs: cp.boom_deadline - BOOM_GRACE_MS - Date.now() };
  const now = Date.now();
  minesStep(ctx, playerId, now, mines.timeout(st, playerId, now), null);
  return { status: 'out' };
}

// הטלפון של מי שבתור השמיע את ההוראה: הדדליין = עכשיו + זמן ההשמעה (כולל ההמתנה עד שהמסך מציג "תורך") + זמן התור + חסד
function minesPrompted(gameId, playerId, playbackMs = 0) {
  const ctx = boomContext(gameId);
  if (!ctx || !isMines(ctx.item) || !ctx.state || ctx.state.cur !== playerId || ctx.state.end_at != null) return null;
  const deadline = Date.now() + Math.max(0, playbackMs) + ctx.state.sec * 1000 + BOOM_GRACE_MS;
  const r = db.prepare(`UPDATE chapter_players SET boom_deadline = ? WHERE chapter_id = ? AND player_id = ? AND status = 'active'`)
    .run(deadline, ctx.ch.id, playerId);
  if (r.changes) notify(gameId);
  return r.changes ? deadline : null;
}

// מה הטלפון של השחקן צריך לעשות עכשיו בשדה המוקשים (null = המשחק לא בשדה מוקשים):
//   turn  – תורו: לבקש הקשה. lead_ms = עוד כמה זמן המסך יציג "תורך" (הטלפון מוכן רגע לפני)
//   next  – תורו מתחיל בעוד wait_ms · play – בשדה ומחכה לתורו · out – קפא בשדה הזה · watch – לא משתתף
function minesPhone(gameId, playerId) {
  const ctx = boomContext(gameId);
  if (!ctx || !isMines(ctx.item) || !ctx.state) return null;
  const st = ctx.state;
  const base = { sec: st.sec, final: isFinalBoom(ctx.list, ctx.item) && chapterElim(ctx.s, ctx.list, ctx.ch.number) };
  if (!st.players.includes(playerId)) return { ...base, role: 'watch' };
  if (!st.alive.includes(playerId)) return { ...base, role: 'out' };
  if (st.cur === playerId && st.end_at == null && !st.result) {
    const now = Date.now();
    const lead = st.turn_at - now;
    if (lead > LEAD_MS) return { ...base, role: 'next', wait_ms: lead - LEAD_MS };
    // turn = מספר התור בלוח (לזיהוי "אותו תור" אחרי הקשה לא תקינה) · left_ms = כמה זמן נשאר לפי הדדליין
    const cp = cpOf(ctx.ch.id, playerId);
    return {
      ...base, role: 'turn', lead_ms: Math.max(0, lead), turn: st.log.length,
      left_ms: cp && cp.boom_deadline ? Math.max(0, cp.boom_deadline - BOOM_GRACE_MS - now) : null,
    };
  }
  return { ...base, role: 'play' };
}

// טיימר השרת: סוף הלוח (אחרי החשיפה האחרונה על המסך), וגיבוי למי שבתור ולא הקיש (טלפון שנעלם בלי לנתק)
function minesTick(ctx) {
  const st = ctx.state;
  if (!st || st.result) return;
  const now = Date.now();
  if (st.end_at != null) {
    if (now >= st.end_at) finishMines(ctx);
    return;
  }
  if (st.cur == null) return;
  const cp = cpOf(ctx.ch.id, st.cur);
  const gone = !cp || cp.status !== 'active';   // יצא מהשדה בדרך אחרת (למשל הוסר מהמשחק)
  if (gone || (cp.boom_deadline != null && cp.boom_deadline < now - MINES_SLACK_MS)) {
    minesStep(ctx, st.cur, now, mines.timeout(st, st.cur, now), null);
  }
}

// סוף השדה: השורדים מתחלקים בנקודות. מכריע פרק עם הדחות – כל השורדים מנצחי הפרק
// (winner_id = מי מהם שצבר הכי הרבה נקודות בפרק; לכולם final_rank = 1). אחרת – דו־קרב בונוס, והפרק ממשיך (boom_end).
// גם כשהמנחה סוגרת באמצע: מי שעדיין בשדה – שורד
function finishMines(ctx) {
  const { g, ch, item, list, s } = ctx;
  const now = Date.now();
  const st = ctx.state ? mines.finish(ctx.state, now) : null;
  const survivors = st ? st.result.survivors : [];
  const share = st ? st.result.share : 0;
  const found = (pid) => (st ? st.log.filter((e) => e.pid === pid && e.ok).length : 0);
  const final = isFinalBoom(list, item) && chapterElim(s, list, ch.number);
  tx(() => {
    if (st) saveMines(ch.id, st);
    db.prepare('UPDATE chapter_players SET boom_deadline = NULL WHERE chapter_id = ?').run(ch.id);
    db.prepare(`DELETE FROM answers WHERE game_id = ? AND question_id = ? AND kind = 'bonus'`).run(g.id, item.question_id);
    const ins = db.prepare(`INSERT INTO answers (game_id, question_id, player_id, kind, seq, value, accuracy, points, correct, ms)
      VALUES (?, ?, ?, 'bonus', 0, ?, 1, ?, 1, ?)`);
    for (const pid of survivors) ins.run(g.id, item.question_id, pid, found(pid), share, Math.max(0, now - (g.q_opened_at || now)));
    if (final) {
      const scores = chapterScores(g.id, list, ch.number);
      const top = survivors.slice()
        .sort((a, b) => (scores.get(b) || 0) - (scores.get(a) || 0) || found(b) - found(a) || a - b)[0] ?? null;
      const rank = db.prepare('UPDATE chapter_players SET final_rank = 1 WHERE chapter_id = ? AND player_id = ?');
      for (const pid of survivors) rank.run(ch.id, pid);
      db.prepare(`UPDATE chapters SET status = 'ended', ended_at = ?, winner_id = ?, winner_bonus = 0 WHERE id = ?`).run(now, top, ch.id);
      update(g.id, { q_state: 'chapter_end' });
    } else {
      recordBoomRound(g, s, item, survivors, share);
      update(g.id, { q_state: 'boom_end' });
    }
  });
  ctx.state = st;
  stopBoomTicker(g.id);
}

// ---------- שאלות קבוצתיות: "אש נגד קרח" (docs/SPEC-teams.md) ----------
// הקבוצות – בטבלת game_teams (גם לרשומים מראש). הסבב החי והתוצאות – games.team_state:
//   { v, rounds: {"<item index>": {qid, kind, team, pid, timeout, heat, value, at, guesses, players, winners}},
//     cur: הסבב (services/teams.js) – נשאר גם אחרי ההכרעה (למסך התוצאה) עד שנפתח סבב אחר / מבוטל, drawn_at, show }
// כל ניחוש נשמר כשורה ב-answers: kind = 'tguess' (seq = מספר הניחוש של השחקן, value = המספר / הספרות כמספר,
// accuracy = החום / הדיוק, correct = פגיעה, points = 0). בסוף: 'team' – נקודות לכל מי שניחש (value = 1 אש / 2 קרח),
// ו-'thit' – בונוס הפגיעה (רק בסבב הישן). נספרים בטבלת הערב (כמו כל answers) ולא בניקוד הפרק (chapterScores).
// ניחוש אחד לשחקן (cur.single – docs/SPEC-modes.md סעיף 6): ניחוש אחד לכל שחקן ברשימה (cur.roster). בסוף כל מי שניחש
// מקבל שורת 'team' עם ציון הקבוצה שלו (ממוצע הנקודות של חבריה; accuracy = הדיוק האישי), והנקודות האישיות נשמרות
// לדוח ב-rounds[index].scores. הסבב נגמר ALL_ANSWERED_MS אחרי שכולם ניחשו, או בסוף הזמן
// drawn_at – מתי התחילה החלוקה האחרונה במסך (אנימציית "כולם במרכז → כל אחד לקבוצה שלו"); split_how – draw (הגרלה) | join | keep;
// drawn_once – במצב "הגרלה אחת לכל המשחק": ההגרלה כבר הייתה
const TEAM_STATE0 = () => ({ v: 1, rounds: {}, cur: null, drawn_at: null, split_how: null, drawn_once: false, show: false });
function teamStateOf(g) {
  const st = parseJson(g && g.team_state, null);
  if (!st) return TEAM_STATE0();
  return { ...TEAM_STATE0(), ...st, rounds: st.rounds && typeof st.rounds === 'object' && !Array.isArray(st.rounds) ? st.rounds : {} };
}
const saveTeamState = (id, st) => db.prepare('UPDATE games SET team_state = ? WHERE id = ?').run(st ? JSON.stringify(st) : null, id);
// הסבב השמור – רק אם הוא של הפריט הזה
const teamCurOf = (ts, item) => (ts && ts.cur && item && ts.cur.qid === item.question_id && ts.cur.idx === item.index ? ts.cur : null);
const otherTeam = (t) => (t === 'fire' ? 'ice' : 'fire');
const teamValue = (t) => (t === 'fire' ? 1 : t === 'ice' ? 2 : null);
// הפריט הקבוצתי האחרון במשחק (אחריו – מסך הניצחון של הקבוצה)
const isLastTeam = (list, item) => isTeam(item) && list.filter(isTeam).pop()?.index === item.index;

const teamMap = (gameId) => new Map(db.prepare('SELECT player_id, team FROM game_teams WHERE game_id = ?').all(gameId)
  .map((r) => [r.player_id, r.team]));
function teamOf(gameId, playerId) {
  const r = db.prepare('SELECT team FROM game_teams WHERE game_id = ? AND player_id = ?').get(gameId, playerId);
  return r ? r.team : null;
}
// יש במשחק פריט קבוצתי (אופן team, או סוג ישן team_number / team_word שלא נקבע לו אופן אחר)
const hasTeamItems = (gameId) => Boolean(db.prepare(`SELECT 1 FROM game_questions gq JOIN questions q ON q.id = gq.question_id
  WHERE gq.game_id = ? AND (gq.mode = 'team' OR (gq.mode IS NULL AND q.type IN ('team_number', 'team_word'))) LIMIT 1`).get(gameId));
// משחק עם קבוצות: ההגדרה דולקת, או שיש בו פריט קבוצתי (משחק ישן)
const teamsOn = (g) => Boolean(g && (settingsOf(g).teams || hasTeamItems(g.id)));

// קבוצה לשחקן (null = בלי קבוצה / "ממתין לשיבוץ"). by: auto | host | draw
function setTeam(gameId, playerId, team, by, at = Date.now()) {
  if (team == null) return db.prepare('DELETE FROM game_teams WHERE game_id = ? AND player_id = ?').run(gameId, playerId);
  return db.prepare(`INSERT INTO game_teams (game_id, player_id, team, set_by, set_at) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT (game_id, player_id) DO UPDATE SET team = excluded.team, set_by = excluded.set_by, set_at = excluded.set_at`)
    .run(gameId, playerId, team, by, at);
}

// הקבוצה הקטנה יותר מבין מי שבמשחק (שוויון – אש)
function smallerTeam(gameId) {
  const n = { fire: 0, ice: 0 };
  for (const r of db.prepare(`SELECT t.team, COUNT(*) AS n FROM game_teams t
      JOIN game_players gp ON gp.game_id = t.game_id AND gp.player_id = t.player_id
      WHERE t.game_id = ? GROUP BY t.team`).all(gameId)) if (r.team in n) n[r.team] = r.n;
  return n.ice < n.fire ? 'ice' : 'fire';
}

// כל מי שבמשחק ועוד אין לו קבוצה – לקבוצה הקטנה יותר, לפי סדר ההצטרפות (כדי שאף אחד לא יישאר בחוץ)
function placeUnassigned(gameId) {
  const rows = db.prepare(`SELECT gp.player_id FROM game_players gp WHERE gp.game_id = ?
    AND NOT EXISTS (SELECT 1 FROM game_teams t WHERE t.game_id = gp.game_id AND t.player_id = gp.player_id)
    ORDER BY gp.joined_at, gp.rowid`).all(gameId);
  for (const r of rows) setTeam(gameId, r.player_id, smallerTeam(gameId), 'auto');
  return rows.length;
}

// חלוקה שווה לפי הסדר: לסירוגין, מתחילים ב-first
function splitEven(gameId, ids, first, by, at) {
  ids.forEach((pid, i) => setTeam(gameId, pid, i % 2 ? otherTeam(first) : first, by, at));
}
const cryptoShuffle = (arr) => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};

// המשתתפים בסבב לפי team_who: all – כל מי שבמשחק (גם מי שהודח בפרק); active – רק מי שעדיין פעיל בפרק
function teamPlayers(g, ch, s) {
  if (s.team_who === 'active' && ch) return cpRows(ch.id).filter((r) => r.status === 'active').map((r) => r.player_id).sort((a, b) => a - b);
  return db.prepare('SELECT player_id FROM game_players WHERE game_id = ? ORDER BY player_id').all(g.id).map((r) => r.player_id);
}

// כניסה למסך הקבוצות: מי שעוד בלי קבוצה – משובץ. במצב "גורל" – הגרלה מחדש של קבוצות שוות (בין המשתתפים בסבב);
// במצב "הגרלה אחת" – רק בפעם הראשונה במשחק. בכל מקרה המסך מציג את החלוקה מחדש (drawn_at)
function prepareTeams(g, ch, s) {
  placeUnassigned(g.id);
  const now = Date.now();
  const ts = teamStateOf(getGame(g.id));
  const draw = s.team_mode === 'draw' || (s.team_mode === 'draw_once' && !ts.drawn_once);
  if (draw) {
    splitEven(g.id, cryptoShuffle(teamPlayers(g, ch, s)), crypto.randomInt(2) ? 'fire' : 'ice', 'draw', now);
    ts.drawn_once = true;
  }
  ts.drawn_at = now;
  ts.split_how = draw ? 'draw' : 'keep';
  saveTeamState(g.id, ts);
}

// ביטול סבבים (חזרה אחורה / מעבר): התוצאות של הפריטים שעליהם pred(index) נכון, והסבב השמור אם הוא אחד מהם
function dropTeamRounds(id, pred) {
  const g = getGame(id);
  if (!g || !g.team_state) return;
  const ts = teamStateOf(g);
  let changed = false;
  for (const k of Object.keys(ts.rounds)) if (pred(Number(k))) { delete ts.rounds[k]; changed = true; }
  if (ts.cur && pred(ts.cur.idx)) { ts.cur = null; changed = true; }
  if (changed) saveTeamState(id, ts);
}

// פתיחת הסבב (שלב team): כולם משובצים, המשתתפים (roster: שחקן → קבוצה) נקבעים, והטיימר בשרת מתחיל.
// ניחוש אחד לשחקן; במילה – אותו לוח כמו בשאר המשחק (seedKey = "<משחק>:<שאלה>")
function openTeam(g, ch, item, s) {
  const q = item.question;
  const now = Date.now();
  tx(() => {
    placeUnassigned(g.id);
    db.prepare(`DELETE FROM answers WHERE game_id = ? AND question_id = ? AND kind IN ('tguess', 'team', 'thit')`).run(g.id, item.question_id);
    const ts = teamStateOf(getGame(g.id));
    delete ts.rounds[item.index];
    ts.show = false;   // מסך הקבוצות שהמנחה הציגה – נסגר כשהסבב מתחיל
    const tmap = teamMap(g.id);
    const ids = teamPlayers(g, ch, s).filter((pid) => tmap.get(pid));
    ts.cur = teams.open({
      kind: q.type === 'team_word' ? 'word' : 'number', qid: item.question_id, idx: item.index,
      seed: crypto.randomInt(2 ** 31 - 1), now, sec: q.time_limit_sec, players: ids,
      answer: q.answer_value, word: q.word, decoys: q.decoys, code: q.code,
      single: true, roster: Object.fromEntries(ids.map((pid) => [pid, tmap.get(pid)])),
      scale: q.scale, tolerance: q.tolerance, exact_bonus: s.exact_bonus, seedKey: `${g.id}:${item.question_id}`,
    });
    saveTeamState(g.id, ts);
    update(g.id, { current_q_index: item.index, q_state: 'team', q_opened_at: now });
  });
  startTeamTicker(g.id);
}

// הסבב החי: { g, ts, cur } או null (המשחק לא בשלב team / הסבב כבר הוכרע)
function teamContext(gameId) {
  const g = getGame(gameId);
  if (!g || g.status !== 'live' || g.q_state !== 'team') return null;
  const ts = teamStateOf(g);
  const cur = ts.cur;
  if (!cur || cur.result || cur.idx !== g.current_q_index) return null;
  return { g, ts, cur };
}

function startTeamTicker(id) {
  stopBoomTicker(id);   // אותה מפה כמו הבום – כל מה שעוצר את טיימר הבום (הקפאה, סיום, מעבר) עוצר גם אותו
  boomTickers.set(id, setInterval(() => {
    try { teamTick(id); } catch (err) { console.error('team tick', err); stopBoomTicker(id); }
  }, BOOM_TICK_MS));
}

// ניחוש אחד לשחקן: כולם ניחשו (כל מי שברשימה, או כל מי שברשימה ומחובר בטלפון) – הרגע של הניחוש האחרון, אחרת null
function teamAllInAt(gameId, cur) {
  if (!cur.single) return null;
  const ids = Object.keys(cur.roster || {});
  const online = onlineOf(gameId);
  const waiting = ids.filter((pid) => online.has(Number(pid)));
  const done = teams.allIn(cur) || (waiting.length > 0 && waiting.every((pid) => cur.last[pid]));
  if (!done) return null;
  return Math.max(0, ...Object.values(cur.last).map((l) => l.at || 0));
}

// טיימר השרת: העלמת אותיות (מילה), סוף הזמן (עם זמן חסד לעיכוב של ימות), ובניחוש אחד – רגע אחרי שכולם ניחשו
function teamTick(id) {
  const ctx = teamContext(id);
  if (!ctx) return stopBoomTicker(id);
  if (paused.has(id)) return;
  const allAt = teamAllInAt(id, ctx.cur);
  if (allAt != null && Date.now() >= allAt + ALL_ANSWERED_MS) {
    allDone.set(id, stageKey({ ...ctx.g, q_state: 'team_end' }));   // במסך: "כולם ענו"
    return finishTeam(ctx, teams.finish(ctx.cur, Date.now()));
  }
  const r = teams.tick(ctx.cur, Date.now(), GRACE_MS);
  if (r.state === ctx.cur) return;
  if (r.ended) return finishTeam(ctx, r.state);
  ctx.ts.cur = r.state;
  saveTeamState(id, ctx.ts);
  notify(id);
}

// ההכרעה (state.result כבר נקבע – פגיעה / נגמר הזמן / המנחה סיימה): נקודות לכל מי שניחש בקבוצה המנצחת,
// בונוס למי שפגע, תוצאת הסבב ב-rounds, ומעבר ל-team_end
function finishTeam(ctx, state) {
  if (state.single) return finishTeamSingle(ctx, state);
  const { g, ts } = ctx;
  const st = state;
  const res = st.result;
  const tmap = teamMap(g.id);
  const winners = res.team ? Object.entries(st.last).filter(([, l]) => l.team === res.team).map(([pid]) => Number(pid)) : [];
  const hit = res.pid != null && !res.timeout;
  const per = (fn) => ({ fire: fn('fire'), ice: fn('ice') });
  tx(() => {
    db.prepare(`DELETE FROM answers WHERE game_id = ? AND question_id = ? AND kind IN ('team', 'thit')`).run(g.id, st.qid);
    const ms = Math.max(0, res.at - st.start_at);
    const ins = db.prepare(`INSERT INTO answers (game_id, question_id, player_id, kind, seq, value, accuracy, points, correct, ms)
      VALUES (?, ?, ?, ?, 0, ?, ?, ?, ?, ?)`);
    for (const pid of winners) ins.run(g.id, st.qid, pid, 'team', teamValue(res.team), st.last[pid].heat, st.points, hit && pid === res.pid ? 1 : 0, ms);
    if (hit) ins.run(g.id, st.qid, res.pid, 'thit', st.last[res.pid].v, 1, st.bonus, 1, ms);
    st.result = { ...res, points: res.team ? st.points : 0, bonus: hit ? st.bonus : 0 };
    st.next_burn_at = null;
    ts.cur = st;
    ts.rounds[st.idx] = {
      qid: st.qid, kind: st.kind, team: res.team, pid: res.pid, timeout: res.timeout, heat: res.heat, value: res.value, at: res.at,
      guesses: per((t) => Object.values(st.last).filter((l) => l.team === t).reduce((a, l) => a + l.n, 0)),
      players: per((t) => st.players.filter((pid) => (st.last[pid]?.team ?? tmap.get(pid)) === t).length),
      winners: winners.length,
    };
    saveTeamState(g.id, ts);
    update(g.id, { q_state: 'team_end' });
  });
  stopBoomTicker(g.id);
}

// ניחוש אחד לשחקן: כל מי שניחש מקבל את ציון הקבוצה שלו (הממוצע) בטבלת הערב; הדיוק והנקודות האישיות – לדוח
function finishTeamSingle(ctx, st) {
  const { g, ts } = ctx;
  const res = st.result;
  const avgOf = (t) => (res.teams && res.teams[t] ? res.teams[t].avg || 0 : 0);
  const guessed = Object.entries(st.last).map(([pid, l]) => [Number(pid), l]);
  tx(() => {
    db.prepare(`DELETE FROM answers WHERE game_id = ? AND question_id = ? AND kind IN ('team', 'thit')`).run(g.id, st.qid);
    const ins = db.prepare(`INSERT INTO answers (game_id, question_id, player_id, kind, seq, value, accuracy, points, correct, ms)
      VALUES (?, ?, ?, 'team', 0, ?, ?, ?, ?, ?)`);
    for (const [pid, l] of guessed) {
      ins.run(g.id, st.qid, pid, teamValue(l.team), l.heat ?? 0, avgOf(l.team), l.exact ? 1 : 0, Math.max(0, (l.at || st.start_at) - st.start_at));
    }
    ts.cur = st;
    const per = (fn) => ({ fire: fn('fire'), ice: fn('ice') });
    ts.rounds[st.idx] = {
      qid: st.qid, kind: st.kind, single: true, team: res.team ?? null, pid: null, timeout: Boolean(res.timeout),
      heat: res.heat ?? 0, value: '', at: res.at,
      avg: per(avgOf),
      guesses: per((t) => (res.teams && res.teams[t] ? res.teams[t].guessed : 0)),
      players: per((t) => (res.teams && res.teams[t] ? res.teams[t].size : 0)),
      winners: res.team ? guessed.filter(([, l]) => l.team === res.team).length : 0,
      // לדוח: לכל מי שניחש – הקבוצה, הדיוק, הנקודות האישיות והניחוש
      scores: Object.fromEntries(guessed.map(([pid, l]) => [pid, { team: l.team, acc: l.heat ?? 0, pts: l.pts ?? 0, text: l.text ?? '', exact: Boolean(l.exact) }])),
    };
    saveTeamState(g.id, ts);
    update(g.id, { q_state: 'team_end' });
  });
  stopBoomTicker(g.id);
}

// המנחה: "סיום הסבב והכרעה" – הניחוש הכי קרוב מנצח (בניחוש אחד – לפי הממוצעים)

function forceTeamEnd(id) {
  const ctx = teamContext(id);
  if (!ctx) throw new GameError('אין סבב קבוצתי פעיל');
  finishTeam(ctx, teams.finish(ctx.cur, Date.now()));
}

// המצטרף למשחק שיש בו שאלות קבוצתיות: קבוצה (במסך הקבוצות / בסבב – תמיד הקטנה; אחרת – לפי אופן החלוקה),
// ובסבב חי – משתתף מיד. isNew – הצטרף עכשיו (ולא התקשר שוב)
function joinTeam(g, playerId, isNew) {
  let changed = false;
  const live = g.status === 'live' && ['teams', 'team'].includes(g.q_state);
  if (!teamOf(g.id, playerId) && (live || settingsOf(g).team_mode !== 'manual')) {
    setTeam(g.id, playerId, smallerTeam(g.id), 'auto');
    changed = true;
  }
  const ctx = live && g.q_state === 'team' ? teamContext(g.id) : null;
  if (ctx && !ctx.cur.players.includes(playerId)) {
    const s = settingsOf(g);
    const ch = currentChapter(g);
    const cp = ch ? cpOf(ch.id, playerId) : null;
    const team = teamOf(g.id, playerId);
    if (team && (s.team_who !== 'active' || isNew || (cp && cp.status === 'active'))) {
      ctx.ts.cur = { ...ctx.cur, players: [...ctx.cur.players, playerId] };
      if (ctx.cur.single) ctx.ts.cur.roster = { ...ctx.cur.roster, [playerId]: team };   // נספר בגודל הקבוצה

      saveTeamState(g.id, ctx.ts);
      changed = true;
    }
  }
  return changed;
}

// ----- פעולות המנחה (routes/games.js) -----
const mustNoRound = (g) => {
  if (g.status === 'live' && g.q_state === 'team') throw new GameError('אי אפשר לשנות קבוצות בזמן סבב פעיל – אפשר לפניו או אחריו');
};
// השחקנים של המשחק: מי שהצטרף, לפי סדר ההצטרפות, ואחריהם מי שנרשם מראש ועוד לא התקשר
const rosterIds = (gameId) => db.prepare(`SELECT player_id FROM (
    SELECT gp.player_id, 0 AS k, gp.joined_at AS t, gp.rowid AS r FROM game_players gp WHERE gp.game_id = $g
    UNION ALL
    SELECT i.player_id, 1 AS k, i.created_at AS t, i.rowid AS r FROM game_invites i WHERE i.game_id = $g
      AND NOT EXISTS (SELECT 1 FROM game_players WHERE game_id = $g AND player_id = i.player_id))
  ORDER BY k, t, r`).all({ g: gameId }).map((r) => r.player_id);

// העברת שחקנים לקבוצה (team: fire | ice | null = בלי קבוצה). גם רשומים מראש. לא בזמן סבב
function teamsMove(id, playerIds, team) {
  const g = mustGame(id);
  mustNoRound(g);
  if (team !== null && !teams.TEAMS.includes(team)) throw new GameError('הקבוצה חייבת להיות fire (אש), ice (קרח) או null (בלי קבוצה)');
  const inGame = new Set(rosterIds(id));
  const ids = [...new Set((Array.isArray(playerIds) ? playerIds : []).map(Number))].filter((pid) => inGame.has(pid));
  if (!ids.length) throw new GameError('לא נבחרו שחקנים מהמשחק');
  tx(() => { for (const pid of ids) setTeam(id, pid, team, 'host'); });
  notify(id);
  return { moved: ids.length };
}

// חלוקה מחדש של כל השחקנים (גם רשומים מראש): random – הגרלה שווה · join – לסירוגין לפי סדר ההצטרפות. לא בזמן סבב
function teamsShuffle(id, how = 'random') {
  const g = mustGame(id);
  mustNoRound(g);
  if (!['random', 'join'].includes(how)) throw new GameError('אופן החלוקה חייב להיות random (הגרלה) או join (לפי סדר ההצטרפות)');
  const ids = rosterIds(id);
  if (!ids.length) throw new GameError('אין עדיין שחקנים במשחק');
  const now = Date.now();
  tx(() => {
    if (how === 'join') {
      splitEven(id, ids, 'fire', 'auto', now);
      const ts = teamStateOf(getGame(id));
      ts.drawn_at = now;
      ts.split_how = 'join';
      saveTeamState(id, ts);
    } else {
      // קודם מי שהצטרף (שוויון ביניהם), אחריהם הרשומים מראש – ממשיכים לסירוגין כך שגם הסך שווה
      const joined = new Set(db.prepare('SELECT player_id FROM game_players WHERE game_id = ?').all(id).map((r) => r.player_id));
      const order = [...cryptoShuffle(ids.filter((pid) => joined.has(pid))), ...cryptoShuffle(ids.filter((pid) => !joined.has(pid)))];
      splitEven(id, order, crypto.randomInt(2) ? 'fire' : 'ice', 'draw', now);
      const ts = teamStateOf(getGame(id));
      ts.drawn_at = now;
      ts.split_how = 'draw';
      ts.drawn_once = true;   // "הגרלה אחת לכל המשחק": המנחה כבר הגרילה – לא מגרילים שוב במסך הקבוצות
      saveTeamState(id, ts);
    }
  });
  notify(id);
  return { players: ids.length };
}

// מסך הקבוצות במסך ההקרנה (מעל מה שמוצג)
function teamsShow(id, show) {
  const g = mustGame(id);
  const ts = teamStateOf(g);
  if (show && !ts.show) { ts.drawn_at = Date.now(); ts.split_how = 'keep'; }   // המסך מציג את החלוקה (כולם במרכז → לקבוצות)
  ts.show = Boolean(show);
  saveTeamState(id, ts);
  notify(id);
}

// אופן החלוקה (mode: auto | manual | draw) ומי משחק (who: all | active) – בהגדרות המשחק
function teamsMode(id, { mode, who } = {}) {
  const g = mustGame(id);
  const cur = parseJson(g.settings, {});
  if (mode !== undefined && mode !== null) {
    if (!TEAM_MODES.includes(mode)) throw new GameError('אופן החלוקה חייב להיות auto, manual, draw או draw_once');
    cur.team_mode = mode;
  }
  if (who !== undefined && who !== null) {
    if (!TEAM_WHO.includes(who)) throw new GameError('מי משחק – all (כולם) או active (רק הפעילים בפרק)');
    cur.team_who = who;
  }
  db.prepare('UPDATE games SET settings = ?, touched_at = il_now() WHERE id = ?').run(JSON.stringify(cur), id);
  notify(id);
  queuePlan(id);
}

// הארכת הסבב החי (5–300 שניות)
function teamExtend(id, sec = 30) {
  const n = Number(sec ?? 30);
  if (!Number.isInteger(n) || n < TEAM_EXTEND_MIN || n > TEAM_EXTEND_MAX) {
    throw new GameError(`ההארכה חייבת להיות בין ${TEAM_EXTEND_MIN} ל-${TEAM_EXTEND_MAX} שניות`);
  }
  const ctx = teamContext(id);
  if (!ctx) throw new GameError('אין סבב קבוצתי פעיל');
  ctx.ts.cur = teams.extend(ctx.cur, n);
  saveTeamState(id, ctx.ts);
  notify(id);
}

// שיבוץ מלוח המנחה בזמן הוספת שחקנים (services/roster.js): team = fire | ice; אחר (auto) – לפי אופן החלוקה בהצטרפות.
// בזמן סבב – לא משנים קבוצה קיימת. מחזיר false אם לא שובץ
function setTeamFor(gameId, playerId, team) {
  if (!teams.TEAMS.includes(team)) return false;
  const g = getGame(gameId);
  if (!g || (g.status === 'live' && g.q_state === 'team' && teamOf(gameId, playerId))) return false;
  setTeam(gameId, playerId, team, 'host');
  return true;
}

// ----- תמונת מצב (snapshot) -----
// הקבוצות ותוצאת הסבבים. waiting – רק במנחה: רשומים מראש שעוד לא התקשרו, עם השיבוץ המוקדם שלהם
// סיכום הקבוצות: score = כמה סבבים כל קבוצה לקחה; points = סכום הנקודות (בכל סבב – ממוצע הקבוצה; בום / שדה מוקשים
// בפרק קבוצתי – בונוס הבום לקבוצה של המנצח). המנצחת = יותר נקודות (שוויון – יותר סבבים); rounds_lead – מי לקחה יותר סבבים
function teamTotals(rounds, s) {
  const lead = (o) => (o.fire > o.ice ? 'fire' : o.ice > o.fire ? 'ice' : null);
  const score = { fire: rounds.filter((r) => r.team === 'fire').length, ice: rounds.filter((r) => r.team === 'ice').length };
  const points = { fire: 0, ice: 0 };
  for (const r of rounds) {
    if (r.zeroed) continue;   // הנקודות אופסו (resetPoints); הניצחון בסבב נשאר
    if (r.avg) { points.fire += Number(r.avg.fire) || 0; points.ice += Number(r.avg.ice) || 0; }
    else if ((r.kind === 'boom' || r.kind === 'mines') && r.team in points) points[r.team] += Number(s.boom_bonus) || 0;
  }
  return { score, points, winner: lead(points) || lead(score), rounds_lead: lead(score) };
}

function teamsSnap(g, list, rows, tmap, ts, s, host) {
  const counts = { fire: 0, ice: 0, none: 0 };
  for (const r of rows) counts[tmap.get(r.id) || 'none'] += 1;
  const rounds = Object.entries(ts.rounds).map(([k, r]) => ({
    index: Number(k), question_id: r.qid, type: list[Number(k)]?.question.type ?? null,
    team: r.team ?? null, pid: r.pid ?? null, timeout: Boolean(r.timeout),
    single: Boolean(r.single), avg: r.avg ?? null, kind: r.kind ?? null, zeroed: Boolean(r.zeroed),   // ניחוש אחד: ממוצע הנקודות של כל קבוצה
  })).sort((a, b) => a.index - b.index);
  const out = {
    mode: s.team_mode, who: s.team_who, counts,
    ...teamTotals(rounds, s),   // score (סבבים), points (נקודות), winner (לפי הנקודות), rounds_lead
    rounds,
    total: list.filter((i) => teamScored(s, i)).length,   // כל הסבבים: פריטים קבוצתיים + כל פריט בפרק קבוצתי
    played: rounds.length,
    show: Boolean(ts.show),
    drawn_at: ts.drawn_at ?? null,
    split_how: ts.split_how ?? (ts.drawn_at ? 'draw' : null),   // draw – הגרלה · join – לפי סדר ההצטרפות · keep – הצגת הקבוצות הקיימות
    drawn_once: Boolean(ts.drawn_once),
  };
  if (host) {
    out.waiting = db.prepare(`SELECT p.* FROM game_invites i JOIN players p ON p.id = i.player_id
      WHERE i.game_id = $g AND NOT EXISTS (SELECT 1 FROM game_players WHERE game_id = $g AND player_id = p.id)
      `).all({ g: g.id }).map((p) => seenBy(g.owner_id, p)).sort(byName).map((p) => ({ id: p.id, name: p.name, avatar: avatarOf(p), team: tmap.get(p.id) || null }));
  }
  return out;
}

// משחק משולב (יש בו גם פריטים אישיים): במסך הקבוצה של כל שחקן נחשפת רק בחלק הקבוצתי – מסך הקבוצות של הפרק
// (או של הפריט הקבוצתי) הוא ההפתעה; לפניו (בלובי, בפרקים האישיים, במסך ההסבר שלפניו) – בלי סימן אש / קרח.
// במשחק שכולו קבוצתי, או כשהמנחה מציגה את הקבוצות (ts.show) – תמיד גלוי
function teamsVisible(s, list, item, stage, ts) {
  if (ts && ts.show) return true;
  if (list.every((i) => teamScored(s, i))) return true;
  if (!teamScored(s, item)) return false;
  if (teamsStageOf(s, list, item) && (STEP_RANK[stage] ?? Infinity) < STEP_RANK.teams) return false;
  return true;
}

// הפריט הקבוצתי הנוכחי (בכל שלב שלו). במסך: התשובה, המילה, מיקום האותיות והניחושים עצמם – רק אחרי ההכרעה.
// ניחוש אחד לשחקן (single): בזמן הסבב המסך רואה רק מי ניחש (answered / sizes) – בלי חום ובלי טקסט;
// בסיום – לכל שחקן heat (= הדיוק), pts, text (+ marks במילה), ו-result.teams (ממוצע, גודל, כמה ניחשו)
function teamSnap(list, item, ts, host) {
  const q = item.question;
  const cur = teamCurOf(ts, item);
  const word = q.type === 'team_word';
  const done = Boolean(cur && cur.result);
  const open = host || done;
  const single = cur ? Boolean(cur.single) : true;
  const val = (text) => (open ? { value: text } : {});
  const out = {
    kind: word ? 'word' : 'number',
    single,
    question_id: item.question_id,
    index: item.index,
    sec: cur ? cur.sec : q.time_limit_sec,
    points: cur && !single ? cur.points : null,   // סבב ישן: נקודות קבוצה ובונוס פגיעה קבועים
    bonus: cur && !single ? cur.bonus : null,
    final: isLastTeam(list, item),
    start_at: cur ? cur.start_at : null,
    end_at: cur ? cur.end_at : null,
  };
  if (word) {
    const board = q.board || null;
    Object.assign(out, {
      length: cur ? cur.ans.length : wordLen(q),
      tiles: cur ? cur.tiles : null,
      latin: board ? Boolean(board.latin) : false,
      burn_sec: cur ? cur.burn_sec || 0 : 0,
      removed: cur ? cur.removed || {} : {},
      next_burn_at: cur && !done ? cur.next_burn_at ?? null : null,
      word: open ? (cur ? cur.word : board ? board.word : q.word) : null,
      ans: open && cur ? cur.ans : null,
      // קוד התשובה הקבוע של השאלה (אם יש) – רק למנחה, כדי לראות מה מקישים גם לפני שהסבב נפתח
      code: host && q.code ? q.code : null,
    });
  } else {
    const answer = cur ? cur.answer : q.answer_value;
    Object.assign(out, {
      digits: cur ? cur.digits : String(Math.abs(Math.trunc(Number(answer) || 0))).length,
      range: q.range_min != null && q.range_max != null ? { min: q.range_min, max: q.range_max } : null,
      unit: q.unit || '',
      answer: open ? answer : null,
    });
  }
  const best = (b) => (b ? { heat: b.heat, pid: b.pid, at: b.at, ...val(b.text) } : null);
  // ניחוש אחד, במסך בזמן הסבב: מי ניחש ומתי – בלי חום / טקסט
  const hide = single && !open;
  const lastOf = (l) => (hide ? { team: l.team, at: l.at, n: l.n } : {
    heat: l.heat, trend: l.trend ?? null, exact: l.exact, at: l.at, team: l.team, n: l.n, ...val(l.text),
    ...(single ? { pts: l.pts ?? 0, text: l.text ?? '' } : {}),
    ...(single && l.marks ? { marks: l.marks } : {}),
  });
  Object.assign(out, {
    players: cur ? cur.players : [],
    last: cur ? Object.fromEntries(Object.entries(cur.last).map(([pid, l]) => [pid, lastOf(l)])) : {},
    log: cur ? cur.log.map((e) => (hide ? { pid: e.pid, team: e.team, seq: e.seq, at: e.at }
      : { pid: e.pid, team: e.team, heat: e.heat, trend: e.trend, exact: e.exact, seq: e.seq, at: e.at, ...val(e.text) })) : [],
    guesses: cur ? cur.guesses : 0,
    guessed: cur ? Object.keys(cur.last).length : 0,
    best: hide ? { fire: null, ice: null } : { fire: best(cur && cur.best.fire), ice: best(cur && cur.best.ice) },
    result: done ? { ...cur.result } : null,
  });
  if (single) {
    const roster = cur ? cur.roster || {} : {};
    const per = (fn) => ({ fire: fn('fire'), ice: fn('ice') });
    out.sizes = per((t) => Object.values(roster).filter((x) => x === t).length);
    out.answered = per((t) => Object.values(cur ? cur.last : {}).filter((l) => l.team === t).length);
    out.roster = cur ? roster : {};
  }
  return out;
}

// ----- הטלפון (routes/yemot.js) -----
// מה הטלפון של השחקן צריך לעשות עכשיו: null – המשחק לא בסבב קבוצתי חי (כולל לפני שלב team ואחרי ההכרעה);
// אחרת { role: play | watch, team, kind: number | word, digits (number: מספר הספרות של התשובה), length (word: אורך המילה),
//   left_ms, question_id, round (מספר הפריט), paused, guesses (כמה ניחושים השחקן כבר שלח),
//   single (ניחוש אחד לשחקן), done (single: כבר ניחש – אין עוד מה להקיש) }
function teamPhone(gameId, playerId) {
  playerId = Number(playerId);
  const ctx = teamContext(gameId);
  if (!ctx) return null;
  const { cur } = ctx;
  const p = paused.get(gameId);
  const team = cur.single ? cur.roster?.[playerId] || teamOf(gameId, playerId) : teamOf(gameId, playerId);
  return {
    role: team && cur.players.includes(playerId) ? 'play' : 'watch',
    team,
    single: Boolean(cur.single),
    done: Boolean(cur.single && cur.last[playerId]),
    kind: cur.kind,
    digits: cur.kind === 'number' ? cur.digits : null,
    length: cur.kind === 'word' ? cur.ans.length : null,
    left_ms: Math.max(0, cur.end_at - (p ? p.at : Date.now())),
    question_id: cur.qid,
    round: cur.idx,
    paused: Boolean(p),
    guesses: cur.last[playerId]?.n || 0,
  };
}

// ניחוש מהטלפון. digits: number – מספר שלם 0..999999999; word – בדיוק אורך המילה ספרות 1–9 (אריח לכל אות).
// מחזיר { status, heat, trend, exact, band, trend_word, team, seq }:
//   ok – נקלט · win – פגיעה (הסבב הוכרע לקבוצה של השחקן) · invalid – הקשה לא תקינה (לא נקלט, אפשר לנסות שוב)
//   duplicate – ניחוש אחד לשחקן, וכבר ניחש (שום דבר לא משתנה)
//   closed – אין סבב חי (לפני / אחרי / מוקפא / נגמר הזמן) · watch – לא משתתף בסבב
// הכול סינכרוני בטרנזקציה אחת (קריאת המצב, הבדיקה והשמירה) – שתי בקשות במקביל / טלפון שהתחבר מחדש לא ינחשו פעמיים
// band – מילת החום של הקבוצה של השחקן (bandWord), trend_word – "התחממת" / "התקררת" / "אותו דבר" לפי הקבוצה
function teamGuess(gameId, playerId, digits) {
  playerId = Number(playerId);
  if (paused.has(gameId)) return { status: 'closed' };
  return tx(() => {
    const ctx = teamContext(gameId);
    if (!ctx) return { status: 'closed' };
    const { cur } = ctx;
    // ניחוש אחד: רק מי שברשימת הסבב, בקבוצה שלו ברשימה
    const team = cur.single ? cur.roster?.[playerId] || null : teamOf(gameId, playerId);
    if (!team || !cur.players.includes(playerId)) return { status: 'watch', team: team || teamOf(gameId, playerId) };
    const now = Date.now();
    if (now > cur.end_at + GRACE_MS) return { status: 'closed', team };
    if (cur.single && cur.last[playerId]) return { status: 'duplicate', team };
    const p = teams.parseGuess(cur, digits);
    if (!p) return { status: 'invalid', team };
    const r = teams.guess(cur, { pid: playerId, team, g: p.g, now });
    if (r.dup) return { status: 'duplicate', team };
    const ins = db.prepare(`INSERT ${cur.single ? 'OR IGNORE' : 'OR REPLACE'} INTO answers
        (game_id, question_id, player_id, kind, seq, value, accuracy, points, correct, ms)
      VALUES (?, ?, ?, 'tguess', ?, ?, ?, 0, ?, ?)`)
      .run(gameId, cur.qid, playerId, r.seq, p.v, r.heat, r.exact ? 1 : 0, Math.max(0, now - cur.start_at));
    if (cur.single && !ins.changes) return { status: 'duplicate', team };
    if (r.exact && !cur.single) finishTeam(ctx, r.state);   // ניחוש אחד: אין סיום מוקדם בפגיעה
    else {
      ctx.ts.cur = r.state;
      saveTeamState(gameId, ctx.ts);
    }
    notify(gameId);
    const out = {
      status: r.exact && !cur.single ? 'win' : 'ok', heat: r.heat, trend: r.trend, exact: r.exact,
      band: teams.bandWord(team, r.heat), trend_word: teams.trendWord(team, r.trend), team, seq: r.seq,
    };
    if (cur.single) Object.assign(out, { single: true, pts: r.pts, text: r.text, ...(r.marks ? { marks: r.marks } : {}) });
    return out;
  });
}

// תוצאת הסבב לטלפון – אחרי ההכרעה, כל עוד הפריט הנוכחי הוא הפריט הקבוצתי (team_end, או סוף הפרק מיד אחריו). אחרת null.
// { team: הקבוצה המנצחת (null = אין), mine: הקבוצה שלי, points: נקודות הקבוצה שקיבלתי, bonus: בונוס הפגיעה שקיבלתי,
//   timeout, hitter (מי פגע / הכי קרוב), question_id, round }
function teamResult(gameId, playerId) {
  playerId = Number(playerId);
  const g = getGame(gameId);
  if (!g || g.status !== 'live' || !['team_end', 'chapter_end'].includes(g.q_state)) return null;
  const cur = teamStateOf(g).cur;
  if (!cur || !cur.result || cur.idx !== g.current_q_index) return null;
  const rows = db.prepare(`SELECT kind, points FROM answers WHERE game_id = ? AND question_id = ? AND player_id = ? AND kind IN ('team', 'thit')`)
    .all(gameId, cur.qid, playerId);
  const sum = (kind) => rows.filter((r) => r.kind === kind).reduce((a, r) => a + (r.points || 0), 0);
  return {
    team: cur.result.team, mine: cur.last[playerId]?.team ?? cur.roster?.[playerId] ?? teamOf(gameId, playerId),
    points: sum('team'), bonus: sum('thit'),
    single: Boolean(cur.single), avg: cur.single && cur.result.teams ? { fire: cur.result.teams.fire.avg, ice: cur.result.teams.ice.avg } : null,
    timeout: Boolean(cur.result.timeout), hitter: cur.result.pid ?? null, question_id: cur.qid, round: cur.idx,
  };
}

// ----- הדוח (routes/games.js – GET /:id/report) -----
// { team_rounds: [...], team_score: {fire, ice}, teams: {player_id: team}, team_points: {player_id: נקודות team + thit} }
function teamReport(gameId) {
  const g = mustGame(gameId);
  const list = items(gameId);
  const ts = teamStateOf(g);
  const names = new Map(db.prepare(`SELECT p.id, p.name FROM players p JOIN game_players gp ON gp.player_id = p.id WHERE gp.game_id = ?`)
    .all(gameId).map((p) => [p.id, seenBy(g.owner_id, p).name]));
  const team_rounds = Object.entries(ts.rounds).map(([k, r]) => {
    const it = list[Number(k)];
    return {
      index: Number(k), chapter: it ? it.chapter : null, question_id: r.qid, type: it ? it.question.type : null,
      text: it ? it.question.text : '', team: r.team ?? null, pid: r.pid ?? null, name: r.pid != null ? names.get(r.pid) || '' : '',
      timeout: Boolean(r.timeout), heat: r.heat ?? 0, value: r.value ?? '', at: r.at ?? null,
      guesses: r.guesses || { fire: 0, ice: 0 }, players: r.players || { fire: 0, ice: 0 }, winners: r.winners ?? 0,
      // ניחוש אחד לשחקן: ממוצע כל קבוצה, ולכל מי שניחש – קבוצה, דיוק, נקודות אישיות והניחוש
      single: Boolean(r.single), avg: r.avg ?? null, kind: r.kind ?? null, scores: r.scores ?? null, zeroed: Boolean(r.zeroed),
    };

  }).sort((a, b) => a.index - b.index);
  const team_points = {};
  for (const r of db.prepare(`SELECT player_id, SUM(points) AS s FROM answers WHERE game_id = ? AND kind IN ('team', 'thit')
      GROUP BY player_id`).all(gameId)) team_points[r.player_id] = r.s || 0;
  return {
    team_rounds,
    team_score: teamTotals(team_rounds, settingsOf(g)).score,
    team_totals: teamTotals(team_rounds, settingsOf(g)),   // נקודות הקבוצות והמנצחת (לפי הנקודות)
    teams: Object.fromEntries(teamMap(gameId)),
    team_points,
  };
}

// הדוח (routes/games.js – הריצה הנוכחית וריצות שמורות): לכל פריט האופן, ולכל הקשה של שאלת מילה – הניחוש כמילה.
// rep – הדוח של services/gameRuns.js (items עם question, answers). משנה ומחזיר אותו
const WORD_KINDS = ['answer', 'gallery', 'guess', 'tguess'];   // הקשות (value = הספרות)
function reportWords(rep) {
  if (!rep || !Array.isArray(rep.items)) return rep;
  const byQ = new Map();
  for (const it of rep.items) {
    if (!it || !it.question) continue;
    if (it.mode === undefined) it.mode = it.question.mode ?? null;
    if (it.base === undefined) it.base = it.question.base ?? it.question.type;
    byQ.set(it.question_id, it.question);
  }
  for (const a of rep.answers || []) {
    const q = byQ.get(a.question_id);
    if (!q || q.base !== 'word' || !WORD_KINDS.includes(a.kind) || a.text !== undefined) continue;
    const w = wordView(q, a.value);

    if (w) Object.assign(a, w);
  }
  return rep;
}

// ---------- עריכת משחק: פריטים, פרקים והגדרות ----------
// {question_id: מספר השחקנים לבום / לשדה מוקשים} – רק ערכים תקינים 1..12
function readBoomFinalists(v) {
  const out = {};
  if (!v || typeof v !== 'object' || Array.isArray(v)) return out;
  for (const [k, val] of Object.entries(v)) {
    const id = Number(k);
    const n = Number(val);
    if (!Number.isInteger(id) || id <= 0) continue;
    if (val === 'all') { out[id] = 'all'; continue; }   // כל השחקנים (בפרק קבוצתי – כל חברי הקבוצות)
    if (!Number.isInteger(n) || n < 1 || n > FINALISTS_MAX) throw new GameError(`מספר השחקנים בבום / בשדה מוקשים חייב להיות בין 1 ל-${FINALISTS_MAX}`);
    out[id] = n;
  }
  return out;
}

// {question_id: {from, top?, ids?}} – רק לבומים שבהם שחקני הגמר מוגרלים
function readBoomDraw(v) {
  const out = {};
  if (!v || typeof v !== 'object' || Array.isArray(v)) return out;
  for (const [k, val] of Object.entries(v)) {
    const id = Number(k);
    if (!Number.isInteger(id) || id <= 0 || !val || typeof val !== 'object') continue;
    const from = String(val.from || '');
    if (!from || from === 'elim') continue;                    // ברירת המחדל: לפי הדחות
    if (!DRAW_FROM.includes(from)) throw new GameError('אופן ההגרלה לבום אינו תקין');
    const d = { from };
    if (from === 'top' || from === 'chapter_top') {
      const top = Number(val.top);
      if (!Number.isInteger(top) || top < 1 || top > 100) throw new GameError('מספר המובילים להגרלה חייב להיות בין 1 ל-100');
      d.top = top;
    }
    if (from === 'list') {
      d.ids = [...new Set((Array.isArray(val.ids) ? val.ids : []).map(Number).filter((n) => Number.isInteger(n) && n > 0))];
      if (!d.ids.length) throw new GameError('בהגרלה מרשימת שמות צריך לבחור לפחות שחקן אחד');
    }
    out[id] = d;
  }
  return out;
}

// לוגו אישי למשחק: שם הקובץ שהוחזר מההעלאה (POST /api/games/logo) – רק קובץ כזה שקיים. ריק = בלי לוגו
const GAME_LOGO = /^game-logo-[a-f0-9]{24}\.(png|jpg|gif)$/;
function readLogo(v) {
  const file = String(v || '');
  if (!file) return '';
  if (!GAME_LOGO.test(file) || !fs.existsSync(path.join(BRAND_DIR, file))) throw new GameError('קובץ הלוגו לא נמצא. העלו אותו שוב');
  return file;
}

// מיקוד הלוגו בתוך העיגול (client/src/components/GameLogo.jsx): x, y – הנקודה בתמונה שבמרכז העיגול (0–1),
// z – הגודל (1 = התמונה ממלאת את העיגול), r – רוחב/גובה של התמונה, bg – הצבע שמאחוריה. null = מיקוד אוטומטי
function readLogoView(v) {
  if (!v || typeof v !== 'object') return null;
  const num = (n, min, max) => {
    const x = Number(n);
    if (!Number.isFinite(x)) throw new GameError('מיקום הלוגו אינו תקין');
    return Math.round(Math.min(max, Math.max(min, x)) * 1e4) / 1e4;
  };
  return { x: num(v.x, 0, 1), y: num(v.y, 0, 1), z: num(v.z, 0.05, 6), r: num(v.r, 0.005, 200),
    bg: /^#[0-9a-f]{6}$/i.test(v.bg) ? String(v.bg) : '#ffffff' };
}

// רקע המסך: אחד הקבועים (shared/backdrops.json), או רקע שהועלה – רק במשחק מורחב, ורק של כל המוסדות או של המוסד שלו.
// רקע שהוסר מהרשימה נשאר במשחקים שכבר בחרו בו
function readBackdrop(v, before, gameId) {
  const k = String(v || '');
  const mine = () => gameId && db.prepare(`SELECT 1 FROM big_backdrops b JOIN big_games g ON g.game_id = ?
    WHERE b.file = ? AND (b.institution_id IS NULL OR b.institution_id = g.institution_id)`).get(gameId, k);
  if (!k || k === before || BACKDROPS.some((b) => b.k === k) || mine()) return k;
  throw new GameError('רקע המסך לא מוכר');
}

function readSettings(body, current) {
  const base = current ? settingsOf(current) : { ...DEFAULT_SETTINGS };
  const s = (body && body.settings) || {};
  const pick = (k) => (s[k] == null || s[k] === '' ? base[k] : s[k]);
  // זמני הצגה: ריק / null = לפי ברירת המחדל של המערכת. שדה שלא נשלח – נשאר כמו שהיה
  const preSec = (k, label) => {
    const v = s[k] === undefined ? base[k] : s[k];
    if (v == null || v === '') return null;
    const n = Number(v);
    if (!Number.isInteger(n) || n < 0 || n > questionFlow.MAX_SEC) throw new GameError(`${label} חייב להיות בין 0 ל-${questionFlow.MAX_SEC} שניות`);
    return n;
  };
  const out = {
    eliminated_mode: String(pick('eliminated_mode')),
    exact_bonus: Number(pick('exact_bonus')),
    boom_bonus: Number(pick('boom_bonus')),
    boom_guess_sec: Number(pick('boom_guess_sec')),
    finalists: Number(pick('finalists')),
    autoplay: Boolean(pick('autoplay')),
    boom_finalists: readBoomFinalists(pick('boom_finalists')),
    boom_draw: readBoomDraw(pick('boom_draw')),
    // פרקים בלי הדחות (מספרי פרקים). חסר במשחק ישן – לפי הגרלה בבום האחרון של הפרק
    no_elim: Array.isArray(pick('no_elim'))
      ? [...new Set(pick('no_elim').map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= 999))].sort((a, b) => a - b)
      : undefined,
    logo: s.logo === undefined ? base.logo || '' : readLogo(s.logo),
    logo_view: s.logo_view === undefined ? base.logo_view || null : readLogoView(s.logo_view),
    show_sec: preSec('show_sec', 'זמן הצגת השאלה'),
    options_sec: preSec('options_sec', 'זמן הצגת האפשרויות'),
    stops: [...new Set((Array.isArray(pick('stops')) ? pick('stops') : []).map(Number).filter((n) => Number.isInteger(n) && n > 0))],
    backdrop: s.backdrop === undefined ? base.backdrop || '' : readBackdrop(s.backdrop, base.backdrop, current?.id),
    wait: s.wait === undefined ? base.wait : readWait(s.wait),
    rep_pick: String(pick('rep_pick')),
    rep_once: Boolean(pick('rep_once')),
    // שאלות קבוצתיות: אופן החלוקה לקבוצות ומי משחק
    team_mode: String(pick('team_mode')),
    team_who: String(pick('team_who')),
    // משחק עם קבוצות (אש נגד קרח) – רק בו מותר אופן "ניחוש קבוצתי"
    teams: [true, 1, '1', 'true', 'on'].includes(pick('teams')),
  };
  // פרקים קבוצתיים (מספרי פרקים) – רק במשחק עם קבוצות. משחק משולב: חלק מהפרקים אישיים וחלק קבוצתיים
  const tc = pick('team_chapters');
  out.team_chapters = out.teams && Array.isArray(tc)
    ? [...new Set(tc.map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= 999))].sort((a, b) => a - b) : [];
  if (!['out', 'gallery'].includes(out.eliminated_mode)) throw new GameError('מצב המודחים חייב להיות out או gallery');
  if (!TEAM_MODES.includes(out.team_mode)) throw new GameError('אופן החלוקה לקבוצות חייב להיות auto (אוטומטית), manual (המנחה מחלק), draw (גורל לפני כל שאלה) או draw_once (הגרלה אחת לכל המשחק)');
  if (!['best', 'draw'].includes(out.rep_pick)) throw new GameError('אופן הבחירה של נציגי הבום אינו תקין');
  if (!TEAM_WHO.includes(out.team_who)) throw new GameError('מי משחק בשאלות הקבוצתיות – all (כל השחקנים) או active (רק הפעילים בפרק)');
  if (!Number.isInteger(out.exact_bonus) || out.exact_bonus < 0 || out.exact_bonus > 100000) throw new GameError('בונוס הפגיעה חייב להיות מספר שלם חיובי');
  if (!Number.isInteger(out.boom_bonus) || out.boom_bonus < 0 || out.boom_bonus > 100000) throw new GameError('בונוס הבום חייב להיות מספר שלם חיובי');
  if (!Number.isInteger(out.boom_guess_sec) || out.boom_guess_sec < 3 || out.boom_guess_sec > 60) throw new GameError('שעון הניחוש בבום חייב להיות בין 3 ל-60 שניות');
  if (!Number.isInteger(out.finalists) || out.finalists < 1 || out.finalists > 10) throw new GameError('מספר השחקנים בבום חייב להיות בין 1 ל-10');
  return out;
}

function readChapters(body, current) {
  if (!body || !Array.isArray(body.chapters)) return current ? current.chapter_titles : '{}';
  const titles = {};
  for (const c of body.chapters) {
    const n = Number(c && c.number);
    const title = String((c && c.title) || '').trim();
    if (Number.isInteger(n) && n >= 1 && title) titles[n] = title;
  }
  return JSON.stringify(titles);
}

// ownerId: רק שאלות מהמאגר של בעל המשחק (null = ללא בדיקה, למנהלת).
// לכל פריט: { question_id, chapter, mode } – mode (boom | individual | team) רק לשאלת מספר / מילה (חסר = individual;
// שאלה מסוג ישן team_number / team_word – team). מחזיר גם type = הסוג בפועל (לחלוקה לפרקים: בום סוגר פרק)
// המנהלת עורכת משחק של לקוח: שאלה חדשה – רק מהמאגר שלו או של המנהלת, לא של לקוח אחר
const foreignTo = (g) => {
  const isAdminAcc = (id) => id == null || db.prepare('SELECT role FROM accounts WHERE id = ?').get(id)?.role === 'admin';
  if (!g || isAdminAcc(g.owner_id)) return null;
  const has = new Set(db.prepare('SELECT question_id FROM game_questions WHERE game_id = ?').all(g.id).map((r) => r.question_id));
  return (row) => row.owner_id !== g.owner_id && !has.has(row.id) && !isAdminAcc(row.owner_id);
};
// ownerId – רק שאלות של החשבון הזה. foreign – (שאלה) => true: שאלה של לקוח אחר, שאסור לשים במשחק
// have – כמה שאלות כבר יש במשחק: משחק ישן שעבר את התקרה עדיין נשמר, כל עוד לא מוסיפים לו
// kept – שאלות שכבר במשחק: נשארות גם אם הן של המנהלת, אחרת הלקוח לא היה יכול לשמור משחק שהיא הוסיפה לו שאלה
function readItems(body, ownerId = null, foreign = null, have = 0, kept = new Set()) {
  let raw = Array.isArray(body.items) ? body.items : null;
  if (!raw && Array.isArray(body.question_ids)) raw = body.question_ids.map((qid) => ({ question_id: qid }));
  if (!raw) return null;
  if (raw.length > Math.max(MAX_QUESTIONS, have)) throw new GameError(`אפשר עד ${MAX_QUESTIONS} שאלות במשחק אחד. אפשר לחלק אותן לשני משחקים`);
  const seen = new Set();
  const getQ = db.prepare('SELECT * FROM questions WHERE id = ?');
  return raw.map((r) => {
    const qid = Number(r && typeof r === 'object' ? r.question_id : r);
    const row = getQ.get(qid);
    const question = ownerId != null && row && row.owner_id !== ownerId && !kept.has(qid) ? null : toQuestion(row);
    if (!question) throw new GameError(`השאלה ${qid} לא נמצאה במאגר`);
    if (foreign && foreign(row)) throw new GameError(`השאלה "${question.text}" שייכת למאגר של לקוח אחר, ולכן אי אפשר להוסיף אותה למשחק הזה`);
    if (seen.has(qid)) throw new GameError('אותה שאלה יכולה להופיע רק פעם אחת במשחק');
    seen.add(qid);
    const chapter = Number(r && typeof r === 'object' ? r.chapter : null);
    const raw = r && typeof r === 'object' && r.mode != null && r.mode !== '' ? String(r.mode) : null;
    if (raw != null && !MODES.includes(raw)) throw new GameError('האופן של שאלה חייב להיות boom (בום), individual (ניחוש אישי) או team (ניחוש קבוצתי)');
    const { base, mode } = baseMode(LEGACY_TEAM[row.type] ? row.type : question.type, raw);
    if (raw != null && !mode) throw new GameError(`בום / ניחוש אישי / ניחוש קבוצתי – רק בשאלת מספר או בשאלת מילה (שאלה ${qid})`);
    if (base === 'number' && mode === 'boom') {
      const v = question.answer_value;
      if (!(question.needs_edit && v === null) && !(Number.isInteger(v) && v >= 0 && v <= BOOM_MAX)) {
        throw new GameError(`בום על שאלת מספר – התשובה חייבת להיות מספר שלם בין 0 ל-${BOOM_MAX.toLocaleString('en-US')} (בבום צריך לפגוע בה בדיוק בהקשה). שאלה ${qid}`);
      }
    }
    return {
      question_id: qid, type: effectiveType(base, mode), mode, needs_edit: question.needs_edit,
      legacy_team: Boolean(LEGACY_TEAM[row.type]) && raw == null,   // סוג ישן שהגיע בלי אופן – משחק עם קבוצות

      chapter: Number.isInteger(chapter) && chapter >= 1 ? chapter : null,
    };
  });
}

// משחק ישן שחסרים בו מספרי פרקים: משלימים לפי הבומים (פעם אחת; מכאן המספרים השמורים הם הקובעים)
function fillChapters(id) {
  const rows = db.prepare(`SELECT gq.position, gq.chapter, gq.mode, q.type FROM game_questions gq JOIN questions q ON q.id = gq.question_id
    WHERE gq.game_id = ? ORDER BY gq.position`).all(id);
  if (rows.every((r) => Number.isInteger(r.chapter) && r.chapter >= 1)) return;
  const set = db.prepare('UPDATE game_questions SET chapter = ? WHERE game_id = ? AND position = ?');
  // פריט באופן בום (כמו סוג בום / שדה מוקשים) סוגר פרק
  chaptersFor(rows.map((r) => { const m = baseMode(r.type, r.mode); return effectiveType(m.base, m.mode); }))
    .forEach((c, i) => set.run(c, id, rows[i].position));
}

// list: [{ question_id, type (הסוג בפועל), chapter, mode }]
function writeItems(id, list) {
  db.prepare('DELETE FROM game_questions WHERE game_id = ?').run(id);
  const insert = db.prepare('INSERT INTO game_questions (game_id, question_id, position, chapter, mode) VALUES (?, ?, ?, ?, ?)');
  const chapters = chapterNumbers(list);
  list.forEach((it, i) => insert.run(id, it.question_id, i + 1, chapters[i], it.mode ?? null));
}

// ---------- משחקים נטושים ----------
// משחק "נטוש": אף טלפון לא מחובר אליו, והפעילות האחרונה שלו ישנה מ-IDLE_MS. פעילות = הזמן המאוחר מבין:
// יצירה, פעולת מנחה (touched_at: עריכה / שינוי מצב / פתיחת לובי של טיוטה), תשובה, הצטרפות שחקן,
// פתיחת / סגירת פרק ופתיחת שלב מתוזמן (שתי האחרונות במילישניות)
const IDLE_MS = 24 * 60 * 60 * 1000;
function lastActivity(id) {
  return db.prepare(`SELECT
    MAX(COALESCE(g.touched_at, ''), COALESCE(g.created_at, ''),
      COALESCE((SELECT MAX(created_at) FROM answers WHERE game_id = g.id), ''),
      COALESCE((SELECT MAX(joined_at) FROM game_players WHERE game_id = g.id), '')) AS text,
    MAX(COALESCE(g.q_opened_at, 0),
      COALESCE((SELECT MAX(MAX(COALESCE(started_at, 0), COALESCE(ended_at, 0))) FROM chapters WHERE game_id = g.id), 0)) AS ms
    FROM games g WHERE g.id = ?`).get(id);
}
function isIdle(g, now = Date.now()) {
  if (onlineOf(g.id).size) return false;
  const a = lastActivity(g.id);
  if (!a) return false;
  return String(a.text) < tz.stamp(new Date(now - IDLE_MS)) && Number(a.ms) < now - IDLE_MS;
}
// טיוטה רדומה: נשארת טיוטה (בעליה יכולים לערוך ולהפעיל אותה), אבל הקוד שלה לא שמור לה ואי אפשר להצטרף אליה בטלפון.
// כשבעליה חוזרים אליה (עריכה / פתיחת הלובי / הפעלה) – היא מתעוררת, ואם הקוד נתפס בינתיים – מקבלת קוד חדש
const isDormant = (g, now = Date.now()) => g.status === 'draft' && isIdle(g, now);

// מסיים (לא מוחק!) משחקים פעילים נטושים. תשובות, שחקנים, פרקים ורכישות נשארים כמו שהם. מחזיר את המזהים שהסתיימו
function sweepIdle(now = Date.now()) {
  const ended = [];
  for (const g of db.prepare(`SELECT * FROM games WHERE status = 'live'`).all()) {
    if (!isIdle(g, now)) continue;
    try {
      end(g.id);
      ended.push(g.id);
    } catch (err) {
      console.error('sweepIdle', g.id, err);
    }
  }
  if (ended.length) console.log(`הסתיימו אוטומטית (24 שעות בלי פעילות): ${ended.map((id) => '#' + id).join(', ')}`);
  return ended;
}

// הקוד תפוס ע"י משחק אחר: פעיל, או טיוטה שאינה רדומה
function codeTaken(code, exceptId = 0) {
  return db.prepare(`SELECT * FROM games WHERE join_code = ? AND status IN ('live','draft') AND id <> ?`)
    .all(String(code), exceptId).some((g) => g.status === 'live' || !isDormant(g));
}

// המשחק g חוזר לפעילות: אם הקוד שלו תפוס ע"י משחק אחר – קוד חדש. מחזיר את הקוד
function claimCode(g) {
  if (!g || !codeTaken(g.join_code, g.id)) return g && g.join_code;
  const code = newJoinCode();
  db.prepare('UPDATE games SET join_code = ? WHERE id = ?').run(code, g.id);
  notify(g.id);
  return code;
}

// בעלי המשחק פתחו את הלובי / מסך ההקרנה של טיוטה – זו פעילות: הטיוטה מתעוררת (וקוד חדש אם הקוד נתפס)
function wakeDraft(id) {
  const g = getGame(id);
  if (!g || g.status !== 'draft') return;
  db.prepare('UPDATE games SET touched_at = il_now() WHERE id = ?').run(id);
  claimCode(g);
}

function newJoinCode() {
  for (let i = 0; i < 500; i++) {
    const code = String(1000 + Math.floor(Math.random() * 9000));
    if (!codeTaken(code)) return code;
  }
  throw new GameError('לא נמצא קוד פנוי');
}

// יצירה (id=null) או עדכון של משחק
// ownerId: בעל משחק חדש. checkOwner: לבדוק שהשאלות שייכות לבעל המשחק (לא למנהלת)
function saveGame(id, body = {}, { ownerId = null, checkOwner = false, bankId = null } = {}) {
  const name = String(body.name || '').trim();
  if (!name) throw new GameError('חסר שם למשחק');
  const current = id ? mustGame(id) : null;
  const set = readSettings(body, current);
  const titles = readChapters(body, current);
  const newItems = readItems(body, checkOwner ? bankId ?? (current ? current.owner_id : ownerId) : null, foreignTo(current), current ? items(id).length : 0, new Set(current ? items(id).map((it) => Number(it.question_id)) : []));
  // שאלה קבוצתית מסוג ישן (ייבוא / חבילת רעיונות / API ישן) – המשחק נעשה משחק עם קבוצות, אלא אם נשלח במפורש אחרת
  if (newItems && newItems.some((it) => it.legacy_team) && (body.settings || {}).teams == null) set.teams = true;
  // ניחוש קבוצתי – רק במשחק עם קבוצות (כולל פריטים קיימים כשרק ההגדרה משתנה)
  const modes = newItems ? newItems.map((it) => it.mode) : current ? items(id).map((it) => it.mode) : [];
  if (!set.teams && modes.includes('team')) {
    throw new GameError('ניחוש קבוצתי זמין רק במשחק עם קבוצות. הדליקו "משחק עם קבוצות" בהגדרות המשחק, או בחרו אופן אחר לשאלה');
  }
  if (current && current.status === 'live' && newItems && newItems.some((it) => it.needs_edit)) {
    throw new GameError('שאלה שמחכה לתשובה לא נכנסת למשחק פעיל. השלימו אותה קודם במאגר השאלות');
  }
  const settings = JSON.stringify(set);

  return tx(() => {
    let gid = id;
    if (!current) {
      const r = db.prepare('INSERT INTO games (name, join_code, settings, chapter_titles, owner_id) VALUES (?, ?, ?, ?, ?)')
        .run(name, newJoinCode(), settings, titles, ownerId ?? null);
      gid = Number(r.lastInsertRowid);
    } else {
      db.prepare('UPDATE games SET name = ?, settings = ?, chapter_titles = ?, touched_at = il_now() WHERE id = ?').run(name, settings, titles, gid);
      if (current.status === 'draft') claimCode(current); // טיוטה רדומה שמתעוררת: קוד חדש אם הקוד שלה נתפס
    }
    if (newItems) {
      if (current && current.status !== 'draft' && current.current_q_index >= 0) {
        // במשחק שהתחיל: הפריטים ששוחקו נשארים כמו שהם, אפשר לשנות רק את ההמשך
        const old = items(gid);
        const played = old.slice(0, current.current_q_index + 1);
        played.forEach((p, i) => {
          if (!newItems[i] || newItems[i].question_id !== p.question_id) {
            throw new GameError('אי אפשר לשנות או להסיר פריטים שכבר שוחקו');
          }
        });
        // מספרי הפרקים של מה ששוחק נשמרים; ההמשך – לפי העורך
        const rest = newItems.slice(played.length);
        const explicit = rest.every((it) => it.chapter != null) && newItems.slice(0, played.length).every((it) => it.chapter != null);
        // אופן הפריט ששוחק לא משתנה
        writeItems(gid, [...played.map((p, i) => ({ question_id: p.question_id, type: p.question.type, mode: p.mode,
          chapter: explicit ? newItems[i].chapter : p.chapter })), ...rest.map((it) => (explicit ? it : { ...it, chapter: null }))]);
      } else {
        writeItems(gid, newItems);
      }
    }
    notify(gid);
    queuePlan(gid);
    return gid;
  });
}

const isPlayed = (g, index) => g.status !== 'draft' && index <= g.current_q_index;

function gameDetail(id) {
  const g = mustGame(id);
  const list = items(id);
  const titles = chapterTitles(g);
  const numbers = new Set([...list.map((i) => i.chapter), ...Object.keys(titles).map(Number)]);
  return {
    id: g.id,
    name: g.name,
    join_code: g.join_code,
    status: g.status,
    current_q_index: g.current_q_index,
    chapter_no: g.chapter_no,
    created_at: g.created_at,
    settings: settingsOf(g),
    chapters: [...numbers].filter((n) => Number.isInteger(n) && n >= 1).sort((a, b) => a - b).map((number) => {
      const its = chapterItems(list, number);
      const last = lastBoomOf(list, number);
      const elimQs = last ? its.filter((i) => isElimItem(i) && i.index < last.index).length : 0;
      const hasBoom = its.some(isBoom);
      const withElim = chapterElim(settingsOf(g), list, number);
      return {
        number, title: titles[number] || '', items: its.length, elim: elimQs, has_boom: hasBoom,
        booms: its.filter(isBoom).length,
        teams: its.filter(isTeam).length,                      // שאלות קבוצתיות בפרק (לא שאלות הדחה)
        team_only: its.length > 0 && its.every(isTeam),       // רק שאלות קבוצתיות – הפרק נגמר בלי מנצח
        with_elim: withElim,                                  // יש הדחות בפרק
        team: isTeamChapter(settingsOf(g), number),           // פרק קבוצתי (docs/SPEC-modes.md §9)
        ends_with_boom: its.length > 0 && isBoom(its[its.length - 1]),
        recommended: withElim ? elimQs === 6 && hasBoom : true,   // המבנה המומלץ לפרק עם הדחות: 6 שאלות הדחה ובום
      };
    }),
    // type – הסוג הגלובלי (number / word ...), mode – האופן בפועל (null בסוגים אחרים)
    items: list.map((it) => ({
      position: it.position, question_id: it.question_id, chapter: it.chapter,
      type: it.question.base, mode: it.mode ?? null,
      question: it.question, played: isPlayed(g, it.index),
    })),
  };
}

// ownerId: רק המשחקים של החשבון (null = כולם)
function listGames(ownerId = null) {
  return db.prepare(`
    SELECT g.id, g.name, g.join_code, g.status, g.current_q_index, g.chapter_no, g.created_at, g.owner_id,
      g.max_players, g.plan, g.free_players,
      (SELECT COUNT(*) FROM game_questions gq JOIN questions q ON q.id = gq.question_id WHERE gq.game_id = g.id AND q.needs_edit = 1) AS unfinished,
      (SELECT COUNT(*) FROM game_questions WHERE game_id = g.id) AS question_count,
      (SELECT COUNT(*) FROM game_questions gq JOIN questions q ON q.id = gq.question_id
        WHERE gq.game_id = g.id AND (q.type IN ('boom', 'mines') OR gq.mode = 'boom')) AS boom_count,
      (SELECT COUNT(*) FROM game_questions gq JOIN questions q ON q.id = gq.question_id
        WHERE gq.game_id = g.id AND (gq.mode = 'team' OR (gq.mode IS NULL AND q.type IN ('team_number', 'team_word')))) AS team_count,

      (SELECT COUNT(*) FROM game_players   WHERE game_id = g.id) AS player_count,
      (SELECT COUNT(*) FROM game_invites i WHERE i.game_id = g.id
        AND NOT EXISTS (SELECT 1 FROM game_players WHERE game_id = g.id AND player_id = i.player_id)) AS waiting_count
    FROM games g ${ownerId != null ? 'WHERE g.owner_id = ?' : ''} ORDER BY g.id DESC`).all(...(ownerId != null ? [ownerId] : []));
}

// ---------- שחקנים (נקרא מנקודת הקצה של ימות המשיח) ----------
// משחק פעיל, או משחק בטיוטה (שעוד לא התחיל) – המתקשר מצטרף ומחכה עד שהמנחה תתחיל
// (טיוטה רדומה – לא: הקוד שלה כבר לא שמור לה, ומי שטעה בספרה לא ייפול לטיוטה ישנה של מישהו אחר)
const findLiveGameByCode = (code) => db.prepare(`SELECT * FROM games
  WHERE join_code = ? AND status IN ('live','draft')
  ORDER BY CASE status WHEN 'live' THEN 0 ELSE 1 END, id DESC`).all(String(code).replace(/\D/g, ''))
  .find((g) => !isDormant(g));

// קוד שנקלט חלקית (ספרות ראשונות "נבלעו" בזמן ההודעה): לפחות 2 ספרות שמופיעות ברצף בקוד של משחק פעיל
// אחד בלבד. כשיש כמה משחקים מתאימים – לא מנחשים.
// רק למי שכבר רשום במשחק (הצטרף, או שהמנחה הוסיף אותו): מתקשר זר שטעה בקוד לא נכנס למשחק של משפחה אחרת
function findLiveGameByPartialCode(code, phones = []) {
  const part = String(code ?? '').replace(/\D/g, '');
  if (part.length < 2) return null;
  const rows = db.prepare(`SELECT * FROM games WHERE status IN ('live','draft')`).all()
    .filter((g) => String(g.join_code).includes(part) && !isDormant(g));
  if (rows.length !== 1) return null;
  const known = db.prepare(`SELECT 1 FROM players p WHERE p.phone = $p AND (EXISTS (SELECT 1 FROM game_players WHERE game_id = $g AND player_id = p.id)
    OR EXISTS (SELECT 1 FROM game_invites WHERE game_id = $g AND player_id = p.id))`);
  return phones.some((p) => p && known.get({ p, g: rows[0].id })) ? rows[0] : null;
}

// שחזור שיחה אחרי אתחול השרת: השחקן לפי הטלפון, והמשחק הפעיל האחרון שהוא רשום בו
function resumeForPhone(phone, alt = []) {
  const find = db.prepare('SELECT id FROM players WHERE phone = ?');
  let p = find.get(phone);
  for (const a of alt) if (!p && a && a !== phone) p = find.get(a);
  if (!p) return null;
  const g = db.prepare(`SELECT g.* FROM games g JOIN game_players gp ON gp.game_id = g.id
    WHERE gp.player_id = ? AND g.status IN ('live','draft')
    ORDER BY CASE g.status WHEN 'live' THEN 0 ELSE 1 END, g.id DESC`).all(p.id).find((x) => !isDormant(x));
  return g ? { gameId: g.id, playerId: p.id } : null;
}

// phone: המספר האחיד (05...). alt: צורות נוספות של אותו מספר (למשל 9725...), כדי שלא ייווצר שחקן כפול
function playerByPhone(phone, alt = []) {
  const find = db.prepare('SELECT * FROM players WHERE phone = ?');
  let p = find.get(phone);
  for (const a of alt) if (!p && a && a !== phone) p = find.get(a);
  if (!p) {
    const name = autoName(phone);
    const r = db.prepare('INSERT INTO players (phone, name) VALUES (?, ?)').run(phone, name);
    p = db.prepare('SELECT * FROM players WHERE id = ?').get(Number(r.lastInsertRowid));
  }
  return p;
}

// הצטרפות למשחק – בכל שלב. גם באמצע פרק השחקן נכנס כפעיל ויכול לענות כבר מהשאלה הנוכחית.
// חריג יחיד: בזמן שאלת בום (הגמר) – צופה, ומשחק מהפרק הבא.
// מי שנכנס קודם כצופה (גרסה קודמת / בזמן בום) – הופך לפעיל בהתקשרות הבאה. מודח נשאר מודח.
const countPlayers = (gameId) => db.prepare('SELECT COUNT(*) AS n FROM game_players WHERE game_id = ?').get(gameId).n;
// כמה שחקנים מותר במשחק עכשיו – תמיד מספר: מגבלת החבילה, ולא יותר מהתקרה (services/playerCap.js).
// בלובי (לפני ההפעלה) המגבלה עוד לא נרשמה במשחק: היא נקבעת לפי החבילה שתופעל. 0 = טיוטה נעולה
function limitOf(g) {
  const big = bigCapacity(g.id);
  if (big != null) return big;
  const max = g.status === 'draft' ? require('./purchases').lobbyLimit(g) : g.max_players;
  return Math.min(max ?? MAX_PLAYERS, MAX_PLAYERS);
}
function joinGame(gameId, playerId) {
  // רק שחקן חדש נחסם – מי שכבר במשחק תמיד חוזר
  const g0 = getGame(gameId);
  if (g0 && !getGamePlayer(gameId, playerId)) {
    const limit = limitOf(g0);
    if (squads.count(gameId) ? !squads.hasRoom(gameId, playerId) : countPlayers(gameId) >= limit) return { joined: false, full: true, limit };
  }
  const r = db.prepare('INSERT OR IGNORE INTO game_players (game_id, player_id) VALUES (?, ?)').run(gameId, playerId);
  const g = getGame(gameId);
  if (g) ensureOwn(g.owner_id, playerId);   // השם שלו אצל בעל המשחק הזה – לא מחשבון אחר
  const ch = g && g.status === 'live' ? currentChapter(g) : null;
  let changed = r.changes > 0;
  if (ch && ch.status === 'live') {
    // אפשר להיכנס כפעיל רק אם נשארה לפחות שאלת הדחה אחת שעוד אפשר לענות עליה (אחרת – נכנסים ישר לגמר בלי להתמודד)
    const list = items(gameId);
    const cur = currentItem(g, list);
    const answerable = ['idle', 'media', 'open', 'est_open', ...PRE_STAGES].includes(g.q_state);
    const elimAhead = list.filter((i) => i.chapter === ch.number && isElimItem(i) && cur
      && (i.index > cur.index || (i.index === cur.index && answerable))).length;
    const boomOn = elimAhead === 0;
    const cp = cpOf(ch.id, playerId);
    if (!cp) {
      // בום באמצע הפרק: מי שמתקשר עכשיו לא נכנס לבום, ומשחק מהשאלה שאחריו (כמו מי שלא עלה אליו)
      if (!boomOn && g.q_state === 'boom') {
        db.prepare(`INSERT OR IGNORE INTO chapter_players (chapter_id, player_id, status, eliminated_at, eliminated_reason) VALUES (?, ?, 'eliminated', ?, 'draw')`)
          .run(ch.id, playerId, itemNo(list, cur));
      } else {
        db.prepare('INSERT OR IGNORE INTO chapter_players (chapter_id, player_id, status) VALUES (?, ?, ?)')
          .run(ch.id, playerId, boomOn ? 'spectator' : 'active');
      }
      changed = true;
    } else if (!boomOn && cp.eliminated_at == null && (cp.status === 'spectator' || cp.status === 'gallery')) {
      db.prepare(`UPDATE chapter_players SET status = 'active' WHERE chapter_id = ? AND player_id = ?`).run(ch.id, playerId);
      changed = true;
    }
  }
  // שאלות קבוצתיות: קבוצה למצטרף, ובסבב חי – משתתף מיד
  if (g && g.status !== 'ended' && teamsOn(g) && joinTeam(g, playerId, r.changes > 0)) changed = true;
  if (changed) notify(gameId, true);
  return { joined: r.changes > 0 };
}

const getGamePlayer = (gameId, playerId) =>
  db.prepare('SELECT * FROM game_players WHERE game_id = ? AND player_id = ?').get(gameId, playerId);

const getAnswer = (gameId, questionId, playerId, kind = 'answer') => db.prepare(
  'SELECT * FROM answers WHERE game_id = ? AND question_id = ? AND player_id = ? AND kind = ? ORDER BY seq DESC LIMIT 1')
  .get(gameId, questionId, playerId, kind);

// מצב השחקן בפרק הנוכחי: active | eliminated | gallery | spectator (בלי פרק פתוח: active)
function playerStatus(g, playerId) {
  const ch = currentChapter(g);
  if (!ch) return { status: 'active', cp: null, ch: null };
  const cp = cpOf(ch.id, playerId);
  return { status: cp ? cp.status : ch.status === 'live' ? 'spectator' : 'active', cp, ch };
}

// קליטת תשובה: kind = answer (אמריקאית / מספרית / מילה) | vote | estimate. זמן התגובה מחושב בשרת.
// מילה: value = הספרות שהוקשו (בדיוק אורך המילה, כל ספרה 1–9 – אות מהלוח); נשמר כמספר. תשובה אחת לשחקן (INSERT OR IGNORE).
// שחקן ביציע: התשובה נשמרת כ-gallery (הצבעה בסקר נשארת vote).
// מחזיר status: ok | duplicate | closed | eliminated | spectator | invalid
// מספר שאולי נקטע באמצע ההקשה (הטלפון שלח בלי סולמית): התשובה נשמרת מיד, ועוד רגע אפשר להשלים אותה (amend).
// עד אז היא לא מביאה לסגירת השאלה ("כולם ענו"). מפתח: משחק:שחקן
const openNumbers = new Map();
const numberKey = (gameId, playerId) => `${gameId}:${playerId}`;
const openNumber = (gameId, playerId) => { const o = openNumbers.get(numberKey(gameId, playerId)); return o && o.until > Date.now() ? o : null; };
const stillTyping = (gameId, playerId) => { const o = openNumber(gameId, playerId); return Boolean(o && !o.full); };
function settle(gameId, playerId) {
  if (openNumbers.delete(numberKey(gameId, playerId))) checkAllAnswered(gameId);
}

// השלמת המספר: מתקן את התשובה ואת הניקוד לפי המספר המלא. זמן התגובה נשאר של ההקשה הראשונה
function amend(gameId, playerId, questionId, kind, value) {
  const g = phoneView(getGame(gameId));
  const item = g && g.status === 'live' && !paused.has(gameId) ? currentItem(g) : null;
  const q = item && item.question;
  const ok = q && q.id === questionId && (kind === 'estimate' ? g.q_state === 'est_open' : q.type === 'number' && g.q_state === 'open')
    && openNumber(gameId, playerId) && Date.now() - g.q_opened_at <= q.time_limit_sec * 1000 + GRACE_MS;
  const row = ok && (getAnswer(gameId, questionId, playerId, kind === 'estimate' ? kind : 'answer') || getAnswer(gameId, questionId, playerId, 'gallery'));
  const v = Number(value);
  if (!row || !Number.isFinite(v) || v < 0) { settle(gameId, playerId); return { status: 'closed' }; }
  const acc = scoring.accuracy(q, v, kind === 'estimate' ? pollResult(gameId, item).actual : undefined);
  const pts = scoring.points(acc, row.ms, q.time_limit_sec, settingsOf(g).exact_bonus);
  db.prepare('UPDATE answers SET value = ?, accuracy = ?, points = ?, correct = ? WHERE id = ?')
    .run(v, acc, pts, scoring.isCorrect(acc) ? 1 : 0, row.id);
  notify(gameId, true);
  settle(gameId, playerId);
  return { status: 'ok', kind: row.kind, accuracy: acc, points: pts };
}

// moreMs: כמה זמן עוד אפשר להשלים את המספר. full: כנראה כבר שלם – לא מעכב את סגירת השאלה
function submit(gameId, playerId, questionId, kind, value, { moreMs = 0, full = false } = {}) {
  const g = phoneView(getGame(gameId));
  if (!g || g.status !== 'live' || paused.has(gameId)) return { status: 'closed' };
  const item = currentItem(g);
  if (!item || item.question_id !== questionId) return { status: 'closed' };
  const q = item.question;
  const stageOk = kind === 'answer' ? ['choice', 'number', 'word'].includes(q.type) && g.q_state === 'open'
    : kind === 'vote' ? q.type === 'poll' && g.q_state === 'open'
    : kind === 'estimate' ? q.type === 'poll' && g.q_state === 'est_open'
    : false;
  if (!stageOk) return { status: 'closed' };
  const limitMs = q.time_limit_sec * 1000;
  const elapsed = Date.now() - g.q_opened_at;
  if (elapsed > limitMs + GRACE_MS) return { status: 'closed' };
  if (!getGamePlayer(gameId, playerId)) return { status: 'closed' };
  const { status } = playerStatus(g, playerId);
  if (status === 'eliminated' || status === 'spectator') return { status };
  const stored = status === 'gallery' && kind !== 'vote' ? 'gallery' : kind;

  // מילה: הספרות → אותיות הלוח (לא תקין – לא נקלט, אפשר להקיש שוב)
  const w = q.type === 'word' ? scoring.wordScore(q.board, typeof value === 'number' ? value : String(value ?? '').trim()) : null;
  if (q.type === 'word' && !w) return { status: 'invalid' };
  const v = w ? Number(w.digits) : Number(value);
  const isDigit = kind === 'vote' || (kind === 'answer' && q.type === 'choice');
  if (isDigit && (!Number.isInteger(v) || v < 1 || v > q.options.length)) return { status: 'invalid' };
  if (!isDigit && (!Number.isFinite(v) || v < 0)) return { status: 'invalid' };

  const ms = Math.min(Math.max(elapsed, 0), limitMs);
  let acc = null;
  let pts = 0;
  if (w) {
    acc = w.score;
    pts = scoring.points(acc, ms, q.time_limit_sec, settingsOf(g).exact_bonus);
  } else if (kind !== 'vote') {
    const pollPct = kind === 'estimate' ? pollResult(gameId, item).actual : undefined;
    acc = scoring.accuracy(q, v, pollPct);
    pts = scoring.points(acc, ms, q.time_limit_sec, settingsOf(g).exact_bonus);
  }
  const r = db.prepare(`INSERT OR IGNORE INTO answers
      (game_id, question_id, player_id, kind, seq, digit, value, accuracy, points, correct, ms)
      VALUES (?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?)`)
    .run(gameId, q.id, playerId, stored, isDigit ? v : null, isDigit ? null : v, acc, pts,
      acc != null && scoring.isCorrect(acc) ? 1 : 0, ms);
  if (!r.changes) return { status: 'duplicate' };
  if (moreMs) openNumbers.set(numberKey(gameId, playerId), { until: Date.now() + moreMs, full });
  notify(gameId, true);
  checkAllAnswered(gameId);
  return { status: 'ok', kind: stored, accuracy: acc, points: pts, ...(w ? { text: w.text, percent: w.percent } : {}) };

}

// מצב שחקן לטלפון
function playerStanding(gameId, playerId) {
  const g = getGame(gameId);
  if (!g) return null;
  const rows = playerRows(g);
  const row = rows.find((r) => r.id === playerId);
  return {
    status: row ? row.status : 'spectator',
    chapter_score: row ? row.chapter_score : 0,
    evening_score: row ? row.evening_score : 0,
    chapter_wins: row ? row.chapter_wins : 0,
    rank: row ? row.rank : rows.length + 1,
    players: rows.length,
    eliminated_at: row ? row.eliminated_at : null,
    eliminated_reason: row ? row.eliminated_reason : null,
    active: rows.filter((r) => r.status === 'active').length,
  };
}

module.exports = {
  countPlayers, limitOf,
  GameError, init, notify, tx, elimHoldMs, GRACE_MS, BOOM_GRACE_MS, DEFAULT_SETTINGS, GUESS_POINTS,
  getGame, mustGame, items, currentItem, currentChapter, itemNo, settingsOf, leaderboard, playerRows, snapshot,
  pollResult, chapterScores,
  boomWinner: (g0, item, ch, s) => boomWinnerOf(g0, item, ch, s, items(g0.id)),
  start, unfinished, dropUnfinished, openChapter, next, replayOptions, close, openEstimate, reveal, toggleLeaderboard, end, reset, forget, claimCode, restart, back, jump, resetPoints,
  pause, resume, isPaused, showWait, saveWait, isWaitPage: (id) => waitPage.has(id), setAutoRun,
  changed: (id) => notify(id, true),
  toggleAvatarPick, isAvatarPick, pickIcon, ICONS,
  boomGuess, boomPrompted, boomTimeout, forceBoomEnd, boomDigits, boomHoldMs, boomShowLeft,
  minesPress, minesTimeout, minesPrompted, minesPhone, isMines, chapterWinners,
  // שאלות קבוצתיות (docs/SPEC-teams.md): הטלפון (B7), פעולות המנחה (B6) והדוח
  isTeam, teamOf, teamPhone, teamGuess, teamResult, teamsMove, teamsShuffle, teamsShow, teamsMode, teamExtend, setTeamFor, teamReport,
  hasTeamItems, teamsOn, TEAM_MODES, TEAM_WHO,
  // פרק קבוצתי (docs/SPEC-modes.md סעיף 9)
  isTeamChapter, teamRoundOf: (g, index) => teamStateOf(g).rounds[index] || null, FIN_ALL,
  // שאלת מספר / מילה באופנים (docs/SPEC-modes.md)
  MODES, isWord, wordLen, wordView, reportWords,

  phoneView, answersDueMs, PRE_STAGES,
  saveGame, gameDetail, flowOf, listGames, readSettings, readChapters, chapterNumbers, effectiveType,
  IDLE_MS, isIdle, isDormant, sweepIdle, wakeDraft,
  findLiveGameByCode, findLiveGameByPartialCode, touchPresence, dropPresence, onlineOf, playerByPhone, resumeForPhone, joinGame, getGamePlayer, getAnswer, playerStatus, submit, amend, settle, playerStanding,
};
