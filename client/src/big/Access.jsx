import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useToast } from '../components/Toast.jsx';
import { fmtValid, localInput } from '../components/format.js';

const DAY = 86400e3;
const day = (ms) => localInput(ms).slice(0, 10);

// מה המוסד יכול לעשות במשחק (המנהלת): עריכה – סגור / פתוח / פתוח עד תאריך, והפעלה בעצמו. נשמר מיד. onChange מקבל את המשחק המעודכן
export default function Access({ game: g, onChange }) {
  const toast = useToast();
  const [until, setUntil] = useState(g.open_until || '');
  useEffect(() => setUntil(g.open_until || ''), [g.open_until]);
  const mode = g.access === 'closed' ? 'closed' : g.open_until ? 'until' : 'open';
  const save = async (open, open_until) => {
    try {
      onChange(await api(`/api/big/${g.id}`, { method: 'PUT', body: { open, open_until } }));
      toast(!open ? 'המשחק סגור למוסד' : open_until ? `המשחק פתוח עד ${fmtValid(open_until)}` : 'המשחק פתוח למוסד');
    } catch (e) { setUntil(g.open_until || ''); toast(e.message, 'error'); }
  };
  const run = async (on) => {
    try { onChange(await api(`/api/big/${g.id}`, { method: 'PUT', body: { self_run: on } })); toast(on ? 'המוסד יכול להפעיל את המשחק בעצמו' : 'רק את יכולה להפעיל את המשחק'); } catch (e) { toast(e.message, 'error'); }
  };
  return (
    <div className={`big-access is-${g.access}`}>
      <select aria-label="הפתיחה למוסד" value={mode} onChange={(e) => save(e.target.value !== 'closed', e.target.value === 'until' ? day(Date.now() + 14 * DAY) : '')}>
        <option value="closed">סגור למוסד</option>
        <option value="open">פתוח למוסד</option>
        <option value="until">פתוח עד</option>
      </select>
      {mode === 'until' && (
        <input type="date" aria-label="פתוח עד" min={day(Date.now())} value={until} onChange={(e) => setUntil(e.target.value)}
          onBlur={() => { if (until && until !== g.open_until) save(true, until); else setUntil(g.open_until); }}
          onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
      )}
      {mode !== 'closed' && <label className="check-line"><input type="checkbox" checked={Boolean(g.self_run)} onChange={(e) => run(e.target.checked)} /> המוסד יכול גם להפעיל</label>}
      {g.access === 'expired' && <small>התאריך עבר, והעריכה נסגרה{g.self_run ? '. ההפעלה עדיין פתוחה' : ''}</small>}
    </div>
  );
}
