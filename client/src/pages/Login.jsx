import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { useAuth } from '../auth.jsx';
import { api } from '../api.js';
import { PASSWORD_MIN, PASSWORD_MAX, PASSWORD_SHORT_MSG, PASSWORD_HINT } from '../password.js';
import Logo7Boom from '../components/Logo7Boom.jsx';
import GoogleButton, { GOOGLE_ERRORS } from '../components/GoogleButton.jsx';
import SiteHeader, { useLanding } from './SiteHeader.jsx';

// דפי הכניסה: כניסה, הרשמה, שכחתי סיסמה ואיפוס סיסמה – באותה מסגרת עיצובית:
// התפריט העליון של האתר (כמו בדף הנחיתה), וכרטיס רחב – הטופס מימין ולוח המותג (אש וקרח) משמאל.
// בנוי כך שייכנס במסך בלי גלילה; בטלפון – עמודה אחת, בלי לוח המותג.
// הטקסטים שבלוח נערכים בניהול ← דף הנחיתה ← "כניסה והרשמה" (האזור auth ב-shared/landing-content.json).
// צפייה מהעורך כשמחוברים: ?preview – הדף מוצג (בלי מעבר לאזור האישי), והטופס לא נשלח

// לוח המותג. התוכן עוד בדרך (רק כשהגיעו לדף מתוך האתר ולא דרך הכתובת) – הלוגו בלבד, בלי טקסט שיתחלף
function AuthSide({ c, ready }) {
  const tag = ready && c.show('auth.tag') ? c.t('auth.tag').trim() : '';
  const lines = ready ? c.items('auth', 'text').map((k) => c.t(k).trim()) : [];
  return (
    <aside className="ln-auth-side" aria-label="על 7-בום">
      <Logo7Boom animated height={130} title="" />
      <div className="login-heat" aria-hidden><span /><span /><span /><span /><span /></div>
      {tag && <p className="ln-auth-tag">{tag}</p>}
      {lines.length > 0 && (
        <ul className="ln-auth-perks">
          {lines.map((t, i) => <li key={i}>{t}</li>)}
        </ul>
      )}
    </aside>
  );
}

function AuthShell({ title, subtitle, children, foot, preview = false }) {
  const { c, ready } = useLanding();
  const side = !ready || c.section('auth');
  return (
    <div className="ln-root ln-auth" dir="rtl" lang="he">
      <a href="#main" className="ln-skip">דלג לתוכן</a>
      <SiteHeader />
      <main id="main" tabIndex={-1} className="ln-auth-main">
        <div className={`ln-auth-card${side ? '' : ' ln-auth-solo'}`}>
          <section className="ln-auth-form" aria-labelledby="auth-title">
            {preview && <p className="alert alert-info" role="note">תצוגה מקדימה – אתם מחוברים, ולכן הטופס לא נשלח</p>}
            <h1 id="auth-title" className="ln-auth-title">{title}</h1>
            {subtitle && <p className="ln-auth-sub">{subtitle}</p>}
            {children}
            {foot && <div className="ln-auth-foot">{foot}</div>}
          </section>
          {side && <AuthSide c={c} ready={ready} />}
        </div>
      </main>
    </div>
  );
}

export default function Login() {
  const { ready, account, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  // חזרה מ-Google עם שגיאה: /login?google=...
  const [error, setError] = useState(() => (params.get('google') ? GOOGLE_ERRORS[params.get('google')] || GOOGLE_ERRORS.failed : ''));
  const [busy, setBusy] = useState(false);

  const preview = Boolean(account) && params.has('preview');   // צפייה מעורך דף הנחיתה
  if (ready && account && !preview) return <Navigate to={location.state?.from || '/admin'} replace />;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (preview) return;
    setError('');
    setBusy(true);
    try {
      // בלי מייל – הכניסה הישנה בסיסמת המנהלת בלבד
      if (email.trim()) await login(email.trim(), password);
      else await login(password);
      navigate(location.state?.from || '/admin', { replace: true });
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <AuthShell
      title="כניסה לחשבון"
      preview={preview}
      subtitle="ברוכים השבים! ממשיכים מאיפה שעצרתם"
      foot={<>
        <Link to="/forgot">שכחתי סיסמה</Link>
        <span>עדיין אין לכם חשבון? <Link to="/signup" state={location.state}>להרשמה</Link></span>
        <span>בעיה בכניסה? <Link to="/contact?topic=tech">צרו קשר</Link></span>
      </>}
    >
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      {/* <GoogleButton next={location.state?.from || '/admin'} /> */}
      <form className="ln-auth-fields" onSubmit={handleSubmit}>
        <div className="ln-field">
          <label htmlFor="email">מייל</label>
          <input type="email" id="email" dir="ltr" autoComplete="email" autoFocus
            value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div className="ln-field">
          <label htmlFor="password">סיסמה</label>
          <input type="password" id="password" autoComplete="current-password" required
            value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        <button className="ln-btn ln-btn-primary ln-auth-btn" type="submit" disabled={busy || preview}>כניסה</button>
      </form>
    </AuthShell>
  );
}

export function Signup() {
  const { ready, account, signup } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();
  const next = location.state?.from || '/admin';   // למשל מדף הנחיתה: בקשה לחבילה בהעברה
  const [f, setF] = useState({ name: '', email: '', phone: '', password: '', accept: false });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));

  const preview = Boolean(account) && params.has('preview');   // צפייה מעורך דף הנחיתה
  if (ready && account && !preview) return <Navigate to={next} replace />;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (preview) return;
    setError('');
    if (f.password.length < PASSWORD_MIN) { setError(PASSWORD_SHORT_MSG); return; }
    if (!f.accept) { setError('יש לאשר את תנאי השימוש ומדיניות הפרטיות'); return; }
    setBusy(true);
    try {
      await signup({ name: f.name.trim(), email: f.email.trim(), phone: f.phone.trim() || undefined, password: f.password, accept: true });
      navigate(next, { replace: true });
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <AuthShell preview={preview} title="הרשמה חינם" subtitle="נרשמים, ומשחק ניסיון כבר מחכה לכם" foot={<span>כבר רשומים? <Link to="/login" state={location.state}>כניסה</Link></span>}>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      {/* <GoogleButton signup /> */}
      <form className="ln-auth-fields" onSubmit={handleSubmit}>
        <div className="ln-field-row">
          <div className="ln-field">
            <label htmlFor="su-name">שם</label>
            <input type="text" id="su-name" autoComplete="name" required autoFocus value={f.name} onChange={set('name')} />
          </div>
          <div className="ln-field">
            <label htmlFor="su-email">מייל</label>
            <input type="email" id="su-email" dir="ltr" autoComplete="email" required value={f.email} onChange={set('email')} />
          </div>
        </div>
        <div className="ln-field-row ln-auth-pair">
          <div className="ln-field">
            <label htmlFor="su-phone">טלפון <small className="ln-opt">(לא חובה)</small></label>
            <input type="tel" id="su-phone" dir="ltr" autoComplete="tel" value={f.phone} onChange={set('phone')} />
          </div>
          <div className="ln-field">
            <label htmlFor="su-pass">סיסמה <small className="ln-opt">{PASSWORD_HINT}</small></label>
            <input type="password" id="su-pass" autoComplete="new-password" required minLength={PASSWORD_MIN} maxLength={PASSWORD_MAX} value={f.password} onChange={set('password')} />
          </div>
        </div>
        <label className="ln-auth-accept">
          <input type="checkbox" checked={f.accept} onChange={set('accept')} required />
          <span>קראתי ואני מסכים/ה ל<Link to="/terms" target="_blank">תנאי השימוש</Link> ול<Link to="/privacy" target="_blank">מדיניות הפרטיות</Link></span>
        </label>
        <button className="ln-btn ln-btn-primary ln-auth-btn" type="submit" disabled={busy || preview}>הרשמה</button>
      </form>
    </AuthShell>
  );
}

export function Forgot() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await api('/api/forgot', { method: 'POST', body: { email: email.trim() } });
      setSent(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell title="שחזור סיסמה" subtitle="נשלח לכם קישור לבחירת סיסמה חדשה" foot={<Link to="/login">חזרה לכניסה</Link>}>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      {sent ? (
        <div className="alert alert-ok" role="status">
          אם הכתובת רשומה אצלנו, נשלח אליה קישור לאיפוס הסיסמה. הקישור תקף לשעה.
        </div>
      ) : (
        <form className="ln-auth-fields" onSubmit={handleSubmit}>
          <div className="ln-field">
            <label htmlFor="fg-email">המייל שאיתו נרשמתם</label>
            <input type="email" id="fg-email" dir="ltr" autoComplete="email" required autoFocus
              value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <button className="ln-btn ln-btn-primary ln-auth-btn" type="submit" disabled={busy}>שליחת קישור איפוס</button>
        </form>
      )}
    </AuthShell>
  );
}

export function Reset() {
  const { token } = useParams();
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (password.length < PASSWORD_MIN) { setError(PASSWORD_SHORT_MSG); return; }
    if (password !== again) { setError('שתי הסיסמאות אינן זהות'); return; }
    setBusy(true);
    try {
      await api('/api/reset', { method: 'POST', body: { token, password } });
      setDone(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell title="בחירת סיסמה חדשה" foot={<Link to="/login">לכניסה</Link>}>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      {done ? (
        <div className="alert alert-ok" role="status">
          הסיסמה עודכנה. אפשר <Link to="/login">להיכנס</Link> עם הסיסמה החדשה.
        </div>
      ) : (
        <form className="ln-auth-fields" onSubmit={handleSubmit}>
          <div className="ln-field">
            <label htmlFor="rs-pass">סיסמה חדשה <small className="ln-opt">{PASSWORD_HINT}</small></label>
            <input type="password" id="rs-pass" autoComplete="new-password" required minLength={PASSWORD_MIN} maxLength={PASSWORD_MAX} autoFocus
              value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          <div className="ln-field">
            <label htmlFor="rs-again">אימות הסיסמה</label>
            <input type="password" id="rs-again" autoComplete="new-password" required
              value={again} onChange={(e) => setAgain(e.target.value)} />
          </div>
          <button className="ln-btn ln-btn-primary ln-auth-btn" type="submit" disabled={busy}>שמירת הסיסמה</button>
        </form>
      )}
    </AuthShell>
  );
}
