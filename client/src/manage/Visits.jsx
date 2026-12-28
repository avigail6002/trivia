import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { api } from '../api.js';
import { LoadMore, usePaged } from '../components/Paged.jsx';
import { fmtDateTime } from '../components/format.js';
import { useToast } from '../components/Toast.jsx';

// כניסות לאתר (services/visits.js): כמה מבקרים, מאיפה הגיעו ולאיזה דף נכנסו. בלי עוגיות ובלי רובוטים
const num = (n) => Number(n || 0).toLocaleString('he-IL');
const dayName = (d, opts = { day: 'numeric', month: 'numeric' }) => new Date(`${d}T12:00:00`).toLocaleDateString('he-IL', opts);
const RANGES = [[7, 'שבוע'], [30, '30 יום'], [90, '90 יום']];

function pathName(p) {
  if (p === '/') return 'דף הבית';
  try { return decodeURIComponent(p); } catch { return p; }
}

function TopList({ id, title, rows, name, ltr = false }) {
  const max = Math.max(1, ...rows.map((r) => r.views));
  return (
    <section className="card dash-card" aria-labelledby={id}>
      <div className="dash-card-head"><h2 id={id}>{title}</h2></div>
      {!rows.length ? <p className="subtitle">עוד אין נתונים</p> : (
        <ul className="vs-list">
          {rows.map((r) => (
            <li key={r.name} style={{ '--w': `${(r.views / max) * 100}%` }}>
              <span className="vs-name"><bdi dir={ltr && r.name !== '/' ? 'ltr' : undefined}>{name(r.name)}</bdi></span><b>{num(r.views)}</b>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const DEVICE = { phone: 'טלפון', tablet: 'טאבלט', computer: 'מחשב' };
const SHOW = [['', 'הכול'], ['others', 'בלי המכשיר שלי'], ['accounts', 'רק מחוברים']];

// רשימת הכניסות: שורה לכל כניסה, 30 יום אחורה
function VisitList({ mine, onMine }) {
  const toast = useToast();
  const [show, setShow] = useState('');
  const paged = usePaged(`/api/admin/visits/list?show=${show}`, { onError: (m) => toast(m, 'error') });
  const rows = paged.items;
  const toggle = (e) => {
    const on = e.target.checked;
    api('/api/admin/visits/mine', { method: 'POST', body: { on } })
      .then(() => { onMine(on); toast(on ? 'מעכשיו הכניסות מהדפדפן הזה יסומנו „המכשיר שלי”' : 'הסימון הוסר מהדפדפן הזה'); })
      .catch((err) => toast(err.message, 'error'));
  };
  return (
    <section className="card dash-card vs-log" aria-labelledby="vs-log-h">
      <div className="dash-card-head"><h2 id="vs-log-h">כל הכניסות</h2><span className="dash-card-sub">נשמר 30 יום</span></div>
      <div className="vs-log-bar">
        <div className="vs-range" role="group" aria-label="אילו כניסות להציג">
          {SHOW.map(([k, label]) => <button key={k} type="button" className={`btn btn-sm ${show === k ? 'btn-primary' : 'btn-outline'}`} aria-pressed={show === k} onClick={() => setShow(k)}>{label}</button>)}
        </div>
        <label className="vs-mine"><input type="checkbox" checked={mine} onChange={toggle} /> זה המכשיר שלי</label>
      </div>
      {!rows ? <p className="subtitle">טוען…</p> : !rows.length ? <div className="empty">עוד אין כניסות ברשימה</div> : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>מתי</th><th>דף</th><th>מאיפה</th><th>מכשיר</th><th>מי</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="nowrap">{fmtDateTime(r.at)}</td>
                  <td className="vs-path"><bdi dir={r.path === '/' ? undefined : 'ltr'}>{pathName(r.path)}</bdi></td>
                  <td>{r.source}</td>
                  <td className="nowrap">{[DEVICE[r.device], r.browser].filter(Boolean).join(' · ')}</td>
                  <td>
                    {r.mine && <span className="badge auth-ok">המכשיר שלי</span>}
                    {r.email ? <Link to={`/admin/customers/${r.account_id}`} dir="ltr">{r.email}</Link> : !r.mine && 'לא מחובר'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <LoadMore {...paged} count={rows.length} total={paged.data?.total ?? 0} />
        </div>
      )}
    </section>
  );
}

export default function Visits() {
  const toast = useToast();
  const [days, setDays] = useState(30);
  const [v, setV] = useState(null);
  useEffect(() => { api(`/api/admin/visits?days=${days}`).then(setV).catch((e) => toast(e.message, 'error')); }, [days, toast]);

  const max = v ? Math.max(1, ...v.series.map((d) => d.visitors)) : 1;
  const every = v ? Math.ceil(v.series.length / 8) : 1;
  const google = v?.sources.find((s) => s.name === 'Google')?.views || 0;
  const tiles = v && [
    { icon: '👀', label: 'מבקרים היום', value: v.today.visitors, note: `${num(v.today.views)} כניסות` },
    { icon: '📈', label: `מבקרים ב-${v.days} יום`, value: v.total.visitors, note: `${num(v.prev.visitors)} בתקופה שלפני` },
    { icon: '🔎', label: 'כניסות מגוגל', value: google, note: `ב-${v.days} הימים האחרונים` },
    { icon: '👋', label: 'נרשמו לאתר', value: v.signups, note: `ב-${v.days} הימים האחרונים` },
  ];

  return (
    <div className="dash">
      <div className="page-head">
        <div>
          <h1>כניסות לאתר</h1>
          <p className="subtitle">בלי רובוטים ובלי הכניסות של המנהלת{v?.since ? `. הספירה התחילה ב-${dayName(v.since, { day: 'numeric', month: 'long', year: 'numeric' })}` : ''}</p>
        </div>
        <div className="vs-range" role="group" aria-label="תקופה">
          {RANGES.map(([n, label]) => (
            <button key={n} type="button" className={`btn btn-sm ${days === n ? 'btn-primary' : 'btn-outline'}`} aria-pressed={days === n} onClick={() => setDays(n)}>{label}</button>
          ))}
        </div>
      </div>
      {!v ? <p className="subtitle">טוען…</p> : (
        <>
          <div className="dash-kpis">
            {tiles.map((t, i) => (
              <div key={t.label} className="card kpi" style={{ '--i': i }}>
                <span className="kpi-ic" aria-hidden="true">{t.icon}</span>
                <small className="kpi-label">{t.label}</small>
                <b className="kpi-value">{num(t.value)}</b>
                <span className="kpi-note">{t.note}</span>
              </div>
            ))}
          </div>
          <section className="card dash-card" aria-labelledby="vs-h">
            <div className="dash-card-head"><h2 id="vs-h">מבקרים בכל יום</h2><span className="dash-card-sub">הכי הרבה ביום: {num(v.since ? max : 0)}</span></div>
            <div className="vs-plot">
              {v.series.map((d, i) => (
                <button key={d.day} type="button" className={`rv-col${i === v.series.length - 1 ? ' is-current' : ''}`} style={{ '--h': `${(d.visitors / max) * 100}%` }}
                  aria-label={`${dayName(d.day)}: ${num(d.visitors)} מבקרים, ${num(d.views)} כניסות`}>
                  <span className="rv-bar" />
                  <span className="rv-tip" aria-hidden="true"><b>{num(d.visitors)} מבקרים</b><span>{dayName(d.day, { weekday: 'long', day: 'numeric', month: 'numeric' })}</span><span>{num(d.views)} כניסות</span></span>
                </button>
              ))}
              {!v.since && <p className="rv-empty">עוד אין כניסות. מהרגע שהגרסה הזו באוויר, כל מבקר חדש ייספר כאן</p>}
            </div>
            <div className="vs-axis" aria-hidden="true">
              {v.series.map((d, i) => <span key={d.day}>{(v.series.length - 1 - i) % every === 0 ? dayName(d.day) : ''}</span>)}
            </div>
          </section>
          <div className="vs-two">
            <TopList id="vs-src" title="מאיפה הגיעו" rows={v.sources} name={(s) => s} />
            <TopList id="vs-pg" title="לאיזה דף נכנסו" rows={v.pages} name={pathName} ltr />
          </div>
          <VisitList mine={v.mine} onMine={(mine) => setV((x) => ({ ...x, mine }))} />
          <p className="subtitle">מבקר נספר פעם אחת ביום. „ישיר” – הקלידו את הכתובת, או הגיעו מקישור במייל או בהודעה. כניסות מ„המכשיר שלי” מופיעות ברשימה ולא נספרות בסיכומים.</p>
        </>
      )}
    </div>
  );
}
