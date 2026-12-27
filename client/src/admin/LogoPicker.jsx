import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import GameLogo, { autoView, fitZoom, LogoImage } from '../components/GameLogo.jsx';
import { useToast } from '../components/Toast.jsx';

// לוגו אישי למשחק (settings.logo + settings.logo_view): מופיע במסך ההקרנה בתוך עיגול לאורך כל המשחק, ובגדול במסכים המרכזיים.
// המיקוד: גוררים את התמונה מתחת לעיגול, ומגדילים בסרגל, בגלגלת או בצביטה. מהמקלדת: חצים, ו-+ / -.
// ההעלאה שומרת רק את הקובץ; הלוגו והמיקוד נכנסים למשחק בלחיצה על "שמירה", כמו כל הגדרה
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const DISC = 0.72;   // קוטר העיגול ביחס לתיבת המיקוד (classic.css: .logo-focus)

export default function LogoPicker({ value, view, onChange }) {
  const toast = useToast();
  const input = useRef(null);
  const box = useRef(null);
  const now = useRef(null);
  const pointers = useRef(new Map());
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const [auto, setAuto] = useState(null);
  const v = view || auto;
  now.current = v;

  const upload = async (file) => {
    if (!file || busy) return;
    setBusy(true);
    try {
      const body = new FormData();
      body.append('logo', file);
      const out = await api('/api/games/logo', { method: 'POST', body });
      if (out.file !== value) setAuto(null);
      onChange(out.file, null);
      toast('הלוגו נוסף. אפשר למקם אותו בעיגול, ואז "שמירה"');
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };

  const minZ = v ? Math.min(1, fitZoom(v.r)) * 0.6 : 0.2;
  const set = (patch) => {
    const n = { ...now.current, ...patch };
    n.x = clamp(n.x, 0, 1); n.y = clamp(n.y, 0, 1); n.z = clamp(n.z, minZ, 5);
    now.current = n;
    onChange(value, n);
  };
  // הזזה בפיקסלים של המסך → חלק מהתמונה
  const pan = (dx, dy) => {
    const c = now.current;
    const d = box.current.clientWidth * DISC * c.z;
    set({ x: c.x - dx / (d * Math.max(c.r, 1)), y: c.y - dy / (d * Math.max(1 / c.r, 1)) });
  };
  const zoom = (f) => set({ z: now.current.z * f });
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;

  // גלגלת – מאזין ישיר, כדי שהדף לא ייגלל בזמן ההגדלה
  useEffect(() => {
    const el = box.current;
    if (!el) return undefined;
    const onWheel = (e) => { e.preventDefault(); if (now.current) zoomRef.current(Math.exp(-e.deltaY * 0.0015)); };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [value]);

  const gap = () => { const [a, b] = [...pointers.current.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  const down = (e) => {
    if (!v) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
  };
  const move = (e) => {
    const last = pointers.current.get(e.pointerId);
    if (!last) return;
    const two = pointers.current.size === 2;
    const before = two ? gap() : 0;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (two) { if (before) zoom(gap() / before); } else pan(e.clientX - last.x, e.clientY - last.y);
  };
  const up = (e) => pointers.current.delete(e.pointerId);
  const key = (e) => {
    const step = e.shiftKey ? 12 : 3;
    const act = { ArrowLeft: () => pan(-step, 0), ArrowRight: () => pan(step, 0), ArrowUp: () => pan(0, -step), ArrowDown: () => pan(0, step),
      '+': () => zoom(1.06), '=': () => zoom(1.06), '-': () => zoom(1 / 1.06) }[e.key];
    if (act && v) { e.preventDefault(); act(); }
  };

  const drop = {
    onDragOver: (e) => { e.preventDefault(); setOver(true); },
    onDragLeave: () => setOver(false),
    onDrop: (e) => { e.preventDefault(); setOver(false); upload(e.dataTransfer.files?.[0]); },
  };
  return (
    <div className="field">
      <label htmlFor="g_logo">🖼 לוגו אישי למשחק (לא חובה)</label>
      <div className={`logo-pick ${over ? 'is-drop' : ''}`} {...drop}>
        {value ? (
          <div
            ref={box} className="logo-focus" tabIndex={0} role="group"
            aria-label="מיקוד הלוגו בעיגול: גרירה או חצים להזזה, פלוס ומינוס לגודל"
            onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={key}
          >
            <span className="logo-focus-ghost" aria-hidden="true">
              <LogoImage key={value} file={value} view={v} onLoad={(e) => setAuto(autoView(e.currentTarget))} />
            </span>
            <GameLogo file={value} view={v} alt="הלוגו כפי שייראה במסך" />
          </div>
        ) : <div className="logo-focus is-empty" aria-hidden="true"><span>הלוגו שלכם</span></div>}
        <div className="logo-pick-side">
          <p className="hint">
            {value
              ? 'גררו את התמונה עד שהחלק הרצוי במרכז העיגול, וקבעו את הגודל. כך בדיוק זה ייראה במסך.'
              : 'הלוגו של המשפחה, המוסד או האירוע. מופיע בעיגול לאורך כל המשחק, ובגדול בלובי, בפתיחת כל פרק ובסיום. תמונת PNG, JPG או GIF עד 3MB.'}
          </p>
          {value && v && (
            <label className="logo-zoom">
              <span>גודל</span>
              <input type="range" min={Math.log(minZ)} max={Math.log(5)} step="0.01" value={Math.log(v.z)} onChange={(e) => set({ z: Math.exp(Number(e.target.value)) })} />
            </label>
          )}
          <input ref={input} id="g_logo" type="file" accept="image/png,image/jpeg,image/gif" hidden onChange={(e) => upload(e.target.files?.[0])} />
          <div className="logo-pick-btns">
            {value && <button type="button" className="btn btn-outline btn-sm" disabled={!auto} onClick={() => onChange(value, auto)}>איפוס המיקום</button>}
            <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => input.current?.click()}>
              {busy ? 'מעלה…' : value ? 'החלפת הלוגו' : 'העלאת לוגו'}
            </button>
            {value && <button type="button" className="btn btn-ghost btn-sm" onClick={() => onChange('', null)}>הסרה</button>}
          </div>
        </div>
      </div>
    </div>
  );
}
