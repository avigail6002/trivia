import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useToast } from '../components/Toast.jsx';
import { useUnsaved } from '../components/useUnsaved.js';
import { fmtDate } from '../components/format.js';
import Loading from '../components/Loading.jsx';

// עריכת המסמכים המשפטיים (תנאי שימוש, פרטיות, נגישות): פרטי העסק שמשתלבים בכל המסמכים,
// ולכל מסמך – כותרת, פתיחה וסעיפים (כותרת + פסקאות, פסקה בכל שורה). תאריך העדכון נקבע אוטומטית בשמירה

const PATHS = { terms: '/terms', privacy: '/privacy', accessibility: '/accessibility' };

// מבנה השרת (p = מערך) ↔ מבנה הטופס (p = טקסט עם שורה לכל פסקה)
const toForm = (d) => ({ title: d.title, intro: d.intro, sections: d.sections.map((s) => ({ h: s.h, p: s.p.join('\n') })) });
const toServer = (d) => ({ ...d, sections: d.sections.map((s) => ({ h: s.h, p: s.p.split('\n').map((t) => t.trim()).filter(Boolean) })) });

function fromResponse(r) {
  return {
    draft: r.draft,
    vars: { ...r.vars },
    docs: Object.fromEntries(r.order.map((id) => [id, toForm(r.docs[id])])),
  };
}

export default function LegalEditor() {
  const toast = useToast();
  const [meta, setMeta] = useState(null);   // תשובת השרת (ברירות מחדל, תאריכים)
  const [saved, setSaved] = useState(null);
  const [form, setForm] = useState(null);
  const [tab, setTab] = useState('terms');
  const [busy, setBusy] = useState(false);

  const apply = (r) => { setMeta(r); const f = fromResponse(r); setSaved(f); setForm(f); };
  useEffect(() => { api('/api/admin/legal').then(apply).catch((e) => toast(e.message, 'error')); }, [toast]);

  const dirty = JSON.stringify(form) !== JSON.stringify(saved);
  useUnsaved(dirty);
  if (!form) return <Loading />;
  const doc = form.docs[tab];
  const info = meta.docs[tab];
  const isDefault = JSON.stringify(doc) === JSON.stringify(toForm(meta.defaults[tab]));

  const setDoc = (fn) => setForm((f) => ({ ...f, docs: { ...f.docs, [tab]: fn(f.docs[tab]) } }));
  const setSection = (i, patch) => setDoc((d) => ({ ...d, sections: d.sections.map((s, k) => (k === i ? { ...s, ...patch } : s)) }));
  const moveSection = (i, dir) => setDoc((d) => {
    const s = [...d.sections];
    const j = i + dir;
    if (j < 0 || j >= s.length) return d;
    [s[i], s[j]] = [s[j], s[i]];
    return { ...d, sections: s };
  });
  const removeSection = (i) => {
    if (!window.confirm(`למחוק את הסעיף "${doc.sections[i].h || 'ללא כותרת'}"?`)) return;
    setDoc((d) => ({ ...d, sections: d.sections.filter((_, k) => k !== i) }));
  };
  const addSection = () => setDoc((d) => ({ ...d, sections: [...d.sections, { h: '', p: '' }] }));

  const save = async (e) => {
    e?.preventDefault();
    if (doc.sections.some((s) => !s.h.trim() && s.p.trim())) { toast('לכל סעיף צריכה להיות כותרת', 'error'); return; }
    setBusy(true);
    try {
      const docs = Object.fromEntries(Object.entries(form.docs).map(([id, d]) => [id, toServer(d)]));
      apply(await api('/api/admin/legal', { method: 'PUT', body: { draft: form.draft, vars: form.vars, docs } }));
      toast('המסמכים עודכנו');
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={save} className="landing-editor legal-editor">
      <div className="page-head">
        <div>
          <h1>מסמכים משפטיים</h1>
          <p className="subtitle">תנאי שימוש, מדיניות פרטיות והצהרת נגישות – כפי שמופיעים בתחתית האתר. תאריך "עדכון אחרון" מתעדכן לבד בשמירה.</p>
        </div>
        <div className="actions">
          <a className="btn btn-ghost" href={PATHS[tab]} target="_blank" rel="noreferrer">צפייה בדף ↗</a>
          {dirty && <button type="button" className="btn btn-ghost" onClick={() => setForm(saved)}>ביטול השינויים</button>}
          <button type="submit" className="btn btn-primary" disabled={!dirty || busy}>{busy ? 'שומר…' : 'שמירה'}</button>
        </div>
      </div>

      <section className="card le-section">
        <header className="le-section-head">
          <h2>פרטי העסק</h2>
          <label className="switch" title="מציג פס 'טיוטה – יש לבדוק עם עורך דין' בראש כל מסמך">
            <input type="checkbox" checked={form.draft} onChange={(e) => setForm((f) => ({ ...f, draft: e.target.checked }))} />
            <span>{form.draft ? 'מסומן כטיוטה' : 'פורסם (בלי סימון טיוטה)'}</span>
          </label>
        </header>
        <p className="hint">הערכים משתלבים בכל המסמכים במקום <code>{'{operator}'}</code>, <code>{'{email}'}</code>, <code>{'{phone}'}</code>, <code>{'{city}'}</code>. <code>{'{updated}'}</code> = תאריך העדכון של המסמך.</p>
        <div className="le-fields">
          {Object.entries(meta.var_defs).map(([k, def]) => (
            <div key={k} className="le-field">
              <label htmlFor={`lg-var-${k}`}>{def.label} <code>{`{${k}}`}</code></label>
              <input id={`lg-var-${k}`} type="text" maxLength={300} value={form.vars[k] ?? ''}
                onChange={(e) => setForm((f) => ({ ...f, vars: { ...f.vars, [k]: e.target.value } }))} />
            </div>
          ))}
        </div>
        {Object.values(form.vars).some((v) => /^\[.*\]$/.test(v.trim())) && (
          <div className="alert alert-info">יש עדיין שדות במבנה [ממתין למילוי] – הם יופיעו כך באתר.</div>
        )}
      </section>

      <div className="seg lg-tabs" data-panes="" role="tablist" aria-label="מסמך">
        {meta.order.map((id) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>
            {form.docs[id].title || id}{meta.docs[id].custom ? ' •' : ''}
          </button>
        ))}
      </div>

      <section className="card le-section" role="tabpanel">
        <header className="le-section-head">
          <h2>{doc.title}</h2>
          <span className="hint">
            {info.updated ? `עודכן ${fmtDate(info.updated)}` : 'טרם עודכן'} · {isDefault ? 'נוסח ברירת המחדל' : 'נוסח מותאם'}
            {!isDefault && (
              <> · <button type="button" className="link-btn" onClick={() => {
                if (window.confirm('להחזיר את המסמך הזה לנוסח ברירת המחדל? (יישמר רק בלחיצה על שמירה)')) setDoc(() => toForm(meta.defaults[tab]));
              }}>↺ חזרה לברירת המחדל</button></>
            )}
          </span>
        </header>
        <div className="le-fields">
          <div className="le-field">
            <label htmlFor="lg-title">כותרת</label>
            <input id="lg-title" type="text" maxLength={120} value={doc.title} onChange={(e) => setDoc((d) => ({ ...d, title: e.target.value }))} required />
          </div>
        </div>
        <div className="le-field">
          <label htmlFor="lg-intro">פתיחה</label>
          <textarea id="lg-intro" rows={3} maxLength={3000} value={doc.intro} onChange={(e) => setDoc((d) => ({ ...d, intro: e.target.value }))} />
        </div>

        <ol className="lg-sections">
          {doc.sections.map((s, i) => (
            <li key={i} className="lg-section">
              <div className="lg-section-head">
                <span className="lg-num">{i + 1}.</span>
                <input type="text" aria-label={`כותרת סעיף ${i + 1}`} placeholder="כותרת הסעיף" maxLength={200} value={s.h}
                  onChange={(e) => setSection(i, { h: e.target.value })} />
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => moveSection(i, -1)} disabled={i === 0} aria-label="הזזה למעלה">↑</button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => moveSection(i, 1)} disabled={i === doc.sections.length - 1} aria-label="הזזה למטה">↓</button>
                <button type="button" className="btn btn-danger btn-sm" onClick={() => removeSection(i)} aria-label="מחיקת הסעיף">✕</button>
              </div>
              <textarea aria-label={`פסקאות סעיף ${i + 1}`} rows={Math.min(10, Math.max(2, s.p.split('\n').length + 1))} value={s.p}
                onChange={(e) => setSection(i, { p: e.target.value })} />
              <p className="hint">{s.p.split('\n').filter((t) => t.trim()).length > 2 ? 'יוצג כרשימה (נקודה לכל שורה)' : 'כל שורה – פסקה'}</p>
            </li>
          ))}
        </ol>
        <button type="button" className="btn btn-ghost" onClick={addSection}>+ סעיף חדש</button>
      </section>

      {dirty && (
        <div className="le-savebar">
          <span>יש שינויים שלא נשמרו</span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setForm(saved)}>ביטול</button>
          <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>שמירה</button>
        </div>
      )}
    </form>
  );
}
