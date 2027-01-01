import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useGameState } from '../live.js';
import { isPreStage, phaseOf, primaryFor, resumeStep, secondaryFor } from '../admin/hostFlow.js';
import { fmt, isBoomKind, typeOf } from '../admin/heat.js';
import { screenUrl } from '../components/format.js';
import FilterBar, { FilterPick } from '../components/FilterBar.jsx';
import WaitBar, { WaitNote } from '../components/WaitBar.jsx';
import JoinCode from '../components/JoinCode.jsx';
import Loading from '../components/Loading.jsx';
import { useConfirm } from '../components/ConfirmDialog.jsx';
import { useToast } from '../components/Toast.jsx';
import GroupDisc from './GroupDisc.jsx';
import Ready from './Ready.jsx';
import './big.css';

const TIMED = ['open', 'est_open'];
const NO_TABLE = ['intro', 'show', 'options', 'est_show', 'open', 'closed', 'est_open', 'est_closed', 'poll_result', 'media', 'boom'];
const SAFE = ['idle', 'revealed', 'media_after', 'boom_end', 'chapter_end'];
const STAGE = {
  idle: 'מוכנה לפתיחה', media: 'המדיה על המסך', media_after: 'המדיה על המסך', intro: 'מסך הסבר', show: 'השאלה על המסך', options: 'התשובות על המסך', est_show: 'שאלת ההערכה על המסך',
  open: 'עונים עכשיו', closed: 'השאלה נסגרה', est_open: 'מעריכים עכשיו', est_closed: 'ההערכה נסגרה', poll_result: 'תוצאות הסקר על המסך',
  revealed: 'התשובה על המסך', boom: 'הנציגים משחקים', boom_end: 'הבום הוכרע', chapter_end: 'סוף הפרק',
};
const LABEL = { draft: 'פתיחת המשחק', lobby: 'התחלת פרק 1' };

function useClock(serverNow, on) {
  const fn = useRef(serverNow);
  fn.current = serverNow;
  const [now, setNow] = useState(() => serverNow());
  useEffect(() => {
    if (!on) return undefined;
    setNow(fn.current());
    const t = setInterval(() => setNow(fn.current()), 250);
    return () => clearInterval(t);
  }, [on]);
  return now;
}

// הפעלת משחק מורחב (המנהלת, או מוסד עם הרשאת הפעלה): הצעד הבא, מצב הקבוצות, והשחקנים. הכול בסיכום לפי קבוצות, כי יש כאן מאות שחקנים
export default function BigHost() {
  const { id } = useParams();
  const { isAdmin } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const { state, setState, error, reload, serverNow } = useGameState(`/api/games/${id}/host`, id);
  const [busy, setBusy] = useState(false);
  const keys = useRef(() => {});
  const ticking = Boolean(state && (TIMED.includes(state.stage) || isPreStage(state.stage)));
  const clock = useClock(serverNow, ticking);
  // לפני ההתחלה: מה עוד חסר. נטען מחדש כשמישהו מצטרף או עובר קבוצה
  const [prep, setPrep] = useState(null);
  const draft = state?.game.status === 'draft';
  const crowd = draft ? [...state.players, ...state.waiting].map((p) => p.squad || '-').sort().join() : '';
  useEffect(() => { if (draft) api(`/api/big/${id}`).then(setPrep).catch(() => null); }, [id, draft, crowd]);
  useEffect(() => {
    const on = (e) => keys.current(e);
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, []);

  if (error && !state) return <div className="card games-empty"><p>{error}</p><Link className="btn btn-outline" to={isAdmin ? '/admin/big' : '/games'}>{isAdmin ? 'למוסדות' : 'למשחקים שלי'}</Link></div>;
  if (!state) return <Loading />;
  const { game, stage, chapter, question: q, counts, paused } = state;
  const now = paused ? paused.at : clock;
  const phase = phaseOf(state);
  const live = game.status === 'live';
  const canEdit = isAdmin || state.can_edit;   // אחרי תאריך העריכה מוסד יכול רק להפעיל

  const act = async (action, body, ask) => {
    if (!action || busy) return;
    if (ask && !(await confirm({ ok: 'כן, להמשיך', tone: 'danger', ...ask }))) return;
    setBusy(true);
    try { setState(await api(`/api/games/${id}/${action}`, { method: 'POST', body })); } catch (e) { toast(e.message, 'error'); } finally { setBusy(false); }
  };
  const back = resumeStep(state);   // דף ההמתנה מוצג או שהמשחק מוקפא
  const primary = back || primaryFor(state, now);
  const secondary = back ? null : secondaryFor(state);
  const label = (!back && LABEL[phase]) || primary?.label;
  keys.current = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || document.querySelector('dialog[open]') || e.target.closest?.('input, select, textarea, button, a')) return;
    if ((e.key === ' ' || e.key === 'Enter') && primary?.action && !primary.disabled) { e.preventDefault(); act(primary.action, primary.body); }
  };

  const end = TIMED.includes(stage) && state.opened_at ? state.opened_at + state.time_limit_sec * 1000 : state.pre?.ends_at || null;
  const left = end ? Math.max(0, Math.ceil((end - now) / 1000)) : null;
  const boom = isBoomKind(q?.type);
  const where = chapter ? `${chapter.count > 1 ? `פרק ${chapter.number} · ` : ''}${boom ? (typeOf(q.type) === 'mines' ? 'שדה מוקשים' : 'שאלת בום') : `שאלה ${chapter.item_no ?? 1} מתוך ${chapter.items}`}` : '';
  const backAsk = { title: stage === 'idle' ? 'לחזור לשאלה הקודמת?' : 'להתחיל את השאלה מחדש?', text: 'התשובות והנקודות שלה יימחקו.' };
  const canBack = live && q && !(stage === 'idle' && (chapter?.item_no ?? 1) <= 1);
  const jump = (index) => {
    const it = state.outline.items.find((x) => x.index === index);
    const wipes = chapter && (index <= state.index || !SAFE.includes(stage));
    act('jump', { index }, wipes ? { title: `לעבור לשאלה ${it.no}?`, text: index <= state.index ? 'התשובות והנקודות שלה ושל כל השאלות שאחריה יימחקו.' : 'התשובות של השאלה הנוכחית יימחקו.' } : null);
  };

  return (
    <div className="big big-host">
      <div className="page-head">
        <div>
          <p className="crumbs">{canEdit ? <Link to={`/big/${id}`}>הכנת המשחק</Link> : <Link to="/games">משחקים</Link>} ‹</p>
          <h1>{game.name}</h1>
          <p className="subtitle">{game.join_code && <>קוד <JoinCode code={game.join_code} /></>}{state.yemotPhone && <> · טלפון <span dir="ltr">{state.yemotPhone}</span></>}</p>
        </div>
        <div className="actions"><a className="btn btn-outline" href={screenUrl(id, state.screen_key)} target="_blank" rel="noreferrer">מסך ההקרנה</a></div>
      </div>

      {draft && prep && <Ready game={prep} />}
      <section className="card bh-now">
        <div className="bh-what">
          <small>{phase === 'draft' ? 'עוד לא התחיל' : phase === 'ended' ? 'המשחק הסתיים' : phase === 'lobby' ? 'השחקנים מצטרפים' : `${where} · ${paused ? 'המשחק מוקפא' : STAGE[stage] || ''}`}</small>
          <h2>{phase === 'draft' ? 'השחקנים כבר יכולים להתקשר' : phase === 'lobby' ? 'מתחילים כשכולם בפנים' : phase === 'ended' ? (state.wait ? 'מסך הסיום על המסך' : 'הקבוצה המנצחת על המסך') : q?.text}</h2>
        </div>
        <dl>
          <div><dt>מחוברים</dt><dd>{counts.online}<small> מתוך {state.players.length + state.waiting.length}</small></dd></div>
          {q && !boom && live && stage !== 'idle' && <div><dt>ענו</dt><dd>{counts.answered}<small> מתוך {counts.active}</small></dd></div>}
          {left != null && <div className={left <= 5 ? 'is-late' : ''}><dt>נשארו</dt><dd>{left}<small> שניות</small></dd></div>}
        </dl>
        {primary && <button type="button" className="btn btn-primary btn-lg bh-go" disabled={busy || primary.disabled || !primary.action} onClick={() => act(primary.action, primary.body)}>{label}</button>}
        {state.wait && <p className="hint"><WaitNote wait={state.wait} /></p>}
        {!draft && !state.total && <p className="hint">עוד אין שאלות במשחק. {canEdit && <Link to={`/games/${id}/edit`}>לבחירת שאלות</Link>}</p>}
        {phase !== 'ended' && <WaitBar state={state} busy={busy} act={act} />}
        {live && (
          <div className="bh-more">
            {secondary && <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => act(secondary.action, undefined, secondary.confirm ? { title: `${secondary.label}?`, text: secondary.action === 'end' ? 'הקבוצה המנצחת תוצג על המסך.' : '' } : null)}>{secondary.label}</button>}
            {!back && <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => act('pause')}>הקפאה</button>}
            {!NO_TABLE.includes(stage) && chapter && <button type="button" className="btn btn-outline btn-sm" aria-pressed={state.showLeaderboard} disabled={busy} onClick={() => act('leaderboard', { show: !state.showLeaderboard })}>{state.showLeaderboard ? 'להוריד את הטבלה מהמסך' : 'טבלת הקבוצות על המסך'}</button>}
            {canBack && <button type="button" className="btn btn-outline btn-sm" disabled={busy || Boolean(back)} onClick={() => act('back', undefined, stage === 'idle' || counts.answered || boom ? backAsk : null)}>{stage === 'idle' ? 'לשאלה הקודמת' : 'השאלה מההתחלה'}</button>}
            {state.auto?.on && <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => act('auto', { on: false })}>עצירת הריצה האוטומטית</button>}
            <select value="" disabled={busy || Boolean(back)} aria-label="מעבר לשאלה" onChange={(e) => jump(Number(e.target.value))}>
              <option value="" disabled>מעבר לשאלה</option>
              {state.outline.items.map((x) => <option key={x.index} value={x.index}>{chapter?.count > 1 ? `פרק ${x.chapter}, ` : ''}{x.no}. {isBoomKind(x.type) ? 'בום: ' : ''}{x.text}</option>)}
            </select>
          </div>
        )}
      </section>

      <Groups state={state} />
      <People id={id} state={state} reload={reload} />

      {game.status !== 'draft' && (
        <div className="bh-end">
          {live && phase !== 'chapter_end' && <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => act('end', undefined, { title: 'לסיים את המשחק עכשיו?', text: 'הקבוצה שמובילה תוצג כמנצחת, והשיחות יסתיימו.', ok: 'סיום המשחק' })}>סיום המשחק</button>}
          <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => act('reset', undefined, { title: 'לאפס את המשחק?', text: 'התשובות והנקודות יימחקו, והמשחק יחזור להיות פתוח לעריכה. הקבוצות והשחקנים הרשומים נשארים. התוצאות עד עכשיו נשמרות ב"ריצות קודמות".', ok: 'איפוס' })}>איפוס המשחק</button>
        </div>
      )}
    </div>
  );
}

function Groups({ state }) {
  const list = [...state.squads.list].sort((a, b) => b.total - a.total || a.i - b.i);
  const answering = [...TIMED, 'closed', 'est_closed'].includes(state.stage);
  return (
    <section>
      <header className="games-head"><h2>הקבוצות</h2></header>
      <ul className="card bh-groups">
        {list.map((x) => (
          <li key={x.id} style={{ '--g': x.color }}>
            <GroupDisc group={{ ...x, position: x.logo }} size={44} />
            <span><b>{x.name}</b><small>{x.online} מחוברים{x.members !== x.online ? ` מתוך ${x.members}` : ''}</small></span>
            {answering && <em>{x.answered}/{x.present} ענו</em>}
            <strong>{fmt(x.total)}</strong>
          </li>
        ))}
      </ul>
    </section>
  );
}

const STATUS = [['on', 'מחוברים'], ['off', 'התנתקו'], ['wait', 'עוד לא התקשרו']];
const ONE = { on: 'על הקו', off: 'התנתק', wait: 'עוד לא התקשר' };
function People({ id, state, reload }) {
  const toast = useToast();
  const [text, setText] = useState('');
  const [by, setBy] = useState('');
  const [is, setIs] = useState('');
  const list = state.squads.list;
  const all = useMemo(() => [...state.players.map((p) => ({ ...p, is: p.online ? 'on' : 'off' })), ...state.waiting.map((p) => ({ ...p, is: 'wait' }))]
    .sort((a, b) => a.name.localeCompare(b.name, 'he', { numeric: true })), [state.players, state.waiting]);
  const needle = text.trim().toLowerCase();
  const digits = needle.replace(/[\s-]/g, '');
  const shown = all.filter((p) => (!by || (by === 'none' ? !p.squad : p.squad === by)) && (!is || p.is === is)
    && (!needle || p.name.toLowerCase().includes(needle) || (/^\d+$/.test(digits) && String(p.phone).includes(digits))));
  const move = async (p, key) => {
    try { await api(`/api/big/${id}/players/move`, { method: 'POST', body: { player_ids: [p.id], group_id: Number(key.slice(1)) } }); toast(`${p.name} עבר/ה לקבוצה החדשה`); reload(); } catch (e) { toast(e.message, 'error'); }
  };
  return (
    <section className="big-players">
      <header className="games-head"><h2>שחקנים<span className="games-n">{all.length}</span></h2></header>
      {all.length > 0 && (
        <>
          <FilterBar placeholder="חיפוש לפי שם או טלפון" value={text} onChange={setText} found={shown.length} on={Boolean(by || is)} onClear={() => { setBy(''); setIs(''); }}>
            <FilterPick name="קבוצה" all="כל הקבוצות" total={all.length} value={by} onChange={setBy}
              options={[...list.map((x) => ({ value: x.key, label: x.name, count: all.filter((p) => p.squad === x.key).length })), ...(all.some((p) => !p.squad) ? [{ value: 'none', label: 'בלי קבוצה', count: all.filter((p) => !p.squad).length }] : [])]} />
            <FilterPick name="מצב" all="כולם" total={all.length} value={is} onChange={setIs} options={STATUS.map(([value, l]) => ({ value, label: l, count: all.filter((p) => p.is === value).length }))} />
          </FilterBar>
          <div className="card big-list bh-people">
            <div className="big-row is-head"><span>שם</span><span>טלפון</span><span>קבוצה</span></div>
            <ul>
              {shown.map((p) => (
                <li key={p.id} className="big-row" style={{ '--g': list.find((x) => x.key === p.squad)?.color || 'transparent' }}>
                  <span className={`bh-name is-${p.is}`}><b>{p.name}</b><small>{ONE[p.is]}</small></span>
                  <span className="big-phone" dir="ltr">{String(p.phone).split('#')[0]}</span>
                  <span className="big-group"><i aria-hidden="true" />
                    <select value={p.squad || ''} disabled={state.game.status === 'ended'} aria-label={`הקבוצה של ${p.name}`} onChange={(e) => move(p, e.target.value)}>{!p.squad && <option value="">בלי קבוצה</option>}{list.map((x) => <option key={x.key} value={x.key}>{x.name}</option>)}</select>
                  </span>
                </li>
              ))}
            </ul>
            {!shown.length && <div className="empty">לא מצאנו שחקן כזה</div>}
          </div>
        </>
      )}
    </section>
  );
}
