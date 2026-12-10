import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useToast } from '../components/Toast.jsx';
import { LoadMore, usePaged } from '../components/Paged.jsx';
import PaymentInfo from '../components/PaymentInfo.jsx';
import { STATUS } from '../admin/heat.js';
import { PAY_LABEL, fmtDateTime, shekel } from '../components/format.js';

// כל המשחקים במערכת, ואיך כל אחד "שולם": קופון (עם קישור לקופון), תשלום ידני (עם אסמכתא), סליקה, ניסיון וכו'
const PAY_ORDER = ['coupon', 'manual', 'card', 'grant', 'free', 'trial', 'none', 'admin'];

export default function AllGames() {
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState(params.get('q') || '');
  const [status, setStatus] = useState('');
  const [pay, setPay] = useState('');
  const [month, setMonth] = useState('');
  // טעינה בעמודים: עוד משחקים כשגוללים לסוף הטבלה. מונים וסכום כולל – לכל המשחקים שמתאימים לסינון
  const paged = usePaged('/api/admin/games?' + new URLSearchParams({ q: q.trim(), status, pay, month }),
    { delay: 250, onError: (m) => toast(m, 'error') });
  const { data } = paged;

  const onSearch = (v) => {
    setQ(v);
    setParams(v ? { q: v } : {}, { replace: true });
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>משחקים</h1>
          <p className="subtitle">כל המשחקים של כל הלקוחות, ואיך כל משחק שולם{data ? ` · ${data.total} משחקים` : ''}</p>
        </div>
      </div>

      {data && (
        <div className="pay-filter" role="group" aria-label="סינון לפי אופן התשלום">
          <button type="button" className={`chip-btn ${!pay ? 'is-on' : ''}`} onClick={() => setPay('')}>הכול <b>{data.total}</b></button>
          {PAY_ORDER.filter((k) => data.counts[k]).map((k) => (
            <button key={k} type="button" className={`chip-btn ${pay === k ? 'is-on' : ''}`} onClick={() => setPay(pay === k ? '' : k)}>
              {PAY_LABEL[k]} <b>{data.counts[k]}</b>
            </button>
          ))}
        </div>
      )}

      <div className="card toolbar">
        <input type="search" placeholder="חיפוש: שם או מספר משחק, לקוח, קוד קופון, אסמכתא" aria-label="חיפוש משחקים"
          value={q} onChange={(e) => onSearch(e.target.value)} />
        <label className="field-inline">
          <span>סטטוס</span>
          <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="סינון לפי סטטוס">
            <option value="">הכול</option>
            {['draft', 'live', 'ended'].map((s) => <option key={s} value={s}>{STATUS[s] || s}</option>)}
          </select>
        </label>
        <label className="field-inline">
          <span>חודש יצירה</span>
          <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} aria-label="סינון לפי חודש" />
        </label>
        {month && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setMonth('')}>כל החודשים</button>}
      </div>

      <div className="card table-wrap">
        {!data ? <p className="subtitle">טוען…</p> : !data.items.length ? <div className="empty">אין משחקים מתאימים</div> : (
          <table className="table">
            <thead>
              <tr><th>#</th><th>משחק</th><th>לקוח</th><th>סטטוס</th><th>נוצר</th><th>משתתפים</th><th>איך שולם</th><th>סכום</th></tr>
            </thead>
            <tbody>
              {paged.items.map((g) => (
                <tr key={g.id}>
                  <td className="num">{g.id}</td>
                  <td className="q-text">
                    {g.status === 'draft' ? g.name : <Link to={`/admin/games/${g.id}/report`}>{g.name}</Link>}
                  </td>
                  <td>
                    {g.owner ? <Link to={`/admin/manage/customers/${g.owner.id}`}>{g.owner.name || g.owner.email}</Link> : '—'}
                    {g.owner && <div className="sub-note" dir="ltr">{g.owner.email}</div>}
                  </td>
                  <td><span className={`badge status-${g.status}`}>{STATUS[g.status] || g.status}</span></td>
                  <td className="nowrap">{fmtDateTime(g.created_at)}</td>
                  <td>{g.players}{g.max_players ? <span className="sub-note"> / {g.max_players}</span> : null}</td>
                  <td>
                    <PaymentInfo pay={g.pay} purchase={g.purchase} admin />
                    {g.purchase && <div className="sub-note">רכישה #{g.purchase.id} · {g.purchase.product_name}{g.purchase.kind === 'subscription' ? ' (מנוי)' : ''}</div>}
                  </td>
                  <td>{g.purchase ? shekel(g.purchase.paid_agorot) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {data && <LoadMore {...paged} count={paged.items.length} total={pay ? data.counts[pay] || 0 : data.total} />}
      </div>
      <p className="hint">רישום תשלום שהתקבל מחוץ לאתר (העברה, ביט) וקישור שלו למשחק – ב<Link to="/admin/manage/sales">מכירות</Link>.</p>
    </>
  );
}
