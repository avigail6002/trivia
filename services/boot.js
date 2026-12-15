// נתוני הפתיחה של האתר: השרת מכניס אותם לתוך index.html, כך שהדף מוצג מהרגע הראשון עם התוכן הנכון –
// בלי הבהוב של ברירות המחדל ובלי לחכות לבקשות ל-API אחרי שהריאקט עולה (הלקוח: client/src/boot.js).
// בלוק JSON (type="application/json") – הדפדפן לא מריץ אותו, ולכן ה-CSP (script-src 'self') לא חוסם אותו
const landing = require('./landing');
const products = require('./products');
const { meOf } = require('./me');

// מצב האתר: SITE_MODE=soon – דף "בקרוב" לציבור וההרשמה סגורה
const siteConfig = () => ({ mode: process.env.SITE_MODE === 'soon' ? 'soon' : 'live', contact: process.env.CONTACT_EMAIL || '' });

// כל מפתח = בדיוק התשובה של הכתובת המקבילה (/api/me, /api/public/config / landing / products),
// כי כשאין נתוני פתיחה הלקוח טוען אותם משם. me – מצב הכניסה של החיבור, לכל דף.
// דף הנחיתה (/) מקבל גם את התוכן ואת המחירים
function bootData(pathname, session) {
  const data = { me: meOf(session), config: siteConfig() };
  if (pathname === '/') {
    data.landing = landing.publicView();
    data.products = products.listActive().map(products.publicView);
  }
  return data;
}

// "<" נכתב כ-<: טקסט שהמנהלת כתבה (למשל "</script>") לא יכול לסגור את הבלוק מוקדם.
// החלפה בפונקציה ולא במחרוזת – כדי ש-"$&" וכד' בטקסט לא יתפרשו כתבנית של replace
function injectBoot(html, data) {
  const json = JSON.stringify(data).replace(/</g, '\\u003c');
  return html.replace('</head>', () => `  <script type="application/json" id="boot-data">${json}</script>\n</head>`);
}

module.exports = { siteConfig, bootData, injectBoot };
