import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { api } from '../api.js';
import { PASSWORD_MIN, PASSWORD_MAX, PASSWORD_HINT } from '../password.js';
import { useToast } from '../components/Toast.jsx';
import { LoadMore, usePaged } from '../components/Paged.jsx';
import { useConfirm } from '../components/ConfirmDialog.jsx';
import Modal from '../components/Modal.jsx';
import { PurchaseTable } from '../pages/Account.jsx';
import { STATUS } from '../admin/heat.js';
import { PLAN_LABEL, SIGNUP_METHOD, fmtDate, fmtDateTime, shekel } from '../components/format.js';
import { AuthTable } from './AuthLog.jsx';
import { MailTable } from './MailLog.jsx';
import { LinkGameDialog, ManualPaymentDialog } from './Payments.jsx';
import PaymentInfo from '../components/PaymentInfo.jsx';
import { TicketStatus } from '../components/TicketThread.jsx';

// כל אפשרויות המיון (בתפריט "מיון לפי"). הטבלה עצמה מקבצת כמה שדות בכל עמודה, כדי שתיכנס לרוחב המסך בלי גלילה הצידה
const SORTS = [
  { k: 'created_at', label: 'תאריך הרשמה' },
  { k: 'name', label: 'שם' },
  { k: 'email', label: 'מייל' },
  { k: 'phone', label: 'טלפון' },
  { k: 'signup_method', label: 'דרך ההרשמה' },
  { k: 'last_login', label: 'כניסה אחרונה' },
  { k: 'login_count', label: 'מספר כניסות' },
  { k: 'games_count', label: 'משחקים' },
  { k: 'purchases_count', label: 'רכישות' },
  { k: 'status', label: 'סטטוס' },
];
// עמודות הטבלה: k – המיון בלחיצה על הכותרת
const COLS = [
  { k: 'name', label: 'לקוח' },
  { k: 'created_at', label: 'הרשמה' },
  { k: 'last_login', label: 'כניסה אחרונה' },
  { k: 'games_count', label: 'משחקים' },
  { k: 'purchases_count', label: 'רכישות' },
];

export const ACCOUNT_STATUS = { active: 'פעיל', blocked: 'חסום' };

export default function Customers() {
  const toast = useToast();
  const [q, setQ] = useState('');
  const [sort, setSort] = useState({ k: 'created_at', dir: -1 });

  // טעינה בעמודים (עוד לקוחות בגלילה לסוף הטבלה). המיון בשרת – על כל הלקוחות, לא רק על מה שכבר נטען
  const paged = usePaged('/api/admin/accounts?' + new URLSearchParams({ q: q.trim(), sort: sort.k, dir: sort.dir > 0 ? 'asc' : 'desc' }),
    { delay: 250, onError: (m) => toast(m, 'error') });
  const rows = paged.items || [];

  // מספרים ותאריכים – קודם הגבוה / החדש; טקסט – מא' עד ת'
  const firstDir = (k) => (['created_at', 'last_login', 'login_count', 'games_count', 'purchases_count'].includes(k) ? -1 : 1);
  const sortBy = (k) => setSort((s) => (s.k === k ? { k, dir: -s.dir } : { k, dir: firstDir(k) }));
  const ariaSort = (k) => (sort.k === k ? (sort.dir > 0 ? 'ascending' : 'descending') : 'none');

  return (
    <>
      <div className="page-head">
        <div>
          <h1>לקוחות</h1>
          <p className="subtitle">{paged.data ? `${paged.data.total} חשבונות` : 'טוען…'}</p>
        </div>
      </div>
      <div className="card toolbar">
        <input type="search" placeholder="חיפוש לפי שם, מייל או טלפון" aria-label="חיפוש לקוחות" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="field-inline sort-pick">
          <span aria-hidden="true">מיון לפי</span>
          <select value={sort.k} onChange={(e) => setSort({ k: e.target.value, dir: firstDir(e.target.value) })} aria-label="מיון הלקוחות לפי">
            {SORTS.map((s) => <option key={s.k} value={s.k}>{s.label}</option>)}
          </select>
          <button type="button" className="icon-btn sort-dir" onClick={() => setSort((s) => ({ ...s, dir: -s.dir }))}
            aria-label={sort.dir > 0 ? 'סדר עולה – להפוך' : 'סדר יורד – להפוך'} title="הפיכת הסדר">
            {sort.dir > 0 ? '▲' : '▼'}
          </button>
        </div>
      </div>
      <div className="card table-wrap">
        <table className="table fit-table stack-table cust-table">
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
            {rows.map((a) => (
              <tr key={a.id} className={a.status === 'blocked' ? 'row-muted' : ''}>
                <td className="cust-cell">
                  <div className="cust-name">
                    <Link to={`/admin/manage/customers/${a.id}`} className="q-text">{a.name || '(ללא שם)'}</Link>
                    {a.role === 'admin' && <span className="badge badge-cat">מנהלת</span>}
                    {a.status !== 'active' && <span className={`badge acc-${a.status}`}>{ACCOUNT_STATUS[a.status] || a.status}</span>}
                  </div>
                  <div className="cust-contact">
                    <Link to={`/admin/manage/customers/${a.id}`} className="clip-ltr" dir="ltr">{a.email}</Link>
                    {a.phone && <span dir="ltr" className="nowrap">{a.phone}</span>}
                  </div>
                </td>
                <td data-label="הרשמה">
                  <div className="nowrap">{fmtDate(a.created_at)}</div>
                  <SignupBadge a={a} />
                </td>
                <td data-label="כניסה אחרונה">
                  <div className="nowrap">{fmtDateTime(a.last_login)}</div>
                  <div className="sub-note">{!a.login_count ? 'עוד לא נכנס' : a.login_count === 1 ? 'כניסה אחת' : `${a.login_count} כניסות`}</div>
                </td>
                <td data-label="משחקים" className="cell-num">{a.games_count}</td>
                <td data-label="רכישות" className="cell-num">
                  {a.purchases_count}
                  {a.purchases_total_agorot ? <div className="sub-note">{shekel(a.purchases_total_agorot)}</div> : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {paged.data && !rows.length && <div className="empty">לא נמצאו לקוחות</div>}
        {paged.data && <LoadMore {...paged} count={rows.length} total={paged.data.total} />}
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
  const [dialog, setDialog] = useState('');   // '' | 'edit' | 'password' | 'delete' | 'payment'
  const [linking, setLinking] = useState(null);

  const reload = useCallback(() => api(`/api/admin/accounts/${id}`).then(setData).catch((e) => setError(e.message)), [id]);
  useEffect(() => { reload(); }, [reload]);
  useEffect(() => { api('/api/admin/products').then(setProducts).catch(() => {}); }, []);

  if (error) return <div className="alert alert-error">{error}</div>;
  if (!data) return <p className="subtitle">טוען…</p>;
  const { account: a, games, purchases, entitlement: ent, auth_events: logins = [], game_pay: gamePay = {}, tickets: custTickets = [], mails = { items: [], total: 0 } } = data;
  const paidPurchases = purchases.filter((p) => ['paid', 'granted'].includes(p.status));
  const openTickets = custTickets.filter((t) => t.status === 'open').length;
  const liveGames = games.filter((g) => g.status === 'live').length;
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
          <button type="button" className="btn btn-outline" onClick={() => setDialog('edit')}>עריכת פרטים</button>
          <button type="button" className={`btn ${blocked ? 'btn-outline' : 'btn-danger'}`} disabled={busy} onClick={toggleBlock}>
            {blocked ? 'שחרור החשבון' : 'חסימת החשבון'}
          </button>
          {a.role !== 'admin' && <button type="button" className="btn btn-danger" onClick={() => setDialog('delete')}>מחיקת החשבון</button>}
        </div>
      </div>

      {/* תמונת מצב: מה יש ללקוח במבט אחד – כל אריח מוביל לחלק המתאים בדף */}
      <div className="stat-grid cust-stats">
        <a className="stat" href="#g-h"><small>משחקים</small><b>{games.length}</b>{liveGames ? <span className="sub-note">{liveGames} פעילים עכשיו</span> : null}</a>
        <a className="stat" href="#e-h"><small>מנוי</small><b>{ent.subscription_until ? `עד ${fmtDate(ent.subscription_until)}` : 'אין'}</b></a>
        <a className="stat" href="#e-h"><small>כרטיסי אירוע פנויים</small><b>{ent.event_passes}</b></a>
        <a className="stat" href="#p-h"><small>סה״כ שולם</small><b>{shekel(a.purchases_total_agorot)}</b><span className="sub-note">{paidPurchases.length} רכישות</span></a>
        <a className="stat" href="#t-h"><small>פניות פתוחות</small><b>{openTickets}</b><span className="sub-note">מתוך {custTickets.length}</span></a>
        <a className="stat" href="#l-h"><small>כניסה אחרונה</small><b className="stat-small">{a.last_login ? fmtDate(a.last_login) : '—'}</b><span className="sub-note">{a.login_count || 0} כניסות</span></a>
      </div>

      <div className="detail-grid">
        <section className="card" aria-labelledby="d-h">
          <h2 id="d-h">פרטים</h2>
          <dl className="kv">
            <dt>מייל</dt><dd dir="ltr">{a.email}</dd>
            <dt>טלפון</dt><dd dir="ltr">{a.phone || '—'}</dd>
            <dt>הרשמה</dt><dd>{fmtDateTime(a.created_at)} · <SignupBadge a={a} /></dd>
            <dt>דרכי כניסה</dt><dd>{[a.has_password && 'מייל וסיסמה', a.google && 'Google'].filter(Boolean).join(' · ') || '—'}</dd>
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
            <dt>משחק ניסיון</dt><dd>{ent.trial_players > 0 ? `עד ${ent.trial_players} משתתפים` : 'כבוי'}</dd>
            <dt>הפעלת משחקים</dt><dd>{ent.can_start ? 'פתוחה' : '🔒 נעולה – אין כרטיס, מנוי או ניסיון'}</dd>
            <dt>פניות</dt><dd><Link to={`/admin/manage/tickets?account=${a.id}`}>לכל הפניות של הלקוח</Link></dd>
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
          <p className="hint">אף אחד לא רואה סיסמאות. אפשר לשלוח ללקוח קישור איפוס חד־פעמי (תקף לשעה), ליצור קישור ולהעביר אותו בטלפון או בהודעה, או לקבוע סיסמה חדשה בעצמך.</p>
          <div className="actions">
            <button type="button" className="btn btn-outline" disabled={busy} onClick={() => resetLink(true)}>שליחת קישור איפוס</button>
            <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => resetLink(false)}>יצירת קישור איפוס</button>
            <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => setDialog('password')}>קביעת סיסמה חדשה</button>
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
            <thead><tr><th>#</th><th>שם</th><th>סטטוס</th><th>חבילה</th><th>תשלום</th><th>משתתפים</th><th>שאלות</th><th /></tr></thead>
            <tbody>
              {games.map((g) => (
                <tr key={g.id}>
                  <td className="num"><Link to={`/admin/manage/games?q=${g.id}`}>{g.id}</Link></td>
                  <td className="q-text"><Link to={g.status === 'draft' ? `/admin/games/${g.id}/edit` : `/admin/games/${g.id}/report`}>{g.name}</Link></td>
                  <td><span className={`badge status-${g.status}`}>{STATUS[g.status] || g.status}</span></td>
                  <td>{g.plan ? (PLAN_LABEL[g.plan] || g.plan) : '—'}{g.max_players ? ` · עד ${g.max_players}` : ''}</td>
                  <td>{gamePay[g.id] ? <PaymentInfo pay={gamePay[g.id].pay} purchase={gamePay[g.id].purchase} admin /> : '—'}</td>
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
        <div className="card-head">
          <h2 id="p-h" className="card-title">רכישות</h2>
          {a.role !== 'admin' && <button type="button" className="btn btn-outline btn-sm" onClick={() => setDialog('payment')}>＋ רישום תשלום ידני</button>}
        </div>
        <PurchaseTable items={purchases} showAccount onLinkGame={setLinking} />
      </section>

      <section className="card table-wrap" aria-labelledby="t-h">
        <div className="card-head">
          <h2 id="t-h" className="card-title">פניות ({custTickets.length})</h2>
          {custTickets.length > 0 && <Link className="btn btn-ghost btn-sm" to={`/admin/manage/tickets?account=${a.id}`}>לכל הפניות</Link>}
        </div>
        {!custTickets.length ? <div className="empty">אין פניות</div> : (
          <table className="table">
            <thead><tr><th>#</th><th>נושא</th><th>סטטוס</th><th>עודכן</th></tr></thead>
            <tbody>
              {custTickets.map((t) => (
                <tr key={t.id} className={t.admin_unread ? 'is-unread' : ''}>
                  <td className="num">{t.id}</td>
                  <td><Link to={`/admin/manage/tickets/${t.id}`}>{t.subject}</Link>{t.admin_unread && <span className="badge ticket-new">חדש</span>}</td>
                  <td><TicketStatus status={t.status} /></td>
                  <td className="nowrap">{fmtDateTime(t.updated_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="card table-wrap" aria-labelledby="m-h">
        <div className="card-head">
          <h2 id="m-h" className="card-title">מיילים אחרונים{mails.total ? ` (${mails.total})` : ''}</h2>
          {mails.total > 0 && <Link className="btn btn-ghost btn-sm" to={`/admin/manage/mail-log?account=${a.id}`}>לכל המיילים ללקוח</Link>}
        </div>
        {mails.items.length ? <MailTable rows={mails.items} hide={['to']} onChanged={reload} /> : <div className="empty">עוד לא נשלחו מיילים ללקוח</div>}
      </section>

      <section className="card table-wrap" aria-labelledby="l-h">
        <div className="card-head">
          <h2 id="l-h" className="card-title">כניסות אחרונות</h2>
          <Link className="btn btn-ghost btn-sm" to={`/admin/manage/logins?q=${encodeURIComponent(a.email)}`}>לכל היומן</Link>
        </div>
        {logins.length ? <AuthTable rows={logins} compact /> : <div className="empty">אין רשומות</div>}
      </section>

      <ManualPaymentDialog open={dialog === 'payment'} presetAccount={a} onClose={() => setDialog('')} onSaved={() => { setDialog(''); reload(); }} />
      <LinkGameDialog purchase={linking} onClose={() => setLinking(null)} onSaved={() => { setLinking(null); reload(); }} />

      <EditAccountDialog open={dialog === 'edit'} account={a} onClose={() => setDialog('')} onSaved={() => { setDialog(''); reload(); }} />
      <PasswordDialog open={dialog === 'password'} account={a} onClose={() => setDialog('')} />
      <DeleteAccountDialog open={dialog === 'delete'} account={a} onClose={() => setDialog('')} />
    </>
  );
}

// איך הלקוח נרשם (ואם קישר אחר כך גם חשבון Google)
function SignupBadge({ a }) {
  const m = a.signup_method || 'password';
  return (
    <span className={`badge signup-${m}`} title={a.google && m !== 'google' ? 'קישר גם חשבון Google' : undefined}>
      {SIGNUP_METHOD[m] || m}{a.google && m !== 'google' ? ' + G' : ''}
    </span>
  );
}

// עריכת שם / מייל / טלפון. שינוי מייל – הלקוח מקבל הודעה לכתובת החדשה ולקודמת
function EditAccountDialog({ open, account, onClose, onSaved }) {
  const toast = useToast();
  const [f, setF] = useState({ name: '', email: '', phone: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) { setF({ name: account.name || '', email: account.email || '', phone: account.phone || '' }); setError(''); }
  }, [open, account]);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const emailChanged = f.email.trim().toLowerCase() !== account.email;

  const submit = async () => {
    setBusy(true);
    try {
      const r = await api(`/api/admin/accounts/${account.id}`, { method: 'PUT', body: { name: f.name, email: f.email, phone: f.phone } });
      toast(r.sent === false ? 'נשמר, אבל שליחת המייל ללקוח נכשלה' : r.sent ? 'נשמר, והלקוח קיבל הודעה במייל' : 'נשמר', r.sent === false ? 'error' : 'ok');
      onSaved();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} title="עריכת פרטי הלקוח" onClose={onClose} onSubmit={submit}
      footer={<>
        <button type="submit" className="btn btn-primary" disabled={busy}>שמירה</button>
        <button type="button" className="btn btn-ghost" onClick={onClose}>ביטול</button>
      </>}>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      <div className="field">
        <label htmlFor="ea-name">שם</label>
        <input type="text" id="ea-name" required maxLength={80} value={f.name} onChange={set('name')} />
      </div>
      <div className="field">
        <label htmlFor="ea-email">מייל (לכניסה)</label>
        <input type="email" id="ea-email" dir="ltr" required maxLength={200} value={f.email} onChange={set('email')} />
        {emailChanged && <p className="hint">הלקוח ייכנס מעכשיו עם הכתובת החדשה. תישלח הודעה על השינוי לשתי הכתובות.</p>}
      </div>
      <div className="field">
        <label htmlFor="ea-phone">טלפון</label>
        <input type="tel" id="ea-phone" dir="ltr" maxLength={20} value={f.phone} onChange={set('phone')} />
      </div>
    </Modal>
  );
}

// סיסמה חדשה שהמנהלת קובעת (לקוח שלא מצליח להיכנס). הלקוח מתנתק מכל המכשירים ומקבל מייל
function PasswordDialog({ open, account, onClose }) {
  const toast = useToast();
  const [password, setPassword] = useState('');
  const [send, setSend] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setPassword(randomPassword()); setSend(true); setError(''); } }, [open]);

  const submit = async () => {
    setBusy(true);
    try {
      const r = await api(`/api/admin/accounts/${account.id}/password`, { method: 'POST', body: { password, send } });
      toast(r.sent ? 'הסיסמה נקבעה והלקוח קיבל מייל' : 'הסיסמה נקבעה, אבל שליחת המייל נכשלה – העבירו אותה ללקוח ידנית', r.sent ? 'ok' : 'error');
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} title={`סיסמה חדשה ל-${account.email}`} onClose={onClose} onSubmit={submit}
      footer={<>
        <button type="submit" className="btn btn-primary" disabled={busy || password.length < PASSWORD_MIN}>קביעת הסיסמה</button>
        <button type="button" className="btn btn-ghost" onClick={onClose}>ביטול</button>
      </>}>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      <div className="field">
        <label htmlFor="pw-new">סיסמה חדשה <small className="muted">{PASSWORD_HINT}</small></label>
        <div className="inline-row">
          <input type="text" id="pw-new" dir="ltr" autoComplete="off" minLength={PASSWORD_MIN} maxLength={PASSWORD_MAX} value={password} onChange={(e) => setPassword(e.target.value)} />
          <button type="button" className="btn btn-outline" onClick={() => setPassword(randomPassword())}>🎲 אקראית</button>
        </div>
      </div>
      <label className="check-line">
        <input type="checkbox" checked={send} onChange={(e) => setSend(e.target.checked)} />
        <span>לשלוח ללקוח את הסיסמה החדשה במייל</span>
      </label>
      <p className="hint">
        {send ? 'הלקוח יקבל מייל עם הסיסמה והמלצה להחליף אותה אחרי הכניסה.' : 'הלקוח יקבל מייל שהסיסמה הוחלפה (בלי הסיסמה עצמה) – העבירו לו אותה בטלפון.'}
        {' '}כל החיבורים הפתוחים של הלקוח יתנתקו.
      </p>
    </Modal>
  );
}

// סיסמה אקראית קריאה (בלי תווים מבלבלים)
function randomPassword() {
  const chars = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  return [...bytes].map((b) => chars[b % chars.length]).join('');
}

// מחיקת חשבון – רק אחרי הקלדת כתובת המייל שלו
function DeleteAccountDialog({ open, account, onClose }) {
  const toast = useToast();
  const navigate = useNavigate();
  const [typed, setTyped] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setTyped(''); setError(''); } }, [open]);
  const match = typed.trim().toLowerCase() === account.email;

  const submit = async () => {
    if (!match) return;
    setBusy(true);
    try {
      await api(`/api/admin/accounts/${account.id}`, { method: 'DELETE', body: { confirm: typed.trim() } });
      toast('החשבון וכל מה ששייך לו הועברו לארכיון');
      navigate('/admin/manage/customers', { replace: true });
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <Modal open={open} title="מחיקת החשבון" onClose={onClose} onSubmit={submit}
      footer={<>
        <button type="submit" className="btn btn-danger" disabled={busy || !match}>מחיקה (לארכיון)</button>
        <button type="button" className="btn btn-ghost" onClick={onClose}>ביטול</button>
      </>}>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      <div className="alert alert-warn">
        הלקוח לא יוכל להיכנס יותר, וכל מה ששייך לו עובר <Link to="/admin/manage/archive">לארכיון</Link>: החשבון, {account.games_count || 0} משחקים (עם השחקנים והתוצאות),
        השאלות במאגר שלו, הפניות והמיילים שנשלחו אליו. שום דבר לא נמחק לצמיתות – מהארכיון אפשר לשחזר הכול, או למחוק לצמיתות.
        {account.purchases_count > 0 && ` ${account.purchases_count} הרכישות נשארות במכירות ובהכנסות (רישום כספי).`}
      </div>
      <p className="hint">אם רק צריך למנוע כניסה – עדיף "חסימת החשבון" (אפשר לבטל).</p>
      <div className="field">
        <label htmlFor="del-confirm">לאישור, הקלידו את כתובת המייל: <span dir="ltr">{account.email}</span></label>
        <input type="text" id="del-confirm" dir="ltr" autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} />
      </div>
    </Modal>
  );
}
