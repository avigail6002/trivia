import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { useToast } from '../components/Toast.jsx';
import { useConfirm } from '../components/ConfirmDialog.jsx';
import Modal from '../components/Modal.jsx';
import Avatar from '../components/Avatar.jsx';
import { useAuth } from '../auth.jsx';

const SWATCHES = [
  '#C0392B', '#7A1F2B', '#D35400', '#E67E22', '#B8955A', '#8A6A2E',
  '#27AE60', '#3D6B4F', '#16A085', '#2980B9', '#1B2A41', '#8E44AD', '#2C3E50', '#6E675B',
];
const MAX_BYTES = 3 * 1024 * 1024;
const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];

const avatarOf = (p) => p.avatar || { url: null, text: p.avatar_text, color: p.avatar_color };

export default function Players() {
  const toast = useToast();
  const confirm = useConfirm();
  const { isAdmin } = useAuth();   // פעולות גורפות ורישום ידני – למנהלת בלבד
  const [players, setPlayers] = useState([]);
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState(null);

  const reload = useCallback(async () => setPlayers(await api('/api/players')), []);
  useEffect(() => { reload().catch((e) => toast(e.message, 'error')); }, [reload, toast]);

  const handleDelete = async (p) => {
    if (!(await confirm({ title: 'מחיקת שחקן', text: `למחוק את ${p.name}?`, ok: 'מחק', tone: 'danger' }))) return;
    try {
      await api(`/api/players/${p.id}`, { method: 'DELETE' });
      toast('השחקן נמחק');
      reload();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const resetIcons = async () => {
    const ok = await confirm({
      title: 'איפוס האייקונים של כל השחקנים',
      text: `האייקונים של כל ${players.length} השחקנים יחזרו להיות השם שלהם על רקע צבעוני.`,
      body: (
        <ul>
          <li>תמונות שהועלו – יימחקו</li>
          <li>אייקונים שנבחרו במסך הבחירה, מילים וצבעים – יתאפסו</li>
          <li>השמות, הטלפונים והתוצאות – <b>לא משתנים</b></li>
        </ul>
      ),
      ok: 'איפוס אייקונים', tone: 'warn',
    });
    if (!ok) return;
    try {
      const r = await api('/api/players/reset-icons', { method: 'POST' });
      toast(`האייקונים אופסו (${r.changed})`);
      reload();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  // מחיקה מלאה: שני שלבי אישור, השני דורש להקליד "מחיקה"
  const deleteAll = async () => {
    const ok = await confirm({
      title: `למחוק את כל ${players.length} השחקנים?`,
      text: 'מתחילים מאפס – כמו מערכת חדשה. אי אפשר לבטל את זה.',
      body: (
        <ul>
          <li>כל השחקנים, הטלפונים והאייקונים <b>יימחקו</b></li>
          <li>כל התשובות, הניקוד והזוכים בפרקים – בכל המשחקים – <b>יימחקו</b></li>
          <li>המשחקים והשאלות עצמם <b>נשארים</b></li>
          <li>מי שיתקשר שוב – יירשם מחדש אוטומטית</li>
        </ul>
      ),
      ok: 'המשך', tone: 'danger',
    });
    if (!ok) return;
    let typed = '';
    const sure = await confirm({
      title: 'אישור אחרון',
      text: 'כדי למחוק את כל השחקנים, הקלידו את המילה: מחיקה',
      body: <input type="text" autoFocus aria-label="אישור" onChange={(e) => { typed = e.target.value; }} />,
      ok: 'מחיקת כל השחקנים', tone: 'danger',
    });
    if (!sure) return;
    if (typed.trim() !== 'מחיקה') { toast('לא נמחק דבר – המילה שהוקלדה אינה "מחיקה"', 'error'); return; }
    try {
      const r = await api('/api/players/delete-all', { method: 'POST', body: { confirm: 'DELETE_ALL' } });
      toast(`נמחקו ${r.deleted} שחקנים`);
      reload();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  // סטטיסטיקת ערבים (v3) – מוצגת רק אם השרת מחזיר אותה
  const winsOf = (p) => p.chapter_wins ?? p.wins;
  const hasWins = players.some((p) => winsOf(p) != null);
  const s = search.trim();
  const shown = players.filter((p) => !s || (p.name || '').includes(s) || (p.phone || '').includes(s)
    || (p.avatar_text || '').includes(s));

  return (
    <>
      <div className="page-head">
        <div>
          <h1>שחקנים</h1>
          <p className="subtitle">
            {players.length} שחקנים · מי שמתקשר בפעם הראשונה נרשם אוטומטית לפי מספר הטלפון, ואפשר לשנות כאן את שמו והאייקון שלו
          </p>
        </div>
        <div className="actions danger-zone">
          {isAdmin && players.length > 0 && (
            <>
              <button className="btn btn-outline" onClick={resetIcons} title="כל האייקונים חוזרים לשם השחקן על רקע צבעוני">↺ איפוס אייקונים</button>
              <button className="btn btn-danger" onClick={deleteAll} title="מחיקת כל השחקנים והתוצאות שלהם">🗑 מחיקת כל השחקנים</button>
            </>
          )}
          {isAdmin && <button className="btn btn-primary" onClick={() => setEditing({})}>+ רישום שחקן</button>}
        </div>
      </div>

      <div className="card toolbar">
        <input type="search" placeholder="חיפוש לפי שם, כינוי או טלפון…" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>

      <div className="card table-wrap">
        <table className="table">
          <thead><tr><th /><th>שם</th><th>טלפון</th><th>משחקים</th>{hasWins && <th>ניצחונות בפרקים</th>}<th>סך נקודות</th><th>נרשם</th><th /></tr></thead>
          <tbody>
            {shown.map((p) => (
              <tr key={p.id}>
                <td className="avatar-cell">
                  <button type="button" className="avatar-btn" onClick={() => setEditing(p)} title="עריכת האייקון">
                    <Avatar avatar={avatarOf(p)} name={p.name} size={40} />
                  </button>
                </td>
                <td>
                  <div className="q-text">{p.name}</div>
                  {p.avatar_text && <div className="sub-note">כינוי: {p.avatar_text}</div>}
                </td>
                <td className="num" dir="ltr" style={{ textAlign: 'right' }}>{p.phone}</td>
                <td className="num">{p.games_count}</td>
                {hasWins && <td className="num">{winsOf(p) ? `🏆 ${winsOf(p)}` : '—'}</td>}
                <td className="num">{p.total_points == null ? '—' : Math.round(p.total_points).toLocaleString('he-IL')}</td>
                <td className="num">{p.created_at?.slice(0, 10)}</td>
                <td className="row-actions">
                  <button className="btn btn-outline btn-sm" onClick={() => setEditing(p)}>עריכה</button>
                  <button className="btn btn-danger btn-sm" onClick={() => handleDelete(p)}>מחיקה</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {shown.length === 0 && <div className="empty">אין שחקנים להצגה.</div>}
      </div>

      <PlayerForm
        player={editing} onClose={() => setEditing(null)}
        onChanged={reload}
        onSaved={(isNew, saved) => {
          toast(isNew ? 'השחקן נרשם · עכשיו אפשר להעלות תמונה' : 'הפרטים עודכנו');
          reload();
          // אחרי רישום חדש משאירים את החלון פתוח כדי לאפשר העלאת תמונה
          if (isNew && saved?.id) setEditing(saved);
          else setEditing(null);
        }}
      />
    </>
  );
}

function PlayerForm({ player, onClose, onSaved, onChanged }) {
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
