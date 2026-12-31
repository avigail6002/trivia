import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useToast } from './Toast.jsx';
import Modal from './Modal.jsx';
import { PRODUCT_KIND, shekel, toDate } from './format.js';

// הפעלת משחקים בלי זכאות: פס אזהרה קבוע וחלון "פתיחת הלובי" (קוד קופון / רכישה / פנייה לניהול).
// השרת הוא שאוכף את הנעילה – כאן רק ההסבר והדרך לפתוח אותה

// פנייה חדשה בנושא "הפעלת משחק" (דף צור קשר ממלא את הנושא לפי topic)
export const CONTACT_ACTIVATE = '/tickets/new?topic=activate';

const UnlockContext = createContext(() => {});

// open({ onUnlocked }) – פותח את החלון. onUnlocked נקרא אחרי שהקופון מומש והחשבון יכול להפעיל
export const useUnlock = () => useContext(UnlockContext);

export function UnlockProvider({ children }) {
  const [request, setRequest] = useState(null);   // null = החלון סגור
  const open = useCallback((opts = {}) => setRequest(opts), []);
  return (
    <UnlockContext.Provider value={open}>
      {children}
      <UnlockDialog request={request} onClose={() => setRequest(null)} />
    </UnlockContext.Provider>
  );
}

// תאריך / תאריך ושעה בשעון ישראל
const IL_TZ = 'Asia/Jerusalem';
function ilDate(v, withTime) {
  const d = toDate(v);
  if (!d) return '';
  const opts = { timeZone: IL_TZ, day: '2-digit', month: '2-digit', year: 'numeric' };
  return withTime ? d.toLocaleString('he-IL', { ...opts, hour: '2-digit', minute: '2-digit' }) : d.toLocaleDateString('he-IL', opts);
}

// עד מתי הקופון בתוקף (השרת קובע את סוג התוקף – services/purchases.activeCoupon)
// כרטיס אירוע שעוד לא הופעל לא פג בתאריך של הקופון – הזמן נספר רק מתחילת המשחק
const fromStart = (c) => c.until_kind === 'hours' || (c.kind === 'event' && !c.started);
function couponUntilText(c) {
  if (fromStart(c)) {
    const h = Number(c.valid_hours) || 0;
    return h % 24 === 0 ? `בתוקף ל־${h / 24} ימים מתחילת המשחק` : `בתוקף ל־${h} שעות מתחילת המשחק`;
  }
  return `עד ${ilDate(c.until, c.until_kind !== 'date')}`;
}

// פס חיובי: זכאות בתוקף מקוד קופון – במקום פס האזהרה
function CouponBanner({ coupon }) {
  const until = couponUntilText(coupon);
  return (
    <div className="lock-banner is-ok" role="status">
      <div className="lock-banner-inner">
        <span className="lock-banner-icon" aria-hidden="true">🎟️</span>
        <p>
          {fromStart(coupon)
            ? `יש לך קופון עבור ${coupon.max_players} משתתפים, ${until}`
            : `יש לך קופון ${until} עבור ${coupon.max_players} משתתפים`}
        </p>
      </div>
    </div>
  );
}

// פס האזהרה בראש האזור האישי – כל עוד אין זכאות להפעלה (ואם הזכאות מקופון – פס חיובי במקומו)
export function LockBanner() {
  const { account, isAdmin, canStart, activeCoupon } = useAuth();
  const unlock = useUnlock();
  const { pathname, search } = useLocation();
  if (!account || isAdmin) return null;
  if (activeCoupon) return <CouponBanner coupon={activeCoupon} />;
  if (canStart) return null;
  // בלוח המנחה ובכניסה מפרסום יש הודעה מדויקת לאותו משחק (ומשחק חינם בכלל לא נעול). במשחק מורחב אין מה לשלם – המנהלת יצרה אותו
  if (/^\/(host|big|area)\//.test(pathname) || new URLSearchParams(search).has('ready')) return null;
  return (
    <div className="lock-banner" role="status">
      <div className="lock-banner-inner">
        <span className="lock-banner-icon" aria-hidden="true">🔒</span>
        <p>
          שים לב, הפעלת משחקים כרוכה בתשלום או בהזנת{' '}
          <button type="button" className="link-btn" onClick={() => unlock()}>קוד קופון</button>,
          לפרטים <Link to={CONTACT_ACTIVATE}>לחץ כאן</Link>.
        </p>
      </div>
    </div>
  );
}

function offerLine(o) {
  const p = o.product;
  return `${p.name} · ${PRODUCT_KIND[p.kind] || p.kind} · עד ${p.max_players} משתתפים`;
}

function UnlockDialog({ request, onClose }) {
  const { refresh } = useAuth();
  const toast = useToast();
  const [code, setCode] = useState('');
  const [result, setResult] = useState(null);   // { ok, message, offers }
  const [choice, setChoice] = useState(null);   // מזהה החבילה שנבחרה
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const open = Boolean(request);

  useEffect(() => {
    if (!open) return;
    setCode('');
    setResult(null);
    setChoice(null);
    setError('');
  }, [open]);

  const offers = result?.ok ? result.offers : [];
  const chosen = offers.find((o) => o.product.id === choice) || null;

  const check = async () => {
    setError('');
    setBusy(true);
    try {
      const r = await api('/api/billing/coupon', { method: 'POST', body: { coupon: code.trim() } });
      setResult(r);
      setChoice(r.ok && r.offers.length ? r.offers[0].product.id : null);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const redeem = async () => {
    if (!chosen) return;
    setError('');
    setBusy(true);
    try {
      const r = await api('/api/billing/checkout', { method: 'POST', body: { product_id: chosen.product.id, coupon: code.trim() } });
      if (r.url) { window.location.assign(r.url); return; }   // קופון חלקי – ממשיכים לתשלום
      toast('הקופון מומש – אפשר להפעיל משחקים');
      await refresh();
      const after = request.onUnlocked;
      onClose();
      after?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const ready = Boolean(chosen);
  return (
    <Modal
      open={open}
      title="🔒 פתיחת הלובי"
      onClose={onClose}
      onSubmit={() => (ready ? redeem() : check())}
      footer={<>
        {ready ? (
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {chosen.total === 0 ? 'מימוש הקופון והפעלה' : `למעבר לתשלום (${shekel(chosen.total)})`}
          </button>
        ) : (
          <button type="submit" className="btn btn-primary" disabled={busy || !code.trim()}>בדיקת הקוד</button>
        )}
        <button type="button" className="btn btn-ghost" onClick={onClose}>ביטול</button>
      </>}
    >
      <p className="unlock-lead">הפעלת משחקים כרוכה בתשלום או בהזנת קוד קופון.</p>
      {error && <div className="alert alert-error" role="alert">{error}</div>}

      <div className="field">
        <label htmlFor="unlock-coupon">קוד קופון</label>
        <input
          type="text" id="unlock-coupon" dir="ltr" autoComplete="off" autoFocus value={code}
          onChange={(e) => { setCode(e.target.value.toUpperCase()); setResult(null); setChoice(null); }}
        />
      </div>

      {result && !result.ok && <div className="alert alert-error" role="status">{result.message}</div>}
      {offers.length === 1 && (
        <div className="quote-box">
          <div className="alert alert-ok" role="status">{result.message}</div>
          <p className="unlock-offer-name">{offerLine(offers[0])}</p>
          <dl>
            <dt>מחיר</dt><dd>{shekel(offers[0].price)}</dd>
            {offers[0].discount > 0 && <><dt>הנחה</dt><dd>−{shekel(offers[0].discount)}</dd></>}
            <dt>לתשלום</dt><dd><b>{shekel(offers[0].total)}</b></dd>
          </dl>
        </div>
      )}
      {offers.length > 1 && (
        <fieldset className="unlock-offers">
          <legend>{result.message} – בחרו חבילה:</legend>
          {offers.map((o) => (
            <label key={o.product.id} className={`unlock-offer ${choice === o.product.id ? 'is-on' : ''}`}>
              <input type="radio" name="unlock-offer" checked={choice === o.product.id} onChange={() => setChoice(o.product.id)} />
              <span>{offerLine(o)}</span>
              <b>{o.total === 0 ? 'חינם' : shekel(o.total)}</b>
              {o.discount > 0 && o.total > 0 && <s className="muted">{shekel(o.price)}</s>}
            </label>
          ))}
        </fieldset>
      )}

      <div className="unlock-alt">
        <span>אין לכם קוד?</span>
        <Link className="btn btn-outline btn-sm" to="/account" onClick={onClose}>רכישת חבילה</Link>
        <Link className="btn btn-outline btn-sm" to={CONTACT_ACTIVATE} onClick={onClose}>שליחת פנייה לניהול המערכת</Link>
      </div>
    </Modal>
  );
}
