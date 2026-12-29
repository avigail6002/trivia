import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router';
import { useConfirm } from './ConfirmDialog.jsx';

// שינויים שלא נשמרו בטופס: לחיצה על קישור פנימי (תפריט, לוגו...) פותחת אזהרה, וסגירת הלשונית – אזהרה של הדפדפן.
// האזנה בשלב ה-capture על document – לפני ש-Link / NavLink של react-router מנווטים
export function useUnsaved(dirty) {
  const confirm = useConfirm();
  const navigate = useNavigate();
  const leave = useRef(null);
  leave.current = async (to) => {
    const ok = await confirm({
      title: 'יש שינויים שלא נשמרו', text: 'לצאת בלי לשמור? השינויים יאבדו.', ok: 'לצאת בלי לשמור', cancel: 'להישאר', tone: 'warn',
    });
    if (ok) navigate(to);
  };
  useEffect(() => {
    if (!dirty) return undefined;
    const onClick = (e) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = e.target.closest?.('a[href]');
      if (!a || (a.target && a.target !== '_self') || a.hasAttribute('download')) return;
      const url = new URL(a.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      if (url.pathname + url.search === window.location.pathname + window.location.search) return;
      e.preventDefault();
      e.stopPropagation();
      leave.current(url.pathname + url.search + url.hash);
    };
    const onUnload = (e) => { e.preventDefault(); e.returnValue = ''; };
    document.addEventListener('click', onClick, true);
    window.addEventListener('beforeunload', onUnload);
    return () => {
      document.removeEventListener('click', onClick, true);
      window.removeEventListener('beforeunload', onUnload);
    };
  }, [dirty]);
}
