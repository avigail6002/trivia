import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { useToast } from '../components/Toast.jsx';
import Modal from '../components/Modal.jsx';
import { THEMES } from '../components/PromoArt.jsx';
import { AdSlide, PromoGroup, THEME_COVER, THEME_PHOTO, adPhoto } from '../pages/Promo.jsx';
import { coverSrc, isUpload, NO_COVER } from '../components/PackCover.jsx';
import { CoverGrid, coverOptions } from './CoverPicker.jsx';

// בלי בחירה: התמונה של המשחק המפורסם הראשון שנבחרה לו תמונה, ואם אין – של העיצוב (כמו services/promos.js)
const autoCover = (games) => games.find((p) => p.active && p.promo?.cover)?.promo.cover || '';
export const groupPhoto = (g, games) => {
  const cover = g.cover || autoCover(games);
  return cover === NO_COVER ? coverSrc({}, NO_COVER) : adPhoto({ name: g.title, theme: g.theme, cover });
};

// כותרת משותפת לכמה משחקים מוכנים (למשל "ט"ו בשבט"): כרטיס אחד בדף הבית ומקטע אחד בדף המשחקים. group: null – סגור, {} – חדשה
export default function PackGroupForm({ group, groups, packs, onClose, onSaved }) {
  const toast = useToast();
  const [f, setF] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [teases, setTeases] = useState({});
  const [own, setOwn] = useState('');   // תמונה שהועלתה
  const file = useRef(null);
  const photo = useRef(null);
  useEffect(() => {
    if (!group) return;
    setError('');
    setOwn(isUpload(group.cover) ? group.cover : '');
    setF({
      cover: group.cover || '',
      title: group.title || '', text: group.text || '', theme: group.theme || 'spark', label: group.label || '', until: group.until || '',
      on: group.id ? group.on : true, home: group.id ? group.home : true, ids: (group.games || []).map((g) => g.id),
    });
  }, [group]);
  // שאלת הטעימה של כל משחק שנבחר, לתצוגה המקדימה
  const ids = f?.ids || [];
  const missing = ids.filter((id) => teases[id] === undefined);
  useEffect(() => {
    for (const id of missing) {
      const pick = packs.find((p) => p.id === id)?.promo?.tease_id;
      api(`/api/admin/ideas/${id}`).then((d) => {
        const list = d.questions.filter((q) => q.type === 'choice' && q.options.every((o) => o.text && !o.media));
        const q = pick === 0 ? null : list.find((x) => x.id === pick) || list[0];
        const top = q ? Math.max(...q.options.map((o) => Number(o.percent) || 0)) : 0;
        setTeases((t) => ({ ...t, [id]: q ? { text: q.text, options: q.options.map((o) => o.text), right: q.options.findIndex((o) => (Number(o.percent) || 0) === top) } : null }));
      }).catch(() => setTeases((t) => ({ ...t, [id]: null })));
    }
  }, [missing.join()]);   // eslint-disable-line react-hooks/exhaustive-deps
  // הגיעו מלחיצה על התמונה שבטבלה: ישר לגלריה
  const ready = Boolean(f);
  useEffect(() => { if (group?.photo && ready) photo.current?.scrollIntoView({ block: 'start' }); }, [group, ready]);
  if (!group || !f) return null;

  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));
  const toggle = (id) => setF((x) => ({ ...x, ids: packs.map((p) => p.id).filter((y) => (y === id ? !x.ids.includes(id) : x.ids.includes(y))) }));
  const submit = async () => {
    if (!f.title.trim()) { setError('כתבו כותרת, למשל: ט"ו בשבט'); return; }
    if (f.ids.length < 2) { setError('בחרו לפחות שני משחקים'); return; }
    setBusy(true);
    try {
      await api(`/api/admin/pack-groups${group.id ? `/${group.id}` : ''}`, { method: group.id ? 'PUT' : 'POST', body: f });
      toast('נשמר');
      onSaved();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  const upload = async (picked) => {
    if (!picked) return;
    setBusy(true); setError('');
    try {
      const body = new FormData();
      body.append('image', picked);
      const { cover } = await api('/api/admin/pack-groups/cover', { method: 'POST', body });
      setOwn(cover); setF((x) => ({ ...x, cover }));
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  };
  const games = packs.filter((p) => f.ids.includes(p.id));
  const photos = coverOptions(groupPhoto({ title: f.title, theme: f.theme }, games), own,
    THEME_PHOTO[f.theme] ? [{ id: THEME_COVER, name: `לפי העיצוב: ${THEMES.find((t) => t.id === f.theme).label}`, src: THEME_PHOTO[f.theme] }] : [], 'אוטומטי');
  const hidden = games.filter((p) => !p.active);
  const preview = {
    title: f.title.trim() || 'הכותרת', text: f.text, theme: f.theme, label: f.label.trim(), name: f.title.trim() || 'הכותרת', cover: f.cover || autoCover(games),
    games: games.map((p) => ({ id: p.id, title: p.promo?.title || p.title, text: p.promo?.text ?? p.description, cta: p.promo?.cta || '', free_players: p.free_players, questions: p.question_count || 0, tease: teases[p.id] || null })),
  };
  return (
    <Modal open wide title={group.id ? `כותרת משותפת: ${group.title}` : 'כותרת לכמה משחקים'} onClose={onClose} onSubmit={submit}
      footer={<>
        <button type="submit" className="btn btn-primary" disabled={busy}>שמירה</button>
        <button type="button" className="btn btn-ghost" onClick={onClose}>סגירה</button>
      </>}>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      <div className="promo-form">
        <div>
          <div className="field">
            <label htmlFor="pg-title">כותרת</label>
            <input type="text" id="pg-title" maxLength={60} placeholder={'ט"ו בשבט'} value={f.title} onChange={set('title')} />
          </div>
          <div className="field">
            <label htmlFor="pg-text">משפט אחד (לא חובה)</label>
            <input type="text" id="pg-text" maxLength={200} value={f.text} onChange={set('text')} />
          </div>
          <div className="field">
            <span className="field-label" id="pg-games">המשחקים ({f.ids.length})</span>
            <ul className="group-pick" aria-labelledby="pg-games">
              {packs.map((p) => {
                const other = p.promo?.group && p.promo.group !== group.id ? groups.find((g) => g.id === p.promo.group) : null;
                return (
                  <li key={p.id}>
                    <label className="check-line">
                      <input type="checkbox" checked={f.ids.includes(p.id)} onChange={() => toggle(p.id)} />
                      <span>{p.title}{!p.active && <small className="sub-note"> · לא מפורסם</small>}{other && <small className="sub-note"> · עכשיו תחת "{other.title}"</small>}</span>
                    </label>
                  </li>
                );
              })}
            </ul>
            {hidden.length > 0 && <small className="hint">משחק שלא מפורסם יופיע תחת הכותרת אחרי שתאשרו אותו. הכותרת מוצגת כשיש לפחות שני משחקים מפורסמים.</small>}
          </div>
          <fieldset className="promo-where">
            <legend>איפה להבליט</legend>
            <label className="check-line"><input type="checkbox" checked={f.on} onChange={set('on')} /><span>בראש דף המשחקים של הלקוחות</span></label>
            <label className="check-line"><input type="checkbox" checked={f.home} onChange={set('home')} /><span>בדף הבית של האתר, לכל מי שנכנס</span></label>
          </fieldset>
          <div className="row">
            <div className="field">
              <label htmlFor="pg-label">תגית</label>
              <input type="text" id="pg-label" maxLength={30} placeholder="מומלץ עכשיו" value={f.label} onChange={set('label')} />
            </div>
            <div className="field">
              <label htmlFor="pg-until">עד תאריך (כולל)</label>
              <input type="date" id="pg-until" value={f.until} onChange={set('until')} />
              <small className="hint">ריק = תמיד</small>
            </div>
          </div>
          <fieldset className="promo-themes">
            <legend>עיצוב</legend>
            {THEMES.map((t) => (
              <label key={t.id} className={f.theme === t.id ? 'is-on' : ''}>
                <input type="radio" name="pg-theme" value={t.id} checked={f.theme === t.id} onChange={set('theme')} />
                <span>{t.label}</span>
              </label>
            ))}
          </fieldset>
        </div>
        <div className="promo-preview">
          <p className="hint">{games.length < 2 ? 'בחרו לפחות שני משחקים כדי לראות איך זה ייראה' : 'כך זה ייראה בדף הבית. אפשר לבחור משחק ולענות'}</p>
          {games.length > 1 && <div className="ln-root"><PromoGroup promo={preview} inert /></div>}
        </div>
      </div>
      <section className="group-photo" ref={photo} aria-labelledby="pg-photo">
        <div>
          <h3 id="pg-photo">התמונה בפרסומת</h3>
          <p className="sub-note">אוטומטי: התמונה שבחרתם למשחק המפורסם הראשון שברשימה, ואם לא בחרתם לו תמונה, זו של העיצוב.</p>
          <input ref={file} type="file" accept="image/png,image/jpeg,image/gif" hidden onChange={(e) => { upload(e.target.files[0]); e.target.value = ''; }} />
          <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => file.current?.click()}>העלאת תמונה משלי</button>
          <CoverGrid options={photos} value={f.cover} onPick={(cover) => setF((x) => ({ ...x, cover }))} />
        </div>
        <div className="ln-root"><div className="pr-ad is-demo"><div className="pr-ad-box"><AdSlide promo={preview} /><span className="pr-ad-go">מה מחכה שם?</span></div></div></div>
      </section>
    </Modal>
  );
}
