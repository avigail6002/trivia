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
    if (/lvl=(eror|crit)/.test(line)) console.error('❌ ngrok:', line.replace(/.*msg=/, ''));
  }
});
child.stderr.on('data', (buf) => process.stderr.write(buf));
child.on('exit', (code) => {
  console.error(`ngrok נסגר (קוד ${code}).`);
  process.exit(code ?? 1);
});
const stop = () => {
  try { execSync('taskkill /IM ngrok.exe /F', { stdio: 'ignore' }); } catch { /* כבר נסגר */ }
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
