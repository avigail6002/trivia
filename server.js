// שרת המשחק: מערכת ניהול, מסך הקרנה ונקודת קצה לימות המשיח
require('dotenv').config();
const path = require('node:path');
const http = require('node:http');
const express = require('express');
const session = require('express-session');
const { Server } = require('socket.io');
const { db, AVATAR_DIR, MEDIA_DIR } = require('./db');

const PORT = Number(process.env.PORT) || 3000;
const app = express();
// ימות המשיח שולחת בכל בקשה את כל הערכים שנאספו בשיחה – ה-URL מתארך במהלך ערב. מגבלה גבוהה (ברירת המחדל 16KB)
const server = http.createServer({ maxHeaderSize: 256 * 1024 }, app);
const io = new Server(server);
app.set('io', io); // נגיש לנתיבים: req.app.get('io')

if (process.execArgv.some((a) => a.startsWith('--watch'))) {
  console.warn('⚠ השרת רץ במצב פיתוח (node --watch): כל שמירת קובץ מאתחלת אותו. בערב משחק אמיתי הריצי npm start');
}

app.use(express.json());
// rawBody: נקודת הקצה של ימות מפענחת את הגוף בעצמה (בלי מגבלות המערך/המפתחות של qs)
// parameterLimit: שיחה ארוכה מאוד שולחת הרבה ערכים – ברירת המחדל (1000) הייתה מחזירה שגיאה במקום תשובה לימות
app.use(express.urlencoded({ extended: true, limit: '2mb', parameterLimit: 100000, verify: (req, res, buf) => { req.rawBody = buf.toString('utf8'); } }));
app.use(session({
  secret: process.env.SESSION_SECRET || 'change-me',
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax', maxAge: 12 * 60 * 60 * 1000 },
}));

const { requireAdmin } = require('./middleware/auth');
const game = require('./services/game');
game.init(io);

// תמונות האייקונים של השחקנים – ציבוריות (מוצגות במסך ההקרנה)
app.use('/avatars', express.static(AVATAR_DIR, { maxAge: '7d', fallthrough: false }));
// קבצי מדיה של השאלות (תמונה / וידאו / אודיו) – מוצגים במסך ההקרנה
app.use('/media', express.static(MEDIA_DIR, { maxAge: '7d', fallthrough: false }));

app.use('/api', require('./routes/auth'));
app.use('/api/questions', requireAdmin, require('./routes/questions'));
app.use('/api/players', requireAdmin, require('./routes/players'));
app.use('/api/games', requireAdmin, require('./routes/games'));

// מסך ההקרנה: גלוי ללא סיסמה, בלי לחשוף את האחוזים עד החשיפה
app.get('/api/screen/:id', (req, res) => {
  try {
    res.json(game.snapshot(Number(req.params.id)));
  } catch (err) {
    res.status(err.status || 500).json({ error: err.status ? err.message : 'שגיאה בשרת' });
  }
});

// ימות המשיח
app.use('/yemot', require('./routes/yemot'));

// בדיקת תקינות: מאשר שהשרת ומסד הנתונים עובדים
app.get('/api/health', (req, res) => {
  const { n } = db.prepare('SELECT COUNT(*) AS n FROM questions').get();
  res.json({ ok: true, questions: n });
});

// כתובת API שלא קיימת מחזירה שגיאה ברורה ולא את דף האתר
app.use('/api', (req, res) => res.status(404).json({ error: 'כתובת לא קיימת' }));

// אתר הריאקט הבנוי (npm run build). כל כתובת אחרת מחזירה את index.html והריאקט מנתב בעצמו
const DIST = path.join(__dirname, 'client', 'dist');
app.use(express.static(DIST));
app.get('/{*splat}', (req, res) => {
  res.sendFile(path.join(DIST, 'index.html'), (err) => {
    if (err) res.status(404).send('האתר עדיין לא נבנה. הריצי npm run build, או בפיתוח: npm run dev ופתחי http://localhost:5173');
  });
});

// קובץ אייקון שלא נמצא וכד' – תשובה קצרה במקום דף שגיאה
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  const status = err.status || err.statusCode || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ error: status === 404 ? 'הקובץ לא נמצא' : 'שגיאה בשרת' });
});

io.on('connection', (socket) => {
  socket.on('watch', (gameId) => socket.join('game:' + Number(gameId)));
});

server.listen(PORT, () => {
  console.log(`שרת הטריוויה פועל: http://localhost:${PORT}`);
});
