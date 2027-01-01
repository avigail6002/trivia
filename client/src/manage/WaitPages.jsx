import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useToast } from '../components/Toast.jsx';
import { useUnsaved } from '../components/useUnsaved.js';
import Loading from '../components/Loading.jsx';
import WaitEdit from '../components/WaitEdit.jsx';

const KINDS = ['end', 'before', 'break'];

// הנוסח הכללי של דף ההמתנה ומסך הסיום, לכל המשחקים והמוסדות. דף המתנה שכתבו לו נוסח במשחק לא משתנה
export default function WaitPages() {
  const toast = useToast();
  const [data, setData] = useState(null);   // { page, defaults, uploads }
  const [form, setForm] = useState(null);
  const [kind, setKind] = useState('end');
  const [busy, setBusy] = useState(false);

  const apply = (r) => { setData(r); setForm(r.page); };
  useEffect(() => { api('/api/admin/wait-page').then(apply).catch((e) => toast(e.message, 'error')); }, [toast]);

  const dirty = Boolean(form) && JSON.stringify(form) !== JSON.stringify(data.page);
  useUnsaved(dirty);
  if (!form) return <Loading />;

  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      apply(await api('/api/admin/wait-page', { method: 'PUT', body: form }));
      toast('נשמר לכל המשחקים');
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={save} className="landing-editor">
      <div className="page-head">
        <div>
          <h1>דף ההמתנה ומסך הסיום</h1>
          <p className="subtitle">לכל המשחקים, רגילים ומוסדות. מסך הסיום עולה לבד אחרי המנצחים, ורק כאן אפשר לשנות אותו. את דפי ההמתנה אפשר להתאים גם למשחק מסוים.</p>
        </div>
        <div className="actions">
          {dirty && <button type="button" className="btn btn-ghost" onClick={() => setForm(data.page)}>ביטול השינויים</button>}
          <button type="submit" className="btn btn-primary" disabled={!dirty || busy}>{busy ? 'שומר…' : 'שמירה'}</button>
        </div>
      </div>
      <section className="card le-section">
        <WaitEdit kinds={KINDS} form={form} onChange={setForm} kind={kind} onKind={setKind} base={data.defaults} baseName="לנוסח המקורי" uploads={data.uploads} phone="077-0000000" code="1234" />
      </section>
    </form>
  );
}
