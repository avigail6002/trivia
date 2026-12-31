import { Fragment, useEffect, useMemo, useRef, useState, createContext, useContext } from 'react';
import GameLogo from '../components/GameLogo.jsx';
import Avatar from '../components/Avatar.jsx';
import FitText from '../components/FitText.jsx';
import ICONS from '../../../shared/icons.json';
import { visibleIconsFor } from './iconSet.js';
import { FIRE_Y, TIMED, bandOf, heatColor, isLatinWord, nameVariants, shortName, wordLetters } from './heat.js';
import { sound } from './sound.js';
import { useOnce, useViewport } from './hooks.js';
import PlayerIcon from '../components/PlayerIcon.jsx';
import Logo7Boom from '../components/Logo7Boom.jsx';
import { TeamBadge } from './teamBadge.jsx';
import { SquadBadge, SquadLogo } from './SquadBadge.jsx';

// ---------- מדיה של שאלה: תמונה / וידאו / אודיו ----------
export function MediaBox({ media, className = '', big = false }) {
  const ref = useRef(null);
  // וידאו/אודיו: מנסים לנגן עם קול; אם הדפדפן חוסם (לפני לחיצה ראשונה) – מנגנים בלי קול
  useEffect(() => {
    const el = ref.current;
    if (!el || !el.play) return;
    el.muted = sound.muted;
    el.play().catch(() => { el.muted = true; el.play().catch(() => {}); });
  }, [media?.url]);
  if (!media) return null;
  const caption = (media.caption || '').trim();
  const cls = `sx-media sx-media-${media.kind} ${big ? 'is-big' : ''} ${caption ? 'has-cap' : ''} ${className}`;
  // משפט ליווי: כתובית בתחתית המדיה
  const cap = caption ? <div className="sx-media-cap" dir="auto">{caption}</div> : null;
  if (media.kind === 'video') {
    return <div className={cls}><video ref={ref} src={media.url} playsInline controls={false} />{cap}</div>;
  }
  if (media.kind === 'audio') {
    return (
      <div className={cls}>
        <div className="sx-audio-viz" aria-hidden>{Array.from({ length: 9 }, (_, i) => <i key={i} style={{ '--i': i }} />)}</div>
        <audio ref={ref} src={media.url} controls />
        {cap}
      </div>
    );
  }
  return <div className={cls}><img src={media.url} alt={caption} draggable={false} />{cap}</div>;
}

// ---------- תמונה עם זמן הצגה מוגבל: טיימר ברור ואז היעלמות ----------
// media.sec > 0 (תמונה בלבד) – הספירה מתחילה מ-openedAt (זמן השרת)
export function TimedMedia({ media, openedAt, serverNow, className = '', big = false }) {
  const sec = media?.kind === 'image' ? Number(media.sec) || 0 : 0;
  const [now, setNow] = useState(() => serverNow());
  const end = (openedAt || 0) + sec * 1000;
  const active = sec > 0 && !!openedAt;
  useEffect(() => {
    if (!active) return undefined;
    const t = setInterval(() => setNow(serverNow()), 100);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, end]);
  const msLeft = active ? Math.max(0, end - now) : null;
  const left = msLeft == null ? null : Math.ceil(msLeft / 1000);
  const gone = msLeft === 0;
  // היסט ההתחלה מחושב פעם אחת – אחרת הטבעת והפס קופצים קדימה בכל רענון
  const mStart = useOnce(end, () => (active ? -(sec * 1000 - Math.max(0, end - serverNow())) : 0));

  // צלילים: טיק בשלוש השניות האחרונות, והיעלמות
  const lastLeft = useRef(null);
  useEffect(() => {
    if (left == null) return;
    const was = lastLeft.current;
    lastLeft.current = left;
    if (was == null || was === left) return;
    if (left === 0) sound.play('vanish');
    else if (left <= 3) sound.play('tickHi');
  }, [left]);

  if (!media) return null;
  if (!active) return <MediaBox media={media} className={className} big={big} />;
  if (gone) return null;
  const urgent = left <= 3;
  return (
    <div className={`sx-timed ${big ? 'is-big' : ''} ${urgent ? 'is-urgent' : ''} ${className}`}>
      <MediaBox media={media} big className="sx-timed-media" />
      <div className="sx-mtimer" role="timer" aria-live="polite">
        <svg viewBox="0 0 100 100" aria-hidden>
          <circle className="sx-mtimer-bg" cx="50" cy="50" r="44" />
          <circle
            key={end} className="sx-mtimer-fg" cx="50" cy="50" r="44" pathLength="1"
            style={{ animationDuration: `${sec * 1000}ms`, animationDelay: `${mStart}ms` }}
          />
        </svg>
        <b key={left}>{left}</b>
      </div>
      <div className="sx-mtimer-msg">{urgent ? 'התמונה נעלמת…' : `התמונה תיעלם בעוד ${left} שניות`}</div>
      <div className="sx-mtimer-bar"><i style={{ animationDuration: `${sec * 1000}ms`, animationDelay: `${mStart}ms` }} key={end} /></div>
    </div>
  );
}

// ---------- מסך בחירת אייקונים: האייקונים ה ממוספרים ----------
export function AvatarPicker({ players }) {
  const owner = useMemo(() => {
    const m = new Map();
    for (const p of players) if (p.avatar?.text && !p.avatar?.url) m.set(p.avatar.text, p);
    return m;
  }, [players]);
  const without = players.filter((p) => p.avatar?.url || !ICONS.some((i) => i.e === p.avatar?.text));
  const visibleIcons = useMemo(() => visibleIconsFor(players), [players]);
  // האריח הכי גדול שנכנס במסך (ביחס 3:2 – המספר ליד האייקון). הגופנים נגזרים מגודל האריח (screen.css)
  const vp = useViewport();
  const { columns, size } = useMemo(() => {
    const n = Math.max(1, visibleIcons.length);
    const w = vp.w / vp.rem - 6, h = vp.h / vp.rem - (without.length ? 22 : 16), gap = 0.8;
    let best = { columns: 1, size: 0 };
    for (let c = 1; c <= n; c++) {
      const rows = Math.ceil(n / c);
      const s = Math.min((w - gap * (c - 1)) / c / 1.5, (h - gap * (rows - 1)) / rows, 15);
      if (s > best.size + 0.01) best = { columns: c, size: s };
    }
    return best;
  }, [visibleIcons.length, without.length > 0, vp]);
  return (
    <div className="sx-picker">
      <div className="sx-picker-head">
        <h1>בחרו אייקון</h1>
        <p>הקישו בטלפון את <b>מספר האייקון</b> וסולמית <b>#</b> · אייקון שנבחר – תפוס</p>
      </div>
      <div className="sx-picker-grid" style={{ '--pick-columns': columns, '--pick': `${size.toFixed(2)}rem` }}>
        {visibleIcons.map((ic) => {
          const p = owner.get(ic.e);
          return (
            <div key={ic.n} className={`sx-pick ${p ? 'is-taken' : ''}`} style={{ '--c': ic.c }}>
              <span className="sx-pick-n">{ic.n}</span>
              <PlayerIcon icon={ic.e} className="sx-pick-e" />
              {p && <FitText className="sx-pick-who" min={0.6} variants={nameVariants(p.name)} />}
            </div>
          );
        })}
      </div>
      {without.length > 0 && (
        <div className="sx-picker-wait">
          <span>עוד לא בחרו:</span>
          {without.slice(0, 30).map((p) => <b key={p.id}>{shortName(p.name)}</b>)}
          {without.length > 30 && <b>+{without.length - 30}</b>}
        </div>
      )}
    </div>
  );
}

// ---------- אייקון שחקן (לובי / טבלאות) – עם מנוע ה-FLIP ----------
export function Token({ p, size = 'md', flipKey, enter = 'fly', delay = 0, arc, name, className = '', children, style }) {
  if (!p) return null;
  return (
    <div
      className={`sx-tok sx-s-${size} ${className}`}
      data-flip={flipKey ?? `p:${p.id}`}
      data-flip-enter={enter}
      data-flip-delay={delay || undefined}
      data-flip-arc={arc ? '1' : undefined}
      style={style}
    >
      <div className="sx-tok-in">
        <span className="sx-tok-av">
          <Avatar avatar={p.avatar || {}} name={p.name} className="sx-av" size={48} />
          <TeamBadge team={p.team} mini /><SquadBadge squad={p.squad} mini />
          {children}
        </span>
        {name && <FitText className="sx-tok-name" min={0.7} variants={nameVariants(p.name)} />}
      </div>
    </div>
  );
}

export function Logo({ small }) {
  return (
    <div className={`sx-logo ${small ? 'sx-logo-sm' : ''}`}>
      <Logo7Boom animated="loop" height={64} />
    </div>
  );
}

// "המשחק מוקפא": שכבה על כל המסך בזמן הקפאה – אותה שכבה בכל סוגי השאלות ובהדמיות.
// בשורש המסך צריך גם is-paused (עוצר את כל האנימציות שמתחת לשכבה)
export function PausedOverlay() {
  return (
    <div className="sx-paused">
      <div className="sx-paused-in">
        <Logo small />
        <span className="sx-paused-ic">❄️</span>
        <b>המשחק מוקפא</b>
        <small>עוד רגע ממשיכים…</small>
      </div>
    </div>
  );
}

// ---------- מידע על הפרק: כמה נשארו, כמה שאלות עד הבום הבא ----------
// boom_nos: מספרי הבומים בפרק (יכולים להיות כמה, או אף אחד). משחק ישן בלי boom_nos – בום בסוף הפרק
export function chapterInfo(state, phase = 0) {
  const { chapter: ch, stage, players } = state;
  const revealed = stage === 'revealed';
  const itemNo = ch?.item_no ?? null;
  const booms = new Set(ch?.boom_nos ?? (ch?.items ? [ch.items] : []));
  const mines = new Set(ch?.mines_nos ?? []);   // מתוך הבומים – שדה מוקשים
  // פריטים קבוצתיים ("אש נגד קרח") – לא שאלות הדחה ולא בום. team_nos רשות: בלעדיו הם נספרים כשאלות רגילות
  const teamNos = new Set(ch?.team_nos ?? []);
  const total = ch?.items ?? null;
  // מספר השאלה מבין השאלות שאינן בום, ומספר השאלות בפרק
  const qNo = itemNo != null ? Array.from({ length: itemNo }, (_, i) => i + 1).filter((n) => !booms.has(n) && !teamNos.has(n)).length : null;
  const elimQs = total != null ? total - booms.size - teamNos.size : null;
  const nextBoom = itemNo != null ? [...booms].sort((a, b) => a - b).find((n) => n >= itemNo) ?? null : null;
  let left = null;
  if (itemNo != null && nextBoom != null) {
    left = 0;
    for (let n = itemNo; n < nextBoom; n++) if (!booms.has(n) && !teamNos.has(n) && !(n === itemNo && revealed)) left++;
  }
  const elimNow = new Set(state.elimination?.eliminated || []);
  const hideElim = revealed && phase < 4;
  const alive = players.filter((p) => p.status === 'active' || (hideElim && (elimNow.has(p.id) || (itemNo != null && p.eliminated_at === itemNo)))).length;
  return { itemNo, qNo, elimQs, left, alive, booms, mines, teamNos, total, nextBoom };
}

function Funnel({ state, phase }) {
  const boom = isBoomType(state.question?.type) || state.stage === 'boom';
  const info = chapterInfo(state, phase);
  const { itemNo, left, booms, mines, teamNos, total, nextBoom } = info;
  // משחק קבוצות: בבום – כמה שחקני גמר (שאר השחקנים לא מודחים, הם צופים)
  const sqBoom = boom && state.squads;
  const alive = sqBoom ? (state.mines?.players?.length || state.boom?.finalists?.length || (state.squads.list?.[0]?.own ? Math.min(12, state.squads.list.length) : info.alive)) : info.alive;
  const noElim = state.chapter?.elim === false;
  const what = state.question?.type === 'mines' ? 'שדה מוקשים' : isWordBoom(state) ? 'בום מילה' : 'שאלת הבום';
  let msg;
  if (state.squads && !boom) msg = nextBoom == null ? null : left > 1 ? `עוד ${left} שאלות עד הבום` : 'עוד שאלה אחת עד הבום';
  else if (sqBoom) msg = `${what} · הגמר של הקבוצות`;
  else if (boom) msg = state.chapter?.boom_final === false ? `${what} · דו־קרב בונוס` : `${what} · הגמר`;
  else if (isTeamQ(state.question?.type)) msg = 'שאלה קבוצתית · אש נגד קרח';
  else if (left == null) msg = noElim ? 'פרק בלי הדחות' : null;
  else if (left === 0) msg = 'הבא: שאלת בום';
  else if (left === 1) msg = 'עוד שאלה אחת עד הבום';
  else msg = `עוד ${left} שאלות עד הבום`;
  const dots = total != null && itemNo != null && !boom ? Array.from({ length: total }, (_, i) => {
    const n = i + 1;
    if (booms.has(n)) return <em key={n}>{mines.has(n) ? '💣' : '💥'}</em>;
    if (teamNos.has(n)) return <em key={n} className="is-team">🔥</em>;
    const done = n < itemNo || (n === itemNo && state.stage === 'revealed');
    return <i key={n} className={done ? 'is-done' : n === itemNo ? 'is-cur' : ''} />;
  }) : null;
  return (
    <div className={`sx-funnel ${boom ? 'is-boom' : ''}`}>
      <div className="sx-funnel-l">
        <span>{sqBoom ? 'בגמר' : state.squads ? 'שחקנים' : 'נשארו'}</span><b key={alive} className="sx-bump">{alive}</b>
        {msg && <><span className="sx-funnel-sep">·</span><span>{msg}</span></>}
      </div>
      {dots && <div className="sx-funnel-dots">{dots}</div>}
    </div>
  );
}

function Counter({ state }) {
  const { stage, counts, question } = state;
  if (!counts || !TIMED.includes(stage) && !['closed', 'est_closed'].includes(stage)) return null;
  const poll = question?.type === 'poll';
  const verb = poll ? (['est_open', 'est_closed'].includes(stage) ? 'העריכו' : 'הצביעו') : 'ענו';
  const total = counts.active ?? counts.players ?? 0;
  const n = counts.answered ?? 0;
  const pct = total ? Math.min(100, (n / total) * 100) : 0;
  return (
    <div className="sx-count">
      <div className="sx-count-line">
        <span>{verb}</span>
        <b key={n} className="sx-bump">{n}</b>
        <span>מתוך {total}</span>
      </div>
      <div className="sx-count-bar"><i style={{ width: `${pct}%` }} /></div>
    </div>
  );
}

export function TimerRing({ state, left, serverNow }) {
  const { stage } = state;
  // היסט ההתחלה מחושב פעם אחת לכל פתיחה – animation-delay שמשתנה באמצע גורם לקפיצות
  const total = (state.time_limit_sec || 1) * 1000;
  const elapsed = useOnce(`${state.opened_at}:${stage}:${total}`, () => Math.max(0, Math.min(total, serverNow() - (state.opened_at || 0))));
  if (!TIMED.includes(stage)) {
    if (stage === 'idle' || stage === 'boom' || stage === 'media' || stage === 'media_after') return null;
    if (stage === 'intro' || stage === 'show' || stage === 'options' || stage === 'est_show') return null; // שלבי הכנה: הטיימר שלהם בתחתית המסך
    const done = stage === 'revealed';
    const all = !done && state.all_answered;
    const label = done ? 'חשיפה' : all ? 'כולם ענו' : stage === 'est_closed' ? 'ההערכות נסגרו' : state.question?.type === 'poll' && stage === 'closed' ? 'ההצבעה נסגרה' : 'הזמן נגמר';
    return (
      <div className={`sx-ring sx-ring-done ${done ? 'is-rev' : ''}`}>
        <span>{done ? '✦' : all ? '✓' : '⏱'}</span>
        <small>{label}</small>
      </div>
    );
  }
  const urgent = left <= 5;
  return (
    <div className={`sx-ring ${urgent ? 'is-urgent' : ''} ${left === 0 ? 'is-zero' : ''}`}>
      <svg viewBox="0 0 100 100" aria-hidden>
        <circle className="sx-ring-bg" cx="50" cy="50" r="44" />
        <circle
          key={`${state.opened_at}:${stage}`}
          className="sx-ring-fg" cx="50" cy="50" r="44" pathLength="1"
          style={{ animationDuration: `${total}ms`, animationDelay: `${-elapsed}ms` }}
        />
      </svg>
      <b key={left}>{left}</b>
    </div>
  );
}

const TYPE_NAME = { choice: 'אמריקאית', number: 'מספרית', word: 'שאלת מילה', poll: 'סקר', boom: 'שאלת בום', mines: 'שדה מוקשים', team_number: 'מספר קבוצתי', team_word: 'מילה קבוצתית' };
// שאלות "מסוג בום" – הבום הרגיל ושדה מוקשים (משחקים בהן שחקני הגמר)
export const isBoomType = (t) => t === 'boom' || t === 'mines';
// בום מילה: לפי הבום החי, ובשלב ההצגה (לפני שיש בום) – לפי השאלה (question.base)
export const isWordBoom = (state) => state.boom?.kind === 'word' || (state.question?.type === 'boom' && state.question?.base === 'word');
// שאלות קבוצתיות ("אש נגד קרח") – לא שאלות הדחה, בלי מספר שאלה
const isTeamQ = (t) => t === 'team_number' || t === 'team_word';

// הלוגו האישי של המשחק (settings.logo): בסרגל העליון בזמן השאלות, ובפינה – גדול – במסכים המרכזיים (ScreenStage)
export const LogoSettings = createContext(null);   // הגדרות המשחק – ScreenStage
export function OwnLogo({ className = '' }) {
  const s = useContext(LogoSettings);
  return s?.logo ? <GameLogo file={s.logo} view={s.logo_view} className={`sx-own-logo ${className}`} alt="הלוגו של המשחק" /> : null;
}

export function TopBar({ state, left, serverNow, phase }) {
  const { question: q, chapter } = state;
  const { itemNo, qNo, elimQs } = chapterInfo(state, phase);
  const boom = isBoomType(q?.type) || state.stage === 'boom';
  const team = isTeamQ(q?.type);
  return (
    <header className={`sx-top ${boom ? 'is-boom' : ''}`}>
      <div className="sx-top-r">
        <div className="sx-qnum">
          {chapter && <small>פרק {chapter.number}</small>}
          {boom || team ? <b className="sx-qnum-boom">{team ? '🔥' : q?.type === 'mines' ? '💣' : '💥'}</b> : <><b>{qNo ?? itemNo ?? q?.number ?? state.index + 1}</b><span>/ {elimQs ?? state.total}</span></>}
        </div>
        <div className="sx-chips">
          {q && <span className={`sx-chip sx-chip-type is-${q.type}`}>{q.type === 'boom' && isWordBoom(state) ? 'בום מילה' : TYPE_NAME[q.type] || 'שאלה'}</span>}
          {q?.category && <FitText className="sx-chip" min={0.7}>{q.category}</FitText>}
        </div>
        <OwnLogo className="is-top" />
      </div>
      <div className="sx-top-c"><Funnel state={state} phase={phase} /></div>
      <div className="sx-top-l">
        <Counter state={state} />
        <TimerRing state={state} left={left} serverNow={serverNow} />
      </div>
    </header>
  );
}

// ---------- טקסט השאלה – מילה אחרי מילה ----------
export function QuestionText({ q, small, text: override }) {
  const text = String(override ?? q?.text ?? '');
  const words = text.split(/\s+/).filter(Boolean);
  const len = text.length;
  const cls = len > 180 ? 'sx-l4' : len > 110 ? 'sx-l3' : len > 60 ? 'sx-l2' : 'sx-l1';
  return (
    <h1 key={`${q?.id}:${text}`} dir="auto" className={`sx-qtext ${cls} ${small ? 'sx-qtext-sm' : ''}`}>
      {words.map((w, i) => (
        <Fragment key={i}>{i > 0 && ' '}<span style={{ '--i': i }}>{w}</span></Fragment>
      ))}
    </h1>
  );
}

// ---------- שאלת מילה: משבצות המילה, לוח האותיות והסימון לכל אות ----------
// משבצות המילה (כמו המספר הסודי בבום): n סימני שאלה, ובחשיפה – האותיות מתהפכות. מילה באנגלית – משמאל לימין
export function WordSlots({ n, word, latin, label, className = '' }) {
  const ls = word ? wordLetters(word) : null;
  const len = ls?.length || n || 0;
  const size = len > 6 ? 'is-long' : len > 4 ? 'is-mid' : '';
  return (
    <div className={`sx-secret sx-wslots ${className}`}>
      {label && <small>{label}</small>}
      <div className={`sx-secret-d ${size}`} dir={(latin ?? isLatinWord(ls || '')) ? 'ltr' : 'rtl'}>
        {Array.from({ length: len }, (_, i) => (ls
          ? <span key={`on${i}`} className="is-on" style={{ '--i': i }}>{ls[i] ?? ''}</span>
          : <span key={`q${i}`} className="is-q" style={{ '--i': i }}>?</span>))}
      </div>
    </div>
  );
}

// לוח 9 האותיות – כמו מקשי הטלפון (1 למעלה משמאל). used – אינדקסים של אותיות המילה (מודגשים בחשיפה)
export function LetterPad({ tiles, used = null, className = '' }) {
  if (!Array.isArray(tiles) || !tiles.length) return null;
  const on = new Set(used || []);
  return (
    <div className={`sx-lpad ${className}`} dir="ltr">
      {tiles.map((t, i) => (
        <span key={i} className={`sx-lpad-t ${on.has(i) ? 'is-used' : ''}`} style={{ '--i': i }}>
          <small>{i + 1}</small><b>{t}</b>
        </span>
      ))}
    </div>
  );
}

// ---------- שאלת מילה (ניחוש אישי): בלי לגלות אילו אותיות נכונות – רק כמה חם / קר ----------
// ניחוש מילה בצבע החום שלו (pct = אחוז הדמיון)
export function HeatWord({ text, pct, className = '' }) {
  const ls = wordLetters(text);
  const b = bandOf(pct);
  return (
    <span className={`sx-hw is-${b?.key || 'frozen'} ${className}`} style={{ '--c': heatColor(pct) }} dir={isLatinWord(ls) ? 'ltr' : 'rtl'}>
      {ls.length ? ls.join('') : text}
    </span>
  );
}

// המילה הנכונה – באש: האותיות נדלקות אחת אחרי השנייה ומהבהבות כמו להבה
export function FireWord({ word, latin, className = '' }) {
  const ls = wordLetters(word);
  return (
    <div className={`sx-fireword ${ls.length > 6 ? 'is-long' : ls.length > 4 ? 'is-mid' : ''} ${className}`} dir={(latin ?? isLatinWord(ls)) ? 'ltr' : 'rtl'}>
      {ls.map((c, i) => <span key={i} style={{ '--i': i }}><b>{c}</b></span>)}
    </div>
  );
}

// ניחוש מילה עם סימון לכל אות: פגיעה במקום (אש) · יש במילה במקום אחר (חם) · אין במילה (קרח)
export function WordMarks({ text, marks, className = '' }) {
  const ls = wordLetters(text);
  if (!ls.length) return text ? <b className={className}>{text}</b> : null;
  return (
    <span className={`sx-wm ${className}`} dir={isLatinWord(ls) ? 'ltr' : 'rtl'}>
      {ls.map((c, i) => <i key={i} className={marks?.[i] ? `is-${marks[i]}` : ''} style={{ '--i': i }}>{c}</i>)}
    </span>
  );
}

// ---------- כרטיס תשובה ----------
export function OptionCard({ o, revealed, i = 0, inert = false }) {
  const b = revealed ? bandOf(o.percent) : null;
  // תשובה ארוכה: יורדת שורה ומוקטנת – אף פעם לא נחתכת
  const len = String(o.text || '').length;
  const long = len > 70 ? 'is-xlong' : len > 34 ? 'is-long' : len > 16 ? 'is-mid' : '';
  return (
    <div className={`sx-opt ${b ? 'is-hot' : ''} ${b && o.percent >= 100 ? 'is-full' : ''} ${inert ? 'is-inert' : ''} ${long}`} style={{ '--heat': b?.color, '--i': i }}>
      <span className="sx-opt-n">{o.n}</span>
      <span className="sx-opt-t"><bdi>{o.text}</bdi></span>
      {b && <span className="sx-opt-p"><b>{o.percent}%</b><small>{b.name}</small></span>}
    </div>
  );
}

// ---------- קישוטים ----------
export function Embers({ n = 34 }) {
  const list = useMemo(() => Array.from({ length: n }, (_, i) => ({
    left: Math.random() * 100, dur: 5 + Math.random() * 7, delay: -Math.random() * 12,
    size: 0.25 + Math.random() * 0.5, drift: (Math.random() - 0.5) * 10, i,
  })), [n]);
  return (
    <div className="sx-embers" aria-hidden>
      {list.map((e) => (
        <i key={e.i} style={{ left: `${e.left}%`, animationDuration: `${e.dur}s`, animationDelay: `${e.delay}s`, width: `${e.size}rem`, height: `${e.size}rem`, '--drift': `${e.drift}rem` }} />
      ))}
    </div>
  );
}

// ---------- אש וקרח: להבות עולות מהפינות התחתונות, כפור מתפשט מהפינות העליונות ----------
// העוצמה של כל צד נקבעת לפי --temp על השורש (0 קפוא – 1 רותח)
const FLAMES = Array.from({ length: 7 }, (_, i) => ({
  x: 6 + i * 14 + ((i * 37) % 6), w: 9 + ((i * 53) % 5), h: 50 + ((i * 71) % 48), d: 1 + ((i * 29) % 7) / 10, delay: -((i * 13) % 10) / 10,
}));
const SPARKS = Array.from({ length: 10 }, (_, i) => ({ x: 5 + ((i * 41) % 90), d: 2.2 + ((i * 17) % 20) / 10, delay: -((i * 23) % 30) / 10, s: 0.35 + ((i * 7) % 5) / 10 }));
// להבה מסוגננת: שלוש שכבות (אדום-כתום בחוץ, כתום-צהוב, ליבה לבנה-צהובה)
const FLAME_PATH = 'M50 160 C22 160 6 140 8 112 C10 84 30 70 34 44 C36 30 32 18 28 8 C46 18 58 34 60 52 C64 40 70 32 78 26 C78 44 92 64 92 100 C92 136 76 160 50 160 Z';
function Flame({ f }) {
  return (
    <svg className="sx-flame" viewBox="0 0 100 160" preserveAspectRatio="none"
      style={{ left: `${f.x}%`, width: `${f.w}rem`, height: `${f.h}%`, animationDuration: `${f.d}s`, animationDelay: `${f.delay}s` }}>
      <path className="sx-flame-o" d={FLAME_PATH} />
      <path className="sx-flame-m" d={FLAME_PATH} />
      <path className="sx-flame-c" d={FLAME_PATH} />
    </svg>
  );
}
export function ThermalEdges() {
  return (
    <div className="sx-thermal" aria-hidden>
      <svg width="0" height="0" style={{ position: 'absolute' }}>
        <defs>
          <linearGradient id="sxFlameO" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stopColor="#FF4A00" /><stop offset=".55" stopColor="#FF6A00" /><stop offset="1" stopColor="#FF9A1F" stopOpacity=".2" /></linearGradient>
          <linearGradient id="sxFlameM" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stopColor="#FF9A00" /><stop offset=".6" stopColor="#FFC21A" /><stop offset="1" stopColor="#FFE066" stopOpacity=".3" /></linearGradient>
          <linearGradient id="sxFlameC" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stopColor="#FFFFFF" /><stop offset=".5" stopColor="#FFF3B0" /><stop offset="1" stopColor="#FFE066" stopOpacity="0" /></linearGradient>
        </defs>
      </svg>
      {['is-l', 'is-r'].map((side) => (
        <div key={`f${side}`} className={`sx-fire ${side}`}>
          {FLAMES.map((f, i) => <Flame key={i} f={f} />)}
          {SPARKS.map((k, i) => <b key={i} className="sx-spark" style={{ left: `${k.x}%`, animationDuration: `${k.d}s`, animationDelay: `${k.delay}s`, width: `${k.s}rem`, height: `${k.s}rem` }} />)}
        </div>
      ))}
      <div className="sx-frost is-l"><span>❄</span><span>❅</span><span>❆</span></div>
      <div className="sx-frost is-r"><span>❄</span><span>❆</span><span>❅</span></div>
    </div>
  );
}

// ---------- קו האש: הגובה של 100% (הניקוד המלא בשאלה / פגיעה בבום) ----------
const LINE_FLAMES = Array.from({ length: 17 }, (_, i) => ({
  x: 2 + i * 6, w: 5 + ((i * 53) % 4), h: 55 + ((i * 71) % 45), d: 0.9 + ((i * 29) % 7) / 10, delay: -((i * 13) % 10) / 10,
}));
// left – הקצה השמאלי של השדה בפיקסלים (אחרי היציע)
export function FireLine({ left = 0 }) {
  return (
    <div className="sx-fireline" style={{ left, top: `${FIRE_Y}rem` }}>
      <div className="sx-fireline-flames">{LINE_FLAMES.map((f, i) => <Flame key={i} f={f} />)}</div>
      <i className="sx-fireline-bar" />
      <b className="sx-fireline-tag" dir="ltr">100%</b>
    </div>
  );
}

// ---------- רצועת היציע (רקע; האייקונים עצמם בשכבת ה-Field) ----------
export function GalleryStrip({ n }) {
  return (
    <div className="sx-gal">
      <div className="sx-gal-h"><span>יציע</span>{n > 0 && <b>{n}</b>}</div>
    </div>
  );
}

// ---------- כרטיסי פתיחה: פרק / בום / המתנה ----------
const countOf = (n, one, many) => (n === 1 ? one : `${n ?? 0} ${many}`);
export function IntroCard({ state, kind }) {
  const { chapter, players } = state;
  const active = players.filter((p) => p.status === 'active').length;
  const { elimQs, booms, teamNos, total } = chapterInfo(state);
  const noElim = chapter?.elim === false;
  const finalBoom = chapter?.boom_final !== false;
  if (kind === 'boom') {
    // הכרטיס מוצג לפני שאלת הבום – לפני ההגרלה / בחירת המובילים. לכן בהגרלה ובמובילים: כמה יעלו לבום, לא כמה פעילים עכשיו
    const picked = chapter?.boom_pick === 'draw' || chapter?.boom_pick === 'top';
    // משחק קבוצות: שחקני הגמר כבר נבחרו מכל הקבוצות
    const sqFin = state.squads ? (state.mines?.players?.length || state.boom?.finalists?.length || 0) : 0;
    const n = sqFin || (picked && chapter?.boom_size ? Math.min(chapter.boom_size, active) : active);
    const by = sqFin ? ` מ-${state.squads.list.length} קבוצות` : chapter?.boom_pick === 'draw' ? ' (בהגרלה)' : chapter?.boom_pick === 'top' ? ' (המובילים בפרק)' : '';
    if (state.question?.type === 'mines') {
      return (
        <div className="sx-intro sx-intro-boom mn-card">
          <div className="sx-boom-flash" aria-hidden />
          <div className="sx-intro-blast" aria-hidden><i /><i /><i /></div>
          <div className="sx-intro-in">
            <div className="sx-intro-kicker">{finalBoom ? 'הגמר' : 'דו־קרב בונוס'}</div>
            <div className="sx-intro-mode mn-title">💣 שדה מוקשים</div>
            <p className="sx-intro-sub">
              {n} מתמודדים{by} · 🔥 תשובה נכונה – ממשיכים · ❄ מוקש – קופאים · השורדים מתחלקים בנקודות
            </p>
          </div>
        </div>
      );
    }
    return (
      <div className="sx-intro sx-intro-boom">
        <div className="sx-boom-count" aria-hidden>
          {[7, 6, 5, 4, 3, 2, 1].map((n, i) => <b key={n} style={{ '--i': i }}>{n}</b>)}
        </div>
        <div className="sx-boom-flash" aria-hidden />
        <div className="sx-boom-cracks" aria-hidden><i /><i /><i /><i /><i /><i /></div>
        <div className="sx-intro-blast" aria-hidden><i /><i /><i /></div>
        <div className="sx-intro-in">
          <div className="sx-intro-kicker">{finalBoom ? 'הגמר' : 'דו־קרב בונוס'}</div>
          <div className="sx-intro-mode sx-boomtxt">{isWordBoom(state) ? 'בום מילה!' : 'בום!'}</div>
          <p className="sx-intro-sub">
            {n} שחקנים{by} · {isWordBoom(state) ? 'מצאו את המילה הסודית' : 'מצאו את המספר הסודי'} · מי שפוגע ראשון – {sqFin ? 'מביא את הבונוס לקבוצה' : finalBoom ? 'מנצח' : 'מקבל בונוס'}
          </p>
        </div>
      </div>
    );
  }
  if (kind === 'wait') {
    return (
      <div className="sx-intro is-persist sx-intro-wait">
        <div className="sx-intro-in"><div className="sx-intro-kicker">מתכוננים לשאלה הבאה…</div></div>
      </div>
    );
  }
  return (
    <div className="sx-intro is-persist">
      <div className="sx-intro-in">
        <div className="sx-intro-kicker">פרק</div>
        <div className="sx-intro-num">{chapter?.number ?? 1}</div>
        {chapter?.title && <h1 className="sx-intro-title">{chapter.title}</h1>}
        <div className="sx-intro-orn">✦ ✦ ✦</div>
        {state.squads ? (
          // משחק קבוצות: כל שאלה – ממוצע הקבוצה; בבום – נציגי הקבוצות
          <p className="sx-intro-sub">{active} שחקנים · {state.squads.list.length} קבוצות · {countOf(elimQs, 'שאלה אחת', 'שאלות')}{booms.size ? ` · 💥 ${booms.size === 1 ? 'שאלת בום' : `${booms.size} שאלות בום`}` : ''}</p>
        ) : chapter?.team_only ? (
          // פרק של שאלות קבוצתיות בלבד: אין הדחות ואין בום – אש נגד קרח
          <p className="sx-intro-sub">{active} שחקנים · 🔥 אש נגד קרח ❄{total ? ` · ${total === 1 ? 'סבב אחד' : `${total} סבבים`}` : ''}</p>
        ) : (
          <p className="sx-intro-sub">
            {active} שחקנים · {elimQs ?? 0} {noElim ? 'שאלות' : 'שאלות הדחה'}
            {booms.size ? ` · ${booms.size === 1 ? 'שאלת בום' : `${booms.size} שאלות בום`}` : ''}
            {noElim ? ' · בלי הדחות' : ''}
          </p>
        )}
        <div className="sx-intro-path" aria-hidden>
          {Array.from({ length: total ?? 0 }, (_, i) => (booms.has(i + 1)
            ? <em key={i} style={{ '--i': i }}>💥</em>
            : chapter?.team_only || teamNos.has(i + 1) ? <em key={i} style={{ '--i': i }}>🔥</em> : <i key={i} style={{ '--i': i }} />))}
        </div>
        {state.squads ? (
          <div className={`sq-intro-logos ${state.squads.list.length > 12 ? 'is-many' : ''}`}>
            {state.squads.list.map((sq, i) => <SquadLogo key={sq.key} squad={sq} style={{ '--i': i }} />)}
          </div>
        ) : (
        <div className={`sx-intro-av ${active > 28 ? 'is-many' : active > 14 ? 'is-some' : ''}`}>
          {players.filter((p) => p.status === 'active').slice(0, 40).map((p, i) => (
            <span key={p.id} style={{ '--i': i }}><Avatar avatar={p.avatar || {}} name={p.name} className="sx-av" size={48} /><TeamBadge team={p.team} mini /><SquadBadge squad={p.squad} mini /></span>
          ))}
        </div>
        )}
      </div>
    </div>
  );
}

// ---------- פס מידע קבוע: מספר משחק + קוד הצטרפות + טלפון ----------
export function InfoStrip({ state }) {
  const { game } = state;
  const code = String(game.join_code ?? '');
  if (!code && !game.id) return null;
  return (
    <div className="sx-info" aria-label="פרטי הצטרפות">
      {code && <span className="sx-info-code">קוד <b dir="ltr">{code}</b></span>}
      {state.yemotPhone && <span>☎ <b dir="ltr">{state.yemotPhone}</b></span>}
    </div>
  );
}

// ---------- מסך מלא (גם במקש F) ----------
function FullscreenButton() {
  const [on, setOn] = useState(() => !!document.fullscreenElement);
  useEffect(() => {
    const sync = () => setOn(!!document.fullscreenElement);
    const onKey = (e) => {
      if (e.key !== 'f' && e.key !== 'F' && e.key !== 'כ') return;
      if (e.target instanceof HTMLElement && e.target.closest('input, textarea, select')) return;
      toggleFullscreen();
    };
    document.addEventListener('fullscreenchange', sync);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('fullscreenchange', sync);
      window.removeEventListener('keydown', onKey);
    };
  }, []);
  return (
    <button
      type="button" className="sx-mute sx-fs" title={on ? 'יציאה ממסך מלא (F)' : 'מסך מלא (F)'}
      onClick={(e) => { e.stopPropagation(); toggleFullscreen(); }}
    >
      {on ? '🗗' : '⛶'}
    </button>
  );
}

function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
  else document.documentElement.requestFullscreen?.().catch(() => {});
}

// ---------- צלילים: כפתור השתקה + רמז הפעלה ----------
export function SoundControls() {
  const [, force] = useState(0);
  const [hintGone, setHintGone] = useState(false);
  useEffect(() => sound.subscribe(() => force((x) => x + 1)), []);
  useEffect(() => {
    const unlock = () => sound.unlock();
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    const t = sound.demo ? null : setTimeout(() => setHintGone(true), 25000);
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
      clearTimeout(t);
    };
  }, []);
  const ready = sound.ready;
  return (
    <div className="sx-sound">
      <FullscreenButton />
      {/* מנגינת הרקע והצלילים – כל אחד בנפרד (למשל: מנגינה כבויה, צלילים פועלים) */}
      <button
        type="button" className={`sx-mute ${sound.musicOn && ready ? '' : 'is-off'}`}
        title={sound.musicOn ? 'השתקת מנגינת הרקע (B)' : 'הפעלת מנגינת הרקע (B)'} aria-pressed={sound.musicOn}
        onClick={(e) => { e.stopPropagation(); sound.unlock(); sound.setMusicOn(!sound.musicOn); }}
      >
        🎵
      </button>
      <button
        type="button" className="sx-mute"
        title={sound.muted ? 'הפעלת הצלילים (N)' : 'השתקת הצלילים – המנגינה לא מושפעת (N)'} aria-pressed={!sound.muted}
        onClick={(e) => { e.stopPropagation(); sound.unlock(); sound.setMuted(!sound.muted); }}
      >
        {sound.muted || !ready ? '🔇' : '🔊'}
      </button>
      {!ready && !hintGone && <div className="sx-sound-hint">לחצו כדי להפעיל צלילים</div>}
    </div>
  );
}
