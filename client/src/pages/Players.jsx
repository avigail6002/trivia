import FilterBar, { FilterPick } from '../components/FilterBar.jsx';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import SelectStrip from '../components/SelectStrip.jsx';
import { useToast } from '../components/Toast.jsx';
import { useConfirm } from '../components/ConfirmDialog.jsx';
import Avatar from '../components/Avatar.jsx';
import PlayerForm from '../components/PlayerForm.jsx';
import GamePlayersDialog from '../components/GamePlayersDialog.jsx';
import { useAutoIcons, useResetPoints } from '../components/playerBulk.jsx';
import { useAuth } from '../auth.jsx';
import MultiSelect, { ALL, isAll, multiMatch, multiParam, only, optionsOf } from '../components/MultiSelect.jsx';
import Loading from '../components/Loading.jsx';

const avatarOf = (p) => p.avatar || { url: null, text: p.avatar_text, color: p.avatar_color };

// אילו שחקנים מוצגים: 'mine' = כל המשחקים שלי, 'none' / 'all' = למנהלת בלבד, אחרת – מזהה משחק
const VIEW_URL = { mine: '/api/players', none: '/api/players?owner=none', all: '/api/players?owner=all' };

export default function Players() {
  const toast = useToast();
  const confirm = useConfirm();
  const { isAdmin } = useAuth();   // פעולות גורפות ורישום ידני – למנהלת בלבד
  const pickIcons = useAutoIcons();
  const zeroPoints = useResetPoints();
  const [games, setGames] = useState([]);       // המשחקים שלי
  const [scope, setScope] = useState(null);     // המשחקים שלי / ניהול (VIEW_URL). null – עד שנקבעה ברירת המחדל
  const [inGames, setInGames] = useState(ALL);  // בתוך "המשחקים שלי": כולם, רק משחקים מסוימים, או בלי מי שהיה בהם
  // כשמוצג משחק אחד בלבד – view הוא המזהה שלו, ואפשר לפעול עליו
  const view = scope === 'mine' && !inGames.not && inGames.list.length === 1 ? inGames.list[0] : scope;
  const [list, setList] = useState(null);       // null – בטעינה
  const players = list || [];
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState(null);
  const [sel, setSel] = useState(() => new Set());   // השחקנים המסומנים
  const [status, setStatus] = useState(ALL);         // סינון: 'new' = עוד לא שיחקו / התקשרו, 'old' = כן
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
      if (isAdmin && first) setInGames(only(String(first.id)));
      setScope('mine');
    }).catch((e) => { toast(e.message, 'error'); setScope('mine'); });
  }, [isAdmin, toast, loadGames]);

  const some = scope === 'mine' && view === 'mine' && !isAll(inGames) ? multiParam(inGames) : '';
  const run = useRef(0);   // תשובה של תצוגה קודמת נזרקת
  const reload = useCallback(async () => {
    if (!view) return;
    const n = ++run.current;
    try {
      const r = await api(some ? `/api/players?games=${encodeURIComponent(some)}` : VIEW_URL[view] || `/api/players?game=${view}`);
      if (n === run.current) setList(r);
    } catch (e) {
      if (n === run.current) toast(e.message, 'error');
    }
  }, [view, some, toast]);
  useEffect(() => { reload(); }, [reload]);
  const show = (v, picked = ALL) => { if (v === scope && v !== 'mine') return; setList(null); setSel(new Set()); setStatus(ALL); setNotice(null); setScope(v); setInGames(picked); };
  const oneGame = Boolean(view) && !VIEW_URL[view];
  // איפוס נקודות: במשחק המוצג, או בכל המשחקים (שלי / במערכת). לרשומים שאינם באף משחק אין נקודות
  const pointsScope = oneGame ? 'game' : view === 'mine' || view === 'all' ? view : null;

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
      toast(`${r.deleted === 1 ? 'השחקן נמחק' : `נמחקו ${r.deleted} שחקנים`}${isAdmin && r.deleted ? ' (בארכיון – אפשר לשחזר)' : ''}`, r.deleted ? 'ok' : 'error');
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

  // פעולות מרוכזות (components/playerBulk.jsx). scope: 'shown' – כל המוצגים ברשימה, 'selected' – המסומנים
  const whoOf = (scope) => (n) => (scope === 'selected' ? `${n} השחקנים המסומנים` : s || some || !isAll(status) ? `${n} השחקנים שמוצגים ברשימה` : `כל ${n} השחקנים`);
  const after = (out) => { if (out === false) return; setNotice(out); refresh(); };

  // אייקון אקראי מהרשימה לכל שחקן – פנוי בכל המשחקים שלו (ובמשחק המוצג). מי שיש לו תמונה – נשאר עם התמונה
  const autoIcons = async (chosen, scope) => after(await pickIcons(chosen, { who: whoOf(scope), gameId: oneGame ? view : null }));

  // איפוס הנקודות: במשחק המוצג, או בכל המשחקים של השחקנים (בתצוגת "כל המשחקים שלי" / "כל השחקנים במערכת").
  // התשובות, ההדחות והניצחונות בפרקים נשארים
  const resetPoints = async (chosen, scope) => after(await zeroPoints(chosen, {
    who: whoOf(scope), points: (p) => p.total_points,
    gameId: oneGame ? view : null, gameName: oneGame ? games.find((g) => String(g.id) === view)?.name : '', all: view === 'all',
  }));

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
      text: 'מתחילים מאפס – כמו מערכת חדשה. הכול נשמר בארכיון (ניהול ← ארכיון ← שחקנים): משם אפשר לשחזר, או למחוק לצמיתות.',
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
      toast(`נמחקו ${r.deleted} שחקנים – הם בארכיון`);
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
    || (p.avatar_text || '').includes(s)) && multiMatch(status, isNew(p) ? 'new' : 'old'));
  // פעולות מרוכזות חלות רק על מסומנים שמוצגים כרגע – לא על מי שהסינון הסתיר
  const selected = shown.filter((p) => sel.has(p.id));
  const selWaiting = oneGame ? selected.filter((p) => p.waiting) : [];
  const selPoints = selected.filter((p) => p.total_points > 0);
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
          {pointsScope && shown.some((p) => p.total_points > 0) && (
            <button
              className="btn btn-outline" onClick={() => resetPoints(shown, 'shown')}
              title={oneGame ? 'הניקוד של כל השחקנים שמוצגים חוזר ל-0 במשחק הזה. התשובות וההדחות נשארות' : 'הניקוד של כל השחקנים שמוצגים חוזר ל-0 בכל המשחקים שלהם. התשובות וההדחות נשארות'}
            >↺ איפוס נקודות לכולם</button>
          )}
          {isAdmin && <button className="btn btn-outline" onClick={() => setEditing({})} title="רישום שחקן בלי לשייך אותו למשחק">+ רישום שחקן</button>}
          <button className="btn btn-primary" onClick={() => setAdding({})}>+ הוספת שחקנים למשחק (גם מאקסל)</button>
        </div>
      </div>

      <FilterBar placeholder="חיפוש לפי שם, כינוי או טלפון" value={search} onChange={setSearch} found={list ? shown.length : undefined}
        on={!isAll(status) || (scope === 'mine' && !isAll(inGames)) || scope === 'none' || scope === 'all'} onClear={() => { setStatus(ALL); show('mine', ALL); }}>
        {scope && isAdmin && (
          <FilterPick name="אילו שחקנים" value={scope} onChange={(v) => show(v)} on={scope !== 'mine'} options={[
            { value: 'mine', label: 'מהמשחקים שלי' }, { value: 'none', label: 'רשומים שאינם באף משחק' }, { value: 'all', label: 'כל השחקנים במערכת (גם של הלקוחות)' }]} />
        )}
        {scope === 'mine' && (played.length > 0 || oneGame) && (
          <MultiSelect options={games.filter((g) => countOf(g) > 0 || inGames.list.includes(String(g.id))).map((g) => ({ value: String(g.id), label: `${g.name} · ${g.created_at?.slice(0, 10)} (${countOf(g)})` }))}
            value={inGames} onChange={(v) => show('mine', v)} all="כל המשחקים שלי" many="משחקים" />
        )}
        <MultiSelect options={optionsOf({ new: oneGame ? 'עוד לא התקשרו' : 'עוד לא שיחקו', old: oneGame ? 'התקשרו' : 'שיחקו' })} value={status} onChange={setStatus} all="כל השחקנים" many="שחקנים" name={oneGame ? 'מי התקשר' : 'מי שיחק'} pair />
      </FilterBar>

      {notice && (
        <div className="alert alert-error">
          <b>{notice.title}</b>
          <ul className="import-errors">{notice.lines.map((line, i) => <li key={i}>{line}</li>)}</ul>
          <button type="button" className="link-btn" onClick={() => setNotice(null)}>סגירה</button>
        </div>
      )}

      <div className="card table-card">
        <SelectStrip
          count={selected.length} label={selected.length === 1 ? 'שחקן אחד מסומן' : `${selected.length} שחקנים מסומנים`} onClear={() => setSel(new Set())}
          idle={!list ? '\u00a0' : shown.length === 1 ? 'שחקן אחד' : `${shown.length} שחקנים`} hint={shown.length ? 'סימון שחקנים מאפשר לשייך, לאפס או למחוק כמה יחד' : ''}
        >
          <button type="button" className="btn btn-gold btn-sm" onClick={() => setAdding({ assign: selected })}>שיוך למשחק</button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => autoIcons(selected, 'selected')}>😀 בחירת אייקונים</button>
          {/* תמיד מוצג; לא פעיל כשלמסומנים אין נקודות (או ברשומים שאינם באף משחק) */}
          <button
            type="button" className="btn btn-ghost btn-sm" disabled={!pointsScope || !selPoints.length} onClick={() => resetPoints(selected, 'selected')}
            title={!pointsScope ? 'השחקנים האלה לא נמצאים באף משחק – אין להם נקודות'
              : !selPoints.length ? 'לשחקנים המסומנים אין נקודות'
                : oneGame ? 'הניקוד במשחק הזה חוזר ל-0. התשובות וההדחות נשארות' : 'הניקוד בכל המשחקים שלהם חוזר ל-0. התשובות וההדחות נשארות'}
          >↺ איפוס נקודות{selPoints.length > 0 && ` (${selPoints.length})`}</button>
          {selWaiting.length > 0 && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => removeFromGame(selWaiting)} title="רק מי שעוד לא התקשר. השחקן נשאר רשום במערכת">
              הסרה מהמשחק ({selWaiting.length})
            </button>
          )}
          <button type="button" className="btn btn-danger btn-sm" onClick={() => removePlayers(selected)}>מחיקה</button>
        </SelectStrip>
      <div className={`table-wrap ${shown.length ? '' : 'is-none'}`}>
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
        {!list ? <Loading /> : shown.length === 0 && <div className="empty">אין שחקנים להצגה.</div>}
      </div>
      </div>

      <PlayerForm
        player={editing} onClose={() => setEditing(null)}
        pointsGame={oneGame ? view : null}   // איפוס נקודות במשחק המוצג, ובלי משחק אחד – בכל המשחקים של השחקן
        pointsScope={oneGame ? null : pointsScope}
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
