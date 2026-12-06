// מאפשר גישה רק למנהלת מחוברת
function requireAdmin(req, res, next) {
  if (req.session && req.session.admin) return next();
  res.status(401).json({ error: 'נדרשת התחברות' });
}

module.exports = { requireAdmin };
