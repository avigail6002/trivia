import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { api } from '../api.js';
import { useToast } from '../components/Toast.jsx';
import { useConfirm } from '../components/ConfirmDialog.jsx';
import { HeatChip, TypeBadge } from '../components/HeatChip.jsx';
import { DEFAULT_SETTINGS, ELIM_PER_CHAPTER, QTYPES, STATUS, TYPE_ORDER, fmtNum, hottestFirst, typeOf } from './heat.js';
import { FlowStrip, groupChapters, modeSummary } from './flow.jsx';
import QuestionForm from '../components/QuestionForm.jsx';
import Avatar from '../components/Avatar.jsx';
import CategoryMulti, { catMatch } from '../components/CategoryMulti.jsx';

let seq = 0;
const newKey = () => `k${++seq}`;

const qtype = (it) => typeOf(it.question?.type);

function makeItem(q) {
  return { key: newKey(), question_id: q.id, question: q, played: false };
}

// איך נבחרים שחקני הגמר לבום של הפרק
const DRAW_OPTIONS = [
  { k: 'elim', label: 'לפי ההדחות בשאלות הפרק (רגיל)' },
  { k: 'all', label: '🎲 הגרלה מכל השחקנים' },
  { k: 'top', label: '🎲 הגרלה מבין המובילים בטבלת הערב' },
  { k: 'chapter_top', label: '🎲 הגרלה מבין המובילים בפרק' },
  { k: 'list', label: '🎲 הגרלה מרשימת שמות' },
];

// ההגדרות המומלצות – לאיפוס אחרי ניסויים
const RECOMMENDED_TIME = 15;   // זמן מענה מומלץ לכל שאלה (שניות)
const RECOMMENDED = { eliminated_mode: 'out', exact_bonus: 200, boom_bonus: 500, boom_guess_sec: 10, autoplay: false, finalists: 2 };

function shuffle(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// תקציר קצר של התשובה, לשורת פריט ולמאגר
function answerHint(q) {
  const t = typeOf(q?.type);
  if (t === 'number') return q.answer_value != null ? `✓ ${fmtNum(q.answer_value)}${q.unit ? ` ${q.unit}` : ''}` : '';
  if (t === 'boom') return `${q.target != null ? `יעד ${q.target}` : 'הגרלה'}${q.target_prime ? ' · ראשוני' : ''}`;
  if (t === 'poll') return `${q.options?.length || 0} תשובות · שואלים על ${q.ask_option || 1}`;
  return '';
}

export default function GameEditor() {
  const { id } = useParams();
  const isNew = !id;
  const navigate = useNavigate();
  const toast = useToast();
  const confirm = useConfirm();

  const [meta, setMeta] = useState({ status: 'draft', join_code: '' });
  const [name, setName] = useState('');
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [titles, setTitles] = useState({}); // מספר פרק → כותרת
  const [items, setItems] = useState([]);
  const [stops, setStops] = useState(() => new Set());
  const [boomFin, setBoomFin] = useState({});            // {question_id של בום: כמה שחקנים יגיעו אליו}
  const [boomDraw, setBoomDraw] = useState({});          // {question_id של בום: {from, top, ids}} – הגרלת שחקני הגמר
  const [allPlayers, setAllPlayers] = useState([]);      // לבחירת שמות להגרלה
  const toggleStop = (qid) => setStops((s) => { const n = new Set(s); if (n.has(qid)) n.delete(qid); else n.add(qid); return n; });
  const [pool, setPool] = useState([]);
  const [formQ, setFormQ] = useState(null); // טופס שאלה מתוך עורך המשחק: null = סגור, {} = חדשה, שאלה = עריכה
  const [loaded, setLoaded] = useState(isNew);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [dragKey, setDragKey] = useState(null);
  const [flash, setFlash] = useState(null);
  const [baseline, setBaseline] = useState(null); // JSON של המצב השמור, לזיהוי שינויים

  // ---------- טעינה ----------
  const load = useCallback(async () => {
    const [qs, g, ps] = await Promise.all([
      api('/api/questions'),
      isNew ? Promise.resolve(null) : api(`/api/games/${id}`),
      api('/api/players').catch(() => []),
    ]);
    setPool(qs.items || []);
    setAllPlayers(Array.isArray(ps) ? ps : []);
    if (g) {
      setMeta({ status: g.status, join_code: g.join_code, id: g.id });
      setName(g.name || '');
      const s = g.settings || {};
      setSettings({
        eliminated_mode: s.eliminated_mode === 'out' ? 'out' : 'gallery',
        exact_bonus: s.exact_bonus ?? DEFAULT_SETTINGS.exact_bonus,
        boom_bonus: s.boom_bonus ?? DEFAULT_SETTINGS.boom_bonus,
        boom_guess_sec: s.boom_guess_sec ?? DEFAULT_SETTINGS.boom_guess_sec,
        finalists: 2,
        autoplay: Boolean(s.autoplay),
      });
      setStops(new Set((s.stops || []).map(Number)));
      setBoomFin(Object.fromEntries(Object.entries(s.boom_finalists || {}).map(([k, v]) => [Number(k), Number(v)])));
      setBoomDraw(Object.fromEntries(Object.entries(s.boom_draw || {}).map(([k, v]) => [Number(k), { ...v }])));
      setTitles(Object.fromEntries((g.chapters || []).map((c) => [Number(c.number), c.title || ''])));
      setItems((g.items || []).map((it) => ({
        key: newKey(), question_id: it.question_id, question: it.question, played: Boolean(it.played),
      })));
    }
    setBaseline(null);
    setLoaded(true);
  }, [id, isNew]);

  useEffect(() => {
    load().catch((e) => setError(e.message));
  }, [load]);

  // ---------- גוף השמירה ----------
  const groups = useMemo(() => groupChapters(items), [items]);
  const body = useMemo(() => ({
    name: name.trim(),
    settings: {
      eliminated_mode: settings.eliminated_mode,
      exact_bonus: Number(settings.exact_bonus) || 0,
      boom_bonus: Number(settings.boom_bonus) || 0,
      boom_guess_sec: Number(settings.boom_guess_sec) || DEFAULT_SETTINGS.boom_guess_sec,
      finalists: 2,
      autoplay: Boolean(settings.autoplay),
      stops: items.map((i) => i.question_id).filter((qid) => stops.has(qid)),
      boom_finalists: Object.fromEntries(items.filter((i) => qtype(i) === 'boom')
        .map((i) => [i.question_id, Math.min(10, Math.max(1, Math.round(Number(boomFin[i.question_id]) || 2)))])),
      boom_draw: Object.fromEntries(items.filter((i) => qtype(i) === 'boom' && boomDraw[i.question_id]?.from && boomDraw[i.question_id].from !== 'elim')
        .map((i) => {
          const d = boomDraw[i.question_id];
          return [i.question_id, d.from === 'list' ? { from: 'list', ids: d.ids || [] }
            : d.from === 'all' ? { from: 'all' }
            : { from: d.from, top: Math.min(100, Math.max(1, Math.round(Number(d.top) || 5))) }];
        })),
    },
    chapters: groups.map((g) => ({ number: g.number, title: (titles[g.number] || '').trim() })),
    items: groups.flatMap((g) => g.items.map((it) => ({ question_id: it.question_id, chapter: g.number }))),
  }), [name, settings, titles, groups, items, stops, boomFin, boomDraw]);

  const bodyJson = JSON.stringify(body);
  useEffect(() => { if (loaded && baseline === null) setBaseline(bodyJson); }, [loaded, baseline, bodyJson]);
  const dirty = loaded && baseline !== null && baseline !== bodyJson;

  useEffect(() => {
    if (!dirty) return undefined;
    const h = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [dirty]);

  const started = meta.status !== 'draft';
  const playedCount = items.filter((i) => i.played).length;

  // ---------- שינוי סדר ----------
  // מקבל רשימה חדשה; מוודא שהפריטים ששוחקו נשארים ראשונים ובאותו סדר
  const commit = (next) => {
    const before = items.filter((i) => i.played).map((i) => i.key).join();
    const after = next.slice(0, playedCount).map((i) => i.key).join();
    if (before !== after || next.slice(0, playedCount).some((i) => !i.played)) return false;
    setItems(next);
    return true;
  };

  // after = להכניס אחרי היעד (העכבר בחצי התחתון שלו) או לפניו
  const moveTo = (key, targetKey, after = false) => {
    if (key === targetKey) return;
    const dragged = items.find((i) => i.key === key);
    if (!dragged || dragged.played) return;
    const list = items.filter((i) => i.key !== key);
    const idx = list.findIndex((i) => i.key === targetKey) + (after ? 1 : 0);
    list.splice(idx, 0, dragged);
    if (list.every((x, i) => x.key === items[i].key)) return;
    commit(list);
  };

  const moveBy = (key, d) => {
    const idx = items.findIndex((i) => i.key === key);
    if (idx + d < 0 || idx + d >= items.length) return;
    const next = [...items];
    [next[idx], next[idx + d]] = [next[idx + d], next[idx]];
    if (!commit(next)) toast('אי אפשר להזיז לפני שאלה ששוחקה', 'error');
  };

  const removeItem = (key) => setItems((list) => list.filter((i) => i.key !== key));

  const addQuestions = (qs) => {
    if (!qs.length) return;
    const added = qs.map((q) => makeItem(q));
    commit([...items, ...added]);
    setFlash(added[added.length - 1].key);
    setTimeout(() => setFlash(null), 900);
  };

  // ---------- בניית פרק אוטומטית ----------
  // משלים את הפרק האחרון אם הוא פתוח (בלי בום), אחרת מוסיף פרק חדש: 6 שאלות הדחה אקראיות + בום
  const autoChapter = () => {
    const used = new Set(items.map((i) => i.question_id));
    const free = pool.filter((q) => !used.has(q.id));
    const freeBooms = shuffle(free.filter((q) => typeOf(q.type) === 'boom'));
    const freeElim = shuffle(free.filter((q) => typeOf(q.type) !== 'boom'));
    if (!freeBooms.length) { toast('אין במאגר שאלת בום פנויה – הוסיפו שאלת בום למאגר', 'error'); return; }
    const last = groups[groups.length - 1];
    const lastOpen = last.items.length > 0 && !last.endsWithBoom;
    const have = lastOpen ? last.elim : 0;
    const need = Math.max(0, ELIM_PER_CHAPTER - have);
    const picked = freeElim.slice(0, need);
    addQuestions([...picked, freeBooms[0]]);
    const where = lastOpen ? `פרק ${last.number} הושלם` : `נוסף פרק ${last.items.length ? last.number + 1 : last.number}`;
    if (picked.length < need) toast(`${where}, אבל היו במאגר רק ${picked.length} שאלות הדחה פנויות`, 'error');
    else toast(`${where}: ${picked.length} שאלות הדחה + בום 💥`);
  };

  // עריכת שאלה במקום – פותח את אותו טופס של מאגר השאלות
  const editQuestion = (q) => { if (q?.id) setFormQ(q); };

  const renameChapter = (n, title) => setTitles((t) => ({ ...t, [n]: title }));

  // ---------- איפוס להגדרות מומלצות ----------
  const resetRecommended = async () => {
    const booms = items.filter((i) => qtype(i) === 'boom');
    const finChanged = booms.filter((i) => (Number(boomFin[i.question_id]) || 2) !== 2).length;
    const drawChanged = booms.filter((i) => boomDraw[i.question_id]?.from && boomDraw[i.question_id].from !== 'elim').length;
    // שאלות במשחק (לא בום ולא כאלה ששוחקו) שזמן המענה שלהן שונה מהמומלץ
    const timeQs = items.filter((i) => qtype(i) !== 'boom' && !i.played && Number(i.question?.time_limit_sec) !== RECOMMENDED_TIME);
    const same = (b) => (b ? <small className="sub-note"> · כבר כך ✓</small> : null);
    const lines = [
      [<>💥 <b>כל שאלות הבום – 2 שחקנים בבום</b></>, finChanged === 0, finChanged ? `${finChanged} בומים ישתנו` : ''],
      [<>🎯 <b>שחקני הגמר נקבעים לפי הדחות</b> (בלי הגרלה)</>, drawChanged === 0, drawChanged ? `${drawChanged} בומים עם הגרלה יחזרו להדחות` : ''],
      [<>🚪 <b>משחק בשיטת הדחות</b> – מי שהודח יוצא עד הפרק הבא. עושה אקשן וכיף</>, settings.eliminated_mode === 'out'],
      [<>🎯 <b>בונוס פגיעה מדויקת</b> – 200 נק׳</>, Number(settings.exact_bonus) === 200],
      [<>💥 <b>בונוס לזוכה בבום</b> – 500 נק׳</>, Number(settings.boom_bonus) === 500],
      [<>⏱ <b>שעון ניחוש בבום</b> – 10 שניות</>, Number(settings.boom_guess_sec) === 10],
      [<>▶ <b>ריצה ידנית</b> – המנחה מתקדם בלחיצה (הריצה האוטומטית כבויה)</>, !settings.autoplay],
      [<>✋ <b>ביטול כל העצירות</b> שסומנו לפני שאלות</>, stops.size === 0],
      [<>⏱ <b>זמן מענה אחיד – {RECOMMENDED_TIME} שניות</b> לכל שאלות המשחק</>, timeQs.length === 0,
        timeQs.length ? `${timeQs.length} שאלות ישתנו – גם במאגר, ונשמר מיד` : ''],
    ];
    const changes = lines.filter(([, ok]) => !ok).length;
    const ok = await confirm({
      title: 'איפוס להגדרות המומלצות',
      text: changes ? 'כך המשחק יחזור לרגיל – הגדרות שנבדקו ועובדות טוב בערב אמיתי:' : 'כל ההגדרות כבר במצב המומלץ 👌',
      body: (
        <>
          <ul>
            {lines.map(([label, isSame, note], i) => (
              <li key={i}>{label}{same(isSame)}{note ? <small className="sub-note"> · {note}</small> : null}</li>
            ))}
          </ul>
          <p className="hint">
            לא משתנים: נוסח השאלות, הסדר, כותרות הפרקים והשחקנים. זמני המענה נשמרים במאגר מיד; שאר ההגדרות – אחרי לחיצה על "שמירה".
            <br />עוד המלצות: פרק של 6 שאלות הדחה + בום (אפשר "🎲 בניית פרק אוטומטית"), ובמסך ההקרנה – צלילים פועלים 🔊 ומנגינת רקע 🎵 לפי הטעם (הכפתורים בפינת המסך).
          </p>
        </>
      ),
      ok: changes ? `החלת ההגדרות המומלצות (${changes})` : 'סגירה', tone: 'info', icon: '↺',
    });
    if (!ok || !changes) return;
    if (timeQs.length) {
      try {
        const ids = timeQs.map((i) => i.question_id);
        await api('/api/questions/bulk', { method: 'POST', body: { ids, set: { time_limit_sec: RECOMMENDED_TIME } } });
        const fix = (q) => (ids.includes(q.id) ? { ...q, time_limit_sec: RECOMMENDED_TIME } : q);
        setItems((list) => list.map((i) => (ids.includes(i.question_id) ? { ...i, question: fix(i.question) } : i)));
        setPool((list) => list.map(fix));
      } catch (err) {
        toast(err.message, 'error');
        return;
      }
    }
    setSettings((st) => ({ ...st, ...RECOMMENDED }));
    setBoomFin(Object.fromEntries(booms.map((i) => [i.question_id, 2])));
    setBoomDraw({});
    setStops(new Set());
    toast('ההגדרות המומלצות הוחלו – לא לשכוח "שמירה"');
  };

  // ---------- שמירה ----------
  const validate = () => {
    if (!body.name) return 'יש לתת שם למשחק';
    const s = body.settings;
    if (s.exact_bonus < 0 || s.boom_bonus < 0) return 'בונוס לא יכול להיות שלילי';
    if (!(s.boom_guess_sec >= 3 && s.boom_guess_sec <= 60)) return 'שעון הניחוש בבום צריך להיות בין 3 ל-60 שניות';
    if (Object.values(s.boom_draw).some((d) => d.from === 'list' && !d.ids.length)) return 'בהגרלה מרשימת שמות צריך לסמן לפחות שחקן אחד';
    return '';
  };

  const save = async () => {
    const msg = validate();
    if (msg) { setError(msg); window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    setBusy(true);
    setError('');
    try {
      if (isNew) {
        const res = await api('/api/games', { method: 'POST', body });
        setBaseline(bodyJson);
        toast('המשחק נוצר');
        navigate(res?.id ? `/admin/games/${res.id}/edit` : '/admin/games', { replace: true });
      } else {
        await api(`/api/games/${id}`, { method: 'PUT', body });
        toast('המשחק נשמר');
        await load();
      }
      return true;
    } catch (err) {
      setError(err.message);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return false;
    } finally {
      setBusy(false);
    }
  };

  // יציאה עם שינויים שלא נשמרו: חלון בחירה – לצאת בלי לשמור / לשמור ולצאת / להישאר
  const leave = async (e) => {
    if (!dirty) return;
    e.preventDefault();
    const to = e.currentTarget.getAttribute('href');
    const choice = await confirm({
      title: 'יש שינויים שלא נשמרו',
      text: 'לצאת בלי לשמור? השינויים יאבדו.',
      ok: 'צא בלי לשמור',
      extra: { label: 'שמור וצא', value: 'save' },
      cancel: 'הישאר',
      tone: 'warn',
    });
    if (!choice) return;
    if (choice === 'save' && !(await save())) return;
    setBaseline(bodyJson);
    navigate(to);
  };

  // ---------- מאגר ----------
  const [poolSearch, setPoolSearch] = useState('');
  const [poolType, setPoolType] = useState('');
  const [poolCat, setPoolCat] = useState([]); // קטגוריות שנבחרו – ריק = הכל
  const inGame = new Set(items.map((i) => i.question_id));
  const cats = [...new Set(pool.map((q) => q.category).filter(Boolean))].sort();
  const s = poolSearch.trim();
  const available = pool.filter((q) => !inGame.has(q.id)
    && (!poolType || typeOf(q.type) === poolType)
    && catMatch(poolCat, q)
    && (!s || q.text.includes(s) || (q.category || '').includes(s) || q.options?.some((o) => o.text.includes(s))));
  const freeBoomCount = pool.filter((q) => !inGame.has(q.id) && typeOf(q.type) === 'boom').length;

  const flowItems = groups.flatMap((g) => g.items.map((it) => ({ ...it, chapter: g.number })));
  const flowChapters = groups.map((g) => ({ number: g.number, title: titles[g.number] || '' }));
  const warnCount = groups.filter((g) => g.items.length && !g.ok).length;

  if (!loaded) return error ? <div className="alert alert-error">{error}</div> : <p className="subtitle">טוען…</p>;

  let counter = 0;
  const setNum = (key) => (e) => setSettings((st) => ({ ...st, [key]: e.target.value }));

  return (
    <div className="editor">
      <div className="page-head">
        <div>
          <p className="crumbs"><Link to="/admin/games" onClick={leave}>משחקים</Link> ‹</p>
          <h1>{isNew ? 'משחק חדש' : (name || 'עריכת משחק')}</h1>
          <p className="subtitle">
            {!isNew && <>קוד <span className="code-chip">{meta.join_code}</span> · <span className={`badge status-${meta.status}`}>{STATUS[meta.status]}</span> · </>}
            {modeSummary(items) || 'עוד אין שאלות'}
            {!isNew && <> · <Link className="link-quiet" to={`/admin/games/${id}/report`} onClick={leave} title="כל ההקשות, הסבר הניקוד, היסטוריה וניקוי">יומן הקשות</Link></>}
          </p>
        </div>
        <div className="actions">
          {!isNew && <Link className="btn btn-gold" to={`/admin/host/${id}`} onClick={leave}>▶ לוח המנחה</Link>}
          <button className="btn btn-primary" disabled={busy} onClick={save}>{busy ? 'שומר…' : dirty || isNew ? 'שמירה' : 'נשמר ✓'}</button>
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {started && (
        <div className="alert alert-info">
          המשחק {meta.status === 'live' ? 'פעיל' : 'כבר שוחק'}: {playedCount} שאלות ששוחקו נעולות 🔒. אפשר לשנות את השם, ההגדרות, כותרות הפרקים
          ואת השאלות שעוד לא שוחקו – וגם להוסיף שאלות ופרקים.
        </div>
      )}

      {items.length > 0 && (
        <div className="card flow-card">
          <div className="flow-card-head">
            <b>רצף הערב</b>
            <span className="flow-legend">{TYPE_ORDER.map((t) => `${QTYPES[t].icon} ${QTYPES[t].label}`).join(' · ')} · כל בום סוגר פרק</span>
          </div>
          <FlowStrip
            items={flowItems} chapters={flowChapters}
            onPick={(i, it) => document.getElementById(`item-${it.key}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })}
          />
        </div>
      )}

      <div className="editor-grid">
        <div className="editor-main">
          <section className="card">
            <div className="field">
              <label htmlFor="g_name">שם המשחק</label>
              <input type="text" id="g_name" autoFocus={isNew} value={name} onChange={(e) => setName(e.target.value)} placeholder="למשל: ערב חנוכה במשפחה" />
            </div>

            <div className="settings-reset">
              <button type="button" className="btn btn-outline btn-sm" onClick={resetRecommended} title="מחזיר את כל הגדרות המשחק למצב המומלץ – עם פירוט לפני שמשנים">
                ↺ איפוס להגדרות מומלצות
              </button>
            </div>

            <div className="field">
              <label>מה קורה למי שהודח?</label>
              <div className="choice-cards">
                <label className={`choice ${settings.eliminated_mode === 'gallery' ? 'on' : ''}`}>
                  <input
                    type="radio" name="eliminated_mode" checked={settings.eliminated_mode === 'gallery'}
                    onChange={() => setSettings((st) => ({ ...st, eliminated_mode: 'gallery' }))}
                  />
                  <b>🪑 עובר ליציע</b>
                  <small>
                    המודח ממשיך לענות על השאלות, והאייקון שלו מוצג שקוף ברצועת "יציע" בצד המסך.
                    הוא צובר נקודות יציע לטבלת הערב בלבד – בלי להשפיע על הפרק – ולא משתתף בבום. כולם נשארים מעורבים.
                  </small>
                </label>
                <label className={`choice ${settings.eliminated_mode === 'out' ? 'on' : ''}`}>
                  <input
                    type="radio" name="eliminated_mode" checked={settings.eliminated_mode === 'out'}
                    onChange={() => setSettings((st) => ({ ...st, eliminated_mode: 'out' }))}
                  />
                  <b>🚪 יוצא עד הפרק הבא (מומלץ)</b>
                  <small>
                    המודח רק צופה. הטלפון אומר לו "הודחת, נתראה בפרק הבא" וממתין.
                    משחק בשיטת הדחות: מתח ואקשן – אבל מי שהודח מוקדם מחכה עד סוף הפרק.
                  </small>
                </label>
              </div>
            </div>

            <label className={`choice auto-choice ${settings.autoplay ? 'on' : ''}`}>
              <input
                type="checkbox" checked={Boolean(settings.autoplay)}
                onChange={(e) => setSettings((st) => ({ ...st, autoplay: e.target.checked }))}
              />
              <b>▶▶ ריצה אוטומטית</b>
              <small>
                אחרי פתיחת פרק השאלות רצות לבד: פתיחה, סגירה בסוף הזמן, חשיפה, השאלה הבאה ופתיחת הפרק הבא.
                בלוח המנחה אפשר לעצור ולהמשיך בכל רגע (מקש R). כדי שהריצה תעצור לפני שאלה מסוימת – סמנו ✋ ליד השאלה ברשימה למטה.
              </small>
            </label>

            <div className="settings-grid">
              <div className="field">
                <label htmlFor="g_exact">🎯 בונוס פגיעה מדויקת</label>
                <span className="input-suffix"><input type="number" id="g_exact" min="0" step="50" value={settings.exact_bonus} onChange={setNum('exact_bonus')} /> נק׳</span>
                <p className="hint">נוסף למי שקיבל דיוק מלא (100%) בשאלה.</p>
              </div>
              <div className="field">
                <label htmlFor="g_boom">💥 בונוס לזוכה בבום</label>
                <span className="input-suffix"><input type="number" id="g_boom" min="0" step="50" value={settings.boom_bonus} onChange={setNum('boom_bonus')} /> נק׳</span>
                <p className="hint">למנצח בפרק, לטבלת הערב.</p>
              </div>
              <div className="field">
                <label htmlFor="g_guess">⏱ שעון ניחוש בבום</label>
                <span className="input-suffix"><input type="number" id="g_guess" min="3" max="60" value={settings.boom_guess_sec} onChange={setNum('boom_guess_sec')} /> שניות</span>
                <p className="hint">מי שלא מקיש ניחוש בזמן הזה – מודח מהבום.</p>
              </div>
              <div className="field">
                <label>👥 שחקנים בבום</label>
                <span className="fixed-val">2</span>
                <p className="hint">ברירת המחדל: 2. אפשר לשנות לכל בום בנפרד בכותרת הפרק שלו.</p>
              </div>
            </div>
          </section>

          <section className="card items-card">
            <div className="items-head">
              <h2>פרקים ושאלות <small>({items.length})</small></h2>
              <button
                type="button" className="btn btn-gold btn-sm" onClick={autoChapter}
                title={freeBoomCount ? 'מוסיף 6 שאלות הדחה אקראיות ושאלת בום מהמאגר' : 'אין שאלות בום פנויות במאגר'}
              >🎲 בניית פרק אוטומטית</button>
            </div>
            <p className="hint">
              כל פרק הוא משחק שלם: <b>6 שאלות הדחה ואחריהן שאלת בום 💥</b> שסוגרת את הפרק. השאלה שאחרי הבום פותחת פרק חדש.
              גררו שאלות (או השתמשו בחיצים) כדי לשנות סדר.
              {warnCount > 0 && <> · <span className="warn-inline">{warnCount === 1 ? 'פרק אחד דורש' : `${warnCount} פרקים דורשים`} תשומת לב</span></>}
            </p>

            {groups.map((g0) => {
              const chItems = g0.items;
              let elimNo = 0;
              // בפרק עם הגרלה אין הדחות – האזהרות על מספר שאלות ההדחה לא רלוונטיות
              const bq = g0.endsWithBoom ? chItems.find((it) => qtype(it) === 'boom')?.question_id : null;
              const drawOn = Boolean(bq && boomDraw[bq]?.from && boomDraw[bq].from !== 'elim');
              const warnings = drawOn ? g0.warnings.filter((w) => !w.includes('שאלות הדחה')) : g0.warnings;
              const g = { ...g0, warnings, ok: warnings.length === 0 };
              return (
                <div key={g.number} className={`chapter ${chItems.length && !g.ok ? 'has-warn' : ''}`} onDrop={(e) => { e.preventDefault(); setDragKey(null); }}>
                  <div className="chapter-head">
                    <span className="chapter-num">פרק {g.number}</span>
                    <input
                      type="text" className="chapter-title" value={titles[g.number] || ''} placeholder="כותרת הפרק (לא חובה)"
                      onChange={(e) => renameChapter(g.number, e.target.value)}
                    />
                    {g.endsWithBoom && (() => {
                      return bq ? (
                        <label className="chapter-fin" title="כמה שחקנים יגיעו לבום של הפרק. ההדחות בשאלות הפרק מחושבות לפי המספר הזה">
                          💥 {drawOn ? 'מגרילים לבום' : 'לבום מגיעים'}
                          <input
                            type="number" min="1" max="10" value={boomFin[bq] ?? 2}
                            onChange={(e) => setBoomFin((m) => ({ ...m, [bq]: e.target.value === '' ? '' : Number(e.target.value) }))}
                          />
                          שחקנים
                        </label>
                      ) : null;
                    })()}
                    {chItems.length > 0 && (
                      <span className={`chapter-status ${g.ok ? 'ok' : 'warn'}`}>
                        {g.elim} {drawOn ? 'שאלות + בום בהגרלה 🎲' : `שאלות הדחה${g.endsWithBoom ? ' + בום' : ''}`} {g.ok ? '✓' : '⚠'}
                      </span>
                    )}
                  </div>
                  {bq && (
                    <BoomPick
                      d={boomDraw[bq]} n={Math.round(Number(boomFin[bq]) || 2)} players={allPlayers}
                      onChange={(next) => setBoomDraw((m) => ({ ...m, [bq]: next }))}
                    />
                  )}
                  {g.warnings.length > 0 && (
                    <ul className="chapter-warn">{g.warnings.map((w) => <li key={w}>{w}</li>)}</ul>
                  )}
                  <ol className="item-list">
                    {chItems.map((it) => {
                      counter += 1;
                      const isB = qtype(it) === 'boom';
                      if (!isB) elimNo += 1;
                      return (
                        <ItemRow
                          key={it.key} it={it} n={counter}
                          role={isB ? 'בום · מכריע את המנצח בפרק' : `שאלת הדחה ${elimNo}${g.endsWithBoom ? ` מתוך ${g.elim}` : ''}`}
                          dragging={dragKey === it.key} flash={flash === it.key}
                          onDragStart={() => setDragKey(it.key)}
                          onDragEnd={() => setDragKey(null)}
                          onDragOver={(e) => {
                            if (!dragKey) return;
                            e.preventDefault();
                            e.stopPropagation();
                            const r = e.currentTarget.getBoundingClientRect();
                            moveTo(dragKey, it.key, e.clientY > r.top + r.height / 2);
                          }}
                          onUp={() => moveBy(it.key, -1)} onDown={() => moveBy(it.key, 1)}
                          onRemove={() => removeItem(it.key)}
                          stop={stops.has(it.question_id)} auto={settings.autoplay}
                          onStop={() => toggleStop(it.question_id)}
                          onEdit={() => editQuestion(it.question)}
                        />
                      );
                    })}
                    {!chItems.length && <li className="empty-li">עוד אין שאלות – הוסיפו מהמאגר או לחצו "בניית פרק אוטומטית"</li>}
                  </ol>
                </div>
              );
            })}
          </section>

          <div className="editor-savebar">
            <button className="btn btn-primary btn-lg" disabled={busy} onClick={save}>{busy ? 'שומר…' : 'שמירת המשחק'}</button>
            {dirty && <span className="hint">יש שינויים שלא נשמרו</span>}
          </div>
        </div>

        <aside className="card pool-card">
          <div className="pool-head">
            <h2>מאגר השאלות</h2>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setFormQ({})}>+ שאלה חדשה</button>
          </div>
          <p className="hint">שאלות נוספות לסוף המשחק · שאלת בום סוגרת את הפרק</p>
          <input type="search" placeholder="חיפוש…" value={poolSearch} onChange={(e) => setPoolSearch(e.target.value)} />
          <div className="pool-filters">
            <div className="seg small">
              {[['', 'הכול'], ...TYPE_ORDER.map((t) => [t, QTYPES[t].icon])].map(([v, l]) => (
                <button key={v} type="button" title={v ? QTYPES[v].label : 'הכול'} className={poolType === v ? 'on' : ''} onClick={() => setPoolType(v)}>{l}</button>
              ))}
            </div>
            {cats.length > 0 && (
              <CategoryMulti categories={cats} value={poolCat} onChange={setPoolCat} />
            )}
          </div>
          <ul className="pool-list">
            {available.map((q) => {
              const t = typeOf(q.type);
              const hot = t === 'choice' ? hottestFirst(q.options)[0] : null;
              const hint = answerHint(q);
              return (
                <li key={q.id} className={t === 'boom' ? 'pool-boom' : ''}>
                  <button type="button" className="pool-add" onClick={() => addQuestions([q])} title="הוספה למשחק">+</button>
                  <div className="pool-body">
                    <div className="pool-text is-editable" title="לחיצה לעריכה" onClick={() => editQuestion(q)}>{q.text}</div>
                    <div className="pool-meta">
                      <TypeBadge type={q.type} />
                      {q.category && <span className="badge badge-cat">{q.category}</span>}
                      {hot && <HeatChip percent={hot.percent ?? 0} text={hot.text} showName={false} />}
                      {hint && <span className="badge">{hint}</span>}
                    </div>
                  </div>
                  <button type="button" className="icon-btn pool-edit" onClick={() => editQuestion(q)} title="עריכת השאלה">✎</button>
                </li>
              );
            })}
            {!available.length && <li className="empty-li">{pool.length ? 'אין שאלות מתאימות' : 'המאגר ריק – הוסיפו שאלות בעמוד "מאגר שאלות"'}</li>}
          </ul>
          {available.length > 1 && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => addQuestions(available)}>
              הוספת כל המוצגות ({available.length})
            </button>
          )}
        </aside>
      </div>

      {/* שאלה חדשה: נשמרת במאגר הכללי ומתווספת מיד לסוף המשחק הזה.
          עריכה: נשמרת מיד במאגר, ומתעדכנת גם ברשימת המשחק (בלי לשנות את המשחק עצמו) */}
      <QuestionForm
        question={formQ} categories={cats}
        onClose={() => setFormQ(null)}
        onSaved={(created, q) => {
          setFormQ(null);
          if (!q?.id) return;
          if (!created) {
            setPool((list) => list.map((x) => (x.id === q.id ? q : x)));
            setItems((list) => list.map((i) => (i.question_id === q.id ? { ...i, question: q } : i)));
            toast('השאלה עודכנה ✓');
            return;
          }
          setPool((list) => [q, ...list.filter((x) => x.id !== q.id)]);
          addQuestions([q]);
          toast('השאלה נשמרה במאגר ונוספה למשחק – לא לשכוח "שמירת המשחק"');
        }}
      />
    </div>
  );
}

// בחירת אופן ההגעה לבום: הדחות (רגיל) או הגרלה – מכולם / מהמובילים / מרשימת שמות
function BoomPick({ d, n, players, onChange }) {
  const from = d?.from || 'elim';
  const top = d?.top ?? 5;
  const ids = new Set((d?.ids || []).map(Number));
  const [q, setQ] = useState('');
  const set = (patch) => onChange({ from, top, ids: [...ids], ...patch });
  const toggle = (pid) => {
    const next = new Set(ids);
    if (next.has(pid)) next.delete(pid); else next.add(pid);
    set({ ids: [...next] });
  };
  const shownPlayers = players.filter((p) => !q.trim() || (p.name || '').includes(q.trim()) || ids.has(p.id));
  const explain = from === 'elim'
    ? `ההדחות בשאלות הפרק מצמצמות את השחקנים עד ש-${n} מגיעים לבום.`
    : from === 'all' ? `אין הדחות בפרק: כולם עונים על כל השאלות, ובפתיחת הבום המערכת מגרילה ${n} מכל השחקנים.`
    : from === 'top' ? `אין הדחות בפרק. בפתיחת הבום המערכת מגרילה ${n} מבין ${top} המובילים בטבלת הערב.`
    : from === 'chapter_top' ? `אין הדחות בפרק. בפתיחת הבום המערכת מגרילה ${n} מבין ${top} שצברו הכי הרבה נקודות בפרק הזה.`
    : `אין הדחות בפרק. בפתיחת הבום המערכת מגרילה ${n} מבין ${ids.size} השחקנים שסימנתם (מי שלא הצטרף למשחק – לא ייכלל).`;
  return (
    <div className="boom-pick">
      <label>
        <span>👥 איך נבחרים שחקני הבום? </span>
        <select value={from} onChange={(e) => set({ from: e.target.value })}>
          {DRAW_OPTIONS.map((o) => <option key={o.k} value={o.k}>{o.label}</option>)}
        </select>
      </label>
      {(from === 'top' || from === 'chapter_top') && (
        <label>
          מבין
          {' '}<input type="number" min="1" max="100" value={top} onChange={(e) => set({ top: e.target.value === '' ? '' : Number(e.target.value) })} />{' '}
          המובילים
        </label>
      )}
      {from === 'list' && (
        <input type="search" placeholder="חיפוש שם…" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: 160 }} />
      )}
      <p className="hint">{explain}</p>
      {from === 'list' && (
        <div className="boom-pick-names">
          {shownPlayers.map((p) => (
            <label key={p.id} className={`name-chip ${ids.has(p.id) ? 'on' : ''}`}>
              <input type="checkbox" checked={ids.has(p.id)} onChange={() => toggle(p.id)} />
              <Avatar avatar={p.avatar || {}} name={p.name} size={22} />
              {p.name}
            </label>
          ))}
          {!players.length && <span className="hint">עוד אין שחקנים רשומים – אפשר לרשום אותם בעמוד "שחקנים".</span>}
        </div>
      )}
    </div>
  );
}

function ItemRow({ it, n, role, dragging, flash, onDragStart, onDragEnd, onDragOver, onUp, onDown, onRemove, stop, auto, onStop, onEdit }) {
  const q = it.question || {};
  const t = typeOf(q.type);
  const locked = it.played;
  const hint = answerHint(q);
  return (
    <li
      id={`item-${it.key}`}
      className={`item type-${t} ${locked ? 'locked' : ''} ${dragging ? 'dragging' : ''} ${flash ? 'flash' : ''} ${stop ? 'has-stop' : ''}`}
      draggable={!locked}
      onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', it.key); onDragStart(); }}
      onDragEnd={onDragEnd}
      onDragOver={locked ? undefined : onDragOver}
    >
      <div className="item-top">
        <span className="drag-handle" aria-hidden>{locked ? '🔒' : '⋮⋮'}</span>
        <span className="opt-num">{n}</span>
        <div className="item-text">
          <div className="pick-text is-editable" title="לחיצה לעריכת השאלה" onClick={onEdit}>{q.text || `שאלה ${it.question_id}`}</div>
          <div className="item-meta">
            <TypeBadge type={q.type} />
            <span className={`role-label ${t === 'boom' ? 'boom' : ''}`}>{role}</span>
            {hint && <small className="sub-note">{hint}</small>}
            {locked && <small className="sub-note">שוחקה – נעולה</small>}
            {stop && <span className="stop-label">✋ עצירה לפני השאלה</span>}
          </div>
        </div>
        {auto && (
          <button
            type="button" className={`icon-btn stop-btn ${stop ? 'on' : ''}`} aria-pressed={stop}
            title={stop ? 'ביטול העצירה' : 'הריצה האוטומטית תעצור לפני השאלה הזו ותחכה ללחיצה שלך'}
            onClick={onStop}
          >✋</button>
        )}
        <button type="button" className="icon-btn edit-btn" title="עריכת השאלה" onClick={onEdit}>✎</button>
        {!locked && (
          <span className="item-tools">
            <button type="button" className="icon-btn" title="למעלה" onClick={onUp}>▲</button>
            <button type="button" className="icon-btn" title="למטה" onClick={onDown}>▼</button>
            <button type="button" className="icon-btn danger" title="הסרה מהמשחק" onClick={onRemove}>✕</button>
          </span>
        )}
      </div>
    </li>
  );
}
