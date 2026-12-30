import { optLabel } from '../admin/optLabel.js';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { api } from '../api.js';
import { useToast } from '../components/Toast.jsx';
import { useConfirm } from '../components/ConfirmDialog.jsx';
import QuestionForm from '../components/QuestionForm.jsx';
import AddToPack from './AddToPack.jsx';
import Modal from '../components/Modal.jsx';
import QuestionTable, { QuestionToolbar, useQuestionFilter } from '../components/QuestionList.jsx';
import { BANK_TYPES, QTYPES, baseType, fmtNum } from '../admin/heat.js';
import MultiSelect, { ALL, isAll, multiMatch } from '../components/MultiSelect.jsx';

// התשובה בקיצור – לאישור לפני שמשאירים גרסה אחת
function answerText(q) {
  const t = baseType(q.type);
  if (t === 'choice') return (q.options || []).map((o, i) => ({ ...o, text: optLabel(o, i) })).filter((o) => o.percent > 0).map((o) => (o.percent === 100 ? o.text : `${o.text} (${o.percent}%)`)).join(' · ');
  if (t === 'number') return `${q.answer_value != null ? fmtNum(q.answer_value) : '—'}${q.unit ? ` ${q.unit}` : ''}`;
  if (t === 'word') return q.word || '—';
  if (t === 'poll') return `סקר: ${(q.options || []).map((o) => o.text).join(' · ')}`;
  if (t === 'mines') return `לא נכון: ${(q.options || []).filter((o) => !o.ok).map((o) => o.text).join(' · ')}`;
  return q.target != null ? `מספר סודי ${fmtNum(q.target)}` : 'מספר סודי בהגרלה';
}

// הלשונית "כל השאלות" במשחקים ושאלות מוכנים (IdeaPacks.jsx): כל השאלות מהמשחקים המוכנים ומהרשימות, במקום אחד,
// ומכאן משייכים אותן לרשימות. נפרד מהמאגר האישי של המנהלת. tabs – הלשוניות, onChange – אחרי שינוי (מספרי השאלות ברשימות)
export default function ReadyBank({ tabs, onChange }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [items, setItems] = useState(null);
  const [packs, setPacks] = useState([]);
  const [inPack, setInPack] = useState(ALL);
  const [state, setState] = useState(ALL);
  const [sel, setSel] = useState(() => new Set());
  const [assign, setAssign] = useState(null);     // המסומנות שמשייכים לרשימה
  const [form, setForm] = useState(null);         // { question, pack }
  const [choose, setChoose] = useState(null);     // לאיזו רשימה תיכנס שאלה חדשה

  const reload = useCallback(() => Promise.all([api('/api/admin/library'), api('/api/admin/ideas')])
    .then(([l, p]) => { setItems(l.items); setPacks(p); }).catch((e) => toast(e.message, 'error')), [toast]);
  useEffect(() => { reload(); }, [reload]);

  const inPlace = useMemo(() => (items || []).filter((q) => q.places.some((p) => inPack.list.includes(String(p.pack_id))) !== inPack.not
    && q.places.some((p) => multiMatch(state, p.pack_active ? 'on' : 'off'))), [items, inPack, state]);
  const { shown, filter } = useQuestionFilter(inPlace);
  const cats = useMemo(() => [...new Set((items || []).map((q) => q.category).filter(Boolean))].sort(), [items]);
  const changed = () => { reload(); onChange?.(); };

  const remove = async (q) => {
    const where = q.places.map((p) => `"${p.pack_title}"`).join(', ');
    if (!(await confirm({ title: 'מחיקת שאלה', text: `למחוק את "${q.text}" מתוך ${where}? היא עוברת לארכיון.`, ok: 'מחיקה', tone: 'danger' }))) return;
    try {
      await api(`/api/admin/library/${q.id}`, { method: 'DELETE' });
      toast('השאלה הועברה לארכיון');
      changed();
    } catch (err) { toast(err.message, 'error'); }
  };
  const keepThis = async (q) => {
    if (!(await confirm({ title: 'להשאיר רק את הגרסה הזו?', text: `יש ${q.versions === 2 ? 'שתי' : q.versions} גרסאות שונות של "${q.text}". הגרסה הזו (${answerText(q)}) תחליף את האחרות בכל המשחקים המוכנים והרשימות.`, ok: 'להשאיר רק אותה' }))) return;
    try {
      await api(`/api/admin/library/${q.id}/unify`, { method: 'POST' });
      toast('נשארה גרסה אחת');
      changed();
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
          <h1>משחקים ושאלות מוכנים</h1>
          <p className="subtitle">כל השאלות מהמשחקים המוכנים ומהרשימות. מסמנים שאלות ומשייכים אותן לרשימה שהלקוחות בוחרים ממנה</p>
        </div>
        <div className="actions">
          <button type="button" className="btn btn-primary" disabled={!packs.length} onClick={() => setChoose((!inPack.not && inPack.list[0]) || String((packs.find((p) => p.kind === 'list') || packs[0]).id))}>+ שאלה חדשה</button>
        </div>
      </div>

      {tabs}

      <QuestionToolbar filter={filter} on={!isAll(inPack) || !isAll(state)} onClear={() => { setInPack(ALL); setState(ALL); }}>
        <MultiSelect all="כל המשחקים והרשימות" many="משחקים ורשימות" value={inPack} onChange={setInPack}
          options={[['game', 'משחקים מוכנים'], ['list', 'רשימות']].flatMap(([k, group]) => packs.filter((p) => p.kind === k).map((p) => ({ value: String(p.id), label: p.title, group })))} />
        <MultiSelect options={[{ value: 'on', label: 'מפורסמים' }, { value: 'off', label: 'לא מפורסמים' }]} value={state} onChange={setState} all="מפורסמים ולא מפורסמים" many="מצבים" name="פרסום" pair />
      </QuestionToolbar>

      <QuestionTable
        items={shown} all={items || []} loading={!items} sel={sel} setSel={setSel}
        count={items && (shown.length === items.length ? `${items.length} שאלות` : `מוצגות ${shown.length} מתוך ${items.length} שאלות`)}
        hint="סמנו שאלות כדי לשייך אותן לרשימה או לשנות כמה יחד"
        bulk={{
          categories: cats, canFlag: true, endpoint: '/api/admin/library/bulk', onDone: changed,
          remove: { endpoint: '/api/admin/library/bulk-delete', text: 'המחיקה היא מכל המשחקים המוכנים והרשימות, והכול עובר לארכיון.' },
        }}
        tools={(list) => (
          <>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setAssign(list)}>שיוך לרשימה</button>
            <button type="button" className="btn btn-outline btn-sm" onClick={takeMine}>העתקה למאגר האישי שלי</button>
          </>
        )}
        notes={(q) => (
          <div className="q-places">
            {q.places.map((p) => <Link key={p.id} className="badge" to={`/admin/ideas/${p.pack_id}`}>{p.pack_title}</Link>)}
            {q.other_types.length > 0 && <span className="badge" title="אותו נוסח, אבל שאלה מסוג אחר">קיימת גם כ{q.other_types.map((t) => QTYPES[t]?.label).join(', ')}</span>}
            {!q.places.some((p) => p.pack_active) && <span className="badge wait-badge">לא מפורסם</span>}
          </div>
        )}
        actions={(q) => (
          <>
            {q.versions > 1 && <button type="button" className="btn btn-primary btn-sm" title="יש עוד גרסה של אותה שאלה" onClick={() => keepThis(q)}>להשאיר רק את זו</button>}
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setForm({ question: q, pack: q.pack_id })}>עריכה</button>
            <button type="button" className="btn btn-danger btn-sm" onClick={() => remove(q)}>מחיקה</button>
          </>
        )}
        empty="אין שאלות מתאימות"
      />

      <AddToPack questions={assign} packs={packs} onClose={() => setAssign(null)} onDone={() => { setAssign(null); setSel(new Set()); changed(); }} />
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
        question={form?.question || null} categories={cats} endpoint={form?.question?.id ? '/api/admin/library' : `/api/admin/ideas/${form?.pack}/questions`} allowDraft={false} canFlag types={BANK_TYPES}
        onClose={() => setForm(null)} onSaved={(isNew, q) => { setForm(null); toast(isNew ? 'השאלה נוספה' : q?.also_updated ? q.also_updated === 1 ? 'השאלה עודכנה בשני המקומות' : `השאלה עודכנה בכל ${q.also_updated + 1} המקומות` : 'השאלה עודכנה'); changed(); }}
      />
    </>
  );
}
