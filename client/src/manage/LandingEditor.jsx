import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { api } from '../api.js';
import { useToast } from '../components/Toast.jsx';
import { SECTIONS, defaultShown, defaultText } from '../pages/landingContent.js';

// עריכת דף הנחיתה (מנהלת): לכל אזור ולכל משפט / שאלה / כותרת – האם להציג, ואת הטקסט עצמו.
// נשמרים רק השינויים מברירת המחדל, כך ששדה שלא נגעו בו מתעדכן אוטומטית כשברירת המחדל משתנה בגרסה חדשה

const EMPTY = { sections: {}, blocks: {}, text: {} };

export default function LandingEditor() {
  const toast = useToast();
  const [saved, setSaved] = useState(null);   // מה ששמור בשרת
  const [draft, setDraft] = useState(null);   // מה שבטופס
  const [trial, setTrial] = useState(0);
  const [busy, setBusy] = useState(false);

  const apply = (r) => {
    const v = { sections: r.sections || {}, blocks: r.blocks || {}, text: r.text || {} };
    setSaved(v);
    setDraft(v);
    setTrial(r.trial_players || 0);
  };
  useEffect(() => { api('/api/admin/landing').then(apply).catch((e) => toast(e.message, 'error')); }, [toast]);

  if (!draft) return <p className="subtitle">טוען…</p>;
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);

  // עדכון מפה (sections / blocks / text): ערך ששווה לברירת המחדל נמחק מהמפה
  const setIn = (map, key, value, def) => setDraft((d) => {
    const next = { ...d[map] };
    if (value === def) delete next[key]; else next[key] = value;
    return { ...d, [map]: next };
  });
  const sectionShown = (id) => draft.sections[id] !== false;
  const blockShown = (key) => draft.blocks[key] ?? defaultShown(key);
  const textOf = (key, field) => draft.text[`${key}.${field}`] ?? defaultText(key, field);

  const save = async (e) => {
    e?.preventDefault();
    setBusy(true);
    try {
      apply(await api('/api/admin/landing', { method: 'PUT', body: draft }));
      toast('דף הנחיתה עודכן');
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const changedCount = Object.keys(draft.text).length + Object.keys(draft.blocks).length + Object.keys(draft.sections).length;

  return (
    <form onSubmit={save} className="landing-editor">
      <div className="page-head">
        <div>
          <h1>דף הנחיתה</h1>
          <p className="subtitle">
            הטקסטים והאזורים של דף הבית. {changedCount ? `${changedCount} שינויים מברירת המחדל` : 'הכול בברירת המחדל'}
            {' · '}<code>{'{trial}'}</code> = מספר המשתתפים בניסיון ({trial || 'כבוי'})
          </p>
        </div>
        <div className="actions">
          <a className="btn btn-ghost" href="/?preview" target="_blank" rel="noreferrer">צפייה בדף ↗</a>
          {changedCount > 0 && (
            <button type="button" className="btn btn-ghost" onClick={() => setDraft(EMPTY)} title="כל הטקסטים וההצגה חוזרים לברירת המחדל (נשמר רק בלחיצה על שמירה)">
              ↺ הכול לברירת המחדל
            </button>
          )}
          {dirty && <button type="button" className="btn btn-ghost" onClick={() => setDraft(saved)}>ביטול השינויים</button>}
          <button type="submit" className="btn btn-primary" disabled={!dirty || busy}>{busy ? 'שומר…' : 'שמירה'}</button>
        </div>
      </div>

      <nav className="le-toc card" aria-label="אזורי הדף">
        {SECTIONS.map((s) => <a key={s.id} href={`#le-${s.id}`} className={sectionShown(s.id) ? '' : 'is-off'}>{s.title}</a>)}
      </nav>

      {SECTIONS.map((s) => {
        const on = sectionShown(s.id);
        return (
          <section key={s.id} id={`le-${s.id}`} className={`card le-section ${on ? '' : 'is-off'}`}>
            <header className="le-section-head">
              <h2>{s.title}</h2>
              {s.hideable !== false && (
                <label className="switch">
                  <input type="checkbox" checked={on} onChange={(e) => setIn('sections', s.id, e.target.checked ? undefined : false, undefined)} />
                  <span>{on ? 'מוצג' : 'מוסתר'}</span>
                </label>
              )}
            </header>
            {s.note && <p className="hint">{s.note}</p>}
            {s.id === 'pricing' && !trial && <div className="alert alert-info">ניסיון החינם כבוי, ולכן אזור המחירים לא מוצג כרגע בכל מקרה.</div>}

            {s.blocks.map((b) => {
              const shown = blockShown(b.key);
              return (
                <div key={b.key} className={`le-block ${shown ? '' : 'is-off'}`}>
                  <div className="le-block-head">
                    {b.hideable !== false ? (
                      <label className="check-line">
                        <input type="checkbox" checked={shown} onChange={(e) => setIn('blocks', b.key, e.target.checked, defaultShown(b.key))} />
                        <span>{b.label}</span>
                      </label>
                    ) : <b>{b.label}</b>}
                  </div>
                  <div className="le-fields">
                    {Object.entries(b.fields).map(([f, def]) => {
                      const id = `le-${b.key}-${f}`;
                      const value = textOf(b.key, f);
                      const changed = draft.text[`${b.key}.${f}`] !== undefined;
                      const onChange = (e) => setIn('text', `${b.key}.${f}`, e.target.value, def.text);
                      return (
                        <div key={f} className="le-field">
                          <label htmlFor={id}>
                            {def.label}
                            {changed && (
                              <button type="button" className="link-btn le-reset" onClick={() => setIn('text', `${b.key}.${f}`, def.text, def.text)}
                                title={def.text ? `ברירת המחדל: ${def.text}` : 'ברירת המחדל: ריק'}>↺ ברירת מחדל</button>
                            )}
                          </label>
                          {def.multiline
                            ? <textarea id={id} rows={3} maxLength={3000} value={value} disabled={!shown} onChange={onChange} />
                            : <input type="text" id={id} maxLength={3000} value={value} disabled={!shown} onChange={onChange} />}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </section>
        );
      })}

      {dirty && (
        <div className="le-savebar">
          <span>יש שינויים שלא נשמרו</span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDraft(saved)}>ביטול</button>
          <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>שמירה</button>
        </div>
      )}
      <p className="hint">ההגדרה אם יש ניסיון חינם (ובעקבותיה אזור המחירים) – ב<Link to="/admin/manage/products">מחירים וחבילות</Link>.</p>
    </form>
  );
}
