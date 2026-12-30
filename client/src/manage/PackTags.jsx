import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useToast } from '../components/Toast.jsx';
import Modal from '../components/Modal.jsx';
import TagPicker from '../components/TagPicker.jsx';

const EMPTY = { topic: [], who: [] };
const LABEL = { topic: 'נושא', who: 'למי מתאים' };

// התגיות לבחירה: הקבועות, ומה שכבר משמש במשחקים
function useOptions(packs) {
  const [base, setBase] = useState(EMPTY);
  useEffect(() => { api('/api/admin/ideas/tags').then(setBase).catch(() => {}); }, []);
  return (key) => [...new Set([...base[key], ...packs.flatMap((p) => p.tags?.[key] || p.tags_suggest?.[key] || [])])];
}

// שני השדות בטופס של משחק אחד
export function TagFields({ packs, value, onChange }) {
  const options = useOptions(packs);
  return (
    <div className="row">
      {['topic', 'who'].map((k) => (
        <div key={k} className="field">
          <label htmlFor={`pk-${k}`}>{LABEL[k]}</label>
          <TagPicker id={`pk-${k}`} label={LABEL[k]} options={options(k)} value={value[k]} onChange={(list) => onChange({ ...value, [k]: list })} />
        </div>
      ))}
    </div>
  );
}

// כל המשחקים המוכנים בחלון אחד. מה שעוד לא אושר – ראשון, עם התגיות המוצעות
export default function PackTags({ open, packs, onClose, onSaved }) {
  const toast = useToast();
  const options = useOptions(packs);
  const [edit, setEdit] = useState({});   // רק מה ששונה
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) setEdit({}); }, [open]);
  const wait = packs.filter((p) => !p.tags);
  const rows = [...wait, ...packs.filter((p) => p.tags)];
  const of = (p) => edit[p.id] || p.tags || p.tags_suggest || EMPTY;
  const items = rows.filter((p) => !p.tags || edit[p.id]).map((p) => ({ id: p.id, topic: of(p).topic, who: of(p).who }));

  const submit = async () => {
    if (!items.length) { onClose(); return; }
    setBusy(true);
    try {
      await api('/api/admin/ideas/tags', { method: 'PUT', body: { items } });
      toast(wait.length ? 'התגיות אושרו ונשמרו' : 'התגיות נשמרו');
      onSaved();
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} title="תגיות של המשחקים המוכנים" onClose={onClose} onSubmit={submit} className="tags-dialog"
      footer={<>
        <button type="submit" className="btn btn-primary" disabled={busy}>{wait.length ? 'אישור כל התגיות' : 'שמירה'}</button>
        <button type="button" className="btn btn-ghost" onClick={onClose}>ביטול</button>
      </>}>
      <div className="tags-table">
        <div className="tags-row is-head" aria-hidden="true"><span>משחק</span><span>{LABEL.topic}</span><span>{LABEL.who}</span></div>
        {rows.map((p) => (
          <div key={p.id} className="tags-row">
            <div><b>{p.title}</b>{!p.tags && <small>הצעה, עוד לא אושרה</small>}</div>
            {['topic', 'who'].map((k) => (
              <TagPicker key={k} label={`${p.title}, ${LABEL[k]}`} options={options(k)} value={of(p)[k]} onChange={(list) => setEdit((x) => ({ ...x, [p.id]: { ...of(p), [k]: list } }))} />
            ))}
          </div>
        ))}
      </div>
    </Modal>
  );
}
