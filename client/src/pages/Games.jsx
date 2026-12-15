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

// הסמל של כרטיס המשחק לפי המצב (הצבעים ב-CSS, כמו טמפרטורה: טיוטה קרירה, משחק פעיל בוער, משחק שהסתיים – גביע)
const STATUS_ICON = { draft: '✏️', live: '🔥', ended: '🏆' };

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

  // משחקים מוכנים (שהמנהלת פרסמה): קבלת משחק שלם בלחיצה
  const [ready, setReady] = useState([]);
  const [taking, setTaking] = useState(0);
  useEffect(() => { api('/api/ideas/games').then(setReady).catch(() => {}); }, []);
  const take = async (p) => {
    setTaking(p.id);
    try {
      await api(`/api/ideas/games/${p.id}/take`, { method: 'POST' });
      toast(`המשחק "${p.title}" נוסף למשחקים שלך – אפשר להפעיל אותו או לערוך אותו`);
      await reload();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setTaking(0);
    }
  };

  // מנהלת: שמירת משחק כמשחק מוכן (או עדכון המשחק המוכן שכבר נוצר ממנו)
  const publishReady = async (g) => {
    try {
      const r = await api('/api/admin/ideas/from-game', { method: 'POST', body: { game_id: g.id } });
      toast(r.updated ? 'המשחק המוכן עודכן' : 'נוצר משחק מוכן (מושבת) – הוסיפי תיאור והפעילי אותו בניהול › רשימות רעיונות');
      navigate(`/admin/manage/ideas/${r.pack.id}`);
    } catch (err) {
      toast(err.message, 'error');
    }
  };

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
        {games.map((g, i) => {
          const d = details[g.id];
          const items = d?.items || [];
          const questions = d ? items.length : g.question_count;
          return (
            <article key={g.id} className={`card game-card gc-${g.status}`} style={{ '--i': Math.min(i, 9) }}>
              <header className="gc-head">
                <span className="gc-avatar" aria-hidden="true">{STATUS_ICON[g.status] || '✏️'}</span>
                <div className="gc-title">
                  <div className="gc-tags">
                    <span className="gc-status"><i aria-hidden="true" />{STATUS[g.status] || g.status}</span>
                    {g.plan && <span className="badge plan-badge">{PLAN_LABEL[g.plan] || g.plan}{g.max_players ? ` · עד ${g.max_players}` : ''}</span>}
                  </div>
                  <h2><Link to={`/admin/games/${g.id}/edit`}>{g.name}</Link></h2>
                  {owner === 'all' && g.owner_email && <div className="owner-email" dir="ltr" title="בעל המשחק">{g.owner_email}</div>}
                </div>
                <span className="gc-id" title="מספר המשחק">#{g.id}</span>
              </header>

              <div className="gc-facts">
                <div className="gc-fact gc-fact-code">
                  <small>קוד הצטרפות</small>
                  <JoinCode code={g.join_code} keys />
                </div>
                <div className="gc-fact">
                  <small>משתתפים</small>
                  <b>{g.player_count ?? 0}</b>
                </div>
                <div className="gc-fact">
                  <small>שאלות</small>
                  <b>{questions ?? 0}</b>
                </div>
              </div>

              <div className="gc-flow">
                <p className="gc-summary">
                  {d ? (modeSummary(items) || 'עוד אין שאלות – לחצו על "עריכה" כדי לבנות את המשחק') : `${g.question_count} שאלות`}
                  {d?.settings?.eliminated_mode && ` · מודחים: ${d.settings.eliminated_mode === 'out' ? 'יוצאים' : 'ליציע'}`}
                </p>
                {items.length > 0 && <FlowStrip items={items} chapters={d.chapters} compact />}
              </div>

              <footer className="gc-actions">
                <Link className="btn btn-gold btn-sm gc-host" to={`/admin/host/${g.id}`}>▶ לוח המנחה</Link>
                <Link className="btn btn-outline btn-sm" to={`/admin/games/${g.id}/edit`}>עריכה</Link>
                <a className="btn btn-ghost btn-sm" href={screenUrl(g.id, d?.screen_key)} target="_blank" rel="noreferrer">מסך ↗</a>
                <span className="gc-more">
                  <Link className="link-quiet" to={`/admin/games/${g.id}/report`} title="כל ההקשות, הסבר הניקוד, היסטוריה וניקוי">יומן הקשות</Link>
                  {isAdmin && owner === 'mine' && items.length > 0 && (
                    <button className="btn btn-ghost btn-sm" onClick={() => publishReady(g)} title="פרסום המשחק ללקוחות כמשחק מוכן (או עדכון המשחק המוכן שנוצר ממנו)">
                      כמשחק מוכן
                    </button>
                  )}
                  <button type="button" className="icon-btn danger gc-delete" onClick={() => handleDelete(g)} title="מחיקת המשחק" aria-label={`מחיקת המשחק ${g.name}`}>🗑</button>
                </span>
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
          {ready.length > 0 && <div className="sub-note" style={{ marginTop: 10 }}>או קבלו משחק מוכן מהרשימה למטה – בלחיצה אחת</div>}
        </div>
      )}

      {ready.length > 0 && (
        <section className="ready-games" aria-labelledby="ready-title">
          <h2 id="ready-title">משחקים מוכנים</h2>
          <p className="subtitle">ערב שלם – שאלות, פרקים ובומים – מוכן להפעלה. המשחק נוסף למשחקים שלכם, ואפשר לערוך בו הכול</p>
          <div className="pack-cards">
            {ready.map((p, i) => (
              <article key={p.id} className="card pack-card" style={{ '--i': Math.min(i, 9) }}>
                <h3>{p.title}</h3>
                <div className="gc-meta">
                  {p.category && <span className="badge badge-cat">{p.category}</span>}
                  <span>{modeSummary(p.flow)}</span>
                </div>
                {p.description && <p className="gc-summary">{p.description}</p>}
                {p.flow.length > 0 && <FlowStrip items={p.flow} chapters={Object.entries(p.chapter_titles || {}).map(([number, title]) => ({ number: Number(number), title }))} compact />}
                <button type="button" className="btn btn-primary btn-sm" disabled={taking === p.id} onClick={() => take(p)}>
                  {taking === p.id ? 'מכין…' : 'קבלת המשחק'}
                </button>
              </article>
            ))}
          </div>
        </section>
      )}
    </>
  );
}
