// מונה הכניסות לאתר (ניהול מערכת ← כניסות לאתר). בלי עוגיות למבקרים ובלי שירות חיצוני:
// - סיכומים ליום – לפי הדף שבו נכנסו ולפי המקור (גוגל, אתר אחר, ישיר).
// - רשימת הכניסות (visit_log): שעה, דף, מקור, מדינה (services/geo.js) וסוג המכשיר, והחשבון אם המבקר מחובר. בלי כתובת IP, ונמחקת אחרי 30 יום.
//   "המכשיר שלי": עוגייה שהמנהלת מדליקה בדפדפן שלה (MINE) – הכניסות ממנו מסומנות ברשימה ולא נספרות בסיכומים.
// "מבקרים" = אנשים שונים באותו יום. הזיהוי: גיבוב של ה-IP והדפדפן עם מפתח אקראי שמתחלף ונמחק כל יום,
// ולכן אי אפשר לחזור ממנו לכתובת ולא לעקוב אחרי אדם מיום ליום.
// בוטים, בשתי דרכים: (1) מי שמזדהה בשמו – נרשם ברשימה עם השם ולא נספר בסיכומים.
// (2) "כנראה בוט" – נראה כמו דפדפן, אבל האתר לא נפתח בו: בכל דף שנשלח יש אישור חתום, והאתר מחזיר אותו כשהוא עולה (confirm).
//     זה סימן ולא הוכחה (גם מי שסגר לפני שהדף עלה ייראה כך), ולכן הוא כן נספר בסיכומים.
// לא נספרים: בוטים שמזדהים, המנהלת עצמה, והאזור האישי. מעבר בין דפים בתוך האתר לא נספר ככניסה נוספת
const crypto = require('node:crypto');
const { db } = require('../db');
const { localDate } = require('../tz');
const settings = require('./settings');
const multi = require('./multi');
const net = require('node:net');
const { countryOf } = require('./geo');
const { isCloudflare } = require('./proxyTrust');

// הכתובת של הגולש, לזיהוי המדינה בלבד. שרת האחסון עלול להוסיף אחריה את הכתובות של תחנות הביניים שלו (למשל בהולנד),
// ולכן לוקחים את הכתובת הציבורית הראשונה ברשימה. אפשר לזייף אותה – לא להשתמש בה להגבלת ניסיונות או להרשאות
const PRIVATE = /^(10\.|127\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|::1$|f[cd]|fe80)/i;
function visitorIp(req) {
  const list = String(req.get('x-forwarded-for') || '').slice(0, 500).split(',').map((s) => s.trim().replace(/^::ffff:/i, ''));
  return list.find((ip) => net.isIP(ip) && !PRIVATE.test(ip) && !isCloudflare(ip)) || req.ip;
}
const PAGES = require('../shared/visit-pages.json');

const BOT = /bot|crawl|spider|slurp|preview|scan|monitor|uptime|curl|wget|python|java\/|go-http|node|axios|headless|lighthouse|facebookexternalhit|whatsapp|telegram|pingdom|^$/i;
// שמות הבוטים המוכרים. תצוגה מקדימה = מישהו שלח קישור לאתר, והאפליקציה הכינה לו תמונה וכותרת
const BOTS = [
  [/Google-InspectionTool/i, 'בדיקה מ-Search Console'], [/Googlebot-Image/i, 'תמונות Google'], [/Googlebot-Video/i, 'סרטונים Google'], [/AdsBot-Google|Mediapartners-Google/i, 'פרסום Google'],
  [/GoogleOther|Storebot-Google|Google-Read-Aloud|FeedFetcher-Google/i, 'שירות אחר של Google'], [/Googlebot/i, 'חיפוש Google'],
  [/BingPreview/i, 'תצוגה מקדימה ב-Bing'], [/bingbot|adidxbot/i, 'חיפוש Bing'],
  [/ChatGPT-User/i, 'מישהו שאל את ChatGPT'], [/OAI-SearchBot/i, 'חיפוש ChatGPT'], [/GPTBot/i, 'לימוד ל-ChatGPT'],
  [/Claude-User/i, 'מישהו שאל את Claude'], [/Claude-SearchBot/i, 'חיפוש Claude'], [/ClaudeBot|anthropic-ai/i, 'לימוד ל-Claude'],
  [/Perplexity-User/i, 'מישהו שאל את Perplexity'], [/PerplexityBot/i, 'חיפוש Perplexity'],
  [/WhatsApp/i, 'תצוגה מקדימה ב-WhatsApp'], [/TelegramBot/i, 'תצוגה מקדימה ב-Telegram'], [/facebookexternalhit|meta-external/i, 'תצוגה מקדימה ב-Facebook'],
  [/Applebot/i, 'חיפוש Apple'], [/YandexBot|YandexImages/i, 'חיפוש Yandex'], [/DuckDuckBot|DuckAssistBot/i, 'חיפוש DuckDuckGo'], [/Slurp/i, 'חיפוש Yahoo'],
  [/UptimeRobot|pingdom|uptime|monitor/i, 'בדיקת זמינות'], [/lighthouse|PageSpeed/i, 'בדיקת מהירות'],
  [/curl|wget|python|java\/|go-http|node|axios|headless/i, 'תוכנה אוטומטית'],
];
function botOf(ua) {
  const s = String(ua || '');
  const known = BOTS.find(([re]) => re.test(s));
  if (!known && !BOT.test(s)) return '';
  // השם הטכני המדויק לידו, כמו שהבוט הציג את עצמו
  if (known) return `${known[1]} (${s.match(known[0])[0].replace(/\/$/, '')})`;
  return s.match(/[a-z][\w.-]*(?:bot|crawler|spider|scanner)[\w-]*/i)?.[0].slice(0, 40) || 'בוט בלי שם';
}
const NAMES = [
  [/(^|\.)google\.[a-z.]+$/, 'Google'], [/(^|\.)bing\.com$/, 'Bing'], [/(^|\.)duckduckgo\.com$/, 'DuckDuckGo'], [/(^|\.)yahoo\.com$/, 'Yahoo'],
  [/(^|\.)(chatgpt|openai)\.com$/, 'ChatGPT'], [/(^|\.)perplexity\.ai$/, 'Perplexity'], [/(^|\.)claude\.ai$/, 'Claude'],
];
const DIRECT = 'ישיר';
const OTHER = 'אחר';
const MINE = 'vs_mine';
const KEEP_DAYS = 30;
const MAX_BOTS = 10000;    // שורות של בוטים – כדי שלא ידחקו החוצה את הכניסות של אנשים
const WAIT_MIN = 2;        // דקות שמחכים לאישור מהאתר לפני "כנראה בוט"
const MAX_LOG = 50000;     // שורות ברשימה – כדי שהצפה לא תמלא את המסד
const MAX_SOURCES = 100;   // ביום – כדי שכתובות מפנות מזויפות לא ימלאו את המסד

// מאיפה הגיעו: utm_source של קישור שפורסם, או האתר המפנה. מחזיר null כשהמעבר הוא מתוך האתר עצמו
function sourceOf({ referrer, utm, host }) {
  const tag = String(utm || '').trim().toLowerCase().replace(/[^\p{L}\p{N}._ -]/gu, '').slice(0, 40);
  if (tag) return tag;
  if (!referrer) return DIRECT;
  let from;
  try { from = new URL(referrer).hostname.toLowerCase(); } catch { return DIRECT; }
  if (from === String(host || '').toLowerCase().replace(/:\d+$/, '')) return null;
  const known = NAMES.find(([re]) => re.test(from));
  return known ? known[1] : from.replace(/^www\./, '').slice(0, 60);
}

let salt = null;
function saltOf(day) {
  if (salt?.day === day) return salt.key;
  salt = settings.getJson('visits_salt', null);
  if (salt?.day !== day) {
    salt = { day, key: crypto.randomBytes(16).toString('hex') };
    settings.setJson('visits_salt', salt);
    db.prepare('DELETE FROM visit_seen WHERE day <> ?').run(day);
  }
  return salt.key;
}

// סוג המכשיר והדפדפן בלבד – פרטי הדפדפן המלאים לא נשמרים
function deviceOf(ua) {
  const s = String(ua);
  const device = /iPad|Tablet|Android(?!.*Mobile)/i.test(s) ? 'tablet' : /Mobi|iPhone|Android/i.test(s) ? 'phone' : 'computer';
  const names = [[/Edg/, 'Edge'], [/SamsungBrowser/, 'Samsung'], [/OPR\//, 'Opera'], [/Firefox|FxiOS/, 'Firefox'], [/Chrome|CriOS/, 'Chrome'], [/Safari/, 'Safari']];
  return { device, browser: names.find(([re]) => re.test(s))?.[1] || '' };
}
const isMine = (cookie) => new RegExp(`(?:^|;\\s*)${MINE}=1(?:;|$)`).test(String(cookie || ''));

// האישור שהאתר נפתח: מספר השורה ברשימה וחתימה. נמצא בתוך הדף בלבד, ולא נשמר אצל המבקר
let key = null;
function sign(id) {
  key ||= settings.getJson('visits_key', null);
  if (!key) settings.setJson('visits_key', key = crypto.randomBytes(24).toString('hex'));
  return `${id}.${crypto.createHmac('sha256', key).update(String(id)).digest('hex').slice(0, 24)}`;
}
const injectToken = (html, token) => (token ? html.replace('</head>', () => `  <meta name="visit" content="${token}">\n</head>`) : html);
function confirm(token) {
  const id = /^(\d{1,15})\.[a-f0-9]{24}$/.exec(String(token || ''))?.[1];
  if (!id || sign(id) !== token) return false;
  return db.prepare('UPDATE visit_log SET real = 1 WHERE id = ? AND real = 0').run(Number(id)).changes > 0;
}
// נראה כמו דפדפן, אבל האתר לא נפתח בו
const SUSPECT = `(v.bot = '' AND v.real = 0 AND v.mine = 0 AND v.account_id IS NULL AND v.at < datetime(il_now(), '-${WAIT_MIN} minutes'))`;

function log({ path, source, ua, ip, account, mine, bot = '' }) {
  const { device, browser } = bot ? { device: '', browser: '' } : deviceOf(ua);
  const id = db.prepare('INSERT INTO visit_log (path, source, device, browser, country, account_id, mine, bot, real) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(path, source, device, browser, countryOf(ip), account || null, mine ? 1 : 0, bot, bot ? null : 0).lastInsertRowid;
  db.prepare('DELETE FROM visit_log WHERE id <= ?').run(Number(id) - MAX_LOG);
  if (bot) db.prepare("DELETE FROM visit_log WHERE bot <> '' AND id <= (SELECT id FROM visit_log WHERE bot <> '' ORDER BY id DESC LIMIT 1 OFFSET ?)").run(MAX_BOTS);
  return sign(Number(id));
}

const prune = () => db.prepare(`DELETE FROM visit_log WHERE at < datetime(il_now(), '-${KEEP_DAYS} days')`).run().changes;

// הרשימה לניהול: q (דף, מקור, שם או מייל), device, who (guest / account / mine / suspect / bot), from / to (YYYY-MM-DD)
const isDay = (d) => /^\d{4}-\d{2}-\d{2}$/.test(String(d || ''));
function list({ q = '', device = '', who = '', from: since = '', to = '', limit = 50, offset = 0 } = {}) {
  const parts = [`v.at >= datetime(il_now(), '-${KEEP_DAYS} days')`];
  const params = [];
  const text = String(q || '').trim();
  if (text) {
    const like = `%${text}%`;
    const named = Object.keys(PAGES).filter((p) => PAGES[p].includes(text));   // חיפוש לפי שם הדף בעברית
    parts.push(`(v.path LIKE ? OR v.source LIKE ? OR a.email LIKE ? OR a.name LIKE ? OR v.bot LIKE ?${' OR v.path = ?'.repeat(named.length)})`);
    params.push(like, like, like, like, like, ...named);
  }
  const dev = multi.where(device, 'v.device', (x) => ['phone', 'tablet', 'computer'].includes(x));
  if (dev) { parts.push(dev.sql); params.push(...dev.params); }
  const whoSql = multi.whereAny(who, {
    guest: `v.bot = '' AND v.mine = 0 AND a.id IS NULL AND NOT COALESCE(${SUSPECT}, 0)`, account: "v.bot = '' AND v.mine = 0 AND a.id IS NOT NULL", mine: "v.bot = '' AND v.mine = 1",
    suspect: `COALESCE(${SUSPECT}, 0)`, bot: "v.bot <> ''",
  });
  if (whoSql) parts.push(whoSql);
  if (isDay(since)) { parts.push('v.at >= ?'); params.push(since); }
  if (isDay(to)) { parts.push("v.at < date(?, '+1 day')"); params.push(to); }
  const where = parts.join(' AND ');
  const n = Math.min(Math.max(Math.trunc(Number(limit)) || 50, 1), 200);
  const skip = Math.max(Math.trunc(Number(offset)) || 0, 0);
  const from = `FROM visit_log v LEFT JOIN accounts a ON a.id = v.account_id WHERE ${where}`;
  const items = db.prepare(`SELECT v.id, v.at, v.path, v.source, v.device, v.browser, v.country, v.mine, v.bot, COALESCE(${SUSPECT}, 0) AS suspect, a.id AS account_id, a.email, a.name ${from} ORDER BY v.id DESC LIMIT ? OFFSET ?`)
    .all(...params, n, skip).map((r) => ({ ...r, mine: Boolean(r.mine), suspect: Boolean(r.suspect) }));
  const { total } = db.prepare(`SELECT COUNT(*) AS total ${from}`).get(...params);
  return { items, total, more: skip + items.length < total };
}

// מחזיר את האישור לדף (injectToken), או null כשאין מה לאשר
function record({ path, ip, ua, referrer, utm, host, account = null, mine = false }, day = localDate()) {
  let source = sourceOf({ referrer, utm, host });
  const bot = botOf(ua);
  if (bot) { log({ path, source: source ?? DIRECT, ua, ip, bot }); return null; }
  if (source === null) return null;
  if (mine) return log({ path, source, ua, ip, account, mine });
  const hash = crypto.createHash('sha256').update(`${saltOf(day)}|${ip}|${ua}`).digest('hex').slice(0, 24);
  const fresh = db.prepare('INSERT OR IGNORE INTO visit_seen (day, hash) VALUES (?, ?)').run(day, hash).changes ? 1 : 0;
  if (!db.prepare('SELECT 1 FROM visits WHERE day = ? AND source = ? LIMIT 1').get(day, source)
    && db.prepare('SELECT COUNT(DISTINCT source) AS n FROM visits WHERE day = ?').get(day).n >= MAX_SOURCES) source = OTHER;
  db.prepare(`INSERT INTO visits (day, path, source, views, visitors) VALUES (?, ?, ?, 1, ?)
    ON CONFLICT(day, path, source) DO UPDATE SET views = views + 1, visitors = visitors + excluded.visitors`).run(day, path, source, fresh);
  return log({ path, source, ua, ip, account, mine });
}

const shift = (day, n) => new Date(Date.parse(`${day}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

// שעות ביממה ומדינות – מתוך רשימת הכניסות, ולכן עד 30 יום אחורה
function detail(n) {
  const days = Math.min(n, KEEP_DAYS);
  const span = `at >= date(il_now(), '-${days - 1} days')`;
  const where = `WHERE mine = 0 AND bot = '' AND ${span}`;
  const by = Object.fromEntries(db.prepare(`SELECT CAST(substr(at, 12, 2) AS INTEGER) AS h, COUNT(*) AS n FROM visit_log ${where} GROUP BY h`).all().map((r) => [r.h, r.n]));
  return {
    detail_days: days, hours: Array.from({ length: 24 }, (_, h) => by[h] || 0),
    countries: db.prepare(`SELECT country AS name, COUNT(*) AS views FROM visit_log ${where} GROUP BY country ORDER BY views DESC, name LIMIT 8`).all(),
    bots: db.prepare(`SELECT bot AS name, COUNT(*) AS views FROM visit_log WHERE bot <> '' AND ${span} GROUP BY bot ORDER BY views DESC, name LIMIT 12`).all(),
    suspects: db.prepare(`SELECT COUNT(*) AS n FROM visit_log v WHERE ${SUSPECT} AND ${span}`).get().n,
  };
}

// הדוח לניהול: days הימים האחרונים (כולל היום), מול אותו מספר ימים לפניהם
function report(days = 30, today = localDate()) {
  const n = [7, 30, 90].includes(Number(days)) ? Number(days) : 30;
  const from = shift(today, 1 - n);
  const sum = (a, b) => db.prepare('SELECT COALESCE(SUM(visitors), 0) AS visitors, COALESCE(SUM(views), 0) AS views FROM visits WHERE day BETWEEN ? AND ?').get(a, b);
  const by = Object.fromEntries(db.prepare('SELECT day, SUM(visitors) AS visitors, SUM(views) AS views FROM visits WHERE day >= ? GROUP BY day').all(from).map((r) => [r.day, r]));
  const top = (col) => db.prepare(`SELECT ${col} AS name, SUM(views) AS views FROM visits WHERE day BETWEEN ? AND ? GROUP BY ${col} ORDER BY views DESC, name LIMIT 12`).all(from, today);
  return {
    days: n, today: sum(today, today), total: sum(from, today), prev: sum(shift(from, -n), shift(from, -1)),
    since: db.prepare('SELECT MIN(day) AS d FROM visits').get().d,
    signups: db.prepare("SELECT COUNT(*) AS n FROM accounts WHERE role = 'owner' AND substr(created_at, 1, 10) >= ?").get(from).n,
    series: Array.from({ length: n }, (_, i) => shift(from, i)).map((d) => ({ day: d, visitors: by[d]?.visitors || 0, views: by[d]?.views || 0 })),
    pages: top('path'), sources: top('source'), ...detail(n),
  };
}

module.exports = { visitorIp, record, report, list, prune, confirm, injectToken, botOf, isMine, deviceOf, sourceOf, MINE };
