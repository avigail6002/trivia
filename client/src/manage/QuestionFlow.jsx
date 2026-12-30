import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useToast } from '../components/Toast.jsx';
import { useUnsaved } from '../components/useUnsaved.js';
import Loading from '../components/Loading.jsx';

// עריכת "מהלך הצגת השאלות": זמני ברירת מחדל, נוסח האזהרה ומסכי ההסבר לכל סוג שאלה

const TYPES = [
  { id: 'choice', label: 'שאלה אמריקאית' },
  { id: 'number', label: 'שאלת מספר – ניחוש אישי' },
  // שאלת מילה – מוצגת רק אם השרת מכיר אותה
  { id: 'word', label: '🔤 שאלת מילה – ניחוש אישי', opt: true },
  { id: 'poll', label: 'סקר' },
  { id: 'boom', label: 'בום (גם שאלת מספר באופן בום)' },
  { id: 'word_boom', label: '🔤 בום מילה (שאלת מילה באופן בום)', opt: true },
  { id: 'mines', label: 'שדה מוקשים' },
  // ניחוש קבוצתי (אש נגד קרח) של שאלת מספר / מילה – מוצג רק אם השרת מכיר אותו
  { id: 'team_number', label: '🔥 שאלת מספר – ניחוש קבוצתי', team: true, opt: true },
  { id: 'team_word', label: '🔥 שאלת מילה – ניחוש קבוצתי', team: true, opt: true },
];
// מה המשתנים בטקסט ההסבר אומרים, לפי הסוג
const VARS = {
  mines: ['מספר המתמודדים', 'שניות לכל תור'],
  word: ['מספר האותיות במילה', null],
  word_boom: ['מספר האותיות במילה', 'שניות לכל ניחוש'],
  team_number: [null, 'שניות לסבב'],
  team_word: ['מספר האותיות במילה', 'שניות לסבב'],
};

const toForm = (r) => ({
  show_sec: String(r.show_sec ?? ''),
  options_sec: String(r.options_sec ?? ''),
  boom_show_sec: String(r.boom_show_sec ?? ''),
  warning: r.warning ?? '',
  intro: Object.fromEntries(TYPES.map(({ id }) => {
    const i = r.intro?.[id] || {};
    return [id, { on: !!i.on, sec: String(i.sec ?? 0), title: i.title ?? '', text: i.text ?? '' }];
  })),
});

const num = (v) => (v === '' ? NaN : Number(v));
const okSec = (v) => Number.isFinite(num(v)) && num(v) >= 0 && num(v) <= 120;

export default function QuestionFlow() {
  const toast = useToast();
  const [meta, setMeta] = useState(null);
  const [saved, setSaved] = useState(null);
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);

  const apply = (r) => { setMeta(r); const f = toForm(r); setSaved(f); setForm(f); };
  useEffect(() => { api('/api/admin/question-flow').then(apply).catch((e) => toast(e.message, 'error')); }, [toast]);

  const dirty = JSON.stringify(form) !== JSON.stringify(saved);
  useUnsaved(dirty);
  if (!form) return <Loading />;
  const setIntro = (id, patch) => setForm((f) => ({ ...f, intro: { ...f.intro, [id]: { ...f.intro[id], ...patch } } }));
  const defaultsForm = toForm(meta.defaults || {});
  const shown = TYPES.filter((t) => !t.opt || meta.intro?.[t.id] || meta.defaults?.intro?.[t.id]);

  const save = async (e) => {
    e?.preventDefault();
    if (!okSec(form.show_sec) || !okSec(form.options_sec) || !okSec(form.boom_show_sec)) { toast('זמני ברירת המחדל חייבים להיות מספר בין 0 ל-120', 'error'); return; }
    for (const t of TYPES) {
      if (!okSec(form.intro[t.id].sec)) { toast(`שניות לא תקינות ב"${t.label}" (0–120)`, 'error'); return; }
    }
    setBusy(true);
    try {
      const body = {
        show_sec: num(form.show_sec),
        options_sec: num(form.options_sec),
        boom_show_sec: num(form.boom_show_sec),
        warning: form.warning,
        intro: Object.fromEntries(TYPES.map(({ id }) => {
          const i = form.intro[id];
          return [id, { on: i.on, sec: num(i.sec), title: i.title, text: i.text }];
        })),
      };
      apply(await api('/api/admin/question-flow', { method: 'PUT', body }));
      toast('מהלך הצגת השאלות עודכן');
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={save} className="landing-editor legal-editor">
      <div className="page-head">
        <div>
          <h1>מהלך הצגת השאלות</h1>
          <p className="subtitle">כך מוצגת כל שאלה: מסך הסבר (בפעם הראשונה של כל סוג בכל משחק), השאלה, האפשרויות, ואז המענה.</p>
        </div>
        <div className="actions">
          {dirty && <button type="button" className="btn btn-ghost" onClick={() => setForm(saved)}>ביטול השינויים</button>}
          <button type="submit" className="btn btn-primary" disabled={!dirty || busy}>{busy ? 'שומר…' : 'שמירה'}</button>
        </div>
      </div>

      <section className="card le-section">
        <header className="le-section-head"><h2>הרצף</h2></header>
        <p dir="rtl" style={{ fontWeight: 600 }}>הסבר ← השאלה ← האפשרויות ← מענה</p>
        <p className="hint">שלב ההסבר מופיע רק בפעם הראשונה של כל סוג שאלה במשחק, בלי טיימר על המסך. הטיימר מוצג רק בשלב האחרון לפני המענה: כשיש אפשרויות – רק אחרי שהן נוספות למסך. בשאלה מספרית אין שלב אפשרויות. הטלפונים (ימות המשיח) נפתחים לקבלת תשובות 2 שניות לפני שהמסך מציג "הקישו".</p>
        <p dir="rtl" style={{ fontWeight: 600 }}>בבום: הסבר ← כרטיס "בום!" ← השאלה עם טיימר ← מסך הניחושים</p>
        {shown.some((t) => t.team) && (
          <>
            <p dir="rtl" style={{ fontWeight: 600 }}>בניחוש קבוצתי: הסבר ← מסך הקבוצות ← השאלה (או הרמז) ← הסבב ← התוצאה</p>
            <p className="hint">מסך הקבוצות מוצג לפני הניחוש הקבוצתי הראשון במשחק (כשמגרילים לפני כל ניחוש קבוצתי – לפני כל אחד). כל שחקן מנחש פעם אחת, בזמן המענה שנקבע בשאלה.</p>
          </>
        )}
      </section>

      <section className="card le-section">
        <header className="le-section-head"><h2>זמני ברירת מחדל לכל המערכת</h2></header>
        <p className="hint">ניתן לדרוס לכל משחק ולכל שאלה בנפרד.</p>
        <div className="le-fields">
          <div className="le-field">
            <label htmlFor="qf-show">כמה שניות מוצגת השאלה</label>
            <input id="qf-show" type="number" min={0} max={120} value={form.show_sec} onChange={(e) => setForm((f) => ({ ...f, show_sec: e.target.value }))} />
          </div>
          <div className="le-field">
            <label htmlFor="qf-opt">כמה שניות מוצגות האפשרויות לפני המענה</label>
            <input id="qf-opt" type="number" min={0} max={120} value={form.options_sec} onChange={(e) => setForm((f) => ({ ...f, options_sec: e.target.value }))} />
          </div>
          <div className="le-field">
            <label htmlFor="qf-boom">כמה שניות מוצגת שאלת הבום לפני הניחושים</label>
            <input id="qf-boom" type="number" min={0} max={120} value={form.boom_show_sec} onChange={(e) => setForm((f) => ({ ...f, boom_show_sec: e.target.value }))} />
          </div>
        </div>
        <div className="le-field">
          <label htmlFor="qf-warn">נוסח האזהרה</label>
          <input id="qf-warn" type="text" maxLength={160} value={form.warning} onChange={(e) => setForm((f) => ({ ...f, warning: e.target.value }))} />
          <p className="hint">מוצגת לשחקנים בזמן ההכנה, לפני פתיחת המענה.</p>
        </div>
      </section>

      {shown.map(({ id, label, team }, k) => {
        const i = form.intro[id];
        const isDefault = JSON.stringify(i) === JSON.stringify(defaultsForm.intro[id]);
        const vars = VARS[id] || ['מספר האפשרויות', 'שניות לניחוש בבום'];
        return (
          <section key={id} className="card le-section">
            {team && !shown[k - 1]?.team && <p className="qf-group">🔥❄ ניחוש קבוצתי · אש נגד קרח</p>}
            <header className="le-section-head">
              <h2>{label}</h2>
              <div className="le-head-actions">
                {!isDefault && (
                  <button type="button" className="link-btn" onClick={() => setIntro(id, defaultsForm.intro[id])}>↺ חזרה לנוסח המקורי</button>
                )}
                <label className="switch">
                  <input type="checkbox" checked={i.on} onChange={(e) => setIntro(id, { on: e.target.checked })} />
                  <span>{i.on ? 'מסך הסבר מוצג' : 'מסך הסבר כבוי'}</span>
                </label>
              </div>
            </header>
            <div className="le-fields">
              <div className="le-field">
                <label htmlFor={`qf-t-${id}`}>כותרת</label>
                <input id={`qf-t-${id}`} type="text" maxLength={80} value={i.title} onChange={(e) => setIntro(id, { title: e.target.value })} />
              </div>
              <div className="le-field">
                <label htmlFor={`qf-s-${id}`}>שניות (0 = עד הלחיצה של המנחה)</label>
                <input id={`qf-s-${id}`} type="number" min={0} max={120} value={i.sec} onChange={(e) => setIntro(id, { sec: e.target.value })} />
              </div>
            </div>
            <div className="le-field">
              <label htmlFor={`qf-x-${id}`}>טקסט</label>
              <textarea id={`qf-x-${id}`} rows={4} maxLength={600} value={i.text} onChange={(e) => setIntro(id, { text: e.target.value })} />
              <p className="hint">כל שורה מוצגת בנפרד.
                {vars[0] && <> <code>{'{n}'}</code> = {vars[0]}{vars[1] ? ',' : '.'}</>}
                {vars[1] && <> <code>{'{sec}'}</code> = {vars[1]}.</>}
              </p>
            </div>
          </section>
        );
      })}

      {dirty && (
        <div className="le-savebar">
          <span>יש שינויים שלא נשמרו</span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setForm(saved)}>ביטול</button>
          <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>שמירה</button>
        </div>
      )}
    </form>
  );
}
