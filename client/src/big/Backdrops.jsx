import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { BackdropPick } from '../admin/GameSettings.jsx';
import Modal from '../components/Modal.jsx';
import { useConfirm } from '../components/ConfirmDialog.jsx';
import { useToast } from '../components/Toast.jsx';
import { backdropUrl, uploadedUrl } from '../screen/backdrops.js';

const W = 1920;
const GOAL = 0.4;   // הבהירות המרבית של האזורים הבהירים בתמונה: מעל זה הכיתוב הלבן לא נקרא מרחוק

// תמונה מהמחשב או מהטלפון → JPG ברוחב מסך. תמונה בהירה מוכהה כאן, וכך התצוגה בבחירה היא מה שיהיה במסך
async function prepare(file) {
  const pic = await createImageBitmap(file).catch(() => { throw new Error('לא הצלחנו לפתוח את התמונה. נסו תמונת JPG או PNG'); });
  if (pic.width < 800 || pic.height < 450) throw new Error('התמונה קטנה מדי למסך גדול. צריך לפחות 800 על 450 פיקסלים');
  const k = Math.min(1, Math.max(W / pic.width, 1080 / pic.height), 4000 / Math.max(pic.width, pic.height));
  const c = document.createElement('canvas');
  c.width = Math.round(pic.width * k);
  c.height = Math.round(pic.height * k);
  const g = c.getContext('2d');
  g.fillStyle = '#0C1214';
  g.fillRect(0, 0, c.width, c.height);
  g.drawImage(pic, 0, 0, c.width, c.height);
  const s = document.createElement('canvas');
  s.width = 48; s.height = 27;
  const sg = s.getContext('2d');
  sg.drawImage(c, 0, 0, 48, 27);
  const px = sg.getImageData(0, 0, 48, 27).data;
  const light = Array.from({ length: 48 * 27 }, (_, i) => (0.2126 * px[i * 4] + 0.7152 * px[i * 4 + 1] + 0.0722 * px[i * 4 + 2]) / 255).sort((a, b) => a - b)[Math.floor(48 * 27 * 0.9)];
  if (light > GOAL) {
    const v = Math.round((255 * GOAL) / light);
    g.globalCompositeOperation = 'multiply';   // מכהה בלי לאפור את הצבעים
    g.fillStyle = `rgb(${v}, ${v}, ${v})`;
    g.fillRect(0, 0, c.width, c.height);
  }
  return new Promise((ok) => { c.toBlob(ok, 'image/jpeg', 0.86); });
}

// כרטיס ההעלאה. onPick מקבל את התמונה המוכנה
function UploadCard({ busy, onPick }) {
  const toast = useToast();
  const input = useRef(null);
  const [over, setOver] = useState(false);
  const pick = async (file) => {
    if (!file || busy) return;
    try { onPick(await prepare(file)); } catch (e) { toast(e.message, 'error'); }
  };
  return (
    <button type="button" className={`choice backdrop-add ${over ? 'is-drop' : ''}`} disabled={busy} onClick={() => input.current.click()}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); pick(e.dataTransfer.files?.[0]); }}>
      <i className="backdrop-thumb" aria-hidden="true">+</i>
      <b>{busy ? 'מעלה…' : 'העלאת רקע'}</b>
      <small>תמונה לרוחב, JPG או PNG</small>
      <input ref={input} type="file" accept="image/*" hidden onClick={(e) => e.stopPropagation()} onChange={(e) => { pick(e.target.files[0]); e.target.value = ''; }} />
    </button>
  );
}
const formOf = (blob) => { const f = new FormData(); f.append('image', blob, 'backdrop.jpg'); return f; };
const KEEP = 'משחקים שכבר בחרו בו ימשיכו להציג אותו.';

// בהגדרות של משחק: הרקעים הקבועים, המשותפים ושל המוסד. המנהלת בוחרת למי הרקע שהעלתה; מוסד מעלה רק לעצמו
export function GameBackdrops({ game, admin, value, onChange }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [list, setList] = useState({ shared: [], own: [] });
  const [busy, setBusy] = useState(false);
  const [asked, setAsked] = useState(null);     // { blob, url }: ממתין לבחירה למי הרקע
  const base = `/api/big/${game.id}/backdrops`;
  useEffect(() => { api(base).then(setList).catch(() => null); }, [base]);
  useEffect(() => () => { if (asked) URL.revokeObjectURL(asked.url); }, [asked]);

  const send = async (blob, all) => {
    setBusy(true);
    try {
      const { file, ...next } = await api(`${base}${all ? '?all=1' : ''}`, { method: 'POST', body: formOf(blob) });
      setList(next);
      setAsked(null);
      onChange(file);
      toast('הרקע נוסף ונבחר. נשאר ללחוץ "שמירה"');
    } catch (e) { toast(e.message, 'error'); } finally { setBusy(false); }
  };
  const remove = async (b, all) => {
    if (!(await confirm({ title: 'להסיר את הרקע?', text: `הוא לא יופיע יותר ברשימה ${all ? 'של כל המוסדות' : 'של המוסד'}. ${KEEP}`, ok: 'הסרה', tone: 'danger' }))) return;
    try { setList(await api(`${base}/${b.id}${all ? '?all=1' : ''}`, { method: 'DELETE' })); } catch (e) { toast(e.message, 'error'); }
  };
  const own = list.own.map((b) => ({ k: b.file, url: uploadedUrl(b.file), label: admin ? 'רק למוסד הזה' : 'הרקע שלכם', desc: admin ? game.institution : 'רק באזור שלכם', onRemove: () => remove(b, false) }));
  const shared = list.shared.filter((b) => !own.some((o) => o.k === b.file))
    .map((b) => ({ k: b.file, url: uploadedUrl(b.file), label: admin ? 'לכל המוסדות' : 'רקע נוסף', desc: admin ? 'כל מוסד יכול לבחור בו' : 'מתוך הרקעים של 7 בום', onRemove: admin ? () => remove(b, true) : null }));
  const more = [...shared, ...own];
  // רקע שהוסר מהרשימה ועדיין בשימוש במשחק הזה
  if (/^backdrop-/.test(value) && !more.some((b) => b.k === value)) more.push({ k: value, url: backdropUrl(value), label: 'הרקע הנוכחי', desc: 'הוסר מהרשימה' });

  return (
    <>
      <BackdropPick value={value} onChange={onChange} more={more}>
        <UploadCard busy={busy} onPick={(blob) => (admin ? setAsked({ blob, url: URL.createObjectURL(blob) }) : send(blob, false))} />
      </BackdropPick>
      <Modal open={Boolean(asked)} title="למי הרקע הזה?" onClose={() => setAsked(null)}
        footer={<>
          <button type="button" className="btn btn-primary" disabled={busy} onClick={() => send(asked.blob, false)}>{`רק ל${game.institution ? `"${game.institution}"` : 'מוסד הזה'}`}</button>
          <button type="button" className="btn btn-outline" disabled={busy} onClick={() => send(asked.blob, true)}>לכל המוסדות</button>
          <button type="button" className="btn btn-ghost" onClick={() => setAsked(null)}>ביטול</button>
        </>}>
        {asked && <img className="backdrop-big" src={asked.url} alt="הרקע שנבחר" />}
      </Modal>
    </>
  );
}

// ניהול ← מוסדות: הרקעים שכל המוסדות יכולים לבחור
export function SharedBackdrops() {
  const toast = useToast();
  const confirm = useConfirm();
  const [list, setList] = useState([]);
  const [busy, setBusy] = useState(false);
  const url = '/api/institutions/backdrops';
  useEffect(() => { api(url).then(setList).catch((e) => toast(e.message, 'error')); }, [toast]);
  const add = async (blob) => {
    setBusy(true);
    try { setList(await api(url, { method: 'POST', body: formOf(blob) })); toast('הרקע נוסף לכל המוסדות'); } catch (e) { toast(e.message, 'error'); } finally { setBusy(false); }
  };
  const remove = async (b) => {
    if (!(await confirm({ title: 'להסיר את הרקע?', text: `הוא לא יופיע יותר אצל אף מוסד. ${KEEP}`, ok: 'הסרה', tone: 'danger' }))) return;
    try { setList(await api(`${url}/${b.id}`, { method: 'DELETE' })); } catch (e) { toast(e.message, 'error'); }
  };
  return (
    <section className="card backdrop-shared">
      <h2>רקעים לכל המוסדות</h2>
      <p className="hint">כל מוסד יכול לבחור בהם בהגדרות המשחק שלו, לצד הרקעים הקבועים.</p>
      <div className="choice-cards backdrop-cards">
        {list.map((b) => (
          <div key={b.id} className="choice">
            <i className="backdrop-thumb" style={{ backgroundImage: `url(${uploadedUrl(b.file)})` }} role="img" aria-label="רקע שהועלה" />
            <button type="button" className="backdrop-x" title="הסרת הרקע" aria-label="הסרת הרקע" onClick={() => remove(b)}>×</button>
          </div>
        ))}
        <UploadCard busy={busy} onPick={add} />
      </div>
    </section>
  );
}
