import { useState } from 'react';
import { api } from '../api.js';
import Modal from './Modal.jsx';
import { useToast } from './Toast.jsx';
import WaitEdit from './WaitEdit.jsx';

const KINDS = ['before', 'break'];   // מסך הסיום נערך רק בנוסח הכללי

// דף ההמתנה בלוח ההפעלה – במשחק רגיל (pages/Host.jsx) ובמשחק של מוסד (big/BigHost.jsx).
// act(action, body) – שליחת פעולה של הלוח; הטקסטים נשמרים עם המשחק, והנוסח הכללי לכל המשחקים נערך ב-manage/WaitPages.jsx
export default function WaitBar({ state, busy, act, hotkey = false }) {
  const [form, setForm] = useState(null);   // null = העריכה סגורה
  const [kind, setKind] = useState('before');
  const [from, setFrom] = useState(null);   // { base: הנוסח הכללי, uploads: רקעים שהועלו }
  const toast = useToast();
  const { game, wait } = state;
  const now = state.chapter ? 'break' : 'before';
  const about = { before: 'לזמן ההתארגנות. השחקנים יכולים להצטרף בינתיים', break: 'עוצר את המשחק, וממשיכים מאותו מקום' }[now];
  const edit = async (e) => {
    e.currentTarget.blur();   // שהרווח אחרי הסגירה יפעיל את הכפתור הראשי, ולא יפתח שוב את העריכה
    try { setFrom(await api(`/api/games/${game.id}/wait`)); } catch (err) { toast(err.message, 'error'); return; }
    setForm(state.wait_page);
    setKind(now);
  };
  const close = () => setForm(null);
  const save = async (show) => { await act('wait', { page: form, ...(show ? { show: true } : {}) }); close(); };
  return (
    <div className={`wait-bar ${wait ? 'is-on' : ''}`}>
      <div>
        <b>דף המתנה</b>
        <small>{wait ? 'מוצג עכשיו על המסך' : about}</small>
      </div>
      <button type="button" className="btn btn-ghost btn-sm" onClick={edit}>עריכה</button>
      <button type="button" className={`btn btn-sm ${wait ? 'btn-primary' : 'btn-outline'}`} disabled={busy} onClick={(e) => { e.currentTarget.blur(); act('wait', { show: !wait }); }}>
        {wait ? 'הורדה מהמסך' : 'הצגה על המסך'}{hotkey && <> <kbd>W</kbd></>}
      </button>
      <Modal
        open={Boolean(form)} wide title="דף ההמתנה" onClose={close} onSubmit={() => save(false)}
        footer={<>
          <button type="submit" className="btn btn-primary" disabled={busy}>שמירה</button>
          {!wait && <button type="button" className="btn btn-outline" disabled={busy} onClick={() => save(true)}>שמירה והצגה על המסך</button>}
          <button type="button" className="btn btn-ghost" onClick={close}>ביטול</button>
        </>}
      >
        {form && <WaitEdit kinds={KINDS} form={form} onChange={setForm} kind={kind} onKind={setKind} base={from.base} uploads={from.uploads} baseName="לנוסח הכללי" settings={game.settings} phone={state.yemotPhone} code={game.join_code} />}
      </Modal>
    </div>
  );
}

export function WaitNote({ wait }) {
  if (wait.kind === 'end') return <><b>מסך הסיום מוצג.</b> אפשר לחזור ממנו למנצחים.</>;
  return wait.froze ? <><b>דף ההמתנה על המסך, והמשחק עצור.</b> כשמורידים אותו ממשיכים בדיוק מאותה נקודה.</>
    : <><b>דף ההמתנה על המסך.</b> {wait.kind === 'before' ? 'השחקנים יכולים להתקשר ולהצטרף בינתיים.' : 'המשחק הוקפא עוד קודם, ויישאר מוקפא גם אחריו.'}</>;
}
