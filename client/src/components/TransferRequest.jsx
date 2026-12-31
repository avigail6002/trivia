import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { api } from '../api.js';
import { useToast } from './Toast.jsx';
import Modal from './Modal.jsx';
import { PRODUCT_KIND, shekel, validityText } from './format.js';
import { max_players as MAX_PLAYERS } from '../../../shared/game-limits.json';

// חבילה בתשלום בהעברה בנקאית (coupon_only): אין סליקה באתר.
// הלקוח שולח בקשה (פנייה) ← מקבל פרטי חשבון ← מעביר ומצרף אסמכתא לפנייה ← אחרי האישור מקבל קוד קופון אישי שמפעיל את החבילה

export const TRANSFER_STEPS = [
  { title: 'שולחים בקשה', text: 'בוחרים חבילה וכותבים לכמה משתתפים. הבקשה נפתחת כפנייה באתר.' },
  { title: 'מקבלים פרטים להעברה', text: 'נשלח לכם את פרטי החשבון להעברה בתשובה לפנייה, וגם במייל.' },
  { title: 'מעבירים ומצרפים אסמכתא', text: 'אחרי ההעברה מצרפים לפנייה צילום מסך או PDF של אישור ההעברה.' },
  { title: 'מקבלים קוד קופון', text: 'כשנאשר שהתשלום התקבל, נשלח לכם קוד קופון אישי. מזינים אותו ב"פתיחת הלובי" או בדף "החשבון שלי", והחבילה מופעלת.' },
];

// ההסבר בארבעה שלבים. current – השלב שהלקוח נמצא בו (1–4), להדגשה
// grid – כרטיסים קטנים 2×2 (בחלון הבחירה, כדי שהחלון כולו ייכנס במסך בלי גלילה)
export function TransferSteps({ current = 0, compact = false, grid = false }) {
  return (
    <ol className={`transfer-steps ${compact ? 'is-compact' : ''} ${grid ? 'is-grid' : ''}`}>
      {TRANSFER_STEPS.map((s, i) => (
        <li key={s.title} className={current === i + 1 ? 'is-current' : current > i + 1 ? 'is-done' : ''}>
          <span className="transfer-step-num" aria-hidden="true">{current > i + 1 ? '✓' : i + 1}</span>
          <div>
            <b>{s.title}</b>
            {!compact && <p>{s.text}</p>}
          </div>
        </li>
      ))}
    </ol>
  );
}

// חלון "בחירה בחבילה": ההסבר וטופס הבקשה. product – החבילה שנבחרה (null = סגור)
export function TransferRequestDialog({ product, onClose, onHaveCode }) {
  const navigate = useNavigate();
  const toast = useToast();
  const [players, setPlayers] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!product) return;
    setPlayers(String(product.max_players || ''));
    setNote('');
    setError('');
  }, [product]);

  const submit = async () => {
    const n = Number(players);
    if (!Number.isInteger(n) || n < 1) { setError('נא לכתוב לכמה משתתפים'); return; }
    setError('');
    setBusy(true);
    try {
      const body = note.trim()
        ? `אני רוצה לרכוש את החבילה "${product.name}" עד ${n} משתתפים.\n\n${note.trim()}`
        : '';
      const { ticket } = await api('/api/tickets', { method: 'POST', body: { product_id: product.id, players: n, body } });
      toast('הבקשה נשלחה! נחזור אליך עם פרטי ההעברה');
      onClose();
      navigate(`/tickets/${ticket.id}`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={Boolean(product)} wide className="transfer-dialog" title={product ? `בחירה בחבילה: ${product.name}` : ''} onClose={onClose} onSubmit={submit}
      footer={<>
        <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'שולח…' : 'שליחת הבקשה'}</button>
        {onHaveCode && <button type="button" className="btn btn-outline" onClick={onHaveCode}>כבר יש לי קוד קופון</button>}
        <button type="button" className="btn btn-ghost" onClick={onClose}>ביטול</button>
      </>}
    >
      {product && (
        <>
          <div className="transfer-product">
            <div>
              <b>{product.name}</b>
              <span className="sub-note">
                {PRODUCT_KIND[product.kind] || product.kind}{validityText(product) ? ` · ${validityText(product)}` : ''}
              </span>
            </div>
            <span className="transfer-price">{shekel(product.price_agorot)}</span>
          </div>
          <p className="transfer-lead">
            <b>התשלום על החבילה הזו בהעברה בנקאית</b>, ולא בכרטיס אשראי באתר. ככה זה עובד:
          </p>
          <TransferSteps current={1} grid />
          {error && <div className="alert alert-error" role="alert">{error}</div>}
          <div className="transfer-fields">
            <div className="field">
              <label htmlFor="tr-players">לכמה משתתפים?</label>
              <input type="number" id="tr-players" min={1} max={MAX_PLAYERS} required value={players} onChange={(e) => setPlayers(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="tr-note">משהו נוסף? <small className="muted">(לא חובה)</small></label>
              <textarea id="tr-note" rows={2} maxLength={3000} value={note} placeholder="תאריך האירוע, שם על החשבונית…" onChange={(e) => setNote(e.target.value)} />
            </div>
          </div>
        </>
      )}
    </Modal>
  );
}
