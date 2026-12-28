// מונה הכניסות לאתר (ניהול מערכת ← כניסות לאתר). בלי עוגיות למבקרים ובלי שירות חיצוני:
// - סיכומים ליום – לפי הדף שבו נכנסו ולפי המקור (גוגל, אתר אחר, ישיר).
// - רשימת הכניסות (visit_log): שעה, דף, מקור וסוג המכשיר, והחשבון אם המבקר מחובר. בלי כתובת IP, ונמחקת אחרי 30 יום.
//   "המכשיר שלי": עוגייה שהמנהלת מדליקה בדפדפן שלה (MINE) – הכניסות ממנו מסומנות ברשימה ולא נספרות בסיכומים.
// "מבקרים" = אנשים שונים באותו יום. הזיהוי: גיבוב של ה-IP והדפדפן עם מפתח אקראי שמתחלף ונמחק כל יום,
// ולכן אי אפשר לחזור ממנו לכתובת ולא לעקוב אחרי אדם מיום ליום.
// לא נספרים: רובוטים וסורקים, המנהלת עצמה, והאזור האישי. מעבר בין דפים בתוך האתר לא נספר ככניסה נוספת
const crypto = require('node:crypto');
const { db } = require('../db');
const { localDate } = require('../tz');
const settings = require('./settings');

const BOT = /bot|crawl|spider|slurp|preview|scan|monitor|uptime|curl|wget|python|java\/|go-http|node|axios|headless|lighthouse|facebookexternalhit|whatsapp|telegram|pingdom|^$/i;
const NAMES = [
  [/(^|\.)google\.[a-z.]+$/, 'Google'], [/(^|\.)bing\.com$/, 'Bing'], [/(^|\.)duckduckgo\.com$/, 'DuckDuckGo'], [/(^|\.)yahoo\.com$/, 'Yahoo'],
  [/(^|\.)(chatgpt|openai)\.com$/, 'ChatGPT'], [/(^|\.)perplexity\.ai$/, 'Perplexity'], [/(^|\.)claude\.ai$/, 'Claude'],
];
const DIRECT = 'ישיר';
const OTHER = 'אחר';
const MINE = 'vs_mine';
const KEEP_DAYS = 30;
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

function log({ path, source, ua, account, mine }) {
  const { device, browser } = deviceOf(ua);
  const id = db.prepare('INSERT INTO visit_log (path, source, device, browser, account_id, mine) VALUES (?, ?, ?, ?, ?, ?)')
    .run(path, source, device, browser, account || null, mine ? 1 : 0).lastInsertRowid;
  db.prepare('DELETE FROM visit_log WHERE id <= ?').run(Number(id) - MAX_LOG);
}

const prune = () => db.prepare(`DELETE FROM visit_log WHERE at < datetime(il_now(), '-${KEEP_DAYS} days')`).run().changes;

// הרשימה לניהול. show: '' – הכול, 'others' – בלי המכשיר שלי, 'accounts' – רק מחוברים
function list({ show = '', limit = 50, offset = 0 } = {}) {
  const where = `v.at >= datetime(il_now(), '-${KEEP_DAYS} days')${show === 'others' ? ' AND v.mine = 0' : show === 'accounts' ? ' AND a.id IS NOT NULL' : ''}`;
  const n = Math.min(Math.max(Math.trunc(Number(limit)) || 50, 1), 200);
  const skip = Math.max(Math.trunc(Number(offset)) || 0, 0);
  const from = `FROM visit_log v LEFT JOIN accounts a ON a.id = v.account_id WHERE ${where}`;
  const items = db.prepare(`SELECT v.id, v.at, v.path, v.source, v.device, v.browser, v.mine, a.id AS account_id, a.email, a.name ${from} ORDER BY v.id DESC LIMIT ? OFFSET ?`)
    .all(n, skip).map((r) => ({ ...r, mine: Boolean(r.mine) }));
  const { total } = db.prepare(`SELECT COUNT(*) AS total ${from}`).get();
  return { items, total, more: skip + items.length < total };
}

function record({ path, ip, ua, referrer, utm, host, account = null, mine = false }, day = localDate()) {
  if (BOT.test(String(ua || ''))) return false;
  let source = sourceOf({ referrer, utm, host });
  if (source === null) return false;
  if (mine) { log({ path, source, ua, account, mine }); return true; }
  const hash = crypto.createHash('sha256').update(`${saltOf(day)}|${ip}|${ua}`).digest('hex').slice(0, 24);
  const fresh = db.prepare('INSERT OR IGNORE INTO visit_seen (day, hash) VALUES (?, ?)').run(day, hash).changes ? 1 : 0;
  if (!db.prepare('SELECT 1 FROM visits WHERE day = ? AND source = ? LIMIT 1').get(day, source)
    && db.prepare('SELECT COUNT(DISTINCT source) AS n FROM visits WHERE day = ?').get(day).n >= MAX_SOURCES) source = OTHER;
  db.prepare(`INSERT INTO visits (day, path, source, views, visitors) VALUES (?, ?, ?, 1, ?)
    ON CONFLICT(day, path, source) DO UPDATE SET views = views + 1, visitors = visitors + excluded.visitors`).run(day, path, source, fresh);
  log({ path, source, ua, account, mine });
  return true;
}

const shift = (day, n) => new Date(Date.parse(`${day}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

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
    pages: top('path'), sources: top('source'),
  };
}

module.exports = { record, report, list, prune, isMine, deviceOf, sourceOf, MINE };
