// מתאמים לחברות סליקה אמיתיות. כרגע שלד בלבד – לא פעילים עד שיהיו פרטי סוחר.
// כל מתאם מממש:
//   configured()               – האם הוגדרו המפתחות (משתני סביבה)
//   createCheckout(purchase)   – יוצר דף תשלום אצל הספק ומחזיר { url, ref }. הסכום: purchase.paid_agorot
//   verifyWebhook(req)         – מאמת את החתימה של הבקשה מהספק ומחזיר { purchaseId, ok, ref }
//
// TODO(סליקה): לממש לפי התיעוד של הספק שייבחר, ולהגדיר את כתובת ה-webhook אצל הספק:
//   https://<domain>/api/billing/webhook/<provider>

function notReady(name) {
  return async () => {
    const err = new Error(`ספק התשלום ${name} עדיין לא הוגדר`);
    err.status = 503;
    throw err;
  };
}

module.exports = {
  // TODO: Grow (Meshulam) – GROW_PAGE_CODE, GROW_USER_ID, GROW_API_KEY
  grow: {
    configured: () => false,
    createCheckout: notReady('Grow'),
    verifyWebhook: notReady('Grow'),
  },
  // TODO: PayPlus – PAYPLUS_API_KEY, PAYPLUS_SECRET_KEY, PAYPLUS_PAGE_UID
  payplus: {
    configured: () => false,
    createCheckout: notReady('PayPlus'),
    verifyWebhook: notReady('PayPlus'),
  },
};
