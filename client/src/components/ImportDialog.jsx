import { useEffect, useState } from 'react';
import { api } from '../api.js';
import Modal from './Modal.jsx';

export default function ImportDialog({ open, onClose, onImported }) {
  const [file, setFile] = useState(null);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) { setFile(null); setResult(null); setError(''); }
  }, [open]);

  const handleSubmit = async () => {
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    setBusy(true);
    setError('');
    try {
      setResult(await api('/api/questions/import', { method: 'POST', body: fd }));
      onImported();
    } catch (err) {
      setResult(null);
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open} wide title="ייבוא שאלות מקובץ" onClose={onClose} onSubmit={handleSubmit}
      footer={<>
        <button type="submit" className="btn btn-primary" disabled={busy || !file}>ייבוא</button>
        <button type="button" className="btn btn-ghost" onClick={onClose}>סגירה</button>
      </>}
    >
      <p className="hint">
        הורידו את <a href="/api/questions/template.xlsx">תבנית האקסל</a>, מלאו אותה, שמרו והעלו כאן. שאלה שכבר קיימת במאגר לא תיכנס פעמיים.
      </p>
      <p className="hint">השורה הראשונה היא כותרות, והשאלות נקראות משורה 2 – שאלה אחת בכל שורה. העמודה <b>סוג</b> קובעת אילו עמודות ממלאים – את השאר משאירים ריקות.</p>
      <p className="hint">🔥❄ <b>שאלות קבוצתיות</b> (מספר קבוצתי, מילה קבוצתית) מוסיפים דרך הטופס – "+ שאלה חדשה". הייבוא מקובץ לא תומך בהן בשלב זה.</p>
      <table className="csv-cols">
        <thead>
          <tr><th>עמודה</th><th>למי</th><td><b>מה כותבים</b></td></tr>
        </thead>
        <tbody>
          <tr><th>שאלה</th><th>כולן</th><td>נוסח השאלה (חובה). בבום – סיפור המסגרת</td></tr>
          <tr><th>סוג <code>type</code></th><th>כולן</th><td><b>אמריקאית</b> (<code>choice</code>, גם ריק), <b>מספרית</b> (<code>number</code>), <b>סקר</b> (<code>poll</code>), <b>בום</b> (<code>boom</code>)</td></tr>
          <tr><th>קטגוריה</th><th>כולן</th><td>לא חובה</td></tr>
          <tr><th>זמן מענה</th><th>כולן חוץ מבום</th><td>בשניות (ריק = 20)</td></tr>
          <tr><th>תשובה 1 … 4</th><th>🎯 📊</th><td>2 עד 4 תשובות</td></tr>
          <tr><th>אחוז 1 … 4</th><th>🎯</th><td>0–100 לכל תשובה (100 = אש, 0 = קפוא), לפחות אחת מעל 0</td></tr>
          <tr><th>שואלים על <code>ask_option</code></th><th>📊</th><td>מספר התשובה (1–4) שעליה ישאלו "כמה אחוז בחרו בה?" (ריק = 1)</td></tr>
          <tr><th>תשובה נכונה <code>answer_value</code></th><th>🔢</th><td>מספר שלם (חובה)</td></tr>
          <tr><th>יחידה <code>unit</code></th><th>🔢</th><td>למשל "במיליונים" (לא חובה)</td></tr>
          <tr><th>סולם <code>scale</code></th><th>🔢</th><td><code>percent</code> – אחוז קרבה (ברירת מחדל) · <code>log</code> – יחסי · <code>linear</code> – ליניארי</td></tr>
          <tr><th>גבול טעות <code>tolerance</code></th><th>🔢</th><td>percent: אחוז T (ריק = 100) · log: K (ריק = 10) · linear: טווח (חובה)</td></tr>
          <tr><th>מספר סודי <code>target</code></th><th>💥</th><td>כל מספר שלם (עד 9 ספרות), או ריק = הגרלה אוטומטית</td></tr>
          <tr><th>ראשוני <code>target_prime</code></th><th>💥</th><td>1 = להגריל רק מספר ראשוני, ריק/0 = כל מספר</td></tr>
        </tbody>
      </table>
      <div className="csv-example" dir="rtl">
        שמות העמודות המדויקים מופיעים ב<a href="/api/questions/template.xlsx">תבנית</a> – הכי בטוח להתחיל ממנה. אפשר להעלות גם קובץ CSV (<a href="/api/questions/template.csv">תבנית CSV</a>).
      </div>
      <div className="field">
        <label htmlFor="importFile">קובץ אקסל או CSV</label>
        <input
          type="file" id="importFile" accept=".xlsx,.csv" required
          onChange={(e) => { setFile(e.target.files[0] || null); setResult(null); }}
        />
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {result && (
        <>
          <div className="alert alert-ok">
            נוספו {result.inserted} שאלות
            {result.duplicates > 0 && ` · ${result.duplicates} כבר היו במאגר ודולגו`}
          </div>
          {result.errors.length > 0 && (
            <div className="alert alert-error">
              <b>{result.errors.length} שורות לא נקלטו:</b>
              <ul className="import-errors">
                {result.errors.map((x) => <li key={x.line}>שורה {x.line}: {x.message}</li>)}
              </ul>
            </div>
          )}
        </>
      )}
    </Modal>
  );
}
