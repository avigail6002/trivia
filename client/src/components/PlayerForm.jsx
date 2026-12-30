import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { useToast } from './Toast.jsx';
import { useConfirm } from './ConfirmDialog.jsx';
import Modal from './Modal.jsx';
import Avatar from './Avatar.jsx';
import IconGrid, { iconOf } from './IconGrid.jsx';

const SWATCHES = [
  '#C0392B', '#7A1F2B', '#D35400', '#E67E22', '#B8955A', '#8A6A2E',
  '#27AE60', '#3D6B4F', '#16A085', '#2980B9', '#1B2A41', '#8E44AD', '#2C3E50', '#6E675B',
];
const MAX_BYTES = 3 * 1024 * 1024;
const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];

// חלון עריכה / רישום של שחקן (דף השחקנים ולוח המנחה). player: null = סגור, {} = רישום חדש, שחקן = עריכה
// gameId – המשחק שעורכים מתוכו (לוח המנחה). pickIcon – נפתח כדי לבחור אייקון לשחקן
// pointsGame – המשחק שאפשר לאפס בו את נקודות השחקן (ברירת מחדל: gameId). הנקודות – evening_score (לוח המנחה) או total_points (דף השחקנים)
// pointsScope – בלי משחק אחד: איפוס בכל המשחקים של השחקן. 'mine' – במשחקים שלי, 'all' – בכל המערכת (מנהלת)
export default function PlayerForm({ player, gameId = null, pointsGame = gameId, pointsScope = null, pickIcon = false, onClose, onSaved, onChanged }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [form, setForm] = useState({ name: '', phone: '', avatar_text: '', avatar_color: '' });
  const [imageUrl, setImageUrl] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [taken, setTaken] = useState(() => new Set());   // אייקונים שכבר נבחרו בידי שחקנים אחרים
  const [picked, setPicked] = useState('');              // האייקון שנבחר עכשיו מהרשימה
  const [points, setPoints] = useState(null);           // הנקודות של השחקן במשחק pointsGame (null = לא ידוע / לא במשחק)
  const fileRef = useRef(null);
  const errorRef = useRef(null);
  const isEdit = Boolean(player?.id);

  useEffect(() => {
    if (player) {
      setForm({
        name: player.name || '', phone: player.phone || '',
        avatar_text: player.avatar_text || '', avatar_color: player.avatar_color || '',
      });
      setImageUrl(player.avatar?.url || null);
      setError('');
      setPicked('');
      setPoints(player.waiting ? null : player.evening_score ?? player.total_points ?? null);
    }
  }, [player]);

  // איפוס הנקודות של השחקן – במשחק אחד (pointsGame), או בכל המשחקים שלו (pointsScope). התשובות וההדחות נשארות
  const everyGame = !pointsGame && Boolean(pointsScope);
  const canResetPoints = isEdit && Boolean(pointsGame || pointsScope) && points != null;
  const resetPoints = async () => {
    const ok = await confirm({
      title: `לאפס את הנקודות של ${player.name}?`,
      text: everyGame
        ? `הניקוד של השחקן ${pointsScope === 'all' ? 'בכל המשחקים במערכת (גם של הלקוחות)' : 'בכל המשחקים שלך'} יחזור ל-0, כולל בונוס הבום. התשובות, ההדחות והניצחונות בפרקים נשארים. אי אפשר לבטל.`
        : 'הניקוד של השחקן במשחק הזה יחזור ל-0, כולל בונוס הבום. התשובות, ההדחות והניצחונות בפרקים נשארים. אי אפשר לבטל.',
      ok: 'איפוס נקודות', tone: 'danger',
    });
    if (!ok) return;
    setBusy(true);
    setError('');
    try {
      if (everyGame) {
        const r = await api('/api/players/reset-points', { method: 'POST', body: { ids: [player.id], all: pointsScope === 'all' } });
        // משחק שבאמצע שאלה או בום – לא אופס בו
        if (r.busy?.length) setError(`לא אופס במשחק שבאמצע שאלה או בום: ${r.busy.join(', ')}. אפשר לאפס בו אחרי החשיפה.`);
        else setPoints(0);
        toast(r.reset ? 'הנקודות אופסו' : 'לא היו נקודות לאפס', r.reset ? 'ok' : 'error');
      } else {
        await api(`/api/games/${pointsGame}/players/reset-points`, { method: 'POST', body: { player_ids: [player.id] } });
        setPoints(0);
        toast('הנקודות אופסו');
      }
      onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  // השרת לא ענה – מציגים את כל הרשימה (תפוס ייחסם בשמירה)
  // המשחק / החשבון שהפרטים שייכים אליו (למנהלת; ללקוח – תמיד הפרטים שלו)
  const scopeQ = gameId ? `?game=${gameId}` : player?.own_name ? '?own=1' : '';
  const loadTaken = () => api(`/api/players/${player.id}/icons${gameId ? `?game=${gameId}` : ''}`)
    .then((r) => new Set(Array.isArray(r.taken) ? r.taken : [])).catch(() => new Set());
  useEffect(() => {
    setTaken(new Set());
    if (!player?.id) return undefined;
    let stop = false;
    loadTaken().then((t) => { if (!stop) setTaken(t); });
    return () => { stop = true; };
  }, [player?.id, gameId]); // eslint-disable-line

  // השגיאה מוצגת בראש החלון – גוללים אליה אם לחצו שמירה מלמטה
  useEffect(() => { if (error) errorRef.current?.scrollIntoView({ block: 'nearest' }); }, [error]);

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  // האייקון מהרשימה. בחירה מחליפה את התמונה (אם יש), וביטול מחזיר את המילה / השם
  const iconText = form.avatar_text.trim();
  const dropImage = Boolean(imageUrl && picked && iconText === picked);
  const ownIcon = player?.avatar?.url ? '' : player?.avatar_text || '';
  const icon = !imageUrl || dropImage ? iconOf(iconText) : null;
  const pickIt = (ic) => { setPicked(ic.e); setForm((f) => ({ ...f, avatar_text: ic.e, avatar_color: ic.c })); };
  const unpick = () => {
    const wasIcon = iconOf(player.avatar_text);
    setPicked('');
    setForm((f) => ({ ...f, avatar_text: wasIcon ? '' : player.avatar_text || '', avatar_color: wasIcon ? '' : player.avatar_color || '' }));
  };

  const handleSubmit = async () => {
    setError('');
    if (!form.name.trim()) { setError('יש להזין שם'); return; }
    if (!form.phone.trim()) { setError('יש להזין מספר טלפון'); return; }
    setBusy(true);
    try {
      const body = { ...form, name: form.name.trim(), phone: form.phone.trim(), avatar_text: iconText };
      if (dropImage) body.remove_image = true;
      if (gameId) body.game_id = Number(gameId);
      else if (player.own_name) body.own_name = true;
      const saved = isEdit
        ? await api(`/api/players/${player.id}`, { method: 'PUT', body })
        : await api('/api/players', { method: 'POST', body });
      onSaved(!isEdit, saved);
    } catch (err) {
      setError(err.message);
      // בינתיים מישהו אחר בחר את האייקון: מרעננים את הרשימה וחוזרים למה שהיה
      if (err.status === 409 && isEdit) {
        const now = await loadTaken();
        setTaken(now);
        if (picked && now.has(picked)) {
          setPicked('');
          setForm((f) => ({ ...f, avatar_text: player.avatar_text || '', avatar_color: player.avatar_color || '' }));
        }
      }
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
      const updated = await api(`/api/players/${player.id}/avatar${scopeQ}`, { method: 'POST', body: fd });
      // מוסיפים חותמת זמן כדי לעקוף מטמון אם שם הקובץ לא השתנה
      const url = updated?.avatar?.url;
      setImageUrl(url ? `${url}${url.includes('?') ? '&' : '?'}t=${Date.now()}` : null);
      setPicked('');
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
      await api(`/api/players/${player.id}/avatar${scopeQ}`, { method: 'DELETE' });
      setImageUrl(null);
      toast('התמונה הוסרה');
      onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const preview = { url: dropImage ? null : imageUrl, text: form.avatar_text.trim() || null, color: form.avatar_color || null };
  const textPreview = { url: null, text: preview.text, color: preview.color };

  return (
    <Modal
      open={Boolean(player)} title={isEdit ? `עריכת שחקן · ${player.name || ''}` : 'רישום שחקן'} onClose={onClose} onSubmit={handleSubmit}
      footer={<>
        <button type="submit" className="btn btn-primary" disabled={busy}>{isEdit ? 'שמירה' : 'רישום'}</button>
        <button type="button" className="btn btn-ghost" onClick={onClose}>סגירה</button>
      </>}
    >
      {error && <div className="alert alert-error" ref={errorRef}>{error}</div>}

      <div className="player-editor">
        <div className="avatar-preview">
          <Avatar avatar={preview} name={form.name || '?'} size={112} className="avatar-big" />
          <span className="hint">כך יופיע על המסך</span>
          {preview.url && (
            <span className="avatar-alt">
              <Avatar avatar={textPreview} name={form.name || '?'} size={36} />
              <small>בלי תמונה</small>
            </span>
          )}
        </div>

        <div className="player-fields">
          <div className="field">
            <label htmlFor="p_name">שם</label>
            <input type="text" id="p_name" autoFocus={!pickIcon} value={form.name} onChange={set('name')} />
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
        <div className="icon-pick-head">
          <label>אייקון מהרשימה (לא חובה)</label>
          {icon && <span>נבחר: <b>{icon.e} {icon.n}</b> · <button type="button" className="link-btn" onClick={unpick}>ביטול הבחירה</button></span>}
        </div>
        <IconGrid value={icon?.e} own={ownIcon} taken={taken} focus={pickIcon} onPick={pickIt} />
        {dropImage ? <div className="alert alert-info icon-pick-note">בשמירה, האייקון יחליף את התמונה של השחקן.</div> : (
          <p className="hint">
            למי שלא הצליח להקיש את מספר האייקון בטלפון.
            {isEdit && ' אייקונים שכבר נבחרו בידי שחקנים אחרים אינם מוצגים.'}
            {imageUrl && ' לשחקן יש תמונה – בחירת אייקון תחליף אותה.'}
          </p>
        )}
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

      {canResetPoints && (
        <div className="field">
          <label>{everyGame ? (pointsScope === 'all' ? 'ניקוד בכל המשחקים' : 'ניקוד בכל המשחקים שלי') : 'ניקוד במשחק'}</label>
          <div className="upload-row">
            <b>{Math.round(points).toLocaleString('he-IL')} נקודות</b>
            <button
              type="button" className="btn btn-outline btn-sm" disabled={busy || !points} onClick={resetPoints}
              title={points ? undefined : 'אין נקודות לאפס'}
            >↺ איפוס הנקודות</button>
            <span className="hint">התשובות וההדחות נשארות – רק הניקוד חוזר ל-0</span>
          </div>
          {everyGame && player.games_count > 1 && (
            <p className="hint">
              הנקודות נשמרות לכל משחק בנפרד, והאיפוס כאן חל על כל המשחקים של השחקן. לאיפוס במשחק אחד – בחרו אותו ברשימת המשחקים למעלה, או אפסו מלוח המנחה.
            </p>
          )}
        </div>
      )}
    </Modal>
  );
}
