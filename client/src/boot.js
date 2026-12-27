import { useEffect, useState } from 'react';

// נתוני הפתיחה של דף (מצב הכניסה, מצב האתר, תוכן דף הנחיתה, המחירים) – בלי הבהוב:
// - בטעינה הראשונה: מה שהשרת הכניס לתוך index.html (services/boot.js) – מוצג מיד, בלי בקשה
// - בכניסה חוזרת לדף (ניווט בתוך האתר): הערך האחרון שנטען מוצג מיד, ובקשה ברקע מרעננת אותו
// - אין עדיין כלום: undefined עד שהבקשה חוזרת, ו-null אם היא נכשלה
const cache = new Map();
const fresh = new Set();   // ערכים שהגיעו בתוך הדף ועוד לא הוצגו – טריים, אין צורך לבקש אותם שוב

try {
  const el = document.getElementById('boot-data');
  for (const [key, value] of Object.entries(el ? JSON.parse(el.textContent) : {})) {
    cache.set(key, value);
    fresh.add(key);
  }
} catch { /* נתוני פתיחה פגומים – הדף יטען הכול מהשרת */ }

// בשביל מצב הכניסה (auth.jsx), שמנהל את הטעינה בעצמו: הערך שבתוך הדף (undefined – אין),
// ו-takeFresh – true בפעם הראשונה בלבד, כשהערך עדיין טרי ואין צורך לבקש אותו מהשרת
export const bootValue = (key) => cache.get(key);
export const takeFresh = (key) => fresh.delete(key);

// טעינה מוקדמת למטמון (כשעומדים על קישור או נוגעים בו) – הדף שייפתח מוצג מיד עם התוכן המעודכן
export function prefetchPublic(key, url) {
  if (cache.has(key)) return;
  fetch(url, { headers: { Accept: 'application/json' } })
    .then((r) => (r.ok ? r.json() : null)).then((d) => { if (d && !cache.has(key)) cache.set(key, d); }).catch(() => {});
}

export function usePublicData(key, url) {
  const [value, setValue] = useState(() => cache.get(key));
  useEffect(() => {
    if (fresh.delete(key)) return undefined;
    let alive = true;
    fetch(url, { headers: { Accept: 'application/json' } })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d) => { cache.set(key, d); if (alive) setValue(d); })
      .catch(() => { if (alive && !cache.has(key)) setValue(null); });
    return () => { alive = false; };
  }, [key, url]);
  return value;
}
