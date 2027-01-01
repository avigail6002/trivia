import WaitPage from '../screen/WaitPage.jsx';
import { BACKDROPS, FIRE_ICE, backdropUrl, uploadedUrl } from '../screen/backdrops.js';
import WAIT_PAGE from '../../../shared/wait-page.json';

const LABELS = { before: 'לפני ההתחלה', break: 'עצירה באמצע', end: 'סיום המשחק' };

const BACK_OF = { before: 'הרקע לפני ההתחלה', break: 'הרקע בעצירה באמצע', end: 'הרקע במסך הסיום' };

// "כמו בכל משחק": חצי אש וקרח, חצי רקע ניטרלי
const ANY = { background: `url(${FIRE_ICE}) right / 50% 100% no-repeat, url(${BACKDROPS[0].url}) left / 50% 100% no-repeat` };

// גלריית הרקעים: לחיצה על תמונה בוחרת, והתצוגה המקדימה מתחלפת מיד. settings – של המשחק (חסר = בנוסח הכללי)
function Backs({ kind, value, onPick, settings, uploads }) {
  const list = [
    { k: '', url: settings && (backdropUrl(settings.backdrop || '') || FIRE_ICE), label: settings ? 'הרקע של המשחק' : 'כמו בכל משחק' },
    { k: 'fire-ice', url: FIRE_ICE, label: 'אש וקרח' }, ...BACKDROPS,
    ...uploads.map((f) => ({ k: f, url: uploadedUrl(f), label: 'רקע שהועלה' })),
  ];
  if (!list.some((b) => b.k === value)) list.push({ k: value, url: backdropUrl(value), label: 'הרקע הנוכחי' });   // הוסר מהרשימה ועדיין בשימוש
  return (
    <fieldset>
      <legend>{BACK_OF[kind]}</legend>
      <div className="wait-backs-in">
        {list.map((b) => (
          <label key={b.k} className={`wait-back ${value === b.k ? 'on' : ''}`} style={b.url ? { backgroundImage: `url(${b.url})` } : ANY}>
            <input type="radio" name="wait-back" checked={value === b.k} onChange={() => onPick(b.k)} />
            <b>{b.label}</b>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

// עריכת הדפים, עם תצוגה מקדימה. kinds – אילו: במשחק אחד רק דפי ההמתנה (WaitBar.jsx), ובנוסח הכללי גם מסך הסיום (manage/WaitPages.jsx).
// form / onChange – הדף המלא; base – הנוסח שחוזרים אליו (baseName – איך קוראים לו בכפתור); uploads – רקעים שהועלו
export default function WaitEdit({ kinds, form, onChange, kind, onKind, base, baseName, settings, uploads = [], phone, code }) {
  const cur = form[kind];
  const put = (key) => (e) => onChange({ ...form, [kind]: { ...cur, [key]: e.target.value } });
  const own = cur.title !== base[kind].title || cur.text !== base[kind].text || cur.backdrop !== base[kind].backdrop;
  const oneBack = kinds.every((k) => form[k].backdrop === cur.backdrop);
  const backTo = (ks, backdrop) => onChange({ ...form, ...Object.fromEntries(ks.map((k) => [k, { ...form[k], backdrop }])) });
  const seen = { ...form, [kind]: { ...cur, title: cur.title.trim() || base[kind].title } };   // כותרת ריקה = הכותרת של base
  return (
    <div className="wait-edit">
      <div className="seg" role="group" aria-label="איזה דף לערוך">
        {kinds.map((k) => <button key={k} type="button" className={kind === k ? 'on' : ''} aria-pressed={kind === k} onClick={() => onKind(k)}>{LABELS[k]}</button>)}
      </div>
      <div className="wait-preview"><WaitPage kind={kind} page={seen} settings={settings} phone={phone} code={code} /></div>
      <div className="wait-fields">
        <label className="field"><span>כותרת</span><input type="text" maxLength={WAIT_PAGE.title_max} value={cur.title} placeholder={base[kind].title} onChange={put('title')} /></label>
        <label className="field"><span>טקסט</span><textarea rows={2} maxLength={WAIT_PAGE.text_max} value={cur.text} onChange={put('text')} /></label>
        {kind === 'before' && <label className="check-line"><input type="checkbox" checked={form.join} onChange={(e) => onChange({ ...form, join: e.target.checked })} /> להציג את הטלפון והקוד להצטרפות</label>}
        {kind === 'end' && <label className="check-line"><input type="checkbox" checked={form.site} onChange={(e) => onChange({ ...form, site: e.target.checked })} /> להציג בקטנה את כתובת האתר</label>}
        {kind === 'end' && <label className="field wait-sec"><span>כמה שניות המנצחים על המסך לפני מסך הסיום</span><input type="number" min={5} max={600} required value={form.end_sec} onChange={(e) => onChange({ ...form, end_sec: e.target.value === '' ? '' : Number(e.target.value) })} /></label>}
        {own && <div><button type="button" className="link-btn" onClick={() => onChange({ ...form, [kind]: base[kind] })}>↺ חזרה {baseName}</button></div>}
      </div>
      <div className="wait-backs">
        <Backs kind={kind} value={cur.backdrop} onPick={(k) => backTo([kind], k)} settings={settings} uploads={uploads} />
        {!oneBack && <button type="button" className="link-btn" onClick={() => backTo(kinds, cur.backdrop)}>אותו רקע בכל הדפים</button>}
      </div>
    </div>
  );
}
