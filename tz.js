// אזור הזמן של המערכת: שעון ישראל (כולל שעון קיץ), בלי תלות בשעון של השרת (ב-Railway השרת רץ ב-UTC).
// במסד הנתונים הזמנים נשמרים כטקסט "YYYY-MM-DD HH:MM:SS" בשעון ישראל – דרך פונקציית SQL ‏il_now() (ראו db.js),
// כי ה-localtime של SQLite תלוי בשעון של מערכת ההפעלה. החישוב כאן נעשה עם נתוני אזורי הזמן המובנים ב-Node.
// נטען ראשון: גם Date מקומי ב-Node יהיה בשעון ישראל. אפשר להחליף במשתנה הסביבה APP_TZ
const ZONE = process.env.APP_TZ || 'Asia/Jerusalem';

const FMT = new Intl.DateTimeFormat('en-CA', {
  timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
});
// "YYYY-MM-DD HH:MM:SS" בשעון ישראל
function stamp(d = new Date()) {
  const p = Object.fromEntries(FMT.formatToParts(d).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second}`;
}

// טקסט זמן שנשמר ב-UTC ("YYYY-MM-DD HH:MM:SS") → שעון ישראל. ערך אחר חוזר כמו שהוא
function fromUtc(v) {
  const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})$/.exec(String(v ?? ''));
  if (!m) return v;
  return stamp(new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6])));
}

// אזור הזמן של המכונה לפני ההחלפה – ב-UTC הזמנים שנשמרו עד עכשיו היו בשעון UTC (ראו המרת הנתונים ב-db.js)
const year = new Date().getFullYear();
const systemWasUtc = !process.env.TZ
  ? new Date(year, 0, 1).getTimezoneOffset() === 0 && new Date(year, 6, 1).getTimezoneOffset() === 0
  : /^(utc|gmt|etc\/utc|etc\/gmt|z)$/i.test(process.env.TZ);

if (process.env.TZ !== ZONE) process.env.TZ = ZONE;   // Node מעדכן מיד את אזור הזמן של התהליך (גם ל-SQLite)

// תאריך YYYY-MM-DD בשעון ישראל (במקום toISOString, שמחזיר תאריך UTC – בין חצות לשתיים בלילה זה עוד "אתמול")
const localDate = (d = new Date()) => stamp(d).slice(0, 10);

// רישום הפונקציות בחיבור SQLite: il_now() – עכשיו בשעון ישראל, il_from_utc(טקסט) – המרה מ-UTC
function registerSql(conn) {
  conn.function('il_now', { deterministic: false }, () => stamp());
  conn.function('il_from_utc', { deterministic: true }, (v) => fromUtc(v));
}

module.exports = { ZONE, systemWasUtc, stamp, fromUtc, localDate, registerSql };
