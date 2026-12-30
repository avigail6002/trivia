import SearchField from '../components/SearchField.jsx';
import { useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';
import { useToast } from '../components/Toast.jsx';
import Modal from '../components/Modal.jsx';
import { STATUS } from '../admin/heat.js';
import { PAY_METHOD, shekel } from '../components/format.js';
import Loading from '../components/Loading.jsx';

// תשלומים ידניים (מנהלת): רישום תשלום שהתקבל מחוץ לאתר (העברה, ביט...) עם אסמכתא, וקישור רכישה למשחק

const NEEDS_PROOF = ['transfer', 'bit', 'check'];
const toShekels = (agorot) => String((Number(agorot) || 0) / 100);

// המשחקים של לקוח (לבחירת משחק לקישור)
function useAccountGames(accountId) {
  const [games, setGames] = useState(null);
  useEffect(() => {
    if (!accountId) { setGames(null); return undefined; }
    let alive = true;
    api(`/api/admin/accounts/${accountId}`).then((r) => { if (alive) setGames(r.games || []); }).catch(() => { if (alive) setGames([]); });
    return () => { alive = false; };
  }, [accountId]);
  return games;
}

function GameSelect({ id, games, value, onChange, optional = true }) {
  if (!games) return <Loading />;
  if (!games.length) return <p className="hint">ללקוח עוד אין משחקים.</p>;
  return (
    <select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
      {optional ? <option value="">בלי קישור (הכרטיס יחכה למשחק הבא שיופעל)</option> : <option value="" disabled>בחרו משחק</option>}
      {games.map((g) => (
        <option key={g.id} value={g.id}>#{g.id} · {g.name} · {STATUS[g.status] || g.status}{g.plan ? ' · כבר מכוסה' : ''}</option>
      ))}
    </select>
  );
}

const EMPTY = { account_id: '', product_id: '', amount: '', pay_method: 'transfer', ref: '', game_id: '', note: '' };

// presetAccount – כשנפתח מדף לקוח
export function ManualPaymentDialog({ open, onClose, onSaved, presetAccount = null }) {
  const toast = useToast();
  const [f, setF] = useState(EMPTY);
  const [file, setFile] = useState(null);
  const [accounts, setAccounts] = useState([]);
  const [products, setProducts] = useState([]);
  const [find, setFind] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setF({ ...EMPTY, account_id: presetAccount ? String(presetAccount.id) : '' });
    setFile(null);
    setFind('');
    setError('');
    api('/api/admin/products').then(setProducts).catch(() => {});
    if (!presetAccount) api('/api/admin/accounts').then((r) => setAccounts(r.filter((a) => a.role !== 'admin'))).catch(() => {});
  }, [open, presetAccount]);

  const games = useAccountGames(f.account_id);
  const product = products.find((p) => String(p.id) === f.product_id);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const pickProduct = (e) => {
    const p = products.find((x) => String(x.id) === e.target.value);
    setF((x) => ({ ...x, product_id: e.target.value, amount: p ? toShekels(p.price_agorot) : x.amount, game_id: p && p.kind === 'event' ? x.game_id : '' }));
  };
  const matches = useMemo(() => {
    const s = find.trim().toLowerCase();
    const list = s ? accounts.filter((a) => `${a.name} ${a.email} ${a.phone}`.toLowerCase().includes(s)) : accounts;
    return list.slice(0, 100);
  }, [accounts, find]);

  const needsProof = NEEDS_PROOF.includes(f.pay_method);
  const submit = async () => {
    setError('');
    if (needsProof && !f.ref.trim() && !file) { setError('צרפו מספר אסמכתא או צילום של האישור'); return; }
    const body = new FormData();
    for (const [k, v] of Object.entries(f)) if (v !== '') body.append(k, v);
    if (file) body.append('receipt', file);
    setBusy(true);
    try {
      const p = await api('/api/admin/purchases/manual', { method: 'POST', body });
      toast(`התשלום נרשם (רכישה #${p.id})${p.game_id ? ` ומקושר למשחק #${p.game_id}` : ''}`);
      onSaved(p);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} title="רישום תשלום ידני" onClose={onClose} onSubmit={submit} wide
      footer={<>
        <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'שומר…' : 'רישום התשלום'}</button>
        <button type="button" className="btn btn-ghost" onClick={onClose}>ביטול</button>
      </>}>
      <p className="hint">לתשלום שהתקבל מחוץ לאתר – העברה בנקאית, ביט, מזומן. הלקוח יקבל את החבילה מיד, כמו ברכישה באתר.</p>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      <div className="form-grid">
        {presetAccount ? (
          <div className="field"><label>לקוח</label><p><b>{presetAccount.name}</b> <span dir="ltr">{presetAccount.email}</span></p></div>
        ) : (
          <div className="field">
            <label htmlFor="mp-account">לקוח</label>
            <SearchField placeholder="חיפוש לפי שם, מייל או טלפון" aria-label="חיפוש לקוח" value={find} onChange={setFind} found={matches.length} />
            <select id="mp-account" required value={f.account_id} onChange={(e) => setF((x) => ({ ...x, account_id: e.target.value, game_id: '' }))} size={Math.min(6, Math.max(matches.length, 2))}>
              {matches.map((a) => <option key={a.id} value={a.id}>{a.name} · {a.email}</option>)}
            </select>
          </div>
        )}
        <div className="field">
          <label htmlFor="mp-product">חבילה</label>
          <select id="mp-product" required value={f.product_id} onChange={pickProduct}>
            <option value="" disabled>בחרו חבילה</option>
            {products.map((p) => <option key={p.id} value={p.id}>{p.name} · {shekel(p.price_agorot)}{p.active ? '' : ' (לא פעילה)'}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="mp-amount">הסכום ששולם (₪)</label>
          <input type="number" id="mp-amount" min="0" step="0.01" required dir="ltr" value={f.amount} onChange={set('amount')} />
          {product && Number(f.amount) * 100 < product.price_agorot && <p className="hint">ההפרש ממחיר החבילה יירשם כהנחה.</p>}
        </div>
        <div className="field">
          <label htmlFor="mp-method">אמצעי תשלום</label>
          <select id="mp-method" value={f.pay_method} onChange={set('pay_method')}>
            {Object.entries(PAY_METHOD).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="mp-ref">מספר אסמכתא {needsProof ? <small className="muted">(או צילום)</small> : <small className="muted">(לא חובה)</small>}</label>
          <input type="text" id="mp-ref" dir="ltr" maxLength={120} value={f.ref} onChange={set('ref')} />
        </div>
        <div className="field">
          <label htmlFor="mp-file">צילום האישור <small className="muted">(תמונה או PDF, עד 8MB)</small></label>
          <input type="file" id="mp-file" accept="image/jpeg,image/png,image/webp,image/gif,application/pdf" onChange={(e) => setFile(e.target.files[0] || null)} />
        </div>
        {product && product.kind === 'event' && f.account_id && (
          <div className="field field-wide">
            <label htmlFor="mp-game">קישור למשחק</label>
            <GameSelect id="mp-game" games={games} value={f.game_id} onChange={(v) => setF((x) => ({ ...x, game_id: v }))} />
            <p className="hint">משחק שעוד לא הופעל – הכרטיס נשמר לו, והתוקף מתחיל כשהלקוח פותח את הלובי.</p>
          </div>
        )}
        <div className="field field-wide">
          <label htmlFor="mp-note">הערה <small className="muted">(פנימית)</small></label>
          <input type="text" id="mp-note" maxLength={300} value={f.note} onChange={set('note')} />
        </div>
      </div>
    </Modal>
  );
}

// קישור כרטיס אירוע קיים למשחק של אותו לקוח
export function LinkGameDialog({ purchase, onClose, onSaved }) {
  const toast = useToast();
  const [gameId, setGameId] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const games = useAccountGames(purchase?.account_id);
  useEffect(() => { setGameId(''); setError(''); }, [purchase]);

  const submit = async () => {
    if (!gameId) { setError('בחרו משחק'); return; }
    setBusy(true);
    try {
      await api(`/api/admin/purchases/${purchase.id}/link-game`, { method: 'POST', body: { game_id: Number(gameId) } });
      toast(`רכישה #${purchase.id} קושרה למשחק #${gameId}`);
      onSaved();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={Boolean(purchase)} title={purchase ? `קישור רכישה #${purchase.id} למשחק` : ''} onClose={onClose} onSubmit={submit}
      footer={<>
        <button type="submit" className="btn btn-primary" disabled={busy || !gameId}>קישור</button>
        <button type="button" className="btn btn-ghost" onClick={onClose}>ביטול</button>
      </>}>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      {purchase && (
        <>
          <p>{purchase.product_name} · עד {purchase.max_players} משתתפים</p>
          <div className="field">
            <label htmlFor="lg-game">המשחק</label>
            <GameSelect id="lg-game" games={games} value={gameId} onChange={setGameId} optional={false} />
          </div>
          <p className="hint">משחק שעוד לא הופעל – הכרטיס נשמר לו. משחק שכבר רץ – הקישור לתיעוד, ומגבלת המשתתפים עוברת לזו של הכרטיס.</p>
        </>
      )}
    </Modal>
  );
}
