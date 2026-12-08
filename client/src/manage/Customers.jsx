import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router';
import { api } from '../api.js';
import { useToast } from '../components/Toast.jsx';
import { useConfirm } from '../components/ConfirmDialog.jsx';
import { PurchaseTable } from '../pages/Account.jsx';
import { STATUS } from '../admin/heat.js';
import { PLAN_LABEL, fmtDate, fmtDateTime, shekel } from '../components/format.js';

const COLS = [
  { k: 'name', label: 'שם' },
  { k: 'email', label: 'מייל' },
  { k: 'phone', label: 'טלפון' },
  { k: 'created_at', label: 'הרשמה' },
  { k: 'last_login', label: 'כניסה אחרונה' },
  { k: 'login_count', label: 'כניסות', num: true },
  { k: 'games_count', label: 'משחקים', num: true },
  { k: 'purchases_count', label: 'רכישות', num: true },
  { k: 'status', label: 'סטטוס' },
];

export const ACCOUNT_STATUS = { active: 'פעיל', blocked: 'חסום' };

export default function Customers() {
  const toast = useToast();
  const [rows, setRows] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [q, setQ] = useState('');
  const [sort, setSort] = useState({ k: 'created_at', dir: -1 });

  useEffect(() => {
    const t = setTimeout(() => {
      api('/api/admin/accounts?' + new URLSearchParams({ q: q.trim() }))
        .then((r) => { setRows(r); setLoaded(true); })
        .catch((e) => toast(e.message, 'error'));
    }, 250);
    return () => clearTimeout(t);
  }, [q, toast]);

  const sorted = useMemo(() => {
    const col = COLS.find((c) => c.k === sort.k);
    return [...rows].sort((a, b) => {
      const x = a[sort.k] ?? '';
      const y = b[sort.k] ?? '';
      const cmp = col?.num ? (Number(x) || 0) - (Number(y) || 0) : String(x).localeCompare(String(y), 'he');
      return cmp * sort.dir;
    });
  }, [rows, sort]);

  const sortBy = (k) => setSort((s) => (s.k === k ? { k, dir: -s.dir } : { k, dir: 1 }));
  const ariaSort = (k) => (sort.k === k ? (sort.dir > 0 ? 'ascending' : 'descending') : 'none');

  return (
    <>
      <div className="page-head">
        <div>
          <h1>לקוחות</h1>
          <p className="subtitle">{rows.length} חשבונות</p>
        </div>
      </div>
      <div className="card toolbar">
        <input type="search" placeholder="חיפוש לפי שם, מייל או טלפון" aria-label="חיפוש לקוחות" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div className="card table-wrap">
        <table className="table">
          <thead>
            <tr>
              {COLS.map((c) => (
                <th key={c.k} aria-sort={ariaSort(c.k)}>
                  <button type="button" className="th-sort" onClick={() => sortBy(c.k)}>
                    {c.label}{sort.k === c.k ? (sort.dir > 0 ? ' ▲' : ' ▼') : ''}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sorted.map((a) => (
              <tr key={a.id}>
                <td>
                  <Link to={`/admin/manage/customers/${a.id}`} className="q-text">{a.name || '(ללא שם)'}</Link>
                  {a.role === 'admin' && <span className="badge badge-cat" style={{ marginInlineStart: 6 }}>מנהלת</span>}
                </td>
                <td dir="ltr" className="cell-ltr">{a.email}</td>
                <td dir="ltr" className="cell-ltr">{a.phone || '—'}</td>
                <td className="nowrap">{fmtDate(a.created_at)}</td>
                <td className="nowrap">{fmtDateTime(a.last_login)}</td>
                <td>{a.login_count || 0}</td>
                <td>{a.games_count}</td>
                <td>{a.purchases_count}{a.purchases_total_agorot ? <div className="sub-note">{shekel(a.purchases_total_agorot)}</div> : null}</td>
                <td><span className={`badge acc-${a.status}`}>{ACCOUNT_STATUS[a.status] || a.status}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
        {loaded && !rows.length && <div className="empty">לא נמצאו לקוחות</div>}
      </div>
    </>
  );
}

export function CustomerDetail() {
  const { id } = useParams();
  const toast = useToast();
  const confirm = useConfirm();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [resetUrl, setResetUrl] = useState('');
  const [products, setProducts] = useState([]);
  const [grantId, setGrantId] = useState('');
  const [grantNote, setGrantNote] = useState('');
  const [busy, setBusy] = useState(false);

  const reload = useCallback(() => api(`/api/admin/accounts/${id}`).then(setData).catch((e) => setError(e.message)), [id]);
  useEffect(() => { reload(); }, [reload]);
  useEffect(() => { api('/api/admin/products').then(setProducts).catch(() => {}); }, []);

  if (error) return <div className="alert alert-error">{error}</div>;
  if (!data) return <p className="subtitle">טוען…</p>;
  const { account: a, games, purchases, entitlement: ent } = data;
  const blocked = a.status === 'blocked';

  const run = async (fn) => {
    setBusy(true);
    try { await fn(); } catch (err) { toast(err.message, 'error'); } finally { setBusy(false); }
  };

  const toggleBlock = async () => {
    const ok = await confirm({
      title: blocked ? 'שחרור החשבון' : 'חסימת החשבון',
      text: blocked ? `לשחרר את החשבון של ${a.email}?` : `לחסום את ${a.email}? הלקוח יתנתק ולא יוכל להיכנס עד לשחרור.`,
      ok: blocked ? 'שחרור' : 'חסימה', tone: blocked ? 'info' : 'danger',
    });
    if (!ok) return;
    run(async () => {
      await api(`/api/admin/accounts/${a.id}/block`, { method: 'POST', body: { blocked: !blocked } });
      toast(blocked ? 'החשבון שוחרר' : 'החשבון נחסם');
      reload();
    });
  };

  const resetLink = (send) => run(async () => {
    const r = await api(`/api/admin/accounts/${a.id}/reset-link`, { method: 'POST', body: { send } });
    setResetUrl(r.url);
    if (send) toast(r.sent ? 'קישור האיפוס נשלח במייל ללקוח' : 'שליחת המייל לא הצליחה – אפשר להעביר את הקישור ידנית', r.sent ? 'ok' : 'error');
  });

  const copyUrl = async () => {
    try {
      await navigator.clipboard.writeText(resetUrl);
      toast('הקישור הועתק');
    } catch {
      toast('לא ניתן להעתיק אוטומטית – סמנו את הקישור והעתיקו', 'error');
    }
  };

  const grant = async () => {
    const p = products.find((x) => String(x.id) === String(grantId));
    if (!p) return;
    if (!(await confirm({ title: 'מתן ידני', text: `לתת ל-${a.email} את "${p.name}" ללא תשלום?`, ok: 'מתן', tone: 'info' }))) return;
    run(async () => {
      await api(`/api/admin/accounts/${a.id}/grant`, { method: 'POST', body: { product_id: p.id, note: grantNote.trim() } });
      toast('ניתן בהצלחה');
      setGrantId('');
      setGrantNote('');
      reload();
    });
  };

  return (
    <>
      <div className="page-head">
        <div>
          <Link to="/admin/manage/customers" className="crumbs">לקוחות ‹</Link>
          <h1>{a.name || a.email}</h1>
          <p className="subtitle">
            <span className={`badge acc-${a.status}`}>{ACCOUNT_STATUS[a.status]}</span>
            {a.role === 'admin' && <> · <span className="badge badge-cat">מנהלת</span></>}
          </p>
        </div>
        <div className="actions">
          <button type="button" className={`btn ${blocked ? 'btn-outline' : 'btn-danger'}`} disabled={busy} onClick={toggleBlock}>
            {blocked ? 'שחרור החשבון' : 'חסימת החשבון'}
          </button>
        </div>
      </div>

      <div className="detail-grid">
        <section className="card" aria-labelledby="d-h">
          <h2 id="d-h">פרטים</h2>
          <dl className="kv">
            <dt>מייל</dt><dd dir="ltr">{a.email}</dd>
            <dt>טלפון</dt><dd dir="ltr">{a.phone || '—'}</dd>
            <dt>הרשמה</dt><dd>{fmtDateTime(a.created_at)}</dd>
            <dt>כניסה אחרונה</dt><dd>{fmtDateTime(a.last_login)}</dd>
            <dt>מספר כניסות</dt><dd>{a.login_count || 0}</dd>
            <dt>סה״כ שולם</dt><dd>{shekel(a.purchases_total_agorot)}</dd>
          </dl>
        </section>

        <section className="card" aria-labelledby="e-h">
          <h2 id="e-h">זכאות</h2>
          <dl className="kv">
            <dt>מנוי</dt><dd>{ent.subscription_until ? `עד ${fmtDate(ent.subscription_until)}` : 'אין'}</dd>
            <dt>כרטיסי אירוע פנויים</dt><dd>{ent.event_passes}</dd>
            <dt>משחק ניסיון</dt><dd>עד {ent.trial_players} משתתפים</dd>
          </dl>
          <div className="field grant-row">
            <label htmlFor="grant-p">מתן ידני של כרטיס או מנוי</label>
            <div className="inline-row">
              <select id="grant-p" value={grantId} onChange={(e) => setGrantId(e.target.value)}>
                <option value="">בחירת חבילה…</option>
                {products.map((p) => <option key={p.id} value={p.id}>{p.name}{p.active ? '' : ' (מושבת)'}</option>)}
              </select>
              <input type="text" placeholder="הערה (לא חובה)" aria-label="הערה למתן הידני" value={grantNote} onChange={(e) => setGrantNote(e.target.value)} />
              <button type="button" className="btn btn-outline" disabled={!grantId || busy} onClick={grant}>מתן</button>
            </div>
          </div>
        </section>

        <section className="card" aria-labelledby="r-h">
          <h2 id="r-h">איפוס סיסמה</h2>
          <p className="hint">אף אחד לא רואה סיסמאות. אפשר לשלוח ללקוח קישור איפוס חד־פעמי (תקף לשעה), או ליצור קישור ולהעביר אותו בטלפון או בהודעה.</p>
          <div className="actions">
            <button type="button" className="btn btn-outline" disabled={busy} onClick={() => resetLink(true)}>שליחת קישור איפוס</button>
            <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => resetLink(false)}>יצירת קישור איפוס</button>
          </div>
          {resetUrl && (
            <div className="copy-row">
              <input type="text" readOnly dir="ltr" value={resetUrl} aria-label="קישור האיפוס" onFocus={(e) => e.target.select()} />
              <button type="button" className="btn btn-primary btn-sm" onClick={copyUrl}>העתקה</button>
            </div>
          )}
        </section>
      </div>

      <section className="card table-wrap" aria-labelledby="g-h">
        <h2 id="g-h" className="card-title">משחקים ({games.length})</h2>
        {!games.length ? <div className="empty">אין משחקים</div> : (
          <table className="table">
            <thead><tr><th>#</th><th>שם</th><th>סטטוס</th><th>חבילה</th><th>משתתפים</th><th>שאלות</th><th /></tr></thead>
            <tbody>
              {games.map((g) => (
                <tr key={g.id}>
                  <td className="num">{g.id}</td>
                  <td className="q-text">{g.name}</td>
                  <td><span className={`badge status-${g.status}`}>{STATUS[g.status] || g.status}</span></td>
                  <td>{g.plan ? (PLAN_LABEL[g.plan] || g.plan) : '—'}{g.max_players ? ` · עד ${g.max_players}` : ''}</td>
                  <td>{g.player_count ?? '—'}</td>
                  <td>{g.question_count ?? '—'}</td>
                  <td className="row-actions">
                    <Link className="btn btn-ghost btn-sm" to={`/admin/games/${g.id}/edit`}>עורך</Link>
                    <Link className="btn btn-ghost btn-sm" to={`/admin/games/${g.id}/report`}>דוח</Link>
                    <Link className="btn btn-ghost btn-sm" to={`/admin/host/${g.id}`}>לוח המנחה</Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="card table-wrap" aria-labelledby="p-h">
        <h2 id="p-h" className="card-title">רכישות</h2>
        <PurchaseTable items={purchases} />
      </section>
    </>
  );
}
