import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import Modal from '../components/Modal.jsx';
import { useToast } from '../components/Toast.jsx';
import { COVERS, NO_COVER, coverSrc, isUpload } from '../components/PackCover.jsx';

// הגלריה: אוטומטי, "ללא", מה שהועלה, וכל התמונות. extra – אפשרויות נוספות אחרי האוטומטי
export const coverOptions = (autoSrc, own, extra = [], autoName = 'אוטומטי לפי הנושא') => [
  { id: '', name: autoName, src: autoSrc }, ...extra, { id: NO_COVER, name: 'ללא (רקע 7-בום)', src: coverSrc({}, NO_COVER) }, ...(own ? [{ id: own, name: 'התמונה שלי', src: own }] : []), ...COVERS,
];
// הגלריה בקבוצות (לפי נושא, פרחים, נוף…), ולמעלה קיצור לכל קבוצה
export function CoverGrid({ options, value, onPick }) {
  const box = useRef(null);
  const groups = [...new Set(options.map((o) => o.group || ''))].map((g) => [g, options.filter((o) => (o.group || '') === g)]);
  const names = groups.map(([g]) => g).filter(Boolean);
  const go = (g) => box.current.querySelector(`[data-group="${g}"]`)?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  return (
    <div className="cover-gallery" ref={box}>
      {names.length > 1 && (
        <div className="cover-jump" role="group" aria-label="מעבר לקבוצת תמונות">
          {names.map((g) => <button key={g} type="button" className="chip-btn" onClick={() => go(g)}>{g} <b>{options.filter((o) => o.group === g).length}</b></button>)}
        </div>
      )}
      {groups.map(([g, list]) => (
        <div key={g || 'first'} data-group={g || undefined} role="group" aria-label={g || 'גלריית התמונות'}>
          {g && <h3>{g}</h3>}
          <div className="cover-pick">
            {list.map((o) => (
              <button key={o.id || 'auto'} type="button" aria-pressed={value === o.id} onClick={() => onPick(o.id)}>
                <img src={o.src} alt="" loading="lazy" /><span>{o.name}</span>
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

// בחירת התמונה של משחק מוכן: מהגלריה, אוטומטית לפי הנושא, או תמונה שמעלים
export default function CoverPicker({ pack, onClose, onSaved }) {
  const toast = useToast();
  const file = useRef(null);
  const [cover, setCover] = useState('');
  const [own, setOwn] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!pack) return;
    const cur = pack.promo?.cover || '';
    setCover(cur); setOwn(isUpload(cur) ? cur : ''); setError('');
  }, [pack]);

  const run = async (fn) => {
    setBusy(true); setError('');
    try { await fn(); } catch (err) { setError(err.message); } finally { setBusy(false); }
  };
  const save = () => run(async () => {
    await api(`/api/admin/ideas/${pack.id}/cover`, { method: 'PUT', body: { cover } });
    toast('התמונה נשמרה');
    onSaved();
    onClose();
  });
  const upload = (f) => f && run(async () => {
    const body = new FormData();
    body.append('image', f);
    const saved = await api(`/api/admin/ideas/${pack.id}/cover`, { method: 'POST', body });
    setCover(saved.promo.cover); setOwn(saved.promo.cover);
    toast('התמונה הועלתה ונבחרה');
    onSaved();
  });

  const options = pack ? coverOptions(coverSrc(pack, ''), own) : [];
  return (
    <Modal open={Boolean(pack)} title={`תמונה למשחק: ${pack?.title || ''}`} onClose={onClose} onSubmit={save} wide
      footer={<>
        <button type="submit" className="btn btn-primary" disabled={busy}>שמירה</button>
        <button type="button" className="btn btn-outline" disabled={busy} onClick={() => file.current?.click()}>העלאת תמונה משלי</button>
        <button type="button" className="btn btn-ghost" onClick={onClose}>ביטול</button>
      </>}>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      <p className="sub-note">זו התמונה שהלקוחות רואים על המשחק. לתמונה משלך: PNG או JPG לרוחב, מומלץ 720×352, עד 4MB.</p>
      <input ref={file} type="file" accept="image/png,image/jpeg,image/gif" hidden onChange={(e) => { upload(e.target.files[0]); e.target.value = ''; }} />
      <CoverGrid options={options} value={cover} onPick={setCover} />
    </Modal>
  );
}
