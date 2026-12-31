import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { api } from '../api.js';
import { useToast } from '../components/Toast.jsx';
import { useUnsaved } from '../components/useUnsaved.js';
import { SECTIONS, TONES, defaultSectionShown, defaultShown, defaultText, defaultTone, toneInfo } from '../pages/landingContent.js';
import Loading from '../components/Loading.jsx';
import { OrgSlide } from '../pages/Promo.jsx';

// עריכת דף הנחיתה (מנהלת): לכל אזור ולכל משפט / שאלה / כותרת – האם להציג, ואת הטקסט עצמו.
// נשמרים רק השינויים מברירת המחדל, כך ששדה שלא נגעו בו מתעדכן אוטומטית כשברירת המחדל משתנה בגרסה חדשה.
// כרטיסים עם צבע (למשל "למה 7-בום") – הצבע מוצג ליד הכרטיס ואפשר להחליף אותו מתוך הפלטה (חם → קר).
// האתר מפוצל לדפים: ליד כל אזור כתוב איפה הוא מוצג (דף הבית / דף נפרד עם קישור / בסוף כל הדפים).
// שדה עם limit (הכותרת והתיאור לגוגל) – מונה תווים, שמסמן כשעוברים את מה שגוגל מציג (לא חוסם)

const EMPTY = { sections: {}, blocks: {}, text: {}, tones: {} };

// דוגמית צבע קטנה + שם הצבע
function ToneSwatch({ tone }) {
  const info = toneInfo(tone);
  if (!info) return null;
  return (
    <span className="le-tone">
      <span className="le-tone-dot" style={{ background: info.color }} aria-hidden="true" />
      {info.label}
    </span>
  );
}

// איפה האזור מוצג באתר
function SectionWhere({ s }) {
  if (s.page) return <a className="le-where" href={`${s.page}?preview`} target="_blank" rel="noreferrer">דף נפרד: {s.page} ↗</a>;
  if (s.on === '/') return <span className="le-where">בדף הבית</span>;
  if (s.on === 'side') return <span className="le-where">בצד שמאל של הדפים</span>;
  if (s.on === '*') return <span className="le-where">בסוף כל הדפים</span>;
  if (s.on === 'auth') return <a className="le-where" href={`${s.preview || '/signup'}?preview`} target="_blank" rel="noreferrer">בדפי הכניסה וההרשמה ↗</a>;
  if (s.on === 'soon') return <span className="le-where">רק כשהאתר במצב "בקרוב"</span>;
  return null;
}

export default function LandingEditor() {
  const toast = useToast();
  const [saved, setSaved] = useState(null);   // מה ששמור בשרת
  const [draft, setDraft] = useState(null);   // מה שבטופס
  const [trial, setTrial] = useState(0);
  const [busy, setBusy] = useState(false);

  const apply = (r) => {
    const v = { sections: r.sections || {}, blocks: r.blocks || {}, text: r.text || {}, tones: r.tones || {} };
    setSaved(v);
    setDraft(v);
    setTrial(r.trial_players || 0);
  };
  useEffect(() => { api('/api/admin/landing').then(apply).catch((e) => toast(e.message, 'error')); }, [toast]);

  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  useUnsaved(dirty);
  if (!draft) return <Loading />;

  // עדכון מפה (sections / blocks / text): ערך ששווה לברירת המחדל נמחק מהמפה
  const setIn = (map, key, value, def) => setDraft((d) => {
    const next = { ...d[map] };
    if (value === def) delete next[key]; else next[key] = value;
    return { ...d, [map]: next };
  });
  const sectionShown = (id) => draft.sections[id] ?? defaultSectionShown(id);
  const toneOf = (key) => draft.tones[key] ?? defaultTone(key);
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

  const changedCount = Object.keys(draft.text).length + Object.keys(draft.blocks).length + Object.keys(draft.sections).length
    + Object.keys(draft.tones).length;

  return (
    <form onSubmit={save} className="landing-editor">
      <div className="page-head">
        <div>
          <h1>דפי האתר</h1>
          <p className="subtitle">
            הטקסטים והאזורים של דף הבית, של הדפים הנפרדים (איך זה עובד, השאלות המיוחדות, מחירים, שאלות נפוצות, צור קשר),
            של התפריט והתחתית, של דפי הכניסה וההרשמה ושל דף "בקרוב". {changedCount ? `${changedCount} שינויים מברירת המחדל` : 'הכול בברירת המחדל'}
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
              <h2>{s.title} <SectionWhere s={s} /></h2>
              {s.hideable !== false && (
                <label className="switch">
                  <input type="checkbox" checked={on} onChange={(e) => setIn('sections', s.id, e.target.checked, defaultSectionShown(s.id))} />
                  <span>{s.toggleLabel ? <><b>{s.toggleLabel}</b> ({on ? 'מוצג' : 'מוסתר'})</> : (on ? 'מוצג' : 'מוסתר')}</span>
                </label>
              )}
            </header>
            {s.note && <p className="hint">{s.note}</p>}
            {s.id === 'pricing' && on && !trial && <div className="alert alert-info">ניסיון החינם כבוי – החבילות יוצגו, אבל בלי כרטיס הניסיון החינמי.</div>}
            {s.blocks.some((b) => b.tone) && (() => {
              const toned = s.blocks.filter((b) => b.tone);
              const n = toned.filter((b) => blockShown(b.key)).length;
              return (
                <div className="le-tones">
                  <p className="hint">הכרטיסים לפי הצבע שלהם – סמנו אילו להציג ({n} מוצגים). הפריסה מתאזנת לבד: 6 → 3+3, 4 → ארבעה בשורה, 3 → שורה אחת.</p>
                  <div className="le-tones-row">
                    {toned.map((b) => (
                      <label key={b.key} className={`le-tone-chip ${blockShown(b.key) ? '' : 'is-off'}`} style={{ '--tone': toneInfo(toneOf(b.key))?.color }}>
                        <input type="checkbox" checked={blockShown(b.key)} onChange={(e) => setIn('blocks', b.key, e.target.checked, defaultShown(b.key))} />
                        <ToneSwatch tone={toneOf(b.key)} />
                        <span className="le-tone-title">{textOf(b.key, 'title')}</span>
                      </label>
                    ))}
                  </div>
                </div>
              );
            })()}

            {s.id === 'org' && (
              <div className="ln-root le-ad"><div className="pr-ad is-demo" aria-label="כך הבאנר ייראה"><div className="pr-ad-box">
                <OrgSlide t={(f) => textOf('org.ad', f)} /><span className="pr-ad-go">{textOf('org.ad', 'button')}</span>
              </div></div></div>
            )}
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
                    {b.tone && (
                      <span className="le-tone-pick">
                        <ToneSwatch tone={toneOf(b.key)} />
                        <select aria-label={`הצבע של ${b.label}`} value={toneOf(b.key)} onChange={(e) => setIn('tones', b.key, e.target.value, b.tone)}>
                          {TONES.map((t) => <option key={t.id} value={t.id}>{t.label}{t.id === b.tone ? ' (ברירת מחדל)' : ''}</option>)}
                        </select>
                      </span>
                    )}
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
                            {def.limit > 0 && (
                              <span className={`le-count ${value.length > def.limit ? 'is-over' : ''}`} title={`גוגל מציג בערך עד ${def.limit} תווים`}>
                                {value.length}/{def.limit}
                              </span>
                            )}
                            {changed && (
                              <button type="button" className="link-btn le-reset" onClick={() => setIn('text', `${b.key}.${f}`, def.text, def.text)}
                                title={def.text ? `ברירת המחדל: ${def.text}` : 'ברירת המחדל: ריק'}>↺ ברירת מחדל</button>
                            )}
                          </label>
                          {def.options
                            ? <select id={id} value={value} disabled={!shown} onChange={onChange}>{def.options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}</select>
                            : def.multiline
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
      <p className="hint">החבילות עצמן וההגדרה אם יש ניסיון חינם (ובעקבותיה כרטיס הניסיון באזור המחירים) – ב<Link to="/admin/products">מחירים וחבילות</Link>.</p>
    </form>
  );
}
