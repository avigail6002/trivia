import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';

// חלון אישור מעוצב במקום confirm() של הדפדפן.
// const confirm = useConfirm();
// if (!(await confirm({ title: 'מחיקה', text: '...', ok: 'מחק', tone: 'danger' }))) return;
// אפשר להוסיף כפתור נוסף: extra: { label: 'שמור וצא', value: 'save' } – ואז מוחזר 'save'.
// tone: 'danger' (אדום) | 'warn' (כתום) | 'info' (כחול)
// body: תוכן נוסף (רשימה, פרטים) שמוצג מתחת לטקסט

const ConfirmContext = createContext(async () => false);

const ICONS = { danger: '🗑', warn: '⚠', info: '❔' };

export function ConfirmProvider({ children }) {
  const [req, setReq] = useState(null);
  const resolver = useRef(null);

  const confirm = useCallback((opts) => new Promise((resolve) => {
    resolver.current?.(false);
    resolver.current = resolve;
    setReq(typeof opts === 'string' ? { text: opts } : opts);
  }), []);

  const finish = (value) => {
    resolver.current?.(value);
    resolver.current = null;
    setReq(null);
  };

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {req && <ConfirmBox req={req} onDone={finish} />}
    </ConfirmContext.Provider>
  );
}

export const useConfirm = () => useContext(ConfirmContext);

function ConfirmBox({ req, onDone: finish }) {
  const ref = useRef(null);
  const [closing, setClosing] = useState(false);
  // סגירה בדעיכה: התשובה נמסרת אחרי שהאנימציה הסתיימה
  const onDone = (value) => {
    if (closing) return;
    setClosing(true);
    setTimeout(() => finish(value), 180);
  };
  const cancelRef = useRef(null);
  const tone = req.tone || 'warn';

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    cancelRef.current?.focus();
  }, []);

  return (
    <dialog
      ref={ref}
      className={`confirm-dialog is-${tone}${closing ? ' is-closing' : ''}`}
      onCancel={(e) => { e.preventDefault(); onDone(false); }}
      onClick={(e) => { if (e.target === ref.current) onDone(false); }}
    >
      <div className="confirm-in">
        <div className="confirm-ic" aria-hidden>{req.icon || ICONS[tone] || ICONS.warn}</div>
        {req.title && <h2>{req.title}</h2>}
        {req.text && <p>{req.text}</p>}
        {req.body && <div className="confirm-body">{req.body}</div>}
        <div className="confirm-foot">
          <button type="button" className={`btn confirm-ok is-${tone}`} onClick={() => onDone(true)}>
            {req.ok || 'אישור'}
          </button>
          {req.extra && (
            <button type="button" className="btn btn-outline" onClick={() => onDone(req.extra.value)}>
              {req.extra.label}
            </button>
          )}
          <button type="button" ref={cancelRef} className="btn btn-outline" onClick={() => onDone(false)}>
            {req.cancel || 'ביטול'}
          </button>
        </div>
      </div>
    </dialog>
  );
}
