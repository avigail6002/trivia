import FilterBar, { FilterPick, MonthFilter } from '../components/FilterBar.jsx';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useToast } from '../components/Toast.jsx';
import { LoadMore, usePaged } from '../components/Paged.jsx';
import PaymentInfo from '../components/PaymentInfo.jsx';
import { STATUS } from '../admin/heat.js';
import { PAY_LABEL, fmtDateTime, shekel } from '../components/format.js';
import MultiSelect, { ALL, isAll, multiParam } from '../components/MultiSelect.jsx';
import Loading from '../components/Loading.jsx';

// כל המשחקים במערכת, ואיך כל אחד "שולם": קופון (עם קישור לקופון), תשלום ידני (עם אסמכתא), סליקה, ניסיון וכו'
const PAY_ORDER = ['coupon', 'manual', 'card', 'grant', 'free', 'trial', 'none', 'admin'];

export default function AllGames() {
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState(params.get('q') || '');
  const [status, setStatus] = useState(ALL);
  const [pay, setPay] = useState('');
  const [month, setMonth] = useState('');
  // טעינה בעמודים: עוד משחקים כשגוללים לסוף הטבלה. מונים וסכום כולל – לכל המשחקים שמתאימים לסינון
  const paged = usePaged('/api/admin/games?' + new URLSearchParams({ q: q.trim(), status: multiParam(status), pay, month }),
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
          <h1>משחקי לקוחות</h1>
          <p className="subtitle">כל המשחקים של כל הלקוחות, ואיך כל משחק שולם{data ? ` · ${data.total} משחקים` : ''}</p>
        </div>
      </div>

      <FilterBar placeholder="חיפוש: שם או מספר משחק, לקוח, קוד קופון, אסמכתא" value={q} onChange={onSearch}
        found={data ? (pay ? data.counts[pay] || 0 : data.total) : undefined} on={!isAll(status) || Boolean(pay || month)} onClear={() => { setStatus(ALL); setPay(''); setMonth(''); }}>
        <FilterPick name="אופן התשלום" all="כל אופני התשלום" total={data?.total} value={pay} onChange={setPay} options={PAY_ORDER.filter((k) => data?.counts[k] || k === pay).map((k) => ({ value: k, label: PAY_LABEL[k], count: data?.counts[k] || 0 }))} />
        <MultiSelect options={['draft', 'live', 'ended'].map((s) => ({ value: s, label: STATUS[s] || s }))} value={status} onChange={setStatus} all="כל הסטטוסים" many="סטטוסים" />
        <MonthFilter name="חודש יצירה" value={month} onChange={setMonth} />
      </FilterBar>

      <div className="card table-wrap">
        {!data ? <Loading /> : !data.items.length ? <div className="empty">אין משחקים מתאימים</div> : (
          <table className="table">
            <thead>
              <tr><th>#</th><th>משחק</th><th>לקוח</th><th>סטטוס</th><th>נוצר</th><th>משתתפים</th><th>איך שולם</th><th>סכום</th></tr>
            </thead>
            <tbody>
              {paged.items.map((g) => (
                <tr key={g.id}>
                  <td className="num">{g.id}</td>
                  <td className="q-text">
                    {g.status === 'draft' ? g.name : <Link to={`/games/${g.id}/report`}>{g.name}</Link>}
                  </td>
                  <td>
                    {g.owner ? <Link to={`/admin/customers/${g.owner.id}`}>{g.owner.name || g.owner.email}</Link> : '—'}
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
      <p className="hint">רישום תשלום שהתקבל מחוץ לאתר (העברה, ביט) וקישור שלו למשחק – ב<Link to="/admin/sales">מכירות</Link>.</p>
    </>
  );
}
