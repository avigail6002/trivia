import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useToast } from '../components/Toast.jsx';
import Modal from '../components/Modal.jsx';

const NEW = 'new';

// שיוך שאלות מהמאגר הכללי לרשימת שאלות (קיימת או חדשה). questions: null = סגור
export default function AddToPack({ questions, packs, onClose, onDone }) {
  const toast = useToast();
  const lists = packs.filter((p) => p.kind === 'list');
  const [to, setTo] = useState('');
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const open = Boolean(questions?.length);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (open) { setTo(lists.length ? String(lists[0].id) : NEW); setTitle(''); } }, [open]);
  const n = questions?.length || 0;

  const submit = async () => {
    setBusy(true);
    try {
      // רשימה חדשה נוצרת לא מפורסמת – כדי שאפשר יהיה לעבור עליה לפני שהלקוחות רואים אותה
      const pack = to === NEW ? await api('/api/admin/ideas', { method: 'POST', body: { title: title.trim(), description: '', category: '', active: false } }) : lists.find((p) => String(p.id) === to);
      const r = await api(`/api/admin/ideas/${pack.id}/questions`, { method: 'POST', body: { from_library_ids: questions.map((q) => q.id) } });
      toast(`${r.added === 1 ? 'שאלה אחת נוספה' : `${r.added} שאלות נוספו`} לרשימה "${pack.title}"${r.skipped ? ` (${r.skipped} כבר היו בה)` : ''}`);
      onDone();
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} title={n === 1 ? 'שיוך השאלה לרשימה' : `שיוך ${n} שאלות לרשימה`} onClose={onClose} onSubmit={submit}
      footer={<>
        <button type="submit" className="btn btn-primary" disabled={busy || !to || (to === NEW && !title.trim())}>שיוך</button>
        <button type="button" className="btn btn-ghost" onClick={onClose}>ביטול</button>
      </>}>
      <div className="field">
        <label htmlFor="atp-to">רשימת שאלות</label>
        <select id="atp-to" value={to} onChange={(e) => setTo(e.target.value)}>
          {lists.map((p) => <option key={p.id} value={p.id}>{p.title}{p.active ? '' : ' (לא מפורסמת)'}</option>)}
          <option value={NEW}>+ רשימה חדשה…</option>
        </select>
      </div>
      {to === NEW && (
        <div className="field">
          <label htmlFor="atp-title">שם הרשימה החדשה</label>
          <input type="text" id="atp-title" maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} />
          <p className="hint">הרשימה נוצרת לא מפורסמת. מפרסמים אותה בלשונית "רשימות שאלות".</p>
        </div>
      )}
      <p className="hint">השאלות נשארות גם במשחק שלהן. עריכה של שאלה כאן מתעדכנת בכל המקומות שלה.</p>
    </Modal>
  );
}
