// ההגדרות שמשותפות למשחק רגיל (admin/GameEditor.jsx) ולמשחק מורחב (big/Settings.jsx): השדות, הקריאה, השמירה והבדיקה
import { BACKDROPS, FIRE_ICE } from '../screen/backdrops.js';
import { DEFAULT_SETTINGS } from './heat.js';

// settings מהשרת → ערכי הטופס
export const readShared = (s = {}) => ({
  backdrop: s.backdrop || '',
  logo: s.logo || '',
  logo_view: s.logo_view || null,
  autoplay: Boolean(s.autoplay),
  exact_bonus: s.exact_bonus ?? DEFAULT_SETTINGS.exact_bonus,
  boom_bonus: s.boom_bonus ?? DEFAULT_SETTINGS.boom_bonus,
  boom_guess_sec: s.boom_guess_sec ?? DEFAULT_SETTINGS.boom_guess_sec,
  show_sec: s.show_sec ?? '',
  options_sec: s.options_sec ?? '',
});

// ערכי הטופס → מה שנשלח לשמירה. זמן ריק = ברירת המחדל של המערכת
const secOrNull = (v) => (v === '' || v == null ? null : Number(v));
export const sharedBody = (f) => ({
  backdrop: f.backdrop || '',
  logo: f.logo || '',
  logo_view: f.logo ? f.logo_view : null,
  autoplay: Boolean(f.autoplay),
  exact_bonus: Number(f.exact_bonus) || 0,
  boom_bonus: Number(f.boom_bonus) || 0,
  boom_guess_sec: Number(f.boom_guess_sec) || DEFAULT_SETTINGS.boom_guess_sec,
  show_sec: secOrNull(f.show_sec),
  options_sec: secOrNull(f.options_sec),
});

// body – התוצאה של sharedBody. מחזיר הודעת שגיאה, או '' כשהכול תקין
export function sharedError(body) {
  if (body.exact_bonus < 0 || body.boom_bonus < 0) return 'בונוס לא יכול להיות שלילי';
  if (!(body.boom_guess_sec >= 3 && body.boom_guess_sec <= 60)) return 'שעון הניחוש בבום צריך להיות בין 3 ל-60 שניות';
  for (const [k, l] of [['show_sec', 'זמן הצגת השאלה'], ['options_sec', 'זמן הצגת האפשרויות']]) {
    if (body[k] !== null && !(body[k] >= 0 && body[k] <= 120)) return `${l} צריך להיות בין 0 ל-120 שניות (או ריק)`;
  }
  return '';
}

// label, first – לבחירה אחרת (manage/WaitPages.jsx). more – רקעים שהועלו: [{ k, label, desc, url, onRemove }]; children – כרטיס ההעלאה (big/Backdrops.jsx)
const GAME_BACK = { k: '', url: FIRE_ICE, label: 'אש וקרח', desc: 'הרקע הרגיל של 7 בום' };
export function BackdropPick({ value, onChange, label = 'הרקע של מסך ההקרנה', first = [GAME_BACK], more = [], children }) {
  return (
    <div className="field">
      <label>{label}</label>
      <div className="choice-cards backdrop-cards" role="radiogroup" aria-label={label}>
        {[...first, ...BACKDROPS, ...more].map((b) => (
          <label key={b.k} className={`choice ${value === b.k ? 'on' : ''}`}>
            <input type="radio" name="backdrop" checked={value === b.k} onChange={() => onChange(b.k)} />
            <i className="backdrop-thumb" style={b.url ? { backgroundImage: `url(${b.url})` } : undefined} aria-hidden="true" />
            <b>{b.label}</b>
            <small>{b.desc}</small>
            {b.onRemove && <button type="button" className="backdrop-x" title="הסרת הרקע" aria-label="הסרת הרקע" onClick={(e) => { e.preventDefault(); b.onRemove(); }}>×</button>}
          </label>
        ))}
        {children}
      </div>
    </div>
  );
}

// children – איך עוצרים את הריצה (שונה בין לוח המנחה למסך ההפעלה של משחק מורחב)
export function AutoplayPick({ value, onChange, children }) {
  return (
    <label className={`choice auto-choice ${value ? 'on' : ''}`}>
      <input type="checkbox" checked={Boolean(value)} onChange={(e) => onChange(e.target.checked)} />
      <b>▶▶ ריצה אוטומטית</b>
      <small>
        אחרי פתיחת פרק השאלות רצות לבד: פתיחה, סגירה בסוף הזמן, חשיפה, השאלה הבאה ופתיחת הפרק הבא.
        {' '}{children}
      </small>
    </label>
  );
}

// timing – ברירות המחדל של המערכת לזמני ההצגה; boomHint – למי הולך בונוס הבום; children – שדות נוספים
export function TimingFields({ form, onChange, timing, boomHint, children }) {
  const num = (key) => ({ type: 'number', value: form[key] ?? '', onChange: (e) => onChange({ [key]: e.target.value }) });
  const byDefault = (key) => (timing?.[key] != null ? String(timing[key]) : 'ברירת מחדל');
  return (
    <div className="settings-grid">
      <div className="field">
        <label htmlFor="g_exact">🎯 בונוס פגיעה מדויקת</label>
        <span className="input-suffix"><input id="g_exact" min="0" step="50" {...num('exact_bonus')} /> נק׳</span>
        <p className="hint">נוסף למי שקיבל דיוק מלא (100%) בשאלה.</p>
      </div>
      <div className="field">
        <label htmlFor="g_boom">💥 בונוס לזוכה בבום</label>
        <span className="input-suffix"><input id="g_boom" min="0" step="50" {...num('boom_bonus')} /> נק׳</span>
        <p className="hint">{boomHint}</p>
      </div>
      <div className="field">
        <label htmlFor="g_guess">⏱ שעון ניחוש בבום</label>
        <span className="input-suffix"><input id="g_guess" min="3" max="60" {...num('boom_guess_sec')} /> שניות</span>
        <p className="hint">מי שלא מקיש ניחוש בזמן הזה – מודח מהבום.</p>
      </div>
      <div className="field">
        <label htmlFor="g_show">🕑 זמן הצגת השאלה</label>
        <span className="input-suffix"><input id="g_show" min="0" max="120" placeholder={byDefault('show_sec')} {...num('show_sec')} /> שניות</span>
        <p className="hint">כמה זמן השאלה על המסך לפני שאפשר להקיש. ריק = ברירת המחדל של המערכת, 0 = בלי המתנה.</p>
      </div>
      <div className="field">
        <label htmlFor="g_opts">🔤 זמן הצגת האפשרויות</label>
        <span className="input-suffix"><input id="g_opts" min="0" max="120" placeholder={byDefault('options_sec')} {...num('options_sec')} /> שניות</span>
        <p className="hint">באמריקאית ובסקר: כמה זמן האפשרויות על המסך לפני שאפשר להקיש. אפשר לשנות גם בשאלה עצמה.</p>
      </div>
      {children}
    </div>
  );
}
