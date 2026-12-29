import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import Modal from '../components/Modal.jsx';
import { useToast } from '../components/Toast.jsx';
import { fmtAgo, fmtDate, greeting, hebrewDate, shekel } from '../components/format.js';

// לוח הבקרה של ניהול המערכת: מה מחכה לטיפול, מספרי המפתח מול התקופה הקודמת, הכנסות ב-6 חודשים,
// משחקים פעילים עכשיו, פעילות אחרונה ומצב המערכת. הכול מ-/api/admin/stats

const T = '/admin';
const monthName = (ym, opts = { month: 'long' }) => {
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('he-IL', opts);
};
const plural = (n, one, many) => (n === 1 ? one : `${n} ${many}`);

export default function Dashboard() {
  const toast = useToast();
  const { account } = useAuth();
  const [s, setS] = useState(null);
  useEffect(() => { api('/api/admin/stats').then(setS).catch((e) => toast(e.message, 'error')); }, [toast]);

  const first = String(account?.name || '').trim().split(/\s+/)[0];
  const now = new Date();

  return (
    <div className="dash">
      <header className="dash-hello">
        <p className="dash-date">
          {now.toLocaleDateString('he-IL', { weekday: 'long' })} · {hebrewDate(now)} · {fmtDate(now)}
        </p>
        <h1>{greeting()}{first ? `, ${first}` : ''} <span aria-hidden="true">👋</span></h1>
      </header>

      {!s ? <p className="subtitle">טוען…</p> : (
        <>
          <Attention s={s} onTransferCount={(n) => setS((x) => ({ ...x, transfer_waiting: n }))} />
          <Kpis s={s} />
          <div className="dash-grid">
            <RevenueCard s={s} />
            <LiveGames games={s.live_games || []} />
            <Recent items={s.recent || []} />
            <Health s={s} />
          </div>
        </>
      )}
    </div>
  );
}

// ---------- מה מחכה לטיפול ----------
function Attention({ s, onTransferCount }) {
  const [transfers, setTransfers] = useState(false);   // חלון בקשות התשלום פתוח
  const items = [
    s.tickets.waiting > 0 && {
      icon: '💬', n: s.tickets.waiting, to: `${T}/tickets?waiting=1`,
      label: s.tickets.waiting === 1 ? 'פנייה ממתינה למענה' : 'פניות ממתינות למענה',
    },
    s.transfer_waiting > 0 && {
      icon: '🏦', n: s.transfer_waiting, onClick: () => setTransfers(true),
      label: s.transfer_waiting === 1 ? 'בקשת תשלום בהעברה מחכה לאישור' : 'בקשות תשלום בהעברה מחכות לאישור',
    },
    s.mail.pending > 0 && {
      icon: '✉️', n: s.mail.pending, to: `${T}/mail-log?status=pending`,
      label: s.mail.pending === 1 ? 'מייל נכשל וממתין לשליחה חוזרת' : 'מיילים נכשלו וממתינים לשליחה חוזרת',
    },
    s.mail.configured === false && {
      icon: '⚙️', n: null, to: `${T}/mail-log`,
      label: 'שליחת המיילים לא מוגדרת', note: 'BREVO_API_KEY ו-MAIL_FROM_EMAIL בקובץ ההגדרות',
    },
    s.auth.failed_logins >= 5 && {
      icon: '🛡️', n: s.auth.failed_logins, to: `${T}/logins`,
      label: 'ניסיונות כניסה שנכשלו ב-24 שעות',
    },
  ].filter(Boolean);

  // החלון נשאר גם כשמתעלמים מהבקשה האחרונה וההודעה עצמה נעלמת
  const dialog = <TransferWaiting open={transfers} onClose={() => setTransfers(false)} onCount={onTransferCount} />;
  if (!items.length) {
    return (
      <>
      <div className="dash-calm" role="status">
        <span className="dash-calm-ic" aria-hidden="true">✓</span>
        <div><b>הכול מטופל</b><span>אין פניות, בקשות או מיילים שמחכים לך</span></div>
      </div>
      {dialog}
      </>
    );
  }
  return (
    <section className="dash-todo" aria-label="מחכה לטיפול">
      {items.map((it) => {
        const body = (
          <>
            <span className="todo-ic" aria-hidden="true">{it.icon}</span>
            {it.n != null && <b className="todo-n">{it.n}</b>}
            <span className="todo-text">
              {it.label}
              {it.note && <small dir="ltr">{it.note}</small>}
            </span>
            <span className="todo-go" aria-hidden="true">←</span>
          </>
        );
        return it.onClick
          ? <button key={it.icon} type="button" className="todo-item" aria-haspopup="dialog" onClick={it.onClick}>{body}</button>
          : <Link key={it.icon} to={it.to} className="todo-item">{body}</Link>;
      })}
      {dialog}
    </section>
  );
}

// בקשות התשלום בהעברה שמחכות: מי ביקש, מה, ואיפה זה עומד. "התעלם" מוריד את הבקשה מלוח הבקרה בלבד
function TransferWaiting({ open, onClose, onCount }) {
  const toast = useToast();
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');
  const [ignored, setIgnored] = useState([]);   // מה שסומן עכשיו: נשאר בחלון עם "ביטול" עד הסגירה
  const [busy, setBusy] = useState(null);

  useEffect(() => {
    if (!open) return;
    setItems(null); setIgnored([]); setError('');
    api('/api/admin/transfer-waiting').then((r) => { setItems(r.items); onCount(r.items.length); }).catch((e) => setError(e.message));
  }, [open]);   // eslint-disable-line react-hooks/exhaustive-deps

  const mark = async (id, on) => {
    setBusy(id);
    try {
      const r = await api(`/api/admin/tickets/${id}/ignore`, { method: 'POST', body: { ignored: on } });
      setIgnored((x) => (on ? [...x, id] : x.filter((i) => i !== id)));
      onCount(r.transfer_waiting);
    } catch (e) { toast(e.message, 'error'); }
    setBusy(null);
  };

  return (
    <Modal open={open} wide className="tw-dialog" title="בקשות תשלום בהעברה" onClose={onClose}
      footer={(
        <>
          <button type="button" className="btn btn-primary" onClick={onClose}>סגירה</button>
          <Link className="btn btn-ghost" to={`${T}/tickets?topic=billing`}>לכל הפניות בנושא תשלום</Link>
        </>
      )}>
      {error ? <div className="alert alert-error" role="alert">{error}</div>
        : !items ? <p className="subtitle">טוען…</p>
          : !items.length ? <div className="empty">אין בקשות שמחכות לאישור</div> : (
            <>
              <p className="hint tw-hint">"התעלם" מוריד את הבקשה מלוח הבקרה. הפנייה נשארת ברשימת הפניות, והלקוח לא מקבל הודעה. אם הלקוח יכתוב שוב, הבקשה תחזור לכאן.</p>
              <ul className="tw-list">
                {items.map((t) => {
                  const off = ignored.includes(t.id);
                  const r = t.request;
                  return (
                    <li key={t.id} className={off ? 'is-off' : ''}>
                      <div className="tw-main">
                        <b>{t.account_name || t.email}</b>
                        <span>{r.product_name} · עד {r.players} משתתפים{r.price_agorot != null && ` · ${shekel(r.price_agorot)}`}</span>
                        <small>
                          {off ? 'לא תופיע יותר בלוח הבקרה'
                            : t.proof ? <strong>הלקוח צירף קובץ, לבדוק אם הכסף התקבל</strong>
                              : t.answered ? 'נשלח מענה, ממתינים ללקוח' : 'בקשה חדשה, עוד לא נענתה'}
                          {!off && ` · ${fmtAgo(t.updated_at)}`}
                        </small>
                      </div>
                      <div className="tw-acts">
                        {off
                          ? <button type="button" className="btn btn-ghost btn-sm" disabled={busy === t.id} onClick={() => mark(t.id, false)}>ביטול</button>
                          : (
                            <>
                              <Link className="btn btn-outline btn-sm" to={`${T}/tickets/${t.id}`}>לפנייה</Link>
                              <button type="button" className="btn btn-outline btn-sm" disabled={busy === t.id} onClick={() => mark(t.id, true)}
                                aria-label={`התעלם מהבקשה של ${t.account_name || t.email}`}>התעלם</button>
                            </>
                          )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
    </Modal>
  );
}

// ---------- מספרי המפתח, מול התקופה הקודמת ----------
// השינוי מול התקופה הקודמת: באחוזים (pct, כשהיה בסיס) או בהפרש עצמו. עלייה = טוב (ירוק ▲), ירידה = אדום ▼
function Delta({ cur, base, vs, pct = false, fmt = (n) => n.toLocaleString('he-IL') }) {
  const diff = cur - base;
  if (!diff) return <span className="kpi-delta is-flat">ללא שינוי לעומת {vs}</span>;
  const val = pct && base > 0 ? `${Math.round((Math.abs(diff) / base) * 100)}%` : fmt(Math.abs(diff));
  return (
    <span className={`kpi-delta ${diff > 0 ? 'is-up' : 'is-down'}`}>
      <span aria-hidden="true">{diff > 0 ? '▲' : '▼'} </span>
      <span className="sr-only">{diff > 0 ? 'עלייה של' : 'ירידה של'} </span>
      {val} לעומת {vs}
    </span>
  );
}

function Kpis({ s }) {
  const prevName = monthName(s.prev_period.month);
  const prevRange = s.prev_period.to_day === 1 ? `1 ב${prevName}` : `1–${s.prev_period.to_day} ב${prevName}`;
  const tiles = [
    {
      icon: '💰', label: 'הכנסות החודש', value: shekel(s.revenue_month_agorot), to: `${T}/sales`,
      delta: <Delta cur={s.revenue_month_agorot} base={s.revenue_prev_same_agorot} vs={prevRange} pct fmt={shekel} />,
      note: s.purchases_month ? plural(s.purchases_month, 'רכישה אחת', 'רכישות') : 'עוד אין רכישות החודש',
    },
    {
      icon: '👋', label: 'לקוחות חדשים השבוע', value: s.signups_week, to: `${T}/customers`,
      delta: <Delta cur={s.signups_week} base={s.signups_prev_week} vs="השבוע שעבר" />,
      note: `${s.customers} לקוחות בסך הכול`,
    },
    {
      icon: '🎮', label: 'משחקים ב-30 יום', value: s.played_30.games, to: `${T}/games`,
      delta: <Delta cur={s.played_30.games} base={s.played_prev_30.games} vs="30 הימים שלפני" />,
      note: `${s.games_total} משחקים במערכת`,
    },
    {
      icon: '📞', label: 'השתתפויות ב-30 יום', value: s.played_30.joins.toLocaleString('he-IL'),
      delta: <Delta cur={s.played_30.joins} base={s.played_prev_30.joins} vs="30 הימים שלפני" pct />,
      note: 'שחקנים שהתקשרו והצטרפו למשחק',
    },
  ];
  return (
    <div className="dash-kpis">
      {tiles.map((t, i) => {
        const body = (
          <>
            <span className="kpi-ic" aria-hidden="true">{t.icon}</span>
            <small className="kpi-label">{t.label}</small>
            <b className="kpi-value">{t.value}</b>
            {t.delta}
            <span className="kpi-note">{t.note}</span>
          </>
        );
        return t.to
          ? <Link key={t.label} to={t.to} className="card kpi" style={{ '--i': i }}>{body}</Link>
          : <div key={t.label} className="card kpi" style={{ '--i': i }}>{body}</div>;
      })}
    </div>
  );
}

// ---------- הכנסות ב-6 החודשים האחרונים (עמודות; החודש הנוכחי מודגש, הקודמים באפור) ----------
// קנה מידה "עגול" לציר: 1 / 2 / 5 × חזקה של 10, בערך 4 קווים
function niceTicks(max) {
  if (max <= 0) return [0];
  const raw = max / 4;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((k) => k * pow).find((x) => x >= raw);
  const top = Math.ceil(max / step) * step;
  return Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
}
const tickText = (sh) => (sh >= 10000 ? `₪${(sh / 1000).toLocaleString('he-IL')} אלף` : `₪${sh.toLocaleString('he-IL')}`);

function RevenueCard({ s }) {
  const data = s.revenue_months.map((m) => ({ ...m, sh: m.agorot / 100 }));
  const empty = data.every((m) => !m.agorot);
  const ticks = niceTicks(Math.max(...data.map((m) => m.sh)));
  const top = ticks[ticks.length - 1] || 1;
  const cur = data.length - 1;
  const maxI = data.reduce((best, m, i) => (m.sh > data[best].sh ? i : best), 0);
  const total = data.reduce((a, m) => a + m.agorot, 0);

  return (
    <section className="card dash-card dash-revenue" aria-labelledby="rv-h">
      <div className="dash-card-head">
        <h2 id="rv-h">הכנסות ב-6 החודשים האחרונים</h2>
        <span className="dash-card-sub">{shekel(total)} בסך הכול</span>
      </div>
      <div className="rv-chart">
        <div className="rv-plot">
          {ticks.map((t) => (
            <div key={t} className="rv-grid" style={{ bottom: `${(t / top) * 100}%` }}>
              <span>{tickText(t)}</span>
            </div>
          ))}
          <div className="rv-cols">
            {data.map((m, i) => {
              const h = (m.sh / top) * 100;
              const label = i === cur || (i === maxI && m.sh > 0);
              const name = `${monthName(m.month)} ${m.month.slice(0, 4)}${i === cur ? ' (עד היום)' : ''}`;
              return (
                <button key={m.month} type="button" className={`rv-col${i === cur ? ' is-current' : ''}`} style={{ '--h': `${h}%` }}
                  aria-label={`${name}: ${shekel(m.agorot)}, ${plural(m.purchases, 'רכישה אחת', 'רכישות')}`}>
                  {label && !empty && <span className="rv-val">{shekel(m.agorot)}</span>}
                  <span className="rv-bar" />
                  <span className="rv-tip" aria-hidden="true">
                    <b>{shekel(m.agorot)}</b>
                    <span>{name}</span>
                    <span>{m.purchases ? plural(m.purchases, 'רכישה אחת', 'רכישות') : 'אין רכישות'}</span>
                  </span>
                </button>
              );
            })}
          </div>
          {empty && <p className="rv-empty">עוד אין הכנסות בחצי השנה האחרונה – כשיהיו רכישות, הגרף יתמלא כאן</p>}
        </div>
        <div className="rv-axis" aria-hidden="true">
          {data.map((m, i) => <span key={m.month} className={i === cur ? 'is-current' : ''}>{i === cur ? 'החודש' : monthName(m.month)}</span>)}
        </div>
      </div>
      <details className="rv-table">
        <summary>הנתונים בטבלה</summary>
        <table className="table">
          <thead><tr><th>חודש</th><th>הכנסות</th><th>רכישות</th></tr></thead>
          <tbody>
            {data.map((m, i) => (
              <tr key={m.month}>
                <td>{monthName(m.month)} {m.month.slice(0, 4)}{i === cur ? ' (עד היום)' : ''}</td>
                <td>{shekel(m.agorot)}</td>
                <td>{m.purchases}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </section>
  );
}

// ---------- משחקים פעילים עכשיו ----------
function LiveGames({ games }) {
  return (
    <section className="card dash-card dash-live" aria-labelledby="lv-h">
      <div className="dash-card-head">
        <h2 id="lv-h">{games.length > 0 && <span className="live-dot" aria-hidden="true" />}משחקים פעילים עכשיו</h2>
        {games.length > 0 && <span className="dash-count">{games.length}</span>}
      </div>
      {!games.length ? (
        <div className="dash-empty">
          <span aria-hidden="true">😴</span>
          <b>אין משחקים פעילים כרגע</b>
          <small>כשלקוח יפתח את הלובי, המשחק יופיע כאן</small>
        </div>
      ) : (
        <ul className="live-list">
          {games.map((g) => (
            <li key={g.id}>
              <Link to={`/games/${g.id}/report`} className="live-name">{g.name}</Link>
              <div className="live-meta">
                {g.owner_id
                  ? <Link to={`${T}/customers/${g.owner_id}`}>{g.owner_name || g.owner_email}</Link>
                  : <span>—</span>}
                <span>👥 {g.players}</span>
                {g.chapter_no > 0 && <span>פרק {g.chapter_no}</span>}
                <span title="הפעולה האחרונה של המנחה">{fmtAgo(g.touched_at)}</span>
              </div>
            </li>
          ))}
        </ul>
      )}
      <Link className="dash-more" to={`${T}/games`}>לכל המשחקים ←</Link>
    </section>
  );
}

// ---------- פעילות אחרונה ----------
const KIND = {
  signup: { icon: '👋', cls: 'is-signup' },
  purchase: { icon: '💳', cls: 'is-purchase' },
  ticket: { icon: '💬', cls: 'is-ticket' },
};
const PAY_NOTE = { granted: 'ניתן ידנית', prepaid: 'העברה · ממתין למימוש הקופון' };

function Recent({ items }) {
  return (
    <section className="card dash-card dash-recent" aria-labelledby="rc-h">
      <div className="dash-card-head"><h2 id="rc-h">פעילות אחרונה</h2></div>
      {!items.length ? (
        <div className="dash-empty">
          <span aria-hidden="true">🌱</span>
          <b>עוד אין פעילות</b>
          <small>הרשמות, רכישות ופניות חדשות יופיעו כאן</small>
        </div>
      ) : (
        <ul className="feed">
          {items.map((e) => {
            const who = e.name || e.email || 'לקוח שנמחק';
            const to = e.kind === 'ticket' ? `${T}/tickets/${e.ref_id}` : e.account_id ? `${T}/customers/${e.account_id}` : null;
            const text = e.kind === 'signup' ? <>הרשמה חדשה: <b>{who}</b>{e.extra === 'google' && <small> · דרך Google</small>}</>
              : e.kind === 'purchase' ? <><b>{who}</b> · {e.title || 'רכישה'}</>
                : <>פנייה חדשה: <b>{e.title}</b><small> · {who}</small></>;
            return (
              <li key={`${e.kind}-${e.ref_id ?? e.account_id}-${e.at}`} className={KIND[e.kind]?.cls}>
                <span className="feed-ic" aria-hidden="true">{KIND[e.kind]?.icon}</span>
                <div className="feed-body">
                  {to ? <Link to={to} className="feed-text">{text}</Link> : <span className="feed-text">{text}</span>}
                  <span className="feed-when">{fmtAgo(e.at)}</span>
                </div>
                {e.kind === 'purchase' && (
                  <span className="feed-amount">{PAY_NOTE[e.extra] && !e.agorot ? PAY_NOTE[e.extra] : shekel(e.agorot)}</span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

// ---------- מצב המערכת ----------
function Health({ s }) {
  const rows = [
    {
      icon: '✉️', label: 'מיילים', to: `${T}/mail-log`,
      ok: s.mail.configured !== false && !s.mail.pending,
      value: s.mail.configured === false ? 'לא מוגדר' : `${s.mail.week} ב-7 ימים`,
      note: s.mail.configured === false ? 'נרשמים רק ביומן השרת'
        : s.mail.failed_week ? `${s.mail.failed_week} נכשלו השבוע` : `${s.mail.today} היום · אין כישלונות`,
    },
    {
      icon: '🔐', label: 'כניסות ב-24 שעות', to: `${T}/logins`,
      ok: s.auth.failed_logins < 5,
      value: s.auth.logins,
      note: s.auth.failed_logins ? `${s.auth.failed_logins} ניסיונות שנכשלו` : 'אין ניסיונות שנכשלו',
    },
    {
      icon: '👥', label: 'לקוחות', to: `${T}/customers`,
      ok: true,
      value: s.customers,
      note: s.blocked ? `${s.blocked} חסומים` : 'אין חשבונות חסומים',
    },
    {
      icon: '💬', label: 'פניות פתוחות', to: `${T}/tickets`,
      ok: !s.tickets.waiting,
      value: s.tickets.open,
      note: s.tickets.waiting ? `${s.tickets.waiting} ממתינות למענה` : 'כולן נענו',
    },
  ];
  return (
    <section className="card dash-card dash-health" aria-labelledby="hl-h">
      <div className="dash-card-head"><h2 id="hl-h">מצב המערכת</h2></div>
      <ul className="health-list">
        {rows.map((r) => (
          <li key={r.label}>
            <Link to={r.to}>
              <span className="health-ic" aria-hidden="true">{r.icon}</span>
              <span className="health-text"><b>{r.label}</b><small>{r.note}</small></span>
              <span className="health-value">{r.value}</span>
              <span className={`health-state ${r.ok ? 'is-ok' : 'is-warn'}`} title={r.ok ? 'תקין' : 'דורש תשומת לב'}>
                <span aria-hidden="true">{r.ok ? '✓' : '!'}</span>
                <span className="sr-only">{r.ok ? 'תקין' : 'דורש תשומת לב'}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
