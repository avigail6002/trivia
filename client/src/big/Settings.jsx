import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { AutoplayPick, TimingFields, readShared, sharedBody, sharedError } from '../admin/GameSettings.jsx';
import { GameBackdrops } from './Backdrops.jsx';
import LogoPicker from '../admin/LogoPicker.jsx';
import Loading from '../components/Loading.jsx';
import { useToast } from '../components/Toast.jsx';
import { useUnsaved } from '../components/useUnsaved.js';

// טאב ההגדרות של משחק מורחב: רק מה שמשפיע בו. אותם שדות ואותה שמירה כמו במשחק רגיל
export default function Settings({ game, admin, locked, onSaved }) {
  const toast = useToast();
  const [form, setForm] = useState(null);
  const [saved, setSaved] = useState('');
  const [timing, setTiming] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const bodyOf = (f) => ({ name: f.name.trim(), settings: sharedBody(f) });
  const fill = (d) => { const f = { name: d.name, ...readShared(d.settings) }; setForm(f); setSaved(JSON.stringify(bodyOf(f))); };
  useEffect(() => {
    api(`/api/games/${game.id}`).then(fill).catch((e) => setError(e.message));
    api('/api/questions/timing').then(setTiming).catch(() => null);
  }, [game.id]);
  const dirty = Boolean(form) && !locked && JSON.stringify(bodyOf(form)) !== saved;
  useUnsaved(dirty);

  if (!form) return error ? <div className="alert alert-error">{error}</div> : <Loading />;
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const save = async (e) => {
    e.preventDefault();
    const body = bodyOf(form);
    const bad = body.name ? sharedError(body.settings) : 'חסר שם למשחק';
    setError(bad);
    if (bad) return;
    setBusy(true);
    try { fill(await api(`/api/games/${game.id}`, { method: 'PUT', body })); toast('ההגדרות נשמרו'); onSaved(); } catch (err) { setError(err.message); } finally { setBusy(false); }
  };

  return (
    <form className="big-set" onSubmit={save} noValidate>
      <div inert={locked || busy}>
        <section className="card">
          <h2>המסך</h2>
          <label className="field"><span>שם המשחק</span><input type="text" maxLength={80} value={form.name} onChange={(e) => set({ name: e.target.value })} /></label>
          <LogoPicker value={form.logo} view={form.logo_view} onChange={(logo, logo_view) => set({ logo, logo_view })} />
          <GameBackdrops game={game} admin={admin} value={form.backdrop} onChange={(backdrop) => set({ backdrop })} />
        </section>
        <section className="card">
          <h2>מהלך המשחק</h2>
          <AutoplayPick value={form.autoplay} onChange={(autoplay) => set({ autoplay })}>
            אפשר לעצור בכל רגע במסך ההפעלה. כדי שהריצה תעצור לפני שאלה מסוימת, מסמנים ✋ לידה בעריכת השאלות.
          </AutoplayPick>
          <TimingFields form={form} onChange={set} timing={timing} boomHint="לקבוצה של מי שניצח בבום." />
        </section>
      </div>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      {dirty && (
        <div className="editor-savebar">
          <span>יש שינויים שלא נשמרו</span>
          <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'שומר…' : 'שמירה'}</button>
        </div>
      )}
    </form>
  );
}
