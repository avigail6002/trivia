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
// שייך לאזור של המוסד, והמנהלת פתחה את המשחק (ועוד לא עבר התאריך שקבעה)
const isEditor = (accountId, gameId) => Boolean(db.prepare(`SELECT 1 FROM big_games b JOIN institution_members m ON m.institution_id = b.institution_id
  WHERE b.game_id = ? AND m.account_id = ? AND b.open = 1 AND (b.open_until IS NULL OR b.open_until >= date(il_now()))`).get(Number(gameId), accountId));

// שייך לאזור של המוסד, והמנהלת הרשתה לו להפעיל את המשחק. נשאר גם אחרי תאריך העריכה: עורכים עד יום לפני, ומפעילים באירוע
const isRunner = (accountId, gameId) => Boolean(db.prepare(`SELECT 1 FROM big_games b JOIN institution_members m ON m.institution_id = b.institution_id
  WHERE b.game_id = ? AND m.account_id = ? AND b.open = 1 AND b.self_run = 1`).get(Number(gameId), accountId));
function mustRunGame(req, id) {
  if (!isRunner(req.account.id, id)) return mustOwnGame(req, id);
  return db.prepare('SELECT * FROM games WHERE id = ?').get(Number(id));
}

// המשחק, אם החשבון רשאי לערוך אותו: הבעלים, המנהלת, או המוסד שהמשחק פתוח לו (רק עריכה – לא הפעלה, מחיקה או תוצאות)
function mustEditGame(req, id) {
  if (!isEditor(req.account.id, id)) {
    // היה פתוח והתאריך עבר: מי שבאמצע עריכה צריך להבין למה זה נעצר
    if (!isAdmin(req) && db.prepare(`SELECT 1 FROM big_games b JOIN institution_members m ON m.institution_id = b.institution_id
      WHERE b.game_id = ? AND m.account_id = ? AND b.open = 1`).get(Number(id), req.account.id)) {
      throw Object.assign(new Error('העריכה של המשחק נסגרה. אפשר לבקש לפתוח אותה שוב'), { status: 403 });
    }
    return mustOwnGame(req, id);
  }
  return db.prepare('SELECT * FROM games WHERE id = ?').get(Number(id));
}
// לאיזה מאגר נכנסת שאלה שנוספה מתוך עורך המשחק: של בעל המשחק. מי שנכנס מאזור של מוסד – למאגר שלו
function bankOwner(req, gameId) {
  const g = mustEditGame(req, gameId);
  return isAdmin(req) || g.owner_id === req.account.id ? g.owner_id : req.account.id;
}

// בעלות על משחק לפי חיבור (מסך ההקרנה / socket)
function sessionOwnsGame(sess, game) {
  const acc = accountOf(sess);
  if (!acc || acc.status === 'blocked' || !game) return false;
  return acc.role === 'admin' || game.owner_id === acc.id || isRunner(acc.id, game.id);
}

module.exports = { requireAccount, requireAdmin, isAdmin, mustOwnGame, mustEditGame, mustRunGame, isEditor, isRunner, bankOwner, accountOf, sessionOwnsGame, notFound };
