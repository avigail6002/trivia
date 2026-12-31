// הרשאות: חשבון מחובר (בעל משחקים) ומנהלת. req.account = החשבון המחובר
const accounts = require('../services/accounts');
const { db } = require('../db');

// החשבון של החיבור. החיבור הישן של המנהלת (session.admin בלבד) ממופה לחשבון המנהלת
function accountOf(sess) {
  if (!sess) return null;
  if (sess.accountId) return accounts.byId(sess.accountId) || null;
  if (sess.admin) return accounts.adminAccount() || null;
  return null;
}

const isAdmin = (req) => Boolean(req.account && req.account.role === 'admin');

function requireAccount(req, res, next) {
  const acc = accountOf(req.session);
  if (!acc) return res.status(401).json({ error: 'נדרשת התחברות' });
  if (acc.status === 'blocked') {
    req.session.destroy(() => res.status(403).json({ error: 'החשבון חסום. פנו אלינו לבירור' }));
    return;
  }
  req.account = acc;
  next();
}

function requireAdmin(req, res, next) {
  if (!req.account) {
    const acc = accountOf(req.session);
    if (!acc) return res.status(401).json({ error: 'נדרשת התחברות' });
    req.account = acc;
  }
  if (req.account.status === 'blocked') return res.status(403).json({ error: 'החשבון חסום' });
  if (!isAdmin(req)) return res.status(403).json({ error: 'אין הרשאה' });
  next();
}

function notFound(message = 'המשחק לא נמצא') {
  const err = new Error(message);
  err.status = 404;
  return err;
}

// המשחק, אם החשבון הוא הבעלים או מנהלת. אחרת – 404 (לא מגלים שהמשחק קיים)
function mustOwnGame(req, id) {
  const g = db.prepare('SELECT * FROM games WHERE id = ?').get(Number(id));
  if (!g || (!isAdmin(req) && g.owner_id !== req.account.id)) throw notFound();
  return g;
}

// מי שקיבל הרשאת עריכה למשחק מורחב (services/bigGames.js)
const isEditor = (accountId, gameId) => Boolean(db.prepare('SELECT 1 FROM game_editors WHERE game_id = ? AND account_id = ?').get(Number(gameId), accountId));

// המשחק, אם החשבון רשאי לערוך אותו: הבעלים, המנהלת, או מי שקיבל הרשאת עריכה (רק עריכה – לא הפעלה, מחיקה או תוצאות)
function mustEditGame(req, id) {
  if (!isEditor(req.account.id, id)) return mustOwnGame(req, id);
  return db.prepare('SELECT * FROM games WHERE id = ?').get(Number(id));
}
// לאיזה מאגר נכנסת שאלה שנוספה מתוך עורך המשחק: של בעל המשחק. מי שרק קיבל הרשאת עריכה – למאגר שלו
function bankOwner(req, gameId) {
  const g = mustEditGame(req, gameId);
  return isAdmin(req) || g.owner_id === req.account.id ? g.owner_id : req.account.id;
}

// בעלות על משחק לפי חיבור (מסך ההקרנה / socket)
function sessionOwnsGame(sess, game) {
  const acc = accountOf(sess);
  if (!acc || acc.status === 'blocked' || !game) return false;
  return acc.role === 'admin' || game.owner_id === acc.id;
}

module.exports = { requireAccount, requireAdmin, isAdmin, mustOwnGame, mustEditGame, isEditor, bankOwner, accountOf, sessionOwnsGame, notFound };
