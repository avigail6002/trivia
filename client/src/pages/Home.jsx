import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useToast } from '../components/Toast.jsx';
import { fmtAgo, fmtDate, greeting, hebrewDate } from '../components/format.js';

// דף הבית של האזור האישי: ברכה, "המשחק הבא" עם שלבי ההכנה, החבילה, הנתונים שלי (מונים שרצים),
// המשחקים האחרונים, טיפ יומי, ומה עוד יש לגלות באתר. הכול מ-/api/games/home

const STATUS_ICON = { draft: '✏️', live: '🔥', ended: '🏆' };
const STATUS_TEXT = { draft: 'טיוטה', live: 'פעיל עכשיו', ended: 'הסתיים' };
const gameLink = (g) => (g.status === 'live' ? `/admin/host/${g.id}` : g.status === 'ended' ? `/admin/games/${g.id}/report` : `/admin/games/${g.id}/edit`);
const n = (x) => Number(x || 0).toLocaleString('he-IL');

// טיפים – אחד ליום (לפי התאריך), ועוד אחד בלחיצה
const TIPS = [
  { icon: '💥', text: 'שאלת בום בסוף הפרק מכריעה מי ממשיך – כל שחקן מנחש מספר, והכי קרוב מנצח.', to: '/admin/guide', link: 'איך זה עובד' },
  { icon: '💣', text: 'שדה מוקשים: השחקנים בוחרים תשובות נכונות, ומי שעולה על מוקש – בחוץ. מתח עד הרגע האחרון.', to: '/admin/questions', link: 'למאגר השאלות' },
  { icon: '🔥', text: 'אש נגד קרח: שתי קבוצות מתחרות על אותה שאלה – מושלם לפתוח ערב ולחמם את הקהל.', to: '/admin/questions', link: 'לשאלות הקבוצתיות' },
  { icon: '📥', text: 'יש לכם שאלות בקובץ אקסל? אפשר לייבא את כולן למאגר בבת אחת.', to: '/admin/questions', link: 'לייבוא שאלות' },
  { icon: '🎁', text: 'אין זמן להכין? משחק מוכן – שאלות, פרקים ובומים – נכנס לחשבון שלכם בלחיצה אחת, ואפשר לערוך בו הכול.', to: '/admin/games', link: 'למשחקים המוכנים' },
  { icon: '📋', text: 'רושמים שחקנים מראש? הם יופיעו עם השם והתמונה כבר מההקשה הראשונה.', to: '/admin/players', link: 'לרשימת השחקנים' },
  { icon: '💡', text: 'ברשימות הרעיונות יש מאות שאלות מוכנות לפי נושאים – מעתיקים למאגר ומשתמשים.', to: '/admin/ideas', link: 'לרשימות הרעיונות' },
  { icon: '🖥', text: 'את מסך ההקרנה אפשר לפתוח מכל מחשב שמחובר למקרן – בקישור מכרטיס המשחק.', to: '/admin/guide', link: 'למדריך' },
];

// מונה שרץ מ-0 עד המספר (פעם אחת, כשהדף נטען). מי שביקש פחות תנועה – רואה מיד את המספר
function useCountUp(target, ms = 900) {
  const [v, setV] = useState(0);
  const raf = useRef(0);
  useEffect(() => {
    if (!target || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) { setV(target); return undefined; }
    const t0 = performance.now();
    const tick = (t) => {
      const p = Math.min(1, (t - t0) / ms);
      setV(Math.round(target * (1 - (1 - p) ** 3)));
      if (p < 1) raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [target, ms]);
  return v;
}

export default function Home() {
  const toast = useToast();
  const { account } = useAuth();
  const [d, setD] = useState(null);
  useEffect(() => { api('/api/games/home').then(setD).catch((e) => toast(e.message, 'error')); }, [toast]);

  const first = String(account?.name || '').trim().split(/\s+/)[0];
  const now = new Date();
  const next = d?.next;
  const lead = !d ? '' : !d.games.total ? 'בואו נבנה יחד את המשחק הראשון שלכם – זה לוקח כמה דקות.'
    : next?.status === 'live' ? `"${next.name}" פעיל עכשיו – בהצלחה! 🎉`
      : next ? `"${next.name}" מחכה לכם – עוד כמה צעדים והוא מוכן.`
        : 'מוכנים לערב הבא? משחק חדש מחכה שתבנו אותו.';

  return (
    <div className="home">
      <section className="home-hero">
        <div className="home-hero-text">
          <p className="dash-date">{now.toLocaleDateString('he-IL', { weekday: 'long' })} · {hebrewDate(now)} · {fmtDate(now)}</p>
          <h1>{greeting()}{first ? `, ${first}` : ''} <span aria-hidden="true">👋</span></h1>
          <p className="home-lead">{lead || ' '}</p>
          <div className="home-cta">
            {next?.status === 'live' ? <Link className="btn btn-gold btn-lg" to={`/admin/host/${next.id}`}>▶ ללוח המנחה</Link>
              : next ? <Link className="btn btn-gold btn-lg" to={`/admin/games/${next.id}/edit`}>✏️ להמשיך לבנות</Link>
                : <Link className="btn btn-gold btn-lg" to="/admin/games/new">+ משחק חדש</Link>}
            <Link className="btn btn-ghost" to="/admin/games">כל המשחקים שלי</Link>
          </div>
        </div>
        <div className="home-art" aria-hidden="true">
          <span className="ha-7">7</span>
          <span className="ha-f ha-1">🔥</span>
          <span className="ha-f ha-2">❄️</span>
          <span className="ha-f ha-3">💥</span>
          <span className="ha-f ha-4">🏆</span>
        </div>
      </section>

      {d?.unread > 0 && (
        <Link className="home-notice" to="/admin/contact">
          <span aria-hidden="true">💬</span> {d.unread === 1 ? 'יש לכם מענה חדש מהתמיכה' : `יש לכם ${d.unread} מענים חדשים מהתמיכה`} <b aria-hidden="true">←</b>
        </Link>
      )}

      {!d ? <p className="subtitle">טוען…</p> : (
        <>
          <div className="home-grid">
            <NextGame next={next} ent={d.entitlement} ready={d.explore.ready_games} />
            <Plan ent={d.entitlement} />
          </div>
          <Stats d={d} />
          {d.recent.length > 0 && <Recent games={d.recent} />}
          <Explore d={d} />
        </>
      )}
    </div>
  );
}

// ---------- המשחק הבא: שלבי ההכנה עם פס התקדמות ----------
function NextGame({ next, ent, ready }) {
  if (!next) {
    return (
      <section className="card home-card home-next is-empty">
        <span className="home-next-ic" aria-hidden="true">🎲</span>
        <h2>בואו נתחיל משחק חדש</h2>
        <p className="subtitle">בונים רצף שאלות, מוסיפים בום לסיום – והקהל מתקשר ומשחק מהטלפון.</p>
        <div className="home-cta">
          <Link className="btn btn-primary" to="/admin/games/new">+ משחק חדש</Link>
          {ready > 0 && <Link className="btn btn-outline" to="/admin/games">🎁 או משחק מוכן בלחיצה</Link>}
        </div>
      </section>
    );
  }
  const live = next.status === 'live';
  const steps = [
    { done: true, label: 'יצירת המשחק' },
    { done: next.question_count > 0, label: next.question_count ? `${next.question_count} שאלות ברצף` : 'הוספת שאלות', to: `/admin/games/${next.id}/edit` },
    { done: next.boom_count > 0, label: next.boom_count ? 'יש שאלת בום 💥' : 'שאלת בום לסיום (מומלץ)', to: `/admin/games/${next.id}/edit` },
    {
      done: live || ent.can_start,
      label: ent.can_start || live ? 'יש חבילה להפעלה' : '🔒 בחירת חבילה לפני ההפעלה',
      to: ent.can_start || live ? null : '/admin/account',
    },
    { done: live, label: live ? 'המשחק פעיל!' : 'פתיחת הלובי', to: `/admin/host/${next.id}` },
  ];
  const done = steps.filter((s) => s.done).length;
  return (
    <section className={`card home-card home-next gc-${next.status}`} aria-labelledby="hn-h">
      <div className="home-card-head">
        <span className="home-next-ic" aria-hidden="true">{STATUS_ICON[next.status]}</span>
        <div>
          <small>{live ? 'פעיל עכשיו' : 'המשחק הבא שלכם'}</small>
          <h2 id="hn-h"><Link to={gameLink(next)}>{next.name}</Link></h2>
        </div>
        <span className="home-progress-n">{done}/{steps.length}</span>
      </div>
      <div className="home-progress" role="progressbar" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={done} aria-label="שלבי ההכנה">
        <i style={{ width: `${(done / steps.length) * 100}%` }} />
      </div>
      <ol className="home-steps">
        {steps.map((s) => (
          <li key={s.label} className={s.done ? 'is-done' : ''}>
            <span className="hs-mark" aria-hidden="true">{s.done ? '✓' : ''}</span>
            {s.to && !s.done ? <Link to={s.to}>{s.label}</Link> : <span>{s.label}</span>}
            <span className="sr-only">{s.done ? ' – בוצע' : ' – עוד לא'}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

// ---------- החבילה שלי ----------
function Plan({ ent }) {
  const items = [
    ent.subscription_until && { icon: '⭐', text: <>מנוי פעיל עד <b>{fmtDate(ent.subscription_until)}</b></> },
    ent.event_passes > 0 && { icon: '🎟', text: ent.event_passes === 1 ? <>כרטיס אירוע <b>אחד</b> מחכה לכם</> : <><b>{ent.event_passes}</b> כרטיסי אירוע מחכים לכם</> },
    ent.trial_players > 0 && { icon: '🎈', text: <>משחק ניסיון עד <b>{ent.trial_players}</b> משתתפים</> },
  ].filter(Boolean);
  return (
    <section className="card home-card home-plan" aria-labelledby="hp-h">
      <h2 id="hp-h">החבילה שלי</h2>
      {items.length ? (
        <ul className="plan-list">
          {items.map((it, i) => <li key={i}><span aria-hidden="true">{it.icon}</span><span>{it.text}</span></li>)}
        </ul>
      ) : (
        <p className="plan-empty">עוד אין לכם חבילה. אפשר לבנות משחק כבר עכשיו, ולבחור חבילה לפני ההפעלה.</p>
      )}
      <Link className="dash-more" to="/admin/account">{items.length ? 'פרטי החשבון ←' : 'לחבילות ←'}</Link>
    </section>
  );
}

// ---------- הנתונים שלי: מונים שרצים ----------
function Stat({ icon, value, label, i }) {
  const v = useCountUp(value);
  return (
    <div className="card home-stat" style={{ '--i': i }}>
      <span className="home-stat-ic" aria-hidden="true">{icon}</span>
      <b aria-hidden="true">{n(v)}</b>
      <span className="sr-only">{n(value)}</span>
      <small>{label}</small>
    </div>
  );
}

function Stats({ d }) {
  const t = d.totals;
  return (
    <section className="home-stats" aria-label="הנתונים שלי">
      <Stat i={0} icon="🎮" value={d.games.total} label={d.games.ended ? `משחקים · ${d.games.ended} כבר התקיימו` : 'משחקים שיצרתם'} />
      <Stat i={1} icon="👥" value={t.participants} label="משתתפים הצטרפו למשחקים שלכם" />
      <Stat i={2} icon="📞" value={t.answers} label="הקשות נקלטו מהטלפונים" />
      <Stat i={3} icon="📚" value={t.questions} label="שאלות במאגר שלכם" />
    </section>
  );
}

// ---------- המשחקים האחרונים ----------
function Recent({ games }) {
  return (
    <section className="home-section" aria-labelledby="hr-h">
      <div className="home-section-head">
        <h2 id="hr-h">המשחקים האחרונים</h2>
        <Link className="dash-more" to="/admin/games">לכל המשחקים ←</Link>
      </div>
      <div className="home-recent">
        {games.map((g, i) => (
          <Link key={g.id} to={gameLink(g)} className={`card home-game gc-${g.status}`} style={{ '--i': i }}>
            <span className="home-game-ic" aria-hidden="true">{STATUS_ICON[g.status]}</span>
            <b>{g.name}</b>
            <small>{STATUS_TEXT[g.status]} · {g.question_count} שאלות{g.player_count ? ` · ${g.player_count} משתתפים` : ''}</small>
            <small className="home-game-when">{fmtAgo(g.touched_at)}</small>
          </Link>
        ))}
      </div>
    </section>
  );
}

// ---------- עוד לגלות: טיפ יומי ואריחים לכל חלקי האתר ----------
function Explore({ d }) {
  const { isAdmin } = useAuth();
  const day = Math.floor(Date.now() / 86400000);
  const [k, setK] = useState(day % TIPS.length);
  const tip = TIPS[k];
  const tiles = [
    d.explore.ready_games > 0 && { icon: '🎁', title: 'משחקים מוכנים', text: `${d.explore.ready_games} ערבים שלמים, בלחיצה אחת`, to: '/admin/games' },
    d.explore.idea_lists > 0 && { icon: '💡', title: 'רשימות רעיונות', text: `${d.explore.idea_lists} רשימות שאלות לפי נושאים`, to: '/admin/ideas' },
    { icon: '📚', title: 'מאגר השאלות', text: 'כל השאלות שלכם, בחמישה סוגים', to: '/admin/questions' },
    { icon: '👥', title: 'שחקנים', text: 'רישום מראש, שמות ותמונות', to: '/admin/players' },
    { icon: '📖', title: 'המדריך', text: 'איך מנחים ערב מוצלח', to: '/admin/guide' },
    !isAdmin && { icon: '💬', title: 'צריכים עזרה?', text: 'אנחנו כאן – כתבו לנו', to: '/admin/contact' },
  ].filter(Boolean);
  return (
    <section className="home-section" aria-labelledby="he-h">
      <div className="home-section-head"><h2 id="he-h">עוד דברים לגלות</h2></div>
      <div className="home-tip" key={k}>
        <span className="home-tip-ic" aria-hidden="true">{tip.icon}</span>
        <div>
          <small>הטיפ של היום</small>
          <p>{tip.text} <Link to={tip.to}>{tip.link} ←</Link></p>
        </div>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setK((x) => (x + 1) % TIPS.length)}>עוד טיפ ↻</button>
      </div>
      <div className="home-explore">
        {tiles.map((t, i) => (
          <Link key={t.title} to={t.to} className="card home-tile" style={{ '--i': i }}>
            <span aria-hidden="true">{t.icon}</span>
            <b>{t.title}</b>
            <small>{t.text}</small>
          </Link>
        ))}
      </div>
    </section>
  );
}
