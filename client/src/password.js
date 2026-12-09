// כלל הסיסמה בצד הלקוח – תואם ל-PASSWORD_MIN / PASSWORD_MAX ב-services/accounts.js
// (השרת הוא הקובע: הוא גם דוחה סיסמאות נפוצות)
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 200;
export const PASSWORD_SHORT_MSG = `הסיסמה חייבת להכיל לפחות ${PASSWORD_MIN} תווים`;
export const PASSWORD_HINT = `(לפחות ${PASSWORD_MIN} תווים)`;
