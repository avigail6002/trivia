import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { api } from '../api.js';
import { defaultSectionShown, defaultShown, defaultText } from '../pages/landingContent.js';
import { useToast } from '../components/Toast.jsx';
import { useConfirm } from '../components/ConfirmDialog.jsx';
import Modal from '../components/Modal.jsx';
import { PRODUCT_KIND, shekel } from '../components/format.js';

const EMPTY = {
  kind: 'event', name: '', description: '', max_players: 30, price: '', valid_hours: 48, period_days: 30, active: true, sort: 0, coupon_only: true,
};

// הטקסטים של כרטיס ההתנסות בדף המחירים (אותם שדות כמו בעורך דף הנחיתה – pricing.trial)
const TRIAL_FIELDS = [['title', 'שם', 60], ['meta', 'למי זה מתאים', 60], ['text', 'תיאור', 200], ['cta', 'טקסט הכפתור', 40]];
const COUPLE = { title: 'משחק לזוג חינם', meta: 'לשני משתתפים' };

// מחירים וחבילות + משחק ניסיון חינם (מתג ומספר משתתפים) + האם להציג את החבילות בדף הנחיתה
// (המתג האחרון הוא אותה הגדרה כמו "להציג את החבילות בדף הנחיתה" בעורך דף הנחיתה – sections.pricing בתוכן הדף)
export default function Products() {
  const toast = useToast();
  const confirm = useConfirm();
  const [items, setItems] = useState(null);   // null – עוד נטען
  const [editing, setEditing] = useState(null);
  const [trial, setTrial] = useState(null);        // { trial_enabled, trial_players } כפי שבטופס
  const [trialSaved, setTrialSaved] = useState(null);
  const [onLanding, setOnLanding] = useState(null);   // האם החבילות מוצגות בדף הנחיתה
  const landingShown = (l) => l.sections?.pricing ?? defaultSectionShown('pricing');
  const [cardOn, setCardOn] = useState(true);          // כרטיס ההתנסות לא הוסתר בעורך דף הנחיתה
  const [text, setText] = useState(null);              // הטקסטים של הכרטיס, כפי שבטופס
  const [textSaved, setTextSaved] = useState(null);
  const applyLanding = (l) => {
    setOnLanding(landingShown(l));
    setCardOn(l.blocks?.['pricing.trial'] ?? defaultShown('pricing.trial'));
    const v = Object.fromEntries(TRIAL_FIELDS.map(([k]) => [k, l.text?.[`pricing.trial.${k}`] ?? defaultText('pricing.trial', k)]));
    setText(v);
    setTextSaved(v);
  };
  useEffect(() => { api('/api/admin/landing').then(applyLanding).catch(() => {}); }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  // שומרים את תוכן דף הנחיתה העדכני עם השינוי במתג בלבד
  const toggleLanding = async (show) => {
    try {
      const l = await api('/api/admin/landing');
      const saved = await api('/api/admin/landing', { method: 'PUT', body: { ...l, sections: { ...l.sections, pricing: show } } });
      setOnLanding(landingShown(saved));
      toast(show ? 'החבילות יוצגו בדף הנחיתה' : 'החבילות הוסתרו מדף הנחיתה');
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const reload = useCallback(() => api('/api/admin/products').then(setItems).catch((e) => toast(e.message, 'error')), [toast]);
  useEffect(() => { reload(); }, [reload]);
  const applyTrial = (s) => {
    const v = { trial_enabled: Boolean(s.trial_enabled), trial_players: String(s.trial_players) };
    setTrial(v);
    setTrialSaved(v);
  };
  const [transfer, setTransfer] = useState(null);   // פרטי החשבון להעברה, כפי שבטופס
  const [transferSaved, setTransferSaved] = useState(null);
  useEffect(() => {
    api('/api/admin/settings').then((s) => {
      applyTrial(s);
      setTransfer(s.transfer_details || '');
      setTransferSaved(s.transfer_details || '');
    }).catch(() => {});
  }, []);

  const saveTransfer = async (e) => {
    e.preventDefault();
    try {
      const s = await api('/api/admin/settings', { method: 'PUT', body: { transfer_details: transfer } });
      setTransfer(s.transfer_details || '');
      setTransferSaved(s.transfer_details || '');
      toast('פרטי ההעברה נשמרו');
    } catch (err) {
      toast(err.message, 'error');
    }
  };
  const textDirty = text && JSON.stringify(text) !== JSON.stringify(textSaved);
  const trialDirty = trial && (textDirty || JSON.stringify(trial) !== JSON.stringify(trialSaved));

  const saveTrial = async (e) => {
    e.preventDefault();
    try {
      applyTrial(await api('/api/admin/settings', {
        method: 'PUT', body: { trial_enabled: trial.trial_enabled, trial_players: Number(trial.trial_players) },
      }));
      if (textDirty) {
        const l = await api('/api/admin/landing');
        // שדה שרוקן – חוזר לנוסח הרגיל
        const own = Object.fromEntries(TRIAL_FIELDS.map(([k]) => [`pricing.trial.${k}`, text[k].trim() || defaultText('pricing.trial', k)]));
        applyLanding(await api('/api/admin/landing', { method: 'PUT', body: { ...l, text: { ...l.text, ...own } } }));
      }
      toast('נשמר');
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const toggleActive = async (p) => {
    try {
      await api(`/api/admin/products/${p.id}`, { method: 'PUT', body: { active: !p.active } });
      reload();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const remove = async (p) => {
    if (!(await confirm({ title: 'מחיקת חבילה', text: `למחוק את "${p.name}"? היא תיעלם מדף המחירים ותעבור לארכיון – משם אפשר לשחזר אותה או למחוק לצמיתות. רכישות קודמות שלה נשארות. רק להסתיר אותה – עדיף להשבית.`, ok: 'מחיקה', tone: 'danger' }))) return;
    try {
      await api(`/api/admin/products/${p.id}`, { method: 'DELETE' });
      toast('החבילה הועברה לארכיון');
      reload();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>מחירים וחבילות</h1>
          <p className="subtitle">החבילות הפעילות מוצגות בדף הנחיתה ובדף "החשבון שלי", לפי סדר המיון</p>
        </div>
        <div className="actions">
          <button type="button" className="btn btn-primary" onClick={() => setEditing({ ...EMPTY })}>+ חבילה חדשה</button>
        </div>
      </div>

      {trial && (
        <form className="card trial-form" onSubmit={saveTrial}>
          <div className="field-inline">
            <label className="check-line">
              <input type="checkbox" checked={trial.trial_enabled} onChange={(e) => setTrial((t) => ({ ...t, trial_enabled: e.target.checked }))} />
              <span>משחק התנסות חינם, עד</span>
            </label>
            <input type="number" id="trial-n" min={1} max={1000} aria-label="מספר המשתתפים בניסיון" disabled={!trial.trial_enabled}
              value={trial.trial_players} onChange={(e) => setTrial((t) => ({ ...t, trial_players: e.target.value }))} />
            <span>משתתפים</span>
          </div>
          {trial.trial_enabled && text && (
            <>
              <div className="row">
                {TRIAL_FIELDS.map(([k, label, max]) => (
                  <div className="field" key={k}>
                    <label htmlFor={`trial-${k}`}>{label}</label>
                    <input type="text" id={`trial-${k}`} maxLength={max} value={text[k]} placeholder={(defaultText('pricing.trial', k))} onChange={(e) => setText((x) => ({ ...x, [k]: e.target.value }))} />
                  </div>
                ))}
              </div>
              {Number(trial.trial_players) === 2 && text.title !== COUPLE.title && (
                <button type="button" className="link-btn" onClick={() => setText((x) => ({ ...x, ...COUPLE }))}>לנסח בתור "{COUPLE.title}"</button>
              )}
            </>
          )}
          <div className="actions">
            <button type="submit" className="btn btn-primary btn-sm" disabled={!trialDirty || trial.trial_players === ''}>שמירה</button>
            {trialDirty ? <span className="hint">יש שינויים שלא נשמרו</span> : (
              <span className={`badge ${trialSaved.trial_enabled && onLanding && cardOn ? 'free-badge' : 'wait-badge'}`}>
                {!trialSaved.trial_enabled ? 'לא מוצג בדף המחירים: ההתנסות כבויה'
                  : !onLanding ? 'לא מוצג: דף המחירים מוסתר מהאתר'
                    : !cardOn ? 'לא מוצג: הכרטיס הוסתר בעריכת דף הנחיתה' : 'מוצג עכשיו בדף המחירים'}
              </span>
            )}
          </div>
        </form>
      )}

      <FreeGameCards />

      {onLanding !== null && (
        <div className="card field-inline">
          <label className="check-line">
            <input type="checkbox" checked={onLanding} onChange={(e) => toggleLanding(e.target.checked)} />
            <span>להציג את החבילות בדף הנחיתה</span>
          </label>
          <span className="hint">
            {onLanding
              ? 'אזור המחירים והקישור אליו בתפריט מוצגים. לחיצה על חבילה מובילה לכניסה ומשם ישר לרכישה שלה.'
              : 'מוסתר: דף הנחיתה בלי אזור המחירים.'}
            {' '}<Link to="/admin/landing#le-pricing">עריכת הטקסטים</Link>
          </span>
        </div>
      )}

      {transfer !== null && (
        <form className="card transfer-settings" onSubmit={saveTransfer}>
          <label htmlFor="transfer-details"><b>🏦 פרטי החשבון להעברה בנקאית</b></label>
          <p className="hint">
            לחבילות שמסומנות "תשלום בהעברה". בפנייה של בקשת רכישה, הכפתור "הוספת פרטי ההעברה למענה" מכניס את הטקסט הזה לתשובה ללקוח.
          </p>
          <textarea id="transfer-details" rows={4} maxLength={2000} value={transfer} onChange={(e) => setTransfer(e.target.value)}
            placeholder={'בנק: …  סניף: …\nמספר חשבון: …\nעל שם: …'} />
          <div className="actions">
            <button type="submit" className="btn btn-outline btn-sm" disabled={transfer === transferSaved}>שמירה</button>
          </div>
        </form>
      )}

      <div className="card table-wrap">
        <table className="table">
          <thead>
            <tr><th>מיון</th><th>שם</th><th>סוג</th><th>מחיר</th><th>משתתפים</th><th>תוקף</th><th>פעיל</th><th /></tr>
          </thead>
          <tbody>
            {(items || []).map((p) => (
              <tr key={p.id} className={p.active ? '' : 'row-muted'}>
                <td className="num">{p.sort}</td>
                <td>
                  <div className="q-text">{p.name}</div>
                  {p.description && <div className="sub-note">{p.description}</div>}
                  {p.coupon_only && <span className="badge transfer-badge">🏦 תשלום בהעברה</span>}
                </td>
                <td>{PRODUCT_KIND[p.kind] || p.kind}</td>
                <td>{shekel(p.price_agorot)}</td>
                <td>עד {p.max_players}</td>
                <td className="nowrap">{p.kind === 'subscription' ? `${p.period_days} ימים` : `${p.valid_hours} שעות`}</td>
                <td>
                  <label className="switch">
                    <input type="checkbox" checked={p.active} onChange={() => toggleActive(p)} aria-label={`${p.name} פעיל`} />
                    <span>{p.active ? 'פעיל' : 'מושבת'}</span>
                  </label>
                </td>
                <td className="row-actions">
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing({ ...p, price: String(p.price_agorot / 100) })}>עריכה</button>
                  <button type="button" className="btn btn-danger btn-sm" onClick={() => remove(p)}>מחיקה</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!items?.length && <div className="empty">{items ? 'אין חבילות' : 'טוען…'}</div>}
      </div>

      <ProductForm item={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); }} />
    </>
  );
}

function ProductForm({ item, onClose, onSaved }) {
  const toast = useToast();
  const [f, setF] = useState(EMPTY);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (item) { setF(item); setError(''); } }, [item]);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));

  const submit = async () => {
    const price = Math.round(Number(f.price) * 100);
    if (!Number.isFinite(price) || price < 0 || f.price === '') { setError('יש להזין מחיר תקין בשקלים'); return; }
    const body = {
      kind: f.kind, name: f.name.trim(), description: (f.description || '').trim(), max_players: Number(f.max_players),
      price_agorot: price, valid_hours: Number(f.valid_hours), period_days: Number(f.period_days), active: Boolean(f.active), sort: Number(f.sort) || 0,
      coupon_only: Boolean(f.coupon_only),
    };
    setBusy(true);
    try {
      if (item.id) await api(`/api/admin/products/${item.id}`, { method: 'PUT', body });
      else await api('/api/admin/products', { method: 'POST', body });
      toast('נשמר');
      onSaved();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={Boolean(item)} title={item?.id ? `עריכת חבילה: ${item.name}` : 'חבילה חדשה'} onClose={onClose} onSubmit={submit}
      footer={<>
        <button type="submit" className="btn btn-primary" disabled={busy}>שמירה</button>
        <button type="button" className="btn btn-ghost" onClick={onClose}>ביטול</button>
      </>}
    >
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      <div className="row">
        <div className="field">
          <label htmlFor="pf-kind">סוג</label>
          <select id="pf-kind" value={f.kind} onChange={set('kind')}>
            <option value="event">כרטיס לאירוע</option>
            <option value="subscription">מנוי</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="pf-name">שם</label>
          <input type="text" id="pf-name" required maxLength={80} value={f.name} onChange={set('name')} />
        </div>
      </div>
      <div className="field">
        <label htmlFor="pf-desc">תיאור <small className="muted">(לא חובה)</small></label>
        <input type="text" id="pf-desc" value={f.description || ''} onChange={set('description')} />
      </div>
      <div className="row">
        <div className="field">
          <label htmlFor="pf-price">מחיר (₪)</label>
          <input type="number" id="pf-price" min={0} step="0.01" required value={f.price} onChange={set('price')} />
        </div>
        <div className="field">
          <label htmlFor="pf-max">מספר משתתפים מרבי</label>
          <input type="number" id="pf-max" min={1} required value={f.max_players} onChange={set('max_players')} />
        </div>
        {f.kind === 'event' ? (
          <div className="field">
            <label htmlFor="pf-hours">תוקף מההפעלה (שעות)</label>
            <input type="number" id="pf-hours" min={1} required value={f.valid_hours} onChange={set('valid_hours')} />
          </div>
        ) : (
          <div className="field">
            <label htmlFor="pf-days">אורך המנוי (ימים)</label>
            <input type="number" id="pf-days" min={1} required value={f.period_days} onChange={set('period_days')} />
          </div>
        )}
        <div className="field">
          <label htmlFor="pf-sort">סדר מיון</label>
          <input type="number" id="pf-sort" value={f.sort} onChange={set('sort')} />
        </div>
      </div>
      <label className="check-line">
        <input type="checkbox" checked={Boolean(f.coupon_only)} onChange={set('coupon_only')} />
        <span>🏦 תשלום בהעברה בנקאית (בלי סליקה)</span>
      </label>
      <p className="hint">
        הלקוח רואה "בחירה בחבילה" במקום "קנייה", עם הסבר איך זה עובד, ושולח בקשה (פנייה) עם מספר המשתתפים. אחרי שאת מאשרת שהכסף התקבל,
        יוצרים מתוך הפנייה קופון אישי שמפעיל את החבילה. בלי קופון כזה אי אפשר לרכוש אותה.
      </p>
      <label className="check-line">
        <input type="checkbox" checked={Boolean(f.active)} onChange={set('active')} />
        <span>פעיל (מוצג ללקוחות)</span>
      </label>
    </Modal>
  );
}

// משחקים מוכנים חינמיים: לכל אחד כרטיס בדף המחירים, לצד כרטיס ההתנסות. כאן מציגים, מסירים ועורכים אותו
const CARD_FIELDS = [['title', 'כותרת הכרטיס', 60], ['players', 'שורת המשתתפים', 40], ['text', 'הטקסט', 200]];
function FreeGameCards() {
  const [cards, setCards] = useState(null);
  const [error, setError] = useState('');
  const load = useCallback(() => {
    setError('');
    api('/api/admin/free-cards').then((r) => setCards(r.cards)).catch((e) => setError(e.message));
  }, []);
  useEffect(() => { load(); }, [load]);
  return (
    <section className="card price-free" aria-labelledby="price-free-h">
      <h2 id="price-free-h">משחקים מוכנים בחינם</h2>
      <p className="hint">משחק מוכן שהוגדר חינם מקבל כרטיס משלו בדף המחירים, נוסף על כרטיס ההתנסות.</p>
      {error && <p className="alert alert-error">{error} <button type="button" className="link-btn" onClick={load}>לנסות שוב</button></p>}
      {cards?.map((c) => <FreeGameCard key={c.id} card={c} />)}
      {cards && !cards.length && <p className="hint">אין כרגע משחק מוכן בחינם, ולכן אין כרטיס כזה בדף המחירים. מגדירים ב<Link to="/admin/ideas">משחקים מוכנים</Link>, בכפתור "הקפצה ופרסום".</p>}
    </section>
  );
}

function FreeGameCard({ card }) {
  const toast = useToast();
  const [saved, setSaved] = useState(card);
  const [f, setF] = useState(card);
  const [busy, setBusy] = useState(false);
  const dirty = CARD_FIELDS.some(([k]) => f[k] !== saved[k]);
  const put = async (body, next, message) => {
    setBusy(true);
    try {
      await api(`/api/admin/ideas/${card.id}/pricing`, { method: 'PUT', body });
      setSaved((s) => ({ ...s, ...next }));
      setF((s) => ({ ...s, ...next }));
      toast(message);
    } catch (err) { toast(err.message, 'error'); } finally { setBusy(false); }
  };
  const save = (e) => {
    e.preventDefault();
    const v = Object.fromEntries(CARD_FIELDS.map(([k]) => [k, f[k].trim()]));
    put({ price_title: v.title, price_players: v.players, price_text: v.text }, v, 'הכרטיס נשמר');
  };
  const toggle = (show) => put({ show }, { show }, show ? 'הכרטיס מוצג בדף המחירים' : 'הכרטיס הוסר מדף המחירים');
  return (
    <form className="price-free-card" onSubmit={save}>
      <label className="check-line">
        <input type="checkbox" checked={saved.show} disabled={busy} onChange={(e) => toggle(e.target.checked)} />
        <span>להציג בדף המחירים את "{saved.title}"</span>
      </label>
      {saved.show && (
        <>
          <div className="row">
            {CARD_FIELDS.map(([k, label, max]) => (
              <div className={`field ${k === 'text' ? 'is-wide' : ''}`} key={k}>
                <label htmlFor={`free-${card.id}-${k}`}>{label}</label>
                <input type="text" id={`free-${card.id}-${k}`} maxLength={max} required={k !== 'text'} value={f[k]} onChange={(e) => setF((x) => ({ ...x, [k]: e.target.value }))} />
              </div>
            ))}
          </div>
          <div className="actions">
            <button type="submit" className="btn btn-primary btn-sm" disabled={busy || !dirty}>שמירה</button>
            {dirty && <span className="hint">יש שינויים שלא נשמרו</span>}
          </div>
        </>
      )}
    </form>
  );
}
