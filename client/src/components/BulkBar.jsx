import { useState } from 'react';
import { api } from '../api.js';
import { useToast } from './Toast.jsx';
import { useConfirm } from './ConfirmDialog.jsx';
import CategoryPicker from './CategoryPicker.jsx';
import Modal from './Modal.jsx';
import { DIFFICULTY, typeOf } from '../admin/heat.js';

// הפעולות על השאלות המסומנות, בתוך הפס שבראש הטבלה (SelectStrip): "שינוי" פותח חלון עם זמן מענה / קושי / קטגוריה / זמן תמונה.
// endpoint – מאגר השאלות (ברירת מחדל) או רשימת רעיונות; השרת מקבל { ids, set }.
// canFlag – המנהלת: אפשר לסמן שהלקוח צריך להשלים את התשובה (needs_edit)
// remove – { endpoint, text(n) }: מוסיף כפתור מחיקה לכל המסומנות. children – פעולות נוספות
const BULK_TIMES = [10, 15, 20, 30];
export default function BulkBar({ selected, categories, endpoint = '/api/questions/bulk', remove = null, canFlag = false, onDone, children }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [time, setTime] = useState('');
  const [difficulty, setDifficulty] = useState('');
  const [category, setCategory] = useState(null); // null = לא משנים
  const [mediaSec, setMediaSec] = useState('');
  const [flag, setFlag] = useState('');
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const start = () => { setTime(''); setDifficulty(''); setCategory(null); setMediaSec(''); setFlag(''); setOpen(true); };

  const n = selected.length;
  const booms = selected.filter((q) => typeOf(q.type) === 'boom').length;
  const mines = selected.filter((q) => typeOf(q.type) === 'mines').length;   // בשדה מוקשים הזמן הוא לכל תור – לא משתנה כאן
  const withImages = selected.filter((q) => (q.media || []).some((m) => m.kind === 'image')).length;
  const changes = [];
  const skipped = [booms && `${booms} שאלות בום`, mines && `${mines} שאלות שדה מוקשים`].filter(Boolean).join(', ');
  if (time !== '') changes.push(`זמן מענה: ${time} שניות`);
  if (difficulty) changes.push(`רמת קושי: ${DIFFICULTY[difficulty]}`);
  if (category !== null) changes.push(category.trim() ? `קטגוריה: ${category.trim()}` : 'הסרת הקטגוריה');
  if (mediaSec !== '') changes.push(`זמן הצגת תמונות: ${Number(mediaSec) ? `${mediaSec} שניות` : 'עד הלחיצה הבאה'} (${withImages} שאלות עם תמונה)`);

  if (flag !== '') changes.push(flag === '1' ? 'הלקוח משלים את התשובה' : 'התשובה מוכנה');

  const apply = async () => {
    if (!changes.length) { toast('בחרו מה לשנות', 'error'); return; }
    const t = Number(time);
    if (time !== '' && (!Number.isInteger(t) || t < 5 || t > 120)) { toast('זמן המענה צריך להיות בין 5 ל-120 שניות', 'error'); return; }
    setBusy(true);
    try {
      const set = {};
      if (time !== '') set.time_limit_sec = t;
      if (difficulty) set.difficulty = Number(difficulty);
      if (category !== null) set.category = category.trim();
      if (mediaSec !== '') set.media_sec = Number(mediaSec);
      if (flag !== '') set.needs_edit = Number(flag);
      const r = await api(endpoint, { method: 'POST', body: { ids: selected.map((q) => q.id), set } });
      toast(n === 1 ? 'השאלה עודכנה' : `עודכנו ${remove ? n : r.changed} שאלות`);
      if (r.skipped_flag) {
        const some = r.skipped_flag === 1 ? 'בשאלה אחת' : `ב-${r.skipped_flag} שאלות`;
        const why = flag === '1' ? 'הסימון לא נוסף: שדה מוקשים או שאלה במשחק פעיל' : 'הסימון נשאר, כי התשובה עדיין חסרה';
        toast(`${some} ${why}`, 'error');
      }
      setOpen(false);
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
    <>
      {children}
      <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={start}>{canFlag ? 'שינוי בכל המסומנות' : 'שינוי קטגוריה, קושי וזמן'}</button>
      {remove && <button type="button" className="btn btn-danger btn-sm" disabled={busy} onClick={removeAll}>מחיקה</button>}
      <Modal
        open={open} title={n === 1 ? 'שינוי בשאלה המסומנת' : `שינוי ב-${n} שאלות`} onClose={() => setOpen(false)} onSubmit={apply}
        footer={<>
          <button type="submit" className="btn btn-primary" disabled={busy || !changes.length}>{busy ? 'מעדכן…' : 'עדכון'}</button>
          <button type="button" className="btn btn-ghost" onClick={() => setOpen(false)}>ביטול</button>
        </>}
      >
        <p className="hint">משתנה רק מה שתבחרו כאן. כל השאר נשאר כמו שהוא בכל שאלה.</p>
        <div className="field"><label htmlFor="bulk-cat">קטגוריה</label>
          <CategoryPicker id="bulk-cat" keep="ללא שינוי" value={category} categories={categories} onChange={setCategory} />
        </div>
        <div className="row">
          <div className="field"><label htmlFor="bulk-dif">רמת קושי</label>
            <select id="bulk-dif" value={difficulty} onChange={(e) => setDifficulty(e.target.value)}>
              <option value="">ללא שינוי</option>
              {Object.entries(DIFFICULTY).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </div>
          <div className="field"><label htmlFor="bulk-time">זמן מענה</label>
            <select id="bulk-time" value={BULK_TIMES.includes(Number(time)) || time === '' ? time : 'x'} onChange={(e) => setTime(e.target.value === 'x' ? '25' : e.target.value)}>
              <option value="">ללא שינוי</option>
              {BULK_TIMES.map((t) => <option key={t} value={t}>{t} שניות</option>)}
              <option value="x">אחר…</option>
            </select>
            {time !== '' && !BULK_TIMES.includes(Number(time)) && (
              <input type="number" min="5" max="120" value={time} onChange={(e) => setTime(e.target.value)} aria-label="שניות" />
            )}
          </div>
          {withImages > 0 && (
            <div className="field"><label htmlFor="bulk-img">זמן הצגת תמונה</label>
              <select id="bulk-img" value={mediaSec} onChange={(e) => setMediaSec(e.target.value)}>
                <option value="">ללא שינוי</option>
                <option value="0">עד הלחיצה הבאה</option>
                {[5, 10, 15, 30].map((s) => <option key={s} value={s}>{s} שניות</option>)}
              </select>
            </div>
          )}
        </div>
        {canFlag && (
          <div className="field"><label htmlFor="bulk-flag">התשובה</label>
            <select id="bulk-flag" value={flag} onChange={(e) => setFlag(e.target.value)}>
              <option value="">ללא שינוי</option>
              <option value="1">הלקוח צריך להשלים לפני המשחק</option>
              <option value="0">מוכנה, אין צורך להשלים</option>
            </select>
          </div>
        )}
        {skipped && time !== '' && <p className="hint">זמן המענה לא ישתנה ב{skipped}, כי השעון שלהן נקבע אחרת.</p>}
      </Modal>
    </>
  );
}
