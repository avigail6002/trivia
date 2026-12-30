import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { api } from '../api.js';
import FilterBar, { DateFilter } from '../components/FilterBar.jsx';
import MultiSelect, { ALL, isAll, multiParam, optionsOf } from '../components/MultiSelect.jsx';
import { LoadMore, usePaged } from '../components/Paged.jsx';
import { fmtDateTime } from '../components/format.js';
import { useToast } from '../components/Toast.jsx';
import PAGES from '../../../shared/visit-pages.json';
import Loading from '../components/Loading.jsx';

// כניסות לאתר (services/visits.js): כמה מבקרים, מאיפה הגיעו ולאיזה דף נכנסו. בלי עוגיות. בוטים מופיעים ברשימה ובכרטיס משלהם
const num = (n) => Number(n || 0).toLocaleString('he-IL');
const dayName = (d, opts = { day: 'numeric', month: 'numeric' }) => new Date(`${d}T12:00:00`).toLocaleDateString('he-IL', opts);
const RANGES = [[7, 'שבוע'], [30, '30 יום'], [90, '90 יום']];

function pathName(p) {
  if (PAGES[p]) return PAGES[p];
  try { return decodeURIComponent(p); } catch { return p; }
}

function TopList({ id, title, rows, name, ltr = false, sub, className = '', empty = 'עוד אין נתונים', children }) {
  const max = Math.max(1, ...rows.map((r) => r.views));
  return (
    <section className={`card dash-card ${className}`} aria-labelledby={id}>
      <div className="dash-card-head"><h2 id={id}>{title}</h2>{sub && <span className="dash-card-sub">{sub}</span>}</div>
      {!rows.length ? <p className="subtitle">{empty}</p> : (
        <ul className="vs-list">
          {rows.map((r) => (
            <li key={r.name} style={{ '--w': `${(r.views / max) * 100}%` }}>
              <span className="vs-name"><bdi dir={ltr && !PAGES[r.name] ? 'ltr' : undefined}>{name(r.name)}</bdi></span><b>{num(r.views)}</b>
            </li>
          ))}
        </ul>
      )}
      {children}
    </section>
  );
}

const DEVICE = { phone: 'טלפון', tablet: 'טאבלט', computer: 'מחשב' };
const WHO = { guest: 'אורחים', account: 'לקוחות מחוברים', mine: 'המכשיר שלי', suspect: 'כנראה בוטים', bot: 'בוטים' };
const regions = new Intl.DisplayNames(['he'], { type: 'region' });
function countryName(cc) {
  if (!cc) return 'לא ידוע';
  if (cc === 'PS') return 'הרשות הפלסטינית';
  try { return regions.of(cc); } catch { return cc; }
}

// באיזו שעה ביממה נכנסים: עמודה לכל שעה
function Hours({ hours, days }) {
  const max = Math.max(1, ...hours);
  const hh = (h) => `${String(h % 24).padStart(2, '0')}:00`;
  return (
    <section className="card dash-card" aria-labelledby="vs-hr">
      <div className="dash-card-head"><h2 id="vs-hr">באיזו שעה נכנסים</h2><span className="dash-card-sub">{days} הימים האחרונים</span></div>
      {!hours.some(Boolean) ? <p className="subtitle">עוד אין נתונים</p> : (
        <>
          <div className="vs-plot is-low">
            {hours.map((n, h) => (
              <button key={h} type="button" className="rv-col" style={{ '--h': `${(n / max) * 100}%` }} aria-label={`${hh(h)} עד ${hh(h + 1)}: ${num(n)} כניסות`}>
                <span className="rv-bar" />
                <span className="rv-tip" aria-hidden="true"><b>{num(n)} כניסות</b><span dir="ltr">{hh(h)}–{hh(h + 1)}</span></span>
              </button>
            ))}
          </div>
          <div className="vs-axis" aria-hidden="true">{hours.map((_, h) => <span key={h}>{h % 4 === 0 ? hh(h) : ''}</span>)}</div>
        </>
      )}
    </section>
  );
}

// רשימת הכניסות: שורה לכל כניסה, 30 יום אחורה
const CLEAN = { q: '', device: ALL, who: ALL, from: '', to: '' };
function VisitList({ mine, onMine }) {
  const toast = useToast();
  const [f, setF] = useState(CLEAN);
  const quick = (patch) => setF((x) => ({ ...x, ...patch }));
  const paged = usePaged('/api/admin/visits/list?' + new URLSearchParams({ ...f, q: f.q.trim(), device: multiParam(f.device), who: multiParam(f.who) }),
    { delay: 250, onError: (m) => toast(m, 'error') });
  const rows = paged.items;
  const toggle = () => {
    const on = !mine;
    api('/api/admin/visits/mine', { method: 'POST', body: { on } })
      .then(() => { onMine(on); toast(on ? 'מעכשיו הכניסות מהדפדפן הזה לא נספרות' : 'הכניסות מהדפדפן הזה נספרות שוב'); })
      .catch((err) => toast(err.message, 'error'));
  };
  return (
    <section className="vs-log" aria-labelledby="vs-log-h">
      <div className="vs-log-head">
        <h2 id="vs-log-h">כל הכניסות</h2><span className="dash-card-sub">נשמר 30 יום</span>
        <button type="button" className="btn btn-ghost btn-sm" onClick={toggle}>{mine ? 'לספור שוב את המכשיר שלי' : 'לא לספור את המכשיר שלי'}</button>
      </div>
      <FilterBar placeholder="חיפוש לפי דף, אתר מפנה, לקוח או בוט" value={f.q} onChange={(q) => quick({ q })} found={paged.data?.total}
        on={!isAll(f.device) || !isAll(f.who) || Boolean(f.from || f.to)} onClear={() => setF(CLEAN)}>
        <MultiSelect options={optionsOf(WHO)} value={f.who} onChange={(who) => quick({ who })} all="כל המבקרים" many="מבקרים" />
        <MultiSelect options={optionsOf(DEVICE)} value={f.device} onChange={(device) => quick({ device })} all="כל המכשירים" many="מכשירים" />
        <DateFilter from={f.from} to={f.to} onChange={quick} />
      </FilterBar>
      <div className="card table-wrap">
        {!rows ? <Loading /> : !rows.length ? <div className="empty">אין כניסות להצגה</div> : (
          <>
            <table className="table">
              <thead><tr><th>מתי</th><th>דף</th><th>מאיפה הגיעו</th><th>מדינה</th><th>מכשיר</th><th>מי</th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className={r.bot || r.suspect ? 'is-bot' : undefined}>
                    <td className="nowrap">{fmtDateTime(r.at)}</td>
                    <td className="vs-path"><bdi dir={PAGES[r.path] ? undefined : 'ltr'}>{pathName(r.path)}</bdi></td>
                    <td>{r.source}</td>
                    <td>{countryName(r.country)}</td>
                    <td className="nowrap">{[DEVICE[r.device], r.browser].filter(Boolean).join(' · ')}</td>
                    <td>{r.bot ? <><span className="badge">בוט</span> <bdi>{r.bot}</bdi></> : r.suspect ? 'כנראה בוט' : r.mine ? 'המכשיר שלי' : r.account_id ? <Link to={`/admin/customers/${r.account_id}`}>{r.name || r.email}</Link> : 'אורח'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <LoadMore {...paged} count={rows.length} total={paged.data?.total ?? 0} />
          </>
        )}
      </div>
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
          <p className="subtitle">הסיכומים בלי בוטים שמזדהים ובלי הכניסות של המנהלת{v?.since ? `. הספירה התחילה ב-${dayName(v.since, { day: 'numeric', month: 'long', year: 'numeric' })}` : ''}</p>
        </div>
        <div className="vs-range" role="group" aria-label="תקופה">
          {RANGES.map(([n, label]) => (
            <button key={n} type="button" className={`btn btn-sm ${days === n ? 'btn-primary' : 'btn-outline'}`} aria-pressed={days === n} onClick={() => setDays(n)}>{label}</button>
          ))}
        </div>
      </div>
      {!v ? <Loading /> : (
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
            <Hours hours={v.hours} days={v.detail_days} />
            <TopList id="vs-cc" title="מאיזו מדינה" sub={`${v.detail_days} הימים האחרונים`} rows={v.countries} name={countryName} />
            <TopList id="vs-bots" className="vs-bots" title="בוטים" sub={`${v.detail_days} הימים האחרונים`} rows={v.bots} name={(s) => s} empty="עוד לא נרשמו בוטים">
              <p className="vs-suspects"><b>{num(v.suspects)}</b> כניסות נוספות הן כנראה בוטים: הדף נשלח, אבל האתר לא נפתח בדפדפן. לפעמים זה אדם שסגר מהר, ולכן הן כן נספרות בסיכומים.</p>
            </TopList>
          </div>
          <VisitList mine={v.mine} onMine={(mine) => setV((x) => ({ ...x, mine }))} />
          <p className="subtitle">מבקר נספר פעם אחת ביום. „ישיר” – הקלידו את הכתובת, או הגיעו מקישור במייל או בהודעה. המדינה לפי ספק האינטרנט, ולכן היא לא תמיד מדויקת.</p>
        </>
      )}
    </div>
  );
}
