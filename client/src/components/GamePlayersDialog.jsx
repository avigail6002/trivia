import SearchField from './SearchField.jsx';
import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useToast } from './Toast.jsx';
import Modal from './Modal.jsx';
import Avatar from './Avatar.jsx';
import { TEAM } from '../admin/heat.js';
import MultiSelect, { ALL, isAll, multiParam } from './MultiSelect.jsx';

// הוספת שחקנים למשחק מראש, לפני שהם מתקשרים: הקלדה / הדבקה של שמות וטלפונים, ובחירה מהשחקנים שכבר רשומים.
// games – המשחקים לבחירה (רק כשאין משחק קבוע). gameId – המשחק שנבחר מראש. fixed – המשחק קבוע (לוח המנחה)
// assign – שיוך של שחקנים שכבר סומנו ברשימה: בוחרים רק משחק
// onDone(gameId) – אחרי כל הוספה שהצליחה (גם חלקית)
// teams – במשחק יש שאלות קבוצתיות: בוחרים לאיזו קבוצה נכנסים השחקנים שנוספים (אוטומטית / אש / קרח)
// קובץ אקסל / CSV רק נקרא בשרת; השחקנים שבו נוספים יחד עם השאר בלחיצה על "הוספה"

// שורה של שם וטלפון, בכל סדר (גם הדבקה מאקסל). הטלפון: רצף ספרות (עם מקפים); ואם אין – גם עם רווחים
function parseLine(raw) {
  const line = raw.trim();
  const m = [/\+?\d[\d-]{7,}\d/g, /\+?\d[\d\s().-]{7,}\d/g]
    .map((re) => [...line.matchAll(re)].find((x) => x[0].replace(/\D/g, '').length >= 9)).find(Boolean);
  const name = (m ? line.replace(m[0], ' ') : line).replace(/^[\s,;:|"–-]+|[\s,;:|"–-]+$/g, '').replace(/\s+/g, ' ');
  return { raw: line, name, phone: m ? m[0] : '', error: !m ? 'חסר טלפון' : !name ? 'חסר שם' : '' };
}

// טלפון בצורה אחידה, להשוואה בין הקובץ לשורות שהוקלדו
function phoneKey(raw) {
  let d = String(raw || '').replace(/\D/g, '');
  if (d.startsWith('972')) d = `0${d.slice(3)}`;
  return d.length === 9 && d[0] !== '0' ? `0${d}` : d;
}

const people = (n) => (n === 1 ? 'שחקן אחד' : `${n} שחקנים`);
const countOf = (g) => (g.player_count || 0) + (g.waiting_count || 0);   // הצטרפו + נרשמו מראש
// מצרף לרשימת השחקנים את מי שעוד לא בה
const merge = (cur, more) => { const have = new Set(cur.map((p) => p.id)); return [...cur, ...more.filter((p) => !have.has(p.id))]; };

// אפשרויות הקבוצה בהוספה מלוח המנחה
const TEAM_PICK = [['auto', '⚖ אוטומטית'], ['fire', `${TEAM.fire.icon} ${TEAM.fire.short}`], ['ice', `${TEAM.ice.icon} ${TEAM.ice.short}`]];

export default function GamePlayersDialog({ open, games = [], gameId = null, fixed = false, assign = null, teams = false, onClose, onDone }) {
  const toast = useToast();
  const { isAdmin } = useAuth();
  const [target, setTarget] = useState('');       // מזהה משחק, או 'new'
  const [newName, setNewName] = useState('');
  const [text, setText] = useState('');
  const [known, setKnown] = useState([]);         // השחקנים שכבר רשומים אצלי
  const [inGame, setInGame] = useState(() => new Set());
  const [picked, setPicked] = useState(() => new Set());
  const [q, setQ] = useState('');
  const [srcGames, setSrcGames] = useState(null); // המשחקים שיש בהם שחקנים – לסינון הרשימה; null – בטעינה
  const [src, setSrc] = useState(ALL);            // סינון לפי משחק: כולם, רק ממשחקים מסוימים, או בלי מי שהיה בהם
  const [srcIds, setSrcIds] = useState(null);     // השחקנים של המשחקים שבסינון; null – בטעינה
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState(null);         // הקובץ שהועלה: { name, rows }
  const [reading, setReading] = useState(false);
  const [over, setOver] = useState(false);        // גוררים קובץ מעל האזור
  const [team, setTeam] = useState('auto');       // הקבוצה של מי שנוסף (רק כשיש במשחק שאלות קבוצתיות)
  const fileRef = useRef(null);
  const topRef = useRef(null);
  const allRef = useRef(null);                    // "בחירת הכל" – מצב ביניים כשרק חלק מסומנים
  const readRun = useRef(0);                      // תשובה על קובץ קודם נזרקת
  const created = useRef(null);                   // משחק חדש שכבר נוצר (אם ההוספה נכשלה – לא יוצרים שוב)

  const first = gameId ? String(gameId) : games[0] ? String(games[0].id) : 'new';
  useEffect(() => {
    if (!open) return;
    setTarget(first); setNewName(''); setText(''); setPicked(new Set()); setQ(''); setSrc(ALL); setError(''); setResult(null); dropFile(); setTeam('auto');
    created.current = null;
    if (assign) return;
    setKnown([]); setSrcGames(null);
    Promise.all([api('/api/players'), isAdmin ? api('/api/players?owner=none') : []])
      .then((r) => setKnown((cur) => merge(r.flat(), cur))).catch(() => {});
    api('/api/games').then((all) => setSrcGames(all.filter((g) => countOf(g) > 0))).catch(() => setSrcGames([]));
  }, [open]); // eslint-disable-line

  // סינון לפי משחק: השחקנים שלו (גם מי שנרשם אליו מראש ועוד לא התקשר)
  useEffect(() => {
    setSrcIds(null);
    if (!open || assign || isAll(src)) return undefined;
    let stop = false;
    api(`/api/players?games=${encodeURIComponent(multiParam({ not: false, list: src.list }))}`).then((r) => {
      if (stop) return;
      setKnown((cur) => merge(cur, r));
      setSrcIds(new Set(r.map((p) => p.id)));
    }).catch((err) => { if (!stop) { setSrcIds(new Set()); setError(err.message); } });
    return () => { stop = true; };
  }, [open, src, assign]);

  // מי שכבר במשחק – לא מוצע שוב
  useEffect(() => {
    setInGame(new Set());
    if (!open || assign || !/^\d+$/.test(target)) return undefined;
    let stop = false;
    api(`/api/players?game=${target}`).then((r) => { if (!stop) setInGame(new Set(r.map((p) => p.id))); }).catch(() => {});
    return () => { stop = true; };
  }, [open, target, assign]);

  // ההודעות מוצגות בראש החלון – גוללים אליהן אם לחצו למטה
  useEffect(() => { if (error || result) topRef.current?.scrollIntoView({ block: 'nearest' }); }, [error, result]);

  const dropFile = () => { readRun.current += 1; setFile(null); setReading(false); setOver(false); };
  const readFile = async (f) => {
    if (!f) return;
    const n = ++readRun.current;
    const fd = new FormData();
    fd.append('file', f);
    setFile(null); setReading(true); setError(''); setResult(null);
    try {
      const { rows } = await api('/api/players/parse-file', { method: 'POST', body: fd });
      if (n !== readRun.current) return;
      if (rows?.length) setFile({ name: f.name, rows }); else setError('לא נמצאו שחקנים בקובץ');
    } catch (err) {
      if (n === readRun.current) setError(err.message);
    } finally {
      if (n === readRun.current) setReading(false);
    }
  };

  const lines = useMemo(() => text.split('\n').filter((l) => l.trim()).map(parseLine), [text]);
  const rows = file?.rows || [];
  const fileGood = rows.filter((r) => !r.error);
  const fileBad = rows.filter((r) => r.error);
  const fileNoted = fileGood.filter((r) => r.notes?.length);
  const inFile = new Set(fileGood.map((r) => phoneKey(r.phone)));
  const good = lines.filter((l) => !l.error && !inFile.has(phoneKey(l.phone)));   // מי שמופיע גם בקובץ – נשלח פעם אחת, מהקובץ
  const bad = lines.filter((l) => l.error);
  const twice = lines.length - bad.length - good.length;
  const choices = known.filter((p) => !inGame.has(p.id));
  const chosen = choices.filter((p) => picked.has(p.id));
  const s = q.trim();
  const srcOptions = (srcGames || []).filter((g) => String(g.id) !== target);   // המשחק שמוסיפים אליו – לא לסינון
  const inSrc = choices.filter((p) => isAll(src) || (srcIds && srcIds.has(p.id) !== src.not));
  const matching = inSrc.filter((p) => !s || p.name.includes(s) || p.phone.includes(s));   // "בחירת הכל" חלה עליהם
  const shown = inSrc.filter((p) => !s || p.name.includes(s) || p.phone.includes(s) || picked.has(p.id));
  // בסינון לפי משחק: גם מי מהמשחק ההוא שכבר במשחק הזה – מוצג מסומן ✓, בלי אפשרות לבחור (שהרשימה לא תיראה ריקה / חסרה)
  const already = !src.not && srcIds ? known.filter((p) => srcIds.has(p.id) && inGame.has(p.id) && (!s || p.name.includes(s) || p.phone.includes(s))) : [];
  const allOn = matching.length > 0 && matching.every((p) => picked.has(p.id));
  const someOn = !allOn && matching.some((p) => picked.has(p.id));
  const total = assign ? assign.length : fileGood.length + good.length + chosen.length;
  const toggle = (id) => setPicked((cur) => { const n = new Set(cur); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const toggleAll = () => setPicked((cur) => {
    const n = new Set(cur);
    for (const p of matching) if (allOn) n.delete(p.id); else n.add(p.id);
    return n;
  });
  useEffect(() => { if (allRef.current) allRef.current.indeterminate = someOn; });

  const submit = async () => {
    if (busy || reading) return;
    if (!total) { setError(assign ? 'לא נבחרו שחקנים' : 'כתבו שם וטלפון, העלו קובץ או סמנו שחקנים מהרשימה'); return; }
    if (target === 'new' && !newName.trim()) { setError('חסר שם למשחק החדש'); return; }
    setBusy(true);
    setError('');
    try {
      if (target === 'new' && !created.current) created.current = (await api('/api/games', { method: 'POST', body: { name: newName.trim() } })).id;
      const id = target === 'new' ? created.current : Number(target);
      // הקבוצה נשלחת לכל שורה (וגם לשחקנים שנבחרו מהרשימה) – רק כשיש במשחק שאלות קבוצתיות
      const withTeam = teams && !assign ? (row) => ({ ...row, team }) : (row) => row;
      const r = await api(`/api/games/${id}/players`, {
        method: 'POST',
        body: assign ? { player_ids: assign.map((p) => p.id) }
          : {
            players: [
              ...fileGood.map(({ name, phone, avatar_text, avatar_color }) => withTeam({ name, phone, avatar_text, avatar_color })),
              ...good.map(({ name, phone }) => withTeam({ name, phone })),
            ],
            player_ids: chosen.map((p) => p.id),
            ...(teams ? { team } : {}),
          },
      });
      const notes = r.notes || [];
      onDone(id);
      const summary = [r.added && (r.added === 1 ? 'נוסף שחקן אחד' : `נוספו ${r.added} שחקנים`), r.already && `${r.already} כבר היו במשחק`].filter(Boolean).join(' · ') || 'לא נוספו שחקנים';
      if (!r.errors.length && !r.kept.length && !notes.length && !bad.length && !fileBad.length) { toast(summary); onClose(); return; }
      // משהו דורש תשומת לב: נשארים בחלון, ובתיבה נשארות רק השורות שלא נקלטו
      setResult({ ...r, notes, summary });
      setPicked(new Set());
      const failed = new Set(r.errors.map((e) => e.phone));
      const reason = new Map(r.errors.map((e) => [e.phone, e.error]));
      const left = [...fileBad, ...fileGood.filter((x) => reason.has(x.phone)).map((x) => ({ ...x, error: reason.get(x.phone) }))];
      setFile(left.length ? { ...file, rows: left } : null);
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
        <button type="submit" className="btn btn-primary" disabled={busy || reading || !total}>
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
      {error && <div className="alert alert-error" ref={topRef}>{error}</div>}
      {result && (
        <div ref={topRef} className={`alert ${result.errors.length ? 'alert-error' : 'alert-ok'}`}>
          <b>{result.summary}</b>
          {(result.errors.length > 0 || result.kept.length > 0 || result.notes.length > 0) && (
            <ul className="import-errors">
              {result.errors.map((e, i) => <li key={`e${i}`}>{[e.name, e.phone].filter(Boolean).join(' · ')}{e.name || e.phone ? ': ' : ''}{e.error}</li>)}
              {result.kept.map((k, i) => <li key={`k${i}`}>{k.name} · {k.phone}: המספר כבר רשום בשם &quot;{k.kept}&quot;, והשם לא שונה</li>)}
              {result.notes.map((n, i) => <li key={`n${i}`}>{[n.name, n.phone].filter(Boolean).join(' · ')}: {n.note}</li>)}
            </ul>
          )}
        </div>
      )}

      {!fixed && (
        <div className="field">
          <label htmlFor="gp_game">לאיזה משחק?</label>
          <select id="gp_game" value={target} onChange={(e) => { setTarget(e.target.value); setSrc(({ not, list }) => { const rest = list.filter((x) => x !== e.target.value); return rest.length ? { not, list: rest } : ALL; }); }}>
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

      {teams && !assign && (
        <div className="field gp-team">
          <span className="gp-team-lbl">לאיזו קבוצה?</span>
          <div className="seg small" role="radiogroup" aria-label="הקבוצה של השחקנים שנוספים">
            {TEAM_PICK.map(([k, label]) => (
              <button key={k} type="button" role="radio" aria-checked={team === k} className={team === k ? 'on' : ''} onClick={() => setTeam(k)}>{label}</button>
            ))}
          </div>
          <span className="hint">
            {team === 'auto' ? 'לפי אופן החלוקה של המשחק. אפשר להעביר אחר כך בלוח הקבוצות.' : `כל מי שנוסף עכשיו ייכנס ל${TEAM[team].name}.`}
          </span>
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
            <p className="hint">אפשר להדביק ישר מאקסל.{good.length > 0 && <> נקלטו <b>{good.length}</b> שורות.</>}{twice > 0 && <> <b>{twice}</b> כבר מופיעים בקובץ ויתווספו פעם אחת.</>}</p>
            {bad.length > 0 && (
              <ul className="import-errors">{bad.map((l, i) => <li key={i}>{l.error}: {l.raw}</li>)}</ul>
            )}
          </div>
          <div className="field">
            <label htmlFor="gp_file">או העלאה מאקסל</label>
            <div
              className={`gp-drop ${over ? 'over' : ''}`}
              onDragOver={(e) => { e.preventDefault(); setOver(true); }}
              onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOver(false); }}
              onDrop={(e) => { e.preventDefault(); setOver(false); readFile(e.dataTransfer.files[0]); }}
            >
              <input
                ref={fileRef} type="file" id="gp_file" accept=".xlsx,.csv" hidden
                onChange={(e) => { readFile(e.target.files[0]); e.target.value = ''; }}
              />
              <button type="button" className="btn btn-outline btn-sm" disabled={busy || reading} onClick={() => fileRef.current?.click()}>
                {reading ? 'קורא את הקובץ…' : file ? 'החלפת הקובץ' : 'בחירת קובץ'}
              </button>
              <span className="hint">או גרירה לכאן</span>
              <a href="/api/players/template.xlsx">הורדת תבנית לאקסל</a>
            </div>
            <p className="hint">השורה הראשונה בקובץ היא כותרות – השחקנים נקראים משורה 2. שם וטלפון חובה, אייקון וצבע – רשות.</p>
            {file && (
              <div className="gp-file">
                <div className="gp-file-head">
                  <b>📄 {file.name}</b>
                  <span>{fileGood.length ? `נקראו ${people(fileGood.length)}` : 'אין שחקנים להוספה'}{fileBad.length > 0 && ` · ${fileBad.length === 1 ? 'שורה אחת לא תיקלט' : `${fileBad.length} שורות לא ייקלטו`}`}</span>
                  <button type="button" className="link-btn" onClick={dropFile}>הסרת הקובץ</button>
                </div>
                {(fileBad.length > 0 || fileNoted.length > 0) && (
                  <ul className="import-errors">
                    {fileBad.map((r) => <li key={r.line} className="bad">שורה {r.line}{r.name && ` · ${r.name}`}: {r.error}</li>)}
                    {fileNoted.map((r) => <li key={r.line}>שורה {r.line} · {r.name}: {r.notes.join(' · ')}</li>)}
                  </ul>
                )}
                {fileGood.length > 0 && (
                  <ol className="gp-rows">
                    {fileGood.map((r) => (
                      <li key={r.line}>
                        <Avatar avatar={{ text: r.avatar_text, color: r.avatar_color }} name={r.name} size={26} />
                        <b>{r.name}</b><small dir="ltr">{r.phone}</small>
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            )}
          </div>
          {choices.length > 0 && (
            <div className="field boom-pick gp-pick">
              <label htmlFor="gp_q">או בחירה מהשחקנים שכבר רשומים{chosen.length > 0 && ` (${chosen.length} סומנו)`}</label>
              <div className="gp-pick-bar">
                {/* תמיד מוצג, עם כותרת – כדי שיהיה ברור שאפשר לסנן לפי משחק (גם כשאין עדיין משחק אחר עם שחקנים) */}
                <div className="gp-src">
                  <span>🎮 סינון לפי משחק</span>
                  <MultiSelect options={srcOptions.map((g) => ({ value: String(g.id), label: `${g.name} · ${g.created_at?.slice(0, 10)} (${people(countOf(g))})` }))} value={src} onChange={setSrc}
                    disabled={!srcOptions.length} all={!srcGames ? 'טוען משחקים…' : srcOptions.length ? 'כל המשחקים' : 'אין משחקים אחרים עם שחקנים'} many="משחקים" />
                </div>
                <SearchField id="gp_q" placeholder="חיפוש שם או טלפון…" value={q} onChange={setQ} found={matching.length} />
              </div>
              {matching.length > 0 && (
                <label className="check-line gp-all">
                  <input type="checkbox" ref={allRef} checked={allOn} onChange={toggleAll} />
                  {allOn ? 'ביטול הבחירה' : 'בחירת הכל'} ({matching.length})
                </label>
              )}
              <div className="boom-pick-names gp-known">
                {shown.map((p) => (
                  <label key={p.id} className={`name-chip ${picked.has(p.id) ? 'on' : ''}`} title={p.phone}>
                    <input type="checkbox" checked={picked.has(p.id)} onChange={() => toggle(p.id)} />
                    <Avatar avatar={p.avatar || {}} name={p.name} size={22} />
                    {p.name}
                  </label>
                ))}
                {already.map((p) => (
                  <span key={p.id} className="name-chip done" title="כבר נמצא במשחק הזה">
                    <Avatar avatar={p.avatar || {}} name={p.name} size={22} />
                    {p.name} ✓
                  </span>
                ))}
                {!shown.length && !already.length && <span className="hint">{!isAll(src) && !srcIds ? 'טוען…' : 'לא נמצאו שחקנים.'}</span>}
              </div>
              {already.length > 0 && (
                <p className="hint gp-already">
                  {!shown.length && !s ? 'כל השחקנים שנבחרו כבר נמצאים' : `${people(already.length)} מהם כבר נמצאים`} במשחק שמוסיפים אליו – הם מסומנים ✓ ואין צורך להוסיף אותם שוב.
                </p>
              )}
            </div>
          )}
        </>
      )}
    </Modal>
  );
}
