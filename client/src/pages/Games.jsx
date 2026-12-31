import FilterBar, { FilterPick, FilterToggle } from '../components/FilterBar.jsx';
import Loading from '../components/Loading.jsx';
import BoostTag from '../components/BoostTag.jsx';
import PackCover from '../components/PackCover.jsx';
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { api } from '../api.js';
import { useToast } from '../components/Toast.jsx';
import { useConfirm } from '../components/ConfirmDialog.jsx';
import { STATUS, baseType } from '../admin/heat.js';
import { useAuth } from '../auth.jsx';
import { BigCard } from '../big/BigGames.jsx';
import GameCard from '../components/GameCard.jsx';
import { facetsOf, fits, matches, searchText, tagsOf } from '../components/readySearch.js';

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
  const [find, setFind] = useState('');
  const [by, setBy] = useState(NO_FILTER);   // הבחירה בשורות: נושא, למי, וחינם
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

  // משחקים מורחבים שקיבלתי בהם הרשאת עריכה (אצל המנהלת הם בניהול)
  const [shared, setShared] = useState([]);
  useEffect(() => { if (!isAdmin) api('/api/big').then(setShared).catch(() => {}); }, [isAdmin]);
  // הגיעו מפרסום באתר (‎/take): המשחק החדש, מוכן להפעלה
  const [params, setParams] = useSearchParams();
  const fresh = games.find((g) => g.id === Number(params.get('ready')));
  // הגיעו מ"לכל המשחקים המוכנים" בדף הציבורי: ישר לרשימה שלהם
  const toReady = params.get('all') === '1' && loaded && ready.length > 0;
  useEffect(() => { if (toReady) document.querySelector('.ready-games')?.scrollIntoView({ block: 'start' }); }, [toReady]);

  const toReadyList = (e) => {
    e.preventDefault();
    const h = document.getElementById('ready-title');
    h.focus({ preventScroll: true });
    h.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };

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

  const card = (p, inGroup = false) => <ReadyCard key={p.id} pack={p} inGroup={inGroup} busy={taking === p.id} onTake={() => take(p)} />;
  // הסדר מהניהול (המוקפצים ראשונים). משחקים עם כותרת משותפת – מקטע אחד לרוחב, במקום של הראשון שבהם
  const mates = (p) => (p.group ? ready.filter((x) => x.group?.id === p.group.id && x.boosted === p.boosted) : []);
  const readyBlock = (p) => {
    const games = mates(p);
    if (games.length < 2) return card(p);
    if (games[0] !== p) return null;
    return (
      <section key={`g${p.group.id}-${p.boosted}`} className={`game-group ${p.boosted ? 'is-boosted' : ''}`} aria-label={p.group.title}>
        <header>
          <h3>{p.group.title}</h3>
          {p.boosted && <BoostTag label={p.boost_label} />}
          {p.group.text && <p>{p.group.text}</p>}
        </header>
        <div className="pack-cards">{games.map((x) => card(x, true))}</div>
      </section>
    );
  };

  // חיפוש וסינון: הכרטיסים שנמצאו ברשת אחת, בלי הכותרות המשותפות
  const rows = [['topic', 'נושא', 'כל הנושאים'], ['who', 'למי מתאים', 'לכולם']].map(([key, label, all]) => ({ key, label, all, tags: facetsOf(ready, key) })).filter((r) => r.tags.length > 1);
  const byText = find.trim() ? ready.filter((p) => matches(searchText(p, specials(p).map((x) => x[2])), find)) : ready;
  const found = byText.filter((p) => fits(p, by));
  const picked = Boolean(by.topic || by.who || by.free);
  const filtering = Boolean(find.trim()) || picked;
  // כמה משחקים יהיו אחרי הבחירה, יחד עם מה שכבר נבחר בשורות האחרות
  const countOf = (change) => byText.filter((p) => fits(p, { ...by, ...change })).length;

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

      {shared.length > 0 && (
        <section className="mine-games" aria-labelledby="shared-title">
          <header className="games-head"><h2 id="shared-title">משחקים ששותפו איתך<Count n={shared.length} /></h2></header>
          <div className="my-games">{shared.map((g) => <BigCard key={g.id} game={g} />)}</div>
        </section>
      )}
      <section className="mine-games" aria-labelledby="mine-title">
        <header className="games-head">
          <h2 id="mine-title">{owner === 'all' ? 'המשחקים של כל הלקוחות' : 'המשחקים שלי'}{loaded && <Count n={games.length} />}</h2>
          {games.length > 0 && ready.length > 0 && <a href="#ready-title" className="games-jump" onClick={toReadyList}>למשחקים המוכנים</a>}
        </header>
        {games.length > 0 && (
          <div className="my-games">
            {games.map((g) => (
              <GameCard key={g.id} game={g} details={details[g.id]} showOwner={owner === 'all'} showId={isAdmin}
                onPublish={isAdmin && owner === 'mine' ? () => publishReady(g) : null} onDelete={() => handleDelete(g)} />
            ))}
          </div>
        )}
        {!loaded && <Loading />}
        {loaded && games.length === 0 && (
          <div className="card games-empty">
            <p>{ready.length ? 'כאן יופיעו המשחקים שלך. אפשר לבנות משחק, או לקבל אחד מהמוכנים שלמטה ולשנות בו מה שרוצים.' : 'כאן יופיעו המשחקים שלך.'}</p>
            <Link className="btn btn-primary" to="/games/new">יצירת המשחק הראשון</Link>
          </div>
        )}
      </section>

      {ready.length > 0 && (
        <section className="ready-games" aria-labelledby="ready-title">
          <header className="games-head">
            <h2 id="ready-title" tabIndex={-1}>משחקים מוכנים<Count n={ready.length} /></h2>
            <p className="subtitle">ערב שלם, עם שאלות, פרקים ובומים. המשחק נוסף למשחקים שלך, ואפשר לערוך בו הכול</p>
          </header>
          {ready.length >= SEARCH_FROM && (
            <FilterBar placeholder="חיפוש משחק: פורים, חיות, מוקשים" label="חיפוש משחק מוכן" value={find} onChange={setFind} found={found.length} on={picked} onClear={() => setBy(NO_FILTER)}>
              {rows.map((r) => (
                <FilterPick key={r.key} name={r.label} all={r.all} total={countOf({ [r.key]: '' })} value={by[r.key]} onChange={(v) => setBy((x) => ({ ...x, [r.key]: v }))}
                  options={r.tags.map((t) => ({ value: t, label: t, count: countOf({ [r.key]: t }) }))} />
              ))}
              {ready.some((p) => p.free_players > 0) && <FilterToggle disabled={!countOf({ free: true })} on={by.free} onChange={(free) => setBy((x) => ({ ...x, free }))}>חינם</FilterToggle>}
            </FilterBar>
          )}
          {filtering ? found.length > 0 && <div className="pack-cards is-found">{found.map((p) => card(p))}</div>
            : <div className="pack-cards">{ready.map(readyBlock)}</div>}
          {filtering && !found.length && (
            <div className="card games-empty">
              <p>{picked && byText.length ? 'אין כאן משחק כזה, אבל החיפוש מצא משחקים בקטגוריות אחרות.' : 'לא מצאנו משחק כזה. אפשר לנסות מילה אחרת, או לבנות משחק משלך.'}</p>
              {picked && byText.length
                ? <button type="button" className="btn btn-outline" onClick={() => setBy(NO_FILTER)}>חיפוש בכל הקטגוריות</button>
                : <button type="button" className="btn btn-outline" onClick={() => { setFind(''); setBy(NO_FILTER); }}>לכל המשחקים המוכנים</button>}
            </div>
          )}
        </section>
      )}
    </>
  );
}

const Count = ({ n }) => <span className="games-n" aria-label={n === 1 ? 'משחק אחד' : `${n} משחקים`}>{n}</span>;

// מה מיוחד במשחק: רק מה שיש בו בפועל
const SPECIALS = [['boom', '💥', 'בום לסיום'], ['mines', '💣', 'שדה מוקשים'], ['word', '🔤', 'ניחוש מילה'], ['poll', '🗳', 'סקר']];
const specials = (p) => { const types = new Set(p.flow.map((f) => baseType(f.question.type))); return SPECIALS.filter(([t]) => types.has(t)); };
const NO_FILTER = { topic: '', who: '', free: false };
const SEARCH_FROM = 5;   // עד ארבעה משחקים רואים הכול במבט אחד

// כרטיס של משחק מוכן: תמונת שער לפי הנושא, ומתחתיה הפרטים. מוקפץ (בניהול ← רשימות רעיונות) – עם הכיתוב שנבחר
function ReadyCard({ pack: p, inGroup = false, busy, onTake }) {
  const chapters = new Set(p.flow.map((f) => f.chapter ?? 1)).size;
  const special = specials(p).slice(0, 3);
  return (
    <article className={`ready-card ${p.boosted && !inGroup ? 'is-boosted' : ''}`}>
      <div className="rc-top">
        <PackCover pack={p} />
      </div>
      <div className="rc-body">
        <div className="rc-tags">
          {p.boosted && !inGroup && <BoostTag label={p.boost_label} />}
          {p.free_players > 0 && <span className="rc-free">חינם, עד {p.free_players} משתתפים</span>}
          {[...tagsOf(p).topic.slice(0, 2), ...tagsOf(p).who.slice(0, 2)].map((t) => <span key={t} className="rc-cat">{t}</span>)}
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
