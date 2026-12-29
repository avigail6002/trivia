import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import Modal from '../components/Modal.jsx';
import { useToast } from '../components/Toast.jsx';
import { COVERS, NO_COVER, coverSrc, isUpload } from '../components/PackCover.jsx';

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

  const options = pack ? [{ id: '', name: 'אוטומטי לפי הנושא', src: coverSrc(pack, '') }, { id: NO_COVER, name: 'ללא (רקע 7-בום)', src: coverSrc(pack, NO_COVER) }, ...(own ? [{ id: own, name: 'התמונה שלי', src: own }] : []), ...COVERS] : [];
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
      <div className="cover-pick" role="group" aria-label="גלריית התמונות">
        {options.map((o) => (
          <button key={o.id || 'auto'} type="button" aria-pressed={cover === o.id} onClick={() => setCover(o.id)}>
            <img src={o.src} alt="" loading="lazy" /><span>{o.name}</span>
          </button>
        ))}
      </div>
    </Modal>
  );
}
