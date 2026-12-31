import { useCallback, useEffect, useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { FilePicker, TOPICS, fileDropHandlers, messagePayload } from '../components/TicketThread.jsx';
import { orgQuote, withOrgName } from './orgQuote.js';
import { glue } from './landingContent.js';

// "צור קשר" באתר הציבורי (‎/contact) – בלי להתחבר: שם ומייל (חובה), טלפון (רשות), תחום, הודעה וקבצים.
// ?topic=org (מהשורה "למוסדות – צרו קשר" בדף המחירים) בוחר מראש את התחום.
// הטקסטים של הדף נערכים בניהול ← דף הנחיתה ← "צור קשר": הכותרת, הפתיחה, הכפתורים, הטקסט האפור בתיבת ההודעה
// (לפי התחום – contact.hints), השורה "יש לכם חשבון" וההודעה אחרי השליחה. שמות השדות והתחומים – קבועים.
// ההגנות על הטופס ועל הקבצים – בשרת (routes/contact.js).
// מי שמחובר/ת עובר/ת לטופס הפנייה שבאזור האישי (שם נשמרת כל ההתכתבות), חוץ מצפייה מהעורך (?preview)

// subject, body: null – עוד לא נגעו בשדה: בנושא "מוסדות וקבוצות" מחכה בו נוסח מוכן (orgQuote.js). כותרת יש רק בנושא הזה
const EMPTY = { name: '', email: '', phone: '', subject: null, body: null, website: '' };

// "{email}" בטקסט אחרי השליחה → המייל, בכיוון שמאל-לימין
function withEmail(text, email) {
  return String(text).split('{email}').flatMap((part, i) => (i ? [<bdi key={i} dir="ltr">{email}</bdi>, part] : [part]));
}

// embed – בתוך דף המוסדות: הנושא קבוע, הכותרת משלו, ומי שמחובר/ת מקבל/ת כפתור לטופס שבאזור האישי
export default function PublicContact({ c, embed = false }) {
  const { account, ready } = useAuth() || {};
  const [params] = useSearchParams();
  const preview = params.has('preview');
  const [cfg, setCfg] = useState(null);   // { token, topics, max_files, max_size }
  const [loadError, setLoadError] = useState('');
  const [topic, setTopic] = useState(embed ? 'org' : params.get('topic') || 'general');
  const [form, setForm] = useState(EMPTY);
  const [files, setFiles] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [sentTo, setSentTo] = useState('');

  // טוקן חדש לטופס (נדרש לכל שליחה). at – מתי התקבל: השרת דוחה שליחה פחות מ-3 שניות אחריו (נגד רובוטים)
  const load = useCallback(() => api('/api/public/contact')
    .then((d) => { setCfg({ ...d, at: Date.now() }); setLoadError(''); })
    .catch(() => setLoadError('הטופס לא נטען. בדקו את החיבור לאינטרנט ורעננו את הדף')), []);
  useEffect(() => { load(); }, [load]);

  const topics = cfg?.topics || [];
  const current = topics.some((t) => t.id === topic) ? topic : 'general';

  // מחובר/ת – לטופס שבאזור האישי, עם התחום מהכתובת (?topic=org). נבדק מול רשימת התחומים הקבועה ולא מול הטופס הציבורי,
  // שעוד לא נטען ברגע ההפניה (אחרת התחום תמיד היה נופל ל"שאלה כללית")
  const wanted = params.get('topic') || '';
  const accountTopic = Object.hasOwn(TOPICS, wanted) ? wanted : 'general';
  if (ready && account && !preview && !embed) {
    return <Navigate to={`/tickets/new?topic=${encodeURIComponent(accountTopic)}`} replace />;
  }

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const limits = { maxFiles: cfg?.max_files || 3, maxSize: cfg?.max_size || 5 * 1024 * 1024 };
  const changeFiles = (v) => { setFiles(v); setError(''); };

  const quote = current === 'org' ? orgQuote(c) : null;
  const subject = quote ? form.subject ?? quote.subject : '';
  const body = form.body ?? quote?.body ?? '';
  const hint = quote?.hint;

  const submit = async (e) => {
    e.preventDefault();
    if (busy || !cfg) return;
    if (quote && body.trim() === quote.body.trim()) { setError(hint || 'נא להשלים את הפרטים בהודעה'); return; }
    setError('');
    setBusy(true);
    try {
      // מילוי מהיר מאוד (השלמה אוטומטית) – מחכים בשקט את מה שחסר עד 3 השניות, במקום הודעת "מהר מדי"
      const wait = cfg.at + 3300 - Date.now();
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      await api('/api/public/contact', { method: 'POST', body: messagePayload({ ...form, subject: quote && form.subject === null ? withOrgName(subject, body) : subject, body, topic: current, token: cfg.token }, files) });
      setSentTo(form.email.trim());
      setForm(EMPTY);
      setFiles([]);
      if (embed) document.getElementById('quote')?.scrollIntoView({ behavior: 'smooth' }); else window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setError(err.message);
      // הטוקן פג / כבר שימש – טוקן חדש, ואפשר ללחוץ שוב
      if (err.data?.code === 'token') load();
    } finally {
      setBusy(false);
    }
  };

  const again = () => { setSentTo(''); load(); };

  return (
    <section className={`ln-section ln-contact ${embed ? 'ln-section-alt' : ''}`} id={embed ? 'quote' : 'contact'} aria-labelledby="contact-title">
      <div className="ln-wrap ln-contact-in">
        {embed ? <h2 id="contact-title" className="ln-h2">{c.t('institutions.form', 'title')}</h2> : <h1 id="contact-title" className="ln-h2 ln-page-title">{c.t('contact.title')}</h1>}
        {!sentTo && (embed ? <p className="ln-lead">{c.t('institutions.form', 'text')}</p> : c.show('contact.lead') && <p className="ln-lead">{c.t('contact.lead')}</p>)}

        {embed && account ? (
          <div className="ln-cta"><Link to="/tickets/new?topic=org" className="ln-btn ln-btn-primary ln-btn-lg">{c.t('institutions.cta')}</Link></div>
        ) : sentTo ? (
          <div className="ln-contact-card ln-contact-done" role="status">
            <span className="ln-contact-done-icon" aria-hidden="true">✓</span>
            <h2>{c.t('contact.done', 'title')}</h2>
            <p>{withEmail(c.t('contact.done', 'text'), sentTo)}</p>
            <div className="ln-cta">
              <Link to="/" className="ln-btn ln-btn-primary">{c.t('contact.done', 'home')}</Link>
              <button type="button" className="ln-btn ln-btn-ghost" onClick={again}>{c.t('contact.done', 'again')}</button>
            </div>
          </div>
        ) : (
          <form className="ln-contact-card ln-contact-form" onSubmit={submit} {...fileDropHandlers(files, changeFiles, setError, limits)}>
            {loadError && <div className="alert alert-error" role="alert">{loadError}</div>}
            {error && <div className="alert alert-error" role="alert">{error}</div>}

            {!embed && (
              <div className="ln-field">
                <label htmlFor="cf-topic">נושא הפנייה</label>
                <select id="cf-topic" value={current} onChange={(e) => setTopic(e.target.value)} disabled={!topics.length}>
                  {topics.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                </select>
              </div>
            )}
            <div className="ln-field-row">
              <div className="ln-field">
                <label htmlFor="cf-name">שם <span className="ln-req" aria-hidden="true">*</span></label>
                <input id="cf-name" type="text" required maxLength={80} autoComplete="name" value={form.name} onChange={set('name')} />
              </div>
              <div className="ln-field">
                <label htmlFor="cf-email">מייל <span className="ln-req" aria-hidden="true">*</span></label>
                <input id="cf-email" type="email" dir="ltr" required maxLength={200} autoComplete="email" value={form.email} onChange={set('email')} />
              </div>
            </div>
            <div className="ln-field">
              <label htmlFor="cf-phone">טלפון <span className="ln-opt">(רשות)</span></label>
              <input id="cf-phone" type="tel" dir="ltr" maxLength={30} autoComplete="tel" value={form.phone} onChange={set('phone')} />
            </div>
            {quote && (
              <div className="ln-field">
                <label htmlFor="cf-subject">כותרת הפנייה</label>
                <input id="cf-subject" type="text" maxLength={150} value={subject} onChange={set('subject')} />
              </div>
            )}
            <div className="ln-field">
              <label htmlFor="cf-body">ההודעה <span className="ln-req" aria-hidden="true">*</span></label>
              {hint && <p className="ln-field-hint" id="cf-hint">{hint}</p>}
              <textarea id="cf-body" aria-describedby={hint ? 'cf-hint' : undefined} rows={6} required maxLength={5000} value={body} onChange={set('body')} placeholder={c.t('contact.hints', current)} />
            </div>
            <div className="ln-field">
              <FilePicker value={files} onChange={changeFiles} onError={setError} label={c.t('contact.form', 'files')} {...limits} note={`עד ${limits.maxFiles} תמונות או קובצי PDF, עד ${Math.round(limits.maxSize / 1024 / 1024)}MB לקובץ`} />
            </div>
            {/* מלכודת לרובוטים: שדה שאדם לא רואה ולא מגיע אליו במקלדת. מולא – הפנייה לא נשמרת */}
            <div className="ln-hp" aria-hidden="true">
              <label htmlFor="cf-website">אתר אינטרנט</label>
              <input id="cf-website" name="website" type="text" tabIndex={-1} autoComplete="off" value={form.website} onChange={set('website')} />
            </div>

            <p className="ln-req-note"><span className="ln-req" aria-hidden="true">*</span> שדה חובה</p>
            <button type="submit" className="ln-btn ln-btn-soft" disabled={busy || !cfg}>{busy ? 'שולח…' : c.t('contact.form', 'send')}</button>
            {c.show('contact.account') && (
              <p className="ln-hint ln-contact-privacy">
                {c.t('contact.account')} <Link to="/login" state={{ from: `/tickets/new?topic=${current}` }}>{c.t('contact.account', 'link')}</Link>
                {glue(c.t('contact.account', 'after'))}
              </p>
            )}
          </form>
        )}
      </div>
    </section>
  );
}
