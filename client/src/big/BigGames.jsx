import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { api } from '../api.js';
import Loading from '../components/Loading.jsx';
import Modal from '../components/Modal.jsx';
import { useConfirm } from '../components/ConfirmDialog.jsx';
import { useToast } from '../components/Toast.jsx';
import { STATUS } from '../admin/heat.js';
import './big.css';

const EMPTY = { name: '', capacity: '300', groups: '6' };

// ניהול ← משחקים מורחבים: יצירת משחק למוסד (מעל 100 שחקנים, בקבוצות)
export default function BigGames() {
  const toast = useToast();
  const confirm = useConfirm();
  const navigate = useNavigate();
  const [items, setItems] = useState(null);
  const [form, setForm] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => api('/api/big').then(setItems).catch((e) => toast(e.message, 'error')), [toast]);
  useEffect(() => { load(); }, [load]);

  const open = () => { setError(''); setForm(EMPTY); };
  const create = async () => {
    setBusy(true);
    try {
      const { id } = await api('/api/big', { method: 'POST', body: form });
      navigate(`/big/${id}`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  const remove = async (g) => {
    if (!(await confirm({ title: `למחוק את "${g.name}"?`, text: 'המשחק יעבור לארכיון, ומשם אפשר לשחזר אותו.', ok: 'מחיקה', tone: 'danger' }))) return;
    try { await api(`/api/games/${g.id}`, { method: 'DELETE' }); load(); } catch (err) { toast(err.message, 'error'); }
  };
  const field = (key) => ({ value: form?.[key] ?? '', onChange: (e) => setForm({ ...form, [key]: e.target.value }) });

  return (
    <>
      <div className="page-head">
        <div>
          <h1>משחקים מורחבים</h1>
          <p className="subtitle">משחקים למוסדות: מעל 100 שחקנים, בקבוצות</p>
        </div>
        <div className="actions"><button type="button" className="btn btn-primary" onClick={open}>+ משחק מורחב</button></div>
      </div>
      {!items ? <Loading /> : !items.length ? (
        <div className="card games-empty"><p>כאן יופיעו המשחקים שתיצרו למוסדות.</p><button type="button" className="btn btn-primary" onClick={open}>יצירת המשחק הראשון</button></div>
      ) : (
        <div className="my-games">
          {items.map((g) => (
            <BigCard key={g.id} game={g}>
              <p className="big-who">{g.editors.length ? <>עורכים: {g.editors.map((e) => <span key={e.email} dir="ltr">{e.email}</span>)}</> : 'עוד לא שותף'}</p>
              <footer>
                <Link className="rc-take" to={`/big/${g.id}`}>ניהול המשחק</Link>
                <Link className="mg-edit" to={`/big/${g.id}?tab=editors`}>שיתוף</Link>
                <button type="button" className="mg-edit" onClick={() => remove(g)}>מחיקה</button>
              </footer>
            </BigCard>
          ))}
        </div>
      )}
      <Modal open={Boolean(form)} title="משחק מורחב חדש" onClose={() => setForm(null)} onSubmit={create}
        footer={<>
          <button type="submit" className="btn btn-primary" disabled={busy || !form?.name.trim()}>{busy ? 'יוצר…' : 'יצירה'}</button>
          <button type="button" className="btn btn-ghost" onClick={() => setForm(null)}>ביטול</button>
        </>}>
        <label className="field"><span>שם המשחק או המוסד</span><input type="text" maxLength={80} {...field('name')} /></label>
        <div className="big-two">
          <label className="field"><span>עד כמה שחקנים</span><input type="number" min="101" max="1000" {...field('capacity')} /></label>
          <label className="field"><span>כמה קבוצות</span><input type="number" min="2" max="12" {...field('groups')} /></label>
        </div>
        <p className="hint">את השמות, הצבעים והתמונות של הקבוצות בוחרים בשלב הבא.</p>
        {error && <div className="alert alert-error" role="alert">{error}</div>}
      </Modal>
    </>
  );
}

// כרטיס של משחק מורחב: גם אצל המנהלת וגם ב"משחקים" של מי שקיבל הרשאת עריכה
export function BigCard({ game: g, children }) {
  return (
    <article className="my-game big-card">
      <header>
        <div className="mg-title">
          <h3><Link to={`/big/${g.id}`}>{g.name}</Link></h3>
          <p><span className={`mg-status is-${g.status}`}>{STATUS[g.status]}</span></p>
        </div>
      </header>
      <p className="mg-facts"><span><b>{g.groups}</b> קבוצות</span><span><b>{g.players}</b> מתוך {g.capacity} שחקנים</span><span>{g.questions ? <><b>{g.questions}</b> שאלות</> : 'עוד אין שאלות'}</span></p>
      {children || <footer><Link className="rc-take" to={`/big/${g.id}`}>הכנת המשחק</Link></footer>}
    </article>
  );
}
