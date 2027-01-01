// זרימת המנחה: מה הפעולה הבאה בכל שלב. משותף ללוח המנחה ולשליטה ממסך ההקרנה
import { isBoomKind, isTeamKind, typeOf } from './heat.js';

// פתיחת שאלה "מסוג בום": בום רגיל, או שדה מוקשים
const openBoomAct = (q) => (typeOf(q?.type) === 'mines'
  ? { action: 'next', label: 'פתיחת שדה המוקשים', icon: '💣', cls: 'boom' }
  : { action: 'next', label: 'פתיחת שאלת הבום', icon: '💥', cls: 'boom' });
// פתיחת שאלה קבוצתית (קודם, אם צריך – מסך הקבוצות)
const openTeamAct = () => ({ action: 'next', label: 'פתיחת השאלה הקבוצתית', icon: '🔥', cls: 'team', hint: 'לפני השאלה – מסך הקבוצות (בפעם הראשונה, או בהגרלה לפני כל שאלה קבוצתית)' });
// המעבר לפריט הבא בפרק – לפי הסוג שלו
function toNextAct(next) {
  const t = typeOf(next?.type);
  if (t === 'mines') return { action: 'next', label: 'לשדה המוקשים 💣', icon: '💣', cls: 'boom' };
  if (t === 'boom') return { action: 'next', label: 'לשאלת הבום 💥', icon: '💥', cls: 'boom' };
  if (isTeamKind(t)) return { action: 'next', label: 'לשאלה הקבוצתית 🔥', icon: '🔥', cls: 'team' };
  return { action: 'next', label: 'השאלה הבאה', icon: '▶' };
}

// כשדף ההמתנה מוצג או שהמשחק מוקפא: הפעולה הבאה היא תמיד לחזור למשחק
export function resumeStep(state) {
  if (state?.wait) return { action: 'wait', body: { show: false }, label: state.wait.kind === 'end' ? 'חזרה למנצחים' : state.wait.froze ? 'המשך המשחק' : 'הורדת דף ההמתנה', icon: '▶' };
  return state?.paused ? { action: 'resume', label: 'המשך המשחק', icon: '▶' } : null;
}

// השלב הכללי של הערב
export function phaseOf(state) {
  const { game, stage, chapter } = state;
  if (game.status === 'draft') return 'draft';
  if (game.status === 'ended') return 'ended';
  if (stage === 'chapter_end') return 'chapter_end';
  if (!chapter) return 'lobby';
  if (stage === 'boom' || stage === 'boom_end') return 'boom';
  if (stage === 'team' || stage === 'team_end') return 'team';   // סבב קבוצתי: רץ / התוצאה מוצגת
  if (stage === 'idle' || !stage) return 'ready';
  return 'question';
}

// שלבי ההכנה לפני המענה: הסבר, מסך הקבוצות (שאלה קבוצתית), השאלה, האפשרויות, שאלת ההערכה בסקר
export const PRE_STAGES = ['intro', 'teams', 'show', 'options', 'est_show'];
export const isPreStage = (stage) => PRE_STAGES.includes(stage);

// הפעולה בשלבי ההכנה: next תמיד; בשלב האחרון לפני המענה – "פתיחת המענה", ובסופו (≤2 שניות) מושבתת
function preAction(state, now) {
  const { stage, pre } = state;
  const isBoomQ = isBoomKind(state.question?.type);
  const mines = typeOf(state.question?.type) === 'mines';
  if (stage === 'intro') return { action: 'next', label: 'דילוג על ההסבר', icon: '⏭', hint: 'מסך ההסבר מוצג לשחקנים' };
  if (stage === 'teams') {
    return { action: 'next', label: 'המשך – דילוג על מסך הקבוצות', icon: '⏭', cls: 'team', hint: 'מסך הקבוצות מוצג באולם (כ-10 שניות) – ממשיך לבד' };
  }
  const nxt = pre?.next;
  // שאלה קבוצתית: כרטיס הסבב מוצג → פתיחת הסבב
  if (nxt === 'team' || (isTeamKind(state.question?.type) && stage === 'show')) {
    return { action: 'next', label: 'פתיחת הסבב עכשיו', icon: '🔥', cls: 'team', hint: state.team?.single
      ? 'כרטיס הסבב מוצג – הסבב נפתח לבד בסוף הטיימר. כל שחקן ינחש פעם אחת; הממוצע הגבוה לוקח'
      : 'כרטיס הסבב מוצג – הסבב נפתח לבד בסוף הטיימר. כולם ינחשו שוב ושוב עד פגיעה או סוף הזמן' };
  }
  if (nxt === 'options') return { action: 'next', label: 'הצגת האפשרויות עכשיו', icon: '▶' };
  // השלב האחרון לפני המענה
  if (nxt !== 'boom' && pre?.ends_at && pre.ends_at - now <= 2000) {
    return { action: 'next', label: 'המענה נפתח...', icon: '⏳', disabled: true };
  }
  if (nxt === 'boom' || (isBoomQ && stage === 'show')) {
    return mines
      ? { action: 'next', label: 'פתיחת שדה המוקשים', icon: '💣', cls: 'boom', hint: 'המתמודדים נכנסים לשדה – התורות רצים לבד' }
      : { action: 'next', label: 'פתיחת הבום', icon: '💥', cls: 'boom', hint: 'השחקנים יוכלו להתחיל לנחש' };
  }
  if (pre?.tour) return { action: 'next', label: 'פתיחת המענה (2 שניות)', icon: '▶', hint: 'המסך מציג את התשובות אחת אחת. בסוף הסבב המענה נפתח לבד' };
  return { action: 'next', label: 'פתיחת המענה (2 שניות)', icon: '▶', hint: 'המענה ייפתח בעוד 2 שניות' };
}

// הפעולה הראשית המומלצת לפי השלב
// now – השעה לפי שעון השרת (ברירת מחדל: שעון המחשב)
export function primaryFor(state, now = Date.now()) {
  const { game, stage, chapter, question: q, counts = {} } = state;
  const phase = phaseOf(state);
  const isPoll = typeOf(q?.type) === 'poll';
  const isBoomQ = isBoomKind(q?.type);
  const isTeamQ = isTeamKind(q?.type);
  const revealLabel = chapter && chapter.elim === false ? 'חשיפה' : 'חשיפה והדחה';
  switch (phase) {
    case 'draft':
      // locked: אין זכאות להפעלה – הלחיצה פותחת את חלון הקופון / התשלום (השרת חוסם בכל מקרה)
      return state.locked
        ? { action: 'start', label: 'פתיחת הלובי', icon: '🔒', locked: true, disabled: !state.total, hint: 'הפעלת משחקים כרוכה בתשלום או בקוד קופון' }
        : { action: 'start', label: 'פתיחת הלובי', icon: '▶', disabled: !state.total, hint: 'השחקנים יוכלו להתקשר ולהצטרף' };
    case 'ended':
      return { action: 'wait', body: { show: true }, label: 'מסך סיום', icon: '👋', hint: 'עולה לבד אחרי המנצחים. לחיצה מקדימה אותו' };
    case 'lobby':
      return { action: 'chapter', label: 'פתיחת פרק 1', icon: '▶', disabled: !state.total, hint: `${counts.players ?? 0} שחקנים בפנים` };
    case 'ready':
      if (q?.media_before) return { action: 'next', label: 'הצגת המדיה (לפני השאלה)', icon: '🖼', hint: 'ייתכן שיופיע קודם מסך הסבר; הלחיצה הבאה תציג את השאלה' };
      if (isTeamQ) return openTeamAct();
      return isBoomQ
        ? openBoomAct(q)
        : { action: 'next', label: chapter?.item_no > 1 ? 'פתיחת השאלה הבאה' : 'פתיחת השאלה הראשונה', icon: '▶' };
    case 'question':
      if (isPreStage(stage)) return preAction(state, now);
      switch (stage) {
        case 'open': return { action: 'close', label: isPoll ? 'סגירת ההצבעה' : 'סגירת השאלה', icon: '■' };
        case 'closed': return isPoll
          ? { action: 'open_estimate', label: 'פתיחת שלב ההערכה', icon: '📊' }
          : { action: 'reveal', label: revealLabel, icon: '✦' };
        case 'est_open': return { action: 'close', label: 'סגירת ההערכה', icon: '■' };
        case 'est_closed': return { action: 'reveal', label: 'הצגת תוצאות הסקר', icon: '📊', hint: 'קודם התוצאות, אחר כך החשיפה' };
        case 'poll_result': return { action: 'reveal', label: revealLabel, icon: '✦' };
        case 'media': return isBoomQ
          ? openBoomAct(q)
          : { action: 'next', label: 'פתיחת השאלה', icon: '▶' };
        case 'revealed':
          if (state.media_after) return { action: 'next', label: 'הצגת המדיה (אחרי השאלה)', icon: '🖼' };
        // fallthrough
        case 'media_after': {
          const left = chapter ? chapter.items - chapter.item_no : 0;
          const toBoom = state.next_item ? isBoomKind(state.next_item.type) && state.next_item.same_chapter : left === 1;
          if (state.next_item?.same_chapter && isTeamKind(state.next_item.type)) return toNextAct(state.next_item);
          return toBoom
            ? (typeOf(state.next_item?.type) === 'mines'
              ? { action: 'next', label: 'לשדה המוקשים 💣', icon: '💣', cls: 'boom' }
              : { action: 'next', label: 'לשאלת הבום 💥', icon: '💥', cls: 'boom' })
            : { action: 'next', label: 'השאלה הבאה', icon: '▶' };
        }
        default: return null;
      }
    case 'boom': {
      if (stage === 'boom_end') {
        // דו־קרב בונוס הוכרע: ממשיכים בפרק (או מסיימים אותו לפי הניקוד)
        const more = state.next_item && state.next_item.same_chapter;
        return more
          ? { action: 'next', label: typeOf(state.next_item.type) === 'mines' ? 'לשדה המוקשים הבא 💣' : state.next_item.type === 'boom' ? 'לשאלת הבום הבאה 💥' : isTeamKind(state.next_item.type) ? 'לשאלה הקבוצתית 🔥' : 'המשך לשאלה הבאה', icon: '▶', hint: 'כל השחקנים חוזרים לשחק' }
          : { action: 'next', label: 'סיום הפרק', icon: '🏁', hint: 'המנצח בפרק – לפי הניקוד בפרק' };
      }
      if (typeOf(q?.type) === 'mines') return { action: null, label: 'שדה המוקשים רץ – התורות עוברים לבד', icon: '💣', disabled: true, cls: 'boom' };
      return { action: null, label: 'הבום רץ – ממתינים לפגיעה', icon: '💥', disabled: true, cls: 'boom' };
    }
    case 'team': {
      if (stage === 'team') {
        return state.team?.single
          ? { action: null, label: 'הסבב רץ – כל שחקן מנחש פעם אחת', icon: '🔥', disabled: true, cls: 'team', hint: 'נגמר כשכולם ניחשו או בסוף הזמן. אפשר להאריך (+30 שניות) או לסיים עכשיו' }
          : { action: null, label: 'הסבב רץ – כולם מנחשים', icon: '🔥', disabled: true, cls: 'team', hint: 'נגמר בפגיעה מדויקת או בסוף הזמן. אפשר להאריך (+30 שניות) או לסיים עכשיו' };
      }
      // team_end: התוצאה מוצגת – הבא
      const more = state.next_item ? state.next_item.same_chapter : Boolean(chapter && chapter.item_no < chapter.items);
      if (more) return { ...toNextAct(state.next_item), hint: 'התוצאה מוצגת על המסך' };
      return chapter?.team_only
        ? { action: 'next', label: 'סיום הפרק', icon: '🏁', hint: 'פרק קבוצתי – בלי מנצח בפרק. במסך סוף הפרק – תוצאת הקבוצות' }
        : { action: 'next', label: 'סיום הפרק', icon: '🏁', hint: 'המנצח בפרק – לפי הניקוד בפרק' };
    }
    case 'chapter_end': {
      const more = chapter && chapter.number < chapter.count;
      return more
        ? { action: 'chapter', label: `פתיחת פרק ${chapter.number + 1}`, icon: '▶' }
        : { action: 'end', label: 'סיום הערב והכרזה', icon: '🏆' };
    }
    default: return null;
  }
}

export function secondaryFor(state) {
  if (state.game.status !== 'live') return null;
  const isPoll = typeOf(state.question?.type) === 'poll';
  if (state.stage === 'open' && !isPoll) return { action: 'reveal', label: 'סגירה וחשיפה מיד' };
  if (state.stage === 'est_open') return { action: 'reveal', label: 'סגירה והצגת התוצאות מיד' };
  if (state.stage === 'boom' && typeOf(state.question?.type) === 'mines') {
    return { action: 'reveal', label: 'סגירת שדה המוקשים', confirm: 'לסגור את שדה המוקשים עכשיו? כל מי שעדיין בשדה – שורד ומתחלק בנקודות.' };
  }
  if (state.stage === 'team') {
    return { action: 'reveal', label: 'סיום הסבב והכרעה', confirm: state.team?.single
      ? 'לסיים את הסבב עכשיו? מי שלא ניחש מקבל 0, ומנצחת הקבוצה עם הממוצע הגבוה (שוויון – תיקו).'
      : 'לסיים את הסבב עכשיו? מנצחת הקבוצה שהגיעה הכי קרוב (אם אף אחד לא ניחש – אין מנצחת).' };
  }
  if (state.stage === 'boom') {
    return { action: 'reveal', label: 'סגירת הבום והכרעה', confirm: 'לסגור את הבום עכשיו? המנצח: הניחוש הקרוב ביותר (ואם אין ניחושים – הניקוד הגבוה בפרק).' };
  }
  if (state.stage === 'chapter_end' && state.chapter && state.chapter.number < state.chapter.count) {
    return { action: 'end', label: 'סיום הערב', confirm: 'לסיים את הערב עכשיו ולהציג את הפודיום?' };
  }
  return null;
}
