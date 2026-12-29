import { useEffect, useRef, useState } from 'react';
import { MEDIA_MAX_BYTES, uploadMedia } from './uploadMedia.js';

// קובץ של תשובה אחת בשאלה אמריקאית: תמונה, אודיו או וידאו (services/questions.js – parseOptMedia).
// o.media = { file, kind, url, dur } · dur – אורך הקטע בשניות, נמדד כאן לפני ההעלאה: לפיו המסך יודע מתי לעבור לתשובה הבאה

const PROBE_MS = 8000;
// אורך של קובץ אודיו / וידאו. יש הקלטות מהטלפון שבהן האורך לא רשום בקובץ – קפיצה לסוף מגלה אותו
function durationOf(file) {
  if (!/^(audio|video)\//.test(file.type)) return Promise.resolve(null);
  return new Promise((resolve) => {
    const el = document.createElement(file.type.startsWith('video') ? 'video' : 'audio');
    const url = URL.createObjectURL(file);
    const done = (v) => { clearTimeout(t); URL.revokeObjectURL(url); el.removeAttribute('src'); resolve(v > 0 && Number.isFinite(v) ? v : null); };
    const t = setTimeout(() => done(null), PROBE_MS);
    el.preload = 'metadata';
    el.onloadedmetadata = () => {
      if (Number.isFinite(el.duration)) return done(el.duration);
      el.ondurationchange = () => { if (Number.isFinite(el.duration)) done(el.duration); };
      el.currentTime = 1e7;
    };
    el.onerror = () => done(null);
    el.src = url;
  });
}

const DUR_MAX = 180;
const KIND = { image: 'תמונה', video: 'וידאו', audio: 'אודיו' };

export default function OptionMedia({ n, media, onChange }) {
  const [progress, setProgress] = useState(null);   // null = אין העלאה
  const [err, setErr] = useState('');
  const fileRef = useRef(null);
  const job = useRef(null);
  useEffect(() => () => job.current?.abort(), []);

  const upload = async (file) => {
    if (fileRef.current) fileRef.current.value = '';
    if (!file) return;
    setErr('');
    if (file.size > MEDIA_MAX_BYTES) { setErr('הקובץ גדול מדי (עד 500MB)'); return; }
    setProgress(0);
    const j = uploadMedia(file, setProgress);
    job.current = j;
    try {
      const [r, dur] = await Promise.all([j.promise, durationOf(file)]);
      if (r.kind !== 'image' && dur > DUR_MAX) setErr(`הקטע ארוך מ-${DUR_MAX / 60} דקות – במשחק יושמעו רק ${DUR_MAX / 60} הדקות הראשונות`);
      onChange({ file: r.file, kind: r.kind, url: r.url, ...(r.kind === 'image' ? {} : { dur: Math.round((dur || 10) * 10) / 10 }) });
    } catch (e) {
      if (job.current === j) setErr(e.message);
    } finally {
      if (job.current === j) { job.current = null; setProgress(null); }
    }
  };
  const busy = progress != null;

  return (
    <div className="qopt-media">
      <input ref={fileRef} type="file" hidden accept="image/*,video/*,audio/*" onChange={(e) => upload(e.target.files?.[0])} />
      {media && (
        <span className={`qopt-prev is-${media.kind}`}>
          {media.kind === 'image' && <img src={media.url} alt={`התמונה של תשובה ${n}`} />}
          {media.kind === 'video' && <video src={media.url} controls preload="metadata" />}
          {media.kind === 'audio' && <audio src={media.url} controls preload="metadata" />}
        </span>
      )}
      <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => fileRef.current?.click()}>
        {busy ? (progress < 100 ? `מעלה… ${progress}%` : 'שומר…') : media ? 'החלפה' : '🖼 תמונה, אודיו או וידאו'}
      </button>
      {busy && <button type="button" className="btn btn-ghost btn-sm" onClick={() => job.current?.abort()}>ביטול</button>}
      {media && !busy && <button type="button" className="btn btn-ghost btn-sm" onClick={() => onChange(null)}>הסרה</button>}
      {media && media.kind !== 'image' && <small className="hint">{KIND[media.kind]} · {Math.round(media.dur || 0)} שניות</small>}
      {err && <div className="alert alert-error">{err}</div>}
    </div>
  );
}
