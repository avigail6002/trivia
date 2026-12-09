import { useEffect, useRef } from 'react';

// חלון קופץ מעוצב. open שולט אם הוא מוצג, onClose נקרא בסגירה (גם במקש Esc)
export default function Modal({ open, title, onClose, onSubmit, footer, children, wide = false, className = '' }) {
  const ref = useRef(null);

  useEffect(() => {
    const dialog = ref.current;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const handleSubmit = (e) => {
    e.preventDefault();
    onSubmit?.(e);
  };

  return (
    <dialog ref={ref} className={[wide && 'wide', className].filter(Boolean).join(' ')} onCancel={(e) => { e.preventDefault(); onClose(); }}>
      {open && (
        <form onSubmit={handleSubmit}>
          <div className="dialog-head">
            <h2>{title}</h2>
            <button type="button" className="close" onClick={onClose} aria-label="סגירה">×</button>
          </div>
          <div className="dialog-body">{children}</div>
          <div className="dialog-foot">{footer}</div>
        </form>
      )}
    </dialog>
  );
}
