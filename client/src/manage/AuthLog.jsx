import SearchField from '../components/SearchField.jsx';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useToast } from '../components/Toast.jsx';
import { LoadMore, usePaged } from '../components/Paged.jsx';
import { AUTH_KIND, authReason, deviceOf, fmtDateTime } from '../components/format.js';
import MultiSelect, { ALL, isAll, multiParam, only, optionsOf } from '../components/MultiSelect.jsx';

// יומן כניסות והרשמות: כל כניסה, הרשמה, כניסה עם Google, יציאה ושחזור סיסמה – כולל ניסיונות שנכשלו ולמה.
// הרשומות נשמרות 180 יום. טעינה בעמודים: עוד רשומות בגלילה לסוף הטבלה
export default function AuthLog() {
  const toast = useToast();
  const [params] = useSearchParams();
  const [f, setF] = useState(() => ({ kind: ALL, ok: ALL, q: params.get('q') || '', from: '', to: '' }));
  const paged = usePaged('/api/admin/auth-events?' + new URLSearchParams({ ...f, kind: multiParam(f.kind), ok: multiParam(f.ok), q: f.q.trim() }),
    { delay: 250, onError: (m) => toast(m, 'error') });
  const rows = paged.items;
  const total = paged.data?.total ?? 0;
  const summary = paged.data?.summary;

  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const quick = (patch) => setF((x) => ({ ...x, ...patch }));

  return (
    <>
      <div className="page-head">
        <div>
          <h1>כניסות והרשמות</h1>
          <p className="subtitle">כל ניסיון כניסה והרשמה – גם אלה שנכשלו, ולמה. נשמר 180 יום</p>
        </div>
      </div>

      {summary && (
        <div className="stat-grid">
          <button type="button" className="card stat stat-btn" onClick={() => quick({ kind: only('login'), ok: only('1') })}><small>כניסות ב-24 השעות האחרונות</small><b>{summary.logins}</b></button>
          <button type="button" className="card stat stat-btn" onClick={() => quick({ kind: only('login'), ok: only('0') })}>
            <small>כניסות שנכשלו</small><b className={summary.failed_logins ? 'text-warn' : ''}>{summary.failed_logins}</b>
          </button>
          <button type="button" className="card stat stat-btn" onClick={() => quick({ kind: only('signup'), ok: only('1') })}><small>הרשמות</small><b>{summary.signups}</b></button>
          <button type="button" className="card stat stat-btn" onClick={() => quick({ kind: only('signup'), ok: only('0') })}>
            <small>הרשמות שנכשלו</small><b className={summary.failed_signups ? 'text-warn' : ''}>{summary.failed_signups}</b>
          </button>
        </div>
      )}

      <div className="card toolbar">
        <SearchField placeholder="חיפוש לפי מייל, שם או כתובת IP" aria-label="חיפוש ביומן" value={f.q} onChange={(q) => setF((x) => ({ ...x, q }))} found={paged.data?.total} />
        <MultiSelect options={optionsOf(AUTH_KIND)} value={f.kind} onChange={(kind) => quick({ kind })} all="כל הפעולות" many="פעולות" />
        <MultiSelect options={[{ value: '1', label: 'הצליח' }, { value: '0', label: 'נכשל' }]} value={f.ok} onChange={(ok) => quick({ ok })} all="הצליח ונכשל" many="תוצאות" pair />
        <label className="field-inline"><span>מתאריך</span><input type="date" value={f.from} onChange={set('from')} aria-label="מתאריך" /></label>
        <label className="field-inline"><span>עד</span><input type="date" value={f.to} onChange={set('to')} aria-label="עד תאריך" /></label>
        {(!isAll(f.kind) || !isAll(f.ok) || f.q || f.from || f.to) && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setF({ kind: ALL, ok: ALL, q: '', from: '', to: '' })}>ניקוי הסינון</button>
        )}
      </div>

      <div className="card table-wrap">
        {!rows ? <p className="subtitle">טוען…</p> : !rows.length ? <div className="empty">אין רשומות</div> : (
          <>
            <AuthTable rows={rows} />
            <LoadMore {...paged} count={rows.length} total={total} />
          </>
        )}
      </div>
    </>
  );
}

// גם בדף לקוח (הכניסות האחרונות שלו). compact – בלי עמודת הלקוח
export function AuthTable({ rows, compact = false }) {
  return (
    <table className="table">
      <thead>
        <tr><th>מתי</th><th>פעולה</th><th>תוצאה</th>{!compact && <th>מייל / לקוח</th>}<th>IP</th><th>מכשיר</th></tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.id} className={r.ok ? '' : 'row-fail'}>
            <td className="nowrap">{fmtDateTime(r.at)}</td>
            <td>{AUTH_KIND[r.kind] || r.kind}</td>
            <td>
              <span className={`badge ${r.ok ? 'auth-ok' : 'auth-fail'}`}>{r.ok ? '✓ הצליח' : '✗ נכשל'}</span>
              {r.reason && <div className="sub-note">{authReason(r.reason)}</div>}
            </td>
            {!compact && (
              <td>
                {r.account_id && r.account_name != null
                  ? <Link to={`/admin/customers/${r.account_id}`}>{r.account_name || r.email}</Link>
                  : null}
                {r.email ? <div className={r.account_id && r.account_name != null ? 'sub-note' : ''} dir="ltr">{r.email}</div> : (!r.account_id && '—')}
              </td>
            )}
            <td dir="ltr" className="cell-ltr nowrap">{r.ip || '—'}</td>
            <td title={r.user_agent}>{deviceOf(r.user_agent)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
