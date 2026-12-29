import { useState } from 'react';
import { api } from '../api.js';
import { useToast } from './Toast.jsx';
import { useConfirm } from './ConfirmDialog.jsx';
import { DIFFICULTY, typeOf } from '../admin/heat.js';

// עריכה מרוכזת: שינוי זמן מענה / קושי / קטגוריה / זמן הצגת תמונה לכל השאלות המסומנות.
// endpoint – מאגר השאלות (ברירת מחדל) או רשימת רעיונות; השרת מקבל { ids, set }.
// remove – { endpoint, text(n) }: מוסיף כפתור מחיקה לכל המסומנות. children – פעולות נוספות
const BULK_TIMES = [10, 15, 20, 30];
export default function BulkBar({ selected, categories, endpoint = '/api/questions/bulk', remove = null, onClear, onDone, children }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [time, setTime] = useState('');
  const [difficulty, setDifficulty] = useState('');
  const [category, setCategory] = useState(null); // null = לא משנים
  const [mediaSec, setMediaSec] = useState('');
  const [busy, setBusy] = useState(false);

  const n = selected.length;
  const booms = selected.filter((q) => typeOf(q.type) === 'boom').length;
  const mines = selected.filter((q) => typeOf(q.type) === 'mines').length;   // בשדה מוקשים הזמן הוא לכל תור – לא משתנה כאן
  const withImages = selected.filter((q) => (q.media || []).some((m) => m.kind === 'image')).length;
  const changes = [];
  const skipped = [booms && `${booms} שאלות בום`, mines && `${mines} שאלות שדה מוקשים`].filter(Boolean).join(', ');
  if (time !== '') changes.push(`זמן מענה: ${time} שניות${skipped ? ` (לא חל על ${skipped})` : ''}`);
  if (difficulty) changes.push(`רמת קושי: ${DIFFICULTY[difficulty]}`);
  if (category !== null) changes.push(category.trim() ? `קטגוריה: ${category.trim()}` : 'הסרת הקטגוריה');
  if (mediaSec !== '') changes.push(`זמן הצגת תמונות: ${Number(mediaSec) ? `${mediaSec} שניות` : 'עד הלחיצה הבאה'} (${withImages} שאלות עם תמונה)`);

  const apply = async () => {
    if (!changes.length) { toast('בחרו מה לשנות', 'error'); return; }
    const t = Number(time);
    if (time !== '' && (!Number.isInteger(t) || t < 5 || t > 120)) { toast('זמן המענה צריך להיות בין 5 ל-120 שניות', 'error'); return; }
    const ok = await confirm({
      title: n === 1 ? 'לעדכן את השאלה?' : `לעדכן ${n} שאלות?`,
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
      const r = await api(endpoint, { method: 'POST', body: { ids: selected.map((q) => q.id), set } });
      toast(n === 1 ? 'השאלה עודכנה' : `עודכנו ${remove ? n : r.changed} שאלות`);
      onDone();
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const removeAll = async () => {
    if (!(await confirm({ title: n === 1 ? 'למחוק את השאלה?' : `למחוק ${n} שאלות?`, text: remove.text, ok: 'מחיקה', tone: 'danger' }))) return;
    setBusy(true);
    try {
      await api(remove.endpoint, { method: 'POST', body: { ids: selected.map((q) => q.id) } });
      toast(n === 1 ? 'השאלה הועברה לארכיון' : `${n} שאלות הועברו לארכיון`);
      onDone();
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="bulk-bar" role="region" aria-label="עריכה מרוכזת">
      <b>✓ {n === 1 ? 'שאלה אחת מסומנת' : `${n} שאלות מסומנות`}</b>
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
      {children}
      {remove && <button type="button" className="btn btn-danger btn-sm" disabled={busy} onClick={removeAll}>מחיקה</button>}
      <button type="button" className="btn btn-ghost btn-sm" onClick={onClear}>ביטול הסימון</button>
      {booms > 0 && time !== '' && <span className="bulk-note">לשאלות בום אין זמן מענה כולל – הן לא ישתנו בזמן (שעון הניחוש בבום נקבע בהגדרות המשחק).</span>}
      {mines > 0 && time !== '' && <span className="bulk-note">בשדה מוקשים הזמן הוא לכל תור – משנים אותו בעריכת השאלה עצמה.</span>}
    </div>
  );
}
