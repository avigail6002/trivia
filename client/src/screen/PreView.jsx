import { useEffect, useRef, useState } from 'react';
import { TopBar, isBoomType } from './parts.jsx';
import { useAutoFit, usePreClock } from './hooks.js';
import { TIMED } from './heat.js';
import { sound } from './sound.js';

// שלבי ההכנה שלפני המענה (SPEC: intro → show → options → open). בשלבים האלה אין קבלת תגובות
export const PRE_STAGES = ['intro', 'show', 'options', 'est_show'];

// הטיימר מוצג רק בשלב האחרון לפני המענה. בהסבר אין טיימר, וגם לא בשאלה שאחריה עוד יבואו האפשרויות.
// גם בכרטיס הסבב של שאלה קבוצתית (show → team) – אותו טיימר כמו בשאר המשחק
export const hasPreTimer = (state) => ['show', 'options', 'est_show'].includes(state.stage)
  && ['open', 'est_open', 'boom', 'team'].includes(state.pre?.next);

// הנחיית ההקשה: בשלבי ההכנה – "עוד רגע" (מעומעם), בזמן המענה – "מקישים עכשיו" (ירוק ובולט).
// בשאלה הרגילה היא יושבת למעלה, מתחת לסרגל (sx-notice), ולפני המענה ההנחיה כתובת בגלולת הטיימר (PreDock). משותפת לכרטיס הסבב הקבוצתי
export function KeyHint({ stage, what, className = '' }) {
  const pre = PRE_STAGES.includes(stage);
  const live = TIMED.includes(stage);
  return (
    <span className={`sx-keyhint ${pre ? 'is-wait' : live ? 'is-live' : 'is-done'}${className ? ` ${className}` : ''}`}>
      <i aria-hidden />{pre ? 'עוד רגע מקישים' : 'מקישים עכשיו'}: {what}
    </span>
  );
}

// שאלת בום: שלב show נפתח בכרטיס "בום!" (pre.card_ms), ורק אחריו מוצגות השאלה והטיימר.
// מחזיר true כל עוד הכרטיס מוצג; מתעדכן לבד ברגע שהוא נגמר (ומחכה אם המשחק מוקפא – serverNow עומד)
export function useBoomCard(state, serverNow) {
  const pre = state.pre;
  const on = state.stage === 'show' && isBoomType(state.question?.type) && pre?.card_ms > 0 && pre.ends_at != null;
  const cardEnd = on ? pre.ends_at - (Number(pre.sec) || 0) * 1000 : 0;
  const [, tick] = useState(0);
  const left = on ? cardEnd - serverNow() : 0;
  useEffect(() => {
    if (!on) return undefined;
    const t = setInterval(() => { if (cardEnd - serverNow() <= 0) { tick((n) => n + 1); clearInterval(t); } }, 100);
    return () => clearInterval(t);
  }, [on, cardEnd, serverNow]);
  return on && left > 0;
}

const TYPE_NAME = { choice: 'אמריקאית', number: 'מספרית', poll: 'סקר', boom: 'שאלת בום', mines: 'שדה מוקשים', team_number: 'אש נגד קרח · מספר', team_word: 'אש נגד קרח · מילה' };
const TYPE_ICON = { choice: '🔘', number: '🔢', poll: '🗳', boom: '💥', mines: '💣', team_number: '🔥', team_word: '❄' };
const DEF_WARNING = 'הקשות ייקלטו אך ורק אחרי שהטיימר ייגמר!';

// טבעת הטיימר: מתרוקנת לפי pre.ends_at; ידני (ends_at=null) – שעון חול
export function PreRing({ clock }) {
  if (!clock) return null;
  if (clock.manual) return <div className="sx-pring is-manual"><span>⏳</span></div>;
  const urgent = clock.ms > 0 && clock.sec <= 3;
  return (
    <div className={`sx-pring ${urgent ? 'is-urgent' : ''}`} role="timer">
      <svg viewBox="0 0 100 100" aria-hidden>
        <circle className="sx-pring-bg" cx="50" cy="50" r="44" />
        <circle className="sx-pring-fg" cx="50" cy="50" r="44" pathLength="1" style={{ strokeDashoffset: 1 - clock.frac, opacity: clock.frac > 0 ? 1 : 0 }} />
      </svg>
      <b key={clock.sec}>{clock.sec}</b>
    </div>
  );
}

// מעל השאלה, מתחת לסרגל העליון: טיימר קטן ועדין + האזהרה מהשרת + מה יקישו (what), או רמז לשלב הבא
export function PreDock({ state, serverNow, what = null }) {
  const pre = state.pre || {};
  const clock = usePreClock(state.pre, serverNow);
  const next = pre.next;
  const hint = next === 'open' || next === 'est_open' || next === 'team' ? (what ? <>עוד רגע מקישים: {what}</> : 'עוד רגע – מקישים!')
    : next === 'boom' ? (state.question?.type === 'mines' ? 'עוד רגע – נכנסים לשדה!' : 'עוד רגע – מתחילים לנחש!') : null;
  return (
    <div className={`sx-pre ${clock && !clock.manual && clock.ms > 0 && clock.sec <= 3 ? 'is-urgent' : ''}`}>
      <PreRing clock={clock} />
      <div className="sx-pre-txt">
        <div className="sx-pre-warn"><i aria-hidden>⚠</i><b>{pre.warning || DEF_WARNING}</b></div>
        {(hint || clock?.manual) && <div className="sx-pre-hint">{clock?.manual ? 'ממתינים להמשך…' : hint}</div>}
      </div>
    </div>
  );
}

// סצנת ההסבר (stage 'intro'): מסך מלא. בלי נוסח השאלה ובלי טיימר – עוברת לבד בסוף הזמן שהוגדר
export function IntroScene({ state, serverNow }) {
  const { question: q, intro } = state;
  const type = intro?.type || q?.type || 'choice';
  const lines = String(intro?.text || '').split('\n').map((l) => l.trim()).filter(Boolean);
  const frameRef = useRef(null);
  const bodyRef = useRef(null);
  useAutoFit(frameRef, bodyRef);
  return (
    <div className={`sx-introscene is-${type}`}>
      <TopBar state={state} left={0} serverNow={serverNow} phase={5} />
      <section className="sx-is-frame" ref={frameRef}>
        <div className="sx-is-body" ref={bodyRef}>
          <div className="sx-is-badge"><span aria-hidden>{TYPE_ICON[type] || '❓'}</span>{TYPE_NAME[type] || 'שאלה'}</div>
          <h1 className="sx-is-title">{intro?.title || TYPE_NAME[type]}</h1>
          <div className="sx-is-orn" aria-hidden>✦ ✦ ✦</div>
          <ul className="sx-is-lines">
            {lines.map((l, i) => <li key={i} style={{ '--i': i }}><i aria-hidden>◆</i><span>{l}</span></li>)}
          </ul>
        </div>
      </section>
    </div>
  );
}

// ספירה לאחור דרמטית ב-3 השניות האחרונות של הטיימר המקדים (רכיב נפרד, כדי שהשעון לא ירנדר את כל הבמה)
export function PreTicker({ pre, serverNow }) {
  const clock = usePreClock(pre, serverNow);
  const sec = clock && !clock.manual && clock.ms > 0 ? clock.sec : null;
  useEffect(() => {
    if (sec != null && sec >= 1 && sec <= 3) sound.play(`count${sec}`);
  }, [sec]);
  return null;
}

// "עכשיו מקישים!": מופיע רק במעבר אמיתי משלב הכנה לקבלת תגובות (לא בטעינת דף באמצע)
export function useGoFlash(state) {
  const { stage, index } = state;
  const prev = useRef(null);
  const [fx, setFx] = useState(null);
  useEffect(() => {
    const was = prev.current;
    const key = `${state.chapter?.number}:${index}:${stage}`;
    prev.current = { stage, key };
    if (!was || was.key === key || !(stage === 'open' || stage === 'est_open') || !PRE_STAGES.includes(was.stage)) return undefined;
    setFx(key);
    const t = setTimeout(() => setFx((f) => (f === key ? null : f)), 2000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, index]);
  return fx === `${state.chapter?.number}:${index}:${stage}` ? fx : null; // לא נשאר תקוע אם השלב התחלף מהר
}

export function GoFlash() {
  return (
    <div className="sx-go" aria-hidden>
      <div className="sx-go-wave" />
      <div className="sx-go-banner"><span>👆</span>עכשיו מקישים!</div>
    </div>
  );
}
