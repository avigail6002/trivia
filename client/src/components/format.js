// עיצוב סכומים ותאריכים לאזור החשבון ולאזור הניהול

// מחירים נשמרים באגורות
export function shekel(agorot) {
  const n = (Number(agorot) || 0) / 100;
  return `₪${n.toLocaleString('he-IL', { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })}`;
}

// תאריך מהשרת: מספר (ms), ISO, או "YYYY-MM-DD HH:MM:SS" (שעון מקומי)
export function toDate(v) {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return new Date(v);
  const s = String(v);
  const d = /^\d{4}-\d{2}-\d{2} \d/.test(s) ? new Date(s.replace(' ', 'T')) : new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function fmtDateTime(v) {
  const d = toDate(v);
  return d ? d.toLocaleString('he-IL', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';
}

export function fmtDate(v) {
  const d = toDate(v);
  return d ? d.toLocaleDateString('he-IL', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—';
}

// תוקף (למשל של קופון): "YYYY-MM-DD" = יום שלם (עד = סוף היום), או תאריך ושעה מקומיים "YYYY-MM-DDTHH:MM". כמו timeOf בשרת
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
export function validTime(v, endOfDay) {
  if (!v) return null;
  const s = String(v).trim();
  if (DATE_ONLY.test(s)) {
    const [y, m, d] = s.split('-').map(Number);
    return endOfDay ? new Date(y, m - 1, d, 23, 59, 59, 999).getTime() : new Date(y, m - 1, d).getTime();
  }
  const d = toDate(s);
  return d ? d.getTime() : null;
}

// תצוגת תוקף: תאריך בלבד – בלי שעה; תאריך ושעה – עם השעה
export function fmtValid(v) {
  if (!v) return '—';
  return DATE_ONLY.test(String(v).trim()) ? fmtDate(`${String(v).trim()}T00:00`) : fmtDateTime(v);
}

// ערך לשדה datetime-local ("YYYY-MM-DDTHH:MM", שעון מקומי) מזמן במילישניות
export function localInput(ms) {
  const d = new Date(ms);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

export const PURCHASE_STATUS = {
  pending: 'ממתינה לתשלום',
  paid: 'שולמה',
  prepaid: 'שולמה – ממתינה למימוש הקופון',   // העברה שאושרה בפנייה; נספרת בהכנסות, החבילה – כשהקופון ממומש
  failed: 'נכשלה / בוטלה',
  refunded: 'הוחזרה',
  granted: 'ניתנה ידנית',
};

export const PRODUCT_KIND = { event: 'כרטיס לאירוע', subscription: 'מנוי' };

export const PLAN_LABEL = { trial: 'ניסיון', event: 'כרטיס אירוע', subscription: 'מנוי' };

// תוקף מוצר בטקסט קצר
export function validityText(p) {
  if (p.kind === 'subscription') return p.period_days ? `ל־${p.period_days} ימים` : '';
  if (p.valid_hours) return p.valid_hours % 24 === 0 ? `תקף ${p.valid_hours / 24} ימים מההפעלה` : `תקף ${p.valid_hours} שעות מההפעלה`;
  return '';
}

// קישור למסך ההקרנה עם המפתח שלו – כך המסך נפתח גם במחשב שלא מחובר לחשבון
export const screenUrl = (id, key) => `/screen/${id}${key ? `?k=${encodeURIComponent(key)}` : ''}`;

// איך שולם משחק / רכישה (services/purchases: methodOf, listGames)
export const PAY_LABEL = {
  coupon: 'קופון', manual: 'תשלום ידני', card: 'סליקה', grant: 'מתן ידני (ללא תשלום)', free: 'חינם',
  trial: 'ניסיון חינם', admin: 'משחק של המנהלת', none: 'טרם הופעל',
  transfer: 'העברה בנקאית',   // רק לסינון המכירות (תשלום ידני בהעברה)
};

// אמצעי תשלום ידני
export const PAY_METHOD = { transfer: 'העברה בנקאית', bit: 'ביט / פייבוקס', cash: 'מזומן', check: 'צ׳ק', other: 'אחר' };

// איך הלקוח נרשם
export const SIGNUP_METHOD = { password: 'מייל וסיסמה', google: 'Google' };

// יומן הכניסות (services/authLog)
export const AUTH_KIND = {
  login: 'כניסה', google: 'כניסה עם Google', signup: 'הרשמה', logout: 'יציאה', forgot: 'שכחתי סיסמה', reset: 'בחירת סיסמה חדשה',
};
const AUTH_REASON = {
  bad_password: 'סיסמה שגויה', no_account: 'אין חשבון עם המייל הזה', no_password: 'לחשבון אין סיסמה (נרשם עם Google)',
  blocked: 'החשבון חסום', rate_limited: 'יותר מדי ניסיונות', exists: 'המייל כבר רשום', soon: 'האתר במצב "בקרוב"',
  admin_password: 'סיסמת המנהלת', google_off: 'Google לא מוגדר', google_state: 'פג תוקף הבקשה (או ניסיון זיוף)',
  google_denied: 'בוטל במסך של Google', google_token: 'Google לא אישרה את הכניסה', google_unverified: 'המייל ב-Google לא מאומת',
  google_mismatch: 'המייל מקושר לחשבון Google אחר', admin_google: 'חשבון ניהול – כניסה בסיסמה בלבד',
  new_account: 'חשבון חדש', linked: 'קושר לחשבון קיים', bad_token: 'קישור איפוס לא תקין / פג', invalid: 'פרטים לא תקינים',
};
export function authReason(r) {
  if (!r) return '';
  if (r.startsWith('invalid: ')) return `פרטים לא תקינים: ${r.slice(9)}`;
  return AUTH_REASON[r] || r;
}

// דפדפן ומכשיר בקצרה מתוך user-agent
export function deviceOf(ua = '') {
  const s = String(ua);
  if (!s) return '—';
  const os = /iPhone|iPad/.test(s) ? 'iPhone / iPad' : /Android/.test(s) ? 'Android' : /Windows/.test(s) ? 'Windows'
    : /Mac OS/.test(s) ? 'Mac' : /Linux/.test(s) ? 'Linux' : '';
  const br = /Edg\//.test(s) ? 'Edge' : /SamsungBrowser/.test(s) ? 'Samsung' : /Chrome\//.test(s) ? 'Chrome'
    : /Firefox\//.test(s) ? 'Firefox' : /Safari\//.test(s) ? 'Safari' : /node|curl|bot|spider/i.test(s) ? 'רובוט / סקריפט' : '';
  return [br, os].filter(Boolean).join(' · ') || s.slice(0, 40);
}

// כמה זמן עבר: "עכשיו", "לפני 5 דק׳", "לפני שעתיים", "אתמול", "לפני 3 ימים" – ואחרי שבוע התאריך עצמו
export function fmtAgo(v, now = Date.now()) {
  const d = toDate(v);
  if (!d) return '—';
  const min = Math.floor((now - d.getTime()) / 60000);
  if (min < 1) return 'עכשיו';
  if (min < 60) return min === 1 ? 'לפני דקה' : `לפני ${min} דק׳`;
  const h = Math.floor(min / 60);
  if (h < 24) return h === 1 ? 'לפני שעה' : h === 2 ? 'לפני שעתיים' : `לפני ${h} שעות`;
  const days = Math.floor(h / 24);
  if (days === 1) return 'אתמול';
  if (days === 2) return 'לפני יומיים';
  if (days < 7) return `לפני ${days} ימים`;
  return fmtDate(d);
}

// מספר באותיות (גימטריה) עד 999: 5 → ה׳, 15 → ט״ו, 787 → תשפ״ז
const G_ONES = ['', 'א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ז', 'ח', 'ט'];
const G_TENS = ['', 'י', 'כ', 'ל', 'מ', 'נ', 'ס', 'ע', 'פ', 'צ'];
const G_HUNDREDS = ['', 'ק', 'ר', 'ש', 'ת', 'תק', 'תר', 'תש', 'תת', 'תתק'];
export function gematria(n) {
  const rest = n % 100;
  const s = G_HUNDREDS[Math.floor((n % 1000) / 100)]
    + (rest === 15 ? 'טו' : rest === 16 ? 'טז' : G_TENS[Math.floor(rest / 10)] + G_ONES[rest % 10]);
  return s.length === 1 ? `${s}׳` : `${s.slice(0, -1)}״${s.slice(-1)}`;
}

// התאריך העברי: "ה׳ בטבת תשפ״ז"
export function hebrewDate(d = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('he-IL-u-ca-hebrew', { day: 'numeric', month: 'long', year: 'numeric' })
    .formatToParts(d).map((p) => [p.type, p.value]));
  return `${gematria(Number(parts.day))} ב${parts.month} ${gematria(Number(parts.year))}`;
}

// ברכה לפי השעה (לוחות הבקרה)
export function greeting(h = new Date().getHours()) {
  if (h >= 5 && h < 12) return 'בוקר טוב';
  if (h >= 12 && h < 17) return 'צהריים טובים';
  if (h >= 17 && h < 22) return 'ערב טוב';
  return 'לילה טוב';
}
