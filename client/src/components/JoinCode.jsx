// קוד ההצטרפות של משחק. משחק נעול (אין זכאות להפעלה) – השרת לא שולח את הקוד, ומוצג מנעול
export default function JoinCode({ code }) {
  if (code == null || code === '') {
    return <span className="code-chip is-locked" title="הקוד ייחשף אחרי תשלום או הזנת קוד קופון">🔒</span>;
  }
  return <span className="code-chip">{code}</span>;
}
