import { useMemo, useState } from 'react';
import { api } from '../api.js';
import FilterBar, { FilterPick } from '../components/FilterBar.jsx';
import SelectStrip from '../components/SelectStrip.jsx';
import { useConfirm } from '../components/ConfirmDialog.jsx';
import { useToast } from '../components/Toast.jsx';
import UploadDialog from './UploadDialog.jsx';

const people = (n) => (n === 1 ? 'שחקן אחד' : `${n} שחקנים`);
const EMPTY = { name: '', phone: '', group: '' };

// השחקנים במשחק המורחב. by – הקבוצה שמוצגת ('' – כולם, 'none' – בלי קבוצה)
export default function Players({ game: g, locked, by, setBy, onChange }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState(() => new Set());
  const [upload, setUpload] = useState(false);
  const [row, setRow] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const url = `/api/big/${g.id}/players`;

  const run = async (fn) => {
    setBusy(true);
    try { return await fn(); } catch (err) { toast(err.message, 'error'); return null; } finally { setBusy(false); }
  };
  const list = useMemo(() => {
    const text = q.trim().toLowerCase();
    const digits = text.replace(/[\s-]/g, '');
    return g.players.filter((p) => (!by || (by === 'none' ? !p.group_id : String(p.group_id) === by))
      && (!text || p.name.toLowerCase().includes(text) || (/^\d+$/.test(digits) && p.phone.includes(digits))));
  }, [g.players, q, by]);
  const none = g.players.filter((p) => !p.group_id).length;
  const chosen = g.players.filter((p) => picked.has(p.id)).map((p) => p.id);
  const all = list.length > 0 && list.every((p) => picked.has(p.id));
  const toggle = (id) => setPicked((s) => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n; });

  const move = (ids, to) => run(async () => {
    onChange(await api(`${url}/move`, { method: 'POST', body: { player_ids: ids, group_id: to ? Number(to) : null } }));
    if (ids.length > 1) { setPicked(new Set()); toast(`${people(ids.length)} הועברו`); }
  });
  const remove = async (ids) => {
    if (!(await confirm({ title: ids.length === 1 ? `להסיר את ${g.players.find((p) => p.id === ids[0]).name}?` : `להסיר ${people(ids.length)}?`, text: 'הם יוסרו מהמשחק הזה.', ok: 'הסרה', tone: 'danger' }))) return;
    run(async () => { onChange(await api(`${url}/remove`, { method: 'POST', body: { player_ids: ids } })); setPicked(new Set()); });
  };
  const add = (e) => {
    e.preventDefault();
    run(async () => {
      const r = await api(url, { method: 'POST', body: { players: [{ name: row.name, phone: row.phone, group_id: Number(row.group) || null }] } });
      if (r.errors.length) { toast(r.errors[0].error, 'error'); return; }
      onChange(r.view);
      setRow({ ...EMPTY, group: row.group });
      toast(r.added ? 'השחקן נוסף' : 'השחקן כבר היה ברשימה, והפרטים עודכנו');
      document.getElementById('new-name')?.focus();
    });
  };
  const rename = (p, name) => {
    if (!name.trim() || name.trim() === p.name) return;
    run(async () => onChange(await api(`${url}/${p.id}`, { method: 'PUT', body: { name } })));
  };
  const split = () => run(async () => { onChange(await api(`${url}/split`, { method: 'POST', body: {} })); toast(`${people(none)} חולקו בין הקבוצות`); });
  const uploaded = (r) => {
    setUpload(false);
    onChange(r.view);
    toast([r.added && `${people(r.added)} נוספו`, r.updated && `${people(r.updated)} עודכנו`, r.groups && (r.groups === 1 ? 'נוצרה קבוצה חדשה' : `נוצרו ${r.groups} קבוצות`)].filter(Boolean).join(', ') || 'אין שינוי');
  };
  const groupOptions = g.groups.map((x) => <option key={x.id} value={x.id}>{x.name}</option>);

  return (
    <section className="big-players">
      <header className="games-head">
        <h2>שחקנים<span className="games-n" aria-label={people(g.players.length)}>{g.players.length}</span></h2>
        {!locked && (
          <div className="big-acts">
            <button type="button" className="btn btn-primary" onClick={() => setUpload(true)}>העלאה מאקסל</button>
            {g.players.length > 0 && <a className="btn btn-outline" href={`${url}.xlsx?list=1`} download>הורדת הרשימה</a>}
          </div>
        )}
      </header>

      {!locked && none > 0 && (
        <div className="big-none">
          <span><b>{none === 1 ? 'שחקן אחד עוד בלי קבוצה' : `${none} שחקנים עוד בלי קבוצה`}</b></span>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => { setQ(''); setBy('none'); }}>להציג אותם</button>
          <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={split}>לחלק שווה בשווה</button>
        </div>
      )}

      {!locked && (
        <form className="card big-add" onSubmit={add}>
          <label><span>שם</span><input id="new-name" type="text" value={row.name} maxLength={40} onChange={(e) => setRow({ ...row, name: e.target.value })} /></label>
          <label><span>טלפון</span><input type="tel" dir="ltr" value={row.phone} maxLength={20} onChange={(e) => setRow({ ...row, phone: e.target.value })} /></label>
          <label><span>קבוצה</span><select value={row.group} onChange={(e) => setRow({ ...row, group: e.target.value })}><option value="">בלי קבוצה</option>{groupOptions}</select></label>
          <button type="submit" className="btn btn-outline" disabled={busy || !row.name.trim() || !row.phone.trim()}>הוספה</button>
        </form>
      )}

      {g.players.length > 0 && (
        <>
          <FilterBar placeholder="חיפוש לפי שם או טלפון" value={q} onChange={setQ} found={list.length} on={Boolean(by)} onClear={() => setBy('')}>
            <FilterPick name="קבוצה" all="כל הקבוצות" total={g.players.length} value={by} onChange={setBy}
              options={[...g.groups.map((x) => ({ value: String(x.id), label: x.name, count: x.count })), ...(none || by === 'none' ? [{ value: 'none', label: 'בלי קבוצה', count: none }] : [])]} />
          </FilterBar>
          <div className="card big-list">
            {!locked && (
              <SelectStrip count={chosen.length} label={`נבחרו ${people(chosen.length)}`} idle={people(list.length)} hint="אפשר לסמן כמה שחקנים ולהעביר אותם יחד" onClear={() => setPicked(new Set())}>
                <select value="" disabled={busy} aria-label="העברה לקבוצה" onChange={(e) => move(chosen, e.target.value === 'none' ? null : e.target.value)}>
                  <option value="" disabled>העברה לקבוצה</option>{groupOptions}<option value="none">בלי קבוצה</option>
                </select>
                <button type="button" className="btn btn-danger btn-sm" disabled={busy} onClick={() => remove(chosen)}>הסרה</button>
              </SelectStrip>
            )}
            <div className="big-row is-head">
              {!locked && <input type="checkbox" checked={all} aria-label="סימון כל מי שמוצג" onChange={() => setPicked(all ? new Set() : new Set(list.map((p) => p.id)))} />}
              <span>שם</span><span>טלפון</span><span>קבוצה</span>
            </div>
            <ul>
              {list.map((p) => (
                <li key={p.id} className="big-row" style={{ '--g': g.groups.find((x) => x.id === p.group_id)?.color || 'transparent' }}>
                  {!locked && <input type="checkbox" checked={picked.has(p.id)} aria-label={`סימון ${p.name}`} onChange={() => toggle(p.id)} />}
                  {locked ? <b>{p.name}</b> : <input key={p.name} className="big-name" type="text" defaultValue={p.name} maxLength={40} aria-label={`השם של ${p.name}`}
                    onBlur={(e) => { if (!e.target.value.trim()) e.target.value = p.name; rename(p, e.target.value); }} onKeyDown={(e) => { if (e.key === 'Enter') e.target.blur(); }} />}
                  <span className="big-phone" dir="ltr">{p.phone}</span>
                  <span className="big-group"><i aria-hidden="true" />
                    <select value={p.group_id || ''} disabled={locked} aria-label={`הקבוצה של ${p.name}`} onChange={(e) => move([p.id], e.target.value)}><option value="">בלי קבוצה</option>{groupOptions}</select>
                  </span>
                  {!locked && <button type="button" className="big-x" title="הסרה מהמשחק" aria-label={`הסרת ${p.name}`} onClick={() => remove([p.id])}>×</button>}
                </li>
              ))}
            </ul>
            {!list.length && <div className="empty">{by && !q.trim() ? 'עוד אין שחקנים בקבוצה הזו' : 'לא מצאנו שחקן כזה'}</div>}
          </div>
        </>
      )}
      <UploadDialog open={upload} gameId={g.id} groups={g.groups} onClose={() => setUpload(false)} onSaved={uploaded} />
    </section>
  );
}
