import { useRef, useState } from 'react';
import { api } from '../api.js';
import { useToast } from '../components/Toast.jsx';

// לוגו אישי למשחק (settings.logo): מופיע במסך ההקרנה לאורך כל המשחק, ובגדול במסכים המרכזיים.
// ההעלאה שומרת רק את הקובץ; הוא נכנס למשחק בלחיצה על "שמירה", כמו כל הגדרה
export default function LogoPicker({ value, onChange }) {
  const toast = useToast();
  const input = useRef(null);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);

  const upload = async (file) => {
    if (!file || busy) return;
    setBusy(true);
    try {
      const body = new FormData();
      body.append('logo', file);
      onChange((await api('/api/games/logo', { method: 'POST', body })).file);
      toast('הלוגו נוסף. לא לשכוח "שמירה"');
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };

  return (
    <div className="field">
      <label htmlFor="g_logo">🖼 לוגו אישי למשחק (לא חובה)</label>
      <div
        className={`logo-pick ${over ? 'is-drop' : ''}`}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); upload(e.dataTransfer.files?.[0]); }}
      >
        <div className="logo-pick-view">{value ? <img src={`/brand-assets/${value}`} alt="הלוגו של המשחק" /> : 'בלי לוגו'}</div>
        <div>
          <p className="hint">
            הלוגו של המשפחה, המוסד או האירוע. מופיע במסך לאורך כל המשחק, ובגדול בלובי, בפתיחת כל פרק ובסיום.
            תמונת PNG, JPG או GIF עד 3MB.
          </p>
          <input ref={input} id="g_logo" type="file" accept="image/png,image/jpeg,image/gif" hidden onChange={(e) => upload(e.target.files?.[0])} />
          <div className="logo-pick-btns">
            <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => input.current?.click()}>
              {busy ? 'מעלה…' : value ? 'החלפת הלוגו' : 'העלאת לוגו'}
            </button>
            {value && <button type="button" className="btn btn-ghost btn-sm" onClick={() => onChange('')}>הסרה</button>}
          </div>
        </div>
      </div>
    </div>
  );
}
