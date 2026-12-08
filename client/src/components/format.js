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

export const PURCHASE_STATUS = {
  pending: 'ממתינה לתשלום',
  paid: 'שולמה',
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
