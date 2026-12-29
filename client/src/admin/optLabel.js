// תשובה בלי טקסט (תמונה / סרטון / קטע קול) – השם שלה בדוחות, ברשימות ובלוח המנחה. תואם ל-optLabel ב-services/questions.js
const NAMES = { image: 'תמונה', video: 'סרטון', audio: 'קטע' };
export const optLabel = (o, i) => o?.text || (o?.media ? `${NAMES[o.media.kind] || 'תשובה'} ${i + 1}` : '');
