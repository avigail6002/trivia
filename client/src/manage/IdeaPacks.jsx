import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams, useParams } from 'react-router';
import GameEditor from '../admin/GameEditor.jsx';
import { api } from '../api.js';
import CoverPicker from './CoverPicker.jsx';
import { coverSrc } from '../components/PackCover.jsx';
import { useToast } from '../components/Toast.jsx';
import { useConfirm } from '../components/ConfirmDialog.jsx';
import Modal from '../components/Modal.jsx';
import QuestionForm from '../components/QuestionForm.jsx';
import QuestionTable, { QuestionToolbar, useQuestionFilter } from '../components/QuestionList.jsx';
import ReadyBank from './ReadyBank.jsx';
import CategoryPicker from '../components/CategoryPicker.jsx';
import { BANK_TYPES } from '../admin/heat.js';
import BoostTag, { BOOST_DEFAULT } from '../components/BoostTag.jsx';
import { THEMES } from '../components/PromoArt.jsx';
import PackGroupForm from './PackGroupForm.jsx';
import { PromoCard } from '../pages/Promo.jsx';
import '../styles/landing.css';
import { fmtDate } from '../components/format.js';

const EMPTY = { title: '', description: '', category: '', active: true };

// ניהול רשימות הרעיונות (מנהלת)
export default function IdeaPacks() {
  const toast = useToast();
  const confirm = useConfirm();
  const [packs, setPacks] = useState([]);
  const [editing, setEditing] = useState(null);
  const [covering, setCovering] = useState(null);   // משחק שבוחרים לו תמונה
  const [boosting, setBoosting] = useState(null);
  const [groups, setGroups] = useState([]);
  const [grouping, setGrouping] = useState(null);   // {} – כותרת חדשה
  const [wait, setWait] = useState(false);   // רק מה שעוד לא מפורסם
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const kind = { lists: 'list', questions: 'bank' }[params.get('show')] || 'game';   // הטאב נשמר בכתובת, וחוזרים אליו אחרי עריכה
  const show = (k) => setParams({ list: { show: 'lists' }, bank: { show: 'questions' } }[k] || {}, { replace: true });
  const mine = packs.filter((p) => p.kind === kind);
  const waiting = mine.filter((p) => !p.active).length;

  const reload = useCallback(() => Promise.all([api('/api/admin/ideas'), api('/api/admin/pack-groups')]).then(([p, g]) => { setPacks(p); setGroups(g); }).catch((e) => toast(e.message, 'error')), [toast]);
  useEffect(() => { reload(); }, [reload]);

  const toggleActive = async (p) => {
    try {
      await api(`/api/admin/ideas/${p.id}`, { method: 'PUT', body: { active: !p.active } });
      await reload();
      toast(p.active ? 'הורד מהפרסום ועבר למטה, אל הלא מפורסמים' : 'פורסם ועבר למעלה, לצד המפורסמים');
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  // הסדר החדש של קבוצה אחת (משחקים מוכנים / רשימות) – מוצג מיד ונשמר
  const reorder = async (rows) => {
    const before = packs;
    setPacks([...packs.filter((p) => p.kind !== rows[0].kind), ...rows]);
    try {
      setPacks(await api('/api/admin/ideas/order', { method: 'PUT', body: { ids: rows.map((p) => p.id) } }));
    } catch (err) {
      setPacks(before);
      toast(err.message, 'error');
    }
  };

  const removeGroup = async (g) => {
    if (!(await confirm({ title: 'לבטל את הכותרת המשותפת?', text: `המשחקים שתחת "${g.title}" נשארים, וחוזרים להופיע בנפרד ובלי הקפצה.`, ok: 'ביטול הכותרת', cancel: 'חזרה' }))) return;
    try {
      await api(`/api/admin/pack-groups/${g.id}`, { method: 'DELETE' });
      toast('הכותרת בוטלה');
      reload();
    } catch (err) { toast(err.message, 'error'); }
  };

  const remove = async (p) => {
    if (!(await confirm({ title: 'מחיקת רשימה', text: `למחוק את "${p.title}" ואת כל ${p.question_count || 0} השאלות שבה? הרשימה עוברת לארכיון (משם אפשר לשחזר אותה). שאלות שלקוחות כבר העתיקו נשארות אצלם.`, ok: 'מחיקה', tone: 'danger' }))) return;
    try {
      await api(`/api/admin/ideas/${p.id}`, { method: 'DELETE' });
      toast('הרשימה הועברה לארכיון');
      reload();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const [total, setTotal] = useState(null);   // כמה שאלות יש במאגר הכללי
  const countAll = useCallback(() => api('/api/admin/library').then((r) => setTotal(r.items.length)).catch(() => {}), []);
  useEffect(() => { countAll(); }, [countAll]);
  const tabs = (
    <div className="seg pack-tabs" role="tablist" aria-label="מה להציג">
      {[['game', 'משחקים מוכנים', packs.filter((p) => p.kind === 'game').length], ['list', 'רשימות שאלות', packs.filter((p) => p.kind === 'list').length], ['bank', 'כל השאלות', total]].map(([k, title, n]) => (
        <button key={k} type="button" role="tab" aria-selected={kind === k} className={kind === k ? 'on' : ''} onClick={() => show(k)}>{title}{n != null && <span className="tabs-n">{n}</span>}</button>
      ))}
    </div>
  );
  if (kind === 'bank') return <ReadyBank tabs={<div className="pack-bar">{tabs}</div>} onChange={() => { countAll(); reload(); }} />;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>משחקים ושאלות מוכנים</h1>
          <p className="subtitle">
            מה שהלקוחות מקבלים מוכן. נפרד מהמשחקים ומהשאלות האישיים שלך, ורק מה שמפורסם מוצג להם, לפי הסדר שכאן.
            אפשר גם להעביר לכאן משחק שלך: בדף המשחקים, "כמשחק מוכן"
          </p>
        </div>
        <div className="actions">
          {kind === 'game' && mine.length > 1 && <button type="button" className="btn btn-outline" onClick={() => setGrouping({})}>+ כותרת לכמה משחקים</button>}
          {kind === 'game'
            ? <button type="button" className="btn btn-primary" onClick={() => setEditing({ ...EMPTY, kind: 'game', active: false })}>+ משחק מוכן חדש</button>
            : <button type="button" className="btn btn-primary" onClick={() => setEditing({ ...EMPTY, active: false })}>+ רשימת שאלות חדשה</button>}
        </div>
      </div>
      {packs.length > 0 && (
        <div className="pack-bar">
          {tabs}
          {waiting > 0 || wait ? (
            <label className="pack-wait"><input type="checkbox" checked={wait} onChange={(e) => setWait(e.target.checked)} />רק מה שלא מפורסם ({waiting})</label>
          ) : null}
        </div>
      )}
      {kind === 'game' && groups.length > 0 && (
        <section className="pack-group" aria-label="כותרות משותפות">
          <h2>כותרות משותפות</h2>
          <div className="card">
            {groups.map((g) => (
              <div key={g.id} className="group-row">
                <div>
                  <b>{g.title}</b>
                  <div className="sub-note">{g.games.map((x) => `${x.title}${x.active ? '' : ' (לא מפורסם)'}`).join(' · ')}</div>
                  <small>{[g.on && 'בראש דף המשחקים', g.home && 'בדף הבית'].filter(Boolean).join(' וגם ') || 'בלי הקפצה'}{g.until && (g.on || g.home) ? `, עד ${fmtDate(`${g.until}T00:00`)}` : ''}</small>
                </div>
                <div className="actions">
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => setGrouping(g)}>עריכה</button>
                  <button type="button" className="btn btn-danger btn-sm" onClick={() => removeGroup(g)}>ביטול הכותרת</button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
      {wait && mine.length > 0 && !waiting && <div className="card empty">הכול מפורסם</div>}
      <PackTable title={kind === 'game' ? 'משחקים מוכנים' : 'רשימות שאלות'} rows={wait ? mine.filter((p) => !p.active) : mine} fixed={wait} onReorder={reorder} onToggle={toggleActive} onEdit={setEditing} onCover={setCovering} onBoost={setBoosting} onRemove={remove} groups={groups} />
      {!mine.length && <div className="card empty">{kind === 'game' ? 'עוד אין משחקים מוכנים' : 'עוד אין רשימות שאלות'}</div>}
      <CoverPicker pack={covering} onClose={() => setCovering(null)} onSaved={reload} />
      <PackForm item={editing} categories={[...new Set(packs.map((p) => p.category).filter(Boolean))].sort()} onClose={() => setEditing(null)} onSaved={(p) => { const isNew = !editing.id; setEditing(null); if (isNew && p?.kind === 'game') navigate(`/admin/ideas/${p.id}`); else reload(); }} />
      <PackGroupForm group={grouping} groups={groups} packs={packs.filter((p) => p.kind === 'game')} onClose={() => setGrouping(null)} onSaved={() => { setGrouping(null); reload(); }} />
      <BoostForm pack={boosting} onClose={() => setBoosting(null)} onSaved={() => { setBoosting(null); reload(); }} />
    </>
  );
}

// איפה מוצג ועד מתי
function promoNote(p) {
  const over = p.boost_until && p.home && !p.on_home && p.active && !p.boosted;
  const where = [p.boosted && 'בראש הרשימה', p.home && 'בדף הבית'].filter(Boolean).join(' ו');
  if (over) return `הפרסום הסתיים ב-${fmtDate(`${p.boost_until}T00:00`)}`;
  return `${where}${p.boost_until ? ` עד ${fmtDate(`${p.boost_until}T00:00`)}` : ''}${p.active ? '' : ' · יוצג כשהוא יופעל'}`;
}

// קבוצה אחת לפי הסדר שהלקוחות רואים: המפורסמים למעלה (המוקפצים בראשם), ואחריהם מה שלא מפורסם. מסדרים בחצים או בגרירה, בתוך כל חלק
function PackTable({ title, rows, fixed = false, onReorder, onToggle, onEdit, onCover, onBoost, onRemove, groups = [] }) {
  const [drag, setDrag] = useState(null);
  const canSwap = (a, b) => !fixed && a && b && a.id !== b.id && a.boosted === b.boosted && a.active === b.active;
  const move = (from, to) => {
    if (!canSwap(rows[from], rows[to])) return;
    const next = [...rows];
    next.splice(to, 0, ...next.splice(from, 1));
    onReorder(next);
  };
  if (!rows.length) return null;
  return (
    <section className="pack-group" aria-label={title}>
      <h2>{title}</h2>
      <div className="card table-wrap">
        <table className="table">
          <thead><tr><th>סדר</th><th>כותרת</th><th>קטגוריה</th><th>שאלות</th><th>פרסום</th><th /></tr></thead>
          <tbody>
            {rows.map((p, i) => (
              <Fragment key={p.id}>
              {!p.active && rows[i - 1]?.active && <tr className="pack-split"><td colSpan={6}>עוד לא מפורסמים ({rows.length - i})</td></tr>}
              <tr
                className={`${p.boosted ? 'row-boosted' : ''} ${drag === i ? 'is-dragging' : ''}`}
                onDragOver={(e) => { if (drag != null && canSwap(rows[drag], p)) e.preventDefault(); }}
                onDrop={(e) => { e.preventDefault(); move(drag, i); setDrag(null); }}
              >
                <td className="pack-order">
                  <span className="pack-handle" draggable title="גרירה לשינוי הסדר" aria-hidden
                    onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(p.id)); setDrag(i); }} onDragEnd={() => setDrag(null)}>⠿</span>
                  <button type="button" className="icon-btn" title="למעלה" aria-label={`${p.title} – למעלה`} disabled={!canSwap(p, rows[i - 1])} onClick={() => move(i, i - 1)}>▲</button>
                  <button type="button" className="icon-btn" title="למטה" aria-label={`${p.title} – למטה`} disabled={!canSwap(p, rows[i + 1])} onClick={() => move(i, i + 1)}>▼</button>
                </td>
                <td className="pack-name">
                  {p.kind === 'game' && (
                    <button type="button" className="pack-thumb" title="שינוי התמונה" aria-label={`${p.title} – שינוי התמונה`} onClick={() => onCover(p)}>
                      <img src={coverSrc(p, p.promo?.cover)} alt="" loading="lazy" /><span>שינוי</span>
                    </button>
                  )}
                  <Link className="q-text" to={`/admin/ideas/${p.id}`}>{p.title}</Link>
                  {(p.boosted || p.home) && (
                    <div className="pack-boost">
                      <BoostTag label={p.boost_label} />
                      <small>{promoNote(p)}</small>
                    </div>
                  )}
                  {groups.filter((g) => g.id === p.promo?.group).map((g) => <span key={g.id} className="badge">תחת הכותרת: {g.title}</span>)}
                  {p.free_players > 0 && <span className="badge free-badge">חינם, עד {p.free_players} משתתפים</span>}
                  {p.description && <div className="sub-note">{p.description}</div>}
                </td>
                <td className="pack-extra">{p.category ? <span className="badge badge-cat">{p.category}</span> : '—'}</td>
                <td className="pack-extra">{p.question_count || 0}</td>
                <td>
                  <label className="switch">
                    <input type="checkbox" checked={p.active} onChange={() => onToggle(p)} aria-label={`${p.title} – מפורסם`} />
                    <span>{p.active ? 'מפורסם' : 'לא מפורסם'}</span>
                  </label>
                </td>
                <td className="row-actions">
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => onBoost(p)}>{p.kind === 'game' ? 'הקפצה ופרסום' : 'הקפצה'}</button>
                  <Link className="btn btn-outline btn-sm" to={`/admin/ideas/${p.id}`}>{p.kind === 'game' ? 'שאלות ועריכה' : 'שאלות'}</Link>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => onEdit(p)}>שם ותיאור</button>
                  <button type="button" className="btn btn-danger btn-sm" onClick={() => onRemove(p)}>מחיקה</button>
                </td>
              </tr>
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

// הקפצה ופרסום: איפה להבליט (ראש הדף של הלקוחות / דף הבית), עד מתי, מה כתוב בכרטיס, ומשחק חינם – עם תצוגה מקדימה חיה.
// אחרי התאריך הכול יורד לבד, והפריט חוזר למקום הרגיל שלו
function BoostForm({ pack, onClose, onSaved }) {
  const toast = useToast();
  const [f, setF] = useState(null);
  const [questions, setQuestions] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!pack) return;
    const live = pack.boosted || pack.home;
    const p = pack.promo || {};
    setF({
      on: live ? pack.boosted : true, home: live ? pack.home : false,
      label: live ? pack.boost_label : '', until: live ? pack.boost_until || '' : '',
      title: p.title || '', text: p.text ?? pack.description ?? '', cta: p.cta || '', theme: p.theme || 'spark',
      tease: p.tease_id === 0 ? '0' : p.tease_id ? String(p.tease_id) : '', free: pack.free_players || 0,
    });
    setError('');
    setQuestions([]);
    if (pack.kind === 'game') api(`/api/admin/ideas/${pack.id}`).then((d) => setQuestions(d.questions.filter((q) => q.type === 'choice' && q.options.every((o) => o.text && !o.media)))).catch(() => {});
  }, [pack]);

  const send = async (body, done) => {
    setBusy(true);
    setError('');
    try {
      await api(`/api/admin/ideas/${pack.id}/boost`, { method: 'PUT', body });
      toast(done);
      onSaved();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  if (!pack || !f) return null;

  const game = pack.kind === 'game';
  const live = pack.boosted || pack.home;
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));
  const submit = () => {
    if (!f.on && !f.home && !live && !game) { setError('בחרו איפה להבליט'); return; }
    send({
      on: f.on, label: f.label.trim(), until: f.until,
      ...(game ? { home: f.home, free_players: Number(f.free) || 0, promo: { title: f.title, text: f.text, cta: f.cta, theme: f.theme, tease_id: f.tease === '' ? null : Number(f.tease) } } : {}),
    }, 'נשמר');
  };
  const picked = f.tease === '0' ? null : questions.find((q) => String(q.id) === f.tease) || questions[0];
  const top = picked ? Math.max(...picked.options.map((o) => Number(o.percent) || 0)) : 0;
  const preview = {
    id: pack.id, name: pack.title, title: f.title.trim() || pack.title, text: f.text, cta: f.cta.trim(), theme: f.theme, label: f.label.trim(), free_players: Number(f.free) || 0, questions: pack.question_count || 0,
    tease: picked ? { text: picked.text, options: picked.options.map((o) => o.text), right: picked.options.findIndex((o) => (Number(o.percent) || 0) === top) } : null,
  };

  return (
    <Modal open wide={game} title={`הקפצה ופרסום: ${pack.title}`} onClose={onClose} onSubmit={submit}
      footer={<>
        <button type="submit" className="btn btn-primary" disabled={busy}>שמירה</button>
        {live && <button type="button" className="btn btn-danger" disabled={busy} onClick={() => send({ on: false, home: false }, 'ההקפצה והפרסום בוטלו')}>הורדה מכל המקומות</button>}
        <button type="button" className="btn btn-ghost" onClick={onClose}>סגירה</button>
      </>}>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      {!pack.active && <div className="alert alert-info">{game ? 'המשחק מושבת' : 'הרשימה מושבתת'}. ההגדרות נשמרות, ומוצגות ברגע שמפעילים.</div>}
      <div className={game ? 'promo-form' : undefined}>
        <div>
          <fieldset className="promo-where">
            <legend>איפה להבליט</legend>
            <label className="check-line"><input type="checkbox" checked={f.on} onChange={set('on')} />
              <span>{game ? 'בראש דף המשחקים של הלקוחות' : 'בראש רשימות הרעיונות של הלקוחות'}</span></label>
            {game && <label className="check-line"><input type="checkbox" checked={f.home} onChange={set('home')} />
              <span>בדף הבית של האתר, לכל מי שנכנס</span></label>}
          </fieldset>
          <div className="row">
            <div className="field">
              <label htmlFor="bs-label">תגית</label>
              <input type="text" id="bs-label" maxLength={30} placeholder={BOOST_DEFAULT} value={f.label} onChange={set('label')} />
              <small className="hint">למשל: לחנוכה, לשבת חתן</small>
            </div>
            <div className="field">
              <label htmlFor="bs-until">עד תאריך (כולל)</label>
              <input type="date" id="bs-until" value={f.until} onChange={set('until')} />
              <small className="hint">ריק = תמיד</small>
            </div>
          </div>
          {game && (<>
            <div className="field">
              <label htmlFor="bs-title">כותרת הפרסום</label>
              <input type="text" id="bs-title" maxLength={80} placeholder={pack.title} value={f.title} onChange={set('title')} />
            </div>
            <div className="field">
              <label htmlFor="bs-text">משפט אחד</label>
              <textarea id="bs-text" rows={2} maxLength={200} value={f.text} onChange={set('text')} />
            </div>
            <div className="row">
              <div className="field">
                <label htmlFor="bs-cta">הכפתור</label>
                <input type="text" id="bs-cta" maxLength={40} placeholder={Number(f.free) > 0 ? 'לשחק בחינם' : 'אני רוצה את המשחק'} value={f.cta} onChange={set('cta')} />
              </div>
              <div className="field">
                <label htmlFor="bs-free">חינם לעד כמה משתתפים</label>
                <input type="number" id="bs-free" min={0} max={50} value={f.free} onChange={set('free')} />
                <small className="hint">0 = לפי החבילה</small>
              </div>
            </div>
            <div className="field">
              <label htmlFor="bs-tease">שאלה לטעימה</label>
              <select id="bs-tease" value={f.tease} onChange={set('tease')}>
                <option value="">השאלה האמריקאית הראשונה</option>
                {questions.map((q) => <option key={q.id} value={q.id}>{q.text}</option>)}
                <option value="0">בלי שאלה</option>
              </select>
            </div>
            <fieldset className="promo-themes">
              <legend>עיצוב</legend>
              {THEMES.map((t) => (
                <label key={t.id} className={f.theme === t.id ? 'is-on' : ''}>
                  <input type="radio" name="bs-theme" value={t.id} checked={f.theme === t.id} onChange={set('theme')} />
                  <span>{t.label}</span>
                </label>
              ))}
            </fieldset>
          </>)}
        </div>
        {game && (
          <div className="promo-preview">
            <p className="hint">כך זה ייראה בדף הבית. אפשר לענות ולבדוק</p>
            <div className="ln-root"><PromoCard promo={preview} inert /></div>
          </div>
        )}
      </div>
    </Modal>
  );
}

function PackForm({ item, categories, onClose, onSaved }) {
  const toast = useToast();
  const [f, setF] = useState(EMPTY);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (item) { setF({ ...EMPTY, ...item }); setError(''); } }, [item]);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));

  const submit = async () => {
    const body = { title: f.title.trim(), description: (f.description || '').trim(), category: (f.category || '').trim(), active: Boolean(f.active), kind: f.kind || 'list' };
    setBusy(true);
    try {
      const saved = item.id ? await api(`/api/admin/ideas/${item.id}`, { method: 'PUT', body }) : await api('/api/admin/ideas', { method: 'POST', body });
      toast('נשמר');
      onSaved(saved);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={Boolean(item)} title={item?.kind === 'game' ? (item.id ? 'עריכת משחק מוכן' : 'משחק מוכן חדש') : item?.id ? 'עריכת רשימה' : 'רשימה חדשה'} onClose={onClose} onSubmit={submit}
      footer={<>
        <button type="submit" className="btn btn-primary" disabled={busy}>שמירה</button>
        <button type="button" className="btn btn-ghost" onClick={onClose}>ביטול</button>
      </>}>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      <div className="field">
        <label htmlFor="pk-title">כותרת</label>
        <input type="text" id="pk-title" required maxLength={120} value={f.title} onChange={set('title')} />
      </div>
      <div className="field">
        <label htmlFor="pk-desc">תיאור</label>
        <textarea id="pk-desc" maxLength={1000} value={f.description || ''} onChange={set('description')} />
      </div>
      <div className="row">
        <div className="field">
          <label htmlFor="pk-cat">קטגוריה</label>
          <CategoryPicker key={item?.id || item?.kind || 'none'} id="pk-cat" value={f.category || ''} categories={categories} onChange={(category) => setF((x) => ({ ...x, category }))} />
        </div>
      </div>
      <label className="check-line">
        <input type="checkbox" checked={Boolean(f.active)} onChange={set('active')} />
        <span>מפורסם (מוצג ללקוחות)</span>
      </label>
    </Modal>
  );
}

export function IdeaPackDetail() {
  const { id } = useParams();
  const toast = useToast();
  const confirm = useConfirm();
  const [pack, setPack] = useState(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(null);
  const [copyOpen, setCopyOpen] = useState(false);
  const [categories, setCategories] = useState([]);
  const [sel, setSel] = useState(() => new Set());   // שאלות מסומנות לעריכה מרוכזת

  const reload = useCallback(() => api(`/api/admin/ideas/${id}`).then(setPack).catch((e) => setError(e.message)), [id]);
  useEffect(() => { reload(); }, [reload]);
  useEffect(() => { api('/api/admin/library').then((r) => setCategories(r.items.map((q) => q.category).filter(Boolean))).catch(() => {}); }, []);

  const remove = async (q) => {
    if (!(await confirm({ title: 'מחיקת שאלה', text: `למחוק מהרשימה את השאלה "${q.text}"?`, ok: 'מחיקה', tone: 'danger' }))) return;
    try {
      await api(`/api/admin/ideas/${id}/questions/${q.id}`, { method: 'DELETE' });
      toast('השאלה הועברה לארכיון');
      reload();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const { shown, filter, on } = useQuestionFilter(pack?.questions);
  if (error) return <div className="alert alert-error">{error}</div>;
  if (!pack) return <p className="subtitle">טוען…</p>;
  if (pack.kind === 'game') return <GameEditor key={pack.id} pack />;
  const cats = [...new Set([...categories, ...pack.questions.map((q) => q.category).filter(Boolean)])].sort();

  return (
    <>
      <div className="page-head">
        <div>
          <Link to="/admin/ideas?show=lists" className="crumbs">רשימות שאלות ‹</Link>
          <h1>{pack.title}</h1>
          <p className="subtitle">
            {pack.questions.length} שאלות{pack.category ? ` · ${pack.category}` : ''} · {pack.active ? 'מפורסמת' : 'לא מפורסמת'}
          </p>
        </div>
        <div className="actions">
          <button type="button" className="btn btn-outline" onClick={() => setCopyOpen(true)}>הוספה מהמאגר</button>
          <button type="button" className="btn btn-primary" onClick={() => setEditing({ category: pack.category || '' })}>+ שאלה חדשה</button>
        </div>
      </div>
      {pack.questions.length > 0 && <QuestionToolbar filter={filter} />}
      <QuestionTable
        items={shown} all={pack.questions} sel={sel} setSel={setSel}
        count={on ? `מוצגות ${shown.length} מתוך ${pack.questions.length} שאלות` : `${pack.questions.length} שאלות`}
        hint="סימון שאלות מאפשר לשנות כמה יחד"
        bulk={{
          categories: cats, canFlag: true, endpoint: `/api/admin/ideas/${id}/questions/bulk`, onDone: reload,
          remove: { endpoint: `/api/admin/ideas/${id}/questions/bulk-delete`, text: 'המחיקה היא רק מהרשימה הזו, והכול עובר לארכיון. מה שלקוחות כבר העתיקו נשאר אצלם.' },
        }}
        actions={(q) => (
          <>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setEditing(q)}>עריכה</button>
            <button type="button" className="btn btn-danger btn-sm" onClick={() => remove(q)}>מחיקה</button>
          </>
        )}
        empty={pack.questions.length ? 'אין שאלות מתאימות' : 'אין עדיין שאלות ברשימה'}
      />

      <QuestionForm
        question={editing} categories={cats} endpoint={`/api/admin/ideas/${id}/questions`} allowDraft={false} canFlag types={BANK_TYPES}
        onClose={() => setEditing(null)}
        onSaved={(isNew) => { setEditing(null); toast(isNew ? 'השאלה נוספה לרשימה' : 'השאלה עודכנה'); reload(); }}
      />
      <CopyFromBank open={copyOpen} packId={id} existing={pack.questions} onClose={() => setCopyOpen(false)} onDone={() => { setCopyOpen(false); reload(); }} />
    </>
  );
}

const normText = (s) => (s || '').replace(/\s+/g, ' ').trim();

// הוספת שאלות קיימות לרשימה: מהמאגר הכללי (כל המשחקים המוכנים והרשימות) או מהשאלות האישיות של המנהלת
function CopyFromBank({ open, packId, existing = [], onClose, onDone }) {
  const toast = useToast();
  const [src, setSrc] = useState('library');
  const [items, setItems] = useState(null);
  const [sel, setSel] = useState(() => new Set());
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return undefined;
    let live = true;
    setSel(new Set());
    setItems(null);
    api(src === 'library' ? '/api/admin/library' : '/api/questions').then((r) => live && setItems(r.items || [])).catch((e) => { toast(e.message, 'error'); if (live) setItems([]); });
    return () => { live = false; };
  }, [open, src, toast]);

  // שאלות שכבר קיימות ברשימה (לפי נוסח וסוג) לא מוצגות לבחירה
  const available = useMemo(() => {
    const have = new Set(existing.map((x) => `${x.type} ${normText(x.text)}`));
    return (items || []).filter((x) => !have.has(`${x.type} ${normText(x.text)}`));
  }, [items, existing]);
  const { shown, filter } = useQuestionFilter(available);

  const submit = async () => {
    if (!sel.size) return;
    setBusy(true);
    try {
      const r = await api(`/api/admin/ideas/${packId}/questions`, { method: 'POST', body: { [src === 'library' ? 'from_library_ids' : 'from_question_ids']: [...sel] } });
      toast(r.added === 1 ? 'שאלה אחת נוספה לרשימה' : `נוספו ${r.added} שאלות לרשימה`);
      onDone();
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} title="הוספת שאלות מהמאגר" onClose={onClose} onSubmit={submit} className="pick-dialog"
      footer={<>
        <button type="submit" className="btn btn-primary" disabled={!sel.size || busy}>הוספה לרשימה{sel.size ? ` (${sel.size})` : ''}</button>
        <button type="button" className="btn btn-ghost" onClick={onClose}>ביטול</button>
      </>}>
      <div className="seg pick-src" role="tablist" aria-label="מאיפה">
        {[['library', 'כל השאלות המוכנות'], ['mine', 'השאלות האישיות שלי']].map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={src === k} className={src === k ? 'on' : ''} onClick={() => setSrc(k)}>{l}</button>
        ))}
      </div>
      <QuestionToolbar filter={filter} plain />
      <QuestionTable
        items={shown} all={available} loading={!items} sel={sel} setSel={setSel} hint="סמנו את השאלות להוספה"
        notes={src === 'library' ? (q) => <div className="q-places">{q.places.map((x) => <span key={x.id} className="badge">{x.pack_title}</span>)}</div> : null}
        empty={items?.length && !available.length ? 'כל השאלות כבר נמצאות ברשימה' : 'אין שאלות מתאימות'}
      />
    </Modal>
  );
}
