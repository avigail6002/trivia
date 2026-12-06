import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import Avatar from '../components/Avatar.jsx';
import ICONS from '../../../shared/icons.json';
import { visibleIconsFor } from './iconSet.js';
import { TIMED, bandOf, firstName } from './heat.js';
import { sound } from './sound.js';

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
  const cls = `sx-media sx-media-${media.kind} ${big ? 'is-big' : ''} ${className}`;
  if (media.kind === 'video') {
    return <div className={cls}><video ref={ref} src={media.url} playsInline controls={false} /></div>;
  }
  if (media.kind === 'audio') {
    return (
      <div className={cls}>
        <div className="sx-audio-viz" aria-hidden>{Array.from({ length: 9 }, (_, i) => <i key={i} style={{ '--i': i }} />)}</div>
        <audio ref={ref} src={media.url} controls />
      </div>
    );
  }
  return <div className={cls}><img src={media.url} alt="" draggable={false} /></div>;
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
            style={{ animationDuration: `${sec * 1000}ms`, animationDelay: `${-(sec * 1000 - msLeft)}ms` }}
          />
        </svg>
        <b key={left}>{left}</b>
      </div>
      <div className="sx-mtimer-msg">{urgent ? 'התמונה נעלמת…' : `התמונה תיעלם בעוד ${left} שניות`}</div>
      <div className="sx-mtimer-bar"><i style={{ animationDuration: `${sec * 1000}ms`, animationDelay: `${-(sec * 1000 - msLeft)}ms` }} key={end} /></div>
    </div>
  );
}

// ---------- מסך בחירת אייקונים: 100 אייקונים ממוספרים ----------
export function AvatarPicker({ players }) {
  const owner = useMemo(() => {
    const m = new Map();
    for (const p of players) if (p.avatar?.text && !p.avatar?.url) m.set(p.avatar.text, p);
    return m;
  }, [players]);
  const without = players.filter((p) => p.avatar?.url || !ICONS.some((i) => i.e === p.avatar?.text));
  const visibleIcons = useMemo(() => visibleIconsFor(players), [players]);
  const columns = visibleIcons.length <= 25 ? 5 : visibleIcons.length <= 40 ? 8 : visibleIcons.length <= 60 ? 10 : 12;
  return (
    <div className="sx-picker">
      <div className="sx-picker-head">
        <h1>בחרו אייקון</h1>
        <p>הקישו בטלפון את <b>מספר האייקון</b> וסולמית <b>#</b> · אייקון שנבחר – תפוס</p>
      </div>
      <div className="sx-picker-grid" style={{ '--pick-columns': columns }}>
        {visibleIcons.map((ic) => {
          const p = owner.get(ic.e);
          return (
            <div key={ic.n} className={`sx-pick ${p ? 'is-taken' : ''}`} style={{ '--c': ic.c }}>
              <span className="sx-pick-n">{ic.n}</span>
              <span className="sx-pick-e">{ic.e}</span>
              {p && <span className="sx-pick-who">{firstName(p.name)}</span>}
            </div>
          );
        })}
      </div>
      {without.length > 0 && (
        <div className="sx-picker-wait">
          <span>עוד לא בחרו:</span>
          {without.slice(0, 30).map((p) => <b key={p.id}>{firstName(p.name)}</b>)}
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
          {children}
        </span>
        {name && <span className="sx-tok-name">{firstName(p.name)}</span>}
      </div>
    </div>
  );
}

export function Logo({ small }) {
  return (
    <div className={`sx-logo ${small ? 'sx-logo-sm' : ''}`} aria-label="חם וקר">
      <span className="sx-logo-hot">חם</span>
      <span className="sx-logo-and">ו</span>
      <span className="sx-logo-cold">קר</span>
    </div>
  );
}

// ---------- מידע על הפרק: כמה נשארו, כמה שאלות עד הבום ----------
export function chapterInfo(state, phase = 0) {
  const { chapter: ch, stage, players } = state;
  const revealed = stage === 'revealed';
  const itemNo = ch?.item_no ?? null;
  const elimQs = ch?.items ? Math.max(0, ch.items - 1) : null;
  let left = null;
  if (elimQs != null && itemNo != null) left = Math.max(0, elimQs - itemNo + (revealed ? 0 : 1));
  else if (ch?.elim_left != null) left = Math.max(0, ch.elim_left - (revealed ? 1 : 0));
  const elimNow = new Set(state.elimination?.eliminated || []);
  const hideElim = revealed && phase < 4;
  const alive = players.filter((p) => p.status === 'active' || (hideElim && (elimNow.has(p.id) || (itemNo != null && p.eliminated_at === itemNo)))).length;
  return { itemNo, elimQs, left, alive };
}

function Funnel({ state, phase }) {
  const boom = state.question?.type === 'boom' || state.stage === 'boom';
  const { itemNo, elimQs, left, alive } = chapterInfo(state, phase);
  let msg;
  if (boom) msg = 'שאלת הבום · הגמר';
  else if (left == null) msg = null;
  else if (left === 0) msg = 'הבא: שאלת הבום';
  else if (left === 1) msg = 'עוד שאלה אחת עד הבום';
  else msg = `עוד ${left} שאלות עד הבום`;
  const dots = elimQs != null && itemNo != null && !boom ? Array.from({ length: elimQs }, (_, i) => {
    const n = i + 1;
    const done = n < itemNo || (n === itemNo && state.stage === 'revealed');
    return <i key={n} className={done ? 'is-done' : n === itemNo ? 'is-cur' : ''} />;
  }) : null;
  return (
    <div className={`sx-funnel ${boom ? 'is-boom' : ''}`}>
      <div className="sx-funnel-l">
        <span>נשארו</span><b key={alive} className="sx-bump">{alive}</b>
        {msg && <><span className="sx-funnel-sep">·</span><span>{msg}</span></>}
      </div>
      {dots && <div className="sx-funnel-dots">{dots}<em>💥</em></div>}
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

function TimerRing({ state, left, serverNow }) {
  const { stage } = state;
  if (!TIMED.includes(stage)) {
    if (stage === 'idle' || stage === 'boom' || stage === 'media' || stage === 'media_after') return null;
    const done = stage === 'revealed';
    const label = done ? 'חשיפה' : stage === 'est_closed' ? 'ההערכות נסגרו' : state.question?.type === 'poll' && stage === 'closed' ? 'ההצבעה נסגרה' : 'הזמן נגמר';
    return (
      <div className={`sx-ring sx-ring-done ${done ? 'is-rev' : ''}`}>
        <span>{done ? '✦' : '⏱'}</span>
        <small>{label}</small>
      </div>
    );
  }
  const total = (state.time_limit_sec || 1) * 1000;
  const elapsed = Math.max(0, Math.min(total, serverNow() - (state.opened_at || 0)));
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

const TYPE_NAME = { choice: 'אמריקאית', number: 'מספרית', poll: 'סקר', boom: 'שאלת בום' };

export function TopBar({ state, left, serverNow, phase }) {
  const { question: q, chapter } = state;
  const { itemNo, elimQs } = chapterInfo(state, phase);
  const boom = q?.type === 'boom' || state.stage === 'boom';
  return (
    <header className={`sx-top ${boom ? 'is-boom' : ''}`}>
      <div className="sx-top-r">
        <div className="sx-qnum">
          {chapter && <small>פרק {chapter.number}</small>}
          {boom ? <b className="sx-qnum-boom">💥</b> : <><b>{itemNo ?? q?.number ?? state.index + 1}</b><span>/ {elimQs ?? state.total}</span></>}
        </div>
        <div className="sx-chips">
          {q && <span className={`sx-chip sx-chip-type is-${q.type}`}>{TYPE_NAME[q.type] || 'שאלה'}</span>}
          {q?.category && <span className="sx-chip">{q.category}</span>}
        </div>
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
  const cls = len > 110 ? 'sx-l3' : len > 60 ? 'sx-l2' : 'sx-l1';
  return (
    <h1 key={`${q?.id}:${text}`} className={`sx-qtext ${cls} ${small ? 'sx-qtext-sm' : ''}`}>
      {words.map((w, i) => (
        <Fragment key={i}>{i > 0 && ' '}<span style={{ '--i': i }}>{w}</span></Fragment>
      ))}
    </h1>
  );
}

// ---------- כרטיס תשובה ----------
export function OptionCard({ o, revealed, i = 0 }) {
  const b = revealed ? bandOf(o.percent) : null;
  return (
    <div className={`sx-opt ${b ? 'is-hot' : ''}`} style={{ '--heat': b?.color, '--i': i }}>
      <span className="sx-opt-n">{o.n}</span>
      <span className="sx-opt-t">{o.text}</span>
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

// ---------- רצועת היציע (רקע; האייקונים עצמם בשכבת ה-Field) ----------
export function GalleryStrip({ n }) {
  return (
    <div className="sx-gal">
      <div className="sx-gal-h"><span>יציע</span>{n > 0 && <b>{n}</b>}</div>
    </div>
  );
}

// ---------- כרטיסי פתיחה: פרק / בום / המתנה ----------
export function IntroCard({ state, kind }) {
  const { chapter, players } = state;
  const active = players.filter((p) => p.status === 'active').length;
  const elimQs = chapter?.items ? Math.max(0, chapter.items - 1) : 6;
  if (kind === 'boom') {
    return (
      <div className="sx-intro sx-intro-boom">
        <div className="sx-intro-blast" aria-hidden><i /><i /><i /></div>
        <div className="sx-intro-in">
          <div className="sx-intro-kicker">הגמר</div>
          <div className="sx-intro-mode sx-boomtxt">שאלת בום <span>💥</span></div>
          <p className="sx-intro-sub">{active} שחקנים · מצאו את המספר הסודי · מי שפוגע ראשון – מנצח</p>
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
        <p className="sx-intro-sub">{active} שחקנים · {elimQs} שאלות הדחה · ואז שאלת בום</p>
        <div className="sx-intro-path" aria-hidden>
          {Array.from({ length: elimQs }, (_, i) => <i key={i} style={{ '--i': i }} />)}
          <em style={{ '--i': elimQs }}>💥</em>
        </div>
        <div className="sx-intro-av">
          {players.filter((p) => p.status === 'active').slice(0, 40).map((p, i) => (
            <span key={p.id} style={{ '--i': i }}><Avatar avatar={p.avatar || {}} name={p.name} className="sx-av" size={48} /></span>
          ))}
        </div>
      </div>
    </div>
  );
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
    const t = setTimeout(() => setHintGone(true), 25000);
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
      clearTimeout(t);
    };
  }, []);
  const ready = sound.ready;
  return (
    <div className="sx-sound">
      <button
        type="button" className="sx-mute"
        title={sound.muted ? 'הפעלת צלילים' : 'השתקה'}
        onClick={(e) => { e.stopPropagation(); sound.unlock(); sound.setMuted(!sound.muted); }}
      >
        {sound.muted || !ready ? '🔇' : '🔊'}
      </button>
      {!ready && !hintGone && <div className="sx-sound-hint">לחצו כדי להפעיל צלילים</div>}
    </div>
  );
}
