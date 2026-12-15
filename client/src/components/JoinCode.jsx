// קוד ההצטרפות של משחק. משחק נעול (אין זכאות להפעלה) – השרת לא שולח את הקוד, ומוצג מנעול
// keys – כל ספרה על "מקש" משלה (כרטיס המשחק)
export default function JoinCode({ code, keys = false }) {
  if (code == null || code === '') {
    return <span className="code-chip is-locked" title="הקוד ייחשף אחרי תשלום או הזנת קוד קופון">🔒</span>;
  }
  if (keys) {
    return (
      <span className="code-keys" dir="ltr" role="img" aria-label={`קוד ${code}`}>
        {[...String(code)].map((c, i) => <span key={i} aria-hidden="true">{c}</span>)}
      </span>
    );
  }
  return <span className="code-chip">{code}</span>;
}
