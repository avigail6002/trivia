import FilterBar from '../components/FilterBar.jsx';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { api } from '../api.js';
import { useToast } from '../components/Toast.jsx';
import { LoadMore, useReveal } from '../components/Paged.jsx';
import { useConfirm } from '../components/ConfirmDialog.jsx';
import Modal from '../components/Modal.jsx';
import { PURCHASE_STATUS, fmtDateTime, fmtValid, localInput, shekel, validTime } from '../components/format.js';
import MultiSelect, { ALL, isAll, multiMatch } from '../components/MultiSelect.jsx';
import Loading from '../components/Loading.jsx';
import { max_players as MAX_PLAYERS } from '../../../shared/game-limits.json';

const KIND = { percent: 'אחוז הנחה', fixed: 'סכום קבוע', free: 'חינם' };
const EMPTY = {
  code: '', kind: 'percent', value: '10', product_ids: [], allowed_emails: '', max_uses: '1', per_account: 1, max_players: '',
  valid_from: '', valid_until: '', active: true, note: '',
};

const valueText = (c) => (c.kind === 'percent' ? `${c.value}%` : c.kind === 'fixed' ? shekel(c.value) : '100%');

// מצב הקופון כרגע: מה יקרה אם מישהו יזין אותו עכשיו
const STATE = {
  active: { label: 'פעיל', cls: 'acc-active' },
  disabled: { label: 'מושבת', cls: 'purchase-failed' },
  expired: { label: 'פג תוקף', cls: 'purchase-failed' },
  future: { label: 'עוד לא בתוקף', cls: 'purchase-pending' },
  used_up: { label: 'נוצל עד הסוף', cls: 'purchase-failed' },
};
// תוקף: תאריך בלבד (יום שלם) או תאריך ושעה – משווים זמנים, כמו בשרת
function couponState(c) {
  if (!c.active) return 'disabled';
  const now = Date.now();
  const until = validTime(c.valid_until, true);
  const from = validTime(c.valid_from, false);
  if (until != null && now > until) return 'expired';
  if (from != null && now < from) return 'future';
  if (c.max_uses != null && c.used_count >= c.max_uses) return 'used_up';
  return 'active';
}

export default function Coupons() {
  const toast = useToast();
  const confirm = useConfirm();
  const [items, setItems] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [products, setProducts] = useState([]);
  const [editing, setEditing] = useState(null);
  const [usesOf, setUsesOf] = useState(null);
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState(() => params.get('q') || '');   // ?q= – חיפוש מוכן מראש
  const onlyId = Number(params.get('id')) || null;              // ?id= – קישור לקופון אחד (מהמשחקים, המכירות, כרטיס הלקוח, היומן)
  const [stateFilter, setStateFilter] = useState(ALL);

  const reload = useCallback(() => api('/api/admin/coupons').then((l) => { setItems(l); setLoaded(true); }).catch((e) => toast(e.message, 'error')), [toast]);
  useEffect(() => { reload(); }, [reload]);
  // קישור לקופון אחד – פותח מיד את רשימת השימושים שלו
  useEffect(() => {
    const c = onlyId && items.find((x) => x.id === onlyId);
    if (c) setUsesOf(c);
  }, [onlyId, items]);
  useEffect(() => { api('/api/admin/products').then(setProducts).catch(() => {}); }, []);
  const productName = (id) => products.find((p) => p.id === id)?.name || `#${id}`;

  const toggleActive = async (c) => {
    try {
      await api(`/api/admin/coupons/${c.id}`, { method: 'PUT', body: { active: !c.active } });
      reload();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const remove = async (c) => {
    if (!(await confirm({ title: 'מחיקת קופון', text: `למחוק את הקופון ${c.code}? הוא יפסיק לעבוד מיד ויעבור לארכיון – משם אפשר לשחזר אותו או למחוק לצמיתות. הרכישות שנעשו בו נשארות.`, ok: 'מחיקה', tone: 'danger' }))) return;
    try {
      await api(`/api/admin/coupons/${c.id}`, { method: 'DELETE' });
      toast('הקופון הועבר לארכיון');
      reload();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const shown = useMemo(() => {
    const text = q.trim().toLowerCase();
    if (onlyId) return items.filter((c) => c.id === onlyId);
    return items.filter((c) => multiMatch(stateFilter, couponState(c))
      && (!text || [c.code, c.note, ...c.allowed_emails].some((s) => String(s || '').toLowerCase().includes(text))));
  }, [items, q, stateFilter, onlyId]);
  // הרשימה כולה כבר כאן (החיפוש והסינון בדפדפן) – מציגים חלק, ועוד חלק בגלילה לסוף הטבלה
  const reveal = useReveal(shown, `${q}|${JSON.stringify(stateFilter)}|${onlyId}`);

  const copy = async (code) => {
    try { await navigator.clipboard.writeText(code); toast(`הקוד ${code} הועתק`); } catch { toast('לא ניתן להעתיק אוטומטית', 'error'); }
  };

  const edit = (c) => setEditing({
    ...c,
    value: c.kind === 'fixed' ? String(c.value / 100) : String(c.value),
    allowed_emails: c.allowed_emails.join('\n'),
    max_uses: c.max_uses ?? '',
    max_players: c.max_players ?? '',
    valid_from: c.valid_from || '',
    valid_until: c.valid_until || '',
    note: c.note || '',
  });

  return (
    <>
      <div className="page-head">
        <div>
          <h1>קופונים</h1>
          <p className="subtitle">קודי הנחה לחבילות. הקוד אינו תלוי באותיות גדולות או קטנות. ניסיונות שגויים מוגבלים ל-10 בשעה ונרשמים ביומן הפעולות</p>
        </div>
        <div className="actions">
          <button type="button" className="btn btn-primary" onClick={() => setEditing({ ...EMPTY })}>+ קופון חדש</button>
        </div>
      </div>

      <FilterBar placeholder="חיפוש לפי קוד, הערה או מייל מורשה" value={q} onChange={setQ} found={shown.length} on={!isAll(stateFilter) || Boolean(onlyId)} onClear={() => { setStateFilter(ALL); if (onlyId) setParams({}); }}>
        <MultiSelect options={Object.entries(STATE).map(([value, s]) => ({ value, label: s.label }))} value={stateFilter} onChange={setStateFilter} all="כל המצבים" many="מצבים" />
      </FilterBar>

      {/* כמה פרטים בכל עמודה (הקוד עם ההערה, ההנחה עם החבילות וכו') – כדי שהטבלה תיכנס לרוחב המסך בלי גלילה הצידה */}
      <div className="card table-wrap">
        <table className="table fit-table stack-table coupon-table">
          <thead>
            <tr><th>קופון</th><th>מצב</th><th>הנחה</th><th>מי יכול להשתמש</th><th>שימושים</th><th>תוקף</th><th><span className="sr-only">פעולות</span></th></tr>
          </thead>
          <tbody>
            {reveal.items.map((c) => {
              const st = couponState(c);
              return (
                <tr key={c.id} className={st === 'active' ? '' : 'row-muted'}>
                  <td className="coupon-cell">
                    <button type="button" className="code-chip small code-copy" onClick={() => copy(c.code)} title="העתקת הקוד">{c.code}</button>
                    {c.note && <div className="sub-note clip-2">{c.note}</div>}
                  </td>
                  <td data-label="מצב">
                    <div className="state-cell">
                      <label className="toggle" title={c.active ? 'השבתת הקופון' : 'הפעלת הקופון'}>
                        <input type="checkbox" checked={c.active} onChange={() => toggleActive(c)} aria-label={`קופון ${c.code} פעיל`} />
                        <span aria-hidden="true" />
                      </label>
                      <span className={`badge ${STATE[st].cls}`}>{STATE[st].label}</span>
                    </div>
                  </td>
                  <td data-label="הנחה">
                    <b className="nowrap">{c.kind === 'free' ? 'חינם' : `${valueText(c)} הנחה`}</b>
                    <div className="sub-note">
                      {c.product_ids.length ? c.product_ids.map(productName).join(', ') : 'כל החבילות'}
                      {c.max_players && ` · עד ${c.max_players} משתתפים`}
                    </div>
                  </td>
                  <td data-label="מי יכול להשתמש" title={c.allowed_emails.length > 1 ? c.allowed_emails.join('\n') : undefined}>
                    {!c.allowed_emails.length ? 'כל לקוח' : c.allowed_emails.length === 1
                      ? <span className="clip-ltr" dir="ltr">{c.allowed_emails[0]}</span> : `${c.allowed_emails.length} כתובות`}
                    <div className="sub-note">{!c.per_account ? 'בלי הגבלה לחשבון' : c.per_account === 1 ? 'פעם אחת לכל חשבון' : `${c.per_account} פעמים לכל חשבון`}</div>
                  </td>
                  <td data-label="שימושים">
                    <button type="button" className="btn-link uses-link" onClick={() => setUsesOf(c)} aria-label={`שימושים בקופון ${c.code}`}>
                      {c.used_count}{c.max_uses != null ? ` / ${c.max_uses}` : ''}
                    </button>
                    {c.max_uses != null && (
                      <span className="uses-bar" aria-hidden="true"><i style={{ width: `${Math.min(100, (c.used_count / c.max_uses) * 100)}%` }} /></span>
                    )}
                  </td>
                  <td data-label="תוקף" className="nowrap">
                    {c.valid_from || c.valid_until ? (
                      <>
                        {c.valid_from && <div><span className="muted">מ־</span>{fmtValid(c.valid_from)}</div>}
                        {c.valid_until && <div><span className="muted">עד </span>{fmtValid(c.valid_until)}</div>}
                      </>
                    ) : <span className="muted">ללא הגבלה</span>}
                  </td>
                  <td className="row-actions">
                    <button type="button" className="btn btn-outline btn-sm" onClick={() => edit(c)}>עריכה</button>
                    <button type="button" className="btn btn-danger btn-sm" onClick={() => remove(c)}>מחיקה</button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!loaded && <Loading />}
        {loaded && !shown.length && <div className="empty">{items.length ? 'אין קופונים שמתאימים לסינון' : 'אין קופונים'}</div>}
        <LoadMore {...reveal} count={reveal.items.length} />
      </div>

      <CouponForm item={editing} products={products} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); }} />
      <UsesDialog coupon={usesOf} onClose={() => setUsesOf(null)} />
    </>
  );
}

// ערך לשדה datetime-local: תאריך ישן בלבד מוצג כתחילת היום (מ-) / סוף היום (עד), ונשמר כמו שהוא כל עוד לא שינו אותו
function dtInput(v, endOfDay) {
  const s = String(v || '').trim().replace(' ', 'T');
  if (!s) return '';
  if (/^d{4}-d{2}-d{2}$/.test(s)) return `${s}T${endOfDay ? '23:59' : '00:00'}`;
  if (/^d{4}-d{2}-d{2}Td{2}:d{2}/.test(s)) return s.slice(0, 16);
  const t = validTime(s, endOfDay);
  return t == null ? '' : localInput(t);
}

// רשימת מיילים מטקסט (שורות / פסיקים), באותיות קטנות ובלי כפילויות – כמו parseEmails בשרת
const emailList = (v) => [...new Set(String(v || '').split(/[\s,;]+/).map((e) => e.trim().toLowerCase()).filter(Boolean))];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const allowedBy = (allowed, e) => !allowed.length || allowed.some((x) => (x.startsWith('@') ? e.endsWith(x) : e === x));

// טופס קופון – גם מדף הפנייה (בקשת רכישה בהעברה), עם פרטים מוכנים מראש. onSaved(הקופון שנשמר, התשלום)
// mail – אפשר לשלוח את הקופון במייל "יש לך קופון" אחרי השמירה (בפנייה אין צורך: המייל נשלח כשסוגרים אותה)
// payment – { amount: ₪ } מהפנייה: שדות "הסכום שהתקבל" ומספר אסמכתא; נמסרים ל-onSaved כ-{ amount, ref } (נרשם בהכנסות)
export function CouponForm({ item, products, onClose, onSaved, intro = null, mail = true, payment = null }) {
  const toast = useToast();
  const [f, setF] = useState(EMPTY);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [sendMail, setSendMail] = useState(false);
  const [mailTo, setMailTo] = useState(null);   // null = לפי המורשים (כתובות מלאות בלבד, לא דומיינים); אחרת – מה שנכתב
  const [pay, setPay] = useState({ amount: '', ref: '' });
  useEffect(() => {
    if (!item) return;
    setF(item); setError(''); setSendMail(false); setMailTo(null);
    setPay({ amount: payment ? String(payment.amount ?? '') : '', ref: '' });
  }, [item]);   // payment מגיע יחד עם item (פתיחת הטופס מהפנייה)
  const allowed = emailList(f.allowed_emails);
  const defaultTo = allowed.filter((e) => !e.startsWith('@')).join(', ');
  const recipients = mailTo ?? defaultTo;
  const notAllowed = emailList(recipients).filter((e) => EMAIL_RE.test(e) && !allowedBy(allowed, e));
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));
  const toggleProduct = (id) => setF((x) => ({
    ...x, product_ids: x.product_ids.includes(id) ? x.product_ids.filter((p) => p !== id) : [...x.product_ids, id],
  }));

  const randomCode = async () => {
    try {
      const r = await api('/api/admin/coupons/random-code');
      setF((x) => ({ ...x, code: r.code }));
    } catch (err) {
      setError(err.message);
    }
  };

  const submit = async () => {
    let value = 0;
    if (f.kind === 'percent') value = Number(f.value);
    if (f.kind === 'fixed') value = Math.round(Number(f.value) * 100);
    const body = {
      code: f.code.trim(), kind: f.kind, value, product_ids: f.product_ids, allowed_emails: f.allowed_emails,
      max_uses: f.max_uses === '' ? null : Number(f.max_uses), per_account: Number(f.per_account),
      max_players: f.max_players === '' || f.max_players == null ? null : Number(f.max_players),
      valid_from: f.valid_from || null, valid_until: f.valid_until || null, active: Boolean(f.active), note: f.note.trim(),
    };
    // שליחה במייל: בודקים את הנמענים לפני השמירה, כדי לא לשמור ואז להיתקע
    const to = sendMail ? emailList(recipients) : [];
    if (payment && pay.amount !== '' && !(Number(pay.amount) >= 0)) return setError('הסכום שהתקבל אינו תקין');
    if (sendMail) {
      const invalid = to.filter((e) => !EMAIL_RE.test(e));
      if (!to.length) return setError('נא לכתוב לאיזה מייל לשלוח את הקופון (או לבטל את הסימון של השליחה במייל)');
      if (invalid.length) return setError(`כתובות מייל לא תקינות: ${invalid.slice(0, 3).join(', ')}`);
      if (notAllowed.length) return setError(`הקוד לא יעבוד אצל ${notAllowed.slice(0, 3).join(', ')} – הכתובות לא ברשימת המורשים`);
      if (!f.active) return setError('קופון מושבת – אין טעם לשלוח אותו במייל');
    }
    setBusy(true);
    try {
      const saved = item.id
        ? await api(`/api/admin/coupons/${item.id}`, { method: 'PUT', body })
        : await api('/api/admin/coupons', { method: 'POST', body });
      if (!to.length) toast('הקופון נשמר');
      else {
        try {
          const r = await api(`/api/admin/coupons/${saved.id}/send`, { method: 'POST', body: { to } });
          if (r.failed.length) toast(`הקופון נשמר, אבל שליחת המייל נכשלה אל ${r.failed.join(', ')}`, 'error');
          else toast(`הקופון נשמר ונשלח במייל אל ${r.sent.join(', ')}`);
        } catch (err) {
          toast(`הקופון נשמר, אבל המייל לא נשלח: ${err.message}`, 'error');
        }
      }
      onSaved(saved, payment ? { amount: pay.amount, ref: pay.ref.trim() } : null);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={Boolean(item)} title={item?.id ? `עריכת קופון ${item.code}` : 'קופון חדש'} onClose={onClose} onSubmit={submit}
      footer={<>
        <button type="submit" className="btn btn-primary" disabled={busy}>שמירה</button>
        <button type="button" className="btn btn-ghost" onClick={onClose}>ביטול</button>
      </>}
    >
      {intro}
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      {payment && (
        <fieldset className="field check-group coupon-pay">
          <legend>💰 התשלום שהתקבל בהעברה <small className="muted">(נרשם בהכנסות החודש, עם קישור לפנייה)</small></legend>
          <div className="row">
            <div className="field">
              <label htmlFor="cf-pay-amount">הסכום (₪) <small className="muted">(ריק = לא לרשום)</small></label>
              <input type="number" id="cf-pay-amount" min="0" step="0.01" dir="ltr" value={pay.amount}
                onChange={(e) => setPay((x) => ({ ...x, amount: e.target.value }))} />
            </div>
            <div className="field">
              <label htmlFor="cf-pay-ref">מספר אסמכתא <small className="muted">(לא חובה)</small></label>
              <input type="text" id="cf-pay-ref" dir="ltr" maxLength={120} value={pay.ref}
                onChange={(e) => setPay((x) => ({ ...x, ref: e.target.value }))} />
            </div>
          </div>
          <p className="hint">האסמכתא שהלקוח צירף נשארת בפנייה. הלקוח מקבל את החבילה כשהוא מממש את הקופון.</p>
        </fieldset>
      )}
      <div className="field">
        <label htmlFor="cf-code">קוד <small className="muted">(ריק = קוד אקראי)</small></label>
        <div className="inline-row">
          <input type="text" id="cf-code" dir="ltr" value={f.code} maxLength={40} onChange={(e) => setF((x) => ({ ...x, code: e.target.value.toUpperCase() }))} />
          <button type="button" className="btn btn-outline" onClick={randomCode}>🎲 קוד אקראי</button>
        </div>
      </div>
      <div className="row">
        <div className="field">
          <label htmlFor="cf-kind">סוג ההנחה</label>
          <select id="cf-kind" value={f.kind} onChange={set('kind')}>
            {Object.entries(KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </div>
        {f.kind !== 'free' && (
          <div className="field">
            <label htmlFor="cf-value">{f.kind === 'percent' ? 'אחוז הנחה' : 'סכום הנחה (₪)'}</label>
            <input type="number" id="cf-value" min={f.kind === 'percent' ? 1 : 0.01} max={f.kind === 'percent' ? 100 : undefined}
              step={f.kind === 'percent' ? 1 : 0.01} required value={f.value} onChange={set('value')} />
          </div>
        )}
        <div className="field">
          <label htmlFor="cf-max">מספר שימושים מרבי <small className="muted">(ריק = ללא הגבלה)</small></label>
          <input type="number" id="cf-max" min={1} value={f.max_uses} onChange={set('max_uses')} />
        </div>
        <div className="field">
          <label htmlFor="cf-per">שימושים לכל חשבון <small className="muted">(0 = ללא הגבלה)</small></label>
          <input type="number" id="cf-per" min={0} value={f.per_account} onChange={set('per_account')} />
        </div>
        <div className="field">
          <label htmlFor="cf-players">מספר משתתפים <small className="muted">(ריק = כמו בחבילה)</small></label>
          <input type="number" id="cf-players" min={1} max={MAX_PLAYERS} value={f.max_players ?? ''} onChange={set('max_players')} />
        </div>
      </div>
      <div className="row">
        <div className="field">
          <label htmlFor="cf-from">בתוקף מ-</label>
          <input type="datetime-local" id="cf-from" value={dtInput(f.valid_from, false)} onChange={set('valid_from')} />
        </div>
        <div className="field">
          <label htmlFor="cf-until">בתוקף עד</label>
          <input type="datetime-local" id="cf-until" value={dtInput(f.valid_until, true)} onChange={set('valid_until')} />
        </div>
      </div>
      <div className="field">
        <label htmlFor="cf-emails">מורשים להשתמש <small className="muted">(ריק = כל לקוח)</small></label>
        <textarea id="cf-emails" dir="ltr" rows={3} value={f.allowed_emails} onChange={set('allowed_emails')}
          placeholder={'name@example.com\n@company.co.il'} />
        <p className="hint">כתובת בכל שורה (או מופרדות בפסיק). <span dir="ltr">@company.co.il</span> = כל המיילים בדומיין. לקוח אחר שיזין את הקוד יקבל "קוד לא תקין".</p>
      </div>
      <fieldset className="field check-group">
        <legend>חל על החבילות <small className="muted">(בלי סימון = כל החבילות)</small></legend>
        {products.map((p) => (
          <label key={p.id} className="check-line">
            <input type="checkbox" checked={f.product_ids.includes(p.id)} onChange={() => toggleProduct(p.id)} />
            <span>{p.name}{p.active ? '' : ' (מושבת)'}</span>
          </label>
        ))}
      </fieldset>
      <div className="field">
        <label htmlFor="cf-note">הערה פנימית</label>
        <input type="text" id="cf-note" maxLength={300} value={f.note} onChange={set('note')} />
      </div>
      <label className="check-line">
        <input type="checkbox" checked={Boolean(f.active)} onChange={set('active')} />
        <span>פעיל</span>
      </label>
      {mail && (
        <div className="field coupon-mail">
          <label className="check-line">
            <input type="checkbox" checked={sendMail} onChange={(e) => setSendMail(e.target.checked)} />
            <span>✉ לשלוח במייל "יש לך קופון" עם הקוד, אחרי השמירה</span>
          </label>
          {sendMail && (
            <>
              <label htmlFor="cf-mailto">לשלוח אל</label>
              <input type="text" id="cf-mailto" dir="ltr" value={recipients} placeholder="name@example.com"
                onChange={(e) => setMailTo(e.target.value)} aria-invalid={notAllowed.length > 0} />
              <p className="hint">
                {mailTo === null && defaultTo ? 'ברירת המחדל: המיילים המורשים. ' : ''}
                אפשר לשנות או להוסיף כתובות (מופרדות בפסיק) – כל נמען מקבל מייל נפרד. את הנוסח עורכים בניהול מערכת ← מיילים.
                {mailTo !== null && mailTo !== defaultTo && defaultTo && (
                  <> <button type="button" className="link-btn" onClick={() => setMailTo(null)}>↺ לפי המורשים</button></>
                )}
              </p>
              {notAllowed.length > 0 && (
                <span className="field-error">הקוד לא יעבוד אצל {notAllowed.join(', ')} – הכתובות לא ברשימת המורשים</span>
              )}
            </>
          )}
        </div>
      )}
    </Modal>
  );
}

function UsesDialog({ coupon, onClose }) {
  const [uses, setUses] = useState(null);
  useEffect(() => {
    setUses(null);
    if (coupon) api(`/api/admin/coupons/${coupon.id}/uses`).then(setUses).catch(() => setUses([]));
  }, [coupon]);
  return (
    <Modal open={Boolean(coupon)} title={coupon ? `שימושים בקופון ${coupon.code}` : ''} onClose={onClose} wide
      footer={<button type="button" className="btn btn-ghost" onClick={onClose}>סגירה</button>}>
      {!uses ? <Loading /> : !uses.length ? <div className="empty">עוד לא נעשה שימוש בקופון</div> : (
        <table className="table">
          <thead><tr><th>מתי</th><th>לקוח</th><th>חבילה</th><th>שולם</th><th>סטטוס</th><th>משחק</th></tr></thead>
          <tbody>
            {uses.map((u) => (
              <tr key={u.id}>
                <td className="nowrap">{fmtDateTime(u.at)}</td>
                <td>
                  {u.account_id ? <Link to={`/admin/customers/${u.account_id}`} onClick={onClose}>{u.name || u.email}</Link> : '—'}
                  {u.email && <div className="sub-note" dir="ltr">{u.email}</div>}
                </td>
                <td>{u.product_name || '—'}</td>
                <td>{u.paid_agorot != null ? shekel(u.paid_agorot) : '—'}</td>
                <td>{PURCHASE_STATUS[u.status] || u.status || '—'}</td>
                <td>{u.game_id ? <Link to={`/admin/games?q=${u.game_id}`} onClick={onClose}>#{u.game_id}</Link> : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Modal>
  );
}
