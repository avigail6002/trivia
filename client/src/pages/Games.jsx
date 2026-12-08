import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { api } from '../api.js';
import { useToast } from '../components/Toast.jsx';
import { useConfirm } from '../components/ConfirmDialog.jsx';
import { STATUS } from '../admin/heat.js';
import { FlowStrip, modeSummary } from '../admin/flow.jsx';
import { useAuth } from '../auth.jsx';
import { PLAN_LABEL, screenUrl } from '../components/format.js';
import JoinCode from '../components/JoinCode.jsx';

export { STATUS };

export default function Games() {
  const toast = useToast();
  const confirm = useConfirm();
  const navigate = useNavigate();
  const [games, setGames] = useState([]);
  const [details, setDetails] = useState({}); // id -> פרטי המשחק המלאים (לסיכום המצבים)
  const [loaded, setLoaded] = useState(false);
  const { isAdmin } = useAuth();
  const [owner, setOwner] = useState('mine'); // מנהלת: 'mine' | 'all'

  const reload = useCallback(async () => {
    const g = await api(isAdmin && owner === 'all' ? '/api/games?owner=all' : '/api/games');
    setGames(g);
    setLoaded(true);
    // טוענים את פרטי כל משחק כדי להציג סיכום של סוגי השאלות
    const entries = await Promise.all(g.map((x) => api(`/api/games/${x.id}`).then((d) => [x.id, d]).catch(() => [x.id, null])));
    setDetails(Object.fromEntries(entries));
  }, [isAdmin, owner]);

  useEffect(() => { reload().catch((e) => toast(e.message, 'error')); }, [reload, toast]);

  const handleDelete = async (g) => {
    if (!(await confirm({ title: 'מחיקת משחק', text: `למחוק את המשחק "${g.name}" ואת כל התוצאות שלו?`, ok: 'מחק', tone: 'danger' }))) return;
    try {
      await api(`/api/games/${g.id}`, { method: 'DELETE' });
      toast('המשחק נמחק');
      reload();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>משחקים</h1>
          <p className="subtitle">יצירת משחק, בניית רצף השאלות והפרקים, וקוד הצטרפות לטלפון</p>
        </div>
        <div className="actions">
          {isAdmin && (
            <label className="field-inline owner-filter">
              <span>משחקים של</span>
              <select value={owner} onChange={(e) => setOwner(e.target.value)} aria-label="הצגת משחקים לפי בעלים">
                <option value="mine">שלי</option>
                <option value="all">כל הלקוחות</option>
              </select>
            </label>
          )}
          <button className="btn btn-primary" onClick={() => navigate('/admin/games/new')}>+ משחק חדש</button>
        </div>
      </div>

      <div className="game-cards">
        {games.map((g) => {
          const d = details[g.id];
          const items = d?.items || [];
          return (
            <article key={g.id} className={`card game-card status-card-${g.status}`}>
              <header className="gc-head">
                <div>
                  <h2><Link to={`/admin/games/${g.id}/edit`}>{g.name}</Link></h2>
                  <div className="gc-meta">
                    <span className={`badge status-${g.status}`}>{STATUS[g.status]}</span>
                    <span>קוד <JoinCode code={g.join_code} /></span>
                    <span>{g.player_count} משתתפים</span>
                    {g.plan && <span className="badge plan-badge">{PLAN_LABEL[g.plan] || g.plan}{g.max_players ? ` · עד ${g.max_players}` : ''}</span>}
                    {owner === 'all' && g.owner_email && <span className="owner-email" dir="ltr" title="בעל המשחק">{g.owner_email}</span>}
                  </div>
                </div>
                <span className="gc-id">#{g.id}</span>
              </header>
              <p className="gc-summary">
                {d ? (modeSummary(items) || 'עוד אין שאלות') : `${g.question_count} שאלות`}
                {d?.settings?.eliminated_mode && ` · מודחים: ${d.settings.eliminated_mode === 'out' ? 'יוצאים' : 'ליציע'}`}
              </p>
              {items.length > 0 && <FlowStrip items={items} chapters={d.chapters} compact />}
              <footer className="gc-actions">
                <Link className="btn btn-gold btn-sm" to={`/admin/host/${g.id}`}>▶ לוח המנחה</Link>
                <Link className="btn btn-outline btn-sm" to={`/admin/games/${g.id}/edit`}>עריכה</Link>
                <a className="btn btn-ghost btn-sm" href={screenUrl(g.id, d?.screen_key)} target="_blank" rel="noreferrer">מסך ↗</a>
                <button className="btn btn-danger btn-sm" onClick={() => handleDelete(g)}>מחיקה</button>
                <Link className="link-quiet" to={`/admin/games/${g.id}/report`} title="כל ההקשות, הסבר הניקוד, היסטוריה וניקוי">יומן הקשות</Link>
              </footer>
            </article>
          );
        })}
      </div>
      {loaded && games.length === 0 && (
        <div className="card empty">
          עוד אין משחקים.
          <div style={{ marginTop: 12 }}>
            <button className="btn btn-primary" onClick={() => navigate('/admin/games/new')}>יצירת המשחק הראשון</button>
          </div>
        </div>
      )}
    </>
  );
}
