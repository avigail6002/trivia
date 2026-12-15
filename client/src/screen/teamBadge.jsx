import '../styles/fireice.css';

// סימן הקבוצה ("אש נגד קרח") על אייקון של שחקן: אש קטנה או קרח קטן בפינה העליונה.
// מוצג רק כשלשחקן יש קבוצה (players[i].team – כשיש במשחק שאלות קבוצתיות).
// mini – לאייקונים קטנים (לובי, טבלאות, שחקנים בשאלות): הגודל יחסי לאייקון (--av)
export function TeamBadge({ team, mini = false }) {
  if (team !== 'fire' && team !== 'ice') return null;
  return <span className={`fi-badge is-${team}${mini ? ' is-mini' : ''}`} aria-hidden>{team === 'fire' ? '🔥' : '❄'}</span>;
}
