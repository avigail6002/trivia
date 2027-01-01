import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { useGameState } from '../live.js';
import { useConfirm } from '../components/ConfirmDialog.jsx';
import { useToast } from '../components/Toast.jsx';
import { primaryFor, resumeStep, secondaryFor } from '../admin/hostFlow.js';
import { sound } from './sound.js';
import OnlinePanel from './OnlinePanel.jsx';

// שליטה במשחק ישירות ממסך ההקרנה – רק כשהמחשב מחובר כמנהלת או כבעל המשחק.
// פס כפתורים שקוף בתחתית (מתגלה בתנועת עכבר) + קיצורי מקלדת:
// רווח/Enter/←/PageDown – הפעולה הבאה · →/PageUp – חזרה לשאלה הקודמת (כמו בלוח המנחה)
// S – סגירה וחשיפה מיד · P – השהיה/המשך · M – תפריט (התחלה מחדש, סיום הערב, לוח המנחה)
// L – טבלה · A – בחירת אייקונים · R – אוטומטי · Esc – הסתרת טבלה/אייקונים · ? – עזרה
export default function ScreenRemote({ id }) {
  const [admin, setAdmin] = useState(false);
  useEffect(() => {
    // מנהלת, או בעל המשחק המחובר (הגישה למשחק נבדקת בשרת)
    api('/api/me').then((r) => {
      if (r.admin) setAdmin(true);
      else if (r.account) api(`/api/games/${id}`).then(() => setAdmin(true)).catch(() => {});
    }).catch(() => {});
  }, [id]);
  return admin ? <Remote id={id} /> : null;
}

const TIMED = ['open', 'est_open'];

function Remote({ id }) {
  const confirm = useConfirm();
  const toast = useToast();
  const { state, setState, reload, serverNow } = useGameState(`/api/games/${id}/host`, id);
  const [busy, setBusy] = useState(false);
  const [awake, setAwake] = useState(true);
  const [help, setHelp] = useState(false);
  const [menu, setMenu] = useState(false);
  const [online, setOnline] = useState(false);
  const busyRef = useRef(false);
  const keyHandler = useRef(() => {});

  // הפס מתעמעם אחרי 3 שניות בלי תנועת עכבר
  useEffect(() => {
    let t;
    const wake = () => { setAwake(true); clearTimeout(t); t = setTimeout(() => setAwake(false), 3000); };
    wake();
    window.addEventListener('mousemove', wake);
    return () => { window.removeEventListener('mousemove', wake); clearTimeout(t); };
  }, []);

  const act = async (action, body, confirmText) => {
    if (!action || busyRef.current) return;
    if (confirmText && !(await confirm({ title: 'לאשר את הפעולה?', text: confirmText, ok: 'כן, להמשיך', tone: 'warn' }))) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const res = await api(`/api/games/${id}/${action}`, { method: 'POST', body });
      if (res && res.game) setState(res);
      else reload();
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const live = state?.game?.status === 'live';
  const back = resumeStep(state);   // דף ההמתנה מוצג או שהמשחק מוקפא
  const paused = !!back;
  const primary = state ? primaryFor(state, serverNow()) : null;
  const secondary = state ? secondaryFor(state) : null;
  const pickAllowed = state && ['draft', 'live'].includes(state.game.status) && !TIMED.includes(state.stage) && !['intro', 'show', 'options', 'est_show'].includes(state.stage) && state.stage !== 'boom';

  const doPrimary = () => {
    if (back) return act(back.action, back.body);
    if (primary?.action && !primary.disabled) return act(primary.action, primary.body, primary.confirm);
    return undefined;
  };
  const togglePause = () => live && (back ? act(back.action, back.body) : act('pause'));
  const waitName = state?.game?.status === 'ended' ? 'מסך סיום' : 'דף המתנה';
  const toggleWait = () => state && act('wait', { show: !state.wait });
  const toggleBoard = () => live && act('leaderboard', { show: !state.showLeaderboard });
  const togglePick = () => pickAllowed && act('avatars', { show: !state.avatarPick });
  const toggleAuto = () => live && act('auto', { on: !state.auto?.on });

  // חזרה אחורה – אותה פעולה של לוח המנחה: התשובות לשאלה נמחקות ומי שהודח בעקבותיה חוזר
  const idle = !state?.stage || state.stage === 'idle';
  const canBack = live && !paused && !!state.chapter && !!state.question && !(idle && (state.chapter.item_no ?? 1) <= 1);
  const backLabel = idle ? 'השאלה הקודמת' : 'חזרה לתחילת השאלה';
  const goBack = () => canBack && act('back', undefined, idle
    ? 'לחזור לשאלה הקודמת? התשובות שלה יימחקו, ומי שהודח בעקבותיה יחזור למשחק.'
    : 'להחזיר את השאלה הנוכחית להתחלה? התשובות שלה יימחקו, ומי שהודח בעקבותיה יחזור למשחק.');
  const doRestart = () => act('restart', undefined, 'להתחיל את המשחק מההתחלה? המשחק יתחיל מאפס עם אותם שחקנים ואייקונים. התשובות והניקוד של הריצה הזו לא נמחקים – הם נשמרים ב"ריצות קודמות" ביומן ותוצאות.');
  const doEnd = () => live && act('end', undefined, 'לסיים את הערב עכשיו ולהציג את הפודיום?');

  keyHandler.current = (e) => {
    if (!state || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
    if (document.querySelector('dialog[open]')) return;
    if (e.target instanceof HTMLElement && e.target.closest('input, textarea, select')) return;
    const key = e.key === ' ' || e.key === 'Enter' || e.key === 'ArrowLeft' || e.key === 'PageDown' ? 'primary'
      : e.key === 'ArrowRight' || e.key === 'PageUp' ? 'back' : e.code;
    // רווח/Enter על כפתור ממוקד – מפעיל את הכפתור עצמו, לא את "הפעולה הבאה"
    if (key === 'primary' && e.target instanceof HTMLElement && e.target.closest('button, a, [role=button]')) return;
    switch (key) {
      case 'primary': e.preventDefault(); doPrimary(); break;
      case 'back': e.preventDefault(); goBack(); break;
      case 'KeyM': e.preventDefault(); setMenu((m) => !m); break;
      case 'KeyS': if (secondary) { e.preventDefault(); act(secondary.action, undefined, secondary.confirm); } break;
      case 'KeyV': if (state.question?.can_replay && !paused) { e.preventDefault(); act('replay_options'); } break;
      case 'KeyP': e.preventDefault(); togglePause(); break;
      case 'KeyW': e.preventDefault(); toggleWait(); break;
      case 'KeyL': e.preventDefault(); toggleBoard(); break;
      case 'KeyB': e.preventDefault(); sound.unlock(); sound.setMusicOn(!sound.musicOn); break;
      case 'KeyN': e.preventDefault(); sound.unlock(); sound.setMuted(!sound.muted); break;
      case 'KeyA': e.preventDefault(); togglePick(); break;
      case 'KeyR': e.preventDefault(); toggleAuto(); break;
      case 'KeyO': e.preventDefault(); setOnline((o) => !o); break;
      case 'Slash': case 'KeyH': e.preventDefault(); setHelp((h) => !h); break;
      case 'Escape':
        if (help) setHelp(false);
        else if (online) setOnline(false);
        else if (menu) setMenu(false);
        else if (state.avatarPick) act('avatars', { show: false });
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

  if (!state) return null;
  const stop = (fn) => (e) => { e.stopPropagation(); e.currentTarget.blur(); fn(); };

  return (
    <>
      <div className={`sx-remote ${awake ? 'is-awake' : ''}`} role="toolbar" aria-label="שליטה במשחק">
        {live && (
          <button type="button" className="sx-rm-btn" disabled={busy || !canBack} title={`${backLabel} – התשובות לשאלה נמחקות ומי שהודח בעקבותיה חוזר (→)`} onClick={stop(goBack)}>
            → {backLabel} <kbd>→</kbd>
          </button>
        )}
        {paused ? (
          <button type="button" className="sx-rm-btn is-main" disabled={busy} onClick={stop(doPrimary)}>▶ {back.label} <kbd>רווח</kbd></button>
        ) : primary && (
          <button type="button" className={`sx-rm-btn is-main ${primary.cls === 'boom' ? 'is-boom' : ''}`} disabled={busy || !primary.action || primary.disabled} onClick={stop(doPrimary)}>
            {primary.icon} {primary.label} <kbd>רווח</kbd>
          </button>
        )}
        {state.question?.can_replay && !paused && <button type="button" className="sx-rm-btn" disabled={busy} title="הצגת התשובות שוב (V)" onClick={stop(() => act('replay_options'))}>🔁 הצגת התשובות שוב <kbd>V</kbd></button>}
        {secondary && <button type="button" className="sx-rm-btn" disabled={busy} onClick={stop(() => act(secondary.action, undefined, secondary.confirm))}>{secondary.label} <kbd>S</kbd></button>}
        {live && <button type="button" className={`sx-rm-btn ${paused ? 'is-on' : ''}`} disabled={busy} aria-label="השהיה / המשך" title="השהיה / המשך (P)" onClick={stop(togglePause)}>⏸ <kbd>P</kbd></button>}
        <button type="button" className={`sx-rm-btn ${state.wait ? 'is-on' : ''}`} disabled={busy} aria-label={waitName} title={`${waitName} (W)`} onClick={stop(toggleWait)}>⏳ <kbd>W</kbd></button>
        {live && <button type="button" className={`sx-rm-btn ${state.showLeaderboard ? 'is-on' : ''}`} disabled={busy} aria-label="טבלה" title="טבלה (L)" onClick={stop(toggleBoard)}>🏆 <kbd>L</kbd></button>}
        {pickAllowed && <button type="button" className={`sx-rm-btn ${state.avatarPick ? 'is-on' : ''}`} disabled={busy} aria-label="בחירת אייקונים" title="בחירת אייקונים (A)" onClick={stop(togglePick)}>🎭 <kbd>A</kbd></button>}
        <button type="button" className={`sx-rm-btn ${online ? 'is-on' : ''}`} aria-label="מחוברים עכשיו" title="מחוברים עכשיו (O)" onClick={stop(() => setOnline((o) => !o))}>👥 <kbd>O</kbd></button>
        {live && <button type="button" className={`sx-rm-btn ${state.auto?.on ? 'is-on' : ''}`} disabled={busy} aria-label="מעבר אוטומטי" title="מעבר אוטומטי (R)" onClick={stop(toggleAuto)}>⟳ <kbd>R</kbd></button>}
        {state.game.status !== 'draft' && (
          <span className="sx-rm-more">
            <button type="button" className={`sx-rm-btn ${menu ? 'is-on' : ''}`} aria-label="עוד פעולות" title="עוד פעולות (M)" aria-expanded={menu} onClick={stop(() => setMenu((m) => !m))}>⋯ <kbd>M</kbd></button>
            {menu && (
              <span className="sx-rm-menu" role="menu">
                <button type="button" role="menuitem" className="sx-rm-btn" disabled={busy} onClick={stop(() => { setMenu(false); doRestart(); })}>⟲ התחלה מחדש (השחקנים נשמרים)</button>
                {live && <button type="button" role="menuitem" className="sx-rm-btn is-danger" disabled={busy} onClick={stop(() => { setMenu(false); doEnd(); })}>🏆 סיום הערב והכרזה</button>}
                <a role="menuitem" className="sx-rm-btn" href={`/host/${id}`} target="_blank" rel="noreferrer" onClick={() => setMenu(false)}>🎛 לוח המנחה המלא</a>
              </span>
            )}
          </span>
        )}
        <button type="button" className="sx-rm-btn" aria-label="קיצורי מקלדת" title="קיצורי מקלדת (H)" onClick={stop(() => setHelp((h) => !h))}>?</button>
      </div>
      {online && <OnlinePanel players={state.players} onClose={() => setOnline(false)} />}
      {help && (
        <div className="sx-rm-help" onClick={() => setHelp(false)}>
          <div className="sx-rm-help-in">
            <h2>קיצורי מקלדת</h2>
            <dl>
              <dt>רווח / Enter / ←</dt><dd>הפעולה הבאה{primary?.label ? ` (${primary.label})` : ''}</dd>
              <dt>→</dt><dd>חזרה לשאלה הקודמת / לתחילת השאלה</dd>
              <dt>S</dt><dd>סגירה וחשיפה מיד</dd>
              <dt>V</dt><dd>הצגת התשובות שוב (בתשובות עם אודיו או וידאו)</dd>
              <dt>P</dt><dd>השהיה / המשך</dd>
              <dt>W</dt><dd>דף המתנה (ובסוף המשחק – מסך סיום): הצגה / הורדה, והמשחק ממשיך מאותו מקום</dd>
              <dt>L</dt><dd>הצגת / הסתרת טבלה</dd>
              <dt>B</dt><dd>הפעלת / כיבוי מוזיקת רקע</dd>
              <dt>N</dt><dd>הפעלת / השתקת הצלילים (בלי המנגינה)</dd>
              <dt>A</dt><dd>מסך בחירת אייקונים</dd>
              <dt>R</dt><dd>מעבר אוטומטי</dd>
              <dt>O</dt><dd>טבלת השחקנים המחוברים עכשיו</dd>
              <dt>F</dt><dd>מסך מלא</dd>
              <dt>M</dt><dd>עוד פעולות: התחלה מחדש, סיום הערב, לוח המנחה</dd>
              <dt>Esc</dt><dd>הסתרת טבלה / אייקונים</dd>
            </dl>
          </div>
        </div>
      )}
    </>
  );
}
