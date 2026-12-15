// רצף ההבזקים של ההדמיה בדף הבית (/screen/reel). משותף להדמיה עצמה (Reel.jsx)
// ולדף הבית – הכפתורים שמתחת למסגרת (קובץ קטן, כדי שדף הבית לא יטען את כל ההדמיה).
// dur – כמה זמן (ms) כל רגע על המסך (מותאם לזמנים שבתוך Reel.jsx: החשיפה, ההקשות, הפגיעות)
export const REEL_SHOTS = [
  { id: 'card', icon: '💥', label: 'שאלת הבום', dur: 1900 },
  { id: 'choice', icon: '🎯', label: 'שאלה אמריקאית', dur: 5800 },
  { id: 'poll', icon: '🗳', label: 'תוצאות סקר', dur: 2200 },
  { id: 'mines', icon: '💣', label: 'שדה מוקשים', dur: 4900 },
  { id: 'team', icon: '🔥', label: 'אש נגד קרח', dur: 3700 },
  { id: 'word', icon: '🔤', label: 'ניחוש מילה', dur: 3900 },
  { id: 'boom', icon: '👑', label: 'פגיעה בבום', dur: 5100 },
];
