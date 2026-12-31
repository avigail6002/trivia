import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import Loading from '../components/Loading.jsx';
import { fmtValid } from '../components/format.js';
import { useToast } from '../components/Toast.jsx';
import GroupDisc from './GroupDisc.jsx';
import GroupDialog from './GroupDialog.jsx';
import Players from './Players.jsx';
import Access from './Access.jsx';
import './big.css';

// כמה קבוצות בשורה, כך שהשורות יוצאות מלאות
const COLS = { 2: 2, 3: 3, 5: 5, 6: 3, 9: 3, 10: 5, 15: 5, 18: 6, 20: 5, 24: 6, 25: 5, 30: 6 };
const people = (n) => (n === 0 ? 'עוד אין שחקנים' : n === 1 ? 'שחקן אחד' : `${n} שחקנים`);

// הכנת משחק מורחב: קבוצות ← שחקנים ← שאלות. המנהלת, והמוסד כל עוד המשחק פתוח לו
export default function BigGame() {
  const { id } = useParams();
  const { isAdmin } = useAuth();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [g, setG] = useState(null);
  const [error, setError] = useState('');
  const [edit, setEdit] = useState(null);
  const [by, setBy] = useState('');
  const load = useCallback(() => api(`/api/big/${id}`).then(setG).catch((e) => setError(e.message)), [id]);
  useEffect(() => { load(); }, [load]);

  if (error) return <div className="card games-empty"><p>{error}</p><Link className="btn btn-outline" to="/games">למשחקים שלי</Link></div>;
  if (!g) return <Loading />;
  const locked = g.status !== 'draft';
  const tabs = [
    ['groups', 'קבוצות', `${g.groups.length} קבוצות`],
    ['players', 'שחקנים', g.players.length ? `${g.players.length} מתוך ${g.capacity}` : 'עוד אין שחקנים'],
    ['questions', 'שאלות', g.questions === 1 ? 'שאלה אחת' : g.questions ? `${g.questions} שאלות` : 'עוד אין שאלות'],
  ];
  const tab = tabs.some(([k]) => k === params.get('tab')) ? params.get('tab') : 'groups';
  const go = (k) => setParams(k === 'groups' ? {} : { tab: k }, { replace: true });
  const addGroup = async () => {
    try { const v = await api(`/api/big/${id}/groups`, { method: 'POST', body: {} }); setG(v); setEdit(v.groups.find((x) => x.id === v.new_id)); } catch (e) { toast(e.message, 'error'); }
  };

  return (
    <div className="big">
      <div className="page-head">
        <div>
          <p className="crumbs"><Link to={g.institution_id ? `/area/${g.institution_id}` : '/admin/big'}>{g.institution || 'מוסדות'}</Link> ‹</p>
          <h1>{g.name}</h1>
          {!isAdmin && g.open_until && <p className="subtitle">פתוח לעריכה עד {fmtValid(g.open_until)}</p>}
        </div>
        <div className="actions">
          {isAdmin && <Access game={g} onChange={setG} />}
          <a className={`btn ${isAdmin ? 'btn-outline' : 'btn-primary'}`} href={`/screen/big-${g.id}`}>הדמיה</a>
          {isAdmin && <Link className="btn btn-primary" to={`/big/${g.id}/play`}>▶ הפעלת המשחק</Link>}
        </div>
      </div>
      {locked && <div className="alert alert-info">המשחק כבר התחיל, ולכן אפשר רק לצפות.</div>}

      <nav className="big-tabs" aria-label="שלבי ההכנה">
        {tabs.map(([k, label, note]) => (
          <button key={k} type="button" aria-current={k === tab ? 'step' : undefined} onClick={() => go(k)}><b>{label}</b><small>{note}</small></button>
        ))}
      </nav>

      {tab === 'groups' && (
        <section>
          <header className="games-head">
            <h2>הקבוצות</h2>
            {!locked && g.groups.length < g.limits.groups && <button type="button" className="btn btn-outline" onClick={addGroup}>+ קבוצה</button>}
          </header>
          <ul className="big-groups" style={{ '--cols': COLS[g.groups.length] || 4 }}>
            {g.groups.map((x) => (
              <li key={x.id} style={{ '--g': x.color }}>
                <GroupDisc group={x} size={92} />
                <h3>{x.name}</h3>
                <button type="button" className="big-link" onClick={() => { setBy(String(x.id)); go('players'); }}>{people(x.count)}</button>
                {!locked && <button type="button" className="btn btn-outline btn-sm" onClick={() => setEdit(x)} aria-label={`עריכת ${x.name}`}>שם, צבע ותמונה</button>}
              </li>
            ))}
          </ul>
        </section>
      )}
      {tab === 'players' && <Players game={g} locked={locked} by={by} setBy={setBy} onChange={setG} />}
      {tab === 'questions' && (
        <section className="card big-q">
          <h2>{g.questions === 1 ? 'שאלה אחת במשחק' : g.questions ? `${g.questions} שאלות במשחק` : 'עוד אין שאלות במשחק'}</h2>
          <p>בוחרים מהשאלות המוכנות או כותבים חדשות, ומסדרים בפרקים.</p>
          <Link className="btn btn-primary" to={`/games/${g.id}/edit`}>{g.questions ? 'עריכת השאלות' : 'בחירת שאלות'}</Link>
        </section>
      )}

      <GroupDialog gameId={g.id} group={edit} canRemove={g.groups.length > 2} onClose={() => setEdit(null)} onSaved={(v) => { setG(v); setEdit(null); toast('נשמר'); }} />
    </div>
  );
}

// כניסה מקישור ההזמנה שבמייל (‎/share/:token) – אחרי כניסה או הרשמה
export function ShareLink() {
  const { token } = useParams();
  const navigate = useNavigate();
  const { logout } = useAuth();
  const [error, setError] = useState(null);
  const sent = useRef(false);
  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    api('/api/institutions/accept', { method: 'POST', body: { token } }).then((r) => navigate(`/area/${r.id}`, { replace: true })).catch(setError);
  }, [token, navigate]);
  if (!error) return <Loading />;
  return (
    <div className="card games-empty">
      <p>{error.message}</p>
      {error.status === 403 ? <button type="button" className="btn btn-primary" onClick={() => logout?.()}>כניסה בחשבון אחר</button> : <Link className="btn btn-outline" to="/games">למשחקים שלי</Link>}
    </div>
  );
}
