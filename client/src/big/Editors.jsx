import { useState } from 'react';
import { api } from '../api.js';
import { useConfirm } from '../components/ConfirmDialog.jsx';
import { useToast } from '../components/Toast.jsx';

// מי יכול לערוך את המשחק (המנהלת בלבד): מוסיפים מייל, וההזמנה נשלחת עם קישור אישי
export default function Editors({ game: g, onChange }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [text, setText] = useState('');
  const [links, setLinks] = useState({});    // מייל → הקישור שנוצר עכשיו (לא נשמר בשרת)
  const [busy, setBusy] = useState(false);

  const send = async (emails) => {
    setBusy(true);
    try {
      const r = await api(`/api/big/${g.id}/editors`, { method: 'POST', body: { emails } });
      onChange(r.view);
      setText('');
      setLinks((x) => ({ ...x, ...Object.fromEntries(r.links.map((l) => [l.email, l.url])) }));
      const failed = r.links.filter((l) => !l.sent);
      if (failed.length) toast('ההרשאה נוספה, אבל המייל לא נשלח. אפשר להעתיק את הקישור ולשלוח בעצמך', 'error');
      else toast(!r.links.length ? 'כבר יש הרשאה לכתובת הזו' : r.links.length === 1 ? 'ההזמנה נשלחה' : 'ההזמנות נשלחו');
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };
  const remove = async (e) => {
    if (!(await confirm({ title: 'לבטל את הרשאת העריכה?', text: `מ-${e.email} כבר לא יהיה אפשר להיכנס למשחק. מה שנערך עד עכשיו יישאר.`, ok: 'ביטול ההרשאה', cancel: 'חזרה', tone: 'danger' }))) return;
    try { onChange(await api(`/api/big/${g.id}/editors/${e.id}`, { method: 'DELETE' })); } catch (err) { toast(err.message, 'error'); }
  };
  const copy = (url) => navigator.clipboard.writeText(url).then(() => toast('הקישור הועתק'), () => window.prompt('העתקת הקישור', url));

  return (
    <section className="card big-editors">
      <h2>מי יכול לערוך</h2>
      <p className="subtitle">הרשאה לקבוצות, לשחקנים ולשאלות של המשחק הזה בלבד. היצירה, השיתוף וההפעלה נשארים אצלך.</p>
      <form onSubmit={(e) => { e.preventDefault(); send([text]); }}>
        <label className="sr-only" htmlFor="ed-mail">כתובת מייל</label>
        <input id="ed-mail" type="text" inputMode="email" dir="ltr" placeholder="name@example.com" value={text} onChange={(e) => setText(e.target.value)} />
        <button type="submit" className="btn btn-primary" disabled={busy || !text.trim()}>{busy ? 'שולח…' : 'שליחת הזמנה'}</button>
      </form>
      {g.editors.length > 0 && (
        <ul>
          {g.editors.map((e) => (
            <li key={e.id}>
              <span><b dir="ltr">{e.email}</b><small>{e.joined ? `${e.name ? `${e.name}, ` : ''}יכול לערוך` : e.expired ? 'ההזמנה פגה' : 'ממתין לכניסה מהמייל'}</small></span>
              {!e.joined && links[e.email] && <button type="button" className="btn btn-outline btn-sm" onClick={() => copy(links[e.email])}>העתקת הקישור</button>}
              {!e.joined && <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => send([e.email])}>הזמנה חדשה</button>}
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => remove(e)}>ביטול</button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
