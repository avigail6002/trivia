// נקודת הקצה שימות המשיח פונה אליה (שלוחה מסוג type=api) – SPEC-v3 סעיפים 10, 14.5
//
// ימות שולחת בקשה בכל שלב בשיחה, עם ApiCallId, ApiPhone והערכים שהמתקשר הקיש (כל הערכים שנאספו בשיחה).
// השרת מחזיר שורת פקודות טקסט, למשל:
//   id_list_message=t-תשובתך נקלטה&read=t-שאלה 3.t-הקישו תשובה=ans_12,yes,1,1,15,No,yes,yes,,1.2.3.4,1,Ok,None,
//
// סדר הפרמטרים של read במצב הקשה:
//   שם המשתנה, לבקש שוב אם כבר קיים, מקסימום ספרות, מינימום ספרות, שניות המתנה, אופן השמעת ההקשה,
//   חסימת כוכבית, חסימת אפס, תו להחלפה, ספרות מותרות (מופרדות בנקודה), מספר ניסיונות,
//   לאפשר ריק (Ok), ערך כשאין הקשה, חסימת החלפת מקלדת
//
// מספר (שאלה מספרית / הערכה בסקר): max=9, min=1, בלי חסימת אפס. המתקשר מסיים בסולמית (#) –
// זו ההתנהגות הרגילה של read בימות: ההקשה נגמרת ב-# או כשמגיעים למקסימום הספרות.
// מי ששכח סולמית: ימות שולחת את המספר כשחלון ההקשה נגמר (YEMOT_NUM_SEC, ברירת מחדל 5 שניות), ולא רק בסוף זמן השאלה.
// בום: max = מספר הספרות של המספר הסודי, min=1 (פחות ספרות – מסיימים בסולמית). ערך ריק (None) = הדחה.
// שדה מוקשים: רק מי שבתור מתבקש להקיש – ספרה אחת 1–9 (המשבצת בלוח). ערך ריק (None) = לא הקיש בזמן – קופא.
// שאלה קבוצתית ("אש נגד קרח", docs/SPEC-teams.md סעיף 8): כל משתתף מנחש שוב ושוב עד ההכרעה. מספר – max = מספר הספרות של התשובה
// (פחות ספרות – מסיימים בסולמית); מילה – max = אורך המילה (ספרות 1–9, אריח לכל אות). ערך ריק (None) = לא הקיש בחלון – פשוט ממשיכים.
// חלון ההקשה קצר (YEMOT_TEAM_SEC), כדי שהטלפון יפנה שוב לשרת וישמע בזמן שהסבב הוכרע.
// ניחוש אחד לשחקן (docs/SPEC-modes.md סעיף 6): אחרי הניחוש הטלפון ממתין (ניחוש נוסף – "כבר ענית").
// שאלת מילה (ניחוש אישי / בום / קבוצתי – docs/SPEC-modes.md סעיף 4): מקישים בדיוק N ספרות 1–9 (N = אורך המילה, ספרה = אות על הלוח).
// הקשה באורך אחר / עם 0 – לא תקינה, והטלפון מבקש שוב. בניחוש אישי – משתנה wrd_<id>_<n>, חלון אחד עד סוף זמן השאלה.
//
// מצב שקט (YEMOT_QUIET, ברירת מחדל: פעיל): חוץ מהפתיח (קוד המשחק, הצטרפות, בחירת אייקון) אין הקראות.
// במהלך המשחק הטלפון שותק, ואחרי תשובה שנקלטה מושמעים צליל אישור (YEMOT_ACK_SOUND) והמילה "נקלט".
// YEMOT_SILENCE = ההודעה ה"ריקה". YEMOT_WAIT_SOUND = צליל עדין שחוזר בזמן ההמתנה, כדי שידעו שהשיחה מחוברת.
// קבצים מוכנים להעלאה לשלוחה – בתיקייה yemot-sounds.
//
// לכל שלב שם משתנה נפרד (ans_<id>, num_<id>, wrd_<id>, vote_<id>, est_<id>, boom_<id>_<n>, mine_<id>_<n>, team_<id>_<n>), כדי שערך ישן מהשיחה לא ייקלט בטעות
const { localDate } = require('../tz');
const squads = require('../services/squads');
const express = require('express');
const fs = require('node:fs');
const path = require('node:path');
const game = require('../services/game');
const { optLabel } = require('../services/questions');
const { TEAM_NAMES } = require('../services/teams');
const purchases = require('../services/purchases');
const { bandOf } = require('../services/scoring');
const { normPhone } = require('../services/players');
const { DATA_DIR } = require('../db');
const { safeEqual } = require('../services/accounts');

const router = express.Router();

const TOKEN = process.env.YEMOT_TOKEN || '';
const WAIT_SEC = Number(process.env.YEMOT_WAIT_SEC) || 4;
const WAIT_REPEAT = process.env.YEMOT_WAIT_REPEAT || 't-ממתינים';   // הודעה שחוזרת בזמן ההמתנה (אפשר f-קובץ)
// מספר בלי סולמית: אחרי כמה שניות בלי הקשה ימות שולחת את מה שהוקש (אחרת – רק בסוף זמן השאלה, כשכבר מאוחר מדי).
// אם ייתכן שהחלון נגמר באמצע ההקשה – מחכים עוד MORE_SEC שניות לספרות נוספות לפני שקולטים (ראו maybeCut)
const NUM_SEC = Number(process.env.YEMOT_NUM_SEC) || 5;
const MORE_SEC = 2;
const MINES_POLL_SEC = 2;   // שדה מוקשים: כל כמה שניות טלפון של מתמודד שממתין לתורו פונה שוב (כדי להיות מוכן בזמן)
// סבב קבוצתי: אורך חלון הקשה אחד. בסופו (גם בלי הקשה) הטלפון פונה שוב – וכך מי שלא מקיש שומע בזמן שהסבב הוכרע
const TEAM_SEC = Number(process.env.YEMOT_TEAM_SEC) || 8;
const TEAM_CUT_SLACK_MS = 800;   // ניחוש קצר שהגיע עד כך לפני סוף החלון (לפי הערכת זמן ההשמעה) – אולי נקטע באמצע ההקשה
const CUT_EDGE_MS = 1200;   // ערך שהגיע עד כך אחרי סוף חלון – אולי נקטע (כולל זמן הרשת)
const MAX_TRIES = 10;
const READ_QUESTION = process.env.YEMOT_READ_QUESTION === '1';     // להקריא את השאלה והתשובות בטלפון
const TTS_MS_PER_CHAR = Number(process.env.YEMOT_TTS_MS_PER_CHAR) || 80; // הערכת זמן השמעה (לדדליין בבום)
const QUIET = process.env.YEMOT_QUIET !== '0';                      // בלי הקראות במהלך המשחק
// ברירות המחדל הן הודעות מערכת מובנות של ימות – לא צריך להעלות קבצים (m-1006 = ביפ, m-1292 = הודעת שקט).
// אם העליתם לשלוחה את ack.wav / silence.wav אפשר להגדיר YEMOT_ACK_SOUND=f-ack ו-YEMOT_SILENCE=f-silence
const ACK = process.env.YEMOT_ACK_SOUND || 'm-1006';                // צליל "ההקשה נקלטה"
const SILENCE = process.env.YEMOT_SILENCE || 'm-1292';              // הודעה שקטה (בזמן המתנה / שאלה פתוחה)
// צליל "ההקשה לא נקלטה" במצב שקט: ברירת המחדל – צליל האישור פעמיים (ביפ-ביפ), כדי שלא יהיה צורך בקובץ נוסף.
// אפשר להעלות קובץ משלכם ולהגדיר YEMOT_NACK_SOUND=f-nack
const NACK = process.env.YEMOT_NACK_SOUND || `${ACK}.${ACK}`;
// צליל "אתם מחוברים" בזמן ההמתנה (yemot-sounds/wait.wav). כבוי כל עוד לא הוגדר: קודם מעלים את הקובץ לשלוחה, ואז YEMOT_WAIT_SOUND=f-wait.
// הקובץ – עד שנייה אחת: הוא חוזר בתחילת כל חלון המתנה ומאריך אותו (ראו align בסוף step)
const WAIT_SOUND = process.env.YEMOT_WAIT_SOUND || SILENCE;
const CHIME = WAIT_SOUND !== SILENCE;
const SHORT_FILES = new Set([ACK, SILENCE, WAIT_SOUND, ...NACK.split('.')]);
const EMPTY = 'None';
const MAX_CODE_ATTEMPTS = 4;
// ספרה שהוקשה בהמתנה + המשך המספר בבקשה הבאה: מחברים רק אם ההמשך הגיע תוך הזמן הזה.
// (ביומנים: המשך הקלדה רציף הגיע תוך פחות משנייה; הקלדה מחדש של כל המספר – אחרי 3.5 שניות ויותר)
const PREFIX_JOIN_MS = Number(process.env.YEMOT_PREFIX_JOIN_MS) || 2000;
const ICON_DIGITS = String(game.ICONS.length).length;   // כמה ספרות יש לכל היותר במספר של אייקון
const iconBusy = (g) => g.status === 'live' && ['open', 'est_open', 'boom', 'team'].includes(g.q_state);   // יש מה לענות – לא בוחרים עכשיו אייקון
const KINDS = {
  answer: { prefix: 'ans' }, number: { prefix: 'num' }, word: { prefix: 'wrd' }, vote: { prefix: 'vote' }, estimate: { prefix: 'est' },
};
// שאלת מילה: ההוראה / ההקשה הלא תקינה
const wordPrompt = (n) => `הקישו ${n} ספרות לפי סדר האותיות`;
const wordInvalid = (n) => `הקישו ${n} ספרות 1 עד 9 לפי סדר האותיות`;

// מצב כל שיחה פעילה, לפי ApiCallId
const calls = new Map();
setInterval(() => {
  const old = Date.now() - 60 * 60 * 1000;
  for (const [id, st] of calls) if (st.lastSeen < old) calls.delete(id);
}, 10 * 60 * 1000).unref();

// ---------- בניית פקודות לימות ----------
// תווים שאסורים בטקסט להקראה כי יש להם משמעות בפקודה
const clean = (s) => String(s).replace(/[.\-"'&|=,#*]/g, ' ').replace(/\s+/g, ' ').trim();
const t = (s) => 't-' + clean(s);
const msgs = (...parts) => parts.flat().filter(Boolean).join('.');
const say = (parts) => (parts.length ? `id_list_message=${msgs(...parts)}&` : '');
const HANGUP = 'go_to_folder=hangup';
// הקשה מוקדמת מדי (לפני שהשאלה נפתחה): במילים ולא בצליל, כי צליל לא תמיד שומעים.
// תמיד ב-id_list_message ולא בתוך read – שם ימות הייתה חוזרת על ההודעה בכל ניסיון
const TRY_AGAIN = t('לא נקלט נסה שוב');
// תשובה שנשמרה: הצליל ואחריו המילה. בבום ובשדה מוקשים – רק הצליל, כי שם מקישים שוב ושוב נגד השעון
const RECEIVED = [ACK, t('נקלט')];

function read(messages, name, { max = 1, min = 1, sec = WAIT_SEC, digits = [], blockZero = false, tries = 3 } = {}) {
  // כל הספרות מותרות (חוץ מכוכבית) והבדיקה נעשית בשרת: הקשה "אסורה" לא מפעילה את מנגנון השגיאה של ימות
  const ops = [
    name, 'yes', max, min, sec, 'No',
    'yes', blockZero ? 'yes' : 'no', '', digits.join('.'), tries,
    'Ok', EMPTY, '',
  ];
  return `read=${messages}=${ops.join(',')}`;
}

// הערכת זמן ההשמעה של הודעות טקסט (במילישניות)
const playback = (parts) => parts.flat().filter(Boolean)
  .reduce((ms, p) => ms + 250 + (p.startsWith('t-') ? p.length * TTS_MS_PER_CHAR : SHORT_FILES.has(p) ? 600 : 2000), 0);

const last = (v) => (Array.isArray(v) ? v[v.length - 1] : v);
const range = (n) => Array.from({ length: n }, (_, i) => i + 1);
const pct = (acc) => Math.round((Number(acc) || 0) * 100);
const round = (n) => Math.round(Number(n) || 0);

// ---------- פענוח הבקשה ----------
// לא משתמשים ב-req.query / req.body: ימות שולחת את כל ערכי השיחה בכל בקשה, ומשתנה שחוזר הרבה פעמים
// "נשבר" אצל qs (מעל 20 מופעים הוא הופך מרשימה לאובייקט) ויש מגבלה של 1000 מפתחות. כאן – תמיד המופע האחרון, כמחרוזת
function parseParams(req) {
  const map = new Map();
  const add = (text) => {
    if (!text) return;
    for (const [k, v] of new URLSearchParams(text)) map.set(k, v);   // מופע מאוחר דורס מוקדם
  };
  const url = req.originalUrl || req.url || '';
  const qi = url.indexOf('?');
  add(qi >= 0 ? url.slice(qi + 1) : '');
  if (typeof req.rawBody === 'string') add(req.rawBody);
  else if (req.body && typeof req.body === 'object') {
    for (const [k, v] of Object.entries(req.body)) {
      const x = last(v);
      if (typeof x === 'string' || typeof x === 'number') map.set(k, String(x));
    }
  }
  return map;
}

// שמות המשתנים: <סוג>_<מספר שאלה>_<מונה> / wait_<מונה> / icon_<מונה> / code_<מונה> / boom_<שאלה>_<מונה> / mine_<שאלה>_<מונה> / team_<שאלה>_<מונה>
const VAR_RE = /^(ans|num|wrd|vote|est|wait|icon|code|boom|mine|team|group)_(?:(\d+)_)?(\d+)$/;
const PREFIX_KIND = { ans: 'answer', num: 'number', wrd: 'word', vote: 'vote', est: 'estimate' };
function ourVars(params) {
  const out = [];
  for (const k of params.keys()) {
    const m = k.match(VAR_RE);
    if (m) out.push({ name: k, prefix: m[1], qid: m[2] ? Number(m[2]) : null, seq: Number(m[3]) });
  }
  return out;
}

// ---------- יומן אבחון ----------
// כל בקשה נרשמת לקובץ data/yemot-log/<תאריך>.jsonl, ו-500 האחרונות לכל משחק נשמרות בזיכרון לעמוד המנחה.
// הקבצים נשמרים 90 יום ונמחקים אוטומטית (pruneLogs למטה). "ניקוי היומן" של משחק רק מסתיר מהלקוח (routes/games.js)
const LOG_DIR = path.join(DATA_DIR, 'yemot-log');
fs.mkdirSync(LOG_DIR, { recursive: true });
const recent = new Map();   // gameId → [אירועים]
function logEvent(ev) {
  const day = localDate();
  fs.appendFile(path.join(LOG_DIR, `${day}.jsonl`), JSON.stringify(ev) + '\n', () => {});
  const key = ev.game ?? 0;
  if (!recent.has(key)) recent.set(key, []);
  const list = recent.get(key);
  list.push(ev);
  if (list.length > 500) list.splice(0, list.length - 500);
}
const logFor = (gameId) => recent.get(Number(gameId)) || [];
// סוף הקובץ בלבד: באירוע גדול היומן של יום אחד מגיע למאות מ"ב, וקריאה של כולו הייתה מעכבת את העלייה של השרת באמצע משחק
function tail(file, max) {
  const fd = fs.openSync(file, 'r');
  try {
    const size = fs.fstatSync(fd).size;
    const buf = Buffer.alloc(Math.min(size, max));
    fs.readSync(fd, buf, 0, buf.length, size - buf.length);
    return buf.toString('utf8');
  } finally { fs.closeSync(fd); }
}
// אחרי אתחול השרת: היומן בזיכרון נטען מהקובץ של היום, כדי שהמנחה תראה גם מה שקרה לפני האתחול
try {
  const file = path.join(LOG_DIR, `${localDate()}.jsonl`);
  if (fs.existsSync(file)) {
    for (const line of tail(file, 3 * 1024 * 1024).split('\n').slice(-5000)) {
      if (!line) continue;
      try {
        const ev = JSON.parse(line);
        const key = ev.game ?? 0;
        if (!recent.has(key)) recent.set(key, []);
        recent.get(key).push(ev);
      } catch { /* שורה חתוכה */ }
    }
    for (const list of recent.values()) if (list.length > 500) list.splice(0, list.length - 500);
  }
} catch (err) { console.error('yemot log load', err); }

// ---------- הבקשה ----------
router.all('/', (req, res) => {
  const t0 = Date.now();
  const p = parseParams(req);
  res.type('text/plain; charset=utf-8');

  if (TOKEN && !safeEqual(p.get('token') || '', TOKEN) && !(req.session && req.session.admin)) {
    return res.status(403).send(HANGUP);
  }
  const callId = p.get('ApiCallId');
  if (!callId) return res.status(400).send('missing ApiCallId');

  if (p.get('hangup') === 'yes') {
    const st0 = calls.get(callId);
    logEvent({ t: t0, call: callId, phone: st0 && st0.phone, game: st0 && st0.gameId, ev: 'hangup' });
    calls.delete(callId);
    if (st0 && st0.gameId && st0.playerId) game.dropPresence(st0.gameId, st0.playerId);
    return res.send('');
  }

  const vars = ourVars(p);
  let st = calls.get(callId);
  let recovered = false;
  if (!st) {
    const raw = String(p.get('ApiPhone') || '').replace(/\D/g, '');
    const digits = normPhone(raw);
    st = { phone: digits || 'anon-' + callId, rawPhone: raw, expect: null, attempts: 0, waits: 0, told: new Set(), boomN: 0, iconN: 0, seq: 0, done: new Set() };
    calls.set(callId, st);
    // שיחה שכבר באמצע (יש בה ערכים שלנו) אבל השרת לא מכיר אותה = השרת אותחל. ממשיכים בלי לבקש קוד
    if (vars.length) {
      st.seq = Math.max(...vars.map((v) => v.seq));
      st.iconN = st.seq;
      const found = digits ? game.resumeForPhone(digits, [raw]) : null;
      if (found) {
        st.gameId = found.gameId;
        st.playerId = found.playerId;
        st.told.add('lobby');
        recovered = true;
      }
    }
  }
  st.lastSeen = Date.now();

  // איזו הקשה הגיעה עכשיו: המשתנה שביקשנו. אם הוא לא קיים בבקשה (המצב אבד) – המשתנה הכי חדש שעוד לא טופל
  let expected = st.expect;
  let raw;
  if (expected && p.has(expected.name)) raw = p.get(expected.name);
  else {
    const cand = vars.filter((v) => v.seq > 0 && !st.done.has(v.name)
      && (v.prefix in PREFIX_KIND || v.prefix === 'wait' || (recovered && (v.prefix === 'mine' || v.prefix === 'team'))))
      .sort((a, b) => b.seq - a.seq)[0];
    if (cand && (recovered || (expected && expected.kind !== 'guess' && expected.kind !== 'tguess'))) {
      expected = recoverExpect(st, cand);
      if (expected) raw = p.get(cand.name);
    }
  }
  if (expected && st.done.has(expected.name)) { raw = undefined; st.dup = true; }   // בקשה חוזרת – כבר טופל
  if (expected && raw !== undefined) st.done.add(expected.name);
  st.expect = expected;
  st.note = null;

  let out;
  try {
    out = step(st, raw);
    st.errors = 0;
  } catch (err) {
    // תקלה רגעית: לא מנתקים את המתקשר – מעבירים להמתנה, וימות תפנה שוב בעוד כמה שניות.
    // רק אחרי 5 תקלות רצופות באותה שיחה – ניתוק (כדי לא להשאיר מתקשר תקוע לנצח)
    console.error('yemot error', err);
    st.note = 'error: ' + err.message;
    st.errors = (st.errors || 0) + 1;
    if (st.errors >= 5) out = say([t('אירעה תקלה במערכת')]) + HANGUP;
    else {
      st.expect = { kind: 'wait', name: `wait_${++st.seq}` };
      out = read(t('רגע אחד'), st.expect.name, { sec: WAIT_SEC });
    }
  }
  res.send(out);
  // מי מחובר כרגע (לטבלת המחוברים ולהודעה "חזר/ה למשחק" במסך) – בזיכרון בלבד, לא משפיע על המשחק
  try {
    if (st.gameId && st.playerId) {
      if (out.includes(HANGUP)) game.dropPresence(st.gameId, st.playerId);
      else game.touchPresence(st.gameId, st.playerId);
    }
  } catch (err) { console.error('presence', err); }
  logEvent({
    t: t0, ms: Date.now() - t0, call: callId, phone: st.phone, player: st.playerId ?? null, game: st.gameId ?? null,
    method: req.method, urlLen: (req.originalUrl || '').length, bodyLen: (req.rawBody || '').length, keys: p.size,
    var: expected ? expected.name : null, value: raw ?? null, recovered: recovered || undefined, dup: st.dup || undefined,
    note: st.note, next: st.expect ? st.expect.name : null, reply: out.slice(0, 160),
  });
  st.dup = false;
});

// משחזר "מה ביקשנו" משם המשתנה עצמו (כשהמצב בזיכרון אבד או נדרס)
function recoverExpect(st, v) {
  if (v.prefix === 'wait') return { kind: 'wait', name: v.name };
  if (v.prefix === 'mine') return { kind: 'pick', name: v.name, qid: v.qid };
  if (v.prefix === 'team') return { kind: 'tguess', name: v.name, qid: v.qid };   // בלי max – הניחוש נקלט כמו שהוא
  const kind = PREFIX_KIND[v.prefix];
  if (!kind || !st.gameId) return null;
  const item = game.items(st.gameId).find((i) => i.question_id === v.qid);
  if (!item) return null;
  return { kind, name: v.name, qid: v.qid, n: kind === 'word' ? game.wordLen(item.question) : item.question.options.length };
}

function receipt(kind, r, shown) {
  if (r.status === 'ok') {
    return kind === 'vote' ? `קלטנו את הצבעתך לתשובה ${shown}`
      : kind === 'answer' ? `קלטנו את תשובה ${shown}`
      : kind === 'word' ? 'קלטנו את התשובה'
      : `קלטנו את המספר ${shown}`;
  }
  return r.status === 'duplicate' ? 'כבר ענית על שאלה זו'
    : r.status === 'eliminated' ? 'הודחת ואינך יכול לענות כרגע'
    : r.status === 'spectator' ? 'תוכלו לשחק מהפרק הבא'
    : r.status === 'invalid' ? 'ההקשה אינה תקינה'
    : 'הזמן לשאלה זו הסתיים';
}

// מה שומע מי שהודח עכשיו – לפי הגדרת המשחק
function elimWords(g) {
  return game.settingsOf(g).eliminated_mode === 'gallery'
    ? [t('הודחת ועברת ליציע'), t('אפשר להמשיך לענות על השאלות מהיציע')]
    : [t('הודחת. נתראה בפרק הבא'), t('אפשר להישאר על הקו ולהמתין')];
}

// מצב שקט: בלי משוב מלא – רק מי שהודח בשאלה הזו שומע מה קורה איתו (פעם אחת)
function quietElimNotice(st, g, ch, list, item, out) {
  const key = `rev:${ch.id}:${item.index}`;
  if (st.told.has(key)) return;
  const no = game.itemNo(list, item);
  const { cp } = game.playerStatus(g, st.playerId);
  if (!(cp && cp.eliminated_at === no && cp.eliminated_reason === 'score')) return;
  st.told.add(key);
  const said = out.indexOf(t('הודחת'));
  if (said >= 0) out.splice(said, 1);
  out.push(...elimWords(g));
}

const TREND_WORD = { warmer: 'התחממת', colder: 'התקררת', same: 'אותו דבר' };

// משוב אחרי חשיפה – פעם אחת לכל פריט
function feedback(st, g, ch, list, item, out) {
  const key = `rev:${ch ? ch.id : 0}:${item.index}`;
  if (st.told.has(key)) return;
  st.told.add(key);
  const no = game.itemNo(list, item);
  const { status, cp } = game.playerStatus(g, st.playerId);
  const elimHere = Boolean(cp && cp.eliminated_at === no && cp.eliminated_reason === 'score');
  const wasIn = status === 'active' || status === 'gallery' || elimHere;
  if (!wasIn) return;
  const q = item.question;

  if (q.type === 'poll') {
    const pr = game.pollResult(g.id, item);
    out.push(t(`${round(pr.actual)} אחוז בחרו בתשובה ${pr.ask_option}`));
  }
  const kind = q.type === 'poll' ? 'estimate' : 'answer';
  const a = game.getAnswer(g.id, q.id, st.playerId, kind) || game.getAnswer(g.id, q.id, st.playerId, 'gallery');
  if (a) {
    out.push(t(`${bandOf(a.accuracy).name}!`), t(`דיוק ${pct(a.accuracy)} אחוז`), t(`קיבלת ${round(a.points)} נקודות`));
  } else {
    out.push(t('לא נקלטה תשובה לשאלה זו'));
  }
  // פרק קבוצתי (docs/SPEC-modes.md סעיף 9): הנקודות הולכות לקבוצה – מודיעים מי ניצחה בשאלה. אין הדחות, אז בלי "שרדת"
  const tr = game.isTeamChapter(game.settingsOf(g), item.chapter) ? game.teamRoundOf(g, item.index) : null;
  if (tr) {
    out.push(t(tr.team === 'fire' ? 'קבוצת האש ניצחה בשאלה' : tr.team === 'ice' ? 'קבוצת הקרח ניצחה בשאלה' : 'תיקו בין הקבוצות'));
    return;
  }
  if (elimHere) {
    out.push(...elimWords(g));
  } else if (status === 'active') {
    out.push(t('שרדת'));
  }
}

function chapterEndNews(st, g, ch, out) {
  const key = `end:${ch.id}`;
  if (st.told.has(key)) return;
  st.told.add(key);
  const stand = game.playerStanding(g.id, st.playerId);
  // בשדה מוקשים שהכריע את הפרק – כל השורדים מנצחים
  const winners = game.chapterWinners(ch);
  if (winners.includes(st.playerId)) {
    if (!out.some((m) => m.includes('ניצחת בפרק'))) out.push(t('ניצחת בפרק!'));
  } else if (winners.length) {
    const rows = game.playerRows(g);
    const names = winners.map((id) => rows.find((r) => r.id === id)).filter(Boolean).map((r) => r.name);
    if (names.length === 1) out.push(t(`המנצח בפרק ${names[0]}`));
    else if (names.length) out.push(t(`המנצחים בפרק ${names.join(' ו')}`));
  }
  out.push(t(`מקומך ${stand.rank} בטבלת הערב`), t(`יש לך ${round(stand.evening_score)} נקודות`));
}

function questionIntro(item, no, kind) {
  const q = item.question;
  const parts = [];
  if (kind === 'vote') {
    parts.push(t('שאלת סקר'));
    if (READ_QUESTION) { parts.push(t(q.text)); q.options.forEach((o, i) => parts.push(t(`${i + 1} ${optLabel(o, i)}`))); }
    parts.push(t('הקישו את בחירתכם'));
  } else if (kind === 'estimate') {
    const opt = q.options[(q.ask_option || 1) - 1];
    parts.push(t('הערכה!'), t(`כמה אחוז בחרו בתשובה ${q.ask_option || 1}?`));
    if (READ_QUESTION && opt) parts.push(t(opt.text));
    parts.push(t('הקישו מספר וסיימו בסולמית'));
  } else if (q.type === 'number') {
    parts.push(t(`שאלה ${no}`));
    if (READ_QUESTION) parts.push(t(q.text));
    if (q.unit) parts.push(t(`התשובה ב${q.unit.replace(/^ב/, '')}`));
    parts.push(t('הקישו את המספר וסיימו בסולמית'));
  } else if (kind === 'word') {
    parts.push(t(`שאלה ${no}`));
    if (READ_QUESTION) parts.push(t(q.text));
    parts.push(t(wordPrompt(game.wordLen(q))));
  } else {
    parts.push(t(`שאלה ${no}`));
    if (READ_QUESTION) { parts.push(t(q.text)); q.options.forEach((o, i) => parts.push(t(`${i + 1} ${optLabel(o, i)}`))); }
    parts.push(t(`הקישו 1 עד ${q.options.length}`));
  }
  return parts;
}

// איזו הקשה מצופה עכשיו בשלב הפתוח: answer | number | word | vote | estimate | null
function openKind(g, q) {
  if (!q || g.status !== 'live') return null;
  if (g.q_state === 'est_open') return 'estimate';
  if (g.q_state !== 'open') return null;
  return q.type === 'poll' ? 'vote' : q.type === 'number' ? 'number' : q.type === 'word' ? 'word' : q.type === 'choice' ? 'answer' : null;
}

// מספר שהגיע מהטלפון: האם ייתכן שחלון ההקשה נגמר באמצע (בלי סולמית), כך שאולי חסרות בו ספרות.
// ימות שולחת את מה שהוקש בסוף חלון של expected.sec שניות. ערך שהגיע לפני סוף החלון הראשון – בוודאי הסתיים בסולמית;
// ערך שלא הגיע סמוך לסוף של חלון – הסתיים בסולמית או אחרי הפסקה מלאה בהקשה
function maybeCut(expected) {
  if (!expected.at || !expected.sec) return true;        // המצב שוחזר אחרי אתחול השרת – לא ידוע
  const ms = Date.now() - expected.at;
  const win = expected.sec * 1000;
  if (ms < win) return false;
  return Boolean(expected.spoken) || ms % win < CUT_EDGE_MS;   // הושמעה הודעה לפני החלון – לא ידוע מתי הוא התחיל
}

// מספר שאולי נקטע: נקלט מיד (מי שהקיש סולמית לא מחכה), ועוד רגע ממתינים לספרות נוספות שישלימו אותו (game.amend).
// false = אין למה או אין זמן לחכות – קליטה רגילה
const MORE_MS = (MORE_SEC + 4) * 1000;   // כולל השמעת "נקלט" והרשת
function takeCut(st, g, q, kind, digits, out) {
  const left = g.q_opened_at + q.time_limit_sec * 1000 - Date.now();
  if (left < (MORE_SEC + 2) * 1000 || digits.length >= 9) return false;
  // יש בו כבר לפחות כמו ספרות התשובה: כמעט בוודאי שלם, ולכן לא מעכב את סגירת השאלה
  const full = kind === 'number' ? digits.length >= String(Math.trunc(Number(q.answer_value) || 0)).length : digits.length >= 2;
  const r = game.submit(g.id, st.playerId, q.id, kind === 'number' ? 'answer' : 'estimate', Number(digits), { moreMs: MORE_MS, full });
  st.note = `submit ${kind} ${Number(digits)}: ${r.status}`;
  if (r.status === 'ok') st.held = { qid: q.id, kind, digits };
  out.push(QUIET ? quietReceipt('number', r) : t(receipt('number', r, Number(digits))));
  return true;
}

// האם ההקשה הבאה שהשחקן יתבקש לה היא מספר (שאלה מספרית / הערכה בסקר). אז כבר ההמתנה אוספת מספר שלם,
// כי מי שמתחיל להקיש לפני שהטלפון עבר לשאלה היה נקטע אחרי ספרה אחת.
// נקרא רק כשהטלפון עובר להמתנה – כלומר בשאלה הפתוחה (אם יש) השחקן כבר ענה, או שאינו יכול לענות
// שאלת בום שמנחשים בה מספר או מילה (לא שדה מוקשים)
const isGuessBoom = (item) => Boolean(item && item.question.type === 'boom');
// מחזיר כמה ספרות אוספים: 9 – מספר (עד סולמית), בום – בדיוק האורך שלו (נשלח מיד), 0 – לא מספר
function nextIsNumber(g, list, item) {
  if (g.status !== 'live') return 0;
  if (item && item.question.type === 'poll' && ['open', 'closed', 'est_show'].includes(g.q_state)) return 9;   // אחרי ההצבעה – ההערכה
  const next = item && ['idle', 'media', 'intro', 'show', 'options'].includes(g.q_state) ? item : list[g.current_q_index + 1];
  if (isGuessBoom(next)) return Math.min(9, game.boomDigits(g.id, next));
  return next && ['number', 'word'].includes(next.question.type) ? 9 : 0;   // מילה ובום – כמה ספרות ברצף
}

// מה שומע מי שהקיש כשאין שאלה פתוחה: מוקדם מדי – "לא נקלט נסה שוב". מי שלא יעזור לו לנסות שוב – תגובה אחרת
function noQuestionReply(st, g, q) {
  if (g.status === 'ended') return null;                  // ממילא נאמר לו שהמשחק הסתיים
  const { status, cp, ch } = game.playerStatus(g, st.playerId);
  if (g.status !== 'live' || !ch || ch.status !== 'live') return TRY_AGAIN;   // לפני המשחק / בין פרקים
  const no = QUIET ? NACK : t('ההקשה לא נקלטה');
  if (g.q_state === 'boom' && status !== 'active') return no;                  // צופה בבום
  if (status === 'spectator') return t('תוכלו לשחק מהפרק הבא');
  if (status === 'eliminated' && cp.eliminated_reason === 'score') return t('הודחת');
  // הזמן נגמר (בסקר, אחרי ההצבעה עוד מחכה שלב ההערכה – ולכן זה "מוקדם מדי")
  if (g.q_state === 'est_closed' || (g.q_state === 'closed' && q && q.type !== 'poll')) return no;
  return TRY_AGAIN;
}

// הקשה שהגיעה בזמן "המתנה" – נקלטת כתשובה לשאלה הפתוחה.
// whole: ידוע שהשחקן סיים להקיש (סולמית), ולכן מספר אפשר לקלוט כתשובה סופית. cut: אולי נקטע באמצע (ראו maybeCut).
// כל הקשה שלא נקלטת מקבלת תגובה – חוץ ממספר שהשחקן עוד באמצע הקשתו
function earlyPress(st, g, digits, out, { whole = false, cut = false } = {}) {
  if (!digits) return;
  const item = game.currentItem(g);
  const q = item && item.question;
  const kind = openKind(g, q);
  const tell = (k, r, shown) => out.push(QUIET ? quietReceipt(k, r) : t(receipt(k, r, shown)));
  if (!kind) {
    st.note = `press "${digits}" while waiting – no open question`;
    const reply = noQuestionReply(st, g, q);
    if (reply) out.push(reply);
    return;
  }
  if (kind === 'answer' || kind === 'vote') {
    const d = Number(digits.slice(-1));
    if (!(d >= 1 && d <= q.options.length)) { st.note = `early press "${digits}" – invalid digit`; out.push(QUIET ? NACK : t(`הקישו מספר בין 1 ל-${q.options.length}`)); return; }
    const r = game.submit(g.id, st.playerId, q.id, kind, d);
    st.note = `early submit ${kind} ${d}: ${r.status}`;
    tell(kind, r, d);
    return;
  }
  // שאלת מילה: נקלט רק אם הוקשו בדיוק N ספרות. אחרת – "נסו שוב" (הטלפון עובר מיד לשאלה הפתוחה)
  if (kind === 'word') {
    const n = game.wordLen(q);
    if (digits.length !== n) { st.note = `early press "${digits}" on word question – not ${n} digits`; out.push(TRY_AGAIN); return; }
    const r = game.submit(g.id, st.playerId, q.id, 'answer', digits);
    st.note = `early submit word ${digits}: ${r.status}`;
    if (r.status === 'invalid') out.push(QUIET ? NACK : t(wordInvalid(n)));
    else tell('word', r);
    return;
  }

  // מי שהודח / צופה לא יכול לענות – אומרים לו, ולא שומרים ספרות
  const { status } = game.playerStatus(g, st.playerId);
  if (status === 'eliminated' || status === 'spectator') {
    st.note = `early press "${digits}" on number question: ${status}`;
    tell('number', { status });
    return;
  }
  // שאלה מספרית / הערכה, ולא בטוח שהמספר שלם (ספרה אחת, או שהזמן נגמר באמצע ההקשה): לא קולטים – מספר חתוך
  // היה ננעל כתשובה שגויה. הטלפון עובר מיד לשאלה הפתוחה, והשחקן משלים את המספר
  // הספרות שהוקשו בהמתנה נשמרות כתחילת המספר: אם המשך המספר מגיע מיד (הקלדה רציפה) – מחברים.
  // אם הוא מגיע אחרי הפסקה – השחקן הקליד מחדש את כל המספר, והספרה המוקדמת נזנחת
  if (!whole) {
    // כבר ענה על השאלה הזו – לא שומרים תחילת מספר (הטלפון ממילא לא יחזור לשאלה), ואומרים לו שכבר ענה
    const stored = kind === 'number' ? 'answer' : 'estimate';
    if ([stored, 'gallery'].some((k) => game.getAnswer(g.id, q.id, st.playerId, k))) {
      st.note = `early press "${digits}" on number question: duplicate`;
      tell('number', { status: 'duplicate' });
      return;
    }
    if (cut) {
      if (takeCut(st, g, q, kind, digits, out)) return;    // אין זמן לחכות – ממשיכים לקליטה
    } else {
      st.numPrefix = { qid: q.id, kind, digits, at: Date.now() };
      st.note = `early press "${digits}" on number question – kept as prefix`;
      return;
    }
  }
  const n = Number(digits);
  const r = game.submit(g.id, st.playerId, q.id, kind === 'number' ? 'answer' : 'estimate', n);
  st.note = `early submit ${kind} ${n}: ${r.status}`;
  tell('number', r, n);
}

// קליטת ההקשה האחרונה
// סוף דו־קרב בונוס (הפרק ממשיך): מי ניצח, פעם אחת לכל בום
function boomEndNews(st, g, ch, item, out) {
  const key = `boomend:${ch.id}:${item.index}`;
  if (st.told.has(key)) return;
  st.told.add(key);
  if (item.question.type === 'mines') {
    // שדה מוקשים: כל השורדים מתחלקים בנקודות
    const mine = game.getAnswer(g.id, item.question_id, st.playerId, 'bonus');
    out.push(...(mine ? [t('שרדת בשדה המוקשים!'), t(`קיבלת ${round(mine.points)} נקודות`)] : [t('שדה המוקשים הסתיים')]));
    out.push(t('הפרק ממשיך'));
    return;
  }
  const s = game.settingsOf(g);
  const w = game.boomWinner(g, item, ch, s);
  if (w === st.playerId) {
    if (!out.some((m) => m.includes('ניצחת בבום'))) out.push(t('ניצחת בבום!'), t(`קיבלת ${s.boom_bonus} נקודות`));
  } else if (w) {
    const p = game.playerRows(g).find((r) => r.id === w);
    if (p) out.push(t(`המנצח בבום ${p.name}`));
  }
  out.push(t('הפרק ממשיך'));
}

// הקשה בשדה מוקשים (גם כשהגיעה בזמן המתנה, רגע לפני שהטלפון עבר ל"תורך")
function minesPick(st, g, value, out) {
  const digits = String(value ?? '').replace(/\D/g, '');
  const r = game.minesPress(g.id, st.playerId, Number(digits.slice(-1)));
  st.note = `mines pick "${value}": ${r.status}`;
  if (r.status === 'safe') out.push(QUIET ? ACK : t('נכון! בוער'));
  else if (r.status === 'mine') out.push(t('מוקש! קפאת'));
  else if (r.status === 'invalid') out.push(QUIET ? NACK : t('הקישו ספרה 1 עד 9'));
  else if (r.status === 'wait') out.push(QUIET ? NACK : t('עוד לא תורך'));
  else if (r.status === 'out') out.push(t('קפאת'));
  else out.push(QUIET ? NACK : t('ההקשה לא נקלטה'));
}

// שדה מוקשים: מה הטלפון עושה עכשיו (m = game.minesPhone). מחזיר תשובה לימות, או null – ממשיכים להמתנה הרגילה
function minesReply(st, g, ch, item, m, status, out) {
  const q = item.question;
  const key = `${ch.id}:${item.index}`;
  if (m.role === 'turn') {
    const early = out.filter((x) => x === TRY_AGAIN);
    const parts = out.filter((x) => x !== TRY_AGAIN);
    const turnKey = `${key}:${m.turn}`;
    const name = `mine_${q.id}_${++st.seq}`;
    st.expect = { kind: 'pick', name, qid: q.id };
    let sec;
    if (st.minesAsked === turnKey) {
      // אותו תור (הקשה לא תקינה / "אין הקשה" מוקדם מדי): רק הזמן שנשאר, בלי להאריך
      const keep = st.minesKeep ?? m.left_ms ?? m.sec * 1000;
      sec = Math.max(2, Math.ceil(keep / 1000));
      if (!parts.length) parts.push(QUIET ? SILENCE : t('הקישו ספרה 1 עד 9'));
    } else {
      st.minesAsked = turnKey;
      if (!QUIET && !st.told.has(`mines:${key}`)) {
        st.told.add(`mines:${key}`);
        parts.push(t('שדה מוקשים! תורך'), t('הקישו ספרה 1 עד 9'));
      } else parts.push(t('תורך'));
      // הטלפון מוכן רגע לפני שהמסך מציג "תורך" – הזמן הזה לא על חשבון השחקן
      sec = m.sec + Math.ceil(m.lead_ms / 1000);
      game.minesPrompted(g.id, st.playerId, m.lead_ms + playback([...early, ...parts]));
    }
    st.minesKeep = null;
    return say(early) + read(msgs(...parts), name, { max: 1, min: 1, sec, blockZero: false, tries: 1 });
  }
  if (m.role === 'next' || m.role === 'play') {
    // בשדה וממתינים לתור: המתנות קצרות, ולפני התור – בדיוק עד שהמסך עומד להציג "תורך"
    if (!QUIET && !st.told.has(`mines:${key}`)) {
      st.told.add(`mines:${key}`);
      out.push(t('שדה מוקשים!'), t('המתינו לתורכם'));
    }
    const ms = m.role === 'next' ? m.wait_ms : MINES_POLL_SEC * 1000;
    st.expect = { kind: 'wait', name: `wait_${++st.seq}` };
    return say(out) + read(SILENCE, st.expect.name, { sec: Math.max(1, Math.min(WAIT_SEC, Math.ceil(ms / 1000))), tries: 1 });
  }
  if (m.role === 'watch') {
    const { cp } = game.playerStatus(g, st.playerId);
    if (!st.told.has(`boomwatch:${key}`) && cp && cp.eliminated_reason === 'draw') {
      st.told.add(`boomwatch:${key}`);
      if (game.settingsOf(g).squads) out.push(t('נציג אחד מכל קבוצה עולה עכשיו לשדה המוקשים'));
      else out.push(t('ההגרלה בחרה הפעם בשחקנים אחרים'), t('שדה המוקשים מתחיל. צופים בגמר'));
    }
    if (!QUIET && !st.told.has(`boomwatch:${key}`) && status !== 'eliminated') {
      st.told.add(`boomwatch:${key}`);
      out.push(t('שדה המוקשים מתחיל. צופים בגמר'));
    }
  }
  return null;   // out (קפא) / watch – ממתינים כמו כולם
}

// ---------- שאלה קבוצתית ("אש נגד קרח") ----------
// "אתם בקבוצת האש" – גם במצב שקט, פעם אחת לכל שיבוץ (במצב "גורל" – לכל שאלה קבוצתית, כי לפני כל אחת יש הגרלה).
// נאמר בכרטיס הסבב (show) או בתחילת הסבב – לא בשלב ההגרלה, כדי לא להקדים את האנימציה במסך. מי שצופה בסבב (רק פעילים) – לא
function teamIntro(st, g, item, status, out) {
  const team = game.teamOf(g.id, st.playerId);
  if (!team) return;
  const s = game.settingsOf(g);
  if (s.team_who === 'active' && status !== 'active') return;
  const key = `${g.id}:${team}:${s.team_mode === 'draw' ? item.index : ''}`;
  if (st.teamSaid === key) return;
  st.teamSaid = key;
  out.push(t(`אתם ב${TEAM_NAMES[team]}`));
}

// הקשה בזמן סבב חי, כשהטלפון עוד היה בהמתנה (לא נקלטת כניחוש – ייתכן שנקטעה באמצע)
function teamWaitPress(st, g, value, out) {
  const tp = game.teamPhone(g.id, st.playerId);
  st.note = `press "${value}" while waiting – team round (${tp ? tp.role : 'closed'})`;
  if (tp && tp.role === 'play' && tp.done) out.push(t(QUIET ? 'כבר ענית' : 'כבר ניחשת בסבב הזה'));   // ניחוש אחד לשחקן
  else if (tp && tp.role === 'play') out.push(TRY_AGAIN);      // הטלפון עובר מיד לסבב – מקישים שוב

  else out.push(QUIET ? NACK : t(tp ? 'הפעם צופים בסבב' : 'ההקשה לא נקלטה'));
}

// ניחוש שאולי נקטע: פחות ספרות מהמקסימום, והגיע סמוך לסוף החלון (ימות שולחת את מה שהוקש כשהחלון נגמר)
function teamCut(expected, len) {
  if (!expected.at || !expected.sec || !expected.max || len >= expected.max) return false;
  return Date.now() - expected.at >= expected.sec * 1000 - TEAM_CUT_SLACK_MS;
}

function teamInput(st, g, expected, value, out) {
  const empty = value === undefined || value === null || value === '' || value === EMPTY;
  const typed = empty ? '' : String(value).replace(/\D/g, '');
  const held = st.teamHeld;
  st.teamHeld = null;
  const prefix = expected.more && held && held.qid === expected.qid ? held.digits : '';
  const digits = prefix + typed;
  if (!digits) { st.note = 'team: no press in this window'; return; }
  // ניחוש שאולי נקטע: מחכים עוד רגע לספרות נוספות (אם נשאר זמן בסבב), ואז מחברים
  if (!expected.more && teamCut(expected, typed.length)) {
    const tp = game.teamPhone(g.id, st.playerId);
    if (tp && tp.role === 'play' && tp.question_id === expected.qid && tp.left_ms > (MORE_SEC + 1) * 1000) {
      st.teamHeld = { qid: expected.qid, digits };
      st.note = `team guess "${digits}" at the end of the window – waiting for more digits`;
      return;
    }
  }
  const r = game.teamGuess(g.id, st.playerId, digits);
  st.note = `team guess ${digits}${prefix ? ` (joined "${prefix}")` : ''}: ${r.status}`;
  // ניחוש אחד לשחקן: אישור בלבד (החום נחשף בסוף הסבב); ניחוש נוסף – "כבר ענית"
  if (r.status === 'duplicate') out.push(t(QUIET ? 'כבר ענית' : 'כבר ניחשת בסבב הזה'));
  else if (r.status === 'ok' && r.single) out.push(QUIET ? RECEIVED : t('הניחוש נקלט'));
  else if (r.status === 'win') out.push(t(`פגעת! הסבב ל${TEAM_NAMES[r.team]}!`));
  // מילת החום של הקבוצה (באש מתקרבים = "רותח", בקרח = "קפוא"); במצב לא שקט – גם המגמה
  else if (r.status === 'ok') out.push(t(QUIET ? r.band : [r.band, r.trend_word].filter(Boolean).join(' ')));
  else if (r.status === 'invalid') {
    out.push(QUIET ? NACK : t(expected.word ? `הקישו ${expected.max} ספרות 1 עד 9 לפי סדר האותיות` : 'יש להקיש מספר'));
  } else if (r.status === 'watch') out.push(QUIET ? NACK : t('הפעם צופים בסבב'));
  else out.push(QUIET ? NACK : t('הסבב הסתיים'));
}

// סבב חי: משתתף – חלון הקשה (ניחוש); צופה – null (ממתין כמו כולם)
function teamReply(st, g, ch, item, tp, out) {
  const q = item.question;
  const key = `${ch.id}:${item.index}`;
  if (tp.role !== 'play') {
    if (!QUIET && !st.told.has(`teamwatch:${key}`)) {
      st.told.add(`teamwatch:${key}`);
      out.push(t('הסבב הקבוצתי מתחיל. הפעם צופים'));
    }
    return null;
  }
  // ניחוש אחד לשחקן, וכבר ניחש – ממתין לסוף הסבב כמו כולם
  if (tp.done) {
    st.teamHeld = null;
    return null;
  }
  const word = tp.kind === 'word';
  const max = word ? tp.length : Math.min(9, tp.digits);
  const name = `team_${q.id}_${++st.seq}`;
  // המשך של ניחוש שאולי נקטע (ראו teamInput): עוד MORE_SEC שניות לספרות שחסרות
  const held = st.teamHeld && st.teamHeld.qid === q.id ? st.teamHeld : null;
  if (held && held.digits.length < max) {
    st.expect = { kind: 'tguess', name, qid: q.id, max, word, more: true };
    return say(out) + read(SILENCE, name, { max: max - held.digits.length, min: 1, sec: MORE_SEC, tries: 1 });
  }
  st.teamHeld = null;
  const early = out.filter((x) => x === TRY_AGAIN);
  const parts = out.filter((x) => x !== TRY_AGAIN);   // המשוב בתוך ה-read: אפשר להקיש את הניחוש הבא כבר בזמן ההשמעה
  if (!QUIET && !st.told.has(`team:${key}`)) {
    st.told.add(`team:${key}`);
    parts.push(t('סבב קבוצתי!'));
    if (READ_QUESTION) parts.push(t(q.text));
    if (tp.single) parts.push(t('ניחוש אחד לכל שחקן'));
    parts.push(t(word ? wordPrompt(max) : 'הקישו מספר וסולמית'));
  }
  if (!parts.length) parts.push(SILENCE);
  // חלון קצר (גם בלי הקשה הטלפון חוזר לשרת) – ולא אחרי סוף הסבב
  const sec = Math.max(2, Math.min(TEAM_SEC, Math.ceil(tp.left_ms / 1000) + 1));
  st.expect = { kind: 'tguess', name, qid: q.id, max, word, sec, at: Date.now() + playback([...early, ...parts]) };
  return say(early) + read(msgs(...parts), name, { max, min: 1, sec, blockZero: false, tries: 1 });
}

// סוף הסבב (לא במצב שקט): איזו קבוצה לקחה ומה קיבלתי – פעם אחת לכל סבב
function teamEndNews(st, g, ch, out) {
  const r = game.teamResult(g.id, st.playerId);
  if (!r) return;
  const key = `teamend:${ch.id}:${r.round}`;
  if (st.told.has(key)) return;
  st.told.add(key);
  if (r.timeout && !r.single) out.push(t('נגמר הזמן'));
  if (r.single) {
    // ניחוש אחד: המנצחת לפי ממוצע הנקודות של הקבוצה
    if (!r.team) out.push(t('תיקו בין הקבוצות'));
    else out.push(t(`${TEAM_NAMES[r.team]} ניצחה בסבב`));
    if (r.points > 0) out.push(t(`קיבלת ${round(r.points)} נקודות`));
    else if (r.mine) out.push(t('נקודות מקבל רק מי שניחש בסבב'));
    return;
  }
  if (!r.team) { out.push(t('אף קבוצה לא ניחשה. אין מנצחת בסבב')); return; }

  // הפוגע כבר שמע "פגעת! הסבב לקבוצת…" – רק הנקודות
  if (r.timeout || r.hitter !== st.playerId) out.push(t(`${TEAM_NAMES[r.team]} ניצחה בסבב`));
  const pts = round(r.points) + round(r.bonus);
  if (pts > 0) out.push(t(`קיבלת ${pts} נקודות`));
  else if (r.mine === r.team) out.push(t('נקודות מקבל רק מי שניחש בסבב'));
}

// בום: הקשה שהגיעה כשהטלפון עוד לא היה בשלב הניחוש (בהמתנה, או תקוע בשאלה הקודמת).
// ספרה שנזרקת כאן מזיזה את כל הניחושים שאחריה (123 123 → 231 23…), ולכן שומרים אותה והיא מצטרפת להמשך (st.boomHeld).
// whole – הסתיים בסולמית. מחזיר false כשזה לא המקרה, ואז התגובה הרגילה
function boomEarly(st, g, digits, whole, out) {
  const item = game.currentItem(g);
  if (!digits || g.status !== 'live' || !isGuessBoom(item)) return false;
  if (game.playerStatus(g, st.playerId).status !== 'active') return false;
  const held = takeBoomHeld(st, item);
  const len = game.boomDigits(g.id, item);
  const all = held.length + digits.length > len && digits.length === len ? digits : (held + digits).slice(0, len);   // הקישו הכול מחדש
  const done = whole || all.length >= len;
  const open = g.q_state === 'boom' && game.boomHoldMs(g.id) <= 0;
  if (!done) { st.boomHeld = { qid: item.question_id, digits: all }; st.note = `boom "${all}" – waiting for more digits`; return true; }
  if (!open) return false;                                 // ניחוש שלם לפני שהבום נפתח – מוקדם מדי
  handleInput(st, g, { kind: 'guess', word: game.isWord(item) ? len : null }, all, out);
  return true;
}
function takeBoomHeld(st, item) {
  const h = st.boomHeld;
  st.boomHeld = null;
  return h && item && h.qid === item.question_id ? h.digits : '';
}

// תחילת מספר של אייקון, שממתינה להמשך שלו (הספרות מצטרפות ב-handleInput)
function holdIcon(st, digits, sec) {
  st.iconHeld = { digits, sec };
  st.note = `icon "${digits}" – waiting for more digits`;
}

// הקשה בזמן ההמתנה, כשמסך האייקונים כבר פתוח: זה האייקון, גם אם הטלפון עוד לא עבר לשלב הבחירה.
// ההמתנה קולטת לרוב ספרה אחת, ולכן שומרים אותה ומחכים בשקט להמשך. לפני תחילת הפרק אפשר גם להחליף אייקון שנבחר
function iconWaitPress(st, g, expected, value) {
  const ch = game.currentChapter(g);
  const live = g.status === 'live' && ch && ch.status === 'live';
  if (!game.isAvatarPick(g.id) || iconBusy(g) || (st.iconDone === g.id && live)) return false;
  const digits = String(value).replace(/\D/g, '').slice(0, ICON_DIGITS);
  if (!digits) return false;
  st.iconDone = null;
  holdIcon(st, digits, expected.num && !maybeCut(expected) ? 0 : NUM_SEC);   // 0 – הסתיים בסולמית, אין למה לחכות
  return true;
}

function handleInput(st, g, expected, value, out) {
  if (!expected) return;
  const empty = value === undefined || value === null || value === '' || value === EMPTY;
  if (expected.kind === 'icon') {
    const typed = empty ? '' : String(value).replace(/\D/g, '');
    const held = expected.more ? expected.held : '';
    if (!typed && !held) return;
    let digits = held + typed;
    // הקישו הכול מחדש ולא המשיכו: המספר המחובר לא קיים, או שההקשה החדשה מתחילה באותן ספרות
    if (held && typed && ((held.length > 1 && typed.startsWith(held)) || Number(digits) > game.ICONS.length)) digits = typed;
    // נשלח בלי סולמית כי החלון נגמר, ואולי באמצע המספר: מחכים עוד רגע לספרות נוספות
    if (!expected.more && game.isAvatarPick(g.id) && digits.length < ICON_DIGITS && maybeCut(expected)) { holdIcon(st, digits, MORE_SEC); return; }
    if (held && !game.isAvatarPick(g.id)) { digits = typed; if (!typed) { st.note = `icon ${held}: closed`; return; } }
    const r = game.pickIcon(g.id, st.playerId, Number(digits));
    st.note = `icon ${digits}: ${r.status}`;
    // מסך האייקונים כבר נסגר ושאלה נפתחה – ההקשה היא בעצם תשובה
    if (r.status === 'closed') { st.iconDone = g.id; earlyPress(st, g, digits, out, { whole: true }); return; }
    if (r.status === 'ok') { st.iconDone = g.id; out.push(t('האייקון נבחר בהצלחה')); }
    else if (r.status === 'taken') out.push(t('האייקון הזה כבר נבחר. בחרו מספר אחר'));
    else if (r.status === 'invalid') out.push(t(`הקישו מספר בין 1 ל-${game.ICONS.length}`));
    return;
  }
  if (expected.kind === 'guess') {
    const held = expected.held || '';   // ספרות שהוקשו לפני שהטלפון עבר לניחוש
    const typed = empty ? '' : String(value).replace(/\D/g, '');
    if (!typed && !held) {
      const r = game.boomTimeout(g.id, st.playerId);
      if (r.status === 'early') st.boomKeep = r.remainingMs; // תקלה בקו – לא מדיחים, ולא מאריכים את הזמן
      if (r.status === 'out' && !QUIET) out.push(t('הזמן עבר. הודחת'));
      return;
    }
    // מספר / בום מילה – הספרות כמו שהוקשו (במילה – בדיוק אורך המילה)
    const r = game.boomGuess(g.id, st.playerId, held + typed);
    st.note = `boom guess ${held + typed}${held ? ` (joined early "${held}")` : ''}: ${r.status}`;
    if (QUIET) {
      out.push(r.status === 'win' || r.status === 'ok' ? ACK : r.status === 'out' ? t('הודחת') : NACK);
      return;
    }
    if (r.status === 'win') out.push(t(r.round ? 'פגעת! ניצחת בבום!' : 'פגעת! ניצחת בפרק!'));
    else if (r.status === 'ok') out.push(t([bandOf(r.heat).name, TREND_WORD[r.trend]].filter(Boolean).join(' ')));
    else if (r.status === 'out') out.push(t('הודחת'));
    else if (r.status === 'invalid') out.push(t(expected.word ? wordInvalid(expected.word) : 'יש להקיש מספר'));
    else out.push(t('הבום הסתיים'));
    return;
  }
  if (expected.kind === 'pick') {
    if (empty) {
      const r = game.minesTimeout(g.id, st.playerId);
      st.note = `mines timeout: ${r.status}`;
      if (r.status === 'early') st.minesKeep = r.remainingMs; // תקלה בקו – לא מקפיאים, ולא מאריכים את הזמן
      if (r.status === 'out') out.push(t(QUIET ? 'קפאת' : 'הזמן עבר. קפאת'));
      return;
    }
    minesPick(st, g, value, out);
    return;
  }
  if (expected.kind === 'tguess') { teamInput(st, g, expected, value, out); return; }
  if (expected.kind === 'wait') {
    // הקשה שהגיעה בזמן ההמתנה, אבל שאלה כבר פתוחה (השחקן ראה אותה על המסך לפני שהטלפון הספיק לעבור לשאלה)
    if (empty) { st.boomHeld = null; return; }
    if (iconWaitPress(st, g, expected, value)) {
      if (st.iconHeld.sec) return;
      const { digits } = st.iconHeld;
      st.iconHeld = null;
      handleInput(st, g, { kind: 'icon', more: true, held: '' }, digits, out);
      return;
    }
    // שדה מוקשים: מי שתורו מתחיל ממש עכשיו (המסך כבר מציג "תורך") – ההקשה נקלטת. אחרים – "עוד לא תורך"
    if (g.q_state === 'boom' && game.minesPhone(g.id, st.playerId)) { minesPick(st, g, value, out); return; }
    // שאלה קבוצתית: בסבב החי – "נסו שוב" (הטלפון עובר מיד לסבב); לפני הסבב – מוקדם מדי; אחרי ההכרעה – לא נקלט
    if (g.status === 'live' && ['teams', 'show', 'team', 'team_end'].includes(g.q_state) && game.isTeam(game.currentItem(g))) {
      if (g.q_state === 'team') teamWaitPress(st, g, value, out);
      else {
        st.note = `press "${value}" while waiting – team item (${g.q_state})`;
        out.push(g.q_state === 'team_end' ? (QUIET ? NACK : t('הסבב הסתיים')) : TRY_AGAIN);
      }
      return;
    }
    // המתנה שאוספת מספר שלם: קולטים מיד, אלא אם ייתכן שההקשה נקטעה באמצע
    const cut = Boolean(expected.num) && maybeCut(expected);
    if (boomEarly(st, g, String(value).replace(/\D/g, ''), Boolean(expected.num) && !cut, out)) return;
    earlyPress(st, g, String(value).replace(/\D/g, ''), out, { whole: Boolean(expected.num) && !cut, cut });
    return;
  }
  if (!KINDS[expected.kind]) return;
  if (expected.kind === 'word') { wordInput(st, g, expected, value, out); return; }
  const isNum = expected.kind === 'number' || expected.kind === 'estimate';
  const typed = empty ? '' : String(value).replace(/\D/g, '');
  const curItem = game.currentItem(g);
  const curQ = curItem && curItem.question;
  const curKind = openKind(g, curQ);
  // הטלפון עוד "תקוע" בשאלה קודמת, אבל המשחק כבר עבר הלאה: ההקשה שייכת למה שעל המסך עכשיו.
  // מספר שהוקש לשאלה קודמת – רק לשאלה שגם בה מקישים מספר (שלא יהפוך בטעות לבחירה בתשובה)
  if (typed && curQ && (curQ.id !== expected.qid || (curKind && curKind !== expected.kind))
    && (!isNum || curKind === 'number' || curKind === 'estimate')) {
    const cut = isNum && maybeCut(expected);
    if (g.q_state === 'boom' && boomEarly(st, g, typed, isNum && !cut, out)) return;
    earlyPress(st, g, typed, out, { whole: isNum && !cut, cut });
    st.note = `(asked for ${expected.name}) ${st.note}`;
    return;
  }
  // המשך של מספר שהגיע בלי סולמית (ראו takeCut): הספרות הנוספות מתקנות את התשובה; בלי ספרות נוספות – היא נשארת כמו שנקלטה.
  // מי שהקיש הכול מחדש (המספר החדש מתחיל באותן ספרות) – נקלט מה שהוקש מחדש
  const held = st.held;
  st.held = null;
  const more = Boolean(expected.more && held && held.qid === expected.qid && held.kind === expected.kind);
  // ספרות מוקדמות מההמתנה (ראו earlyPress): מצטרפות רק אם ההמשך הגיע תוך זמן קצר
  let prefix = '';
  if (more) prefix = held.digits.length > 1 && typed.startsWith(held.digits) ? '' : held.digits;
  else if (isNum) {
    const pre = st.numPrefix;
    st.numPrefix = null;
    if (pre && pre.qid === expected.qid && pre.kind === expected.kind && Date.now() - pre.at <= PREFIX_JOIN_MS) prefix = pre.digits;
  }
  if (more) {
    if (empty || !typed) { game.settle(g.id, st.playerId); st.note = `number ${held.digits}: complete`; return; }
    const full = Number(prefix + typed);
    const r = game.amend(g.id, st.playerId, expected.qid, expected.kind, full);
    st.note = `submit ${expected.kind} ${full}: ${r.status} (was ${held.digits})`;
    out.push(QUIET ? quietReceipt('number', r) : t(receipt('number', r, full)));
    return;
  }
  if (empty && !prefix) { st.note = 'empty (timeout / # only)'; return; }
  if (expected.kind === 'answer' || expected.kind === 'vote') {
    const digit = Number(typed.slice(-1));
    if (!Number.isInteger(digit) || digit < 1 || digit > expected.n) {
      st.note = `invalid digit "${value}" – asked again`;
      out.push(QUIET ? NACK : t(`הקישו מספר בין 1 ל-${expected.n}`));
      return;
    }
    const r = game.submit(g.id, st.playerId, expected.qid, expected.kind, digit);
    st.note = `submit ${expected.kind} ${digit}: ${r.status}`;
    out.push(QUIET ? quietReceipt(expected.kind, r, digit) : t(receipt(expected.kind, r, digit)));
    return;
  }
  // number / estimate
  // "None" (רק סולמית / נגמר הזמן) אחרי ספרה מוקדמת: המספר הוא הספרה המוקדמת עצמה
  const digits = prefix + typed;
  const stillOpen = curQ && curQ.id === expected.qid && curKind === expected.kind;   // נסגרה – אין למה לחכות, עונים לו מיד
  if (digits && !prefix && stillOpen && maybeCut(expected) && takeCut(st, g, curQ, expected.kind, digits, out)) return;
  if (!digits) { st.note = `invalid number "${value}" – asked again`; out.push(QUIET ? NACK : t('יש להקיש מספר')); return; }
  const n = Number(digits);
  const r = game.submit(g.id, st.playerId, expected.qid, expected.kind === 'number' ? 'answer' : 'estimate', n);
  st.note = `submit ${expected.kind} ${n}: ${r.status}${prefix ? ` (joined early "${prefix}")` : ''}`;
  out.push(QUIET ? quietReceipt('number', r, n) : t(receipt('number', r, n)));
}

// שאלת מילה (ניחוש אישי): בדיוק N ספרות 1–9. לא תקין – "הקישו N ספרות..." והשאלה נשאלת שוב (שלב 6 ב-step)
function wordInput(st, g, expected, value, out) {
  const empty = value === undefined || value === null || value === '' || value === EMPTY;
  const typed = empty ? '' : String(value).replace(/\D/g, '');
  if (!typed) { st.note = 'word: empty (timeout / # only)'; return; }
  const curItem = game.currentItem(g);
  const curQ = curItem && curItem.question;
  // הטלפון עוד בשאלה קודמת והמשחק כבר עבר הלאה – ההקשה שייכת למה שפתוח עכשיו
  if (curQ && (curQ.id !== expected.qid || openKind(g, curQ) !== 'word')) {
    earlyPress(st, g, typed, out, { whole: true });
    st.note = `(asked for ${expected.name}) ${st.note}`;
    return;
  }
  const n = expected.n || game.wordLen(curQ);
  const r = game.submit(g.id, st.playerId, expected.qid, 'answer', typed);
  st.note = `submit word ${typed}: ${r.status}`;
  if (r.status === 'invalid') out.push(QUIET ? NACK : t(wordInvalid(n)));
  else out.push(QUIET ? quietReceipt('word', r) : t(receipt('word', r, typed)));
}

// במצב שקט: בלי הקראות – צליל אישור ו"נקלט" כשנקלט, וצליל "לא נקלט" (ביפ-ביפ) כשלא (אחרת השחקן חושב שהכול בסדר)
function quietReceipt(kind, r) {
  if (r.status === 'ok') return RECEIVED;
  if (r.status === 'duplicate') return t('כבר ענית');   // לא צליל שגיאה: התשובה הראשונה נקלטה
  if (r.status === 'eliminated') return t('הודחת');
  if (r.status === 'spectator') return t('תוכלו לשחק מהפרק הבא');
  return NACK;
}

// מחליט מה להשמיע למתקשר עכשיו
// משחק מורחב: מי שאין לו קבוצה מקיש את המספר שלה. אחרי 3 ניסיונות – הקבוצה הקטנה ביותר. מחזיר תשובה לטלפון, או null כשיש כבר קבוצה
const GROUP_TRIES = 3;
function askGroup(st, g, expected, value, out) {
  const n = squads.count(g.id);
  const asked = expected && expected.kind === 'group';
  if (asked) {
    const digits = value && value !== EMPTY && /^\d+$/.test(value) ? Number(value) : null;
    st.groupTries = (st.groupTries || 0) + 1;
    const x = (digits != null && squads.choose(g.id, st.playerId, digits)) || (st.groupTries >= GROUP_TRIES && squads.choose(g.id, st.playerId));
    if (x) { game.changed(g.id); out.push(t(`אתם ב${squads.spoken(x)}`)); return null; }
  }
  const name = `group_${++st.seq}`;
  st.expect = { kind: 'group', name };
  const text = `${asked ? 'אין קבוצה כזו. ' : ''}הקישו את מספר הקבוצה שלכם${n > 9 ? ' וסולמית' : ''}`;
  return say(out) + read(t(text), name, { max: n > 9 ? 2 : 1, min: 1, sec: n > 9 ? NUM_SEC : 8, tries: 1 });
}

function step(st, value) {
  let expected = st.expect;
  st.expect = null;
  const out = [];

  // 1. הצטרפות בקוד משחק
  if (!st.gameId) {
    if (expected && expected.kind === 'code') {
      let g = value && value !== EMPTY ? game.findLiveGameByCode(value) : null;
      if (!g && value && value !== EMPTY) {
        g = game.findLiveGameByPartialCode(value, [st.phone, st.rawPhone]);
        if (g) st.note = `partial code "${value}" → game ${g.id}`;
      }
      // משחק בטיוטה שבעליו עוד לא שילם / הזין קופון – כאילו הקוד שגוי
      if (g && purchases.gameLocked(g)) {
        st.note = `game ${g.id} locked (no entitlement)`;
        g = null;
      }
      if (g) {
        const player = game.playerByPhone(st.phone, [st.rawPhone]);
        const { joined, full } = game.joinGame(g.id, player.id);
        // הגיעו למספר המשתתפים המרבי של החבילה
        if (full) return say([t('המשחק מלא')]) + HANGUP;
        st.gameId = g.id;
        st.playerId = player.id;
        const { status: now } = game.playerStatus(game.getGame(g.id), player.id);
        const mid = g.status === 'live' && g.chapter_no > 0;
        out.push(t(joined ? `הצטרפתם למשחק ${g.name}` : `חזרתם למשחק ${g.name}`));
        // משחק מורחב: באיזו קבוצה. מי שלא רשום מראש מקיש את מספר הקבוצה (askGroup)
        const mine = squads.count(g.id) ? squads.groupOf(g.id, player.id) : null;
        if (mine) out.push(t(`אתם ב${squads.spoken(mine)}`));
        if (mid && now === 'active') out.push(t('נקלטתם! אתם במשחק כבר מהשאלה הזו'));
        else if (mid && now === 'spectator') out.push(t('נקלטתם! הפרק הזה כבר בגמר. תשחקו מהפרק הבא'));
        else if (mid && now === 'eliminated') out.push(t('הודחתם בפרק הזה. נתראה בפרק הבא'));
        else out.push(t('בהצלחה'));
        // פריט שכבר נחשף / פרק שכבר הסתיים לפני ההצטרפות – בלי משוב
        const ch = game.currentChapter(g);
        if (ch && g.q_state === 'revealed') st.told.add(`rev:${ch.id}:${g.current_q_index}`);
        if (ch && g.q_state === 'chapter_end') st.told.add(`end:${ch.id}`);
        if (ch && g.q_state === 'boom_end') st.told.add(`boomend:${ch.id}:${g.current_q_index}`);
        if (ch && g.q_state === 'team_end') st.told.add(`teamend:${ch.id}:${g.current_q_index}`);
      } else {
        st.attempts++;
        if (st.attempts >= MAX_CODE_ATTEMPTS) return say([t('לא התקבל קוד תקין. להתראות')]) + HANGUP;
        return askCode(st, value && value !== EMPTY ? 'הקוד שגוי או שהמשחק עדיין לא התחיל' : null);
      }
    } else {
      return askCode(st, 'ברוכים הבאים למשחק שבע בום');
    }
  }

  let g = game.phoneView(game.getGame(st.gameId));   // המענה נפתח לטלפונים רגע לפני שהמסך מציג "הקישו"
  if (!g) return say([t('המשחק אינו קיים יותר')]) + HANGUP;
  // גם אחרי איפוס משחק השחקן נשאר רשום – אלא אם המקומות התמלאו בינתיים (limit 0 = טיוטה נעולה: ממתינים כרגיל)
  const again = game.joinGame(g.id, st.playerId);
  if (again.full && again.limit > 0) return say([t('המשחק מלא')]) + HANGUP;

  if (squads.count(g.id) && !squads.groupOf(g.id, st.playerId)) {
    const ask = askGroup(st, g, expected, value, out);
    if (ask) return ask;
    expected = null;
  }

  // המשחק מוקפא: לא קולטים הקשות ולא מדיחים, רק ממתינים בשקט עד ההמשך
  if (game.isPaused(g.id)) {
    // ההודעה מושמעת פעם אחת בלבד (id_list_message), וההמתנה עצמה שקטה. אם ההודעה הייתה בתוך ה-read,
    // ימות הייתה חוזרת עליה בכל סבב המתנה שבו לא הוקש כלום (3 פעמים בכל בקשה)
    const parts = [];
    if (!st.told.has('paused')) { st.told.add('paused'); parts.push(t(game.isWaitPage(g.id) ? 'הפסקה קצרה. המתינו והמשחק ימשיך' : 'המשחק מוקפא. המתינו')); }
    st.expect = { kind: 'wait', name: `wait_${++st.seq}` };
    if (expected && value !== undefined && value !== EMPTY) {
      st.note = 'paused: press ignored';
      // הקשה בזמן הקפאה לא נקלטת: צפצוף כפול, כדי שהשחקן לא ילחץ שוב ושוב בלי לדעת מה קורה
      if (!parts.length) parts.push(QUIET ? NACK : t('המשחק מוקפא'));
    }
    return say(parts) + read(WAIT_SOUND, st.expect.name, { sec: WAIT_SEC });
  }
  st.told.delete('paused');

  // 2. קליטת תשובה / הצבעה / הערכה / ניחוש
  handleInput(st, g, expected, value, out);

  g = game.phoneView(game.getGame(st.gameId));
  const list = game.items(g.id);
  const item = game.currentItem(g, list);
  const ch = game.currentChapter(g);
  const no = game.itemNo(list, item);
  const { status, cp: myCp } = game.playerStatus(g, st.playerId);
  const s = game.settingsOf(g);
  const teamItem = g.status === 'live' && game.isTeam(item);

  // 3. משוב אחרי חשיפה / סוף פרק (במצב שקט – בלי הקראה; התוצאות מוצגות על המסך)
  if (!QUIET && ch && ['team_end', 'chapter_end'].includes(g.q_state)) teamEndNews(st, g, ch, out);   // לפני "סוף הפרק"
  if (!QUIET && item && ch && g.q_state === 'revealed') feedback(st, g, ch, list, item, out);
  if (QUIET && item && ch && g.q_state === 'revealed') quietElimNotice(st, g, ch, list, item, out);
  if (!QUIET && ch && g.q_state === 'chapter_end') chapterEndNews(st, g, ch, out);
  if (!QUIET && ch && item && g.q_state === 'boom_end') boomEndNews(st, g, ch, item, out);

  // 4. סוף המשחק
  if (g.status === 'ended') {
    if (QUIET) return say([...out, t('המשחק הסתיים. תודה שהשתתפתם')]) + HANGUP;
    const stand = game.playerStanding(g.id, st.playerId);
    return say([...out,
      t('המשחק הסתיים'),
      t(`צברת ${round(stand.evening_score)} נקודות`),
      t(`מקומך ${stand.rank} מתוך ${stand.players}`),
      t('תודה שהשתתפתם ולהתראות'),
    ]) + HANGUP;
  }

  // 4א. מסך בחירת האייקונים פתוח (לא בזמן שאלה פתוחה או בום): מקישים את מספר האייקון וסולמית
  const busy = iconBusy(g);
  const iconHeld = st.iconHeld;
  st.iconHeld = null;
  if (!game.isAvatarPick(g.id) && st.iconDone === g.id) st.iconDone = null; // נפתח שוב בהמשך – אפשר לבחור מחדש
  if (game.isAvatarPick(g.id) && !busy && st.iconDone !== g.id) {
    const early = out.filter((m) => m === TRY_AGAIN);
    const parts = out.filter((m) => m !== TRY_AGAIN);
    const name = `icon_${++st.seq}`;
    // באמצע הקשה: שקט, בלי ההוראות – כדי שימשיכו את המספר ולא יתחילו מחדש
    if (iconHeld) {
      st.told.add('iconintro');
      st.expect = { kind: 'icon', name, more: true, held: iconHeld.digits };
      return say(out) + read(SILENCE, name, { max: Math.max(1, ICON_DIGITS - iconHeld.digits.length), min: 1, sec: iconHeld.sec, blockZero: false, tries: 1 });
    }
    if (!st.told.has('iconintro')) {
      st.told.add('iconintro');
      parts.push(t('בחירת אייקון'), t('הקישו את מספר האייקון שעל המסך וסולמית'));
    }
    st.expect = { kind: 'icon', name, sec: NUM_SEC, at: Date.now(), spoken: early.length > 0 || parts.length > 0 };
    return say(early) + read(msgs(...(parts.length ? parts : [SILENCE])), name, { max: ICON_DIGITS, min: 1, sec: NUM_SEC, blockZero: false });
  }

  if (g.status === 'live' && item && ch && ch.status === 'live') {
    const q = item.question;
    // 5ב. שאלה קבוצתית: "אתם בקבוצת…" בכרטיס הסבב / בתחילתו, ובסבב החי – כל משתתף מנחש שוב ושוב
    if (teamItem && ['show', 'team'].includes(g.q_state)) teamIntro(st, g, item, status, out);
    if (teamItem && g.q_state === 'team') {
      const tp = game.teamPhone(g.id, st.playerId);
      const reply = tp ? teamReply(st, g, ch, item, tp, out) : null;
      if (reply) return reply;
    }
    // 5א. שדה מוקשים (סוג של שאלת בום): מי שבתור מקיש ספרה 1–9; שאר המתמודדים ממתינים לתורם
    const minesNow = g.q_state === 'boom' && q.type === 'mines' ? game.minesPhone(g.id, st.playerId) : null;
    if (minesNow) {
      const reply = minesReply(st, g, ch, item, minesNow, status, out);
      if (reply) return reply;
    }
    // 5. בום: שחקן גמר מנחש שוב ושוב
    if (g.q_state === 'boom' && !minesNow) {
      // המסך עדיין מציג את סצנת ההגרלה: המוגרלים ממתינים (בלי שעון ניחוש), כדי שכולם יראו את ההגרלה עד הסוף
      const hold = status === 'active' ? game.boomHoldMs(g.id) : 0;
      if (hold > 0) {
        if (s.squads && !st.told.has(`rep:${ch.id}:${item.index}`)) {
          st.told.add(`rep:${ch.id}:${item.index}`);
          out.push(t('נבחרתם לייצג את הקבוצה בבום! מסתכלים על המסך'));
        } else
        if (!QUIET && !st.told.has(`boomdrawn:${ch.id}:${item.index}`)) {
          st.told.add(`boomdrawn:${ch.id}:${item.index}`);
          out.push(t('עלית בהגרלה לשאלת הבום! התכוננו'));
        }
        st.expect = { kind: 'wait', name: `wait_${++st.seq}`, num: true, sec: Math.max(1, Math.min(WAIT_SEC, Math.ceil(hold / 1000))), at: Date.now(), spoken: out.length > 0 };
        return say(out) + read(SILENCE, st.expect.name, { max: Math.min(9, game.boomDigits(g.id)), min: 1, sec: st.expect.sec, tries: 1 });
      }
      if (status === 'active') {
        const early = out.filter((m) => m === TRY_AGAIN);
        const parts = out.filter((m) => m !== TRY_AGAIN);
        const wordN = game.isWord(item) ? game.wordLen(q) : 0;   // בום מילה: כמה ספרות מקישים
        if (QUIET) {
          if (!parts.length) parts.push(SILENCE);
        } else if (!st.told.has(`boom:${ch.id}:${item.index}`)) {
          st.told.add(`boom:${ch.id}:${item.index}`);
          parts.push(t('שאלת בום!'));
          if (READ_QUESTION) parts.push(t(q.text));
          parts.push(t(wordN ? wordPrompt(wordN) : 'הקישו מספר וסולמית'));
        } else if (!parts.length) {
          parts.push(t(wordN ? wordPrompt(wordN) : 'הקישו מספר'));
        }
        const boomHeld = takeBoomHeld(st, item);
        const name = `boom_${q.id}_${++st.seq}`;   // מונה ייחודי לשיחה – גם אחרי אתחול שרת לא חוזר על שם ישן
        st.expect = { kind: 'guess', name, qid: q.id, word: wordN || null, held: boomHeld };
        let sec = s.boom_guess_sec;
        if (st.boomKeep != null) { sec = Math.max(2, Math.ceil(st.boomKeep / 1000)); st.boomKeep = null; }
        else {
          const lead = game.boomShowLeft(g.id);   // הטלפון מוכן רגע לפני שסצנת ההגרלה נגמרת – הזמן הזה לא על חשבון השחקן
          sec += Math.ceil(lead / 1000);
          game.boomPrompted(g.id, st.playerId, lead + playback([...early, ...parts]));
        }
        const max = Math.max(1, Math.min(9, game.boomDigits(g.id)) - boomHeld.length);
        return say(early) + read(msgs(...parts), name, { max, min: 1, sec, blockZero: false });
      }
      if (!st.told.has(`boomwatch:${ch.id}:${item.index}`) && myCp && myCp.eliminated_reason === 'draw') {
        st.told.add(`boomwatch:${ch.id}:${item.index}`);
        if (s.squads) out.push(t('נציג אחד מכל קבוצה עולה עכשיו לבום'));
        else out.push(t('ההגרלה בחרה הפעם בשחקנים אחרים'), t('שאלת הבום מתחילה. צופים בגמר'));
      }
      if (!QUIET && !st.told.has(`boomwatch:${ch.id}:${item.index}`) && status !== 'eliminated') {
        st.told.add(`boomwatch:${ch.id}:${item.index}`);
        out.push(t('שאלת הבום מתחילה. צופים בגמר'));
      }
    }

    // 6. שלב פתוח שהשחקן עוד לא הגיב בו (פעיל, או ביציע)
    const canAnswer = status === 'active' || status === 'gallery';
    if (canAnswer && (g.q_state === 'open' || g.q_state === 'est_open')) {
      const kind = g.q_state === 'est_open' ? 'estimate'
        : q.type === 'poll' ? 'vote' : q.type === 'number' ? 'number' : q.type === 'word' ? 'word' : 'answer';
      const storedKinds = kind === 'vote' ? ['vote'] : status === 'gallery' ? ['gallery']
        : [kind === 'number' || kind === 'word' ? 'answer' : kind];
      // המספר נקלט אבל אולי נקטע: עוד רגע לספרות נוספות. "נקלט" בתוך ה-read – אפשר להמשיך להקיש בזמן ההשמעה
      const held = st.held;
      if (held && held.qid === q.id && held.kind === kind) {
        const name = `${KINDS[kind].prefix}_${q.id}_${++st.seq}`;
        st.expect = { kind, name, qid: q.id, more: true };
        return read(msgs(...(out.length ? out : [SILENCE])), name, { max: Math.max(1, 9 - held.digits.length), min: 1, sec: MORE_SEC, blockZero: false, tries: 1 });
      }
      const answered = storedKinds.some((k) => game.getAnswer(g.id, q.id, st.playerId, k));
      if (!answered) {
        const remaining = Math.ceil((g.q_opened_at + q.time_limit_sec * 1000 - Date.now()) / 1000);
        if (remaining >= 1) {
          // שם ייחודי לכל בקשה: ערך ישן מהשיחה (למשל אחרי "חזרה לשאלה") לא ייקלט בטעות
          const name = `${KINDS[kind].prefix}_${q.id}_${++st.seq}`;
          // ניסיון אחד בלבד, עד סוף זמן השאלה: עם 3 ניסיונות מי שלא ענה היה נשאר "תקוע" בשאלה גם כשהבאה כבר נפתחה
          const sec = Math.max(remaining, 2);
          // במצב שקט: בלי הוראות ובלי הקראת השאלה – רק ממתינים להקשה
          const prompt = QUIET ? SILENCE : msgs(...questionIntro(item, no, kind));
          if (kind === 'answer' || kind === 'vote') {
            st.expect = { kind, name, qid: q.id, n: q.options.length };
            // בלי הגבלת ספרות בימות – ספרה לא תקינה נבדקת בשרת והשאלה פשוט נשאלת שוב
            return say(out) + read(prompt, name, { sec, tries: 1 });
          }
          // מילה: בדיוק N ספרות – ימות שולחת מיד כשהוקשו N (בלי סולמית); חלון אחד עד סוף זמן השאלה.
          // פחות ספרות / 0 – לא תקין בשרת, והשאלה נשאלת שוב
          if (kind === 'word') {
            const n = game.wordLen(q);
            st.expect = { kind, name, qid: q.id, n };
            return say(out) + read(prompt, name, { max: n, min: 1, sec, blockZero: false, tries: 1 });
          }

          // מספר: חלונות קצרים עד סוף זמן השאלה, כדי שגם מי שלא מקיש סולמית ייקלט בזמן
          const win = Math.min(sec, NUM_SEC);
          st.expect = { kind, name, qid: q.id, sec: win, at: Date.now(), spoken: out.length > 0 || !QUIET };
          return say(out) + read(prompt, name, { max: 9, min: 1, sec: win, blockZero: false, tries: Math.min(MAX_TRIES, Math.ceil(sec / win)) });
        }
      }
    }

    // 7. צופה (הצטרף באמצע פרק)
    if (!QUIET && status === 'spectator' && !st.told.has(`spec:${ch.id}`)) {
      st.told.add(`spec:${ch.id}`);
      out.push(t('הפרק כבר התחיל'), t('תוכלו לשחק מהפרק הבא'));
    }
  }

  // 8. המתנה: ימות תפנה שוב לשרת בעוד כמה שניות. לפני שאלה מספרית – ההמתנה אוספת מספר שלם (עד סולמית);
  // לפני שאלת בחירה – ספרה אחת, שנשלחת מיד
  const num = nextIsNumber(g, list, item);
  // השאלה כבר מוצגת על המסך ועומדת להיפתח: ההמתנה נגמרת בדיוק כשהמענה נפתח לטלפונים (כשנייה לפני המסך),
  // וכך כולם כבר בשלב ההקשה כשהמסך מציג "הקישו"
  const win = num ? NUM_SEC : WAIT_SEC;
  // שאלה קבוצתית: כולם משחקים (גם מי שהודח בפרק), וההודעה שלפני ההמתנה ("אתם בקבוצת…") לא על חשבון הסבב
  const due = teamItem ? (() => { const d = game.answersDueMs(g, list, item); return d == null ? null : Math.max(0, d - playback(out)); })()
    : status === 'active' || status === 'gallery' ? game.answersDueMs(g, list, item) : null;
  // הצליל מאריך כל חלון המתנה בעד שנייה, ולכן איתו עוברים להמתנה המדויקת (והשקטה) קצת קודם
  const align = due != null && due <= (win + (CHIME ? 1 : 0)) * 3000;
  const waitSec = align ? Math.max(1, Math.ceil(due / 1000)) : win;
  st.expect = { kind: 'wait', name: `wait_${++st.seq}`, num: num > 0, sec: waitSec, at: Date.now() };
  const firstWait = st.waits++ === 0 || out.length > 0;
  let waitText;
  if (QUIET) {
    // הפתיח בלבד: הודעת המתנה אחת לפני תחילת המשחק. אחר כך – שקט
    // (מושמעת פעם אחת לפני ההמתנה – לא בתוך ה-read, שם ימות הייתה חוזרת עליה בכל סבב)
    if ((g.status === 'draft' || !ch) && !st.told.has('lobby')) { st.told.add('lobby'); out.push(t('המתינו לתחילת המשחק')); }
    waitText = align ? SILENCE : WAIT_SOUND;   // ממש לפני שהשאלה נפתחת – שקט, כדי לא להפריע להקשה
  } else if (g.status === 'draft') waitText = t('המשחק עוד לא התחיל. המתינו');
  else if (!ch && !st.told.has('lobby')) { st.told.add('lobby'); waitText = t('המתינו לתחילת הפרק'); }
  else waitText = firstWait && status !== 'eliminated' ? t('המתינו לשאלה הבאה') : WAIT_REPEAT;
  st.expect.spoken = out.length > 0 || !QUIET || waitText !== SILENCE;
  return say(out) + read(waitText, st.expect.name, { ...(num ? { max: num, min: 1 } : {}), sec: waitSec, tries: align ? 1 : 3 });
}

// הקוד נבדק בשרת (מינימום ספרה אחת): קוד קצר או # לא מפעילים את מנגנון השגיאה של ימות
function askCode(st, introText) {
  const name = `code_${++st.seq}`;
  st.expect = { kind: 'code', name };
  return read(msgs(introText && t(introText), t('הקישו את קוד המשחק בן ארבע הספרות')), name,
    { max: 4, min: 1, sec: 10, blockZero: false });
}

router.logFor = logFor;

// ---------- יומן ההקשות המלא: קריאה וניקוי (עמוד "יומן ותוצאות" בניהול) ----------
const LOG_FILE_RE = /^\d{4}-\d{2}-\d{2}\.jsonl$/;
const logFiles = () => fs.readdirSync(LOG_DIR).filter((f) => LOG_FILE_RE.test(f)).sort();
// כל האירועים של משחק מכל קבצי היומן (הישן קודם)
function readAllFor(gameId, limit = 20000) {
  const id = Number(gameId);
  const out = [];
  for (const f of logFiles()) {
    for (const line of fs.readFileSync(path.join(LOG_DIR, f), 'utf8').split('\n')) {
      if (!line) continue;
      try { const ev = JSON.parse(line); if (Number(ev.game) === id) out.push(ev); } catch { /* שורה חתוכה */ }
    }
  }
  return out.slice(-limit);
}
const logFileInfo = () => logFiles().map((f) => ({ day: f.slice(0, 10), size: fs.statSync(path.join(LOG_DIR, f)).size }));
// מחיקת קבצי יומן של ימים לפני תאריך (YYYY-MM-DD). היום עצמו לא נמחק
function deleteLogsBefore(day) {
  const today = localDate();
  let n = 0;
  for (const f of logFiles()) {
    const d = f.slice(0, 10);
    if (d < day && d < today) { fs.unlinkSync(path.join(LOG_DIR, f)); n += 1; }
  }
  return n;
}
// שמירה מוגבלת בזמן: ביומן יש מספרי טלפון והוא רק לאבחון (הניקוד והתוצאות שמורים במסד), ולכן קבצים בני יותר
// מ-KEEP_DAYS ימים נמחקים אוטומטית – בהפעלת השרת ופעם ביום. YEMOT_LOG_DAYS ב-.env משנה את מספר הימים
const KEEP_DAYS = Math.max(1, Number(process.env.YEMOT_LOG_DAYS) || 90);
function pruneLogs() {
  const n = deleteLogsBefore(localDate(new Date(Date.now() - KEEP_DAYS * 86400000)));
  if (n) console.log(`יומן ימות: נמחקו ${n} קבצים בני יותר מ-${KEEP_DAYS} יום`);
  return n;
}
try { pruneLogs(); } catch (err) { console.error('yemot log prune', err); }
setInterval(() => { try { pruneLogs(); } catch (err) { console.error('yemot log prune', err); } }, 24 * 60 * 60 * 1000).unref();
router.readAllFor = readAllFor;
router.logFileInfo = logFileInfo;
router.deleteLogsBefore = deleteLogsBefore;
router.pruneLogs = pruneLogs;
router.KEEP_DAYS = KEEP_DAYS;
// כמה טלפונים על הקו עכשיו (שיחה ממתינה פונה כל כמה שניות)
router.onLine = () => { const from = Date.now() - 30000; return [...calls.values()].filter((st) => st.lastSeen > from).length; };
module.exports = router;
