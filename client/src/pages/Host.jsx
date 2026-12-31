import { Fold } from '../components/motion.jsx';
import SearchField from '../components/SearchField.jsx';
import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useParams, useNavigate } from 'react-router';
import { useAuth } from '../auth.jsx';
import { api } from '../api.js';
import { useToast } from '../components/Toast.jsx';
import { useConfirm } from '../components/ConfirmDialog.jsx';
import Avatar from '../components/Avatar.jsx';
import PlayerForm from '../components/PlayerForm.jsx';
import GamePlayersDialog from '../components/GamePlayersDialog.jsx';
import { useAutoIcons, useResetPoints } from '../components/playerBulk.jsx';
import { HeatChip, TypeBadge } from '../components/HeatChip.jsx';
import { useGameState } from '../live.js';
import {
  MINES_TURNS, MODES, QTYPES, STATUS, TEAM, TEAM_KEYS, TEAM_MODES, TEAM_WHO, TEAM_WORD_COLOR, bandOfAcc, elimQuota, fmt, fmtNum,
  isBoomKind, isTeamKind, teamBandWord, typeOf, withFinal,
} from '../admin/heat.js';
import PlayerIcon from '../components/PlayerIcon.jsx';
import ICONS from '../../../shared/icons.json';
import { visibleIconsFor } from '../screen/iconSet.js';
import { optLabel } from '../admin/optLabel.js';
import { phaseOf, primaryFor, secondaryFor, resumeStep } from '../admin/hostFlow.js';
import WaitBar, { WaitNote } from '../components/WaitBar.jsx';
import { sinceText } from '../screen/OnlinePanel.jsx';
import { PLAN_LABEL, screenUrl } from '../components/format.js';
import { useUnlock } from '../components/Unlock.jsx';
import JoinCode from '../components/JoinCode.jsx';
import Loading from '../components/Loading.jsx';

const DRAW_LABEL = { all: 'מכל השחקנים', top: 'מהמובילים בערב', chapter_top: 'מהמובילים בפרק', list: 'מרשימת שמות' };
const MEDIA_MODE_LABEL = { before: 'לפני השאלה', with: 'יחד עם השאלה', after: 'אחרי השאלה' };

// לוח המנחה – v3 (docs/SPEC-v3.md §14.2, §14.4)

const TIMED = ['open', 'est_open'];
const PRE = ['intro', 'teams', 'show', 'options', 'est_show'];   // שלבי הכנה לפני המענה (טיימר לפי state.pre). teams – מסך הקבוצות
const SCORING = ['open', 'closed', 'est_show', 'est_open', 'est_closed', 'poll_result', 'boom', 'team'];   // הניקוד עוד מחושב – אין איפוס נקודות (game.resetPoints)
// שלבים שבהם מסך ההקרנה לא מציג את טבלת המובילים גם כשהיא מופעלת (screen/ScreenStage.jsx – NO_BOARD ומסכי מדיה / תוצאות סקר)
const BOARD_HIDDEN = ['intro', 'teams', 'show', 'options', 'est_show', 'open', 'est_open', 'boom', 'team', 'poll_result', 'media', 'media_after'];
// מעבר לשאלה אחרת מהשלבים האלה לא מוחק כלום מהשאלה הנוכחית (services/game.js – DONE_STAGES)
const JUMP_SAFE = ['idle', 'revealed', 'media_after', 'boom_end', 'team_end', 'chapter_end'];

const STAGE_LABEL = {
  idle: 'מוכנה לפתיחה',
  open: 'פתוחה למענה',
  closed: 'נסגרה',
  est_open: 'שלב ההערכה פתוח',
  est_closed: 'שלב ההערכה נסגר',
  revealed: 'נחשפה · ההדחה בוצעה',
  boom: 'הבום רץ 💥',
  chapter_end: 'הפרק הסתיים',
  poll_result: 'תוצאות הסקר על המסך',
  boom_end: 'הבום הוכרע · הפרק ממשיך',
  intro: 'מסך הסבר',
  show: 'השאלה מוצגת',
  options: 'האפשרויות מוצגות',
  est_show: 'שאלת ההערכה מוצגת',
  media: 'מדיה לפני השאלה 🖼',
  media_after: 'מדיה אחרי השאלה 🖼',
  teams: 'מסך הקבוצות מוצג 🔥❄',
  team: 'הסבב רץ 🔥❄',
  team_end: 'התוצאה מוצגת · הבא',
};
const POLL_STAGE_LABEL = { open: 'ההצבעה פתוחה', closed: 'ההצבעה נסגרה' };
const MINES_STAGE_LABEL = { boom: 'שדה המוקשים רץ 💣', boom_end: 'שדה המוקשים הסתיים · הפרק ממשיך' };

const PLAYER_STATUS = {
  active: { icon: '🟢', label: 'במשחק' },
  eliminated: { icon: '❄', label: 'הודח' },
  gallery: { icon: '🪑', label: 'ביציע' },
  spectator: { icon: '👀', label: 'צופה' },
};

const TREND = { warmer: { t: 'התחמם', i: '▲', c: 'warmer' }, colder: { t: 'התקרר', i: '▼', c: 'colder' }, same: { t: 'אותו דבר', i: '＝', c: 'same' } };

const secs = (ms) => (ms == null ? '—' : `${(ms / 1000).toFixed(1)}״`);
const isTyping = (el) => el && (['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName) || el.isContentEditable);

// חיצים: מעבר בין כל הכפתורים/הקישורים בלוח (סדר קריאה מימין לשמאל)
function moveFocus(dir) {
  const root = document.querySelector('.host');
  if (!root) return;
  const els = [...root.querySelectorAll('button:not(:disabled):not(.hp-edit):not(.pick-for):not(.tp-skip), a[href], [tabindex="0"]')]   // בלי כפתורי העריכה של השחקנים ובלי שחקני לוח הקבוצות
    .filter((el) => el.offsetParent !== null);
  if (!els.length) return;
  const i = els.indexOf(document.activeElement);
  const n = i < 0 ? (dir > 0 ? 0 : els.length - 1) : (i + dir + els.length) % els.length;
  els[n].focus();
  els[n].scrollIntoView({ block: 'nearest' });
}

// שעון לפי שעון השרת
function useNow(serverNow, active) {
  const fn = useRef(serverNow);
  fn.current = serverNow;
  const [now, setNow] = useState(() => serverNow());
  useEffect(() => {
    if (!active) return undefined;
    setNow(fn.current());
    const t = setInterval(() => setNow(fn.current()), 200);
    return () => clearInterval(t);
  }, [active]);
  return now;
}

export default function Host() {
  const { id } = useParams();
  const toast = useToast();
  const confirm = useConfirm();
  const { isAdmin } = useAuth();
  const showPhoneSim = import.meta.env.DEV || isAdmin; // הסימולטור בייצור – למנהלת בלבד
  const { state, setState, error, reload, serverNow } = useGameState(`/api/games/${id}/host`, id);
  const [busy, setBusy] = useState(false);
  const [board, setBoard] = useState(null); // null = אוטומטי, 'chapter' | 'evening'
  const [help, setHelp] = useState(false);
  const [editing, setEditing] = useState(null); // השחקן שעורכים (null = החלון סגור)
  const [adding, setAdding] = useState(false); // חלון הוספת שחקנים מראש
  const [pq, setPq] = useState('');           // חיפוש ברשימת השחקנים
  const [picking, setPicking] = useState(false);       // בחירה מרובה ברשימת השחקנים
  const [sel, setSel] = useState(() => new Set());     // השחקנים שנבחרו
  const [hpNotice, setHpNotice] = useState(null);      // מה שלא הצליח בפעולה על הנבחרים
  const pickIcons = useAutoIcons();
  const zeroPoints = useResetPoints();
  const unlock = useUnlock();
  const busyRef = useRef(false);
  const keyHandler = useRef(() => {});
  const ticking = Boolean(state && (TIMED.includes(state.stage) || PRE.includes(state.stage) || state.stage === 'boom' || state.stage === 'team' || state.auto?.next_at));
  const liveNow = useNow(serverNow, ticking);
  const now = state?.paused ? state.paused.at : liveNow;   // מוקפא: כל השעונים עומדים

  const navigate = useNavigate();
  // שליחת הפעולה לשרת. אין זכאות (402) – חלון הקופון / התשלום, ואחרי מימוש ההפעלה ממשיכה מעצמה
  const run = async (action, body) => {
    if (busyRef.current) return;
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    busyRef.current = true;
    setBusy(true);
    try {
      const res = await api(`/api/games/${id}/${action}`, { method: 'POST', body });
      if (res && res.game) setState(res);
      else reload();
    } catch (err) {
      if (err.status === 402 || err.data?.need_purchase) unlock({ onUnlocked: () => run('start') });
      else if (err.data?.unfinished) { busyRef.current = false; await fillFirst(err.data.unfinished); }
      else toast(err.message, 'error');
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  // שאלות אישיות שעוד לא הושלמה בהן תשובה: משלימים, או מתחילים בלעדיהן
  const fillFirst = async (list) => {
    const many = list.length > 1;
    const pick = await confirm({
      title: many ? `${list.length} שאלות מחכות לתשובה שלכם` : 'שאלה אחת מחכה לתשובה שלכם', tone: 'info',
      text: many ? 'אלה שאלות אישיות, ורק אתם יודעים את התשובות.' : 'זו שאלה אישית, ורק אתם יודעים את התשובה.',
      body: <ul>{list.map((q) => <li key={q.id}>{q.text}</li>)}</ul>,
      ok: many ? 'השלמת התשובות' : 'השלמת התשובה', extra: { label: many ? 'להתחיל בלעדיהן' : 'להתחיל בלעדיה', value: 'drop' }, cancel: 'ביטול',
    });
    if (pick === 'drop') {
      try { await api(`/api/games/${id}/drop-unfinished`, { method: 'POST' }); } catch (err) { toast(err.message, 'error'); return; }
      await run('start');
    } else if (pick) navigate(`/games/${id}/edit`);
  };

  const act = async (action, body, confirmText) => {
    if (!action || busyRef.current) return;
    // לובי נעול: לא פונים לשרת – ישר לחלון הקופון / התשלום
    if (action === 'start' && state?.locked) { unlock({ onUnlocked: () => run('start') }); return; }
    if (confirmText && !(await confirm({ title: 'לאשר את הפעולה?', text: confirmText, ok: 'כן, להמשיך', tone: /איפוס|יימחקו|לסיים/.test(confirmText) ? 'danger' : 'warn' }))) return;
    await run(action, body);
  };

  // איפוס הנקודות של כל השחקנים: המשחק ממשיך מאותו מקום (לא כמו "התחלה מחדש")
  const resetAllPoints = async (e) => {
    e.currentTarget.blur();
    if (busyRef.current) return;
    const ok = await confirm({
      title: 'לאפס את הנקודות של כל השחקנים?',
      text: `הניקוד של כל השחקנים במשחק – בפרק ובטבלת הערב – יחזור ל-0, כולל בונוסי הבום${state?.teams ? ' ונקודות הקבוצות (הסבבים שהקבוצות ניצחו נשארים)' : ''}. התשובות, ההדחות והניצחונות בפרקים נשארים, והמשחק ממשיך מאותו מקום. אי אפשר לבטל.`,
      ok: 'איפוס נקודות', tone: 'danger',
    });
    if (!ok) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const r = await api(`/api/games/${id}/players/reset-points`, { method: 'POST', body: {} });
      toast(r.reset ? `הנקודות אופסו (${r.reset} שחקנים)` : r.teams ? 'נקודות הקבוצות אופסו' : 'לא היו נקודות לאפס');
      reload();
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const primary = state ? primaryFor(state, now) : null;
  const toggleBoard = () => act('leaderboard', { show: !state.showLeaderboard });
  const pickAllowed = state && ['draft', 'live'].includes(state.game.status) && !TIMED.includes(state.stage) && !PRE.includes(state.stage) && state.stage !== 'boom' && state.stage !== 'team';
  const togglePick = () => act('avatars', { show: !state.avatarPick });
  const back = resumeStep(state);   // דף ההמתנה מוצג או שהמשחק מוקפא
  const togglePause = () => (back ? act(back.action, back.body) : act('pause'));
  const toggleWait = () => act('wait', { show: !state.wait });
  const toggleAuto = () => act('auto', { on: !state.auto?.on });
  const isPaused = Boolean(back);

  // ניווט במקלדת: חיצים עוברים בין הכפתורים, Enter לוחץ; קיצורים לפי מיקום המקש (עובד גם במקלדת עברית)
  keyHandler.current = (e) => {
    if (!state || e.ctrlKey || e.metaKey || e.altKey) return;
    if (isTyping(e.target)) return;
    if (document.querySelector('dialog[open]')) return;
    const onButton = e.target instanceof HTMLElement && e.target.closest('button, a, summary');
    if (help) {
      if (e.key === 'Escape' || e.code === 'KeyH' || e.code === 'Slash') { e.preventDefault(); setHelp(false); }
      return;
    }
    if (e.key.startsWith('Arrow')) {
      e.preventDefault();
      moveFocus(e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? 1 : -1);
      return;
    }
    if (e.repeat) return;
    const sec = secondaryFor(state);
    switch (e.key === ' ' || e.key === 'Enter' ? 'primary' : e.code) {
      case 'primary':
        if (onButton) return; // Enter/רווח על כפתור מסומן – לוחץ עליו
        e.preventDefault();
        if (isPaused) { togglePause(); break; }
        if (primary && primary.action && !primary.disabled) act(primary.action, undefined, primary.confirm);
        break;
      case 'KeyF':
        if (state.game.status !== 'live') return;
        e.preventDefault(); togglePause(); break;
      case 'KeyW':
        if (state.game.status === 'ended') return;
        e.preventDefault(); toggleWait(); break;
      case 'KeyV':
        if (!state.question?.can_replay || isPaused) return;
        e.preventDefault(); act('replay_options'); break;
      case 'KeyR':
        if (state.game.status !== 'live') return;
        e.preventDefault(); toggleAuto(); break;
      case 'KeyL':
        if (state.game.status !== 'live') return;
        e.preventDefault(); toggleBoard(); break;
      case 'KeyA':
        if (!pickAllowed) return;
        e.preventDefault(); togglePick(); break;
      case 'KeyS':
        if (!sec) return;
        e.preventDefault(); act(sec.action, undefined, sec.confirm); break;
      case 'KeyT':
        e.preventDefault(); setBoard((b) => ((b || 'chapter') === 'chapter' ? 'evening' : 'chapter')); break;
      case 'KeyO':
        e.preventDefault(); setBoard((b) => (b === 'online' ? null : 'online')); break;
      case 'KeyP':
        e.preventDefault(); window.open(screenUrl(id, state.screen_key), '_blank', 'noreferrer'); break;
      case 'KeyH': case 'Slash': case 'F1':
        e.preventDefault(); setHelp(true); break;
      case 'Escape':
        if (document.activeElement instanceof HTMLElement && document.activeElement !== document.body) { document.activeElement.blur(); break; }
        if (state.avatarPick) act('avatars', { show: false });
        else if (state.showLeaderboard) act('leaderboard', { show: false });
        break;
      default:
    }
  };
  useEffect(() => {
    const h = (e) => keyHandler.current(e);
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);

  if (error && !state) return <div className="alert alert-error">{error}</div>;
  if (!state) return <Loading />;
  if (state.squads) return <Navigate to={`/big/${id}/play`} replace />;   // משחק מורחב: עמוד הפעלה משלו

  const { game, question: q, chapter, counts = {}, players = [], responses = [], waiting = [] } = state;   // waiting – רשומים מראש שעוד לא התקשרו
  const phase = phaseOf(state);
  const secondary = secondaryFor(state);
  const qType = typeOf(q?.type);
  const stageText = ((qType === 'poll' && POLL_STAGE_LABEL[state.stage]) || (qType === 'mines' && MINES_STAGE_LABEL[state.stage]) || STAGE_LABEL[state.stage] || '')
    + (state.all_answered ? ' · כולם ענו ✓' : '');
  const timed = TIMED.includes(state.stage) && state.opened_at && state.time_limit_sec;
  const inPre = PRE.includes(state.stage) && state.pre;
  const preTimed = Boolean(inPre && state.pre.ends_at && state.pre.sec);
  // סבב קבוצתי: הזמן שנותר עד סוף הסבב (גם אחרי הארכה)
  const tm = state.team;
  const teamTimed = Boolean(state.stage === 'team' && tm?.end_at);
  const teamTotal = teamTimed ? Math.max(1, tm.start_at ? (tm.end_at - tm.start_at) / 1000 : tm.sec || 90) : 0;
  const left = timed
    ? Math.max(0, Math.ceil((state.opened_at + state.time_limit_sec * 1000 - now) / 1000))
    : preTimed ? Math.max(0, Math.ceil((state.pre.ends_at - now) / 1000))
      : teamTimed ? Math.max(0, Math.ceil((tm.end_at - now) / 1000)) : 0;
  const ringTotal = timed ? state.time_limit_sec : preTimed ? state.pre.sec : teamTotal;
  const isTeamQ = isTeamKind(qType);
  // לוח הקבוצות: שחקנים שנרשמו מראש – עם הקבוצה שלהם (state.teams.waiting)
  const waitTeam = new Map((state.teams?.waiting || []).map((w) => [w.id, w.team ?? null]));
  const waitingT = state.teams ? waiting.map((p) => ({ ...p, team: waitTeam.has(p.id) ? waitTeam.get(p.id) : p.team ?? null })) : waiting;
  const byId = Object.fromEntries(players.map((p) => [p.id, p]));
  // יעד הפרק: לפי שאלת הבום שסוגרת אותו (null – פרק בלי בום, אין הדחות)
  const finalists = state.chapter ? state.chapter.finalists ?? null : game.settings?.finalists ?? 2;
  const boardMode = board || (['chapter_end', 'ended', 'lobby', 'draft'].includes(phase) ? 'evening' : 'chapter');

  const respondKind = ['est_open', 'est_closed', 'poll_result'].includes(state.stage) ? 'estimate' : qType === 'poll' ? 'vote' : null;
  const responded = new Set(responses
    .filter((r) => (respondKind ? r.kind === respondKind : r.kind === 'answer' || r.kind === 'gallery'))
    .map((r) => r.player_id));
  const respondedLabel = respondKind === 'estimate' ? 'העריכו' : respondKind === 'vote' ? 'הצביעו' : 'ענו';
  const scoringNow = game.status === 'live' && SCORING.includes(state.stage);
  const hasPoints = players.some((p) => p.evening_score) || Boolean(state.teams?.points?.fire || state.teams?.points?.ice);
  const match = playerMatcher(pq);
  const live = game.status === 'live';

  // בחירה מרובה בפאנל השחקנים: איפוס נקודות, בחירת אייקונים והסרת רשומים מראש – בלי לעבור לדף השחקנים.
  // הפעולות חלות על כל מי שנבחר (גם אם החיפוש מסתיר אותו עכשיו). "בחירת הכל" – מי שמוצג בחיפוש
  const everyone = [...players, ...waiting];
  const picked = everyone.filter((p) => sel.has(p.id));
  const pickedPoints = picked.filter((p) => p.evening_score > 0);
  const pickedWaiting = waiting.filter((p) => sel.has(p.id));
  const visible = match ? everyone.filter(match) : everyone;
  const allPicked = visible.length > 0 && visible.every((p) => sel.has(p.id));
  const togglePicked = (pid) => setSel((cur) => { const n = new Set(cur); if (n.has(pid)) n.delete(pid); else n.add(pid); return n; });
  const toggleAllPicked = () => setSel((cur) => {
    const n = new Set(cur);
    for (const p of visible) if (allPicked) n.delete(p.id); else n.add(p.id);
    return n;
  });
  const stopPicking = () => { setPicking(false); setSel(new Set()); setHpNotice(null); };
  const pick = picking ? { sel, toggle: togglePicked } : null;
  const pickedWho = (n) => `${n} השחקנים שנבחרו`;
  const afterBulk = (out) => { if (out === false) return; setHpNotice(out); setSel(new Set()); reload(); };
  const bulkReset = async (e) => {
    e.currentTarget.blur();
    afterBulk(await zeroPoints(picked, { who: pickedWho, points: (p) => p.evening_score, gameId: id, gameName: game.name }));
  };
  const bulkIcons = async (e) => {
    e.currentTarget.blur();
    afterBulk(await pickIcons(picked, { who: pickedWho, gameId: id }));
  };
  const bulkRemove = async (e) => {
    e.currentTarget.blur();
    try {
      const r = await api(`/api/games/${id}/players/remove`, { method: 'POST', body: { player_ids: pickedWaiting.map((p) => p.id) } });
      toast(r.removed === 1 ? 'שחקן אחד הוסר מהמשחק' : `הוסרו מהמשחק: ${r.removed}`);
      afterBulk(null);
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  // חזרה אחורה: התשובות לשאלה נמחקות ומי שהודח בעקבותיה חוזר
  const idleNow = !state.stage || state.stage === 'idle';
  const canBack = live && Boolean(chapter && q) && !(idleNow && (chapter.item_no ?? 1) <= 1);
  const goBack = () => act('back', undefined, idleNow
    ? 'לחזור לשאלה הקודמת? התשובות שלה יימחקו, ומי שהודח בעקבותיה יחזור למשחק.'
    : 'להחזיר את השאלה הנוכחית להתחלה? התשובות שלה יימחקו, ומי שהודח בעקבותיה יחזור למשחק.');

  // טבלת המובילים: מסך ההקרנה מציג אותה רק בין שאלות ובסוף פרק (לא בזמן מענה, בום או לובי)
  const boardOnScreen = phase === 'chapter_end' || (['ready', 'question'].includes(phase) && !BOARD_HIDDEN.includes(state.stage));
  const boardLater = phase === 'lobby' ? 'תוצג מפרק 1' : phase === 'boom' ? 'תוצג אחרי הבום' : phase === 'team' ? 'תוצג אחרי הסבב' : 'תוצג אחרי המענה';

  // מעבר לשאלה: כל פריטי המשחק (state.outline), מקובצים לפי פרק
  const outline = state.outline?.items || [];
  const titles = state.outline?.titles || {};
  const outlineGroups = [];
  for (const it of outline) {
    const last = outlineGroups[outlineGroups.length - 1];
    if (last && last.chapter === it.chapter) last.items.push(it);
    else outlineGroups.push({ chapter: it.chapter, items: [it] });
  }
  const nextItem = outline.find((it) => it.index === (state.index ?? -1) + 1) || null;
  const itemWhere = (it) => `${chapter && it.chapter === chapter.number ? '' : `פרק ${it.chapter} · `}${it.type === 'boom' ? 'שאלת בום' : it.type === 'mines' ? 'שדה מוקשים' : isTeamKind(it.type) ? `שאלה קבוצתית (${it.no})` : `שאלה ${it.no}`}`;
  // מיקומי השאלות הקבוצתיות בפרק הנוכחי (לנקודות ההתקדמות)
  const teamNos = chapter ? outline.filter((it) => it.chapter === chapter.number && isTeamKind(it.type)).map((it) => it.no) : [];
  // אישור רק כשמשהו הולך לאיבוד: תשובות שנמחקות או פרק שנסגר
  const jumpTo = (it) => {
    if (!it) return;
    const backward = Boolean(chapter) && it.index <= state.index;
    const otherChapter = !chapter || it.chapter !== chapter.number;
    const inProgress = Boolean(chapter && q) && !JUMP_SAFE.includes(state.stage);
    const notes = [];
    if (backward) notes.push('התשובות של השאלה הזו ושל כל מה שאחריה יימחקו, ומי שהודח בהן יחזור למשחק.');
    else {
      if (inProgress) notes.push('השאלה הנוכחית באמצע – התשובות שלה יימחקו.');
      if (otherChapter && chapter && chapter.status === 'live' && state.stage !== 'chapter_end') notes.push(`פרק ${chapter.number} ייסגר בלי מנצח, ופרק ${it.chapter} ייפתח עם כל השחקנים.`);
    }
    act('jump', { index: it.index }, notes.length ? `לעבור ל${itemWhere(it)}? ${notes.join(' ')} השאלה תהיה מוכנה לפתיחה.` : undefined);
  };

  const autoMsg = !live || !state.auto?.on || isPaused ? null
    : state.auto.hold ? <>▶▶ ממתין לך: {state.auto.hold}</>
    : state.auto.next_at ? <>▶▶ הבא: <b>{state.auto.label}</b> בעוד {Math.max(0, Math.ceil((state.auto.next_at - now) / 1000))} שנ׳</>
    : '▶▶ רץ לבד…';

  return (
    <div className="host">
      <div className="host-head">
        <div className="host-title">
          <Link to="/games" className="crumbs">משחקים ‹</Link>
          <h1>{game.name}</h1>
          <div className="host-meta">
            <span>קוד <JoinCode code={game.join_code} /></span>
            {state.yemotPhone && <span dir="ltr">☎ {state.yemotPhone}</span>}
            <span className={`badge status-${game.status}`}>{STATUS[game.status]}</span>
            <span className="badge">{game.settings?.eliminated_mode === 'out' ? '🚪 מודחים יוצאים' : '🪑 מודחים ליציע'}</span>
            {state.plan && (
              <span className="badge plan-badge" title="החבילה שנקבעה למשחק בפתיחת הלובי">
                {PLAN_LABEL[state.plan] || state.plan}{state.max_players ? ` · עד ${state.max_players} משתתפים` : ''}
              </span>
            )}
          </div>
        </div>
        <div className="actions">
          <a className="btn btn-gold btn-sm" href={screenUrl(id, state.screen_key)} target="_blank" rel="noreferrer">🖥 פתיחת מסך ההקרנה ↗</a>
          {showPhoneSim && game.join_code && <a className="btn btn-ghost btn-sm" href={`/dev/phone?code=${game.join_code}&g=${id}`} target="_blank" rel="noreferrer">סימולטור טלפון ↗</a>}
          <Link className="btn btn-ghost btn-sm" to={`/games/${id}/edit`}>עריכת המשחק</Link>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setHelp(true)}>⌨ מקלדת <kbd>H</kbd></button>
          <Link className="btn btn-ghost btn-sm" to="/guide" target="_blank">מדריך ?</Link>
        </div>
      </div>

      <div className="host-grid">
        <section className="host-main">
          {/* ---------- לוח השליטה: תמיד למעלה, וכל כפתור במקום קבוע (מושבת כשאינו זמין, לא נעלם) ---------- */}
          <div className={`card host-controls ${isPaused ? 'is-paused' : ''}`}>
            <div className="hc-status">
              {chapter && live ? (
                <>
                  <span className="hs-pos">
                    <small>פרק {chapter.number}{chapter.count ? ` מתוך ${chapter.count}` : ''}{chapter.title ? ` · ${chapter.title}` : ''}</small>
                    <b>{qType === 'boom' ? 'שאלת בום' : qType === 'mines' ? 'שדה מוקשים' : isTeamQ ? 'שאלה קבוצתית' : `שאלה ${chapter.item_no || '—'}`}<span> / {chapter.items}</span></b>
                  </span>
                  {q && <TypeBadge type={q.type} />}
                  {stageText && <span className={`badge stage-badge stage-${state.stage}`}>{stageText}</span>}
                </>
              ) : (
                <span className="hs-pos">
                  <small>{STATUS[game.status]}</small>
                  <b>{phase === 'draft' ? 'המשחק עוד לא התחיל' : phase === 'lobby' ? `לובי · ${counts.players ?? players.length} שחקנים בפנים` : 'הערב הסתיים'}</b>
                </span>
              )}
            </div>

            <div className="hc-main">
              {isPaused ? (
                <button type="button" className="btn btn-primary btn-xl" disabled={busy} onClick={togglePause}>
                  <span className="ab-icon">▶</span> {back.label} <kbd>רווח</kbd>
                </button>
              ) : primary ? (
                <button
                  type="button"
                  className={`btn btn-primary btn-xl action-${primary.action || 'none'} ${primary.cls || ''}`}
                  disabled={busy || primary.disabled}
                  onClick={() => act(primary.action, undefined, primary.confirm)}
                >
                  <span className="ab-icon">{primary.icon}</span> {primary.label}
                  {primary.action && <kbd>רווח</kbd>}
                </button>
              ) : <span className="hc-none">{game.status === 'ended' ? '🏆 הערב הסתיים' : 'אין פעולה ממתינה'}</span>}
              {q?.can_replay && !isPaused && (
                <button type="button" className="btn btn-outline btn-xl hc-replay" disabled={busy} title="הקטעים מוצגים שוב אחד אחד, ואחריהם נפתח המענה לזמן מלא. מי שכבר ענה – התשובה שלו נשמרת" onClick={(e) => { e.currentTarget.blur(); act('replay_options'); }}>
                  <span className="ab-icon">🔁</span> הצגת התשובות שוב <kbd>V</kbd>
                </button>
              )}
              {/* המונה והשעון – רק בתוך פרק. לפני כן (טיוטה, לובי) הכפתור הראשי תופס את כל הרוחב */}
              {chapter && live && <div className="hc-live">
                {['question', 'ready'].includes(phase) && !PRE.includes(state.stage) && !isTeamQ && (
                  <span className="hs-count">
                    <b>{counts.answered ?? responded.size}</b>/{counts.active ?? 0}
                    <small>{respondedLabel}</small>
                  </span>
                )}
                {state.stage === 'team' && tm && (
                  <span className="hs-count">
                    <b>{tm.guessed ?? 0}</b>/{tm.players?.length ?? 0}
                    <small>ניחשו</small>
                  </span>
                )}
                {(timed || preTimed || teamTimed) && (
                  <span className={`timer-ring ${left <= 5 ? 'urgent' : ''}`} style={{ '--p': Math.min(1, left / ringTotal) }}>
                    <b>{left}</b>
                  </span>
                )}
              </div>}
            </div>

            <p className={`hint hc-msg ${isPaused ? 'is-paused' : autoMsg ? 'is-auto' : ''}`}>
              {state.wait ? <WaitNote wait={state.wait} />
                : isPaused ? <>⏸ <b>המשחק מוקפא</b> – השעונים עומדים, הטלפונים לא קולטים הקשות, ומסך ההקרנה מציג "המשחק מוקפא".</>
                : <>{autoMsg}{autoMsg && primary?.hint ? ' · ' : ''}{primary?.hint}</>}
            </p>

            <div className="hc-tools" role="toolbar" aria-label="שליטה במשחק">
              <Tool
                icon={state.paused ? '▶' : '⏸'} label={state.paused ? 'המשך המשחק' : 'הקפאה'} k="F" tone="pause"
                note={state.wait ? 'דף ההמתנה מוצג' : isPaused ? 'המשחק מוקפא' : live ? 'עצירת כל השעונים' : 'זמין כשהמשחק פעיל'}
                on={Boolean(state.paused)} disabled={busy || !live || Boolean(state.wait && !state.paused)} onClick={togglePause}
              />
              <Tool
                icon={state.auto?.on ? '⏹' : '▶▶'} label="ריצה אוטומטית" k="R" tone="auto"
                note={state.auto?.on ? 'פועלת · לחיצה עוצרת' : live ? 'כבויה · מתקדמים בלחיצה' : 'זמין כשהמשחק פעיל'}
                on={Boolean(state.auto?.on)} disabled={busy || !live} onClick={toggleAuto}
              />
              <Tool
                icon="🏆" label="טבלת מובילים" k="L"
                note={!live ? 'זמין כשהמשחק פעיל' : !state.showLeaderboard ? 'מוסתרת' : boardOnScreen ? 'מוצגת עכשיו במסך' : boardLater}
                title="הצגה / הסתרה של טבלת המובילים במסך ההקרנה"
                on={state.showLeaderboard} disabled={busy || !live} onClick={toggleBoard}
              />
              <Tool
                icon="😀" label="בחירת אייקונים" k="A"
                note={state.avatarPick ? 'פתוחה במסך' : pickAllowed ? 'סגורה' : game.status === 'ended' ? 'המשחק הסתיים' : 'לא בזמן שאלה פתוחה'}
                on={state.avatarPick} disabled={busy || !(pickAllowed || state.avatarPick)} onClick={togglePick}
              />
              <Tool
                icon="⚡" label={secondary?.label || 'סגירה וחשיפה מיד'} k="S"
                note={!secondary ? 'זמין כשהמענה פתוח' : secondary.action === 'end' ? 'בלי הפרקים שנשארו' : state.stage === 'boom' ? (qType === 'mines' ? 'מי שעדיין בשדה – שורד' : 'בלי לחכות לפגיעה') : state.stage === 'team' ? 'הקבוצה הקרובה מנצחת' : 'בלי לחכות לטיימר'}
                disabled={busy || !secondary || isPaused} onClick={() => act(secondary.action, undefined, secondary.confirm)}
              />
              <Tool
                icon="↩" label={idleNow ? 'לשאלה הקודמת' : 'השאלה לא נעשתה'}
                note={!canBack ? 'אין לאן לחזור' : idleNow ? 'התשובות שלה יימחקו' : 'חזרה לתחילת השאלה'}
                title="התשובות לשאלה נמחקות, מי שהודח בעקבותיה חוזר למשחק, והשאלה מוכנה לפתיחה מחדש"
                disabled={busy || !canBack} onClick={goBack}
              />
              <Tool
                icon="⏭" label="דילוג לשאלה הבאה"
                note={nextItem ? itemWhere(nextItem) : 'אין שאלה הבאה'}
                title="מעבר מיד לשאלה הבאה במשחק, גם באמצע השאלה הנוכחית"
                disabled={busy || !live || isPaused || !nextItem} onClick={() => jumpTo(nextItem)}
              />
              <label className={`hc-tool hc-jump ${busy || !live || isPaused || !outline.length ? 'is-disabled' : ''}`} title="מעבר ישיר לכל שאלה במשחק – קדימה או אחורה, גם לפרק אחר">
                <span className="hc-ic" aria-hidden>🔀</span>
                <span className="hc-tx">
                  <b>מעבר לשאלה</b>
                  <select
                    value="" aria-label="מעבר לשאלה" disabled={busy || !live || isPaused || !outline.length}
                    onChange={(e) => { const it = outline.find((x) => x.index === Number(e.target.value)); e.target.blur(); if (it) jumpTo(it); }}
                  >
                    <option value="">בחירה מהרשימה…</option>
                    {outlineGroups.map((grp) => (
                      <optgroup key={grp.chapter} label={`פרק ${grp.chapter}${titles[grp.chapter] ? ` · ${titles[grp.chapter]}` : ''}`}>
                        {grp.items.map((it) => (
                          <option key={it.index} value={it.index}>
                            {it.index === state.index ? '◀ ' : ''}{it.no}. {QTYPES[typeOf(it.type)]?.icon || ''} {it.text || '(בלי טקסט)'}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                </span>
              </label>
            </div>

            {game.status !== 'ended' && <WaitBar state={state} busy={busy} act={act} hotkey />}

            <div className="hc-more">
              <span className="hc-more-label">ניהול הערב:</span>
              <button
                type="button" className="btn btn-outline btn-sm" disabled={busy || game.status === 'draft'}
                title="כל התשובות והניקוד יימחקו – השחקנים והאייקונים נשמרים"
                onClick={() => act('restart', undefined, 'להתחיל את המשחק מההתחלה? המשחק יתחיל מאפס עם אותם שחקנים ואייקונים. התשובות והניקוד של הריצה הזו לא נמחקים – הם נשמרים ב"ריצות קודמות" ביומן ותוצאות.')}
              >⟲ התחלה מחדש</button>
              <button
                type="button" className="btn btn-outline btn-sm" disabled={busy || scoringNow || !hasPoints}
                title={scoringNow ? 'אפשר לאפס אחרי החשיפה, או לפני שפותחים את השאלה הבאה' : 'הניקוד של כל השחקנים חוזר ל-0, והמשחק ממשיך מאותו מקום. לשחקן אחד – דרך ✎, לכמה שחקנים – "☑ בחירה" ברשימת השחקנים'}
                onClick={resetAllPoints}
              >↺ איפוס נקודות</button>
              <button
                type="button" className="btn btn-danger btn-sm" disabled={busy || !live}
                onClick={() => act('end', undefined, 'לסיים את הערב עכשיו ולהציג את הפודיום?')}
              >🏁 סיום הערב</button>
              <button
                type="button" className="btn btn-danger btn-sm" disabled={busy || game.status === 'draft'}
                onClick={() => act('reset', undefined, 'לאפס את המשחק לגמרי? המשחק יחזור לטיוטה, השחקנים יוסרו ממנו והאייקונים שבחרו יתאפסו. התוצאות של הריצה הזו לא נמחקות – הן נשמרות ב"ריצות קודמות" ביומן ותוצאות.')}
              >✖ איפוס מלא</button>
              <span className="hint shortcuts">
                <kbd>רווח</kbd> הצעד הבא · <kbd>←</kbd><kbd>→</kbd> מעבר בין כפתורים ·{' '}
                <button type="button" className="link-btn" onClick={() => setHelp(true)}>כל המקשים <kbd>H</kbd></button>
              </span>
            </div>
          </div>

          {/* ---------- מכאן ולמטה: פרטי השאלה, ההצבעות והתשובות ---------- */}
          {chapter && game.status === 'live' && phase !== 'chapter_end' && (
            <Funnel chapter={chapter} counts={counts} finalists={finalists} stage={state.stage} qType={qType} teamNos={teamNos} teams={state.teams} index={state.index} />
          )}

          {/* ---------- תוכן מרכזי ---------- */}
          <div className={`card host-stage-card phase-${phase}`}>
            {phase === 'draft' && (
              <div className="host-stage">
                <p className="big-note">המשחק עוד לא התחיל</p>
                <p className="hint">{state.total} שאלות מוכנות. לחצו "פתיחת הלובי" – {state.locked
                    ? <>אחרי תשלום או הזנת קוד קופון ייחשף קוד ההצטרפות, והשחקנים יוכלו להתקשר.</>
                    : <>והשחקנים יתקשרו ויקישו את הקוד <b>{game.join_code}</b>.</>}</p>
              </div>
            )}

            {phase === 'lobby' && (
              <div className="host-stage">
                <p className="big-note">לובי · ממתינים לשחקנים</p>
                <p className="hint">
                  הצטרפו <b>{counts.players ?? players.length}</b> שחקנים. מתקשרים{state.yemotPhone ? <> ל-<b dir="ltr">{state.yemotPhone}</b></> : ''} ומקישים את הקוד <b>{game.join_code}</b>.
                  כשכולם בפנים – פותחים את פרק 1.
                </p>
                <div className="lobby-avatars">
                  {players.map((p) => <Avatar key={p.id} avatar={p.avatar} name={p.name} size={44} />)}
                </div>
              </div>
            )}

            {(phase === 'ready' || phase === 'question' || phase === 'team') && q && isTeamQ && (
              <TeamRoundPanel state={state} byId={byId} now={now} busy={busy || isPaused} act={act} />
            )}
            {(phase === 'ready' || phase === 'question') && q && !isTeamQ && (
              <QuestionPanel state={state} byId={byId} />
            )}
            {phase === 'ready' && !q && (
              <div className="host-stage"><p className="big-note">פרק {chapter.number} נפתח</p><p className="hint">כל השחקנים חזרו למשחק והניקוד של הפרק התאפס.</p></div>
            )}

            {phase === 'boom' && (qType === 'mines'
              ? <MinesPanel state={state} byId={byId} now={now} />
              : <BoomPanel state={state} byId={byId} now={now} />)}

            {phase === 'chapter_end' && <ChapterEnd state={state} byId={byId} />}

            {phase === 'ended' && <Podium players={players} teams={state.teams} />}

            {state.avatarPick && <PickerPanel players={players} onPickFor={(p) => setEditing({ ...p, pickIcon: true })} />}
          </div>

          {state.teams && <TeamsPanel state={state} players={players} waiting={waitingT} busy={busy} act={act} />}

          {game.status !== 'draft' && <YemotLog gameId={id} byId={byId} />}
        </section>
        {help && <KeyboardHelp onClose={() => setHelp(false)} />}

        <aside className="card host-players">
          <div className="hp-head">
            <h2>שחקנים</h2>
            <div className="seg small">
              <button type="button" className={boardMode === 'chapter' ? 'on' : ''} onClick={() => setBoard('chapter')}>בפרק</button>
              <button type="button" className={boardMode === 'evening' ? 'on' : ''} onClick={() => setBoard('evening')}>טבלת הערב</button>
              <button type="button" className={boardMode === 'online' ? 'on' : ''} onClick={() => setBoard('online')} title="מחוברים עכשיו בטלפון (O)">מחוברים</button>
            </div>
          </div>
          <div className="hp-counts">
            <span title="פעילים בפרק">🟢 {counts.active ?? players.filter((p) => p.status === 'active').length}</span>
            <span title="סך הכול">👥 {counts.players ?? players.length}</span>
            <span title="מחוברים עכשיו בטלפון">📞 {players.filter((p) => p.online).length}</span>
            {players.some((p) => p.status === 'gallery') && <span title="ביציע">🪑 {players.filter((p) => p.status === 'gallery').length}</span>}
            {state.teams && (
              <span className="hp-teams" title="בקבוצת האש · בקבוצת הקרח">
                <span className="team-mark is-fire">🔥</span>{players.filter((p) => p.team === 'fire').length}
                {' '}<span className="team-mark is-ice">❄</span>{players.filter((p) => p.team === 'ice').length}
              </span>
            )}
            {(players.length + waiting.length > 0 || picking) && (
              <button
                type="button" className={`btn btn-sm hp-pick-toggle ${picking ? 'btn-gold' : 'btn-outline'}`} aria-pressed={picking}
                title={picking ? 'סיום הבחירה' : 'בחירת כמה שחקנים: איפוס נקודות, בחירת אייקונים והסרה מהמשחק'}
                onClick={(e) => { e.currentTarget.blur(); if (picking) stopPicking(); else setPicking(true); }}
              >☑ בחירה</button>
            )}
          </div>
          {(players.length + waiting.length > 0 || pq) && (
            <div className="hp-search">
              <SearchField
                value={pq} onChange={setPq} found={match ? players.filter(match).length + waiting.filter(match).length : undefined}
                placeholder="חיפוש: שם, טלפון או מס׳ אייקון" aria-label="חיפוש שחקן"
                onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); if (pq) setPq(''); else e.currentTarget.blur(); } }}
              />
            </div>
          )}
          {picking && (
            <div className="hp-bulk" role="region" aria-label="פעולות על השחקנים שנבחרו">
              <div className="hp-bulk-top">
                <label className="check-line">
                  <input type="checkbox" checked={allPicked} disabled={!visible.length} onChange={(e) => { toggleAllPicked(); e.currentTarget.blur(); }} />
                  {allPicked ? 'ביטול הבחירה' : `${match ? 'בחירת כל מי שנמצא' : 'בחירת הכל'} (${visible.length})`}
                </label>
                <b>{picked.length ? `${picked.length} נבחרו` : 'סמנו שחקנים ברשימה'}</b>
              </div>
              <div className="hp-bulk-actions">
                <button
                  type="button" className="btn btn-outline btn-sm" disabled={!pickedPoints.length || scoringNow} onClick={bulkReset}
                  title={scoringNow ? 'אפשר לאפס אחרי החשיפה, או לפני שפותחים את השאלה הבאה'
                    : !pickedPoints.length ? (picked.length ? 'לשחקנים שנבחרו אין נקודות' : 'סמנו שחקנים ברשימה')
                      : 'הניקוד של השחקנים שנבחרו חוזר ל-0. התשובות וההדחות נשארות'}
                >↺ איפוס נקודות{pickedPoints.length > 0 && ` (${pickedPoints.length})`}</button>
                <button
                  type="button" className="btn btn-outline btn-sm" disabled={!picked.length} onClick={bulkIcons}
                  title="אייקון אקראי מהרשימה לכל שחקן שנבחר – בלי כפילויות במשחק"
                >😀 בחירת אייקונים</button>
                {pickedWaiting.length > 0 && (
                  <button
                    type="button" className="btn btn-outline btn-sm" onClick={bulkRemove}
                    title="רק מי שנרשם מראש ועוד לא התקשר. השחקן נשאר רשום במערכת"
                  >הסרה מהמשחק ({pickedWaiting.length})</button>
                )}
                <button type="button" className="btn btn-ghost btn-sm" onClick={(e) => { e.currentTarget.blur(); stopPicking(); }}>סיום</button>
              </div>
              {hpNotice && (
                <div className="alert alert-error">
                  <b>{hpNotice.title}</b>
                  <ul className="import-errors">{hpNotice.lines.map((line, i) => <li key={i}>{line}</li>)}</ul>
                  <button type="button" className="link-btn" onClick={() => setHpNotice(null)}>סגירה</button>
                </div>
              )}
            </div>
          )}
          {boardMode === 'online' ? <OnlineList players={players} show={match} pick={pick} onEdit={setEditing} />
            : boardMode === 'chapter'
              ? <ChapterList players={players} show={match} pick={pick} responded={responded} elimination={state.elimination} onEdit={setEditing} />
              : <EveningList players={players} show={match} pick={pick} onEdit={setEditing} />}
          {waiting.length > 0 && (!match || waiting.some(match)) && (
            <WaitingList
              players={match ? waitingT.filter(match) : waitingT} pick={pick} onEdit={setEditing}
              open={['draft', 'lobby'].includes(phase)}
              over={state.max_players && players.length + waiting.length > state.max_players ? state.max_players : 0}
              onRemove={(p) => api(`/api/games/${id}/players/remove`, { method: 'POST', body: { player_ids: [p.id] } })
                .then(reload).catch((err) => toast(err.message, 'error'))}
            />
          )}
          <div className="hp-foot">
            {game.status !== 'ended' && (
              <button
                type="button" className="btn btn-outline btn-sm" title="רישום שחקנים מראש, כדי שיופיעו בשמם כשיתקשרו"
                onClick={(e) => { e.currentTarget.blur(); setAdding(true); }}
              >+ הוספת שחקנים (גם מאקסל)</button>
            )}
          </div>
        </aside>
      </div>
      <PlayerForm
        player={editing} gameId={id} pickIcon={Boolean(editing?.pickIcon)} onClose={() => setEditing(null)} onChanged={reload}
        onSaved={() => { toast('הפרטים עודכנו'); setEditing(null); reload(); }}
      />
      <GamePlayersDialog open={adding} gameId={id} fixed teams={Boolean(state.teams)} onClose={() => setAdding(false)} onDone={reload} />
    </div>
  );
}

// ---------- כפתור בלוח השליטה: שם קבוע + שורת מצב קטנה, כדי שהכפתורים לא יזוזו ממקומם ----------
function Tool({ icon, label, note, k, on, tone, title, disabled, onClick }) {
  return (
    <button
      type="button" className={`hc-tool ${on ? 'is-on' : ''} ${tone ? `tone-${tone}` : ''}`}
      disabled={disabled} onClick={onClick} title={title || `${label} · ${note}`} aria-pressed={on === undefined ? undefined : Boolean(on)}
    >
      <span className="hc-ic" aria-hidden>{icon}</span>
      <span className="hc-tx"><b>{label}</b><small>{note}</small></span>
      {k && <kbd>{k}</kbd>}
    </button>
  );
}

// ---------- משפך: כמה נשארו ----------
function Funnel({ chapter, counts, finalists, stage, qType, teamNos = [], teams = null, index = null }) {
  const active = counts.active ?? 0;
  const r = chapter.elim_left ?? 0;
  const draw = chapter.elim === false ? (chapter.draw || 'all') : null;   // פרק בלי הדחות – שחקני כל בום מוגרלים
  const team = isTeamKind(qType);   // שאלה קבוצתית – לא מדיחה
  const quota = !isBoomKind(qType) && !team && ['idle', 'open', 'closed', 'est_open', 'est_closed', 'poll_result'].includes(stage) ? (finalists == null || draw || !r ? 0 : elimQuota(active, r, finalists)) : null;
  const boomNos = new Set(chapter.boom_nos || []);
  const minesNos = new Set(chapter.mines_nos || []);   // מתוך הבומים – שדה מוקשים
  const teamSet = new Set(teamNos);                    // שאלות קבוצתיות
  // פרק קבוצתי (docs/SPEC-modes.md §9): כל שאלה – סבב לפי ממוצע הקבוצה, בלי הדחות; בבום – נציגים מכל קבוצה
  if (chapter.team) {
    const f = teams?.score?.fire ?? 0;
    const i = teams?.score?.ice ?? 0;
    const round = (teams?.rounds || []).find((x) => x.index === index);
    return (
      <div className="funnel card">
        <div className="funnel-text">
          <span>🔥❄ <b>פרק קבוצתי</b> – כל שאלה היא סבב: ממוצע הנקודות של כל קבוצה, בלי הדחות. בטבלת הערב כל מי שענה מקבל את ציון הקבוצה</span>
          <span>·</span>
          <span className="tsb-row">סבבים <span className="is-fire">🔥 <b>{f}</b></span> : <span className="is-ice"><b>{i}</b> ❄</span></span>
          {teams?.points && <span className="tsb-row">· נקודות <span className="is-fire">🔥 <b>{fmt(teams.points.fire)}</b></span> : <span className="is-ice"><b>{fmt(teams.points.ice)}</b> ❄</span></span>}
          {isBoomKind(qType) && <span className="funnel-quota is-team">💥 עולים נציגים מכל קבוצה (בהגרלה) · המנצח – בונוס אישי והסבב לקבוצה שלו</span>}
          {round && round.avg && <span className="funnel-quota is-team">בשאלה הזו: 🔥 {round.avg.fire} · ❄ {round.avg.ice} → {round.team === 'fire' ? '🔥 האש ניצחה' : round.team === 'ice' ? '❄ הקרח ניצח' : 'תיקו'}</span>}
        </div>
      </div>
    );
  }
  if (chapter.team_only) {
    return (
      <div className="funnel card">
        <div className="funnel-text"><span>🔥❄ <b>פרק קבוצתי</b> – רק שאלות קבוצתיות: אין הדחות ואין מנצח בפרק</span></div>
      </div>
    );
  }
  const dots = Array.from({ length: chapter.items || 0 }, (_, i) => i + 1);
  return (
    <div className="funnel card">
      <div className="funnel-text">
        <span>נשארו <b>{active}</b></span>
        <span>·</span>
        {draw ? <span>🎲 פרק <b>בלי הדחות</b>{boomNos.size ? <> – לכל בום מוגרלים שחקנים {DRAW_LABEL[draw] || ''}</> : ''}</span>
          : finalists == null ? <span>פרק בלי בום – <b>אין הדחות</b></span>
          : <span>יעד <b>{finalists}</b> בבום</span>}
        {finalists != null && !draw && !isBoomKind(qType) && <><span>·</span><span>עוד <b>{r}</b> {r === 1 ? 'שאלת הדחה' : 'שאלות הדחה'}</span></>}
        {team && <span className="funnel-quota is-team">🔥❄ שאלה קבוצתית – לא מדיחה, הנקודות לטבלת הערב</span>}
        {quota != null && !draw && <span className="funnel-quota">בשאלה הזו יודחו כ-<b>{quota}</b></span>}
      </div>
      {dots.length > 0 && (
        <div className="chapter-dots" aria-label="התקדמות בפרק">
          {dots.map((n) => (
            <span
              key={n}
              className={`cd ${boomNos.has(n) ? 'boom' : ''} ${teamSet.has(n) ? 'team' : ''} ${n < chapter.item_no ? 'done' : ''} ${n === chapter.item_no ? 'now' : ''}`}
              title={teamSet.has(n) ? 'שאלה קבוצתית' : undefined}
            >{boomNos.has(n) ? (minesNos.has(n) ? '💣' : '💥') : teamSet.has(n) ? '🔥' : n}</span>
          ))}
        </div>
      )}
    </div>
  );
}

// ---------- שאלה ----------
function QuestionPanel({ state, byId }) {
  const { question: q, responses = [], poll, stage, elimination } = state;
  const type = typeOf(q.type);
  const revealed = stage === 'revealed';
  const options = q.options || [];

  return (
    <div className="host-question">
      <div className="hq-meta">
        <TypeBadge type={q.type} />
        <ModeBadge q={q} />
        {q.category && <span className="badge badge-cat">{q.category}</span>}
        {type === 'number' && q.unit && <span className="badge">יחידה: {q.unit}</span>}
      </div>
      <h2>{q.text}</h2>
      {(q.media_list?.length ? q.media_list : q.media ? [q.media] : []).map((m) => <HostMedia key={m.mode} media={m} />)}

      {type === 'boom' && q.base === 'word' && <WordTruth q={q} note="שחקני הגמר ינחשו את המילה שוב ושוב, בתורות." />}
      {type === 'boom' && q.base !== 'word' && (
        <div className="truth-line">
          🎯 היעד: <b>{q.target != null ? q.target : 'יוגרל ברגע הפתיחה'}</b> · שחקני הגמר ינחשו את המספר שוב ושוב.
        </div>
      )}
      {type === 'word' && <WordTruth q={q} revealed={revealed} />}
      {type === 'mines' && q.mines_info && (
        <div className="truth-line">
          💣 <b>{q.mines_info.players}</b> מתמודדים · {q.mines_info.sec} שניות לכל תור · 🏆 <b>{fmt(q.mines_info.points)}</b> נק׳ לשורדים
          {' '}· {(MINES_TURNS[q.mines_info.mode] || MINES_TURNS.order).label} · במאגר 🔥 {q.mines_info.safe} נכונות ו-❄ {q.mines_info.mines} מוקשים
        </div>
      )}
      {isBoomKind(type) ? null : <>
      {type === 'choice' &&<ChoiceOptions options={options} responses={responses} />}

      {type === 'number' && (
        <div className="truth-line">
          התשובה הנכונה: <b>{q.answer_value != null ? `${fmtNum(q.answer_value)}${q.unit ? ` ${q.unit}` : ''}` : '—'}</b>
          {!revealed && <small> (רק אתם רואים)</small>}
        </div>
      )}

      {type === 'poll' && <PollPanel q={q} poll={poll} responses={responses} stage={stage} />}

      <ResponsesTable state={state} byId={byId} />

      {revealed && elimination && <EliminationPanel elimination={elimination} byId={byId} />}
      </>}
    </div>
  );
}

// האופן של שאלת מספר / מילה במשחק (docs/SPEC-modes.md §8): בום (סיום פרק) / ניחוש אישי / ניחוש קבוצתי
function ModeBadge({ q }) {
  const m = q?.mode ? MODES[q.mode] : null;
  if (!m) return null;
  return <span className={`badge badge-mode is-${q.mode}`} title={m.desc}>{m.icon} {m.label}</span>;
}

// שאלת מילה – רק אצל המנחה: המילה, מה מקישים, ולוח 9 האותיות (האותיות של המילה מודגשות)
// q.word / q.code – מהשרת למנחה בלבד; q.board = { tiles, length, latin }
function WordTruth({ q, revealed = false, note = null }) {
  const tiles = q.board?.tiles;
  const keys = wordKeys(q.word, tiles) || (q.code ? String(q.code) : null);
  return (
    <>
      <div className="truth-line">
        🔤 המילה: <b dir="auto">{q.word || '—'}</b>
        {keys && <> · מקישים <b dir="ltr">{[...String(keys)].join(' ')}</b></>}
        {q.board?.length ? <> · {q.board.length} אותיות</> : null}
        {!revealed && <small> (רק אתם רואים)</small>}
        {note && <> · {note}</>}
      </div>
      {Array.isArray(tiles) && <WordTruthTiles tiles={tiles} keys={q.word ? keys : null} />}
    </>
  );
}
// לוח 9 האותיות אצל המנחה: 1 למעלה משמאל (כמו בטלפון); keys – רצף המקשים של המילה (מודגשים)
function WordTruthTiles({ tiles, keys }) {
  const inWord = new Set([...String(keys || '')].map((d) => Number(d) - 1));
  return (
    <div className="tr-tiles host-wtiles" dir="ltr" aria-label="הלוח: 9 האותיות על המקשים">
      {tiles.map((l, i) => (
        <span key={i} className={`tk-tile ${inWord.has(i) ? 'is-word' : 'is-decoy'}`} title={inWord.has(i) ? 'אות מהמילה' : 'אות מסיחה'}>
          <span className="tk-key">{i + 1}</span><b>{l}</b>
        </span>
      ))}
    </div>
  );
}
// מה מקישים: לכל אות במילה – המקש שלה בלוח (אות סופית = האות הרגילה שעל המקש)
const FINAL_BASE = { 'ם': 'מ', 'ן': 'נ', 'ץ': 'צ', 'ף': 'פ', 'ך': 'כ' };
const baseOfLetter = (c) => FINAL_BASE[c] || String(c).toUpperCase();
function wordKeys(word, tiles) {
  if (!word || !Array.isArray(tiles)) return null;
  const base = tiles.map(baseOfLetter);
  const ks = [...String(word)].filter((c) => /[א-תA-Za-z]/.test(c)).map((c) => base.indexOf(baseOfLetter(c)) + 1);
  return ks.length && ks.every((k) => k > 0) ? ks.join('') : null;
}
// ניחוש מילה להצגה: text מהשרת, ואם הגיע רק רצף מקשים – האותיות שעל המקשים
function wordGuessText(r, tiles) {
  if (r?.text) return r.text;
  const s = String(r?.value ?? '');
  if (/^[1-9]+$/.test(s) && Array.isArray(tiles)) return withFinal([...s].map((d) => tiles[Number(d) - 1] || '?'));
  return s || '—';
}

// תשובה עם קובץ, בלוח המנחה: תמונה קטנה, או נגן לשמיעה מוקדמת
function OptThumb({ media }) {
  if (media.kind === 'image') return <img className="ho-thumb" src={media.url} alt="" />;
  if (media.kind === 'video') return <video className="ho-thumb is-wide" src={media.url} muted controls preload="metadata" />;
  return <audio className="ho-audio" src={media.url} controls preload="none" />;
}

function HostMedia({ media }) {
  return (
    <div className="host-media">
      {media.kind === 'image' && <img src={media.url} alt="" />}
      {media.kind === 'video' && <video src={media.url} muted controls preload="metadata" />}
      {media.kind === 'audio' && <audio src={media.url} controls preload="none" />}
      <span className="badge">🖼 מדיה · {MEDIA_MODE_LABEL[media.mode] || media.mode}</span>
      {media.caption && <span className="host-media-cap">💬 {media.caption}</span>}
    </div>
  );
}

// ---------- יומן ימות המשיח: כל בקשה מהטלפונים ומה קרה איתה ----------
function YemotLog({ gameId, byId }) {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState(null);   // null – בטעינה
  const [onlyBad, setOnlyBad] = useState(true);
  useEffect(() => {
    if (!open) return undefined;
    let stop = false;
    const load = () => api(`/api/games/${gameId}/yemot-log`).then((r) => { if (!stop) setRows(r || []); }).catch(() => {});
    load();
    const t = setInterval(load, 3000);
    return () => { stop = true; clearInterval(t); };
  }, [open, gameId]);
  const pressed = (r) => r.value != null && r.value !== 'None' && r.value !== '';
  const bad = (r) => (pressed(r) && !/: ok$|: win$|icon .*: ok/.test(r.note || '')) || r.ms > 1500 || r.recovered || /error/.test(r.note || '');
  const list = !rows ? [] : onlyBad ? rows.filter(bad) : rows.filter((r) => pressed(r) || r.note || r.ev);
  return (
    <details className="card yemot-log" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>יומן הקשות (ימות המשיח) {open && <small>· מתעדכן כל 3 שניות · <a href={`/games/${gameId}/report`} target="_blank" rel="noreferrer">היומן המלא והסבר הניקוד ↗</a></small>}</summary>
      <label className="check-line"><input type="checkbox" checked={onlyBad} onChange={(e) => setOnlyBad(e.target.checked)} /> רק הקשות שלא נקלטו / חריגות</label>
      <div className="yl-table">
        {list.slice(0, 120).map((r, i) => (
          <div key={`${r.t}:${r.call}:${i}`} className={`yl-row ${bad(r) ? 'is-bad' : ''}`}>
            <span dir="ltr">{new Date(r.t).toLocaleTimeString('he-IL')}</span>
            <b>{byId[r.player]?.name || r.phone || '—'}</b>
            <span dir="ltr">{r.var || r.ev || ''}{pressed(r) ? ` = ${r.value}` : ''}</span>
            <span>{r.note || (pressed(r) ? 'ההקשה לא טופלה' : '')}{r.recovered ? ' · שוחזר אחרי אתחול' : ''}{r.ms > 1500 ? ` · איטי ${r.ms}ms` : ''}</span>
            <small dir="ltr">{r.method} · {r.keys} keys · {r.urlLen + (r.bodyLen || 0)}B</small>
          </div>
        ))}
        {!rows && <Loading />}
        {rows && !list.length && <p className="hint">{onlyBad ? 'אין חריגות 👍' : 'אין עדיין בקשות'}</p>}
      </div>
    </details>
  );
}

// ---------- בחירת אייקונים: מי בחר מה ----------
function PickerPanel({ players, onPickFor }) {
  const owner = new Map(players.filter((p) => p.avatar?.text && !p.avatar?.url).map((p) => [p.avatar.text, p]));
  const waiting = players.filter((p) => p.avatar?.url || !ICONS.some((i) => i.e === p.avatar?.text));
  return (
    <div className="host-picker">
      <p className="big-note">😀 מסך בחירת האייקונים פתוח</p>
      <p className="hint">השחקנים מקישים בטלפון את מספר האייקון וסולמית. אייקון שנבחר ננעל לשחקן ומתעדכן בטבלה. סגירה: <kbd>A</kbd> או <kbd>Esc</kbd>.</p>
      {waiting.length > 0 && (
        <>
          <p className="hint">עוד לא בחרו ({waiting.length}). מישהו לא מצליח להקיש? לחצו על שמו כדי לבחור עבורו:</p>
          <div className="pick-for-list">
            {waiting.map((p) => (
              <button
                type="button" key={p.id} className="pick-for" title={`לבחור אייקון עבור ${p.name}`}
                onClick={(e) => { e.currentTarget.blur(); onPickFor(p); }}
              ><Avatar avatar={p.avatar} name={p.name} size={24} /><b>{p.name}</b><span>לבחור עבורו</span></button>
            ))}
          </div>
        </>
      )}
      <div className="icon-mini-grid">
        {visibleIconsFor(players).map((ic) => {
          const p = owner.get(ic.e);
          return <span key={ic.n} className={p ? 'taken' : ''} title={p ? `${ic.n} · ${p.name}` : String(ic.n)}><small>{ic.n}</small><PlayerIcon icon={ic.e} /></span>;
        })}
      </div>
    </div>
  );
}

// ---------- עזרה: איור המקלדת ----------
const KEY_HELP = [
  { k: 'רווח', code: 'Space', c: '#1B2A41', t: 'הפעולה המומלצת (הכפתור הגדול)', d: 'פתיחת שאלה → סגירה → חשיפה → השאלה הבאה' },
  { k: 'Enter', code: 'Enter', c: '#1B2A41', t: 'לחיצה על הכפתור המסומן', d: 'אם אף כפתור לא מסומן – כמו רווח' },
  { k: '← →', code: 'Arrows', c: '#2E7D5B', t: 'מעבר בין הכפתורים', d: 'גם ↑ ↓. הכפתור המסומן מוקף מסגרת זהב' },
  { k: 'L', code: 'KeyL', c: '#B8955A', t: 'טבלת מובילים במסך ההקרנה', d: 'הצגה / הסתרה (מוצגת בין שאלות, לא בזמן מענה)' },
  { k: 'A', code: 'KeyA', c: '#C2410C', t: 'מסך בחירת אייקונים', d: 'פתיחה / סגירה (לא בזמן שאלה פתוחה)' },
  { k: 'S', code: 'KeyS', c: '#7C3AED', t: 'פעולה משנית', d: 'למשל "סגירה וחשיפה מיד"' },
  { k: 'F', code: 'KeyF', c: '#0369A1', t: 'הקפאת המשחק', d: 'הקפאה / המשך – השעונים עומדים' },
  { k: 'W', code: 'KeyW', c: '#B45309', t: 'דף המתנה', d: 'הצגה / הורדה – המשחק נעצר וממשיך מאותו מקום' },
  { k: 'R', code: 'KeyR', c: '#15803D', t: 'ריצה אוטומטית', d: 'הפעלה / עצירה' },
  { k: 'T', code: 'KeyT', c: '#0E7490', t: 'רשימת השחקנים בצד', d: 'מעבר בין "בפרק" ל"טבלת הערב"' },
  { k: 'O', code: 'KeyO', c: '#15803D', t: 'מחוברים עכשיו', d: 'רשימת השחקנים שמחוברים בטלפון כרגע' },
  { k: 'P', code: 'KeyP', c: '#0E7490', t: 'פתיחת מסך ההקרנה', d: 'בלשונית חדשה' },
  { k: 'H', code: 'KeyH', c: '#64748B', t: 'המסך הזה', d: 'גם ? או F1' },
  { k: 'Esc', code: 'Escape', c: '#B91C1C', t: 'ביטול', d: 'מבטל סימון כפתור, סוגר אייקונים / טבלה' },
];

const KB_ROWS = [
  [['Escape', 'Esc', 1.3], ['F1', 'F1', 1]],
  [['KeyQ', 'Q'], ['KeyW', 'W'], ['KeyE', 'E'], ['KeyR', 'R'], ['KeyT', 'T'], ['KeyY', 'Y'], ['KeyU', 'U'], ['KeyI', 'I'], ['KeyO', 'O'], ['KeyP', 'P']],
  [['KeyA', 'A'], ['KeyS', 'S'], ['KeyD', 'D'], ['KeyF', 'F'], ['KeyG', 'G'], ['KeyH', 'H'], ['KeyJ', 'J'], ['KeyK', 'K'], ['KeyL', 'L'], ['Enter', 'Enter', 1.9]],
  [['KeyZ', 'Z'], ['KeyX', 'X'], ['KeyC', 'C'], ['KeyV', 'V'], ['KeyB', 'B'], ['KeyN', 'N'], ['KeyM', 'M'], ['Slash', '?']],
  [['Space', 'רווח', 6.5]],
];

function KeyboardImage() {
  const color = Object.fromEntries(KEY_HELP.map((h) => [h.code, h.c]));
  color.F1 = color.KeyH; color.Slash = color.KeyH;
  const U = 46; const G = 6; const PAD = 14;
  const keys = [];
  KB_ROWS.forEach((row, r) => {
    let x = PAD + [0, 0, 12, 28, 150][r];
    row.forEach(([code, label, w = 1]) => {
      keys.push({ code, label, x, y: PAD + r * (U + G), w: w * U + (w - 1) * G });
      x += w * U + w * G;
    });
  });
  // חיצים
  const ax = 640; const ay = PAD + 3 * (U + G);
  const arrows = [
    { label: '↑', x: ax + U + G, y: ay }, { label: '←', x: ax, y: ay + U + G },
    { label: '↓', x: ax + U + G, y: ay + U + G }, { label: '→', x: ax + 2 * (U + G), y: ay + U + G },
  ];
  const H = PAD * 2 + 5 * U + 4 * G;
  return (
    <svg className="kb-svg" viewBox={`0 0 ${ax + 3 * (U + G) + PAD} ${H}`} role="img" aria-label="איור מקלדת עם המקשים של לוח המנחה" direction="ltr">
      <rect x="2" y="2" width={ax + 3 * (U + G) + PAD - 4} height={H - 4} rx="14" fill="#E9E3D6" stroke="#C9BFA9" />
      {keys.map((k) => {
        const c = color[k.code];
        return (
          <g key={k.code}>
            <rect x={k.x} y={k.y} width={k.w} height={U} rx="7" fill={c || '#FBF8F1'} stroke={c ? '#0003' : '#D8CFBD'} />
            <text x={k.x + k.w / 2} y={k.y + U / 2 + 6} textAnchor="middle" fontSize={k.label.length > 3 ? 14 : 17} fontWeight="800" fill={c ? '#fff' : '#9A8F7B'}>{k.label}</text>
          </g>
        );
      })}
      {arrows.map((a) => (
        <g key={a.label}>
          <rect x={a.x} y={a.y} width={U} height={U} rx="7" fill={color.Arrows} stroke="#0003" />
          <text x={a.x + U / 2} y={a.y + U / 2 + 7} textAnchor="middle" fontSize="22" fontWeight="800" fill="#fff">{a.label}</text>
        </g>
      ))}
    </svg>
  );
}

function KeyboardHelp({ onClose }) {
  return (
    <div className="kb-overlay" onClick={onClose} role="dialog" aria-modal="true" aria-label="קיצורי מקלדת">
      <div className="kb-card" onClick={(e) => e.stopPropagation()}>
        <div className="kb-head">
          <h2>⌨ ניהול המשחק מהמקלדת</h2>
          <div className="actions">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => window.print()}>🖨 הדפסה</button>
            <button type="button" className="btn btn-outline btn-sm" onClick={onClose}>סגירה <kbd>Esc</kbd></button>
          </div>
        </div>
        <p className="hint">מחשב אחד, בלי מסך שני: פותחים את מסך ההקרנה בלשונית/חלון נפרד על המקרן, ואת הלוח הזה מפעילים מהמקלדת. אפשר לנהל ערב שלם רק עם <kbd>רווח</kbd> – והשאר לפי הצורך. המקשים עובדים גם כשהמקלדת על עברית.</p>
        <KeyboardImage />
        <ul className="kb-legend">
          {KEY_HELP.map((h) => (
            <li key={h.code}>
              <span className="kb-key" style={{ background: h.c }}>{h.k}</span>
              <span><b>{h.t}</b><small>{h.d}</small></span>
            </li>
          ))}
        </ul>
        <div className="kb-flow">
          <b>ערב טיפוסי:</b>
          <span><kbd>רווח</kbd> פתיחת הלובי</span>›
          <span><kbd>A</kbd> אייקונים (לא חובה) <kbd>A</kbd></span>›
          <span><kbd>רווח</kbd> פרק 1</span>›
          <span><kbd>רווח</kbd> שאלה ← סגירה ← חשיפה</span>›
          <span><kbd>L</kbd> טבלה כשרוצים</span>›
          <span><kbd>רווח</kbd> … עד הבום</span>
        </div>
      </div>
    </div>
  );
}

function ChoiceOptions({ options, responses }) {
  const answers = responses.filter((r) => r.kind === 'answer' || r.kind === 'gallery');
  const count = (n) => answers.filter((r) => Number(r.digit) === n).length;
  const rows = options.map((o, i) => ({ ...o, n: o.n ?? i + 1 })).map((o) => ({ ...o, a: count(o.n) }));
  const max = Math.max(1, ...rows.map((r) => r.a));
  const hottest = Math.max(...rows.map((r) => Number(r.percent) || 0));
  return (
    <ol className="host-options">
      {rows.map((r) => (
        <li key={r.n} className={Number(r.percent) === hottest ? 'hottest' : ''}>
          <span className="opt-num">{r.n}</span>
          {r.media && <OptThumb media={r.media} />}
          <span className="ho-text">{optLabel(r, r.n - 1)}</span>
          {r.percent != null && <HeatChip percent={r.percent} />}
          <span className="dist">
            <span className="dist-row"><span className="dist-bar" style={{ width: `${(r.a / max) * 100}%` }} /><b>{r.a}</b></span>
          </span>
        </li>
      ))}
    </ol>
  );
}

function PollPanel({ q, poll, responses, stage }) {
  const options = (q.options || []).map((o, i) => ({ ...o, n: o.n ?? i + 1 }));
  const ask = Number(poll?.ask_option ?? q.ask_option ?? 1);
  const votes = responses.filter((r) => r.kind === 'vote');
  const countOf = (n, i) => (poll?.votes ? poll.votes[i] ?? 0 : votes.filter((r) => Number(r.digit) === n).length);
  const total = options.reduce((s, o, i) => s + countOf(o.n, i), 0);
  const max = Math.max(1, ...options.map((o, i) => countOf(o.n, i)));
  const askText = options.find((o) => o.n === ask)?.text || `תשובה ${ask}`;
  const estStage = ['est_open', 'est_closed', 'poll_result', 'revealed'].includes(stage);
  return (
    <>
      <ol className="host-options">
        {options.map((o, i) => {
          const c = countOf(o.n, i);
          const p = poll?.percents ? poll.percents[i] : total ? (c / total) * 100 : 0;
          return (
            <li key={o.n} className={o.n === ask ? 'top' : ''}>
              <span className="opt-num">{o.n}</span>
              <span className="ho-text">{o.text}{o.n === ask && ' ★'}</span>
              <span className="dist">
                <span className="dist-row"><span className="dist-bar vote" style={{ width: `${(c / max) * 100}%` }} /><b>{c}</b><small>{Math.round(p)}%</small></span>
              </span>
            </li>
          );
        })}
      </ol>
      <div className="truth-line">
        {estStage ? 'שאלת ההערכה' : 'בשלב ההערכה ישאלו'}: "כמה אחוז בחרו ב<b>{askText}</b>?"
        {' '}· התשובה עד עכשיו: <b>{Math.round(poll?.percents ? poll.percents[ask - 1] ?? 0 : total ? (countOf(ask, ask - 1) / total) * 100 : 0)}%</b>
      </div>
    </>
  );
}

function answerText(r, q) {
  const type = typeOf(q.type);
  if (r.kind === 'vote' || (type === 'choice' && r.digit != null)) {
    const o = (q.options || []).find((x, i) => (x.n ?? i + 1) === Number(r.digit));
    return o ? `${r.digit}. ${o.text}` : String(r.digit ?? '—');
  }
  if (r.kind === 'estimate') return r.value != null ? `${fmtNum(r.value)}%` : '—';
  // שאלת מילה: המילה שניחש (ולא רצף המקשים)
  if (type === 'word') return r.text || r.value != null ? <bdi>{wordGuessText(r, q.board?.tiles)}</bdi> : '—';
  if (r.value != null) return `${fmtNum(r.value)}${q.unit ? ` ${q.unit}` : ''}`;
  if (r.digit != null) return String(r.digit);
  return '—';
}

function AccChip({ acc }) {
  if (acc == null) return <span className="muted">—</span>;
  const b = bandOfAcc(acc);
  return <span className="heat-chip" style={{ background: b.color, color: b.ink }}><b>{Math.round(acc * 100)}%</b></span>;
}

function ResponsesTable({ state, byId }) {
  const { question: q, responses = [], stage, elimination } = state;
  const type = typeOf(q.type);
  const kinds = type === 'poll'
    ? (['est_open', 'est_closed', 'poll_result', 'revealed'].includes(stage) ? ['estimate', 'gallery'] : [])
    : ['answer', 'gallery'];
  if (!kinds.length) return null;
  const list = responses.filter((r) => kinds.includes(r.kind));
  const revealed = stage === 'revealed';
  const out = new Set(elimination?.eliminated || []);
  const sorted = [...list].sort((a, b) => (revealed ? (b.points ?? 0) - (a.points ?? 0) : (a.ms ?? 0) - (b.ms ?? 0)));
  if (!sorted.length) return <p className="hint resp-empty">עוד אין תשובות.</p>;
  return (
    <div className="resp-wrap">
      <table className="table resp-table">
        <thead>
          <tr><th>שחקן</th><th>{type === 'poll' ? 'הערכה' : 'תשובה'}</th><th>זמן</th><th>דיוק</th><th>נקודות</th><th /></tr>
        </thead>
        <tbody>
          {sorted.map((r) => {
            const p = byId[r.player_id] || {};
            return (
              <tr key={`${r.player_id}-${r.kind}`} className={`${r.kind === 'gallery' ? 'is-gallery' : ''} ${out.has(r.player_id) ? 'is-out' : ''}`}>
                <td>
                  <span className="resp-player">
                    <Avatar avatar={p.avatar} name={p.name || '?'} size={26} />
                    <b>{p.name || `#${r.player_id}`}</b>
                    {r.kind === 'gallery' && <small className="tag-gallery">יציע</small>}
                  </span>
                </td>
                <td>{answerText(r, q)}</td>
                <td className="num">{secs(r.ms)}</td>
                <td><AccChip acc={r.accuracy} /></td>
                <td className="num pts">{r.points == null ? '—' : fmt(r.points)}</td>
                <td>{r.correct == null ? '' : (r.accuracy != null ? r.accuracy >= 0.9999 : r.correct) ? <span className="ok-mark" title="אש – 100%">✓</span> : ''}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function EliminationPanel({ elimination, byId }) {
  const out = new Set(elimination.eliminated || []);
  const ranking = elimination.ranking || [];
  return (
    <div className="elim-panel">
      <div className="elim-head">
        <b>❄ הדחה</b>
        <span>מכסה: {elimination.quota}</span>
        <span className="elim-names">
          {out.size ? <>הודחו: {[...out].map((pid) => byId[pid]?.name || `#${pid}`).join(', ')}</> : 'לא הודח אף אחד בשאלה הזו'}
        </span>
      </div>
      {ranking.length > 0 && (
        <ol className="elim-ranking">
          {ranking.map((r, i) => {
            const p = byId[r.player_id] || {};
            const isOut = out.has(r.player_id);
            const firstOut = isOut && (i === 0 || !out.has(ranking[i - 1].player_id));
            return (
              <li key={r.player_id} className={`${isOut ? 'out' : ''} ${firstOut ? 'cut' : ''}`}>
                <span className="rank">{i + 1}</span>
                <Avatar avatar={p.avatar} name={p.name || '?'} size={26} />
                <span className="er-name">{p.name || `#${r.player_id}`}</span>
                <b className="er-score">{fmt(r.score)}</b>
                {isOut && <span className="er-tag">הודח</span>}
              </li>
            );
          })}
        </ol>
      )}
      <p className="hint" style={{ margin: '6px 0 0' }}>הדירוג וההדחה – לפי הניקוד בשאלה הזו בלבד.</p>
    </div>
  );
}

// ---------- בום ----------
function BoomPanel({ state, byId, now }) {
  const { boom, question: q, players = [] } = state;
  const b = boom || {};
  const guesses = b.guesses || [];
  const outSet = new Set(b.out || []);
  const deadlines = b.deadlines || {};
  const ids = new Set([
    ...(b.finalists || []),
    ...(state.stage === 'boom' ? players.filter((p) => p.status === 'active').map((p) => p.id) : []),
    ...Object.keys(deadlines).map(Number),
    ...guesses.map((g) => g.player_id),
    ...outSet,
  ]);
  const finalists = [...ids].map((pid) => byId[pid]).filter(Boolean);
  const target = b.target ?? q?.target;
  // בום מילה (boom.kind = 'word'): היעד הוא המילה; כל ניחוש – מילה (text) ולא מספר
  const isWord = b.kind === 'word' || q?.base === 'word';
  const tiles = b.board?.tiles || b.tiles || q?.board?.tiles;
  const gText = (g) => (isWord ? wordGuessText(g, tiles) : g.value);
  const word = b.word || q?.word || null;
  return (
    <div className="boom-panel">
      <div className="boom-top">
        <h2>💥 {q?.text || 'שאלת בום'}</h2>
        <span className={`badge ${b.final ? 'badge-boom-final' : 'badge-boom-duel'}`}>
          {b.final ? 'מכריע את המנצח בפרק' : `דו־קרב בונוס · ${b.drawn ? 'שחקנים מוגרלים' : 'המובילים בפרק'}`}
        </span>
        <ModeBadge q={q} />
        {isWord ? (
          <div className="boom-target">
            🔤 המילה: <b dir="auto">{word || '—'}</b>
            {wordKeys(word, tiles) && <> · מקישים <b dir="ltr">{[...wordKeys(word, tiles)].join(' ')}</b></>}
            {' '}<small>(רק אתם רואים)</small>
          </div>
        ) : (
          <div className="boom-target">
            🎯 היעד: <b>{target != null ? target : 'יוגרל בפתיחה'}</b> <small>(רק אתם רואים)</small>
          </div>
        )}
      </div>
      {isWord && Array.isArray(tiles) && <WordTruthTiles tiles={tiles} keys={wordKeys(word, tiles)} />}
      <div className="boom-cards">
        {finalists.map((p) => {
          const mine = guesses.filter((g) => g.player_id === p.id).sort((a, c) => (c.seq ?? 0) - (a.seq ?? 0));
          const last = mine[0];
          const isOut = outSet.has(p.id);
          const isWin = b.winner_id === p.id;
          const dl = deadlines[p.id] ?? deadlines[String(p.id)];
          const remain = dl == null ? null : Math.max(0, (dl > 1e11 ? dl - now : dl) / 1000);
          const band = last ? bandOfAcc(last.heat) : null;
          const tr = last?.trend ? TREND[last.trend] : null;
          return (
            <div key={p.id} className={`boom-card ${isOut ? 'out' : ''} ${isWin ? 'win' : ''}`} style={band ? { '--heat': band.color } : undefined}>
              <div className="bc-head">
                <Avatar avatar={p.avatar} name={p.name} size={44} />
                <div className="bc-name">
                  <b>{p.name}</b>
                  <small>{isWin ? '🏆 פגע!' : isOut ? '❄ נפסל' : `${mine.length} ניחושים`}</small>
                </div>
                {!isOut && !isWin && remain != null && (
                  <span className={`bc-clock ${remain <= 3 ? 'urgent' : ''}`}>{Math.ceil(remain)}</span>
                )}
              </div>
              {last ? (
                <div className="bc-last">
                  <span className="bc-value" dir="auto">{gText(last)}</span>
                  <span className="heat-chip" style={{ background: band.color, color: band.ink }}>{band.name} {Math.round(last.heat * 100)}%</span>
                  {tr && <span className={`trend ${tr.c}`}>{tr.i} {tr.t}</span>}
                </div>
              ) : <div className="bc-last muted">עוד לא ניחש</div>}
              {mine.length > 1 && (
                <ol className="bc-guesses">
                  {mine.slice(1, 12).map((g) => {
                    const gb = bandOfAcc(g.heat);
                    return <li key={g.seq} style={{ '--c': gb.color }} title={`${gb.name} ${Math.round(g.heat * 100)}%`}>{gText(g)}</li>;
                  })}
                </ol>
              )}
            </div>
          );
        })}
        {!finalists.length && <p className="hint">אין שחקני גמר.</p>}
      </div>
      {state.stage === 'boom_end' && (
        <div className="alert alert-ok" style={{ marginTop: 10 }}>
          הבום הוכרע{b.winner_id && byId[b.winner_id] ? <> – <b>{byId[b.winner_id].name}</b> קיבל {b.bonus} נקודות בונוס (נספרות גם בניקוד הפרק)</> : ''}.
          {' '}בלחיצה הבאה כל מי שלא השתתף בבום או יצא בו חוזר לשחק.
        </div>
      )}
      <p className="hint" style={{ marginTop: 10 }}>
        הבום רץ לבד: כל שחקן מקבל {state.game.settings?.boom_guess_sec ?? 10} שניות לכל ניחוש. הראשון שפוגע מנצח, ומי שלא מקיש בזמן נפסל.
        הזמן בכרטיס משוער (כולל זמן ההשמעה בטלפון).
      </p>
    </div>
  );
}

// ---------- שדה מוקשים ----------
const MINES_GRACE = 3000;   // השרת מוסיף 3 שניות חסד לדדליין – כאן מוצג זמן התור של הטלפון
function MinesPanel({ state, byId, now }) {
  const { question: q } = state;
  const m = state.mines;
  if (!m) return <div className="host-stage"><p className="big-note">💣 פותחים את שדה המוקשים…</p></div>;
  const tot = m.totals || {};
  const cur = m.cur != null ? byId[m.cur] : null;
  const left = m.deadline ? Math.max(0, Math.ceil((m.deadline - MINES_GRACE - now) / 1000)) : null;
  const soon = m.turn_at && now < m.turn_at;
  const res = m.result;
  const found = (pid) => m.log.filter((e) => e.pid === pid && e.ok).length;
  const outOf = (pid) => [...m.log].reverse().find((e) => e.pid === pid && !e.ok);
  return (
    <div className="boom-panel mines-panel">
      <div className="boom-top">
        <h2>💣 {q?.text || 'שדה מוקשים'}</h2>
        <span className={`badge ${m.final ? 'badge-boom-final' : 'badge-boom-duel'}`}>
          {m.final ? 'מכריע את המנצחים בפרק' : `דו־קרב בונוס · ${m.drawn ? 'שחקנים מוגרלים' : 'המובילים בפרק'}`}
        </span>
        <div className="boom-target">
          🔥 <b>{tot.safe_found}/{tot.safe}</b> נכונות · ❄ {tot.mines_found}/{tot.mines} מוקשים · 🏆 {fmt(m.points)} נק׳ לשורדים
        </div>
      </div>
      {!res && state.stage === 'boom' && (
        <p className="mines-now">
          {m.end_at != null ? 'הלוח נגמר – עוד רגע מחלקים את הנקודות…'
            : cur ? <>📞 בתור: <b>{cur.name}</b>{soon ? ' · מתחיל עוד רגע' : left != null ? ` · ${left} שניות` : ''}</>
              : 'מתחילים…'}
          <small> · {(MINES_TURNS[m.mode] || MINES_TURNS.order).label} · {m.sec} שניות לכל תור · {m.deck_left} עוד במאגר</small>
        </p>
      )}
      <div className="mines-host">
        <div className="mh-board" aria-label="הלוח (רק אתם רואים מה מוקש)">
          {m.board.map((c, k) => (
            <div key={k} className={`mh-tile ${!c ? 'empty' : c.ok ? 'ok' : 'mine'}`} title={c && !c.ok && c.why ? c.why : undefined}>
              <span>{k + 1}</span>{c ? c.text : '—'}
            </div>
          ))}
        </div>
        <ol className="mh-log">
          {[...m.log].reverse().map((e, i) => (
            <li key={m.log.length - i} className={e.ok ? 'ok' : 'mine'}>
              <b>{e.timeout ? '⏱ לא הקיש בזמן' : `${e.ok ? '🔥' : '❄'} ${e.text}`}</b>
              <span>{byId[e.pid]?.name || ''}{e.slot != null ? ` · מקש ${e.slot + 1}` : ''}</span>
            </li>
          ))}
          {!m.log.length && <li className="muted">עוד לא נחשפה אף תשובה</li>}
        </ol>
      </div>
      <div className="boom-cards">
        {m.players.map((pid, i) => {
          const p = byId[pid];
          if (!p) return null;
          const out = !m.alive.includes(pid);
          const won = res && res.survivors.includes(pid);
          const o = out ? outOf(pid) : null;
          return (
            <div key={pid} className={`boom-card ${out ? 'out' : ''} ${won ? 'win' : ''} ${pid === m.cur && !res ? 'turn' : ''}`}>
              <div className="bc-head">
                <Avatar avatar={p.avatar} name={p.name} size={44} />
                <div className="bc-name">
                  <b>{m.mode === 'order' ? `${i + 1}. ` : ''}{p.name}</b>
                  <small>{won ? `🏆 שרד/ה · +${fmt(res.share)}` : out ? (o?.timeout ? '⏱ לא הקיש בזמן – קפא' : '❄ עלה על מוקש') : `🔥 ${found(pid)} נכונות${m.turns?.[pid] ? ` · ${m.turns[pid]} תורות` : ''}`}</small>
                </div>
                {pid === m.cur && !res && left != null && !soon && <span className={`bc-clock ${left <= 3 ? 'urgent' : ''}`}>{left}</span>}
              </div>
            </div>
          );
        })}
      </div>
      {res && state.stage === 'boom_end' && (
        <div className="alert alert-ok" style={{ marginTop: 10 }}>
          שדה המוקשים הסתיים – {res.survivors.length ? <><b>{res.survivors.length}</b> שורדים קיבלו <b>{fmt(res.share)}</b> נקודות כל אחד (נספרות גם בניקוד הפרק)</> : 'אף אחד לא שרד'}.
          {' '}בלחיצה הבאה כל מי שלא השתתף או קפא חוזר לשחק.
        </div>
      )}
      <p className="hint" style={{ marginTop: 10 }}>
        השדה רץ לבד: בכל תור מי שבתור מקיש בטלפון ספרה 1–9. תשובה נכונה – ממשיך; מוקש, או לא הקיש בזמן – קופא.
        כשכל התשובות הנכונות נמצאו – השורדים מתחלקים בנקודות. הלוח עם הצבעים (🔥 נכונה / ❄ מוקש) – רק אצלכם.
      </p>
    </div>
  );
}

// ---------- שאלה קבוצתית (אש נגד קרח): לפני הסבב, בזמן הסבב והתוצאה ----------
// המגמה כאן אובייקטיבית (▲ התקרב לתשובה). בטלפון של הקרח המילים הפוכות – זה רק בהשמעה
const TEAM_TREND = { warmer: { t: 'התקרב', i: '▲', c: 'warmer' }, colder: { t: 'התרחק', i: '▼', c: 'colder' }, same: { t: 'אותו דבר', i: '＝', c: 'same' } };
const pct = (h) => `${Math.round((Number(h) || 0) * 100)}%`;
const guessVal = (o) => o?.value ?? o?.text;
// ניחוש לתצוגה: מספר מעוצב, או מילה (אם הגיע כרצף מקשים – האותיות שעל המקשים)
function teamGuessText(tm, v) {
  if (v == null || v === '') return '—';
  if (tm?.kind !== 'word') return Number.isFinite(Number(v)) ? fmtNum(v) : String(v);
  const s = String(v);
  if (/^[1-9]+$/.test(s) && Array.isArray(tm.tiles)) return withFinal([...s].map((d) => tm.tiles[Number(d) - 1] || '?'));
  return s;
}

// סימון הקבוצה ליד שם שחקן
function TeamMark({ team }) {
  const t = TEAM[team];
  if (!t) return null;
  return <span className={`team-mark is-${team}`} title={t.name}>{t.icon}</span>;
}

// מילת החום כפי שהקבוצה שומעת אותה (באש מחפשים חום, בקרח – קור)
function BandChip({ team, heat }) {
  const w = teamBandWord(team, heat);
  return <span className="tb-chip" style={{ '--c': TEAM_WORD_COLOR[w] || '#1F8A4C' }}>{w}</span>;
}

// לוח 9 האותיות של מילה קבוצתית (רק אצל המנחה: מה במילה, מה מסיח ומה כבר נעלם)
function TeamTiles({ tm }) {
  if (!Array.isArray(tm?.tiles)) return null;
  const inWord = new Set(tm.ans || []);
  return (
    <div className="tr-tiles" dir="ltr" aria-label="הלוח: 9 האותיות על המקשים">
      {tm.tiles.map((l, i) => {
        const rm = tm.removed?.[i] ?? tm.removed?.[String(i)];
        return (
          <span
            key={i} className={`tk-tile ${inWord.has(i) ? 'is-word' : 'is-decoy'} ${rm ? 'is-removed' : ''}`}
            title={rm ? `נעלמה${TEAM[rm.by] ? ` – לטובת ${TEAM[rm.by].name}` : ''}` : inWord.has(i) ? 'אות מהמילה' : 'אות מסיחה'}
          >
            <span className="tk-key">{i + 1}</span><b>{l}</b>
          </span>
        );
      })}
    </div>
  );
}

function TeamRoundPanel({ state, byId, now, busy, act }) {
  const { question: q, stage } = state;
  const tm = state.team || null;
  const kind = tm?.kind || (q?.type === 'team_word' ? 'word' : 'number');
  const running = stage === 'team';
  const ended = stage === 'team_end';
  const res = tm?.result || null;
  const score = state.teams?.score || {};
  const sec = tm?.sec ?? q?.time_limit_sec ?? 90;
  const points = tm?.points ?? q?.team_points ?? 100;
  const bonus = tm?.bonus ?? q?.hit_bonus ?? 50;
  const answer = tm?.answer ?? q?.answer_value;
  const word = tm?.word ?? q?.word ?? '';
  const unit = tm?.unit ?? q?.unit ?? '';
  const range = tm?.range ?? (q?.range_min != null && q?.range_max != null ? { min: q.range_min, max: q.range_max } : null);
  const burn = tm?.burn_sec ?? q?.burn_sec ?? 0;
  const left = running && tm?.end_at ? Math.max(0, Math.ceil((tm.end_at - now) / 1000)) : null;
  const burnIn = running && tm?.next_burn_at ? Math.max(0, Math.ceil((tm.next_burn_at - now) / 1000)) : null;
  const inRound = tm?.players || [];
  const members = (t) => inRound.filter((pid) => byId[pid]?.team === t);
  const guessedIn = (t) => members(t).filter((pid) => tm?.last?.[pid] ?? tm?.last?.[String(pid)]).length;
  const best = tm?.best || {};
  const bf = best.fire?.heat ?? -1;
  const bi = best.ice?.heat ?? -1;
  const lead = bf === bi ? null : bf > bi ? 'fire' : 'ice';
  const winName = res?.pid != null ? byId[res.pid]?.name : null;
  // ניחוש קבוצתי (docs/SPEC-modes.md §6): ניחוש אחד לכל שחקן, ציון הקבוצה = ממוצע הנקודות של חבריה
  const single = Boolean(tm?.single);
  const avgOf = (t) => res?.teams?.[t]?.avg;
  const answeredOf = (t) => tm?.answered?.[t] ?? guessedIn(t);
  const sizeOf = (t) => tm?.sizes?.[t] ?? members(t).length;
  // הלוח: מהסבב החי, ואם אין – מהשאלה (question.board)
  const tmT = tm && !Array.isArray(tm.tiles) && Array.isArray(q?.board?.tiles) ? { ...tm, tiles: q.board.tiles } : tm;
  // מה מקישים: מהלוח החי, ולפני שהסבב נפתח – מקוד התשובה הקבוע של השאלה (אם יש)
  const keys = kind === 'word' && Array.isArray(tm?.ans) ? tm.ans.map((i) => i + 1).join('')
    : kind === 'word' ? wordKeys(word, tmT?.tiles) || tm?.code || q?.code || null : null;
  return (
    <div className="boom-panel team-live">
      <div className="boom-top">
        <h2>{QTYPES[typeOf(q?.type)]?.icon || '🔥'} {q?.text || (kind === 'word' ? 'מילה קבוצתית' : 'מספר קבוצתי')}</h2>
        <span className="badge badge-team">{single ? '🔥 ניחוש קבוצתי ❄ · ניחוש אחד לכל שחקן · לא מדיחה' : '🔥 אש נגד קרח ❄ · לא מדיחה'}</span>
        <div className="boom-target">
          {kind === 'word'
            ? <>🎯 המילה: <b dir="auto">{word || '—'}</b>{keys && <> · מקישים <b dir="ltr">{keys}</b></>}</>
            : <>🎯 התשובה: <b>{answer != null && answer !== '' ? fmtNum(answer) : '—'}</b>{unit ? ` ${unit}` : ''}</>}
          {' '}<small>(רק אתם רואים)</small>
        </div>
      </div>

      <p className="tr-meta">
        <span>⏱ <b>{sec}</b> שניות לסבב</span>
        {single
          ? <span>🏆 ציון הקבוצה = <b>ממוצע הנקודות</b> של חבריה (מי שלא ניחש = 0) · הממוצע הגבוה לוקח</span>
          : <span>🏆 <b>{fmt(points)}</b> נק׳ לכל מי שניחש בקבוצה המנצחת</span>}
        {bonus > 0 && !single && <span>🎯 +<b>{fmt(bonus)}</b> למי שפוגע</span>}
        {kind === 'number' && range && <span>↔ בין {fmtNum(range.min)} ל-{fmtNum(range.max)}</span>}
        {kind === 'word' && <span>🔤 {tm?.length ?? [...word].length} אותיות{burn > 0 ? ` · אות מסיחה נעלמת כל ${burn} שניות` : ''}</span>}
      </p>

      {kind === 'word' && (Array.isArray(tmT?.tiles)
        ? <TeamTiles tm={Array.isArray(tmT.ans) || !keys ? tmT : { ...tmT, ans: [...String(keys)].map((d) => Number(d) - 1) }} />
        : <p className="hint">הלוח (9 אותיות מעורבבות על המקשים) נבנה ברגע שהסבב נפתח.</p>)}

      {running && (
        <div className="tr-live">
          <span className={`tr-clock ${left != null && left <= 10 ? 'urgent' : ''}`}>
            <b>{left ?? '—'}</b><small>שניות נשארו</small>
          </span>
          <span className="tr-count">
            {single
              ? <>ענו: 🔥 <b>{answeredOf('fire')}</b>/{sizeOf('fire')} · ❄ <b>{answeredOf('ice')}</b>/{sizeOf('ice')}</>
              : <><b>{fmt(tm?.guesses ?? 0)}</b> ניחושים · <b>{tm?.guessed ?? 0}</b>/{inRound.length} שחקנים ניחשו</>}
            {burnIn != null && <small> · אות נעלמת בעוד {burnIn} שנ׳</small>}
          </span>
          <span className="tr-btns">
            <button type="button" className="btn btn-outline" disabled={busy} title="הארכת הסבב החי ב-30 שניות" onClick={(e) => { e.currentTarget.blur(); act('team/extend', { sec: 30 }); }}>
              +30 שניות
            </button>
            <button
              type="button" className="btn btn-primary" disabled={busy}
              onClick={(e) => { e.currentTarget.blur(); act('reveal', undefined, single ? 'לסיים את הסבב עכשיו? מי שלא ניחש מקבל 0, והקבוצה עם הממוצע הגבוה – מנצחת.' : 'לסיים את הסבב עכשיו? הקבוצה שהניחוש שלה הכי קרוב – מנצחת.'); }}
            >🏁 סיום הסבב והכרעה</button>
          </span>
        </div>
      )}

      {(running || ended) && tm && (
        <div className="tr-teams">
          {TEAM_KEYS.map((t) => {
            const b = best[t];
            const win = ended && res?.team === t;
            return (
              <div key={t} className={`tr-team is-${t} ${win ? 'win' : ''} ${running && lead === t ? 'lead' : ''}`}>
                <div className="tr-team-h">
                  <b>{TEAM[t].icon} {TEAM[t].name}</b>
                  {running && lead === t && <span className="tr-lead">מובילה</span>}
                  {win && <span className="tr-lead">🏆 לקחה את הסבב</span>}
                  <small>{answeredOf(t)}/{sizeOf(t)} ניחשו</small>
                </div>
                {single && ended && avgOf(t) != null ? (
                  <div className="tr-best">
                    <b className="tr-pct">ממוצע {fmt(avgOf(t))}</b>
                    <small>ציון הקבוצה – נכנס לטבלת הערב לכל מי שניחש</small>
                  </div>
                ) : b ? (
                  <div className="tr-best">
                    <span className="tr-best-v" dir="auto">{teamGuessText(tm, guessVal(b))}</span>
                    <BandChip team={t} heat={b.heat} />
                    <b className="tr-pct">{pct(b.heat)}</b>
                    <small>הכי קרוב: {byId[b.pid]?.name || '—'}</small>
                  </div>
                ) : <div className="tr-best muted">עוד אין ניחוש</div>}
              </div>
            );
          })}
        </div>
      )}

      {(running || ended) && tm?.log?.length > 0 && (
        <ol className="tr-log" aria-label="הניחושים האחרונים">
          {[...tm.log].reverse().map((e) => {
            const tr = TEAM_TREND[e.trend];
            return (
              <li key={e.seq ?? `${e.pid}-${e.at}`} className={`is-${e.team} ${e.exact ? 'hit' : ''}`}>
                <TeamMark team={e.team} />
                <b className="tr-log-name">{byId[e.pid]?.name || '—'}</b>
                <span className="tr-log-v" dir="auto">{teamGuessText(tm, guessVal(e))}</span>
                {e.exact ? <span className="tb-chip" style={{ '--c': '#1F8A4C' }}>🎯 פגיעה!</span>
                  : <><BandChip team={e.team} heat={e.heat} /><small>{pct(e.heat)}</small></>}
                {tr && !e.exact && <span className={`trend ${tr.c}`}>{tr.i} {tr.t}</span>}
              </li>
            );
          })}
        </ol>
      )}

      {ended && res && single && (
        <div className={`tr-result is-${res.team || 'none'}`}>
          {res.team
            ? <b>{TEAM[res.team].icon} {TEAM[res.team].name} לקחה את הסבב – הממוצע הגבוה יותר!</b>
            : <b>🔥 תיקו ❄ – לשתי הקבוצות אותו ממוצע (אין קבוצה מנצחת בסבב)</b>}
          <span>ממוצע: 🔥 <b>{fmt(avgOf('fire') ?? 0)}</b> · ❄ <b>{fmt(avgOf('ice') ?? 0)}</b>{res.timeout ? ' · ⏱ נגמר הזמן' : ' · כולם ניחשו'}</span>
          <span className="tr-score">תוצאת הסבבים: 🔥 <b>{score.fire ?? 0}</b> : <b>{score.ice ?? 0}</b> ❄</span>
          {tm?.final && <small>זו הייתה השאלה הקבוצתית האחרונה – המסך מציג עכשיו את ניצחון הקבוצה.</small>}
        </div>
      )}
      {ended && res && !single && (
        <div className={`tr-result is-${res.team || 'none'}`}>
          {res.team ? (
            <>
              <b>{TEAM[res.team].icon} {TEAM[res.team].name} לקחה את הסבב!</b>
              <span>
                {res.timeout
                  ? <>נגמר הזמן – הניחוש הכי קרוב: <b>{teamGuessText(tm, res.value)}</b> ({pct(res.heat)}){winName ? ` של ${winName}` : ''}</>
                  : <>🎯 {winName || 'שחקן'} פגע/ה: <b>{teamGuessText(tm, res.value)}</b></>}
              </span>
              <span>+{fmt(res.points ?? points)} לכל מי שניחש בקבוצה{!res.timeout && winName ? ` · +${fmt(res.bonus ?? bonus)} בונוס ל${winName}` : ''} · לטבלת הערב</span>
            </>
          ) : <b>אף אחד לא ניחש – אין קבוצה מנצחת בסבב (אין נקודות)</b>}
          <span className="tr-score">תוצאת הסבבים: 🔥 <b>{score.fire ?? 0}</b> : <b>{score.ice ?? 0}</b> ❄</span>
          {tm?.final && <small>זו הייתה השאלה הקבוצתית האחרונה – המסך מציג עכשיו את ניצחון הקבוצה.</small>}
        </div>
      )}

      <p className="hint" style={{ marginTop: 10 }}>
        {single
          ? (running
            ? <>הסבב רץ לבד: כל שחקן מנחש בטלפון <b>פעם אחת</b>{kind === 'word' ? ' (מקיש את מספרי המקשים של האותיות)' : ''}. הסבב נגמר כשכולם ניחשו או בסוף הזמן;
              מנצחת הקבוצה עם ממוצע הנקודות הגבוה (מי שלא ניחש = 0). המסך לא מראה חום עד הסוף – רק כמה ענו.</>
            : ended ? <>בלחיצה הבאה – הפריט הבא במשחק. כל מי שניחש מקבל בטבלת הערב את ציון הקבוצה שלו; השאלה לא מדיחה.</>
              : <>בפתיחת הסבב כל השחקנים{state.teams?.who === 'active' ? ' הפעילים בפרק' : ''} מנחשים בטלפון פעם אחת{kind === 'word' ? ' (מקישים את מספרי המקשים של האותיות)' : ''}.
                את הקבוצות אפשר לסדר בלוח "קבוצות" למטה – עד שהסבב נפתח.</>)
          : running
          ? <>הסבב רץ לבד: כל שחקן מנחש בטלפון שוב ושוב ושומע {kind === 'word' ? 'כמה קרוב הוא למילה' : 'כמה קרוב הוא למספר'} – באש מחפשים חום, בקרח מחפשים קור.
            פגיעה מדויקת מסיימת מיד; אחרת, בסוף הזמן מנצחת הקבוצה עם הניחוש הכי קרוב.</>
          : ended ? <>בלחיצה הבאה – הפריט הבא במשחק. השאלה הקבוצתית לא מדיחה, והנקודות נכנסות רק לטבלת הערב.</>
            : <>בפתיחת הסבב כל השחקנים{state.teams?.who === 'active' ? ' הפעילים בפרק' : ''} מנחשים בטלפון שוב ושוב{kind === 'word' ? ' (מקישים את מספרי המקשים של האותיות)' : ''}, עד פגיעה או עד סוף הזמן.
              את הקבוצות אפשר לסדר בלוח "קבוצות" למטה – עד שהסבב נפתח.</>}
      </p>
    </div>
  );
}

// ---------- לוח הקבוצות: שיבוץ, הגרלה, אופן החלוקה ומסך הקבוצות ----------
function TeamsPanel({ state, players, waiting, busy, act }) {
  const t = state.teams;
  const [open, setOpen] = useState(true);
  const { stage } = state;
  const locked = stage === 'team';   // בזמן סבב פעיל אי אפשר להעביר שחקנים
  const ended = state.game.status === 'ended';
  const off = busy || locked || ended;
  const mode = TEAM_MODES[t.mode] ? t.mode : 'auto';
  const who = TEAM_WHO[t.who] ? t.who : 'all';
  const people = [
    ...players.map((p) => ({ ...p, pre: false })),
    ...waiting.filter((w) => !players.some((p) => p.id === w.id)).map((w) => ({ ...w, pre: true })),
  ];
  const inTeam = (k) => people.filter((p) => p.team === k);
  const none = people.filter((p) => !TEAM[p.team]);
  const score = t.score || {};
  const move = (e, ids, team) => { e.currentTarget.blur(); act('teams/move', { player_ids: ids, team }); };
  const run = (e, action, body, confirmText) => { e.currentTarget.blur(); act(action, body, confirmText); };
  // מסך הקבוצות – בין שאלות בלבד (לא בזמן מענה, הצגה או סבב)
  const busyStage = PRE.includes(stage) || TIMED.includes(stage) || ['boom', 'team'].includes(stage);
  const canShow = state.game.status === 'live' && (t.show || !busyStage);
  return (
    <div className={`card teams-panel ${locked ? 'is-locked' : ''}`}>
      <div className="tp-head">
        <h2>🔥 קבוצות ❄</h2>
        <span className="tp-score" title="כמה סבבים כל קבוצה לקחה">
          <span className="is-fire">🔥 <b>{score.fire ?? 0}</b></span>
          <span className="tp-colon">:</span>
          <span className="is-ice"><b>{score.ice ?? 0}</b> ❄</span>
        </span>
        <small className="tp-played">{t.played ?? 0} מתוך {t.total ?? 0} שאלות קבוצתיות</small>
        <button type="button" className="link-btn tp-skip tp-toggle" aria-expanded={open} onClick={(e) => { e.currentTarget.blur(); setOpen(!open); }}>
          {open ? 'הסתרה ▴' : 'הצגה ▾'}
        </button>
      </div>

      <Fold className="tp-body">{open && (
        <>
          <div className="tp-settings">
            <div className="tp-set">
              <span className="tp-lbl">חלוקה לקבוצות:</span>
              <div className="seg small" role="radiogroup" aria-label="חלוקה לקבוצות">
                {Object.entries(TEAM_MODES).map(([k, m]) => (
                  <button
                    key={k} type="button" role="radio" aria-checked={mode === k} title={m.desc}
                    className={`tp-skip ${mode === k ? 'on' : ''}`} disabled={busy || ended}
                    onClick={(e) => { if (mode !== k) run(e, 'teams/mode', { mode: k }); }}
                  >{m.icon} {m.short || m.label}</button>
                ))}
              </div>
            </div>
            <div className="tp-set">
              <span className="tp-lbl">מי משחק:</span>
              <div className="seg small" role="radiogroup" aria-label="מי משחק בשאלות הקבוצתיות">
                {Object.entries(TEAM_WHO).map(([k, w]) => (
                  <button
                    key={k} type="button" role="radio" aria-checked={who === k} title={w.desc}
                    className={`tp-skip ${who === k ? 'on' : ''}`} disabled={busy || ended}
                    onClick={(e) => { if (who !== k) run(e, 'teams/mode', { who: k }); }}
                  >{w.label}</button>
                ))}
              </div>
            </div>
            <p className="hint tp-desc">{TEAM_MODES[mode].desc} {TEAM_WHO[who].desc}</p>
          </div>

          <div className="tp-actions">
            <button
              type="button" className="btn btn-outline btn-sm tp-skip" disabled={off || people.length < 2}
              title="חלוקה אקראית של כל השחקנים לשתי קבוצות שוות"
              onClick={(e) => run(e, 'teams/shuffle', { how: 'random' }, 'להגריל עכשיו את כל השחקנים לשתי קבוצות שוות? השיבוץ הנוכחי יוחלף.')}
            >🎲 הגרלה עכשיו</button>
            <button
              type="button" className="btn btn-outline btn-sm tp-skip" disabled={off || people.length < 2}
              title="הראשון לאש, השני לקרח, וכן הלאה – לפי סדר ההצטרפות"
              onClick={(e) => run(e, 'teams/shuffle', { how: 'join' }, 'לחלק את כל השחקנים לסירוגין לפי סדר ההצטרפות? השיבוץ הנוכחי יוחלף.')}
            >↔ לפי סדר ההצטרפות</button>
            <button
              type="button" className={`btn btn-sm tp-skip ${t.show ? 'btn-primary' : 'btn-outline'}`} aria-pressed={Boolean(t.show)}
              disabled={busy || !canShow}
              title={canShow ? 'מסך הקבוצות באולם – כדי שכל אחד יראה באיזו קבוצה הוא' : 'אפשר להציג בין שאלות (לא בזמן מענה או סבב)'}
              onClick={(e) => run(e, 'teams/show', { show: !t.show })}
            >🖥 {t.show ? 'הסתרת הקבוצות מהמסך' : 'הצגת הקבוצות במסך'}</button>
          </div>

          {locked && <p className="tp-lock">⛔ בזמן סבב פעיל אי אפשר להעביר שחקנים – רק לפניו או אחריו.</p>}

          <div className="tp-cols">
            {TEAM_KEYS.map((k) => {
              const list = inTeam(k);
              const other = k === 'fire' ? 'ice' : 'fire';
              return (
                <div key={k} className={`tp-col is-${k}`}>
                  <div className="tp-col-h"><span>{TEAM[k].icon} {TEAM[k].name}</span><b>{list.length}</b></div>
                  <ul className="tp-chips">
                    {list.map((p) => (
                      <li key={p.id} className={`tp-chip ${p.pre ? 'is-pre' : ''}`}>
                        <button
                          type="button" className="tp-move tp-skip" disabled={off}
                          title={`${p.name}${p.pre ? ' · נרשם/ה מראש ועוד לא התקשר/ה' : ''} – לחיצה מעבירה ל${TEAM[other].name}`}
                          onClick={(e) => move(e, [p.id], other)}
                        >
                          <Avatar avatar={p.avatar} name={p.name} size={22} />
                          <span className="tp-name">{p.name}</span>
                          {p.pre && <small aria-label="נרשם מראש">⏳</small>}
                          <i className="tp-to-other" aria-hidden>→{TEAM[other].icon}</i>
                        </button>
                        {mode === 'manual' && (
                          <button
                            type="button" className="tp-x tp-skip" disabled={off} title="הוצאה מהקבוצה (חזרה לממתינים לשיבוץ)"
                            aria-label={`הוצאת ${p.name} מהקבוצה`} onClick={(e) => move(e, [p.id], null)}
                          >×</button>
                        )}
                      </li>
                    ))}
                    {!list.length && <li className="tp-empty">אין עדיין שחקנים</li>}
                  </ul>
                </div>
              );
            })}
          </div>

          {none.length > 0 && (
            <div className="tp-none">
              <div className="tp-col-h">
                <span>⏳ ממתינים לשיבוץ</span><b>{none.length}</b>
                {none.length > 1 && (
                  <button
                    type="button" className="link-btn tp-skip" disabled={off}
                    title="כל הממתינים נכנסים לקבוצות לסירוגין, כך שהקבוצות יישארו שוות"
                    onClick={(e) => {
                      // לסירוגין, החל מהקבוצה הקטנה
                      const f = inTeam('fire').length;
                      const i = inTeam('ice').length;
                      const first = f <= i ? 'fire' : 'ice';
                      const second = first === 'fire' ? 'ice' : 'fire';
                      const a = none.filter((_, n) => n % 2 === 0).map((p) => p.id);
                      const b = none.filter((_, n) => n % 2 === 1).map((p) => p.id);
                      e.currentTarget.blur();
                      act('teams/move', { player_ids: a, team: first }).then(() => (b.length ? act('teams/move', { player_ids: b, team: second }) : null));
                    }}
                  >שיבוץ כולם לסירוגין</button>
                )}
              </div>
              <ul className="tp-chips">
                {none.map((p) => (
                  <li key={p.id} className={`tp-chip tp-wait ${p.pre ? 'is-pre' : ''}`}>
                    <Avatar avatar={p.avatar} name={p.name} size={22} />
                    <span className="tp-name">{p.name}</span>
                    {p.pre && <small aria-label="נרשם מראש">⏳</small>}
                    <button type="button" className="tp-to is-fire tp-skip" disabled={off} title={`ל${TEAM.fire.name}`} onClick={(e) => move(e, [p.id], 'fire')}>🔥</button>
                    <button type="button" className="tp-to is-ice tp-skip" disabled={off} title={`ל${TEAM.ice.name}`} onClick={(e) => move(e, [p.id], 'ice')}>❄</button>
                  </li>
                ))}
              </ul>
              {mode === 'manual' && <p className="hint">מי שלא ישובץ עד שהשאלה הקבוצתית נפתחת – ייכנס לבד לקבוצה הקטנה.</p>}
            </div>
          )}

          <p className="hint tp-foot">
            לחיצה על שחקן מעבירה אותו לקבוצה השנייה{people.some((p) => p.pre) ? ' · ⏳ נרשם מראש ועוד לא התקשר' : ''}.
            {mode === 'draw' ? ' לפני כל פרק / שאלה קבוצתית המערכת מגרילה מחדש.' : mode === 'draw_once' ? (t.drawn_once ? ' הקבוצות הוגרלו – הן נשארות עד סוף המשחק.' : ' בפעם הראשונה שמגיעים לחלק הקבוצתי המערכת תגריל את הקבוצות.') : ''} הנקודות הקבוצתיות נכנסות לטבלת הערב בלבד.
          </p>
        </>
      )}</Fold>
    </div>
  );
}

// ---------- סוף פרק ----------
function ChapterEnd({ state, byId }) {
  const { chapter, boom } = state;
  const winnerId = chapter?.winner_id ?? boom?.winner_id;
  const w = byId[winnerId];
  const more = chapter && chapter.number < chapter.count;
  // שדה מוקשים שהכריע את הפרק: כל השורדים מנצחים
  const many = (chapter?.winners || []).map((id) => byId[id]).filter(Boolean);
  const share = state.question?.type === 'mines' ? state.mines?.result?.share : null;
  return (
    <div className="host-stage chapter-end">
      <p className="ce-label">פרק {chapter?.number} הסתיים{boom?.target != null ? ` · המספר היה ${boom.target}` : ''}</p>
      {many.length > 1 ? (
        <div className="ce-winners">
          {many.map((p) => (
            <div key={p.id} className="ce-winner">
              <Avatar avatar={p.avatar} name={p.name} size={64} />
              <b>{p.name}</b>
            </div>
          ))}
          <span className="ce-winners-note">מנצחי הפרק 🏆 – שרדו בשדה המוקשים{share != null ? ` · +${fmt(share)} לכל אחד` : ''}</span>
        </div>
      ) : w ? (
        <div className="ce-winner">
          <Avatar avatar={w.avatar} name={w.name} size={88} />
          <b>{w.name}</b>
          <span>מנצח/ת בפרק 🏆{boom?.bonus ? ` · +${fmt(boom.bonus)}` : share != null ? ` · שדה מוקשים +${fmt(share)}` : ''}</span>
        </div>
      ) : chapter?.team_only && state.teams ? (
        <TeamScore teams={state.teams} note="פרק קבוצתי – בלי מנצח בפרק" />
      ) : <p className="big-note">אין מנצח בפרק</p>}
      <p className="hint">
        {more ? `בפרק הבא כל השחקנים חוזרים והניקוד של הפרק מתאפס. נשארו עוד ${chapter.count - chapter.number} פרקים.` : 'זה היה הפרק האחרון. אפשר לסיים את הערב ולהציג את הפודיום.'}
        {' '}כדאי להציג במסך את טבלת הערב (<kbd>L</kbd>).
      </p>
      <EveningList players={state.players || []} compact />
    </div>
  );
}

// תוצאת הסבבים של הקבוצות (סוף פרק קבוצתי / סוף הערב)
// המנצחת – לפי הנקודות (teams.winner מהשרת; שוויון – לפי הסבבים). מציג גם את הסבבים, ומשפט עידוד אם הם הלכו לקבוצה האחרת
function TeamScore({ teams, note }) {
  const f = teams?.score?.fire ?? 0;
  const i = teams?.score?.ice ?? 0;
  const pts = teams?.points;
  const hasPts = Boolean(pts && (pts.fire || pts.ice));
  const lead = teams?.winner !== undefined ? teams.winner : f === i ? null : f > i ? 'fire' : 'ice';
  const rl = teams?.rounds_lead;
  return (
    <div className="team-score-box">
      {hasPts && <span className="tsb-row"><span className="is-fire">🔥 {TEAM.fire.short} <b>{fmt(pts.fire)}</b></span><span>:</span><span className="is-ice"><b>{fmt(pts.ice)}</b> {TEAM.ice.short} ❄</span><small> נקודות</small></span>}
      <span className={hasPts ? 'tsb-sub' : 'tsb-row'}><span className="is-fire">🔥 <b>{f}</b></span><span>:</span><span className="is-ice"><b>{i}</b> ❄</span><small> סבבים</small></span>
      <small>{lead ? `${TEAM[lead].name} ${note ? 'מובילה' : 'ניצחה'}${hasPts ? ' בנקודות' : ' בשאלות הקבוצתיות'}` : 'שוויון בין הקבוצות'}{note ? ` · ${note}` : ''}</small>
      {hasPts && rl && lead && rl !== lead && <small>{TEAM[rl].name} לקחה יותר סבבים – אבל המנצחת בפועל היא מי שצברה יותר נקודות</small>}
    </div>
  );
}

function Podium({ players, teams = null }) {
  const sorted = sortEvening(players);
  return (
    <div className="host-stage">
      <p className="big-note">הערב הסתיים 🏆</p>
      {teams && (teams.played ?? 0) > 0 && <TeamScore teams={teams} />}
      <div className="final-podium">
        {sorted.slice(0, 3).map((p, i) => (
          <div key={p.id} className={`fp fp-${i + 1}`}>
            <Avatar avatar={p.avatar} name={p.name} size={i === 0 ? 72 : 56} />
            <b>{p.name}</b>
            <span>{p.chapter_wins ? `${p.chapter_wins} 🏆 · ` : ''}{fmt(p.evening_score)}</span>
          </div>
        ))}
      </div>
      <EveningList players={players} compact />
    </div>
  );
}

// ---------- רשימות שחקנים ----------
// חיפוש שחקן: לפי שם, טלפון (כל חלק מהמספר, גם בפורמט 972) או מספר האייקון. ריק → null (בלי סינון)
const plainEmoji = (s) => String(s ?? '').replace(/️/g, '').trim();
const ICON_NO = new Map(ICONS.map((i) => [plainEmoji(i.e), i.n]));
function playerMatcher(query) {
  const t = String(query || '').trim().toLowerCase();
  if (!t) return null;
  let d = t.replace(/\D/g, '');
  if (d.startsWith('972')) d = `0${d.slice(3)}`;
  const onlyNum = /^[\d\s\-+()]+$/.test(t);
  return (p) => {
    if (String(p.name || '').toLowerCase().includes(t)) return true;
    if (onlyNum && d && String(p.phone || '').replace(/\D/g, '').includes(d)) return true;
    if (onlyNum && d && !p.avatar?.url && ICON_NO.get(plainEmoji(p.avatar?.text)) === Number(d)) return true;
    return !onlyNum && plainEmoji(p.avatar?.text) === plainEmoji(t); // חיפוש לפי האימוג'י עצמו
  };
}
const noMatch = (players, shown) => players.length > 0 && shown.length === 0 && <li className="empty-li">אין שחקנים מתאימים לחיפוש</li>;

function sortEvening(players) {
  return [...players].sort((a, b) => (a.rank != null && b.rank != null
    ? a.rank - b.rank
    : (b.evening_score ?? 0) - (a.evening_score ?? 0) || (b.chapter_wins ?? 0) - (a.chapter_wins ?? 0)));
}

// עריכת שחקן (שם, טלפון, אייקון). blur – שאחרי סגירת החלון רווח יפעיל את המשחק ולא את הכפתור הזה
function EditButton({ player, onEdit }) {
  return (
    <button
      type="button" className="hp-edit" title={`עריכת ${player.name}: שם, טלפון ואייקון`} aria-label={`עריכת ${player.name}`}
      onClick={(e) => { e.currentTarget.blur(); onEdit(player); }}
    >✎</button>
  );
}

// בחירה מרובה (pick = { sel, toggle }, או null כשהבחירה כבויה): תיבת סימון בתחילת השורה, ולחיצה על השורה מסמנת / מבטלת.
// התיבה משתחררת מהמיקוד מיד – כדי שרווח ימשיך להפעיל את המשחק ולא יסמן שוב
const pickCls = (pick, p) => (!pick ? '' : `pickable ${pick.sel.has(p.id) ? 'is-picked' : ''}`);
const pickClick = (pick, p) => (!pick ? undefined : (e) => { if (!e.target.closest('button, input, a, label')) pick.toggle(p.id); });
function PickBox({ pick, player }) {
  if (!pick) return null;
  return (
    <input
      type="checkbox" className="hp-pick" checked={pick.sel.has(player.id)} aria-label={`בחירת ${player.name}`}
      onChange={(e) => { pick.toggle(player.id); e.currentTarget.blur(); }}
    />
  );
}

// רשומים מראש שעוד לא התקשרו. over – המגבלה של החבילה, אם נרשמו יותר ממנה
function WaitingList({ players, open, over, pick = null, onEdit, onRemove }) {
  return (
    <details className="hp-waiting" open={open}>
      <summary>⏳ רשומים מראש, עוד לא התקשרו ({players.length})</summary>
      {over > 0 && <p className="hint">נרשמו יותר מ-{over} המשתתפים שבחבילה. ייכנסו הראשונים שיתקשרו.</p>}
      <ol className="hp-list">
        {players.map((p) => (
          <li key={p.id} className={pickCls(pick, p)} onClick={pickClick(pick, p)}>
            <PickBox pick={pick} player={p} />
            <Avatar avatar={p.avatar} name={p.name} size={28} />
            <span className="hp-name"><b><TeamMark team={p.team} />{p.name}</b><small dir="ltr">{p.phone}</small></span>
            <EditButton player={p} onEdit={onEdit} />
            <button
              type="button" className="hp-edit" title={`הסרת ${p.name} מהמשחק`} aria-label={`הסרת ${p.name} מהמשחק`}
              onClick={(e) => { e.currentTarget.blur(); onRemove(p); }}
            >×</button>
          </li>
        ))}
      </ol>
    </details>
  );
}

// show – סינון החיפוש (null = כולם). בזמן חיפוש מוצג גם הטלפון, כדי לראות למה השחקן נמצא
function ChapterList({ players, show = null, pick = null, responded, elimination, onEdit }) {
  const order = { active: 0, gallery: 1, eliminated: 2, spectator: 3 };
  const justOut = new Set(elimination?.eliminated || []);
  const sorted = [...players].sort((a, b) => (order[a.status] ?? 9) - (order[b.status] ?? 9)
    || (b.chapter_score ?? 0) - (a.chapter_score ?? 0));
  const shown = show ? sorted.filter(show) : sorted;
  return (
    <ol className="hp-list">
      {shown.map((p) => {
        const st = PLAYER_STATUS[p.status] || PLAYER_STATUS.active;
        return (
          <li key={p.id} className={`st-${p.status} ${responded.has(p.id) ? 'answered' : ''} ${justOut.has(p.id) ? 'just-out' : ''} ${pickCls(pick, p)}`} onClick={pickClick(pick, p)}>
            <PickBox pick={pick} player={p} />
            <span className="rank">{p.status === 'active' ? (p.chapter_rank ?? '') : st.icon}</span>
            <span className="hp-avatar">
              <Avatar avatar={p.avatar} name={p.name} size={34} />
              {responded.has(p.id) && <span className="hp-check" title="הגיב">✓</span>}
            </span>
            <span className="hp-name">
              <b><TeamMark team={p.team} />{p.name}</b>
              <small>
                <span className={`st-label st-${p.status}`}>{st.label}</span>
                {p.eliminated_at != null && p.status !== 'active' && <span>· בשאלה {p.eliminated_at}</span>}
                {show && p.phone && <span dir="ltr"> · {p.phone}</span>}
              </small>
            </span>
            <b className="hp-score" title="ניקוד בפרק">{fmt(p.chapter_score)}</b>
            <EditButton player={p} onEdit={onEdit} />
          </li>
        );
      })}
      {players.length === 0 && <li className="empty-li">עוד לא הצטרפו שחקנים</li>}
      {noMatch(players, shown)}
    </ol>
  );
}

// מחוברים עכשיו בטלפון (לפי השיחות הפעילות בימות)
function OnlineList({ players, show = null, pick = null, onEdit }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 5000); return () => clearInterval(t); }, []);
  const sorted = [...players].sort((a, b) => Number(b.online) - Number(a.online) || String(a.name).localeCompare(String(b.name), 'he'));
  const shown = show ? sorted.filter(show) : sorted;
  return (
    <ol className="hp-list online">
      {shown.map((p) => {
        const st = PLAYER_STATUS[p.status] || PLAYER_STATUS.active;
        return (
          <li key={p.id} className={`${p.online ? 'is-online' : 'is-offline'} ${pickCls(pick, p)}`} onClick={pickClick(pick, p)}>
            <PickBox pick={pick} player={p} />
            <span className="rank" title={p.online ? 'מחובר' : 'לא בשיחה'}>{p.online ? '🟢' : '⚪'}</span>
            <Avatar avatar={p.avatar} name={p.name} size={34} />
            <span className="hp-name">
              <b><TeamMark team={p.team} />{p.name}</b>
              <small>
                <span className={`st-label st-${p.status}`}>{st.label}</span>
                {p.phone && <span dir="ltr"> · {p.phone}</span>}
              </small>
            </span>
            <small className="hp-since">{p.online ? sinceText(p.online_since, now) : 'לא בשיחה'}</small>
            <EditButton player={p} onEdit={onEdit} />
          </li>
        );
      })}
      {players.length === 0 && <li className="empty-li">עוד לא הצטרפו שחקנים</li>}
      {noMatch(players, shown)}
    </ol>
  );
}

function EveningList({ players, show = null, compact = false, pick = null, onEdit = null }) {
  // המקום בטבלה נקבע לפני הסינון – כך שבחיפוש רואים את המקום האמיתי
  const sorted = sortEvening(players).map((p, i) => ({ ...p, rank: p.rank ?? i + 1 }));
  const shown = show ? sorted.filter(show) : sorted;
  return (
    <ol className={`hp-list evening ${compact ? 'compact' : ''}`}>
      {shown.map((p) => (
        <li key={p.id} className={pickCls(pick, p)} onClick={pickClick(pick, p)}>
          <PickBox pick={pick} player={p} />
          <span className="rank">{p.rank}</span>
          <Avatar avatar={p.avatar} name={p.name} size={compact ? 28 : 34} />
          <span className="hp-name"><b><TeamMark team={p.team} />{p.name}</b>{show && p.phone && <small dir="ltr">{p.phone}</small>}</span>
          <span className="wins" title="ניצחונות בפרקים">{p.chapter_wins ? `🏆×${p.chapter_wins}` : ''}</span>
          <b className="hp-score" title="ניקוד הערב">{fmt(p.evening_score)}</b>
          {onEdit && <EditButton player={p} onEdit={onEdit} />}
        </li>
      ))}
      {players.length === 0 && <li className="empty-li">עוד לא הצטרפו שחקנים</li>}
      {noMatch(players, shown)}
    </ol>
  );
}
