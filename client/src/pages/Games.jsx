import BoostTag from '../components/BoostTag.jsx';
import PackCover from '../components/PackCover.jsx';
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { api } from '../api.js';
import { useToast } from '../components/Toast.jsx';
import { useConfirm } from '../components/ConfirmDialog.jsx';
import { STATUS, baseType } from '../admin/heat.js';
import { FlowStrip, modeSummary } from '../admin/flow.jsx';
import { useAuth } from '../auth.jsx';
import { PLAN_LABEL, screenUrl } from '../components/format.js';
import GameLogo from '../components/GameLogo.jsx';
import JoinCode from '../components/JoinCode.jsx';
import { LogoIcon } from '../components/Logo7Boom.jsx';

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

  // משחקים מוכנים (שהמנהלת פרסמה): קבלת משחק שלם בלחיצה
  const [ready, setReady] = useState([]);
  const [taking, setTaking] = useState(0);
  useEffect(() => { api('/api/ideas/games').then(setReady).catch(() => {}); }, []);
  const take = async (p) => {
    setTaking(p.id);
    try {
      const r = await api(`/api/ideas/games/${p.id}/take`, { method: 'POST' });
      // שאלות שכבר היו במאגר (זהות לגמרי) לא נוספות שוב – המשחק משתמש בהן
      const had = r.reused ? ` · ${r.reused === 1 ? 'שאלה אחת כבר הייתה' : `${r.reused} שאלות כבר היו`} במאגר שלך, והמשחק משתמש ${r.reused === 1 ? 'בה' : 'בהן'}` : '';
      toast(`המשחק "${p.title}" נוסף למשחקים שלך – אפשר להפעיל אותו או לערוך אותו${had}`);
      await reload();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setTaking(0);
    }
  };

  // הגיעו מפרסום באתר (‎/take): המשחק החדש, מוכן להפעלה
  const [params, setParams] = useSearchParams();
  const fresh = games.find((g) => g.id === Number(params.get('ready')));
  // הגיעו מ"לכל המשחקים המוכנים" בדף הציבורי: ישר לרשימה שלהם
  const toReady = params.get('all') === '1' && loaded && ready.length > 0;
  useEffect(() => { if (toReady) document.querySelector('.ready-games')?.scrollIntoView({ block: 'start' }); }, [toReady]);

  // מנהלת: שמירת משחק כמשחק מוכן (או עדכון המשחק המוכן שכבר נוצר ממנו)
  const publishReady = async (g) => {
    try {
      // כבר נוצר ממנו משחק מוכן, ואולי נערך בינתיים בניהול – שואלים לפני שדורסים
      const had = (await api('/api/admin/ideas')).find((p) => p.source_game_id === g.id);
      const choice = !had || await confirm({
        title: 'כבר יש משחק מוכן מהמשחק הזה', text: `"${had.title}" נוצר מהמשחק הזה. עדכון מחליף את השאלות שבו, כולל שינויים שנעשו בניהול.`,
        ok: 'עדכון המשחק המוכן', extra: { label: 'יצירת משחק מוכן נוסף', value: 'fresh' }, tone: 'warn',
      });
      if (!choice) return;
      const r = await api('/api/admin/ideas/from-game', { method: 'POST', body: { game_id: g.id, fresh: choice === 'fresh' } });
      toast(r.updated ? 'המשחק המוכן עודכן' : 'נוצר משחק מוכן. הוא יוצג ללקוחות אחרי "אישור ופרסום"');
      navigate(`/admin/ideas/${r.pack.id}`);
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

  const boosted = ready.filter((p) => p.boosted);   // הוקפצו בניהול – בראש הדף
  const others = ready.filter((p) => !p.boosted);
  const card = (p, inGroup = false) => <ReadyCard key={p.id} pack={p} inGroup={inGroup} busy={taking === p.id} onTake={() => take(p)} />;
  // משחקים עם כותרת משותפת (נקבעת בניהול) – מקטע אחד; השאר ברשת הרגילה, לפי הסדר
  const blocks = (list) => {
    const out = [];
    for (const p of list) {
      const games = p.group ? list.filter((x) => x.group?.id === p.group.id) : [];
      if (games.length > 1) { if (games[0] === p) out.push({ group: p.group, games }); continue; }
      if (!out.length || out[out.length - 1].group) out.push({ games: [] });
      out[out.length - 1].games.push(p);
    }
    return out.map((b) => (b.group ? (
      <section key={`g${b.group.id}`} className={`game-group ${b.games[0].boosted ? 'is-boosted' : ''}`} aria-label={b.group.title}>
        <header>
          <h3>{b.group.title}</h3>
          {b.games[0].boosted && <BoostTag label={b.games[0].boost_label} />}
          {b.group.text && <p>{b.group.text}</p>}
        </header>
        <div className="pack-cards">{b.games.map((p) => card(p, true))}</div>
      </section>
    ) : <div key={b.games[0].id} className="pack-cards">{b.games.map((p) => card(p))}</div>));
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
          <button className="btn btn-primary" onClick={() => navigate('/games/new')}>+ משחק חדש</button>
        </div>
      </div>

      {fresh && (
        <section className="card fresh-game" aria-labelledby="fresh-title">
          <div>
            <h2 id="fresh-title">{fresh.name} מחכה לך</h2>
            <p>{fresh.question_count} שאלות מוכנות. {fresh.locked ? 'אפשר לעבור עליהן ולערוך כבר עכשיו. להפעלה עם הקבוצה בוחרים חבילה, או מזינים קופון.' : 'אפשר לפתוח את המשחק עכשיו, או לעבור קודם על השאלות.'}</p>
          </div>
          <div className="fresh-actions">
            {fresh.locked ? <Link className="btn btn-primary" to="/account">בחירת חבילה</Link> : <Link className="btn btn-primary" to={`/host/${fresh.id}`}>▶ פתיחת המשחק</Link>}
            <Link className="btn btn-outline" to={`/games/${fresh.id}/edit`}>מעבר על השאלות</Link>
            <button type="button" className="btn btn-ghost" onClick={() => setParams({}, { replace: true })}>אחר כך</button>
          </div>
        </section>
      )}

      {boosted.length > 0 && (
        <section className="boosted-games" aria-label="משחקים מוכנים מומלצים">
          {blocks(boosted)}
        </section>
      )}

      <div className="game-cards">
        {games.map((g) => {
          const d = details[g.id];
          const items = d?.items || [];
          return (
            <article key={g.id} className={`card game-card status-card-${g.status}`}>
              <header className="gc-head">
                <span className={`gc-logo ${d?.settings?.logo ? 'is-own' : ''}`}>
                  {d?.settings?.logo ? <GameLogo file={d.settings.logo} view={d.settings.logo_view} /> : <LogoIcon size={42} />}
                </span>
                <div className="gc-title">
                  <h2><Link to={`/games/${g.id}/edit`}>{g.name}</Link></h2>
                  <div className="gc-meta">
                    <span className={`badge status-${g.status}`}>{STATUS[g.status]}</span>
                    {g.plan && <span className="badge plan-badge">{PLAN_LABEL[g.plan] || g.plan}{g.max_players ? ` · עד ${g.max_players}` : ''}</span>}
                    <span className="gc-id">#{g.id}</span>
                    {owner === 'all' && g.owner_email && <span className="owner-email" dir="ltr" title="בעל המשחק">{g.owner_email}</span>}
                  </div>
                </div>
              </header>
              <dl className="gc-stats">
                <div><dt>קוד המשחק</dt><dd><JoinCode code={g.join_code} /></dd></div>
                <div><dt>שאלות</dt><dd>{g.question_count}</dd></div>
                <div><dt>משתתפים</dt><dd>{g.player_count}</dd></div>
              </dl>
              <p className="gc-summary">
                {d ? (modeSummary(items) || 'עוד אין שאלות') : 'טוען…'}
                {d?.settings?.eliminated_mode && ` · מודחים: ${d.settings.eliminated_mode === 'out' ? 'יוצאים' : 'ליציע'}`}
              </p>
              {items.length > 0 && <div className="flow"><FlowStrip items={items} chapters={d.chapters} compact /></div>}
              <footer className="gc-actions">
                <Link className="btn btn-gold btn-sm" to={`/host/${g.id}`}>▶ לוח המנחה</Link>
                <Link className="btn btn-outline btn-sm" to={`/games/${g.id}/edit`}>עריכה</Link>
                <a className="btn btn-ghost btn-sm" href={screenUrl(g.id, d?.screen_key)} target="_blank" rel="noreferrer">מסך ↗</a>
                <div className="gc-more">
                  <Link className="link-quiet" to={`/games/${g.id}/report`} title="כל ההקשות, הסבר הניקוד, היסטוריה וניקוי">יומן הקשות</Link>
                  {isAdmin && owner === 'mine' && items.length > 0 && (
                    <button type="button" onClick={() => publishReady(g)} title="פרסום המשחק ללקוחות כמשחק מוכן (או עדכון המשחק המוכן שנוצר ממנו)">כמשחק מוכן</button>
                  )}
                  <button type="button" className="gc-del" onClick={() => handleDelete(g)}>מחיקה</button>
                </div>
              </footer>
            </article>
          );
        })}
      </div>
      {loaded && games.length === 0 && (
        <div className="card empty">
          עוד אין משחקים.
          <div style={{ marginTop: 12 }}>
            <button className="btn btn-primary" onClick={() => navigate('/games/new')}>יצירת המשחק הראשון</button>
          </div>
          {ready.length > 0 && <div className="sub-note" style={{ marginTop: 10 }}>או קבלו משחק מוכן מהרשימה {others.length ? 'למטה' : 'למעלה'} – בלחיצה אחת</div>}
        </div>
      )}

      {others.length > 0 && (
        <section className="ready-games" aria-labelledby="ready-title">
          <h2 id="ready-title">משחקים מוכנים</h2>
          <p className="subtitle">ערב שלם – שאלות, פרקים ובומים – מוכן להפעלה. המשחק נוסף למשחקים שלכם, ואפשר לערוך בו הכול</p>
          {blocks(others)}
        </section>
      )}
    </>
  );
}

// מה מיוחד במשחק: רק מה שיש בו בפועל
const SPECIALS = [['boom', '💥', 'בום לסיום'], ['mines', '💣', 'שדה מוקשים'], ['word', '🔤', 'ניחוש מילה'], ['poll', '🗳', 'סקר']];

// כרטיס של משחק מוכן: תמונת שער לפי הנושא, ומתחתיה הפרטים. מוקפץ (בניהול ← רשימות רעיונות) – עם הכיתוב שנבחר
function ReadyCard({ pack: p, inGroup = false, busy, onTake }) {
  const types = new Set(p.flow.map((f) => baseType(f.question.type)));
  const chapters = new Set(p.flow.map((f) => f.chapter ?? 1)).size;
  const special = SPECIALS.filter(([t]) => types.has(t)).slice(0, 3);
  return (
    <article className={`ready-card ${p.boosted && !inGroup ? 'is-boosted' : ''}`}>
      <div className="rc-top">
        <PackCover pack={p} />
      </div>
      <div className="rc-body">
        <div className="rc-tags">
          {p.boosted && !inGroup && <BoostTag label={p.boost_label} />}
          {p.free_players > 0 && <span className="rc-free">חינם, עד {p.free_players} משתתפים</span>}
          {p.category && <span className="rc-cat">{p.category}</span>}
        </div>
        <h3>{p.title}</h3>
        {p.description && <p>{p.description}</p>}
        <div className="rc-count"><b>{p.flow.length}</b> שאלות<i /><b>{chapters}</b> {chapters === 1 ? 'פרק' : 'פרקים'}</div>
        {special.length > 0 && <ul className="rc-special">{special.map(([t, icon, label]) => <li key={t}><span aria-hidden="true">{icon}</span> {label}</li>)}</ul>}
        <button type="button" className="rc-take" disabled={busy} onClick={onTake}>{busy ? 'מכין…' : 'קבלת המשחק'}</button>
      </div>
    </article>
  );
}
