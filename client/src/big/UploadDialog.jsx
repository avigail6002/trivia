import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import Modal from '../components/Modal.jsx';
import GroupDisc from './GroupDisc.jsx';
import COLORS from '../../../shared/group-colors.json';

const people = (n) => (n === 1 ? 'שחקן אחד' : `${n} שחקנים`);

// העלאת השחקנים מאקסל: בוחרים קובץ, רואים בדיוק מה ייכנס ולאיזו קבוצה, ורק אז מוסיפים
export default function UploadDialog({ open, gameId, groups, onClose, onSaved }) {
  const input = useRef(null);
  const [data, setData] = useState(null);     // { file, rows, new_groups }
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  useEffect(() => { if (open) { setData(null); setError(''); } }, [open]);

  const read = async (file) => {
    if (!file || busy) return;
    setBusy(true);
    setError('');
    try {
      const body = new FormData();
      body.append('file', file);
      setData({ file: file.name, ...(await api(`/api/big/${gameId}/players/parse`, { method: 'POST', body })) });
    } catch (err) {
      setData(null);
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  const good = data ? data.rows.filter((r) => !r.error) : [];
  const bad = data ? data.rows.filter((r) => r.error || r.note) : [];
  const save = async () => {
    setBusy(true);
    setError('');
    try {
      onSaved(await api(`/api/big/${gameId}/players`, { method: 'POST', body: { players: good } }));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const used = new Set(groups.map((g) => g.color.toUpperCase()));
  const spare = COLORS.map((x) => x.c).filter((c) => !used.has(c.toUpperCase()));
  const sums = [
    ...groups.map((g) => ({ key: g.id, group: g, n: good.filter((r) => r.group_id === g.id).length })).filter((x) => x.n),
    ...(data?.new_groups || []).map((name, i) => ({ key: name, fresh: true, group: { name, color: spare[i] || '#A3B1C6', position: groups.length + i + 1 }, n: good.filter((r) => r.new_group === name).length })).filter((x) => x.n),
  ];
  const none = good.filter((r) => !r.group_id && !r.new_group).length;

  return (
    <Modal open={open} wide title="העלאת שחקנים מאקסל" className="upload-dlg" onClose={onClose} onSubmit={save}
      footer={<>
        {data && <button type="submit" className="btn btn-primary" disabled={busy || !good.length}>{busy ? 'מוסיף…' : `הוספת ${people(good.length)}`}</button>}
        {data && <button type="button" className="btn btn-outline" disabled={busy} onClick={() => setData(null)}>קובץ אחר</button>}
        <button type="button" className="btn btn-ghost" onClick={onClose}>{data ? 'ביטול' : 'סגירה'}</button>
      </>}>
      {!data ? (
        <>
          <p className="up-lead">בקובץ צריכות להיות שלוש עמודות: <b>שם</b>, <b>טלפון</b> ו<b>קבוצה</b>. בקבוצה כותבים את השם שלה או את המספר שלה.</p>
          <button type="button" className={`up-drop ${over ? 'is-over' : ''}`} disabled={busy} onClick={() => input.current.click()}
            onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
            onDrop={(e) => { e.preventDefault(); setOver(false); read(e.dataTransfer.files[0]); }}>
            <svg viewBox="0 0 24 24" width="34" height="34" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 15.5V4.5m0 0L7.8 8.7M12 4.5l4.2 4.2M4.5 15v3a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-3" /></svg>
            <b>{busy ? 'קורא את הקובץ…' : 'בחירת קובץ'}</b>
            <span>אפשר גם לגרור אותו לכאן</span>
          </button>
          <input ref={input} type="file" accept=".xlsx,.csv" hidden onChange={(e) => { read(e.target.files[0]); e.target.value = ''; }} />
          <p className="up-lead">אין עדיין קובץ? <a href={`/api/big/${gameId}/players.xlsx`} download>הורדת קובץ מוכן למילוי</a>, עם רשימת הקבוצות שלכם.</p>
        </>
      ) : (
        <>
          <p className="up-lead">ב"{data.file}" נמצאו <b>{people(good.length)}</b>. כך הם יתחלקו:</p>
          <ul className="up-sums">
            {sums.map((x) => (
              <li key={x.key}><GroupDisc group={x.group} size={40} /><span><b>{x.group.name}</b>{x.fresh && <small>קבוצה חדשה</small>}</span><em>{x.n}</em></li>
            ))}
            {none > 0 && <li className="is-none"><span><b>בלי קבוצה</b><small>אפשר לשבץ אחר כך</small></span><em>{none}</em></li>}
          </ul>
          {bad.length > 0 && (
            <div className="up-bad">
              <h3>{bad.length === 1 ? 'שורה אחת דורשת תשומת לב' : `${bad.length} שורות דורשות תשומת לב`}</h3>
              <ul>{bad.map((r) => <li key={r.line}><b>שורה {r.line}</b><span>{r.name || r.phone}</span><span>{r.error ? `לא תיכנס: ${r.error}` : r.note}</span></li>)}</ul>
            </div>
          )}
        </>
      )}
      {error && <div className="alert alert-error" role="alert">{error}</div>}
    </Modal>
  );
}
