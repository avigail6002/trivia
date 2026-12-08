import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { api } from '../api.js';
import { useToast } from '../components/Toast.jsx';
import { useConfirm } from '../components/ConfirmDialog.jsx';
import Modal from '../components/Modal.jsx';
import { PURCHASE_STATUS, fmtDate, fmtDateTime, shekel } from '../components/format.js';

const KIND = { percent: 'אחוז הנחה', fixed: 'סכום קבוע', free: 'חינם' };
const EMPTY = { code: '', kind: 'percent', value: '10', product_ids: [], max_uses: '', per_account: 1, valid_from: '', valid_until: '', active: true, note: '' };

const valueText = (c) => (c.kind === 'percent' ? `${c.value}%` : c.kind === 'fixed' ? shekel(c.value) : '100%');

export default function Coupons() {
  const toast = useToast();
  const confirm = useConfirm();
  const [items, setItems] = useState([]);
  const [products, setProducts] = useState([]);
  const [editing, setEditing] = useState(null);
  const [usesOf, setUsesOf] = useState(null);

  const reload = useCallback(() => api('/api/admin/coupons').then(setItems).catch((e) => toast(e.message, 'error')), [toast]);
  useEffect(() => { reload(); }, [reload]);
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
    if (!(await confirm({ title: 'מחיקת קופון', text: `למחוק את הקופון ${c.code}? קופון שכבר נוצל רק יושבת.`, ok: 'מחיקה', tone: 'danger' }))) return;
    try {
      const r = await api(`/api/admin/coupons/${c.id}`, { method: 'DELETE' });
      toast(r.deactivated ? 'הקופון כבר נוצל ולכן הושבת' : 'הקופון נמחק');
      reload();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const edit = (c) => setEditing({
    ...c,
    value: c.kind === 'fixed' ? String(c.value / 100) : String(c.value),
    max_uses: c.max_uses ?? '',
    valid_from: c.valid_from || '',
    valid_until: c.valid_until || '',
    note: c.note || '',
  });

  return (
    <>
      <div className="page-head">
        <div>
          <h1>קופונים</h1>
          <p className="subtitle">קודי הנחה לחבילות. הקוד אינו תלוי באותיות גדולות או קטנות</p>
        </div>
        <div className="actions">
          <button type="button" className="btn btn-primary" onClick={() => setEditing({ ...EMPTY })}>+ קופון חדש</button>
        </div>
      </div>

      <div className="card table-wrap">
        <table className="table">
          <thead>
            <tr><th>קוד</th><th>הנחה</th><th>חבילות</th><th>שימושים</th><th>לחשבון</th><th>תוקף</th><th>פעיל</th><th>הערה</th><th /></tr>
          </thead>
          <tbody>
            {items.map((c) => (
              <tr key={c.id} className={c.active ? '' : 'row-muted'}>
                <td><span className="code-chip small">{c.code}</span></td>
                <td>{KIND[c.kind]}{c.kind !== 'free' && ` · ${valueText(c)}`}</td>
                <td>{c.product_ids.length ? c.product_ids.map(productName).join(', ') : 'כל החבילות'}</td>
                <td>
                  <button type="button" className="btn-link" onClick={() => setUsesOf(c)} aria-label={`שימושים בקופון ${c.code}`}>
                    {c.used_count}{c.max_uses != null ? ` / ${c.max_uses}` : ''}
                  </button>
                </td>
                <td>{c.per_account || 'ללא הגבלה'}</td>
                <td className="nowrap">
                  {c.valid_from || c.valid_until ? `${c.valid_from ? fmtDate(c.valid_from) : '…'} – ${c.valid_until ? fmtDate(c.valid_until) : '…'}` : 'ללא הגבלה'}
                </td>
                <td>
                  <label className="switch">
                    <input type="checkbox" checked={c.active} onChange={() => toggleActive(c)} aria-label={`קופון ${c.code} פעיל`} />
                    <span>{c.active ? 'פעיל' : 'מושבת'}</span>
                  </label>
                </td>
                <td className="sub-note">{c.note}</td>
                <td className="row-actions">
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => edit(c)}>עריכה</button>
                  <button type="button" className="btn btn-danger btn-sm" onClick={() => remove(c)}>מחיקה</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!items.length && <div className="empty">אין קופונים</div>}
      </div>

      <CouponForm item={editing} products={products} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); }} />
      <UsesDialog coupon={usesOf} onClose={() => setUsesOf(null)} />
    </>
  );
}

function CouponForm({ item, products, onClose, onSaved }) {
  const toast = useToast();
  const [f, setF] = useState(EMPTY);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (item) { setF(item); setError(''); } }, [item]);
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
      code: f.code.trim(), kind: f.kind, value, product_ids: f.product_ids,
      max_uses: f.max_uses === '' ? null : Number(f.max_uses), per_account: Number(f.per_account),
      valid_from: f.valid_from || null, valid_until: f.valid_until || null, active: Boolean(f.active), note: f.note.trim(),
    };
    setBusy(true);
    try {
      if (item.id) await api(`/api/admin/coupons/${item.id}`, { method: 'PUT', body });
      else await api('/api/admin/coupons', { method: 'POST', body });
      toast('הקופון נשמר');
      onSaved();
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
      {error && <div className="alert alert-error" role="alert">{error}</div>}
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
      </div>
      <div className="row">
        <div className="field">
          <label htmlFor="cf-from">בתוקף מתאריך</label>
          <input type="date" id="cf-from" value={(f.valid_from || '').slice(0, 10)} onChange={set('valid_from')} />
        </div>
        <div className="field">
          <label htmlFor="cf-until">בתוקף עד תאריך</label>
          <input type="date" id="cf-until" value={(f.valid_until || '').slice(0, 10)} onChange={set('valid_until')} />
        </div>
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
      {!uses ? <p className="subtitle">טוען…</p> : !uses.length ? <div className="empty">עוד לא נעשה שימוש בקופון</div> : (
        <table className="table">
          <thead><tr><th>מתי</th><th>לקוח</th><th>חבילה</th><th>שולם</th><th>סטטוס</th></tr></thead>
          <tbody>
            {uses.map((u) => (
              <tr key={u.id}>
                <td className="nowrap">{fmtDateTime(u.at)}</td>
                <td>
                  {u.account_id ? <Link to={`/admin/manage/customers/${u.account_id}`} onClick={onClose}>{u.name || u.email}</Link> : '—'}
                  {u.email && <div className="sub-note" dir="ltr">{u.email}</div>}
                </td>
                <td>{u.product_name || '—'}</td>
                <td>{u.paid_agorot != null ? shekel(u.paid_agorot) : '—'}</td>
                <td>{PURCHASE_STATUS[u.status] || u.status || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Modal>
  );
}
