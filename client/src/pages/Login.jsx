import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { useAuth } from '../auth.jsx';
import { api } from '../api.js';
import { PASSWORD_MIN, PASSWORD_MAX, PASSWORD_SHORT_MSG, PASSWORD_HINT } from '../password.js';
import Logo7Boom from '../components/Logo7Boom.jsx';
import GoogleButton, { GOOGLE_ERRORS } from '../components/GoogleButton.jsx';

// דפי הכניסה: כניסה, הרשמה, שכחתי סיסמה ואיפוס סיסמה – באותה מסגרת עיצובית

function AuthShell({ subtitle, children, foot }) {
  return (
    <div className="login-page">
      <div className="login-card auth-card">
        <h1 className="login-logo"><Link to="/" aria-label="7-בום – דף הבית"><Logo7Boom animated height={100} /></Link></h1>
        <div className="login-heat" aria-hidden><span /><span /><span /><span /><span /></div>
        <p className="subtitle">{subtitle}</p>
        {children}
        {foot && <div className="auth-foot">{foot}</div>}
      </div>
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

  if (ready && account) return <Navigate to={location.state?.from || '/admin'} replace />;

  const handleSubmit = async (e) => {
    e.preventDefault();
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
      subtitle="כניסה לחשבון"
      foot={<>
        <Link to="/forgot">שכחתי סיסמה</Link>
        <span>עדיין אין לכם חשבון? <Link to="/signup" state={location.state}>להרשמה</Link></span>
      </>}
    >
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      {/* <GoogleButton next={location.state?.from || '/admin'} /> */}
      <form onSubmit={handleSubmit}>
        <div className="field">
          <label htmlFor="email">מייל</label>
          <input type="email" id="email" dir="ltr" autoComplete="email" autoFocus
            value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="password">סיסמה</label>
          <input type="password" id="password" autoComplete="current-password" required
            value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        <button className="btn btn-primary" type="submit" disabled={busy}>כניסה</button>
      </form>
    </AuthShell>
  );
}

export function Signup() {
  const { ready, account, signup } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const next = location.state?.from || '/admin';   // למשל מדף הנחיתה: בקשה לחבילה בהעברה
  const [f, setF] = useState({ name: '', email: '', phone: '', password: '', accept: false });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));

  if (ready && account) return <Navigate to={next} replace />;

  const handleSubmit = async (e) => {
    e.preventDefault();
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
    <AuthShell subtitle="הרשמה חינם – משחק ניסיון מוכן מיד" foot={<span>כבר רשומים? <Link to="/login" state={location.state}>כניסה</Link></span>}>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      {/* <GoogleButton signup /> */}
      <form onSubmit={handleSubmit}>
        <div className="field">
          <label htmlFor="su-name">שם</label>
          <input type="text" id="su-name" autoComplete="name" required autoFocus value={f.name} onChange={set('name')} />
        </div>
        <div className="field">
          <label htmlFor="su-email">מייל</label>
          <input type="email" id="su-email" dir="ltr" autoComplete="email" required value={f.email} onChange={set('email')} />
        </div>
        <div className="field">
          <label htmlFor="su-phone">טלפון <small className="muted">(לא חובה)</small></label>
          <input type="tel" id="su-phone" dir="ltr" autoComplete="tel" value={f.phone} onChange={set('phone')} />
        </div>
        <div className="field">
          <label htmlFor="su-pass">סיסמה <small className="muted">{PASSWORD_HINT}</small></label>
          <input type="password" id="su-pass" autoComplete="new-password" required minLength={PASSWORD_MIN} maxLength={PASSWORD_MAX} value={f.password} onChange={set('password')} />
        </div>
        <label className="check-line auth-accept">
          <input type="checkbox" checked={f.accept} onChange={set('accept')} required />
          <span>קראתי ואני מסכים/ה ל<Link to="/terms" target="_blank">תנאי השימוש</Link> ול<Link to="/privacy" target="_blank">מדיניות הפרטיות</Link></span>
        </label>
        <button className="btn btn-primary" type="submit" disabled={busy}>הרשמה</button>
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
    <AuthShell subtitle="שחזור סיסמה" foot={<Link to="/login">חזרה לכניסה</Link>}>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      {sent ? (
        <div className="alert alert-ok" role="status">
          אם הכתובת רשומה אצלנו, נשלח אליה קישור לאיפוס הסיסמה. הקישור תקף לשעה.
        </div>
      ) : (
        <form onSubmit={handleSubmit}>
          <div className="field">
            <label htmlFor="fg-email">המייל שאיתו נרשמתם</label>
            <input type="email" id="fg-email" dir="ltr" autoComplete="email" required autoFocus
              value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <button className="btn btn-primary" type="submit" disabled={busy}>שליחת קישור איפוס</button>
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
    <AuthShell subtitle="בחירת סיסמה חדשה" foot={<Link to="/login">לכניסה</Link>}>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      {done ? (
        <div className="alert alert-ok" role="status">
          הסיסמה עודכנה. אפשר <Link to="/login">להיכנס</Link> עם הסיסמה החדשה.
        </div>
      ) : (
        <form onSubmit={handleSubmit}>
          <div className="field">
            <label htmlFor="rs-pass">סיסמה חדשה <small className="muted">{PASSWORD_HINT}</small></label>
            <input type="password" id="rs-pass" autoComplete="new-password" required minLength={PASSWORD_MIN} maxLength={PASSWORD_MAX} autoFocus
              value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="rs-again">אימות הסיסמה</label>
            <input type="password" id="rs-again" autoComplete="new-password" required
              value={again} onChange={(e) => setAgain(e.target.value)} />
          </div>
          <button className="btn btn-primary" type="submit" disabled={busy}>שמירת הסיסמה</button>
        </form>
      )}
    </AuthShell>
  );
}
