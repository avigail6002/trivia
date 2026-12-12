import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { useToast } from '../components/Toast.jsx';
import { useConfirm } from '../components/ConfirmDialog.jsx';
import Avatar from '../components/Avatar.jsx';
import PlayerForm from '../components/PlayerForm.jsx';
import GamePlayersDialog from '../components/GamePlayersDialog.jsx';
import { iconOf } from '../components/IconGrid.jsx';
import ICONS from '../../../shared/icons.json';
import { useAuth } from '../auth.jsx';

const avatarOf = (p) => p.avatar || { url: null, text: p.avatar_text, color: p.avatar_color };

// אילו שחקנים מוצגים: 'mine' = כל המשחקים שלי, 'none' / 'all' = למנהלת בלבד, אחרת – מזהה משחק
const VIEW_URL = { mine: '/api/players', none: '/api/players?owner=none', all: '/api/players?owner=all' };

export default function Players() {
  const toast = useToast();
  const confirm = useConfirm();
  const { isAdmin } = useAuth();   // פעולות גורפות ורישום ידני – למנהלת בלבד
  const [games, setGames] = useState([]);       // המשחקים שלי
  const [view, setView] = useState(null);       // null – עד שנקבעה ברירת המחדל
  const [list, setList] = useState(null);       // null – בטעינה
  const players = list || [];
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState(null);
  const [sel, setSel] = useState(() => new Set());   // השחקנים המסומנים
  const [status, setStatus] = useState('');          // סינון: '' = הכול, 'new' = עוד לא שיחקו / התקשרו, 'old' = כן
  const [adding, setAdding] = useState(null);        // חלון הוספה למשחק: {} = שחקנים חדשים, { assign } = שיוך המסומנים
  const [notice, setNotice] = useState(null);        // מי שלא נמחק ולמה

  const countOf = (g) => g.player_count + g.waiting_count;   // הצטרפו + נרשמו מראש
  const played = games.filter((g) => countOf(g) > 0);
  const openGames = games.filter((g) => g.status !== 'ended');
  const loadGames = useCallback(() => api('/api/games').then((all) => { setGames(all); return all; }), []);

  // ברירת המחדל: המנהלת – המשחק הפעיל שלה, ואם אין – האחרון ששיחקו בו. לקוח – כל המשחקים שלו
  useEffect(() => {
    loadGames().then((all) => {
      const withPlayers = all.filter((g) => countOf(g) > 0);
      const first = withPlayers.find((g) => g.status === 'live') || withPlayers[0];
      setView(isAdmin && first ? String(first.id) : 'mine');
    }).catch((e) => { toast(e.message, 'error'); setView('mine'); });
  }, [isAdmin, toast, loadGames]);

  const run = useRef(0);   // תשובה של תצוגה קודמת נזרקת
  const reload = useCallback(async () => {
    if (!view) return;
    const n = ++run.current;
    try {
      const r = await api(VIEW_URL[view] || `/api/players?game=${view}`);
      if (n === run.current) setList(r);
    } catch (e) {
      if (n === run.current) toast(e.message, 'error');
    }
  }, [view, toast]);
  useEffect(() => { reload(); }, [reload]);
  const show = (v) => { if (v !== view) { setList(null); setSel(new Set()); setStatus(''); setNotice(null); setView(v); } };
  const oneGame = Boolean(view) && !VIEW_URL[view];

  // אחרי שינוי: הרשימה, ומספרי השחקנים בבחירת המשחק
  const refresh = () => { setSel(new Set()); reload(); loadGames().catch(() => {}); };

  // מחיקה של שחקן אחד או של כל המסומנים. אם חלקם כבר שיחקו – אפשר למחוק רק את האחרים
  const removePlayers = async (chosen) => {
    const n = chosen.length;
    const withResults = chosen.filter((p) => p.has_results);
    const rest = chosen.filter((p) => !p.has_results);
    const ok = await confirm({
      title: n === 1 ? `למחוק את ${chosen[0].name}?` : `למחוק ${n} שחקנים?`,
      text: n === 1 ? 'השחקן יימחק מכל המשחקים שלו. אי אפשר לבטל.' : 'השחקנים יימחקו מכל המשחקים שלהם. אי אפשר לבטל.',
      body: (withResults.length > 0 || view === 'all') && (
        <ul>
          {withResults.length > 0 && <li>{n === 1 ? 'השחקן כבר שיחק' : <><b>{withResults.length}</b> מהם כבר שיחקו</>} – גם <b>התשובות והניקוד יימחקו</b> מתוצאות המשחקים</li>}
          {view === 'all' && <li>ברשימה הזו יש גם שחקנים <b>של לקוחות</b></li>}
        </ul>
      ),
      ok: 'מחיקה', tone: 'danger',
      extra: withResults.length > 0 && rest.length > 0 ? { label: `רק מי שלא שיחק (${rest.length})`, value: 'rest' } : null,
    });
    if (!ok) return;
    try {
      const r = await api('/api/players/bulk-delete', {
        method: 'POST',
        body: { ids: (ok === 'rest' ? rest : chosen).map((p) => p.id), with_results: ok === true && withResults.length > 0 },
      });
      toast(r.deleted === 1 ? 'השחקן נמחק' : `נמחקו ${r.deleted} שחקנים`, r.deleted ? 'ok' : 'error');
      setNotice(r.skipped.length ? {
        title: r.skipped.length === 1 ? 'שחקן אחד לא נמחק:' : `${r.skipped.length} שחקנים לא נמחקו:`,
        lines: r.skipped.map((x) => `${x.name ? `${x.name}: ` : ''}${x.reason}`),
      } : null);
      refresh();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  // הסרה מהמשחק המוצג: רק מי שנרשם מראש ועוד לא התקשר. השחקן עצמו נשאר רשום
  const removeFromGame = async (chosen) => {
    try {
      const r = await api(`/api/games/${view}/players/remove`, { method: 'POST', body: { player_ids: chosen.map((p) => p.id) } });
      toast(`הוסרו מהמשחק: ${r.removed}`);
      refresh();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  // בחירת אייקון אקראי מהרשימה לכל אחד מהשחקנים – פנוי בכל המשחקים שלו. מי שיש לו תמונה – נשאר עם התמונה
  // scope: 'shown' – כל המוצגים ברשימה, 'selected' – המסומנים
  const autoIcons = async (chosen, scope) => {
    const withImage = chosen.filter((p) => p.avatar?.url);
    const withIcon = chosen.filter((p) => !p.avatar?.url && iconOf(p.avatar_text));
    const without = chosen.filter((p) => !p.avatar?.url && !iconOf(p.avatar_text));
    const withWord = without.filter((p) => p.avatar_text);
    if (!without.length && !withIcon.length) { toast(chosen.length === 1 ? 'לשחקן יש תמונה' : 'לכל השחקנים האלה יש תמונה – אין למי לבחור אייקון', 'error'); return; }
    const n = chosen.length;
    const ok = await confirm({
      icon: '😀', tone: 'info',
      title: n === 1 ? `בחירת אייקון ל${chosen[0].name}`
        : scope === 'selected' ? `בחירת אייקונים ל-${n} השחקנים המסומנים`
          : s || status ? `בחירת אייקונים ל-${n} השחקנים שמוצגים ברשימה` : `בחירת אייקונים לכל ${n} השחקנים`,
      text: without.length
        ? `${without.length === 1 ? 'שחקן אחד יקבל' : `${without.length} שחקנים יקבלו`} אייקון אקראי מהרשימה.`
        : 'לכל השחקנים כבר יש אייקון מהרשימה. אפשר להגריל לכולם אייקונים חדשים.',
      body: (
        <ul>
          <li>אף פעם לא אייקון ששחקן אחר כבר בחר באותו משחק</li>
          {withIcon.length > 0 && without.length > 0 && <li><b>{withIcon.length}</b> כבר בחרו אייקון – {withIcon.length === 1 ? 'שומר' : 'שומרים'} עליו, אלא אם בוחרים "אייקונים חדשים לכולם"</li>}
          {withWord.length > 0 && <li><b>{withWord.length}</b> עם מילה באייקון – המילה תוחלף באייקון</li>}
          {withImage.length > 0 && <li><b>{withImage.length}</b> עם תמונה – נשארים עם התמונה</li>}
          <li>אפשר לשנות אחר כך לכל שחקן בעריכה</li>
        </ul>
      ),
      ok: without.length ? `בחירת אייקונים (${without.length})` : `אייקונים חדשים לכולם (${withIcon.length})`,
      extra: without.length && withIcon.length ? { label: `אייקונים חדשים לכולם (${without.length + withIcon.length})`, value: 'replace' } : null,
    });
    if (!ok) return;
    const replace = ok === 'replace' || !without.length;
    try {
      const r = await api('/api/players/auto-icons', {
        method: 'POST',
        body: { ids: (replace ? [...without, ...withIcon] : without).map((p) => p.id), game_id: oneGame ? Number(view) : null, replace },
      });
      toast(r.assigned === 1 ? 'נבחר אייקון לשחקן אחד' : `נבחרו אייקונים ל-${r.assigned} שחקנים`, r.assigned ? 'ok' : 'error');
      const lines = [
        r.full > 0 && `${r.full === 1 ? 'לשחקן אחד' : `ל-${r.full} שחקנים`} לא נשאר אייקון פנוי – יש ${ICONS.length} אייקונים, ובאותו משחק אין שני שחקנים עם אותו אייקון`,
        r.locked > 0 && `${r.locked === 1 ? 'שחקן אחד משתתף' : `${r.locked} שחקנים משתתפים`} גם במשחקים של חשבונות אחרים, ולכן האייקון לא שונה`,
      ].filter(Boolean);
      setNotice(lines.length ? { title: 'חלק מהשחקנים לא קיבלו אייקון:', lines } : null);
      refresh();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const resetIcons = async () => {
    const ok = await confirm({
      title: 'איפוס האייקונים של כל השחקנים',
      text: `האייקונים של כל ${players.length} השחקנים במערכת, כולל אלה של הלקוחות, יחזרו להיות השם שלהם על רקע צבעוני.`,
      body: (
        <ul>
          <li>תמונות שהועלו – יימחקו</li>
          <li>אייקונים שנבחרו במסך הבחירה, מילים וצבעים – יתאפסו</li>
          <li>השמות, הטלפונים והתוצאות – <b>לא משתנים</b></li>
        </ul>
      ),
      ok: 'איפוס אייקונים', tone: 'warn',
    });
    if (!ok) return;
    try {
      const r = await api('/api/players/reset-icons', { method: 'POST' });
      toast(`האייקונים אופסו (${r.changed})`);
      reload();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  // מחיקה מלאה: שני שלבי אישור, השני דורש להקליד "מחיקה"
  const deleteAll = async () => {
    const ok = await confirm({
      title: `למחוק את כל ${players.length} השחקנים במערכת, כולל אלה של הלקוחות?`,
      text: 'מתחילים מאפס – כמו מערכת חדשה. אי אפשר לבטל את זה.',
      body: (
        <ul>
          <li>כל השחקנים, הטלפונים והאייקונים <b>יימחקו</b></li>
          <li>כל התשובות, הניקוד והזוכים בפרקים – בכל המשחקים – <b>יימחקו</b></li>
          <li>המשחקים והשאלות עצמם <b>נשארים</b></li>
          <li>מי שיתקשר שוב – יירשם מחדש אוטומטית</li>
        </ul>
      ),
      ok: 'המשך', tone: 'danger',
    });
    if (!ok) return;
    let typed = '';
    const sure = await confirm({
      title: 'אישור אחרון',
      text: 'כדי למחוק את כל השחקנים, הקלידו את המילה: מחיקה',
      body: <input type="text" autoFocus aria-label="אישור" onChange={(e) => { typed = e.target.value; }} />,
      ok: 'מחיקת כל השחקנים', tone: 'danger',
    });
    if (!sure) return;
    if (typed.trim() !== 'מחיקה') { toast('לא נמחק דבר – המילה שהוקלדה אינה "מחיקה"', 'error'); return; }
    try {
      const r = await api('/api/players/delete-all', { method: 'POST', body: { confirm: 'DELETE_ALL' } });
      toast(`נמחקו ${r.deleted} שחקנים`);
      reload();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  // סטטיסטיקת ערבים (v3) – מוצגת רק אם השרת מחזיר אותה
  const winsOf = (p) => p.chapter_wins ?? p.wins;
  const hasWins = players.some((p) => winsOf(p) != null);
  const s = search.trim();
  const isNew = (p) => (oneGame ? p.waiting : !p.has_results);   // במשחק אחד: עוד לא התקשר. אחרת: עוד לא שיחק
  const shown = players.filter((p) => (!s || (p.name || '').includes(s) || (p.phone || '').includes(s)
    || (p.avatar_text || '').includes(s)) && (!status || isNew(p) === (status === 'new')));
  // פעולות מרוכזות חלות רק על מסומנים שמוצגים כרגע – לא על מי שהסינון הסתיר
  const selected = shown.filter((p) => sel.has(p.id));
  const selWaiting = oneGame ? selected.filter((p) => p.waiting) : [];
  const allSel = shown.length > 0 && selected.length === shown.length;
  const toggleSel = (id) => setSel((cur) => { const n = new Set(cur); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const toggleAll = () => setSel(allSel ? new Set() : new Set(shown.map((p) => p.id)));

  return (
    <>
      <div className="page-head">
        <div>
          <h1>שחקנים</h1>
          <p className="subtitle">
            {list ? `${players.length} שחקנים · ` : ''}מי שמתקשר בפעם הראשונה נרשם אוטומטית לפי מספר הטלפון, ואפשר לשנות כאן את שמו והאייקון שלו
          </p>
        </div>
        <div className="actions danger-zone">
          {/* פועלים על כל המערכת – לכן רק כשכל השחקנים מוצגים, ולא מתוך רשימה מסוננת */}
          {isAdmin && view === 'all' && players.length > 0 && (
            <>
              <button className="btn btn-outline" onClick={resetIcons} title="כל האייקונים חוזרים לשם השחקן על רקע צבעוני">↺ איפוס אייקונים</button>
              <button className="btn btn-danger" onClick={deleteAll} title="מחיקת כל השחקנים והתוצאות שלהם">🗑 מחיקת כל השחקנים</button>
            </>
          )}
          {shown.length > 0 && (
            <button className="btn btn-outline" onClick={() => autoIcons(shown, 'shown')} title="אייקון אקראי מהרשימה לכל שחקן שמוצג – בלי כפילויות באותו משחק">
              😀 בחירת אייקונים לכולם
            </button>
          )}
          {isAdmin && <button className="btn btn-outline" onClick={() => setEditing({})} title="רישום שחקן בלי לשייך אותו למשחק">+ רישום שחקן</button>}
          <button className="btn btn-primary" onClick={() => setAdding({})}>+ הוספת שחקנים למשחק (גם מאקסל)</button>
        </div>
      </div>

      <div className="card toolbar">
        {view && (isAdmin || played.length > 0) && (
          <select aria-label="אילו שחקנים להציג" value={view} onChange={(e) => show(e.target.value)}>
            <option value="mine">כל המשחקים שלי</option>
            {(played.length > 0 || oneGame) && (
              <optgroup label="לפי משחק">
                {games.filter((g) => countOf(g) > 0 || String(g.id) === view).map((g) => <option key={g.id} value={g.id}>{g.name} · {g.created_at?.slice(0, 10)} ({countOf(g)})</option>)}
              </optgroup>
            )}
            {isAdmin && (
              <optgroup label="ניהול">
                <option value="none">רשומים שאינם באף משחק</option>
                <option value="all">כל השחקנים במערכת (גם של הלקוחות)</option>
              </optgroup>
            )}
          </select>
        )}
        <select aria-label="סינון לפי מצב" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">כולם</option>
          <option value="new">{oneGame ? 'עוד לא התקשרו' : 'עוד לא שיחקו'}</option>
          <option value="old">{oneGame ? 'התקשרו' : 'שיחקו'}</option>
        </select>
        <input type="search" placeholder="חיפוש לפי שם, כינוי או טלפון…" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>

      {notice && (
        <div className="alert alert-error">
          <b>{notice.title}</b>
          <ul className="import-errors">{notice.lines.map((line, i) => <li key={i}>{line}</li>)}</ul>
          <button type="button" className="link-btn" onClick={() => setNotice(null)}>סגירה</button>
        </div>
      )}

      {selected.length > 0 && (
        <div className="bulk-bar" role="region" aria-label="פעולות על השחקנים המסומנים">
          <b>✓ {selected.length === 1 ? 'שחקן אחד מסומן' : `${selected.length} שחקנים מסומנים`}</b>
          <button type="button" className="btn btn-gold btn-sm" onClick={() => setAdding({ assign: selected })}>שיוך למשחק</button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => autoIcons(selected, 'selected')}>😀 בחירת אייקונים</button>
          {selWaiting.length > 0 && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => removeFromGame(selWaiting)} title="רק מי שעוד לא התקשר. השחקן נשאר רשום במערכת">
              הסרה מהמשחק ({selWaiting.length})
            </button>
          )}
          <button type="button" className="btn btn-danger btn-sm" onClick={() => removePlayers(selected)}>מחיקה</button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSel(new Set())}>ביטול הסימון</button>
        </div>
      )}

      <div className="card table-wrap">
        <table className="table">
          <thead><tr><th className="sel"><input type="checkbox" checked={allSel} onChange={toggleAll} title={allSel ? 'ביטול הסימון' : 'סימון כל המוצגים'} aria-label="סימון כל המוצגים" /></th><th /><th>שם</th><th>טלפון</th>{!oneGame && <th>משחקים</th>}{hasWins && <th>ניצחונות בפרקים</th>}<th>סך נקודות</th><th>נרשם</th><th /></tr></thead>
          <tbody>
            {shown.map((p) => (
              <tr key={p.id} className={sel.has(p.id) ? 'is-selected' : ''}>
                <td className="sel"><input type="checkbox" checked={sel.has(p.id)} onChange={() => toggleSel(p.id)} aria-label={`סימון ${p.name}`} /></td>
                <td className="avatar-cell">
                  <button type="button" className="avatar-btn" onClick={() => setEditing(p)} title="עריכת האייקון">
                    <Avatar avatar={avatarOf(p)} name={p.name} size={40} />
                  </button>
                </td>
                <td>
                  <div className="q-text">{p.name}</div>
                  {p.avatar_text && <div className="sub-note">כינוי: {p.avatar_text}</div>}
                  {p.waiting && <div className="sub-note">⏳ נרשם מראש, עוד לא התקשר</div>}
                </td>
                <td className="num" dir="ltr" style={{ textAlign: 'right' }}>{p.phone}</td>
                {!oneGame && <td className="num">{p.games_count}</td>}
                {hasWins && <td className="num">{winsOf(p) ? `🏆 ${winsOf(p)}` : '—'}</td>}
                <td className="num">{p.total_points == null ? '—' : Math.round(p.total_points).toLocaleString('he-IL')}</td>
                <td className="num">{p.created_at?.slice(0, 10)}</td>
                <td className="row-actions">
                  <button className="btn btn-outline btn-sm" onClick={() => setEditing(p)}>עריכה</button>
                  <button className="btn btn-danger btn-sm" onClick={() => removePlayers([p])}>מחיקה</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!list ? <div className="empty">טוען…</div> : shown.length === 0 && <div className="empty">אין שחקנים להצגה.</div>}
      </div>

      <PlayerForm
        player={editing} onClose={() => setEditing(null)}
        pointsGame={oneGame ? view : null}   // איפוס נקודות – רק כשמוצג משחק אחד (הנקודות נשמרות לכל משחק בנפרד)
        onChanged={reload}
        onSaved={(isNew, saved) => {
          toast(isNew ? 'השחקן נרשם · עכשיו אפשר להעלות תמונה' : 'הפרטים עודכנו');
          // שחקן חדש עוד לא באף משחק – עוברים לתצוגה שרואים אותו בה
          if (isNew && view !== 'all') show('none');
          reload();
          // אחרי רישום חדש משאירים את החלון פתוח כדי לאפשר העלאת תמונה
          if (isNew && saved?.id) setEditing(saved);
          else setEditing(null);
        }}
      />

      <GamePlayersDialog
        open={Boolean(adding)} assign={adding?.assign || null} onClose={() => setAdding(null)}
        games={adding?.assign ? openGames.filter((g) => String(g.id) !== view) : openGames} gameId={!adding?.assign && openGames.some((g) => String(g.id) === view) ? view : null}
        onDone={(gid) => {
          if (!adding?.assign) show(String(gid));   // שחקנים חדשים – רואים אותם מיד במשחק שנוספו אליו
          refresh();
        }}
      />
    </>
  );
}
