import WaitPage from '../screen/WaitPage.jsx';
import WAIT_PAGE from '../../../shared/wait-page.json';

const KINDS = [['before', 'לפני ההתחלה'], ['break', 'עצירה באמצע'], ['end', 'סיום המשחק']];

// עריכת דף ההמתנה ומסך הסיום, עם תצוגה מקדימה: במשחק אחד (WaitBar.jsx) ובנוסח הכללי (manage/WaitPages.jsx).
// form / onChange – הדף המלא; base – הנוסח שחוזרים אליו (baseName – איך קוראים לו בכפתור); site – להציג את הבחירה של כתובת האתר
export default function WaitEdit({ form, onChange, kind, onKind, base, baseName, settings, phone, code, site }) {
  const cur = form[kind];
  const put = (key) => (e) => onChange({ ...form, [kind]: { ...cur, [key]: e.target.value } });
  const own = cur.title !== base[kind].title || cur.text !== base[kind].text;
  const seen = { ...form, [kind]: { ...cur, title: cur.title.trim() || base[kind].title } };   // כותרת ריקה = הכותרת של base
  return (
    <div className="wait-edit">
      <div className="seg" role="group" aria-label="איזה דף לערוך">
        {KINDS.map(([k, label]) => <button key={k} type="button" className={kind === k ? 'on' : ''} aria-pressed={kind === k} onClick={() => onKind(k)}>{label}</button>)}
      </div>
      <div className="wait-preview"><WaitPage kind={kind} page={seen} settings={settings} phone={phone} code={code} /></div>
      <div className="wait-fields">
        <label className="field"><span>כותרת</span><input type="text" maxLength={WAIT_PAGE.title_max} value={cur.title} placeholder={base[kind].title} onChange={put('title')} /></label>
        <label className="field"><span>טקסט</span><textarea rows={2} maxLength={WAIT_PAGE.text_max} value={cur.text} onChange={put('text')} /></label>
        {kind === 'before' && <label className="check-line"><input type="checkbox" checked={form.join} onChange={(e) => onChange({ ...form, join: e.target.checked })} /> להציג את הטלפון והקוד להצטרפות</label>}
        {kind === 'end' && site && <label className="check-line"><input type="checkbox" checked={form.site} onChange={(e) => onChange({ ...form, site: e.target.checked })} /> להציג בקטנה את כתובת האתר</label>}
        {own && <div><button type="button" className="link-btn" onClick={() => onChange({ ...form, [kind]: base[kind] })}>↺ חזרה {baseName}</button></div>}
      </div>
    </div>
  );
}
