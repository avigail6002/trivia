// הכתובות של האזור הפרטי: דפי הלקוח ישר על הכתובת הראשית (‎/games, ‎/account…), ו-‎/admin – לניהול המערכת בלבד.
// משמש את services/seo.js (noindex), את services/boot.js, ואת ההפניות מהכתובות הישנות (server.js)
const AREA = ['/games', '/questions', '/ideas', '/players', '/host', '/guide', '/account', '/tickets', '/take', '/big', '/share', '/area'];
const under = (path, base) => path === base || path.startsWith(`${base}/`);
const isArea = (path) => AREA.some((a) => under(path, a));
const isAdmin = (path) => under(path, '/admin');

// עד 27.12.2026 גם דפי הלקוח היו תחת ‎/admin, והניהול תחת ‎/admin/manage. הקישורים הישנים (במיילים שנשלחו, במועדפים
// ובגוגל) ממשיכים לעבוד. ‎/admin/games ו-‎/admin/ideas הם היום דפי ניהול – לקוח שמגיע אליהם מופנה בדפדפן (RequireAdmin)
const MOVED = [
  [/^\/admin\/manage(?=\/|$)/, '/admin'],
  [/^\/admin\/contact(?=\/|$)/, '/tickets'],
  [/^\/admin\/(questions|players|host|guide|account)(?=\/|$)/, '/$1'],
  [/^\/admin\/games\/(new|\d+\/(?:edit|report))$/, '/games/$1'],
  [/^\/admin\/login$/, '/login'],
];
// הכתובת החדשה של כתובת ישנה, או null
function moved(path) {
  for (const [re, to] of MOVED) if (re.test(path)) return path.replace(re, to);
  return null;
}

module.exports = { AREA, isArea, isAdmin, moved };
