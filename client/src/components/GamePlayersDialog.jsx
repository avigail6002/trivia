import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useToast } from './Toast.jsx';
import Modal from './Modal.jsx';
import Avatar from './Avatar.jsx';

// הוספת שחקנים למשחק מראש, לפני שהם מתקשרים: הקלדה / הדבקה של שמות וטלפונים, ובחירה מהשחקנים שכבר רשומים.
// games – המשחקים לבחירה (רק כשאין משחק קבוע). gameId – המשחק שנבחר מראש. fixed – המשחק קבוע (לוח המנחה)
// assign – שיוך של שחקנים שכבר סומנו ברשימה: בוחרים רק משחק
// onDone(gameId) – אחרי כל הוספה שהצליחה (גם חלקית)

// שורה של שם וטלפון, בכל סדר (גם הדבקה מאקסל). הטלפון: רצף ספרות (עם מקפים); ואם אין – גם עם רווחים
function parseLine(raw) {
  const line = raw.trim();
  const m = [/\+?\d[\d-]{7,}\d/g, /\+?\d[\d\s().-]{7,}\d/g]
    .map((re) => [...line.matchAll(re)].find((x) => x[0].replace(/\D/g, '').length >= 9)).find(Boolean);
  const name = (m ? line.replace(m[0], ' ') : line).replace(/^[\s,;:|"–-]+|[\s,;:|"–-]+$/g, '').replace(/\s+/g, ' ');
  return { raw: line, name, phone: m ? m[0] : '', error: !m ? 'חסר טלפון' : !name ? 'חסר שם' : '' };
}

const people = (n) => (n === 1 ? 'שחקן אחד' : `${n} שחקנים`);

export default function GamePlayersDialog({ open, games = [], gameId = null, fixed = false, assign = null, onClose, onDone }) {
  const toast = useToast();
  const { isAdmin } = useAuth();
  const [target, setTarget] = useState('');       // מזהה משחק, או 'new'
  const [newName, setNewName] = useState('');
  const [text, setText] = useState('');
  const [known, setKnown] = useState([]);         // השחקנים שכבר רשומים אצלי
  const [inGame, setInGame] = useState(() => new Set());
  const [picked, setPicked] = useState(() => new Set());
  const [q, setQ] = useState('');
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const created = useRef(null);                   // משחק חדש שכבר נוצר (אם ההוספה נכשלה – לא יוצרים שוב)

  const first = gameId ? String(gameId) : games[0] ? String(games[0].id) : 'new';
  useEffect(() => {
    if (!open) return;
    setTarget(first); setNewName(''); setText(''); setPicked(new Set()); setQ(''); setError(''); setResult(null);
    created.current = null;
    if (assign) return;
    Promise.all([api('/api/players'), isAdmin ? api('/api/players?owner=none') : []])
      .then((r) => setKnown(r.flat())).catch(() => setKnown([]));
  }, [open]); // eslint-disable-line

  // מי שכבר במשחק – לא מוצע שוב
  useEffect(() => {
    setInGame(new Set());
    if (!open || assign || !/^\d+$/.test(target)) return undefined;
    let stop = false;
    api(`/api/players?game=${target}`).then((r) => { if (!stop) setInGame(new Set(r.map((p) => p.id))); }).catch(() => {});
    return () => { stop = true; };
  }, [open, target, assign]);

  const lines = useMemo(() => text.split('\n').filter((l) => l.trim()).map(parseLine), [text]);
  const good = lines.filter((l) => !l.error);
  const bad = lines.filter((l) => l.error);
  const choices = known.filter((p) => !inGame.has(p.id));
  const chosen = choices.filter((p) => picked.has(p.id));
  const s = q.trim();
  const shown = choices.filter((p) => !s || p.name.includes(s) || p.phone.includes(s) || picked.has(p.id));
  const total = assign ? assign.length : good.length + chosen.length;
  const toggle = (id) => setPicked((cur) => { const n = new Set(cur); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const submit = async () => {
    if (busy) return;
    if (!total) { setError(assign ? 'לא נבחרו שחקנים' : 'כתבו שם וטלפון, או סמנו שחקנים מהרשימה'); return; }
    if (target === 'new' && !newName.trim()) { setError('חסר שם למשחק החדש'); return; }
    setBusy(true);
    setError('');
    try {
      if (target === 'new' && !created.current) created.current = (await api('/api/games', { method: 'POST', body: { name: newName.trim() } })).id;
      const id = target === 'new' ? created.current : Number(target);
      const r = await api(`/api/games/${id}/players`, {
        method: 'POST',
        body: assign ? { player_ids: assign.map((p) => p.id) }
          : { players: good.map(({ name, phone }) => ({ name, phone })), player_ids: chosen.map((p) => p.id) },
      });
      onDone(id);
      const summary = [r.added && (r.added === 1 ? 'נוסף שחקן אחד' : `נוספו ${r.added} שחקנים`), r.already && `${r.already} כבר היו במשחק`].filter(Boolean).join(' · ') || 'לא נוספו שחקנים';
      if (!r.errors.length && !r.kept.length && !bad.length) { toast(summary); onClose(); return; }
      // משהו דורש תשומת לב: נשארים בחלון, ובתיבה נשארות רק השורות שלא נקלטו
      setResult({ ...r, summary });
      setPicked(new Set());
      const failed = new Set(r.errors.map((e) => e.phone));
      setText(lines.filter((l) => l.error || failed.has(l.phone)).map((l) => l.raw).join('\n'));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open} wide title={assign ? `שיוך ${people(assign.length)} למשחק` : 'הוספת שחקנים למשחק'} onClose={onClose} onSubmit={submit}
      footer={<>
        <button type="submit" className="btn btn-primary" disabled={busy || !total}>
          {busy ? 'מוסיף…' : assign ? 'שיוך למשחק' : total ? `הוספת ${people(total)}` : 'הוספה'}
        </button>
        <button type="button" className="btn btn-ghost" onClick={onClose}>סגירה</button>
      </>}
    >
      <p className="hint">
        {assign
          ? 'השחקנים יופיעו גם במשחק הזה, בנוסף למשחקים שהם כבר נמצאים בהם.'
          : 'מי שנוסף כאן מופיע בשמו ברגע שהוא מתקשר ומקיש את קוד המשחק. הוא נספר במשתתפים רק אחרי שהתקשר.'}
      </p>
      {error && <div className="alert alert-error">{error}</div>}
      {result && (
        <div className={`alert ${result.errors.length ? 'alert-error' : 'alert-ok'}`}>
          <b>{result.summary}</b>
          {(result.errors.length > 0 || result.kept.length > 0) && (
            <ul className="import-errors">
              {result.errors.map((e, i) => <li key={`e${i}`}>{[e.name, e.phone].filter(Boolean).join(' · ')}{e.name || e.phone ? ': ' : ''}{e.error}</li>)}
              {result.kept.map((k, i) => <li key={`k${i}`}>{k.name} · {k.phone}: המספר כבר רשום בשם &quot;{k.kept}&quot;, והשם לא שונה</li>)}
            </ul>
          )}
        </div>
      )}

      {!fixed && (
        <div className="field">
          <label htmlFor="gp_game">לאיזה משחק?</label>
          <select id="gp_game" value={target} onChange={(e) => setTarget(e.target.value)}>
            {games.map((g) => <option key={g.id} value={g.id}>{g.name} · {g.created_at?.slice(0, 10)}</option>)}
            <option value="new">+ משחק חדש…</option>
          </select>
          {target === 'new' && (
            <input
              type="text" value={newName} onChange={(e) => setNewName(e.target.value)} style={{ marginTop: 8 }}
              placeholder="שם המשחק החדש (את השאלות מוסיפים אחר כך)" aria-label="שם המשחק החדש" autoFocus
            />
          )}
        </div>
      )}

      {assign ? (
        <p className="gp-names">{assign.map((p) => p.name).join(' · ')}</p>
      ) : (
        <>
          <div className="field">
            <label htmlFor="gp_text">שחקנים חדשים – שורה לכל שחקן: שם וטלפון</label>
            <textarea
              id="gp_text" rows={5} value={text} onChange={(e) => setText(e.target.value)}
              placeholder={'ישראל ישראלי 050-1234567\nמשה כהן 052-7654321'}
            />
            <p className="hint">אפשר להדביק ישר מאקסל.{good.length > 0 && <> נקלטו <b>{good.length}</b> שורות.</>}</p>
            {bad.length > 0 && (
              <ul className="import-errors">{bad.map((l, i) => <li key={i}>{l.error}: {l.raw}</li>)}</ul>
            )}
          </div>
          {choices.length > 0 && (
            <div className="field boom-pick gp-pick">
              <label htmlFor="gp_q">או בחירה מהשחקנים שכבר רשומים{chosen.length > 0 && ` (${chosen.length} סומנו)`}</label>
              <input type="search" id="gp_q" placeholder="חיפוש שם או טלפון…" value={q} onChange={(e) => setQ(e.target.value)} />
              <div className="boom-pick-names gp-known">
                {shown.map((p) => (
                  <label key={p.id} className={`name-chip ${picked.has(p.id) ? 'on' : ''}`} title={p.phone}>
                    <input type="checkbox" checked={picked.has(p.id)} onChange={() => toggle(p.id)} />
                    <Avatar avatar={p.avatar || {}} name={p.name} size={22} />
                    {p.name}
                  </label>
                ))}
                {!shown.length && <span className="hint">לא נמצאו שחקנים.</span>}
              </div>
            </div>
          )}
        </>
      )}
    </Modal>
  );
}
