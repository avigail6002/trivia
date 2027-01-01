import { useState } from 'react';
import { useAuth } from '../auth.jsx';
import Modal from './Modal.jsx';
import WaitPage, { waitText } from '../screen/WaitPage.jsx';
import WAIT_PAGE from '../../../shared/wait-page.json';

const KINDS = [['before', 'לפני ההתחלה'], ['break', 'עצירה באמצע'], ['end', 'סיום המשחק']];

// דף ההמתנה בלוח ההפעלה – במשחק רגיל (pages/Host.jsx) ובמשחק של מוסד (big/BigHost.jsx).
// act(action, body) – שליחת פעולה של הלוח; הטקסטים נשמרים עם המשחק
export default function WaitBar({ state, busy, act, hotkey = false }) {
  const [form, setForm] = useState(null);   // null = העריכה סגורה
  const [kind, setKind] = useState('before');
  const { isAdmin } = useAuth();
  const { game, wait } = state;
  const now = game.status === 'ended' ? 'end' : state.chapter ? 'break' : 'before';
  const name = now === 'end' ? 'מסך סיום' : 'דף המתנה';
  const about = { before: 'לזמן ההתארגנות. השחקנים יכולים להצטרף בינתיים', break: 'עוצר את המשחק, וממשיכים מאותו מקום', end: 'תודה ופרידה, אחרי המנצחים' }[now];
  const edit = (e) => {
    e.currentTarget.blur();   // שהרווח אחרי הסגירה יפעיל את הכפתור הראשי, ולא יפתח שוב את העריכה
    const page = game.settings?.wait;
    setForm({ before: waitText(page, 'before'), break: waitText(page, 'break'), end: waitText(page, 'end'), join: page?.join !== false, site: page?.site !== false });
    setKind(now);
  };
  const close = () => setForm(null);
  const save = async (show) => { await act('wait', { page: form, ...(show ? { show: true } : {}) }); close(); };
  const put = (key) => (e) => setForm({ ...form, [kind]: { ...form[kind], [key]: e.target.value } });
  return (
    <div className={`wait-bar ${wait ? 'is-on' : ''}`}>
      <div>
        <b>{name}</b>
        <small>{wait ? 'מוצג עכשיו על המסך' : about}</small>
      </div>
      <button type="button" className="btn btn-ghost btn-sm" onClick={edit}>עריכה</button>
      {/* בסוף המשחק ההצגה וההורדה הן הכפתור הראשי עצמו */}
      {now !== 'end' && <button type="button" className={`btn btn-sm ${wait ? 'btn-primary' : 'btn-outline'}`} disabled={busy} onClick={(e) => { e.currentTarget.blur(); act('wait', { show: !wait }); }}>
        {wait ? 'הורדה מהמסך' : 'הצגה על המסך'}{hotkey && <> <kbd>W</kbd></>}
      </button>}
      <Modal
        open={Boolean(form)} wide title="דף ההמתנה ומסך הסיום" onClose={close} onSubmit={() => save(false)}
        footer={<>
          <button type="submit" className="btn btn-primary" disabled={busy}>שמירה</button>
          {!wait && <button type="button" className="btn btn-outline" disabled={busy} onClick={() => save(true)}>שמירה והצגה על המסך</button>}
          <button type="button" className="btn btn-ghost" onClick={close}>ביטול</button>
        </>}
      >
        {form && (
          <div className="wait-edit">
            <div className="seg" role="group" aria-label="איזה דף לערוך">
              {KINDS.map(([k, label]) => <button key={k} type="button" className={kind === k ? 'on' : ''} aria-pressed={kind === k} onClick={() => setKind(k)}>{label}</button>)}
            </div>
            <div className="wait-preview"><WaitPage kind={kind} settings={{ ...game.settings, wait: form }} phone={state.yemotPhone} code={game.join_code} /></div>
            <div className="wait-fields">
              <label className="field"><span>כותרת</span><input type="text" maxLength={WAIT_PAGE.title_max} value={form[kind].title} placeholder={WAIT_PAGE[kind].title} onChange={put('title')} /></label>
              <label className="field"><span>טקסט</span><textarea rows={2} maxLength={WAIT_PAGE.text_max} value={form[kind].text} onChange={put('text')} /></label>
              {kind === 'before' && <label className="check-line"><input type="checkbox" checked={form.join} onChange={(e) => setForm({ ...form, join: e.target.checked })} /> להציג את הטלפון והקוד להצטרפות</label>}
              {kind === 'end' && isAdmin && <label className="check-line"><input type="checkbox" checked={form.site} onChange={(e) => setForm({ ...form, site: e.target.checked })} /> להציג בקטנה את כתובת האתר</label>}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

export function WaitNote({ wait }) {
  if (wait.kind === 'end') return <><b>מסך הסיום מוצג.</b> אפשר לחזור ממנו למנצחים.</>;
  return wait.froze ? <><b>דף ההמתנה על המסך, והמשחק עצור.</b> כשמורידים אותו ממשיכים בדיוק מאותה נקודה.</>
    : <><b>דף ההמתנה על המסך.</b> {wait.kind === 'before' ? 'השחקנים יכולים להתקשר ולהצטרף בינתיים.' : 'המשחק הוקפא עוד קודם, ויישאר מוקפא גם אחריו.'}</>;
}
