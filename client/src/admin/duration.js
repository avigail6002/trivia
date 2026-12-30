// הערכת אורך המשחק בעריכה. זו הערכה גסה: זמני השאלה כפי שהוגדרו, ועוד זמן ממוצע לחשיפה, לתגובות ולמעבר לשאלה הבאה
import { kindOf } from './heat.js';

const TALK = 50;        // אחרי כל שאלה: חשיפה, ניקוד ותגובות של המשתתפים
const TALK_AUTO = 28;   // בריצה אוטומטית אין המתנה למנחה
const CHAPTER = 45;     // פתיחה וסיכום של כל פרק
const SPECIAL = { boom: 110, mines: 210 };   // בום (הצגת השחקנים, ניחושים וניצחון) ושדה מוקשים (תור אחרי תור)

const secondsOf = (it, talk) => {
  const q = it.question || {};
  const media = (q.media || []).reduce((s, m) => s + (Number(m.sec) || 6), 0);
  const show = (q.show_sec ?? 5) + (q.options?.length ? q.options_sec ?? 3 : 0) + media;
  const special = SPECIAL[kindOf(q.type, it.mode)];
  return show + (special || (Number(q.time_limit_sec) || 15) + talk);
};

export function gameMinutes(items, { chapters = 1, autoplay = false } = {}) {
  if (!items.length) return 0;
  const sec = items.reduce((s, it) => s + secondsOf(it, autoplay ? TALK_AUTO : TALK), 0) + chapters * CHAPTER;
  return Math.max(5, Math.round(sec / 300) * 5);
}

const HOURS = { 1: 'שעה', 2: 'שעתיים' };
export function minutesText(min) {
  if (!min) return '';
  if (min === 30) return 'בערך חצי שעה';
  if (min < 60) return `בערך ${min} דקות`;
  const m = Math.round(min / 15) * 15;   // מעל שעה – ברבעי שעה
  const h = Math.floor(m / 60);
  return `בערך ${HOURS[h] || `${h} שעות`}${{ 0: '', 15: ' ורבע', 30: ' וחצי', 45: ' ו-45 דקות' }[m % 60]}`;
}
