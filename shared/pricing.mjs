// הטקסטים של חבילות המחיר – מקום אחד לדפדפן (client/src/pages/Landing.jsx) ולתוכן שהשרת מכניס לדף (services/prerender.js),
// כך שסורק שלא מריץ JavaScript קורא בדיוק את מה שהמבקר רואה
export function formatPrice(agorot) {
  const shekels = (Number(agorot) || 0) / 100;
  return shekels.toLocaleString('he-IL', { minimumFractionDigits: Number.isInteger(shekels) ? 0 : 2, maximumFractionDigits: 2 });
}

export function validityText(p) {
  if (p.kind === 'subscription' && p.period_days) {
    if (p.period_days === 30 || p.period_days === 31) return 'לחודש';
    if (p.period_days === 365) return 'לשנה';
    return `ל־${p.period_days} ימים`;
  }
  if (p.kind === 'event' && p.valid_hours) {
    if (p.valid_hours % 24 === 0) {
      const days = p.valid_hours / 24;
      return days === 1 ? 'למשך יממה' : `למשך ${days} ימים`;
    }
    return `למשך ${p.valid_hours} שעות`;
  }
  return '';
}

const KIND_ORDER = { event: 0, subscription: 1 };
export const sortProducts = (list) => [...list]
  .sort((a, b) => (KIND_ORDER[a.kind] ?? 9) - (KIND_ORDER[b.kind] ?? 9) || (a.price_agorot || 0) - (b.price_agorot || 0));
