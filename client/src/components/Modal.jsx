import { useEffect, useRef, useState } from 'react';

// משך אנימציית הסגירה (תואם ל-dlg-out ב-classic.css)
export const DIALOG_CLOSE_MS = 200;

// חלון קופץ מעוצב. open שולט אם הוא מוצג, onClose נקרא בסגירה (גם במקש Esc)
// נפתח ונסגר בדעיכה עדינה: בסגירה התוכן נשאר עד שהאנימציה מסתיימת
export default function Modal({ open, title, onClose, onSubmit, footer, children, wide = false, className = '' }) {
  const ref = useRef(null);
  const [rendered, setRendered] = useState(open);
  const [closing, setClosing] = useState(false);
  // בזמן הסגירה מוצג התוכן האחרון (ההורה כבר עשוי לאפס את הנתונים שמהם נבנה)
  const last = useRef({ title, children, footer });
  if (open) last.current = { title, children, footer };
  const view = open ? { title, children, footer } : last.current;

  useEffect(() => {
    const dialog = ref.current;
    if (open) {
      setRendered(true);
      setClosing(false);
      if (!dialog.open) dialog.showModal();
      return undefined;
    }
    if (!dialog.open) { setRendered(false); return undefined; }
    setClosing(true);
    const t = setTimeout(() => {
      dialog.close();
      setClosing(false);
      setRendered(false);
    }, DIALOG_CLOSE_MS);
    return () => clearTimeout(t);
  }, [open]);

  const handleSubmit = (e) => {
    e.preventDefault();
    onSubmit?.(e);
  };

  const cls = [wide && 'wide', className, closing && 'is-closing'].filter(Boolean).join(' ');
  return (
    <dialog ref={ref} className={cls} onCancel={(e) => { e.preventDefault(); onClose(); }}>
      {rendered && (
        <form onSubmit={handleSubmit}>
          <div className="dialog-head">
            <h2>{view.title}</h2>
            <button type="button" className="close" onClick={onClose} aria-label="סגירה">×</button>
          </div>
          <div className="dialog-body">{view.children}</div>
          <div className="dialog-foot">{view.footer}</div>
        </form>
      )}
    </dialog>
  );
}
