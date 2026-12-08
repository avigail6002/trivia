import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { useToast } from '../components/Toast.jsx';
import { useConfirm } from '../components/ConfirmDialog.jsx';
import QuestionForm from '../components/QuestionForm.jsx';
import ImportDialog from '../components/ImportDialog.jsx';
import CategoryMulti, { catMatch } from '../components/CategoryMulti.jsx';
import { removeDraft, useDrafts } from '../components/drafts.js';
import { HeatChip, TypeBadge } from '../components/HeatChip.jsx';
import { DIFFICULTY, QTYPES, SCALES, TYPE_ORDER, fmtNum, hottestFirst, typeOf } from '../admin/heat.js';

export { DIFFICULTY };

// תקציר התשובה לפי סוג השאלה
export function OptionChips({ question }) {
  const type = typeOf(question.type);
  const options = question.options || [];
  if (type === 'poll') {
    const ask = Number(question.ask_option) || 1;
    return (
      <div className="opt-chips">
        {options.map((o, i) => (
          <span key={i} className={`poll-chip ${i + 1 === ask ? 'asked' : ''}`} title={i + 1 === ask ? 'שואלים עליה בשלב ההערכה' : undefined}>
            {i + 1 === ask && '★ '}{o.text}
          </span>
        ))}
      </div>
    );
  }
  if (type === 'number') {
    const sc = SCALES[question.scale] || SCALES.percent;
    const tol = question.tolerance ?? sc.def;
    const tolText = question.scale === 'log' ? `K=${tol}` : question.scale === 'linear' ? `טווח ${tol}` : `T=${tol}%`;
    return (
      <div className="opt-chips">
        <span className="answer-chip">✓ {fmtNum(question.answer_value)}{question.unit ? ` ${question.unit}` : ''}</span>
        <span className="poll-chip">סולם {sc.label} · {tolText}</span>
      </div>
    );
  }
  if (type === 'boom') {
    return (
      <div className="opt-chips">
        <span className="answer-chip boom">
          {question.target != null ? `🎯 יעד ${question.target}` : '🎲 הגרלה אוטומטית'}
          {question.target_prime ? ' · ראשוני' : ''}
        </span>
      </div>
    );
  }
  return (
    <div className="opt-chips">
      {hottestFirst(options).map((o) => (
        <HeatChip key={o.n} percent={o.percent ?? 0} text={o.text} showName={false} />
      ))}
    </div>
  );
}

export default function Questions() {
  const toast = useToast();
  const confirm = useConfirm();
  const [filters, setFilters] = useState({ q: '', type: '' });
  const [catSel, setCatSel] = useState([]); // קטגוריות שנבחרו – ריק = הכל
  const [difficulty, setDifficulty] = useState('');
  const [search, setSearch] = useState('');
  const [data, setData] = useState({ total: 0, items: [] });
  const [loaded, setLoaded] = useState(false);
  const [categories, setCategories] = useState([]);
  const [editing, setEditing] = useState(null); // null = סגור, {} = חדשה, שאלה = עריכה
  const [importOpen, setImportOpen] = useState(false);
  const [sel, setSel] = useState(() => new Set()); // שאלות מסומנות לעריכה מרוכזת
  const drafts = useDrafts();

  // חיפוש עם השהיה קצרה כדי לא לפנות לשרת בכל הקשה
  useEffect(() => {
    const t = setTimeout(() => setFilters((f) => ({ ...f, q: search })), 250);
    return () => clearTimeout(t);
  }, [search]);

  const reload = useCallback(async () => {
    const [list, cats] = await Promise.all([
      api('/api/questions?' + new URLSearchParams(filters)),
      api('/api/questions/categories'),
    ]);
    setData(list);
    setCategories(cats);
    setLoaded(true);
  }, [filters]);

  useEffect(() => { reload().catch((e) => toast(e.message, 'error')); }, [reload, toast]);

  const handleDelete = async (q) => {
    if (!(await confirm({ title: 'למחוק את השאלה?', text: `"${q.text}"`, ok: 'מחק', tone: 'danger' }))) return;
    try {
      await api(`/api/questions/${q.id}`, { method: 'DELETE' });
      toast('השאלה נמחקה');
      reload();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const handleSaved = (isNew) => {
    setEditing(null);
    toast(isNew ? 'השאלה נוספה למאגר' : 'השאלה עודכנה');
    reload();
  };

  const deleteDraft = async (d) => {
    if (!(await confirm({ title: 'למחוק את הטיוטה?', text: d.form?.text ? `"${d.form.text}"` : 'טיוטה ללא נוסח', ok: 'מחק', tone: 'danger' }))) return;
    removeDraft(d.did);
    toast('הטיוטה נמחקה');
  };

  const toggleSel = (id) => setSel((cur) => { const n = new Set(cur); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const { total } = data;
  // סינון קטגוריות (בחירה מרובה) ורמת קושי בצד הלקוח (השרת מסנן לפי טקסט וסוג)
  const items = data.items.filter((q) => catMatch(catSel, q) && (!difficulty || String(q.difficulty) === difficulty));
  const shownIds = items.map((q) => q.id);
  const allShownSel = shownIds.length > 0 && shownIds.every((id) => sel.has(id));
  const toggleAllShown = () => setSel((cur) => {
    const n = new Set(cur);
    if (allShownSel) shownIds.forEach((id) => n.delete(id)); else shownIds.forEach((id) => n.add(id));
    return n;
  });
  const selected = data.items.filter((q) => sel.has(q.id));
  const countText = !loaded ? 'טוען…'
    : items.length !== total ? `מוצגות ${items.length} מתוך ${total} שאלות`
    : `${total} שאלות במאגר`;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>מאגר השאלות</h1>
          <p className="subtitle">{countText}</p>
        </div>
        <div className="actions">
          <a className="btn btn-ghost" href="/api/questions/template.csv">הורדת תבנית לאקסל</a>
          <button className="btn btn-outline" onClick={() => setImportOpen(true)}>ייבוא מקובץ</button>
          <button className="btn btn-primary" onClick={() => setEditing({})}>+ שאלה חדשה</button>
        </div>
      </div>

      <div className="card toolbar">
        <input
          type="search" placeholder="חיפוש בשאלות ובתשובות…"
          value={search} onChange={(e) => setSearch(e.target.value)}
        />
        <div className="seg" role="radiogroup" aria-label="סוג">
          {[['', 'הכול'], ...TYPE_ORDER.map((t) => [t, `${QTYPES[t].icon} ${QTYPES[t].label}`])].map(([v, l]) => (
            <button
              key={v} type="button" role="radio" aria-checked={filters.type === v}
              className={filters.type === v ? 'on' : ''} onClick={() => setFilters({ ...filters, type: v })}
            >{l}</button>
          ))}
        </div>
        <CategoryMulti categories={categories} value={catSel} onChange={setCatSel} />
        <select value={difficulty} onChange={(e) => setDifficulty(e.target.value)}>
          <option value="">כל רמות הקושי</option>
          {Object.entries(DIFFICULTY).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </div>

      {drafts.length > 0 && (
        <div className="card drafts-card">
          <h2>📝 טיוטות ({drafts.length}) <small>· שמורות במחשב הזה בלבד, ולא נכנסות למאגר ולמשחקים עד שמשלימים ושומרים</small></h2>
          <ul className="drafts-list">
            {drafts.map((d) => {
              const t = typeOf(d.form?.type);
              return (
                <li key={d.did}>
                  <span className="draft-type">{QTYPES[t]?.icon}</span>
                  <span className="draft-text">
                    {d.form?.text?.trim() || <i>ללא נוסח</i>}
                    <small>{d.qid ? `עריכה של שאלה ${d.qid} · ` : ''}{new Date(d.savedAt).toLocaleString('he-IL', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })}</small>
                  </span>
                  <button className="btn btn-outline btn-sm" onClick={() => setEditing({ id: d.qid || undefined, _draft: d })}>המשך עריכה</button>
                  <button className="btn btn-ghost btn-sm" onClick={() => deleteDraft(d)}>מחיקה</button>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {selected.length > 0 && (
        <BulkBar
          selected={selected} categories={categories}
          onClear={() => setSel(new Set())}
          onDone={() => { setSel(new Set()); reload(); }}
        />
      )}

      <div className="card table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th className="sel">
                <input
                  type="checkbox" checked={allShownSel} onChange={toggleAllShown}
                  title={allShownSel ? 'ביטול הסימון' : 'סימון כל השאלות המוצגות – לשינוי זמן מענה, קושי או קטגוריה לכולן יחד'}
                  aria-label="סימון כל המוצגות"
                />
              </th>
              <th>#</th><th>סוג</th><th>שאלה ותשובות</th><th>קטגוריה</th><th>קושי</th><th>זמן</th><th />
            </tr>
          </thead>
          <tbody>
            {items.map((q, i) => (
              <tr key={q.id} className={sel.has(q.id) ? 'is-selected' : ''}>
                <td className="sel">
                  <input type="checkbox" checked={sel.has(q.id)} onChange={() => toggleSel(q.id)} aria-label={`סימון שאלה ${i + 1}`} />
                </td>
                <td className="num" title={`מזהה פנימי: ${q.id}`}>{i + 1}</td>
                <td><TypeBadge type={q.type} /></td>
                <td>
                  <div className="q-text">{q.text}</div>
                  <OptionChips question={q} />
                </td>
                <td>{q.category && <span className="badge badge-cat">{q.category}</span>}</td>
                <td><span className={`badge badge-d${q.difficulty}`}>{DIFFICULTY[q.difficulty]}</span></td>
                <td className="num">{typeOf(q.type) === 'boom' ? '—' : `${q.time_limit_sec}״`}</td>
                <td className="row-actions">
                  <button className="btn btn-outline btn-sm" onClick={() => setEditing(q)}>עריכה</button>
                  <button className="btn btn-danger btn-sm" onClick={() => handleDelete(q)}>מחיקה</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {loaded && items.length === 0 && <div className="empty">לא נמצאו שאלות.</div>}
      </div>

      <QuestionForm
        question={editing} categories={categories}
        onClose={() => setEditing(null)} onSaved={handleSaved}
      />
      <ImportDialog open={importOpen} onClose={() => setImportOpen(false)} onImported={reload} />
    </>
  );
}

// ---------- עריכה מרוכזת: שינוי זמן מענה / קושי / קטגוריה / זמן הצגת תמונה לכל השאלות המסומנות ----------
const BULK_TIMES = [10, 15, 20, 30];
function BulkBar({ selected, categories, onClear, onDone }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [time, setTime] = useState('');
  const [difficulty, setDifficulty] = useState('');
  const [category, setCategory] = useState(null); // null = לא משנים
  const [mediaSec, setMediaSec] = useState('');
  const [busy, setBusy] = useState(false);

  const n = selected.length;
  const booms = selected.filter((q) => typeOf(q.type) === 'boom').length;
  const withImages = selected.filter((q) => (q.media || []).some((m) => m.kind === 'image')).length;
  const changes = [];
  if (time !== '') changes.push(`זמן מענה: ${time} שניות${booms ? ` (לא חל על ${booms} שאלות בום)` : ''}`);
  if (difficulty) changes.push(`רמת קושי: ${DIFFICULTY[difficulty]}`);
  if (category !== null) changes.push(category.trim() ? `קטגוריה: ${category.trim()}` : 'הסרת הקטגוריה');
  if (mediaSec !== '') changes.push(`זמן הצגת תמונות: ${Number(mediaSec) ? `${mediaSec} שניות` : 'עד הלחיצה הבאה'} (${withImages} שאלות עם תמונה)`);

  const apply = async () => {
    if (!changes.length) { toast('בחרו מה לשנות', 'error'); return; }
    const t = Number(time);
    if (time !== '' && (!Number.isInteger(t) || t < 5 || t > 120)) { toast('זמן המענה צריך להיות בין 5 ל-120 שניות', 'error'); return; }
    const ok = await confirm({
      title: `לעדכן ${n} שאלות?`,
      body: <ul>{changes.map((c) => <li key={c}>{c}</li>)}</ul>,
      ok: 'עדכון', tone: 'info',
    });
    if (!ok) return;
    setBusy(true);
    try {
      const set = {};
      if (time !== '') set.time_limit_sec = t;
      if (difficulty) set.difficulty = Number(difficulty);
      if (category !== null) set.category = category.trim();
      if (mediaSec !== '') set.media_sec = Number(mediaSec);
      const r = await api('/api/questions/bulk', { method: 'POST', body: { ids: selected.map((q) => q.id), set } });
      toast(`עודכנו ${r.changed} שאלות`);
      onDone();
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="bulk-bar" role="region" aria-label="עריכה מרוכזת">
      <b>✓ {n} שאלות מסומנות</b>
      <label className="bulk-field">⏱ זמן מענה
        <select value={BULK_TIMES.includes(Number(time)) || time === '' ? time : 'x'} onChange={(e) => setTime(e.target.value === 'x' ? '25' : e.target.value)}>
          <option value="">ללא שינוי</option>
          {BULK_TIMES.map((t) => <option key={t} value={t}>{t} שניות</option>)}
          <option value="x">אחר…</option>
        </select>
        {time !== '' && !BULK_TIMES.includes(Number(time)) && (
          <input type="number" min="5" max="120" value={time} onChange={(e) => setTime(e.target.value)} aria-label="שניות" />
        )}
      </label>
      <label className="bulk-field">קושי
        <select value={difficulty} onChange={(e) => setDifficulty(e.target.value)}>
          <option value="">ללא שינוי</option>
          {Object.entries(DIFFICULTY).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </label>
      <label className="bulk-field">קטגוריה
        <input
          list="bulk-cats" placeholder="ללא שינוי" value={category ?? ''}
          onChange={(e) => setCategory(e.target.value === '' ? null : e.target.value)}
        />
        <datalist id="bulk-cats">{categories.map((c) => <option key={c} value={c} />)}</datalist>
      </label>
      {withImages > 0 && (
        <label className="bulk-field" title="כמה זמן תמונה מצורפת מוצגת על המסך">🖼 זמן תמונה
          <select value={mediaSec} onChange={(e) => setMediaSec(e.target.value)}>
            <option value="">ללא שינוי</option>
            <option value="0">עד הלחיצה הבאה</option>
            {[5, 10, 15, 30].map((s) => <option key={s} value={s}>{s} שניות</option>)}
          </select>
        </label>
      )}
      <button type="button" className="btn btn-gold btn-sm" disabled={busy || !changes.length} onClick={apply}>
        {busy ? 'מעדכן…' : 'עדכון השאלות המסומנות'}
      </button>
      <button type="button" className="btn btn-ghost btn-sm" onClick={onClear}>ביטול הסימון</button>
      {booms > 0 && time !== '' && <span className="bulk-note">לשאלות בום אין זמן מענה כולל – הן לא ישתנו בזמן (שעון הניחוש בבום נקבע בהגדרות המשחק).</span>}
    </div>
  );
}
