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
      <p className="hint">העמודות של <b>💣 שדה מוקשים</b> ושל <b>🔥❄ השאלות הקבוצתיות</b> נמצאות בסוף התבנית, אחרי "אחוז 4".</p>
      <table className="csv-cols">
        <thead>
          <tr><th>עמודה</th><th>למי</th><td><b>מה כותבים</b></td></tr>
        </thead>
        <tbody>
          <tr><th>שאלה</th><th>כולן</th><td>נוסח השאלה (חובה). בבום – סיפור המסגרת. במילה קבוצתית – הרמז</td></tr>
          <tr><th>סוג <code>type</code></th><th>כולן</th><td><b>אמריקאית</b> (<code>choice</code>, גם ריק), <b>מספרית</b> (<code>number</code>), <b>סקר</b> (<code>poll</code>), <b>בום</b> (<code>boom</code>),
            {' '}<b>שדה מוקשים</b> (<code>mines</code>), <b>מספר קבוצתי</b> (<code>team_number</code>), <b>מילה קבוצתית</b> (<code>team_word</code>)</td></tr>
          <tr><th>קטגוריה</th><th>כולן</th><td>לא חובה</td></tr>
          <tr><th>זמן מענה</th><th>כולן חוץ מבום</th><td>בשניות (ריק = 15). 💣 – הזמן לכל תור (5–60, ריק = 10). 🔥🔤 – אורך הסבב (30–300, ריק = 90)</td></tr>
          <tr><th>תשובה 1 … 4</th><th>🎯 📊</th><td>2 עד 4 תשובות</td></tr>
          <tr><th>אחוז 1 … 4</th><th>🎯</th><td>0–100 לכל תשובה (100 = אש, 0 = קפוא), לפחות אחת מעל 0</td></tr>
          <tr><th>שואלים על <code>ask_option</code></th><th>📊</th><td>מספר התשובה (1–4) שעליה ישאלו "כמה אחוז בחרו בה?" (ריק = 1)</td></tr>
          <tr><th>ערך אמת <code>answer_value</code></th><th>🔢 🔥</th><td>מספר שלם (חובה). במספר קבוצתי – המספר הסודי (0 עד 999,999,999)</td></tr>
          <tr><th>יחידה <code>unit</code></th><th>🔢 🔥</th><td>למשל "במיליונים" (לא חובה)</td></tr>
          <tr><th>סולם <code>scale</code></th><th>🔢</th><td><code>percent</code> – אחוז קרבה (ברירת מחדל) · <code>log</code> – יחסי · <code>linear</code> – ליניארי</td></tr>
          <tr><th>גבול טעות <code>tolerance</code></th><th>🔢</th><td>percent: אחוז T (ריק = 100) · log: K (ריק = 10) · linear: טווח (חובה)</td></tr>
          <tr><th>מספר סודי <code>target</code></th><th>💥</th><td>כל מספר שלם (עד 9 ספרות), או ריק = הגרלה אוטומטית (באותה עמודה של "ערך אמת")</td></tr>
          <tr><th>ראשוני <code>target_prime</code></th><th>💥</th><td>1 = להגריל רק מספר ראשוני, ריק/0 = כל מספר</td></tr>
          <tr><th>נכונות</th><th>💣</th><td>התשובות הנכונות, מופרדות בפסיק. תשובה שיש בה פסיק – מפרידים את כל הרשימה בנקודה-פסיק (;) או בשורה חדשה בתוך התא</td></tr>
          <tr><th>מוקשים</th><th>💣</th><td>המוקשים, באותה צורה. הסבר קצר למוקש – בסוגריים אחריו, למשל <code>אפרים (בנו של יוסף)</code>. יחד עם הנכונות: 9 עד 60 תשובות, לפחות נכונה אחת ומוקש אחד</td></tr>
          <tr><th>מתמודדים</th><th>💣</th><td>2–12 (ריק = 4)</td></tr>
          <tr><th>סדר תורות</th><th>💣</th><td><b>לפי הסדר</b> (ריק) או <b>הגרלה בכל תור</b></td></tr>
          <tr><th>נקודות לשורדים</th><th>💣</th><td>הנקודות שהשורדים מתחלקים בהן (ריק = 200)</td></tr>
          <tr><th>טווח מ- · טווח עד</th><th>🔥</th><td>טווח לרמז על המסך, למשל 900 ו-1000 (לא חובה – שניהם או אף אחד)</td></tr>
          <tr><th>מילה</th><th>🔤</th><td>2–6 אותיות, בלי רווחים (חובה) – כולה בעברית או כולה באנגלית</td></tr>
          <tr><th>קוד התשובה</th><th>🔤</th><td>לא חובה: הספרות שמקישים למילה הנכונה – ספרה 1–9 לכל אות, לפי הסדר (אות שחוזרת – אותה ספרה), למשל <code>3175</code>. ריק = סידור אקראי בכל משחק</td></tr>
          <tr><th>אותיות מסיחות</th><th>🔤</th><td>אותיות שאינן במילה, למשל <code>שרמ</code> (ריק = המערכת משלימה עד 9)</td></tr>
          <tr><th>העלמת אות כל</th><th>🔤</th><td>כל כמה שניות נעלמת אות מסיחה: 5–60, או 0 = בלי (ריק = 13)</td></tr>
          <tr><th>נקודות לקבוצה · בונוס פגיעה</th><th>🔥 🔤</th><td>לכל מי שניחש בקבוצה המנצחת (ריק = 100), ולמי שפגע בדיוק (ריק = 50)</td></tr>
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
          {result.skipped?.length > 0 && (
            <div className="alert alert-info">
              <b>{result.skipped.length === 1 ? 'שאלה אחת לא נוספה' : `${result.skipped.length} שאלות לא נוספו`} – כבר יש במאגר שאלה באותו נוסח ובאותה קטגוריה:</b>
              <ul className="import-errors">
                {result.skipped.map((x) => <li key={x.line}>שורה {x.line} · «{x.text}» – {x.reason}</li>)}
              </ul>
            </div>
          )}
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
