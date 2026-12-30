import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import Loading from './Loading.jsx';

// רשימות ארוכות באזור הניהול: טעינה בעמודים, ועמוד נוסף אוטומטית כשגוללים לסוף הרשימה (<LoadMore />)

export const PAGE_SIZE = 50;

const withPage = (url, limit, offset) => `${url}${url.includes('?') ? '&' : '?'}limit=${limit}&offset=${offset}`;

// url – כתובת ה-API עם הסינון (בלי limit / offset). כשהיא משתנה – טוענים מהתחלה. null – לא טוענים.
// delay – השהיה לפני הטעינה (הקלדה בחיפוש). השרת מחזיר { items, more, ...שדות נוספים (מונים, סכומים) }
// מחזיר: data – התשובה האחרונה עם כל השורות שנטענו עד עכשיו (null עד הטעינה הראשונה), items, more,
// loading – טעינה של עמוד נוסף, loadMore, reload
export function usePaged(url, { delay = 0, onError } = {}) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);   // עמוד נוסף בדרך
  const [failed, setFailed] = useState(false);   // עמוד נוסף נכשל – לא מנסים שוב אוטומטית (רק בלחיצה)
  const busy = useRef(false);   // כמו loading, מיידי – שתי קריאות צמודות לא יטענו את אותו עמוד פעמיים
  const run = useRef(0);        // מספר הטעינה מהתחלה – תשובה של סינון קודם נזרקת
  const ready = useRef(0);      // הטעינה שהשורות המוצגות שייכות לה – עמוד נוסף רק כשהן של הסינון הנוכחי
  const errRef = useRef(onError);
  errRef.current = onError;
  const dataRef = useRef(null);
  dataRef.current = data;

  const setBusy = (v) => { busy.current = v; setLoading(v); };

  // limit – כמה שורות לטעון מההתחלה (רענון אחרי שינוי: אותה כמות שכבר מוצגת, כדי לא לקפוץ לראש הרשימה)
  const loadFirst = useCallback((limit = PAGE_SIZE) => {
    if (url == null) return Promise.resolve();
    const id = ++run.current;
    setBusy(false);   // עמוד נוסף של הסינון הקודם – כבר לא רלוונטי
    setFailed(false);
    return api(withPage(url, limit, 0))
      .then((r) => { if (id === run.current) { ready.current = id; setData(r); } })
      .catch((e) => { if (id === run.current) errRef.current?.(e.message); });
  }, [url]);

  useEffect(() => {
    const t = setTimeout(() => loadFirst(), delay);
    return () => clearTimeout(t);
  }, [loadFirst, delay]);

  const loadMore = useCallback(() => {
    const cur = dataRef.current;
    if (!cur?.more || busy.current || url == null || ready.current !== run.current) return;
    const id = run.current;
    setBusy(true);
    setFailed(false);
    api(withPage(url, PAGE_SIZE, cur.items.length))
      .then((r) => {
        if (id !== run.current) return;
        // שורה שנוספה בינתיים בראש הרשימה מזיזה את העמודים – לא מציגים אותה פעמיים
        setData((d) => {
          const seen = new Set(d.items.map((x) => x.id));
          return { ...d, items: [...d.items, ...r.items.filter((x) => !seen.has(x.id))], more: r.more };
        });
      })
      .catch((e) => { if (id === run.current) { setFailed(true); errRef.current?.(e.message); } })
      .finally(() => { if (id === run.current) setBusy(false); });
  }, [url]);

  const reload = useCallback(() => loadFirst(Math.min(Math.max(dataRef.current?.items.length || 0, PAGE_SIZE), 500)), [loadFirst]);

  return { data, items: data?.items || null, more: Boolean(data?.more), loading, failed, loadMore, reload };
}

// רשימה שכבר נטענה כולה (למשל קופונים): מציגים חלק, ועוד חלק בגלילה – כדי שהדף לא ייתקע על אלפי שורות.
// reset – כשמשתנה (סינון), חוזרים לחלק הראשון
export function useReveal(list, reset) {
  const [n, setN] = useState(PAGE_SIZE);
  useEffect(() => { setN(PAGE_SIZE); }, [reset]);
  const loadMore = useCallback(() => setN((x) => x + PAGE_SIZE), []);
  const all = list || [];
  return { items: all.slice(0, n), more: all.length > n, loading: false, loadMore };
}

// סוף הרשימה: כשהוא נכנס לתצוגה (או קרוב אליה) – טוענים עוד. גם כפתור, למקרה שהגלילה לא הפעילה (ולמקלדת)
// count / total – "X מתוך Y" (total לא חובה)
export function LoadMore({ more, loading, failed = false, loadMore, count, total }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !more || loading || failed || typeof IntersectionObserver === 'undefined') return undefined;
    // נוצר מחדש אחרי כל עמוד: אם סוף הרשימה עדיין בתצוגה (עמוד קצר / מסך גבוה) – טוענים מיד עוד אחד
    const io = new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) loadMore(); }, { rootMargin: '600px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, [more, loading, failed, loadMore, count]);

  if (!more && !loading && total == null) return null;
  return (
    <div ref={ref} className="table-foot load-more" aria-live="polite">
      {count != null && <span className="hint">{total != null ? `${count} מתוך ${total}` : `${count} מוצגים`}</span>}
      {loading ? <Loading inline label="טוען עוד…" />
        : more && <button type="button" className="btn btn-ghost btn-sm" onClick={loadMore}>{failed ? 'לנסות שוב' : 'עוד'}</button>}
    </div>
  );
}
