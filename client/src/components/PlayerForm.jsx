import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { useToast } from './Toast.jsx';
import Modal from './Modal.jsx';
import Avatar from './Avatar.jsx';

const SWATCHES = [
  '#C0392B', '#7A1F2B', '#D35400', '#E67E22', '#B8955A', '#8A6A2E',
  '#27AE60', '#3D6B4F', '#16A085', '#2980B9', '#1B2A41', '#8E44AD', '#2C3E50', '#6E675B',
];
const MAX_BYTES = 3 * 1024 * 1024;
const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];

// חלון עריכה / רישום של שחקן (דף השחקנים ולוח המנחה). player: null = סגור, {} = רישום חדש, שחקן = עריכה
export default function PlayerForm({ player, onClose, onSaved, onChanged }) {
  const toast = useToast();
  const [form, setForm] = useState({ name: '', phone: '', avatar_text: '', avatar_color: '' });
  const [imageUrl, setImageUrl] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const fileRef = useRef(null);
  const isEdit = Boolean(player?.id);

  useEffect(() => {
    if (player) {
      setForm({
        name: player.name || '', phone: player.phone || '',
        avatar_text: player.avatar_text || '', avatar_color: player.avatar_color || '',
      });
      setImageUrl(player.avatar?.url || null);
      setError('');
    }
  }, [player]);

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const handleSubmit = async () => {
    if (!form.name.trim()) { setError('יש להזין שם'); return; }
    if (!form.phone.trim()) { setError('יש להזין מספר טלפון'); return; }
    setBusy(true);
    try {
      const body = { ...form, name: form.name.trim(), phone: form.phone.trim(), avatar_text: form.avatar_text.trim() };
      const saved = isEdit
        ? await api(`/api/players/${player.id}`, { method: 'PUT', body })
        : await api('/api/players', { method: 'POST', body });
      onSaved(!isEdit, saved);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const upload = async (file) => {
    if (!file) return;
    if (!IMAGE_TYPES.includes(file.type)) { setError('אפשר להעלות רק תמונה מסוג PNG, JPG, WEBP או GIF'); return; }
    if (file.size > MAX_BYTES) { setError('התמונה גדולה מדי (עד 3MB)'); return; }
    const fd = new FormData();
    fd.append('file', file);
    setBusy(true);
    setError('');
    try {
      const updated = await api(`/api/players/${player.id}/avatar`, { method: 'POST', body: fd });
      // מוסיפים חותמת זמן כדי לעקוף מטמון אם שם הקובץ לא השתנה
      const url = updated?.avatar?.url;
      setImageUrl(url ? `${url}${url.includes('?') ? '&' : '?'}t=${Date.now()}` : null);
      toast('התמונה עודכנה');
      onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const removeImage = async () => {
    setBusy(true);
    try {
      await api(`/api/players/${player.id}/avatar`, { method: 'DELETE' });
      setImageUrl(null);
      toast('התמונה הוסרה');
      onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const preview = { url: imageUrl, text: form.avatar_text.trim() || null, color: form.avatar_color || null };
  const textPreview = { url: null, text: preview.text, color: preview.color };

  return (
    <Modal
      open={Boolean(player)} title={isEdit ? `עריכת שחקן · ${player.name || ''}` : 'רישום שחקן'} onClose={onClose} onSubmit={handleSubmit}
      footer={<>
        <button type="submit" className="btn btn-primary" disabled={busy}>{isEdit ? 'שמירה' : 'רישום'}</button>
        <button type="button" className="btn btn-ghost" onClick={onClose}>סגירה</button>
      </>}
    >
      {error && <div className="alert alert-error">{error}</div>}

      <div className="player-editor">
        <div className="avatar-preview">
          <Avatar avatar={preview} name={form.name || '?'} size={112} className="avatar-big" />
          <span className="hint">כך יופיע על המסך</span>
          {imageUrl && (
            <span className="avatar-alt">
              <Avatar avatar={textPreview} name={form.name || '?'} size={36} />
              <small>בלי תמונה</small>
            </span>
          )}
        </div>

        <div className="player-fields">
          <div className="field">
            <label htmlFor="p_name">שם</label>
            <input type="text" id="p_name" autoFocus value={form.name} onChange={set('name')} />
          </div>
          <div className="field">
            <label htmlFor="p_phone">טלפון</label>
            <input type="text" id="p_phone" dir="ltr" inputMode="tel" value={form.phone} onChange={set('phone')} />
          </div>
          <div className="field">
            <label htmlFor="p_avatar_text">מילה לאייקון (לא חובה)</label>
            <input
              type="text" id="p_avatar_text" maxLength={20} value={form.avatar_text} onChange={set('avatar_text')}
              placeholder="ריק = השם הפרטי יופיע באייקון"
            />
            <p className="hint">מה שכתוב כאן מופיע באייקון במקום השם (עד 6 תווים מוצגים במלואם). אפשר גם אימוג׳י.</p>
          </div>
        </div>
      </div>

      <div className="field">
        <label>צבע רקע</label>
        <div className="swatches">
          <button
            type="button" className={`swatch auto ${!form.avatar_color ? 'on' : ''}`}
            onClick={() => setForm((f) => ({ ...f, avatar_color: '' }))} title="צבע אוטומטי"
          >אוטו׳</button>
          {SWATCHES.map((c) => (
            <button
              type="button" key={c} className={`swatch ${form.avatar_color === c ? 'on' : ''}`}
              style={{ background: c }} title={c} aria-label={`צבע ${c}`}
              onClick={() => setForm((f) => ({ ...f, avatar_color: c }))}
            />
          ))}
          <label className="swatch custom" title="צבע אחר">
            <input
              type="color" value={form.avatar_color || '#B8955A'}
              onChange={(e) => setForm((f) => ({ ...f, avatar_color: e.target.value }))}
            />
            <span>+</span>
          </label>
        </div>
      </div>

      <div className="field">
        <label>תמונה</label>
        {isEdit ? (
          <div className="upload-row">
            <input
              ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden
              onChange={(e) => upload(e.target.files[0])}
            />
            <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => fileRef.current?.click()}>
              {imageUrl ? 'החלפת תמונה' : 'העלאת תמונה'}
            </button>
            {imageUrl && <button type="button" className="btn btn-danger btn-sm" disabled={busy} onClick={removeImage}>הסרת התמונה</button>}
            <span className="hint">PNG / JPG / WEBP / GIF עד 3MB · התמונה נשמרת מיד</span>
          </div>
        ) : (
          <p className="hint">אפשר להעלות תמונה אחרי שהשחקן נרשם.</p>
        )}
      </div>
    </Modal>
  );
}
