import { optLabel } from '../admin/optLabel.js';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { api } from '../api.js';
import { useToast } from '../components/Toast.jsx';
import { useConfirm } from '../components/ConfirmDialog.jsx';
import QuestionForm from '../components/QuestionForm.jsx';
import BulkBar from '../components/BulkBar.jsx';
import Modal from '../components/Modal.jsx';
import CategoryMulti, { catMatch } from '../components/CategoryMulti.jsx';
import { TypeBadge } from '../components/HeatChip.jsx';
import { BANK_TYPES, DIFFICULTY, QTYPES, baseType, fmtNum } from '../admin/heat.js';

// התשובה בקיצור – כדי לעבור על השאלות ולאשר בלי לפתוח כל אחת
export function answerText(q) {
  const t = baseType(q.type);
  if (t === 'choice') return (q.options || []).map((o, i) => ({ ...o, text: optLabel(o, i) })).filter((o) => o.percent > 0).map((o) => (o.percent === 100 ? o.text : `${o.text} (${o.percent}%)`)).join(' · ');
  if (t === 'number') return `${q.answer_value != null ? fmtNum(q.answer_value) : '—'}${q.unit ? ` ${q.unit}` : ''}`;
  if (t === 'word') return q.word || '—';
  if (t === 'poll') return `סקר: ${(q.options || []).map((o) => o.text).join(' · ')}`;
  if (t === 'mines') return `לא נכון: ${(q.options || []).filter((o) => !o.ok).map((o) => o.text).join(' · ')}`;
  return q.target != null ? `מספר סודי ${fmtNum(q.target)}` : 'מספר סודי בהגרלה';
}

const PAGE = 60;

// מאגר השאלות המוכנות: כל השאלות מהמשחקים המוכנים ומהרשימות, במקום אחד. נפרד מהמאגר האישי של המנהלת
export default function ReadyBank() {
  const toast = useToast();
  const confirm = useConfirm();
  const [items, setItems] = useState(null);
  const [packs, setPacks] = useState([]);
  const [search, setSearch] = useState('');
  const [type, setType] = useState('');
  const [cat, setCat] = useState([]);
  const [packId, setPackId] = useState('');
  const [state, setState] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const [sel, setSel] = useState(() => new Set());
  const [form, setForm] = useState(null);         // { question, pack }
  const [choose, setChoose] = useState(null);     // לאיזו רשימה תיכנס שאלה חדשה

  const reload = useCallback(() => Promise.all([api('/api/admin/library'), api('/api/admin/ideas')])
    .then(([l, p]) => { setItems(l.items); setPacks(p); }).catch((e) => toast(e.message, 'error')), [toast]);
  useEffect(() => { reload(); }, [reload]);

  const cats = useMemo(() => [...new Set((items || []).map((q) => q.category).filter(Boolean))].sort(), [items]);
  const s = search.trim();
  const shown = (items || []).filter((q) => (!type || baseType(q.type) === type) && catMatch(cat, q) && (!packId || q.places.some((p) => p.pack_id === Number(packId)))
    && (!state || q.places.some((p) => p.pack_active === (state === 'on'))) && (!s || q.text.includes(s) || answerText(q).includes(s)));
  const toggle = (id) => setSel((cur) => { const n = new Set(cur); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const selected = (items || []).filter((q) => sel.has(q.id));
  const allOn = shown.length > 0 && shown.every((q) => sel.has(q.id));

  const remove = async (q) => {
    const where = q.places.map((p) => `"${p.pack_title}"`).join(', ');
    if (!(await confirm({ title: 'מחיקת שאלה', text: `למחוק את "${q.text}" מתוך ${where}? היא עוברת לארכיון.`, ok: 'מחיקה', tone: 'danger' }))) return;
    try {
      await api(`/api/admin/library/${q.id}`, { method: 'DELETE' });
      toast('השאלה הועברה לארכיון');
      reload();
    } catch (err) { toast(err.message, 'error'); }
  };
  const keepThis = async (q) => {
    if (!(await confirm({ title: 'להשאיר רק את הגרסה הזו?', text: `יש ${q.versions === 2 ? 'שתי' : q.versions} גרסאות שונות של "${q.text}". הגרסה הזו (${answerText(q)}) תחליף את האחרות בכל המשחקים המוכנים והרשימות.`, ok: 'להשאיר רק אותה' }))) return;
    try {
      await api(`/api/admin/library/${q.id}/unify`, { method: 'POST' });
      toast('נשארה גרסה אחת');
      reload();
    } catch (err) { toast(err.message, 'error'); }
  };
  const takeMine = async () => {
    try {
      const r = await api('/api/admin/library/take', { method: 'POST', body: { question_ids: [...sel] } });
      toast(`${r.copied} שאלות נוספו למאגר האישי שלך${r.skipped ? ` (${r.skipped} כבר היו בו)` : ''}`);
      setSel(new Set());
    } catch (err) { toast(err.message, 'error'); }
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>מאגר שאלות מוכנות</h1>
          <p className="subtitle">כל השאלות מהמשחקים המוכנים ומהרשימות. המאגר הזה נפרד מהשאלות האישיות שלך</p>
        </div>
        <div className="actions">
          <button type="button" className="btn btn-primary" disabled={!packs.length} onClick={() => setChoose(packId || String((packs.find((p) => p.kind === 'list') || packs[0]).id))}>+ שאלה חדשה</button>
        </div>
      </div>

      <div className="card toolbar">
        <input type="search" placeholder="חיפוש בשאלה או בתשובה" aria-label="חיפוש" value={search} onChange={(e) => { setSearch(e.target.value); setLimit(PAGE); }} />
        <select value={packId} onChange={(e) => setPackId(e.target.value)} aria-label="משחק או רשימה">
          <option value="">כל המשחקים והרשימות</option>
          {[['game', 'משחקים מוכנים'], ['list', 'רשימות']].map(([k, label]) => (
            <optgroup key={k} label={label}>{packs.filter((p) => p.kind === k).map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}</optgroup>
          ))}
        </select>
        <select value={type} onChange={(e) => setType(e.target.value)} aria-label="סוג שאלה">
          <option value="">כל הסוגים</option>
          {BANK_TYPES.map((t) => <option key={t} value={t}>{QTYPES[t].label}</option>)}
        </select>
        <select value={state} onChange={(e) => setState(e.target.value)} aria-label="מצב פרסום">
          <option value="">מפורסמים ולא מפורסמים</option>
          <option value="off">לא מפורסמים</option>
          <option value="on">מפורסמים</option>
        </select>
        <CategoryMulti categories={cats} value={cat} onChange={setCat} />
      </div>

      <div className="bank-bar">
        <label className="check-line">
          <input type="checkbox" checked={allOn} disabled={!shown.length} onChange={() => setSel(allOn ? new Set() : new Set(shown.map((q) => q.id)))} />
          <span>{items ? `${shown.length} שאלות` : 'טוען…'}{sel.size > 0 && ` · ${sel.size} מסומנות`}</span>
        </label>
      </div>

      {selected.length > 0 && (
        <BulkBar
          selected={selected} categories={cats} endpoint="/api/admin/library/bulk"
          remove={{ endpoint: '/api/admin/library/bulk-delete', text: 'המחיקה היא מכל המשחקים המוכנים והרשימות, והכול עובר לארכיון.' }}
          onClear={() => setSel(new Set())}
          onDone={() => { setSel(new Set()); reload(); }}
        >
          <button type="button" className="btn btn-outline btn-sm" onClick={takeMine}>העתקה למאגר האישי שלי</button>
        </BulkBar>
      )}

      <ul className="bank-list">
        {shown.slice(0, limit).map((q) => (
          <li key={q.id} className="card">
            <input type="checkbox" checked={sel.has(q.id)} onChange={() => toggle(q.id)} aria-label={`סימון: ${q.text}`} />
            <div className="bank-q">
              <b>{q.text}</b>
              <span className="bank-a">{answerText(q)}</span>
              <span className="bank-meta">
                <TypeBadge type={baseType(q.type)} />
                {q.places.map((p) => <Link key={p.id} className="badge" to={`/admin/ideas/${p.pack_id}`}>{p.pack_title}</Link>)}
                {q.other_types.length > 0 && <span className="badge" title="אותו נוסח, אבל שאלה מסוג אחר">קיימת גם כ{q.other_types.map((t) => QTYPES[t]?.label).join(', ')}</span>}
                {q.category && <span className="badge badge-cat">{q.category}</span>}
                <span className={`badge badge-d${q.difficulty}`}>{DIFFICULTY[q.difficulty]}</span>
                {!q.places.some((p) => p.pack_active) && <span className="badge wait-badge">לא מפורסם</span>}
              </span>
            </div>
            <div className="bank-act">
              {q.versions > 1 && <button type="button" className="btn btn-primary btn-sm" title="יש עוד גרסה של אותה שאלה" onClick={() => keepThis(q)}>להשאיר רק את זו</button>}
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setForm({ question: q, pack: q.pack_id })}>עריכה</button>
              <button type="button" className="btn btn-danger btn-sm" onClick={() => remove(q)}>מחיקה</button>
            </div>
          </li>
        ))}
      </ul>
      {items && !shown.length && <div className="card empty">אין שאלות מתאימות</div>}
      {shown.length > limit && <button type="button" className="btn btn-outline" onClick={() => setLimit((n) => n + PAGE)}>עוד שאלות ({shown.length - limit})</button>}

      <Modal open={choose !== null} title="לאן להוסיף את השאלה?" onClose={() => setChoose(null)}
        onSubmit={() => { const p = packs.find((x) => x.id === Number(choose)); setChoose(null); setForm({ question: { category: p?.category || '' }, pack: Number(choose) }); }}
        footer={<><button type="submit" className="btn btn-primary">המשך</button><button type="button" className="btn btn-ghost" onClick={() => setChoose(null)}>ביטול</button></>}>
        <div className="field">
          <label htmlFor="rb-pack">משחק או רשימה</label>
          <select id="rb-pack" value={choose || ''} onChange={(e) => setChoose(e.target.value)}>
            {packs.map((p) => <option key={p.id} value={p.id}>{p.kind === 'game' ? 'משחק: ' : 'רשימה: '}{p.title}</option>)}
          </select>
        </div>
      </Modal>
      <QuestionForm
        question={form?.question || null} categories={cats} endpoint={form?.question?.id ? '/api/admin/library' : `/api/admin/ideas/${form?.pack}/questions`} allowDraft={false} types={BANK_TYPES}
        onClose={() => setForm(null)} onSaved={(isNew, q) => { setForm(null); toast(isNew ? 'השאלה נוספה' : q?.also_updated ? q.also_updated === 1 ? 'השאלה עודכנה בשני המקומות' : `השאלה עודכנה בכל ${q.also_updated + 1} המקומות` : 'השאלה עודכנה'); reload(); }}
      />
    </>
  );
}
