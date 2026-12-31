import { useEffect, useMemo, useRef, useState } from 'react';
import { bandOf } from './heat.js';
import { sound } from './sound.js';

// תשובות עם קובץ (תמונה / אודיו / וידאו, עם או בלי טקסט) בשאלה אמריקאית – services/questions.js, parseOptMedia.
// תמונות: כולן יחד, ככרטיסים. אודיו / וידאו: קודם סבב – כל תשובה בגדול, אחת אחרי השנייה, עד סוף הקטע – ואז כולן יחד

export const isPlayable = (o) => Boolean(o?.media && o.media.kind !== 'image');
export const hasOptMedia = (opts) => (opts || []).some((o) => o?.media);

// טעינה מראש, כבר כשהשאלה מוצגת – כדי שהתשובות יופיעו ויתנגנו בלי המתנה
export function OptionPreload({ list }) {
  if (!list?.length) return null;
  return (
    <div hidden aria-hidden>
      {list.map((m) => (m.kind === 'image' ? <img key={m.url} src={m.url} alt="" />
        : m.kind === 'video' ? <video key={m.url} src={m.url} preload="auto" muted /> : <audio key={m.url} src={m.url} preload="auto" />))}
    </div>
  );
}

const AudioWave = ({ n = 9 }) => (
  <span className="sx-om-wave" aria-hidden>{Array.from({ length: n }, (_, i) => <i key={i} style={{ '--i': i }} />)}</span>
);

// התמונה כולה נראית תמיד (בלי חיתוך); הרקע שמסביב – אותה תמונה מטושטשת
function Still({ media }) {
  if (media.kind === 'image') return <><i className="sx-om-blur" style={{ backgroundImage: `url("${media.url}")` }} aria-hidden /><img src={media.url} alt="" draggable={false} /></>;
  if (media.kind === 'video') return <><video src={`${media.url}#t=0.1`} muted playsInline preload="metadata" /><span className="sx-om-play" aria-hidden /></>;
  return <AudioWave />;
}

// כל התשובות יחד. בחשיפה – עם האחוז והחום של כל אחת
export function MediaOptions({ opts, inert = false, revealed = false }) {
  const long = opts.some((o) => String(o.text || '').length > 16);
  return (
    <div className={`sx-omgrid is-n${opts.length} ${inert ? 'is-inert' : ''} ${revealed ? 'is-rev' : ''} ${long ? 'is-longtext' : ''} ${opts.some((o) => o.text) ? '' : 'is-notext'}`}>
      {opts.map((o, i) => {
        const b = revealed && o.percent != null ? bandOf(o.percent) : null;
        return (
          <div key={o.n} className={`sx-om is-${o.media?.kind || 'text'} ${b ? `is-hot is-b-${b.key}` : ''} ${b && o.percent >= 90 ? 'is-top' : ''}`} style={{ '--heat': b?.color, '--i': i }}>
            {o.media && <div className="sx-om-pic"><Still media={o.media} /></div>}
            <span className="sx-om-n">{o.n}</span>
            {b && <span className="sx-om-p">{o.percent}%</span>}
            {o.text && <span className="sx-om-t"><bdi>{o.text}</bdi></span>}
          </div>
        );
      })}
    </div>
  );
}

// מנגן את הקטע של התשובה שבתורה. at – כמה שניות כבר עברו (מסך שנפתח באמצע ממשיך מהמקום הנכון)
function Player({ media, at, paused }) {
  const ref = useRef(null);
  const from = useRef(at);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    if (from.current > 0.8) el.currentTime = from.current;
    return () => el.pause();
  }, []);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (paused) { el.pause(); return; }
    // דפדפן שחוסם קול לפני הלחיצה הראשונה במסך: לפחות התמונה רצה
    el.play().catch((e) => { if (e?.name === 'NotAllowedError') { el.muted = true; el.play().catch(() => {}); } });
  }, [paused]);
  return media.kind === 'video' ? <video ref={ref} src={media.url} playsInline preload="auto" /> : <><AudioWave n={19} /><audio ref={ref} src={media.url} preload="auto" /></>;
}

// איפה עומד הסבב לפי שעון השרת: i – התשובה שבתורה (‎-1 = עוד לא התחיל, מספר התשובות = הסתיים), t – אלפיות מתחילתה
export function tourNow(tour, now) {
  if (now < tour[0].at) return { i: -1, t: 0 };
  for (let i = tour.length - 1; i >= 0; i--) {
    if (now < tour[i].at) continue;
    const t = now - tour[i].at;
    return i === tour.length - 1 && t > tour[i].ms + 700 ? { i: tour.length, t: 0 } : { i, t };
  }
  return { i: -1, t: 0 };
}

export function OptionTour({ q, pre, serverNow, paused }) {
  const opts = q.options || [];
  const start = pre.ends_at - pre.sec * 1000;
  const [now, setNow] = useState(() => serverNow() - start);
  useEffect(() => {
    const f = () => setNow(serverNow() - start);
    f();
    const t = setInterval(f, 100);
    return () => clearInterval(t);
  }, [start, serverNow]);
  useEffect(() => { sound.duck(true); return () => sound.duck(false); }, []);
  const { i, t } = useMemo(() => tourNow(pre.tour, now), [pre.tour, now]);
  if (i >= opts.length) return <MediaOptions opts={opts} />;
  const o = i >= 0 ? opts[i] : null;
  const ms = o ? pre.tour[i].ms : 1;
  return (
    <div className="sx-tour">
      <div className={`sx-tour-now is-${o?.media?.kind || 'text'}`} key={`${start}:${i}`}>
        {o && (
          <>
            {o.media && (
              <div className="sx-tour-pic">
                {isPlayable(o) ? <Player media={o.media} at={t / 1000} paused={paused} /> : <Still media={o.media} />}
              </div>
            )}
            <span className="sx-tour-n">{o.n}</span>
            {o.text && <span className="sx-tour-t"><bdi>{o.text}</bdi></span>}
            <span className="sx-tour-bar" aria-hidden><i style={{ scale: `${Math.min(1, t / ms)} 1` }} /></span>
          </>
        )}
      </div>
      <div className="sx-tour-row">
        {opts.map((x, k) => (
          <span key={x.n} className={`sx-tour-chip ${k === i ? 'is-now' : k < i ? 'is-done' : ''}`}>
            <b>{x.n}</b>{x.text ? <bdi>{x.text}</bdi> : null}
          </span>
        ))}
      </div>
    </div>
  );
}
