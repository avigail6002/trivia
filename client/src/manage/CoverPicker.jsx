import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import Modal from '../components/Modal.jsx';
import { useToast } from '../components/Toast.jsx';
import { COVERS, NO_COVER, coverSrc } from '../components/PackCover.jsx';
import CoverField from './CoverField.jsx';

// הגלריה: אוטומטי, "ללא", מה שהועלה, וכל התמונות
export const coverOptions = (autoSrc, own, autoName = 'אוטומטי לפי הנושא') => [
  { id: '', name: autoName, src: autoSrc }, { id: NO_COVER, name: 'ללא (רקע 7-בום)', src: coverSrc({}, NO_COVER) }, ...(own ? [{ id: own, name: 'התמונה שלי', src: own }] : []), ...COVERS,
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

// התמונה של משחק מוכן, בלחיצה על התמונה שברשימה
export default function CoverPicker({ pack, onClose, onSaved }) {
  const toast = useToast();
  const [f, setF] = useState({ cover: '', view: null });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!pack) return;
    setF({ cover: pack.promo?.cover || '', view: pack.promo?.cover_view || null }); setError('');
  }, [pack]);
  const save = async () => {
    setBusy(true); setError('');
    try {
      await api(`/api/admin/ideas/${pack.id}/cover`, { method: 'PUT', body: { cover: f.cover, cover_view: f.view } });
      toast('התמונה נשמרה');
      onSaved();
      onClose();
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  };
  return (
    <Modal open={Boolean(pack)} title={`תמונה למשחק: ${pack?.title || ''}`} onClose={onClose} onSubmit={save} wide
      footer={<>
        <button type="submit" className="btn btn-primary" disabled={busy}>שמירה</button>
        <button type="button" className="btn btn-ghost" onClick={onClose}>ביטול</button>
      </>}>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      {pack && <CoverField key={pack.id} auto={pack} promo={{ name: pack.title, label: pack.boost_label, free_players: pack.free_players }} cover={f.cover} view={f.view} onChange={(cover, view) => setF({ cover, view })} title="" />}
    </Modal>
  );
}
