import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useToast } from '../components/Toast.jsx';
import Modal from '../components/Modal.jsx';
import Logo7Boom from '../components/Logo7Boom.jsx';
import PaymentInfo from '../components/PaymentInfo.jsx';
import { TransferRequestDialog } from '../components/TransferRequest.jsx';
import { useLanding } from './SiteHeader.jsx';
import { PRODUCT_KIND, PURCHASE_STATUS, fmtDate, fmtDateTime, shekel, validityText } from '../components/format.js';

// "החשבון שלי": מצב הזכאות, היסטוריית רכישות וקנייה (עם קוד קופון).
// חבילה בתשלום בהעברה (coupon_only): "בחירה בחבילה" פותח הסבר ובקשה (פנייה); הקוד שמתקבל אחרי האישור ממומש כאן.
// קישורים: ?request=<חבילה> – פותח את הבקשה, ?buy=<חבילה>&code=<קוד> – פותח את הקנייה עם הקוד (מהפנייה)
export default function Account() {
  const { account } = useAuth();
  const { c, freeGames, trialGame } = useLanding();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [billing, setBilling] = useState(null);
  const [products, setProducts] = useState([]);
  const [buying, setBuying] = useState(null);   // { product, code } – הקנייה שנפתחה
  const [requesting, setRequesting] = useState(null);   // חבילת העברה שנבחרה

  const reload = useCallback(async () => {
    const [b, p] = await Promise.all([api('/api/billing'), api('/api/public/products')]);
    setBilling(b);
    setProducts(p);
  }, []);

  useEffect(() => { reload().catch((e) => toast(e.message, 'error')); }, [reload, toast]);

  // פתיחה מקישור (דף הנחיתה / הפנייה)
  useEffect(() => {
    if (!products.length) return;
    const req = products.find((p) => p.id === Number(params.get('request')));
    const buy = products.find((p) => p.id === Number(params.get('buy')));
    if (req) setRequesting(req);
    if (buy) setBuying({ product: buy, code: params.get('code') || '' });
    if (params.has('request') || params.has('buy')) setParams({}, { replace: true });
  }, [products, params, setParams]);

  const ent = billing?.entitlement;
  const subActive = ent?.subscription_until && new Date(ent.subscription_until).getTime() > Date.now();

  return (
    <>
      <div className="page-head">
        <div>
          <h1>החשבון שלי</h1>
          <p className="subtitle">{account?.name} · <span dir="ltr">{account?.email}</span></p>
        </div>
      </div>

      <section className="card" aria-labelledby="ent-h">
        <h2 id="ent-h">מה יש לי</h2>
        {!ent ? <p className="subtitle">טוען…</p> : (
          <div className="stat-grid">
            <div className="stat">
              <small>מנוי</small>
              <b>{subActive ? `בתוקף עד ${fmtDate(ent.subscription_until)}` : 'אין מנוי פעיל'}</b>
            </div>
            <div className="stat">
              <small>כרטיסי אירוע שלא נוצלו</small>
              <b>{ent.event_passes}</b>
            </div>
            {ent.trial_players > 0 && (
              <div className="stat">
                <small>משחק ניסיון</small>
                <b>חינם, עד {ent.trial_players} משתתפים</b>
              </div>
            )}
          </div>
        )}
        <p className="hint">
          כרטיס אירוע נצרך כשמתחילים משחק (פתיחת הלובי), ומאותו רגע המשחק פתוח למספר המשתתפים שבחבילה.
          {ent?.trial_players > 0
            ? ' בלי כרטיס או מנוי – המשחק נפתח כמשחק ניסיון.'
            : ' בלי כרטיס או מנוי אפשר לבנות משחקים ולהתרשם מהמערכת, אבל לא לפתוח לובי. יש לכם קוד קופון? הזינו אותו בקנייה, או בחלון שנפתח בלחיצה על "פתיחת הלובי".'}
        </p>
      </section>

      <section className="card" aria-labelledby="buy-h">
        <h2 id="buy-h">חבילות</h2>
        {products.some((p) => p.coupon_only) && (
          <p className="hint transfer-hint">
            🏦 חבילות שמסומנות "תשלום בהעברה" נרכשות בהעברה בנקאית: לוחצים "בחירה בחבילה", שולחים בקשה,
            ואחרי שנאשר את התשלום מקבלים קוד קופון אישי שמפעיל את החבילה.
          </p>
        )}
        <div className="product-cards">
          {ent?.trial_players > 0 && c.show('pricing.trial') && (
            <article className="product-card">
              <span className="badge free-badge">חינם</span>
              <h3>{c.t('pricing.trial', 'title')}</h3>
              <div className="product-price">{shekel(0)}</div>
              <ul><li>{c.t('pricing.trial', 'meta')}</li></ul>
              <p className="sub-note">{c.t('pricing.trial', 'text')}</p>
              <Link className="btn btn-primary" to={trialGame ? `/take/${trialGame}` : '/games'}>{trialGame ? 'לשחק בחינם' : 'למשחקים שלי'}</Link>
            </article>
          )}
          {freeGames.map((g) => (
            <article key={`g${g.id}`} className="product-card">
              <span className="badge free-badge">חינם</span>
              <h3>{g.title}</h3>
              <div className="product-price">{shekel(0)}</div>
              <ul><li>{g.players}</li></ul>
              {g.text && <p className="sub-note">{g.text}</p>}
              <Link className="btn btn-primary" to={`/take/${g.id}`}>{g.cta || 'לשחק בחינם'}</Link>
            </article>
          ))}
          {products.map((p) => (
            <article key={p.id} className={`product-card ${p.coupon_only ? 'is-transfer' : ''}`}>
              <span className="badge badge-cat">{PRODUCT_KIND[p.kind] || p.kind}</span>
              <h3>{p.name}</h3>
              <div className="product-price">{shekel(p.price_agorot)}</div>
              <ul>
                <li>עד {p.max_players} משתתפים</li>
                {validityText(p) && <li>{validityText(p)}</li>}
              </ul>
              {p.description && <p className="sub-note">{p.description}</p>}
              {p.coupon_only ? (
                <>
                  <span className="badge transfer-badge">🏦 תשלום בהעברה בנקאית</span>
                  <button type="button" className="btn btn-primary" onClick={() => setRequesting(p)}>בחירה בחבילה</button>
                  <button type="button" className="link-btn" onClick={() => setBuying({ product: p, code: '' })}>כבר קיבלתי קוד קופון</button>
                </>
              ) : (
                <button type="button" className="btn btn-primary" onClick={() => setBuying({ product: p, code: '' })}>קנייה</button>
              )}
            </article>
          ))}
          {billing && !products.length && <p className="subtitle">אין כרגע חבילות זמינות.</p>}
        </div>
      </section>

      <section className="card table-wrap" aria-labelledby="hist-h">
        <h2 id="hist-h" className="card-title">היסטוריית רכישות</h2>
        <PurchaseTable items={billing?.purchases || []} />
      </section>

      <BuyDialog
        product={buying?.product || null} initialCode={buying?.code || ''}
        onClose={() => setBuying(null)} onDone={() => { setBuying(null); reload(); }}
      />
      <TransferRequestDialog
        product={requesting} onClose={() => setRequesting(null)}
        onHaveCode={() => { setBuying({ product: requesting, code: '' }); setRequesting(null); }}
      />
    </>
  );
}

// טבלת רכישות – ללקוח (החשבון שלי) ולמנהלת (showAccount). onLinkGame – כפתור "קישור למשחק" לכרטיס שטרם נוצל (מנהלת)
export function PurchaseTable({ items, showAccount = false, onLinkGame = null }) {
  if (!items.length) return <div className="empty">עוד אין רכישות</div>;
  const paid = (p) => ['paid', 'granted'].includes(p.status);
  return (
    <table className="table">
      <thead>
        <tr>
          <th>#</th>
          {showAccount && <th>לקוח</th>}
          <th>חבילה</th>
          <th>מחיר</th>
          <th>הנחה</th>
          <th>שולם</th>
          <th>אמצעי תשלום</th>
          <th>סטטוס</th>
          <th>תאריך</th>
          <th>תוקף / שימוש</th>
        </tr>
      </thead>
      <tbody>
        {items.map((p) => (
          <tr key={p.id}>
            <td className="num">{p.id}</td>
            {showAccount && (
              <td>
                {p.account_deleted ? (
                  // הלקוח נמחק (בארכיון) – הרכישה נשארת ברישום הכספי
                  <><b>{p.account_name || p.email || `לקוח #${p.account_id}`}</b> <Link className="badge mail-gone" to={`/admin/archive?tab=payment&account=${p.account_id}`}>נמחק · בארכיון</Link></>
                ) : p.account_id ? <Link to={`/admin/customers/${p.account_id}`}>{p.account_name || p.email}</Link> : '—'}
                {p.email && <div className="sub-note" dir="ltr">{p.email}</div>}
              </td>
            )}
            <td>{p.product_name}<div className="sub-note">{PRODUCT_KIND[p.kind] || p.kind} · עד {p.max_players} משתתפים</div></td>
            <td>{shekel(p.price_agorot)}</td>
            <td>{p.discount_agorot ? shekel(p.discount_agorot) : '—'}</td>
            <td><b>{shekel(p.paid_agorot)}</b></td>
            <td>{p.status === 'pending' || p.status === 'failed' ? (p.coupon_code ? <span className="code-chip small">{p.coupon_code}</span> : '—') : <PaymentInfo purchase={p} admin={showAccount} />}</td>
            <td><span className={`badge purchase-${p.status}`}>{PURCHASE_STATUS[p.status] || p.status}</span></td>
            <td className="nowrap">{fmtDateTime(p.paid_at || p.created_at)}</td>
            <td className="nowrap">
              {p.kind === 'subscription' && p.valid_until ? `עד ${fmtDate(p.valid_until)}` : null}
              {p.kind === 'event' && (p.game_id
                ? (showAccount ? <Link to={`/admin/games?q=${p.game_id}`}>{p.valid_until ? 'נוצל' : 'שמור'} למשחק #{p.game_id}</Link> : `${p.valid_until ? 'נוצל' : 'שמור'} למשחק #${p.game_id}`)
                : paid(p) ? 'טרם נוצל' : '—')}
              {onLinkGame && p.kind === 'event' && !p.game_id && paid(p) && (
                <button type="button" className="link-btn pt-link" onClick={() => onLinkGame(p)}>קישור למשחק</button>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function BuyDialog({ product, initialCode = '', onClose, onDone }) {
  const toast = useToast();
  const { refresh } = useAuth();
  const [coupon, setCoupon] = useState('');
  const [quote, setQuote] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const transfer = Boolean(product?.coupon_only);

  // קוד מהקישור שבפנייה – נבדק מיד
  useEffect(() => {
    setCoupon(initialCode);
    setError('');
    setQuote(null);
    if (product) {
      api('/api/billing/quote', { method: 'POST', body: { product_id: product.id, coupon: initialCode || undefined } })
        .then(setQuote).catch((e) => setError(e.message));
    }
  }, [product, initialCode]);

  const check = async () => {
    setError('');
    setBusy(true);
    try {
      setQuote(await api('/api/billing/quote', { method: 'POST', body: { product_id: product.id, coupon: coupon.trim() } }));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const checkout = async () => {
    setError('');
    setBusy(true);
    try {
      const r = await api('/api/billing/checkout', { method: 'POST', body: { product_id: product.id, coupon: coupon.trim() || undefined } });
      if (r.done) {
        toast('הרכישה הושלמה בהצלחה');
        refresh();
        onDone();
        return;
      }
      if (r.url) { window.location.assign(r.url); return; }
      setError('לא התקבל קישור לתשלום');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={Boolean(product)}
      title={product ? `קנייה: ${product.name}` : ''}
      onClose={onClose}
      onSubmit={checkout}
      footer={<>
        <button type="submit" className="btn btn-primary" disabled={busy || (transfer && (!quote || quote.transfer_only))}>
          {transfer ? 'מימוש הקופון' : quote && quote.total === 0 ? 'אישור' : 'למעבר לתשלום'}
        </button>
        <button type="button" className="btn btn-ghost" onClick={onClose}>ביטול</button>
      </>}
    >
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      {product && (
        <>
          <p>
            {PRODUCT_KIND[product.kind]} · עד {quote?.max_players || product.max_players} משתתפים
            {validityText(product) ? ` · ${validityText(product)}` : ''}
          </p>
          {transfer && (
            <p className="hint transfer-hint">
              🏦 החבילה הזו נרכשת בהעברה בנקאית. הזינו כאן את קוד הקופון האישי שקיבלתם אחרי אישור התשלום.
            </p>
          )}
          <div className="field">
            <label htmlFor="coupon">קוד קופון {!transfer && <small className="muted">(לא חובה)</small>}</label>
            <div className="inline-row">
              <input type="text" id="coupon" dir="ltr" value={coupon} autoComplete="off"
                onChange={(e) => setCoupon(e.target.value.toUpperCase())} />
              <button type="button" className="btn btn-outline" onClick={check} disabled={busy || !coupon.trim()}>בדיקת קוד</button>
            </div>
          </div>
          {quote && (
            <div className="quote-box">
              {quote.message && (
                <div className={`alert ${quote.coupon_ok === false || quote.transfer_only ? 'alert-error' : 'alert-ok'}`} role="status">{quote.message}</div>
              )}
              <dl>
                <dt>מחיר</dt><dd>{shekel(quote.price)}</dd>
                {quote.discount > 0 && <><dt>הנחה</dt><dd>−{shekel(quote.discount)}</dd></>}
                <dt>לתשלום</dt><dd><b>{shekel(quote.total)}</b></dd>
              </dl>
            </div>
          )}
          {!transfer && <p className="hint">התשלום מתבצע בדף מאובטח של חברת הסליקה. פרטי האשראי אינם נשמרים אצלנו.</p>}
        </>
      )}
    </Modal>
  );
}

// דף תשלום מדומה (PAYMENT_PROVIDER=mock) – לבדיקות בלבד
export function MockPay() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { refresh } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api(`/api/billing/mock/${id}`).then(setData).catch((e) => setError(e.message));
  }, [id]);

  const finish = async (cancel) => {
    setBusy(true);
    try {
      await api(`/api/billing/mock/${id}/confirm`, { method: 'POST', body: cancel ? { cancel: true } : {} });
      toast(cancel ? 'התשלום בוטל' : 'התשלום אושר – תודה!', cancel ? 'error' : 'ok');
      refresh();
      navigate('/account', { replace: true });
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  const p = data?.purchase;
  return (
    <div className="login-page">
      <div className="login-card auth-card mock-pay">
        <h1 className="login-logo"><Logo7Boom height={70} animated="once" /></h1>
        <p className="subtitle">דף תשלום לבדיקה – לא מתבצע חיוב אמיתי</p>
        {error && <div className="alert alert-error" role="alert">{error}</div>}
        {!p && !error && <p className="subtitle">טוען…</p>}
        {p && (
          <>
            <dl className="quote-box">
              <dt>חבילה</dt><dd>{p.product_name}</dd>
              <dt>מחיר</dt><dd>{shekel(p.price_agorot)}</dd>
              {p.discount_agorot > 0 && <><dt>הנחה</dt><dd>−{shekel(p.discount_agorot)}</dd></>}
              <dt>לתשלום</dt><dd><b>{shekel(p.paid_agorot)}</b></dd>
              <dt>סטטוס</dt><dd>{PURCHASE_STATUS[p.status] || p.status}</dd>
            </dl>
            {p.status === 'pending' ? (
              <div className="actions mock-actions">
                <button type="button" className="btn btn-primary" disabled={busy} onClick={() => finish(false)}>אישור תשלום (בדיקה)</button>
                <button type="button" className="btn btn-outline" disabled={busy} onClick={() => finish(true)}>ביטול</button>
              </div>
            ) : (
              <Link className="btn btn-primary" to="/account">חזרה לחשבון שלי</Link>
            )}
          </>
        )}
        {error && <Link to="/account">חזרה לחשבון שלי</Link>}
      </div>
    </div>
  );
}
