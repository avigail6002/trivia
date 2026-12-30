import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useToast } from '../components/Toast.jsx';
import { useUnsaved } from '../components/useUnsaved.js';
import Loading from '../components/Loading.jsx';

// נוסח המיילים (מנהלת): הטקסטים של כל מייל שהמערכת שולחת, עם תצוגה מקדימה ושליחת דוגמה.
// העיצוב קבוע (בקוד); נשמרים רק הטקסטים ששונו מברירת המחדל – כמו בעריכת דף הנחיתה

export default function MailEditor() {
  const toast = useToast();
  const [templates, setTemplates] = useState(null);
  const [saved, setSaved] = useState({});   // { "template.field": טקסט } – מה ששמור בשרת
  const [draft, setDraft] = useState({});
  const [current, setCurrent] = useState('');
  const [preview, setPreview] = useState(null);
  const [configured, setConfigured] = useState(false);
  const [header, setHeader] = useState(null);   // ראש המייל: טקסט או לוגו (נשמר מיד, בלי כפתור השמירה)
  const [busy, setBusy] = useState('');

  const apply = (r) => {
    setTemplates(r.templates);
    setSaved(r.text || {});
    setDraft(r.text || {});
    if (r.header) setHeader(r.header);
    setCurrent((c) => c || r.templates[0].id);
  };
  useEffect(() => {
    api('/api/admin/mail/templates').then(apply).catch((e) => toast(e.message, 'error'));
    api('/api/admin/mail').then((st) => setConfigured(Boolean(st.configured))).catch(() => {});
  }, [toast]);

  // תצוגה מקדימה מהטיוטה – רגע אחרי שמפסיקים להקליד
  useEffect(() => {
    if (!current) return undefined;
    const timer = setTimeout(() => {
      api('/api/admin/mail/preview', { method: 'POST', body: { template: current, text: draft } })
        .then(setPreview).catch(() => setPreview(null));
    }, 350);
    return () => clearTimeout(timer);
  }, [current, draft, header]);

  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  useUnsaved(dirty);
  if (!templates) return <Loading />;
  const tpl = templates.find((t) => t.id === current) || templates[0];
  const changedIn = (id) => Object.keys(draft).filter((k) => k.startsWith(`${id}.`)).length;
  const changedCount = Object.keys(draft).length;

  const setField = (key, value, def) => setDraft((d) => {
    const next = { ...d };
    if (value === def) delete next[key]; else next[key] = value;
    return next;
  });

  const save = async (e) => {
    e?.preventDefault();
    setBusy('save');
    try {
      apply(await api('/api/admin/mail/templates', { method: 'PUT', body: { text: draft } }));
      toast('נוסח המיילים עודכן');
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setBusy('');
    }
  };

  const sendSample = async () => {
    setBusy('test');
    try {
      const r = await api('/api/admin/mail/test', { method: 'POST', body: { template: tpl.id, text: draft } });
      toast(`נשלחה דוגמה אל ${r.to}`);
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setBusy('');
    }
  };

  const vars = Object.entries(tpl.vars || {});

  return (
    <form onSubmit={save} className="landing-editor mail-editor">
      <div className="page-head">
        <div>
          <h1>נוסח המיילים</h1>
          <p className="subtitle">
            הטקסטים של המיילים שהמערכת שולחת. העיצוב קבוע; {changedCount ? `${changedCount} שינויים מברירת המחדל` : 'הכול בברירת המחדל'}
          </p>
        </div>
        <div className="actions">
          {changedCount > 0 && (
            <button type="button" className="btn btn-ghost" onClick={() => setDraft({})} title="כל המיילים חוזרים לנוסח המקורי (נשמר רק בלחיצה על שמירה)">
              ↺ הכול לברירת המחדל
            </button>
          )}
          {dirty && <button type="button" className="btn btn-ghost" onClick={() => setDraft(saved)}>ביטול השינויים</button>}
          <button type="submit" className="btn btn-primary" disabled={!dirty || busy === 'save'}>{busy === 'save' ? 'שומר…' : 'שמירה'}</button>
        </div>
      </div>

      {header && <HeaderCard header={header} onChange={setHeader} />}

      <nav className="le-toc card" aria-label="המיילים">
        {templates.map((t) => (
          <a key={t.id} href={`#${t.id}`} className={t.id === tpl.id ? 'is-current' : ''}
            onClick={(e) => { e.preventDefault(); setCurrent(t.id); }}>
            {t.title}{changedIn(t.id) ? ' •' : ''}
          </a>
        ))}
      </nav>

      <div className="me-layout">
        <section className="card le-section">
          <header className="le-section-head"><h2>{tpl.title}</h2></header>
          <p className="hint">נשלח אל: {tpl.to}. {tpl.when}.</p>
          {vars.length > 0 && (
            <p className="me-vars">
              פרטים שמתמלאים לבד: {vars.map(([k, label]) => <span key={k} className="chip" title={label}><code>{`{${k}}`}</code> {label}</span>)}
            </p>
          )}
          <div className="me-fields">
            {Object.entries(tpl.fields).map(([f, def]) => {
              const key = `${tpl.id}.${f}`;
              const id = `me-${tpl.id}-${f}`;
              const value = draft[key] ?? def.text;
              const changed = draft[key] !== undefined;
              const missing = (def.needs || []).filter((n) => !value.includes(`{${n}}`));
              const empty = def.required && !value.trim();
              const onChange = (e) => setField(key, e.target.value, def.text);
              return (
                <div key={f} className="le-field">
                  <label htmlFor={id}>
                    {def.label}{!def.required && <small> (אפשר להשאיר ריק)</small>}
                    {changed && (
                      <button type="button" className="link-btn le-reset" onClick={() => setField(key, def.text, def.text)}
                        title={`ברירת המחדל: ${def.text}`}>↺ ברירת מחדל</button>
                    )}
                  </label>
                  {def.multiline
                    ? <textarea id={id} rows={3} maxLength={3000} value={value} onChange={onChange} aria-invalid={empty || missing.length > 0} />
                    : <input type="text" id={id} maxLength={3000} value={value} onChange={onChange} aria-invalid={empty || missing.length > 0} />}
                  {empty && <span className="field-error">שדה חובה</span>}
                  {missing.length > 0 && <span className="field-error">חייב להופיע: {missing.map((n) => `{${n}}`).join(', ')}</span>}
                </div>
              );
            })}
          </div>
        </section>

        <section className="card me-preview">
          <header className="le-section-head">
            <h2>תצוגה מקדימה</h2>
            <button type="button" className="btn btn-ghost btn-sm" onClick={sendSample} disabled={!configured || busy === 'test'}
              title={configured ? 'שליחת המייל הזה (עם פרטים לדוגמה והטקסטים שבטופס) לכתובת שלך' : 'שליחת המיילים עוד לא הוגדרה'}>
              {busy === 'test' ? 'שולח…' : '✉ שליחת דוגמה אליי'}
            </button>
          </header>
          {preview ? (
            <>
              <p className="me-subject"><span>נושא:</span> {preview.subject}</p>
              <iframe title="תצוגה מקדימה של המייל" className="me-frame" srcDoc={preview.html} sandbox="" />
              <p className="hint">עם פרטים לדוגמה. במייל האמיתי הם מתמלאים לפי הלקוח והפנייה.</p>
            </>
          ) : <Loading />}
        </section>
      </div>

      {dirty && (
        <div className="le-savebar">
          <span>יש שינויים שלא נשמרו</span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDraft(saved)}>ביטול</button>
          <button type="submit" className="btn btn-primary btn-sm" disabled={busy === 'save'}>שמירה</button>
        </div>
      )}
    </form>
  );
}

// ראש כל המיילים: הטקסט "7-בום" (כמו היום) או תמונת לוגו שמעלים כאן. נשמר מיד
function HeaderCard({ header: h, onChange }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [size, setSize] = useState(h.size);
  useEffect(() => { setSize(h.size); }, [h.size]);

  const save = async (patch) => {
    setBusy(true);
    try {
      onChange(await api('/api/admin/mail/header', { method: 'PUT', body: patch }));
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };
  const upload = async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    const body = new FormData();
    body.append('logo', file);
    setBusy(true);
    try {
      onChange(await api('/api/admin/mail/logo', { method: 'POST', body }));
      toast('הלוגו הועלה ויופיע בכל המיילים');
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card me-header" aria-labelledby="me-h-title">
      <h2 id="me-h-title">ראש המייל</h2>
      <p className="hint">מה מופיע בפס העליון של כל המיילים. השינוי נשמר מיד וחל על כל המיילים.</p>
      <div className="me-header-row" role="radiogroup" aria-label="סוג ראש המייל">
        <label className={`me-choice ${h.mode === 'text' ? 'on' : ''}`}>
          <input type="radio" name="me-mode" checked={h.mode === 'text'} disabled={busy} onChange={() => save({ mode: 'text' })} />
          <span className={`me-sample me-bg-${h.bg}`}><b>7-בום</b></span>
          <span>טקסט</span>
        </label>
        <label className={`me-choice ${h.mode === 'image' ? 'on' : ''}`}>
          <input type="radio" name="me-mode" checked={h.mode === 'image'} disabled={busy || !h.file} onChange={() => save({ mode: 'image' })} />
          <span className={`me-sample me-bg-${h.bg}`}>
            {h.file ? <img src={`/brand-assets/${encodeURIComponent(h.file)}`} alt="הלוגו שהועלה" /> : <small>עוד לא הועלה לוגו</small>}
          </span>
          <span>תמונת לוגו</span>
        </label>
      </div>
      <div className="me-header-row">
        <label className="btn btn-outline btn-sm me-upload">
          {h.file ? 'החלפת תמונת הלוגו' : 'העלאת תמונת לוגו'}
          <input type="file" accept="image/png,image/jpeg,image/gif" onChange={upload} disabled={busy} hidden />
        </label>
        <small className="hint">PNG, JPG או GIF, עד 2MB. מומלץ PNG עם רקע שקוף, ברוחב 300–600 פיקסלים.</small>
      </div>
      <div className="me-header-row">
        <label className="field-inline">
          <span>רקע הפס</span>
          <select value={h.bg} disabled={busy} onChange={(e) => save({ bg: e.target.value })}>
            <option value="dark">כהה (כמו היום)</option>
            <option value="light">לבן</option>
          </select>
        </label>
        {h.mode === 'image' && (
          <label className="field-inline me-size">
            <span>גובה הלוגו: {size}px</span>
            <input type="range" min="24" max="120" step="2" value={size} disabled={busy}
              onChange={(e) => setSize(Number(e.target.value))}
              onPointerUp={() => size !== h.size && save({ size })} onKeyUp={() => size !== h.size && save({ size })} />
          </label>
        )}
      </div>
    </section>
  );
}
