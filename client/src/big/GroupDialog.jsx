import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import Modal from '../components/Modal.jsx';
import { useConfirm } from '../components/ConfirmDialog.jsx';
import GroupDisc from './GroupDisc.jsx';
import COLORS from '../../../shared/group-colors.json';

// תמונה מהמחשב או מהטלפון: מוקטנת כאן, כך שגם צילום גדול עולה מהר
async function shrink(file) {
  const pic = await createImageBitmap(file).catch(() => { throw new Error('לא הצלחנו לפתוח את התמונה. נסו תמונת JPG או PNG'); });
  const k = Math.min(1, 640 / Math.max(pic.width, pic.height));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(pic.width * k));
  c.height = Math.max(1, Math.round(pic.height * k));
  c.getContext('2d').drawImage(pic, 0, 0, c.width, c.height);
  return new Promise((ok) => { c.toBlob(ok, file.type === 'image/jpeg' ? 'image/jpeg' : 'image/png', 0.9); });
}

// עריכת קבוצה: שם, צבע ותמונה. group – הקבוצה, null – סגור
export default function GroupDialog({ gameId, group, canRemove, onClose, onSaved }) {
  const confirm = useConfirm();
  const input = useRef(null);
  const [name, setName] = useState('');
  const [color, setColor] = useState('#1E9BF0');
  const [pic, setPic] = useState(null);      // { blob, url } חדשה · 'none' – להסיר
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (group) { setName(group.name); setColor(group.color); setPic(null); setError(''); }
  }, [group]);
  useEffect(() => () => { if (pic?.url) URL.revokeObjectURL(pic.url); }, [pic]);

  const url = `/api/big/${gameId}/groups/${group?.id}`;
  const run = async (fn) => {
    setBusy(true);
    setError('');
    try { await fn(); } catch (err) { setError(err.message); } finally { setBusy(false); }
  };
  const pick = (file) => file && run(async () => { const blob = await shrink(file); setPic({ blob, url: URL.createObjectURL(blob) }); });
  const save = () => run(async () => {
    let v = await api(url, { method: 'PUT', body: { name, color, ...(pic === 'none' ? { file: null } : {}) } });
    if (pic?.blob) {
      const body = new FormData();
      body.append('image', pic.blob, 'group');
      v = await api(`${url}/image`, { method: 'POST', body });
    }
    onSaved(v);
  });
  const remove = async () => {
    const n = group.count;
    if (!(await confirm({ title: `למחוק את "${group.name}"?`, text: n ? `${n === 1 ? 'השחקן שבה יישאר' : `${n} השחקנים שבה יישארו`} במשחק, בלי קבוצה.` : 'אין בה עדיין שחקנים.', ok: 'מחיקה', tone: 'danger' }))) return;
    run(async () => onSaved(await api(url, { method: 'DELETE' })));
  };

  const shown = pic === 'none' ? { ...group, color, file: null } : { ...group, color };
  const has = pic ? pic !== 'none' : group?.file;
  return (
    <Modal open={Boolean(group)} title="עריכת קבוצה" className="group-dlg" onClose={onClose} onSubmit={save}
      footer={<>
        <button type="submit" className="btn btn-primary" disabled={busy || !name.trim()}>{busy ? 'שומר…' : 'שמירה'}</button>
        <button type="button" className="btn btn-ghost" onClick={onClose}>ביטול</button>
        {canRemove && <button type="button" className="btn btn-ghost group-del" disabled={busy} onClick={remove}>מחיקת הקבוצה</button>}
      </>}>
      {group && (
        <>
          <div className="group-pic">
            <GroupDisc group={shown} src={pic?.url} size={104} />
            <div>
              <button type="button" className="btn btn-outline" disabled={busy} onClick={() => input.current.click()}>{has ? 'החלפת התמונה' : 'הוספת תמונה'}</button>
              {has && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPic('none')}>הסרה</button>}
              <input ref={input} type="file" accept="image/*" hidden onChange={(e) => { pick(e.target.files[0]); e.target.value = ''; }} />
            </div>
          </div>
          <label className="field">
            <span>שם הקבוצה</span>
            <input type="text" value={name} maxLength={24} onChange={(e) => setName(e.target.value)} />
          </label>
          <fieldset className="group-colors">
            <legend>צבע</legend>
            {COLORS.map(({ c, label }) => (
              <button key={c} type="button" style={{ '--g': c }} title={label} aria-label={label} aria-pressed={c.toUpperCase() === color.toUpperCase()} onClick={() => setColor(c)} />
            ))}
            <label className={COLORS.some(({ c }) => c.toUpperCase() === color.toUpperCase()) ? '' : 'is-on'} style={{ '--g': color }}>
              <input type="color" value={color} onChange={(e) => setColor(e.target.value)} /> צבע אחר
            </label>
          </fieldset>
          {error && <div className="alert alert-error" role="alert">{error}</div>}
        </>
      )}
    </Modal>
  );
}
