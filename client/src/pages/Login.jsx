import { Children, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { useAuth } from '../auth.jsx';
import { api } from '../api.js';
import { PASSWORD_MIN, PASSWORD_MAX, PASSWORD_SHORT_MSG, PASSWORD_HINT } from '../password.js';
import Logo7Boom from '../components/Logo7Boom.jsx';
import GoogleButton, { GOOGLE_ERRORS } from '../components/GoogleButton.jsx';
import SiteHeader, { ContactFab, useLanding } from './SiteHeader.jsx';
import { glue } from './landingContent.js';
import { PendingGame } from './Promo.jsx';

// דפי הכניסה: כניסה, הרשמה, שכחתי סיסמה ואיפוס סיסמה – באותה מסגרת עיצובית:
// התפריט העליון של האתר (כמו בדף הנחיתה), וכרטיס רחב – הטופס מימין ולוח המותג (אש וקרח) משמאל.
// בנוי כך שייכנס במסך בלי גלילה; בטלפון – עמודה אחת, בלי לוח המותג.
// הטקסטים נערכים בניהול ← דף הנחיתה: הכותרות, המשפטים, הכפתורים והקישורים – "כניסה, הרשמה ושחזור סיסמה"
// (האזור forms ב-shared/landing-content.json), והלוח – "כניסה והרשמה (הלוח בצד)" (האזור auth).
// שמות השדות, אישור התנאים והודעות השגיאה – קבועים כאן.
// צפייה מהעורך כשמחוברים: ?preview – הדף מוצג (בלי מעבר לאזור האישי), והטופס לא נשלח

// הטקסטים של הטופס. התוכן עוד בדרך (רק כשהגיעו לדף מתוך האתר ולא דרך הכתובת) – ריק, כדי שברירת המחדל לא תהבהב
function useTexts() {
  const { c, ready } = useLanding();
  return { t: (key, field) => (ready ? c.t(key, field) : ''), show: (key) => ready && c.show(key) };
}

// שורה בתחתית הטופס: "טקסט <קישור>"
function LinkLine({ text, link, to, state }) {
  return <span>{text} <Link to={to} state={state}>{link}</Link></span>;
}

// לוח המותג. התוכן עוד בדרך (רק כשהגיעו לדף מתוך האתר ולא דרך הכתובת) – הלוגו בלבד, בלי טקסט שיתחלף
function AuthSide({ c, ready }) {
  const tag = ready && c.show('auth.tag') ? c.t('auth.tag').trim() : '';
  const lines = ready ? c.items('auth', 'text').map((k) => c.t(k).trim()) : [];
  return (
    <aside className="ln-auth-side" aria-label="על 7-בום">
      <Logo7Boom animated="once" height={130} title="" />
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
  const footItems = Children.toArray(foot);   // שורה שהוסתרה בעורך (false) לא נספרת
  return (
    <div className="ln-root ln-auth" dir="rtl" lang="he">
      <a href="#main" className="ln-skip">דלג לתוכן</a>
      <SiteHeader />
      {ready && <ContactFab c={c} />}
      <main id="main" tabIndex={-1} className="ln-auth-main">
        <div className={`ln-auth-card${side ? '' : ' ln-auth-solo'}`}>
          <section className="ln-auth-form" aria-labelledby="auth-title">
            {preview && <p className="alert alert-info" role="note">תצוגה מקדימה – אתם מחוברים, ולכן הטופס לא נשלח</p>}
            <h1 id="auth-title" className="ln-auth-title">{title}</h1>
            {subtitle && <p className="ln-auth-sub">{subtitle}</p>}
            {children}
            {footItems.length > 0 && <div className="ln-auth-foot">{footItems}</div>}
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
  const { t, show } = useTexts();

  const preview = Boolean(account) && params.has('preview');   // צפייה מעורך דף הנחיתה
  if (ready && account && !preview) return <Navigate to={location.state?.from || '/games'} replace />;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (preview) return;
    setError('');
    setBusy(true);
    try {
      // בלי מייל – הכניסה הישנה בסיסמת המנהלת בלבד
      if (email.trim()) await login(email.trim(), password);
      else await login(password);
      navigate(location.state?.from || '/games', { replace: true });
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <AuthShell
      title={t('login.page', 'title')}
      preview={preview}
      subtitle={t('login.page', 'sub')}
      foot={[
        <Link key="forgot" to="/forgot">{t('login.forgot')}</Link>,
        show('login.signup') && <LinkLine key="signup" text={t('login.signup')} link={t('login.signup', 'link')} to="/signup" state={location.state} />,
        show('login.help') && <LinkLine key="help" text={t('login.help')} link={t('login.help', 'link')} to="/contact?topic=tech" />,
      ]}
    >
      {error && <div className={`alert ${error === GOOGLE_ERRORS.admin ? 'alert-info' : 'alert-error'}`} role="alert">{error}</div>}
      <PendingGame from={location.state?.from} />
      <GoogleButton next={location.state?.from || '/games'} />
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
        <button className="ln-btn ln-btn-primary ln-auth-btn" type="submit" disabled={busy || preview}>{t('login.page', 'button')}</button>
      </form>
    </AuthShell>
  );
}

export function Signup() {
  const { ready, account, signup } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();
  const next = location.state?.from || '/games';   // למשל מדף הנחיתה: בקשה לחבילה בהעברה
  const [f, setF] = useState({ name: '', email: '', phone: '', password: '', accept: false });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));
  const { t, show } = useTexts();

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
    <AuthShell
      preview={preview} title={t('signup.page', 'title')} subtitle={t('signup.page', 'sub')}
      foot={show('signup.login') && <LinkLine text={t('signup.login')} link={t('signup.login', 'link')} to="/login" state={location.state} />}
    >
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      <PendingGame from={next} />
      <GoogleButton signup next={next} />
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
        <button className="ln-btn ln-btn-primary ln-auth-btn" type="submit" disabled={busy || preview}>{t('signup.page', 'button')}</button>
      </form>
    </AuthShell>
  );
}

export function Forgot() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const { t } = useTexts();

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
    <AuthShell title={t('forgot.page', 'title')} subtitle={t('forgot.page', 'sub')} foot={<Link to="/login">{t('forgot.page', 'back')}</Link>}>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      {sent ? (
        <div className="alert alert-ok" role="status">{t('forgot.page', 'sent')}</div>
      ) : (
        <form className="ln-auth-fields" onSubmit={handleSubmit}>
          <div className="ln-field">
            <label htmlFor="fg-email">המייל שאיתו נרשמתם</label>
            <input type="email" id="fg-email" dir="ltr" autoComplete="email" required autoFocus
              value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <button className="ln-btn ln-btn-primary ln-auth-btn" type="submit" disabled={busy}>{t('forgot.page', 'button')}</button>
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
  const { t } = useTexts();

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
    <AuthShell title={t('reset.page', 'title')} subtitle={t('reset.page', 'sub')} foot={<Link to="/login">{t('reset.page', 'back')}</Link>}>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      {done ? (
        <div className="alert alert-ok" role="status">
          {t('reset.done')} <Link to="/login">{t('reset.done', 'link')}</Link>{glue(t('reset.done', 'after'))}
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
          <button className="ln-btn ln-btn-primary ln-auth-btn" type="submit" disabled={busy}>{t('reset.page', 'button')}</button>
        </form>
      )}
    </AuthShell>
  );
}
