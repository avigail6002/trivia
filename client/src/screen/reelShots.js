// רצף ההבזקים של ההדמיה בדף הבית (/screen/reel). משותף להדמיה עצמה (Reel.jsx)
// ולדף הבית – הכפתורים שמתחת למסגרת (קובץ קטן, כדי שדף הבית לא יטען את כל ההדמיה).
// dur – כמה זמן (ms) כל רגע על המסך (מותאם לזמנים שבתוך Reel.jsx: החשיפה, ההקשות, הפגיעות)
export const REEL_SHOTS = [
  { id: 'card', icon: '💥', label: 'שאלת הבום', dur: 1900 },
  { id: 'choice', icon: '🔘', label: 'שאלה אמריקאית', dur: 5800 },
  { id: 'poll', icon: '🗳', label: 'תוצאות סקר', dur: 2200 },
  { id: 'mines', icon: '💣', label: 'שדה מוקשים', dur: 4900 },
  { id: 'team', icon: '🔥', label: 'אש נגד קרח', dur: 3700 },
  { id: 'word', icon: '🔤', label: 'ניחוש מילה', dur: 3900 },
  { id: 'boom', icon: '👑', label: 'פגיעה בבום', dur: 5100 },
];

// ההדמיה הארוכה של דף "השאלות המיוחדות" (/screen/reel?set=tour): קטע שלם לכל סוג שאלה, מההתחלה ועד ההכרעה.
// הזמנים שבתוך כל קטע – ב-screen/tour.js (dur כאן חייב להתאים להם). id – גם המפתח של כרטיס ההסבר בדף (boom.<id>)
export const TOUR_SHOTS = [
  { id: 'boom', icon: '💥', label: 'שאלת הבום', dur: 28500 },
  { id: 'mines', icon: '💣', label: 'שדה מוקשים', dur: 26600 },
  { id: 'teams', icon: '🔥', label: 'אש נגד קרח', dur: 26700 },
  { id: 'word', icon: '🔤', label: 'ניחוש מילה', dur: 24100 },
];

// ההדמיה למוסדות (/screen/reel?set=org, במאמר לבתי ספר ומוסדות). מה רואים בכל קטע – ב-OrgReel.jsx
export const ORG_SHOTS = [
  { id: 'lobby', icon: '👥', label: 'הקבוצות מתמלאות', dur: 5600 },
  { id: 'ask', icon: '🔘', label: 'כל האולם עונה', dur: 5000 },
  { id: 'reveal', icon: '📊', label: 'הניקוד לקבוצות', dur: 9400 },
  { id: 'pick', icon: '⭐', label: 'הנציגים עולים', dur: 8600 },
  { id: 'boom', icon: '💥', label: 'שאלת הבום', dur: 10200 },
  { id: 'table', icon: '🏁', label: 'טבלת הקבוצות', dur: 6800 },
  { id: 'podium', icon: '🏆', label: 'הקבוצה המנצחת', dur: 8200 },
];
