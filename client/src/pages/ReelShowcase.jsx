import { useCallback, useEffect, useRef, useState } from 'react';
import { REEL_SHOTS } from '../screen/reelShots.js';

// דף הבית: הבזקים מהמסך האמיתי של המשחק (/screen/reel) במסגרת של מסך, ומתחתיה כפתור לכל רגע במשחק.
// המסך עצמו ב-iframe – כך הוא מתאים את עצמו לגודל המסגרת בדיוק כמו מסך ההקרנה באולם.
// מדברים איתו ב-postMessage (רק מאותו אתר): השהיה / המשך, קפיצה לרגע מסוים, ועצירה כשהמסגרת לא בתצוגה.
// צלילים: הדפדפן מפעיל שמע רק בתוך לחיצה – לכן הכפתור קורא ישירות להדמיה (אותו אתר), ו-postMessage רק כגיבוי.
export default function ReelShowcase({ title }) {
  const frame = useRef(null);
  const [st, setSt] = useState({ ready: false, paused: false, i: 0, n: 0, sound: false });
  const send = useCallback((msg) => {
    frame.current?.contentWindow?.postMessage({ type: 'reel', ...msg }, window.location.origin);
  }, []);

  useEffect(() => {
    const on = (e) => {
      if (e.origin !== window.location.origin || e.source !== frame.current?.contentWindow) return;
      const d = e.data;
      if (d?.type !== 'reel-state') return;
      setSt({ ready: true, paused: !!d.paused, i: Number(d.i) || 0, n: Number(d.n) || 0, sound: !!d.sound });
    };
    window.addEventListener('message', on);
    return () => window.removeEventListener('message', on);
  }, []);

  // מחוץ לתצוגה – ההדמיה נעצרת (חוסך מעבד וסוללה), וחוזרת כשגוללים אליה
  useEffect(() => {
    const el = frame.current;
    if (!st.ready || !el || typeof IntersectionObserver === 'undefined') return undefined;
    const io = new IntersectionObserver(([en]) => send({ hidden: !en.isIntersecting }), { threshold: 0.15 });
    io.observe(el);
    return () => io.disconnect();
  }, [st.ready, send]);

  const toggleSound = () => {
    const on = !st.sound;
    try {
      const direct = frame.current?.contentWindow?.reelSound;
      if (typeof direct === 'function') { direct(on); return; }
    } catch { /* ignore */ }
    send({ sound: on });
  };

  const cur = REEL_SHOTS[st.i] || REEL_SHOTS[0];
  return (
    <figure className="ln-reel">
      <figcaption className="ln-reel-kicker">{title}</figcaption>
      <div className={`ln-reel-frame${st.ready ? ' is-ready' : ''}`}>
        {/* תצוגה בלבד: הקוראים של מסך מקבלים את הכותרת והכפתורים שמתחת */}
        <iframe ref={frame} src="/screen/reel" title={title} loading="lazy" tabIndex={-1} aria-hidden="true" allow="autoplay" />
        {st.ready && !st.sound && (
          <button type="button" className="ln-reel-hint" onClick={toggleSound}>
            <span aria-hidden="true">🔊</span> הפעלת צלילים
          </button>
        )}
      </div>
      <div className="ln-reel-bar">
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
          <span aria-hidden="true">{st.sound ? '🔊' : '🔇'}</span>
        </button>
        <ul className="ln-reel-shots" aria-label="רגעים במשחק">
          {REEL_SHOTS.map((s, i) => {
            const on = st.ready && i === st.i;
            return (
              <li key={s.id}>
                <button type="button" className={on ? 'is-on' : ''} aria-current={on ? 'true' : undefined} onClick={() => send({ go: i })} disabled={!st.ready}>
                  <span aria-hidden="true">{s.icon}</span> {s.label}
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
