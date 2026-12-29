// תשלום: יצירת דף תשלום אצל חברת הסליקה, ואישור רק מהשרת שלה (webhook) – אף פעם לא מחזרה בדפדפן.
// פרטי אשראי לא עוברים אצלנו. ספק דמה (mock) – רק לפיתוח ולבדיקות. בייצור הוא חסום תמיד, גם אם PAYMENT_PROVIDER=mock
const purchases = require('./purchases');
const adapters = require('./payment-providers');

const mockEnabled = () => process.env.NODE_ENV !== 'production';

// הספק הפעיל: PAYMENT_PROVIDER (grow / payplus ...) כשהמתאם שלו מוגדר, אחרת mock אם מותר
function activeProvider() {
  const name = String(process.env.PAYMENT_PROVIDER || '').toLowerCase();
  if (name && name !== 'mock' && adapters[name] && adapters[name].configured()) return name;
  if (mockEnabled()) return 'mock';
  return null;
}

// מחזיר { url } לדף התשלום
async function createCheckout(purchase) {
  const provider = activeProvider();
  if (!provider) {
    const contact = process.env.CONTACT_EMAIL;
    const err = new Error('התשלום באתר עדיין לא נפתח. לרכישה ולהפעלת משחק פנו אלינו' + (contact ? `: ${contact}` : ''));
    err.status = 503;
    throw err;
  }
  if (provider === 'mock') return { url: `/billing/mock/${purchase.id}`, provider };
  const { url, ref } = await adapters[provider].createCheckout(purchase);
  return { url, ref, provider };
}

// אישור מחברת הסליקה. מחזיר את הרכישה המעודכנת
async function handleWebhook(provider, req) {
  const name = String(provider || '').toLowerCase();
  const adapter = Object.hasOwn(adapters, name) ? adapters[name] : null;
  if (!adapter || !adapter.configured()) {
    const err = new Error('ספק תשלום לא מוכר');
    err.status = 404;
    throw err;
  }
  const result = await adapter.verifyWebhook(req);   // { purchaseId, ok, ref } – אחרי אימות חתימה מול הספק
  if (!result || !result.purchaseId) {
    const err = new Error('אישור לא תקין');
    err.status = 400;
    throw err;
  }
  return result.ok ? purchases.markPaid(result.purchaseId, provider, result.ref) : purchases.markFailed(result.purchaseId);
}

module.exports = { mockEnabled, activeProvider, createCheckout, handleWebhook };
