// מהלך הצגת שאלה: הסבר (בפעם הראשונה של כל סוג) → השאלה → האפשרויות → קבלת תשובות.
// בבום: הסבר (בפעם הראשונה) → כרטיס "בום!" + השאלה עם טיימר (boom_show_sec) → מסך הניחושים.
// כאן: ההגדרות הכלליות שעורכת המנהלת (app_settings.question_flow) – זמני ברירת המחדל, נוסח האזהרה, ומסך ההסבר לכל סוג.
// הזמנים בפועל: השאלה עצמה → הגדרות המשחק → ברירת המחדל כאן (ראו services/game.js – preSec)
const settings = require('./settings');

const KEY = 'question_flow';
// סוג בפועל (SPEC-modes §3): word = ניחוש מילה אישי, word_boom = בום על שאלת מילה, team_* = ניחוש קבוצתי (ניחוש אחד לשחקן)
const TYPES = ['choice', 'number', 'word', 'poll', 'boom', 'word_boom', 'mines', 'team_number', 'team_word'];
const MAX_SEC = 120;
const MAX_TITLE = 80;
const MAX_TEXT = 600;
const MAX_WARNING = 160;

const OFF = process.env.QUESTION_FLOW === 'off';   // בדיקות ישנות: בלי שלבי הצגה – השאלה נפתחת מיד
// כמה זמן לפני שהשחקנים רואים "הקישו עכשיו" השרת (וימות) כבר קולטים תשובות
const LEAD_MS = OFF ? 0 : Number(process.env.ANSWER_LEAD_MS ?? 1000);

// sec של הסבר: 0 = עד הלחיצה של המנחה. {n} = מספר האפשרויות בשאלה (בשדה מוקשים – מספר המתמודדים,
// במילה – מספר האותיות במילה), {sec} = שניות לניחוש בבום / לכל תור בשדה מוקשים / אורך הסבב בשאלה קבוצתית
const DEFAULTS = Object.freeze({
  show_sec: 8,
  options_sec: 5,
  boom_show_sec: 5,   // שאלת הבום: כמה שניות מוצגת השאלה (עם טיימר) אחרי כרטיס "בום!" ולפני מסך הניחושים
  warning: 'הקשות ייקלטו אך ורק אחרי שהטיימר ייגמר!',
  intro: {
    choice: {
      on: true, sec: 15, title: 'שאלה אמריקאית',
      text: 'השאלה הבאה תביא {n} אפשרויות.\nכשייגמר טיימר השאלה – הקישו את התשובה בספרה אחת.\nשימו לב: ייתכן שיש יותר מתשובה אחת!',
    },
    number: {
      on: true, sec: 15, title: 'שאלה מספרית',
      text: 'בשאלה הבאה התשובה היא מספר.\nכשייגמר טיימר השאלה – הקישו את המספר שניחשתם ואחריו סולמית (#).\nשימו לב: הקשות יתקבלו רק אחרי שהטיימר נגמר!',
    },
    word: {
      on: true, sec: 15, title: 'ניחוש מילה',
      text: 'על המסך רמז ו-9 אותיות – אות לכל מקש.\nכשייגמר טיימר השאלה – הקישו {n} ספרות לפי סדר האותיות של המילה (אות שחוזרת – אותה ספרה פעמיים).\nניחוש אחד בלבד: אות במקום הנכון שווה נקודה, אות נכונה במקום אחר – חצי.',
    },
    poll: {
      on: true, sec: 15, title: 'שאלת סקר',
      text: 'בשאלה הבאה אין תשובה נכונה – כשייגמר הטיימר, הקישו את הבחירה שלכם בספרה אחת.\nאחר כך תנחשו: כמה אחוזים בחרו באחת התשובות? הקישו מספר ואחריו סולמית (#).',
    },
    boom: {
      on: true, sec: 15, title: 'שאלת הבום',
      text: 'התשובה לשאלה הבאה היא מספר שקשה לחשב...\nהקישו ניחוש ואחריו סולמית (#), ועל המסך תראו אם אתם חמים או קרים.\nלכל ניחוש יש {sec} שניות – מי שלא מקיש בזמן יוצא, והראשון שפוגע מנצח!',
    },
    word_boom: {
      on: true, sec: 15, title: 'בום מילה',
      text: 'על המסך רמז ו-9 אותיות – אות לכל מקש. הקישו {n} ספרות לפי סדר האותיות של המילה.\nאחרי כל ניחוש תראו על המסך אם התחממתם או התקררתם לעומת הניחוש הקודם.\nלכל ניחוש יש {sec} שניות – מי שלא מקיש בזמן יוצא, והראשון שמגלה את המילה מנצח!',
    },
    mines: {
      on: true, sec: 15, title: 'שדה מוקשים',
      text: 'על הלוח 9 תשובות – חלקן נכונות 🔥 וחלקן מוקשים ❄️.\n{n} מתמודדים, כל אחד בתורו מקיש ספרה 1–9 ובוחר תשובה. לכל תור יש {sec} שניות.\nמוקש – קפאתם ויצאתם. מי שנשאר עד שכל התשובות הנכונות נמצאו – מתחלק בנקודות!',
    },
    team_number: {
      on: true, sec: 15, title: 'אש נגד קרח – ניחוש מספר קבוצתי',
      text: 'האולם מתחלק לשתי קבוצות: 🔥 אש ו-❄ קרח.\nהתשובה לשאלה הבאה היא מספר. לכל אחד ניחוש אחד בלבד – הקישו אותו ואחריו סולמית (#).\nכל ניחוש מקבל נקודות לפי הקרבה לתשובה, וציון הקבוצה הוא הממוצע של כל החברים בה.\nמי שלא מנחש – מוריד לקבוצה שלו את הממוצע!',
    },
    team_word: {
      on: true, sec: 15, title: 'אש נגד קרח – ניחוש מילה קבוצתי',
      text: 'על המסך רמז ו-9 אותיות – אות לכל מקש.\nלכל אחד ניחוש אחד בלבד: הקישו {n} ספרות לפי סדר האותיות של המילה (אות שחוזרת – אותה ספרה פעמיים).\nאות במקום הנכון שווה נקודה, אות נכונה במקום אחר – חצי. ציון הקבוצה הוא הממוצע של כל החברים בה.',
    },
  },
});

const str = (v, max) => String(v ?? '').replace(/\r\n/g, '\n').trim().slice(0, max);
const secOf = (v, d) => {
  if (v === undefined || v === null || v === '') return d;
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 && n <= MAX_SEC ? n : NaN;
};

// מה ששמור (או נשלח) על גבי base → אובייקט מלא. errors = ערכים לא תקינים
function merge(input, base, errors = []) {
  const src = input && typeof input === 'object' ? input : {};
  const sec = (v, d, label) => {
    const n = secOf(v, d);
    if (Number.isNaN(n)) { errors.push(`${label} – מספר שלם בין 0 ל-${MAX_SEC} שניות`); return d; }
    return n;
  };
  const out = {
    show_sec: sec(src.show_sec, base.show_sec, 'זמן הצגת השאלה'),
    options_sec: sec(src.options_sec, base.options_sec, 'זמן הצגת האפשרויות'),
    boom_show_sec: sec(src.boom_show_sec, base.boom_show_sec, 'זמן הצגת שאלת הבום'),
    warning: src.warning === undefined ? base.warning : str(src.warning, MAX_WARNING),
    intro: {},
  };
  for (const t of TYPES) {
    const b = base.intro[t];
    const x = (src.intro && src.intro[t]) || {};
    out.intro[t] = {
      on: x.on === undefined ? b.on : Boolean(x.on),
      sec: sec(x.sec, b.sec, `זמן ההסבר (${b.title})`),
      title: x.title === undefined ? b.title : str(x.title, MAX_TITLE),
      text: x.text === undefined ? b.text : str(x.text, MAX_TEXT),
    };
  }
  return out;
}

let cache = null;
function get() {
  if (OFF) {
    const z = merge({ show_sec: 0, options_sec: 0, boom_show_sec: 0 }, DEFAULTS);
    for (const t of TYPES) z.intro[t].on = false;
    return z;
  }
  if (!cache) cache = merge(settings.getJson(KEY, null), DEFAULTS);
  return cache;
}

// שמירה מאזור הניהול. מחזיר את ההגדרות המלאות; זורק שגיאה (status 400) על ערך לא תקין
function save(input) {
  const errors = [];
  const next = merge(input, get(), errors);
  if (errors.length) throw Object.assign(new Error(errors.join(' · ')), { status: 400 });
  settings.setJson(KEY, next);
  cache = null;
  return get();
}

module.exports = { TYPES, MAX_SEC, LEAD_MS, DEFAULTS, get, save };
