// מנהרת ngrok לשרת – כדי שימות המשיח יגיעו לשרת המקומי.
// רץ אוטומטית עם npm run dev (או לבד: npm run tunnel).
// סוגר קודם ngrok ישן שנתקע (בחשבון חינמי מותר רק חיבור אחד), ואז פותח מנהרה לפורט של השרת.
// אם מוגדר NGROK_URL ב-.env (למשל https://xxxx.ngrok-free.app) – המנהרה תיפתח בדיוק על הכתובת הזו.
require('dotenv').config();
const { execSync, spawn } = require('child_process');

const PORT = Number(process.env.PORT) || 3000;
const URL = (process.env.NGROK_URL || '').trim();
// אפשר לכתוב רק את הטוקן, או את כל הפקודה 'config add-authtoken XXX' – לוקחים את המילה האחרונה
const TOKEN = (process.env.NGROK_TOKEN || '').trim().split(/\s+/).pop();

try { execSync('taskkill /IM ngrok.exe /F', { stdio: 'ignore' }); } catch { /* לא רץ – בסדר */ }

const args = ['http', String(PORT), '--log=stdout', '--log-format=logfmt'];
if (URL) args.push(`--url=${URL}`);
if (TOKEN) args.push(`--authtoken=${TOKEN}`);

const child = spawn('ngrok', args);
let shown = false;
child.stdout.on('data', (buf) => {
  for (const line of String(buf).split('\n')) {
    const url = line.match(/url=(https:\/\/\S+)/);
    if (url && !shown) {
      shown = true;
      console.log(`\n✅ המנהרה פעילה: ${url[1]}\n   כתובת ה-API לימות: ${url[1]}/yemot\n`);
    }
    if (blocked) continue;
    if (/x509|certificate signed by unknown authority|session closed/.test(line)) { networkBlocked(); continue; }
    if (/lvl=(eror|crit)/.test(line)) console.error('❌ ngrok:', line.replace(/.*msg=/, ''));
  }
});
child.stderr.on('data', (buf) => process.stderr.write(buf));
child.on('exit', (code) => {
  if (blocked) return;
  console.error(`ngrok נסגר (קוד ${code}).`);
  process.exit(code ?? 1);
});

// רשת שחוסמת את ngrok (למשל רשת ארגונית עם פרוקסי אבטחה שבודק את התעבורה המוצפנת):
// מסבירים פעם אחת ועוצרים רק את המנהרה – השרת והאתר ממשיכים לרוץ (concurrently -k היה סוגר הכול אם התהליך הזה ייצא)
let blocked = false;
function networkBlocked() {
  blocked = true;
  console.error(`
❌ הרשת הזו חוסמת את ngrok (פרוקסי אבטחה שמחליף את תעודת האבטחה של החיבור – נפוץ ברשתות של מקומות עבודה).
   השרת והאתר ממשיכים לעבוד כרגיל במחשב הזה, רק בלי מנהרה – כלומר ימות המשיח לא יגיעו לשרת המקומי.
   • לעבודה על האתר בלי מנהרה: npm run dev:local
   • לבדיקה עם טלפון (ימות): להתחבר לרשת אחרת (בית / נקודה חמה מהטלפון) ולהריץ שוב npm run dev
   • לאירוע אמיתי: השרת ב-Railway, שם אין צורך ב-ngrok
`);
  try { child.kill(); } catch { /* כבר נסגר */ }
  setInterval(() => {}, 1 << 30);   // נשארים בחיים כדי ש-concurrently לא יסגור את השרת
}
const stop = () => {
  try { execSync('taskkill /IM ngrok.exe /F', { stdio: 'ignore' }); } catch { /* כבר נסגר */ }
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
