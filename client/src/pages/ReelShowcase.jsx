import { ORG_SHOTS, REEL_SHOTS } from '../screen/reelShots.js';
import { useReelFrame } from './useReelFrame.js';

// דף הבית: הבזקים מהמסך האמיתי של המשחק (/screen/reel) במסגרת של מסך, ומתחתיה כפתור לכל רגע במשחק.
// המסך עצמו ב-iframe – כך הוא מתאים את עצמו לגודל המסגרת בדיוק כמו מסך ההקרנה באולם.
// הדיבור עם ההדמיה (השהיה / המשך, קפיצה לרגע, עצירה מחוץ לתצוגה, צלילים) – useReelFrame.
// text(field) – הטקסטים מהעורך (hero.reel): כפתור הצלילים, והשם של כל כפתור לפי המזהה של הרגע (card, choice…).
// שם שנמחק בעורך – השם הקבוע מ-REEL_SHOTS
// set='org' – הקטעים של המשחק למוסדות (במאמר שלהם): על רקע בהיר, וההשהיה והצלילים מעל המסך, ליד הכותרת
export default function ReelShowcase({ title, text = () => '', set = '' }) {
  const { frame, st, send, toggleSound } = useReelFrame();
  const org = set === 'org';
  const shots = org ? ORG_SHOTS : REEL_SHOTS;
  const cur = shots[st.i] || shots[0];
  const sound = text('sound').trim() || 'הפעלת צלילים';
  const controls = (
    <span className="ln-reel-ctl">
      <button
        type="button" className="ln-reel-play" onClick={() => send({ toggle: true })} disabled={!st.ready}
        aria-label={st.paused ? 'הפעלת ההדמיה' : 'השהיית ההדמיה'} title={st.paused ? 'הפעלה' : 'השהיה'}
      >
        <span aria-hidden="true">{st.paused ? '▶' : '❚❚'}</span>
      </button>
      <button
        type="button" className={`ln-reel-play ln-reel-snd${st.sound ? ' is-on' : ''}`} onClick={toggleSound} disabled={!st.ready}
        aria-pressed={st.sound} aria-label="צלילים" title={st.sound ? 'השתקת הצלילים' : 'הפעלת צלילים'}
      >
        <span aria-hidden="true">{st.sound ? '🔊' : '🔇'}</span>{org && <span className="ln-reel-snd-t">{st.sound ? 'השתקה' : sound}</span>}
      </button>
    </span>
  );
  return (
    <figure className={`ln-reel${org ? ' is-light' : ''}`}>
      {org ? <figcaption className="ln-reel-top"><span className="ln-reel-kicker">{title}</span>{controls}</figcaption> : <figcaption className="ln-reel-kicker">{title}</figcaption>}
      <div className={`ln-reel-frame${st.ready ? ' is-ready' : ''}`}>
        {/* תצוגה בלבד: הקוראים של מסך מקבלים את הכותרת והכפתורים שמתחת */}
        <iframe ref={frame} src={`/screen/reel${set && `?set=${set}`}`} title={title} loading="lazy" tabIndex={-1} aria-hidden="true" allow="autoplay" />
        {!org && st.ready && !st.sound && (
          <button type="button" className="ln-reel-hint" onClick={toggleSound}>
            <span aria-hidden="true">🔊</span> {sound}
          </button>
        )}
      </div>
      <div className="ln-reel-bar">
        {!org && controls}
        <ul className="ln-reel-shots" aria-label="רגעים במשחק">
          {shots.map((s, i) => {
            const on = st.ready && i === st.i;
            return (
              <li key={s.id}>
                <button type="button" className={on ? 'is-on' : ''} aria-current={on ? 'true' : undefined} onClick={() => send({ go: i })} disabled={!st.ready}>
                  <span aria-hidden="true">{s.icon}</span> {text(s.id).trim() || s.label}
                  {on && (
                    <i
                      key={st.n} className="ln-reel-prog" aria-hidden="true"
                      style={{ animationDuration: `${cur.dur}ms`, animationPlayState: st.paused ? 'paused' : 'running' }}
                    />
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </figure>
  );
}
