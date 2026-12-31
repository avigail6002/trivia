import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { api } from '../api.js';
import Loading from '../components/Loading.jsx';
import Modal from '../components/Modal.jsx';
import { useConfirm } from '../components/ConfirmDialog.jsx';
import { useToast } from '../components/Toast.jsx';
import { fmtValid } from '../components/format.js';
import Access from './Access.jsx';
import Members from './Members.jsx';
import './big.css';

const EMPTY = { name: '', capacity: '300', groups: '6' };

// האזור של מוסד: המשחקים שלו. המנהלת יוצרת משחקים, פותחת אותם ומזמינה; המוסד רואה את מה שנפתח לו
export default function Area() {
  const { id } = useParams();
  const toast = useToast();
  const confirm = useConfirm();
  const navigate = useNavigate();
  const [a, setA] = useState(null);
  const [error, setError] = useState('');
  const [form, setForm] = useState(null);
  const [title, setTitle] = useState(null);
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => api(`/api/institutions/${id}`).then(setA).catch((e) => setError(e.message)), [id]);
  useEffect(() => { load(); }, [load]);
  if (error) return <div className="card games-empty"><p>{error}</p><Link className="btn btn-outline" to="/games">למשחקים שלי</Link></div>;
  if (!a) return <Loading />;

  const open = () => { setFormError(''); setForm(EMPTY); };
  const create = async () => {
    setBusy(true);
    try { navigate(`/big/${(await api('/api/big', { method: 'POST', body: { ...form, institution_id: a.id } })).id}`); } catch (e) { setFormError(e.message); } finally { setBusy(false); }
  };
  const rename = async () => {
    try { setA(await api(`/api/institutions/${id}`, { method: 'PUT', body: { name: title } })); setTitle(null); } catch (e) { toast(e.message, 'error'); }
  };
  const removeGame = async (g) => {
    if (!(await confirm({ title: `למחוק את "${g.name}"?`, text: 'המשחק יעבור לארכיון, ומשם אפשר לשחזר אותו.', ok: 'מחיקה', tone: 'danger' }))) return;
    try { await api(`/api/games/${g.id}`, { method: 'DELETE' }); load(); } catch (e) { toast(e.message, 'error'); }
  };
  const removeArea = async () => {
    if (!(await confirm({ title: `למחוק את האזור של "${a.name}"?`, text: 'מי שהוזמן כבר לא יוכל להיכנס.', ok: 'מחיקה', tone: 'danger' }))) return;
    try { await api(`/api/institutions/${id}`, { method: 'DELETE' }); navigate('/admin/big'); } catch (e) { toast(e.message, 'error'); }
  };
  const field = (key) => ({ value: form?.[key] ?? '', onChange: (e) => setForm({ ...form, [key]: e.target.value }) });

  return (
    <div className="big">
      <div className="page-head">
        <div>
          <p className="crumbs">{a.admin ? <Link to="/admin/big">מוסדות</Link> : <Link to="/games">משחקים</Link>} ‹</p>
          <h1>{a.name}</h1>
          {!a.admin && <p className="subtitle">המשחקים שהוכנו עבורכם. <Link to="/guide?for=org">איך זה עובד?</Link></p>}
        </div>
        {a.admin && (
          <div className="actions">
            <button type="button" className="btn btn-ghost" onClick={() => setTitle(a.name)}>שינוי השם</button>
            {!a.games.length && <button type="button" className="btn btn-ghost" onClick={removeArea}>מחיקת האזור</button>}
            <button type="button" className="btn btn-primary" onClick={open}>+ משחק</button>
          </div>
        )}
      </div>

      {!a.games.length ? <div className="card games-empty"><p>{a.admin ? 'עוד אין משחקים באזור.' : 'עוד לא נפתח כאן משחק. כשיהיה מוכן, הוא יופיע בדף הזה.'}</p></div> : (
        <div className="my-games">
          {a.games.map((g) => {
            const can = a.admin || g.access === 'open';
            return (
              <article key={g.id} className="my-game big-card">
                <header><div className="mg-title"><h3>{can ? <Link to={`/big/${g.id}`}>{g.name}</Link> : g.name}</h3></div></header>
                {can && <p className="mg-facts"><span><b>{g.groups}</b> קבוצות</span><span><b>{g.players}</b> מתוך {g.capacity} שחקנים</span><span>{g.questions ? <><b>{g.questions}</b> שאלות</> : 'עוד אין שאלות'}</span></p>}
                {a.admin ? <Access game={g} onChange={load} /> : (
                  <p className="big-who">{g.access === 'expired' ? `העריכה נסגרה ב-${fmtValid(g.open_until)}` : g.open_until ? `פתוח לעריכה עד ${fmtValid(g.open_until)}` : 'פתוח לעריכה'}</p>
                )}
                {can && (
                  <footer>
                    <Link className="rc-take" to={`/big/${g.id}`}>עריכה</Link>
                    <a className="mg-edit" href={`/screen/big-${g.id}`}>הדמיה</a>
                    {a.admin && <Link className="mg-edit" to={`/big/${g.id}/play`}>הפעלה</Link>}
                    {a.admin && <button type="button" className="mg-edit" onClick={() => removeGame(g)}>מחיקה</button>}
                  </footer>
                )}
              </article>
            );
          })}
        </div>
      )}
      {a.admin && <Members area={a} onChange={setA} />}

      <Modal open={Boolean(form)} title="משחק חדש" onClose={() => setForm(null)} onSubmit={create}
        footer={<>
          <button type="submit" className="btn btn-primary" disabled={busy || !form?.name.trim()}>{busy ? 'יוצר…' : 'יצירה'}</button>
          <button type="button" className="btn btn-ghost" onClick={() => setForm(null)}>ביטול</button>
        </>}>
        <label className="field"><span>שם המשחק</span><input type="text" maxLength={80} {...field('name')} /></label>
        <div className="big-two">
          <label className="field"><span>עד כמה שחקנים</span><input type="number" min={a.limits.min} max={a.limits.max} {...field('capacity')} /></label>
          <label className="field"><span>כמה קבוצות</span><input type="number" min="2" max={a.limits.groups} {...field('groups')} /></label>
        </div>
        <p className="hint">המוסד יראה את המשחק רק אחרי שתפתחי אותו.</p>
        {formError && <div className="alert alert-error" role="alert">{formError}</div>}
      </Modal>
      <Modal open={title !== null} title="שם המוסד" onClose={() => setTitle(null)} onSubmit={rename}
        footer={<><button type="submit" className="btn btn-primary" disabled={!title?.trim()}>שמירה</button><button type="button" className="btn btn-ghost" onClick={() => setTitle(null)}>ביטול</button></>}>
        <label className="field"><span>שם</span><input type="text" maxLength={80} value={title || ''} onChange={(e) => setTitle(e.target.value)} /></label>
      </Modal>
    </div>
  );
}
