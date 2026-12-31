import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import Loading from '../components/Loading.jsx';
import { useToast } from '../components/Toast.jsx';
import { fmtDateTime } from '../components/format.js';

const URL = '/api/admin/load-test';
const sec = (ms) => (ms < 100 ? 'מיידי' : `${(ms / 1000).toFixed(1)} שנ׳`);
const num = (n) => Number(n).toLocaleString('he-IL');

// ניהול ← מעקב ← בדיקת עומס: משחק מוסד שלם עם שיחות מדומות, על השרת החי ובנפרד מהמשחקים (services/loadTest.js)
export default function LoadTest() {
  const toast = useToast();
  const [s, setS] = useState(null);
  const [calls, setCalls] = useState(400);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => api(URL).then(setS).catch((e) => toast(e.message, 'error')), [toast]);
  const running = s?.running;

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!running) return undefined;
    const timer = setInterval(load, 2000);
    return () => clearInterval(timer);
  }, [Boolean(running), load]);

  const send = async (opts) => {
    setBusy(true);
    try { setS(await api(URL, opts)); } catch (e) { toast(e.message, 'error'); } finally { setBusy(false); }
  };

  if (!s) return <Loading />;
  return (
    <>
      <div className="page-head">
        <div>
          <h1>בדיקת עומס</h1>
          <p className="subtitle">משחק מוסד שלם עם מאות שיחות מדומות, על השרת של האתר. הנתונים זמניים ונמחקים בסוף, והמשחקים שלך לא מושפעים</p>
        </div>
      </div>

      <section className="card load-run">
        {running ? (
          <>
            <h2>{running.calls} שיחות: {running.step}</h2>
            <progress max="100" value={running.pct} aria-label="התקדמות הבדיקה" />
            <p className="muted">כדקה וחצי. אם מישהו מתקשר לקו באמצע, הבדיקה נעצרת לבד.</p>
            <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => send({ method: 'DELETE' })}>עצירה</button>
          </>
        ) : (
          <>
            {s.failed && <p className="alert alert-warn" role="alert">{s.failed}</p>}
            <div className="load-form">
              <label className="field"><span>כמה שיחות יחד</span>
                <select value={calls} onChange={(e) => setCalls(Number(e.target.value))}>{s.sizes.map((n) => <option key={n} value={n}>{n}</option>)}</select>
              </label>
              <button type="button" className="btn btn-primary" disabled={busy || s.on_line > 0} onClick={() => send({ method: 'POST', body: { calls } })}>הפעלת בדיקה</button>
            </div>
            <p className="muted">{s.on_line ? `יש עכשיו ${s.on_line} טלפונים על הקו. אפשר לבדוק כשאין משחק פעיל.` : 'מפעילים כשאין משחק פעיל. הבדיקה אורכת כדקה וחצי.'}</p>
          </>
        )}
      </section>

      {s.last && !running && <Result r={s.last} />}
      <p className="muted">השיחות מדומות בתוך השרת. הבדיקה לא אומרת כמה שיחות הקו בימות המשיח מחזיק, את זה צריך לברר מולם.</p>
    </>
  );
}

function Result({ r }) {
  const worst = Math.max(...r.rounds.map((x) => x.max));
  const facts = [
    ['הצטרפו למשחק', `${num(r.joined)} מתוך ${num(r.calls)}`, r.joined === r.calls],
    ['תשובות שנקלטו', `${num(r.answers)} מתוך ${num(r.expected)}`, r.answers === r.expected],
    ['הקשות שנרשמו לא נכון', num(r.wrong), !r.wrong],
    ['הניקוד של הקבוצות', r.scores_ok ? 'מדויק' : 'לא תואם', r.scores_ok],
    ['תקלות בשיחות', num(r.errors + r.faults), !r.errors && !r.faults],
    ['משחק הבום', r.boom ? 'הושלם' : 'לא הושלם', r.boom],
    ['תגובה בקצב רגיל', sec(r.calm.p95), r.calm.p95 < 1000],
    ['ההמתנה הארוכה כשכולם מקישים יחד', sec(worst), worst < 4000],
    ...(r.cpu ? [['שיא המעבד (100% = ליבה אחת)', `${r.cpu}%`, r.cpu < 90], ['שיא הזיכרון', `${r.mb} MB`, true]] : []),
    ...(r.web ? [[`${num(r.calls)} פניות יחד מהאינטרנט לאתר`, r.web.failed ? `${num(r.web.failed)} נכשלו` : `כולן ענו, עד ${sec(r.web.max)}`, !r.web.failed]] : []),
  ];
  return (
    <section className="card load-result">
      <h2>{r.ok ? 'המערכת עמדה בעומס' : 'נמצאו בעיות בבדיקה'}</h2>
      <p className="muted">{r.calls} שיחות · {fmtDateTime(r.at)}</p>
      <div className="stat-grid">
        {facts.map(([label, value, ok]) => <div key={label} className="card stat"><small>{label}</small><b className={ok ? '' : 'text-warn'}>{value}</b></div>)}
      </div>
      <h3>כשכולם מקישים באותו רגע</h3>
      <div className="table-wrap">
        <table className="table">
          <thead><tr><th>שלב</th><th>הקישו יחד</th><th>המתנה רגילה</th><th>הארוכה ביותר</th></tr></thead>
          <tbody>{r.rounds.map((x) => <tr key={x.label}><td>{x.label}</td><td>{num(x.n)}</td><td>{sec(x.mid)}</td><td>{sec(x.max)}</td></tr>)}</tbody>
        </table>
      </div>
    </section>
  );
}
