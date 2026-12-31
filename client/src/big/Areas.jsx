import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { api } from '../api.js';
import Loading from '../components/Loading.jsx';
import Modal from '../components/Modal.jsx';
import { useToast } from '../components/Toast.jsx';
import { SharedBackdrops } from './Backdrops.jsx';
import './big.css';

const games = (n, open) => (!n ? 'עוד אין משחקים' : `${n === 1 ? 'משחק אחד' : `${n} משחקים`}, ${open ? `${open === 1 ? 'אחד פתוח' : `${open} פתוחים`} לעריכה` : 'אין כרגע פתוחים'}`);

// ניהול ← מוסדות: אזור לכל מוסד, ובו המשחקים המורחבים שלו
export default function Areas() {
  const toast = useToast();
  const navigate = useNavigate();
  const [items, setItems] = useState(null);
  const [name, setName] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { api('/api/institutions').then(setItems).catch((e) => toast(e.message, 'error')); }, [toast]);
  const create = async () => {
    setBusy(true);
    try { navigate(`/area/${(await api('/api/institutions', { method: 'POST', body: { name } })).id}`); } catch (e) { toast(e.message, 'error'); } finally { setBusy(false); }
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>מוסדות</h1>
          <p className="subtitle">לכל מוסד אזור משלו, עם המשחקים שיצרת עבורו</p>
        </div>
        <div className="actions"><button type="button" className="btn btn-primary" onClick={() => setName('')}>+ מוסד</button></div>
      </div>
      {!items ? <Loading /> : !items.length ? (
        <div className="card games-empty"><p>כאן יופיעו המוסדות.</p><button type="button" className="btn btn-primary" onClick={() => setName('')}>פתיחת האזור הראשון</button></div>
      ) : (
        <div className="my-games">
          {items.map((a) => (
            <article key={a.id} className="my-game big-card">
              <header><div className="mg-title"><h3><Link to={`/area/${a.id}`}>{a.name}</Link></h3></div></header>
              <p className="mg-facts">{games(a.games, a.open)}</p>
              <p className="big-who">{a.members.length ? a.members.map((m) => <span key={m} dir="ltr">{m}</span>) : 'עוד לא הוזמן אף אחד'}</p>
              <footer><Link className="rc-take" to={`/area/${a.id}`}>כניסה לאזור</Link></footer>
            </article>
          ))}
        </div>
      )}
      {items && <SharedBackdrops />}
      <Modal open={name !== null} title="אזור למוסד חדש" onClose={() => setName(null)} onSubmit={create}
        footer={<>
          <button type="submit" className="btn btn-primary" disabled={busy || !name?.trim()}>{busy ? 'יוצר…' : 'יצירה'}</button>
          <button type="button" className="btn btn-ghost" onClick={() => setName(null)}>ביטול</button>
        </>}>
        <label className="field"><span>שם המוסד</span><input type="text" maxLength={80} value={name || ''} onChange={(e) => setName(e.target.value)} /></label>
      </Modal>
    </>
  );
}
