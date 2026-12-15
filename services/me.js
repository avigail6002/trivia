// מצב המשתמש המחובר: התשובה של /api/me ושל כניסה / הרשמה (routes/auth.js),
// וגם נתוני הפתיחה בתוך הדף (services/boot.js) – כך שהאתר יודע מהרגע הראשון מי מחובר
const accounts = require('./accounts');
const purchases = require('./purchases');
const { accountOf } = require('../middleware/auth');

// can_start: false – פס האזהרה ונעילת "פתיחת הלובי"
const meView = (acc) => ({
  admin: acc.role === 'admin',
  account: accounts.publicView(acc),
  can_start: purchases.canStart(acc),
  // זכאות בתוקף מקוד קופון – פס חיובי במקום פס האזהרה (purchases.activeCoupon)
  active_coupon: acc.role === 'admin' ? null : purchases.activeCoupon(acc.id),
});

// לפי החיבור. לא מחובר (או חשבון חסום) – { admin: false, account: null }
function meOf(session) {
  const acc = accountOf(session);
  if (!acc || acc.status === 'blocked') return { admin: false, account: null };
  return meView(acc);
}

module.exports = { meView, meOf };
