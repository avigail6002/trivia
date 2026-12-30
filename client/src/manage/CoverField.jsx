import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import AdPhoto, { autoAdView } from '../components/AdPhoto.jsx';
import { NO_COVER, coverId, coverSrc, isUpload } from '../components/PackCover.jsx';
import usePanZoom from '../components/usePanZoom.js';
import { AdSlide } from '../pages/Promo.jsx';
import { CoverGrid, coverOptions } from './CoverPicker.jsx';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const MAX_Z = 2.5;

// התמונה של משחק מוכן או של כותרת משותפת: גלריה אחת לכל המקומות, והמיקום שלה בפרסומת הצד – בגרירה על הפרסומת עצמה.
// auto – מה שמוצג בלי בחירה (p ל-coverId); promo – מה שכתוב בפרסומת; onChange(cover, view)
export default function CoverField({ auto, promo, cover, view, onChange, title = 'התמונה', autoName, note, innerRef }) {
  const file = useRef(null);
  const [own, setOwn] = useState(isUpload(cover) ? cover : '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { if (isUpload(cover)) setOwn(cover); }, [cover]);
  const upload = async (picked) => {
    if (!picked) return;
    setBusy(true); setError('');
    try {
      const body = new FormData();
      body.append('image', picked);
      onChange((await api('/api/admin/pack-groups/cover', { method: 'POST', body })).cover, null);
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  };
  const id = coverId(auto, cover);
  return (
    <section className="group-photo" ref={innerRef} aria-labelledby="cf-title">
      <div>
        <h3 id="cf-title" className={title ? undefined : 'sr-only'}>{title || 'התמונה'}</h3>
        <p className="sub-note">{note || 'אותה תמונה מופיעה בפרסומת, בדף "משחקים מוכנים" ואצל הלקוחות.'}</p>
        {error && <div className="alert alert-error" role="alert">{error}</div>}
        <input ref={file} type="file" accept="image/png,image/jpeg,image/gif" hidden onChange={(e) => { upload(e.target.files[0]); e.target.value = ''; }} />
        <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => file.current?.click()}>{busy ? 'מעלה…' : 'העלאת תמונה משלי'}</button>
        <CoverGrid options={coverOptions(coverSrc(auto, ''), own, autoName)} value={cover} onPick={(c) => onChange(c, null)} />
      </div>
      <AdFocus promo={promo} id={id} view={view} onChange={(v) => onChange(v ? id : cover, v)} />
    </section>
  );
}

// הפרסומת כמו שהיא תיראה, ואפשר לגרור בה את התמונה ולשנות את הגודל
function AdFocus({ promo, id, view, onChange }) {
  const box = useRef(null);
  const now = useRef(null);
  const [ratio, setRatio] = useState(null);   // תמונה שהועלתה: היחס שלה
  useEffect(() => {
    setRatio(null);
    if (!isUpload(id)) return undefined;
    const img = new Image();
    img.onload = () => setRatio(img.naturalWidth / img.naturalHeight);
    img.src = id;
    return () => { img.onload = null; };
  }, [id]);
  const v = view || { ...autoAdView(id), ...(ratio ? { r: ratio } : {}) };
  now.current = v;
  const on = id !== NO_COVER && (!isUpload(id) || Boolean(view || ratio));
  const size = () => { const b = box.current?.querySelector('.ad-photo')?.getBoundingClientRect(); return { W: b?.width || 184, H: b?.height || 380 }; };
  const minOf = (r) => { const { W, H } = size(); return Math.min(1, W / (r * H)); };   // הכי קטן: כל רוחב התמונה בפרסומת
  const set = (patch) => {
    const n = { ...now.current, ...patch };
    const { W, H } = size();
    n.z = clamp(n.z, minOf(n.r), MAX_Z);
    const h = n.z * H;
    const w = h * n.r;
    // הנקודה שבמרכז לא מתרחקת אל מעבר לקצה התמונה
    const edge = (p, a, full) => { const k = a / 2 / full; return clamp(p, Math.min(k, 1 - k), Math.max(k, 1 - k)); };
    n.x = clamp(edge(n.x, W, w), 0, 1); n.y = clamp(edge(n.y, H, h), 0, 1);
    now.current = n;
    onChange(n);
  };
  const handlers = usePanZoom(box, {
    on,
    pan: (dx, dy) => { const h = now.current.z * size().H; set({ x: now.current.x - dx / (h * now.current.r), y: now.current.y - dy / h }); },
    zoom: (f) => set({ z: now.current.z * f }),
  });
  const minZ = minOf(v.r);
  return (
    <div className="ad-focus">
      <div className="ln-root">
        <div className={`pr-ad is-demo ${on ? 'is-movable' : ''}`} ref={box} tabIndex={on ? 0 : undefined} role="group"
          aria-label="מיקום התמונה בפרסומת: גרירה או חצים להזזה, פלוס ומינוס לגודל" {...handlers}>
          <div className="pr-ad-box"><AdSlide promo={{ ...promo, cover: id, cover_view: view ? v : null }} /><span className="pr-ad-go">מה מחכה שם?</span></div>
        </div>
      </div>
      {on && (
        <>
          <p className="hint">גררו את התמונה למקום הרצוי</p>
          <label className="logo-zoom"><span>גודל</span>
            <input type="range" min={Math.log(minZ)} max={Math.log(MAX_Z)} step="0.01" value={Math.log(clamp(v.z, minZ, MAX_Z))} onChange={(e) => set({ z: Math.exp(Number(e.target.value)) })} />
          </label>
          <button type="button" className="btn btn-ghost btn-sm" disabled={!view} onClick={() => onChange(null)}>איפוס המיקום</button>
        </>
      )}
    </div>
  );
}
