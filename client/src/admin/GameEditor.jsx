import { BACKDROPS } from '../screen/backdrops.js';
import TagFields from '../components/TagFields.jsx';
import SearchField from '../components/SearchField.jsx';
import FilterMenu, { MenuRow } from '../components/FilterMenu.jsx';
import FilterBar, { FilterPick } from '../components/FilterBar.jsx';
import { normText, questionDiff } from './sameQuestion.js';
import { optLabel } from './optLabel.js';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useToast } from '../components/Toast.jsx';
import { useConfirm } from '../components/ConfirmDialog.jsx';
import { HeatChip, TypeBadge } from '../components/HeatChip.jsx';
import {
  DEFAULT_SETTINGS, ELIM_PER_CHAPTER, GAME_TYPES, MINES, MODES, MODE_ORDER, QTYPES, STATUS, TEAM_MODES, TEAM_WHO,
  baseType, boomReady, fmtNum, hottestFirst, isBoomKind, isOpenKind, isTeamKind, kindOf, modeOf, teamDemoUrl, typeOf,
} from './heat.js';
import { FlowDots, chapterStatus, modeSummary } from './flow.jsx';
import LogoPicker from './LogoPicker.jsx';
import { gameMinutes, minutesText } from './duration.js';
import { max_questions as MAX_QUESTIONS } from '../../../shared/game-limits.json';
import QuestionForm from '../components/QuestionForm.jsx';
import { EditMark, OptionChips } from '../components/QuestionList.jsx';
import Avatar from '../components/Avatar.jsx';
import MultiSelect, { ALL, isAll, multiMatch } from '../components/MultiSelect.jsx';
import JoinCode from '../components/JoinCode.jsx';
import { Fold, useDrill, useGlide } from '../components/motion.jsx';
import Loading from '../components/Loading.jsx';

let seq = 0;
const newKey = () => `k${++seq}`;
// team – פרק קבוצתי (רק במשחק עם קבוצות): בלי הדחות, ניקוד לפי ממוצע הקבוצה, ובבום – N מכל קבוצה (docs/SPEC-modes.md §9)
const newChapter = (patch = {}) => ({ key: `c${++seq}`, title: '', elim: true, team: false, ...patch });

// "הסוג בפועל" של פריט: שאלת מספר / מילה לפי האופן שלה במשחק (בום → boom, ניחוש קבוצתי → team_*) – docs/SPEC-modes.md §3.
// כך כל הלוגיקה של הפרקים (בום סוגר פרק, שחקני גמר, שאלה קבוצתית לא מדיחה) עובדת כרגיל
const qtype = (it) => kindOf(it.question?.type, it.mode);

// כמה שחקנים בבום: מספר שלם 1–10 (בשדה מוקשים – עד 12), אחרת def
const clampFin = (v, def = DEFAULT_SETTINGS.finalists, max = 10) => {
  const n = Math.round(Number(v));
  return n >= 1 && n <= max ? n : def;
};
// שדה מוקשים: כמה מתמודדים לכל היותר (בבום רגיל – 10)
const finMaxOf = (q) => (typeOf(q?.type) === 'mines' ? MINES.MAX_PLAYERS : 10);

// שאלת מספר / מילה חדשה במשחק – ניחוש אישי (ברירת המחדל); בפרק קבוצתי – ניחוש קבוצתי (סבב אש נגד קרח)
function makeItem(q, ch, teamCh = false) {
  const mode = modeOf(q.type, null);
  return { key: newKey(), question_id: q.id, question: q, played: false, ch, mode: mode && teamCh ? 'team' : mode };
}

// השרת מחזיר את השאלה כפי שהיא משוחקת (שאלת מספר באופן בום – type: 'boom'). בעורך צריך את השאלה כמו במאגר והאופן בנפרד,
// אחרת בשמירה האופן היה הולך לאיבוד והבום היה הופך לשאלה רגילה
const bankForm = (it) => (it.question && it.type && it.question.type !== it.type
  ? { ...it.question, type: it.type, ...(it.mode === 'boom' ? { target: null, target_prime: 0 } : {}) } : it.question);

// סוג המשחק (כרטיסים בראש ההגדרות)
const GAME_KINDS = [
  { k: 'solo', icon: '👤', label: 'אישי', desc: 'כל אחד לעצמו', tip: 'כל אחד משחק לעצמו – פרקים עם הדחות או בלי, ובסוף כל פרק בום.' },
  { k: 'fire', icon: '🔥❄', label: 'אש נגד קרח', desc: 'כל הפרקים קבוצתיים', tip: 'האולם מתחלק לשתי קבוצות: כל שאלה היא סבב לפי ממוצע הקבוצה, בלי הדחות, ולבום עולים נציגים מכל קבוצה. מנצחת הקבוצה עם יותר נקודות.' },
  { k: 'mixed', icon: '🔀', label: 'משולב', desc: 'פרקים אישיים + קבוצתיים', tip: 'גם וגם: לכל פרק בוחרים אם הוא אישי או קבוצתי. בסוף – שחקן מנצח וגם קבוצה מנצחת.' },
];

// איך נבחרים שחקני הבום (דו־קרב באמצע פרק עם הדחות, או כל בום בפרק בלי הדחות)
const DRAW_OPTIONS = [
  { k: 'elim', label: '🏅 המובילים בפרק (בלי הגרלה)', midOnly: true },
  { k: 'all', label: '🎲 הגרלה מכל השחקנים' },
  { k: 'top', label: '🎲 הגרלה מבין המובילים בטבלת הערב' },
  { k: 'chapter_top', label: '🎲 הגרלה מבין המובילים בפרק' },
  { k: 'list', label: '🎲 הגרלה מרשימת שמות' },
];

// פריטים לפי סדר הפרקים (הסדר בתוך כל פרק נשמר)
function byChapters(list, chapters) {
  const pos = new Map(chapters.map((c, i) => [c.key, i]));
  return list.map((it, i) => ({ it, i })).sort((a, b) => (pos.get(a.it.ch) ?? 0) - (pos.get(b.it.ch) ?? 0) || a.i - b.i).map((x) => x.it);
}

// ההגדרות המומלצות – לאיפוס אחרי ניסויים
const RECOMMENDED_TIME = 15;   // זמן מענה מומלץ לכל שאלה (שניות)
const RECOMMENDED = { eliminated_mode: 'out', exact_bonus: 200, boom_bonus: 500, boom_guess_sec: 10, autoplay: false, finalists: 2, team_mode: 'auto', team_who: 'all' };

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
  const t = baseType(q?.type);
  if (t === 'number') return q.answer_value != null ? `✓ ${fmtNum(q.answer_value)}${q.unit ? ` ${q.unit}` : ''}` : '';
  if (t === 'boom') return `${q.target != null ? `יעד ${q.target}` : 'הגרלה'}${q.target_prime ? ' · ראשוני' : ''}`;
  if (t === 'poll') return `${q.options?.length || 0} תשובות · שואלים על ${q.ask_option || 1}`;
  if (t === 'mines') {
    const safe = (q.options || []).filter((c) => c.ok).length;
    return `🔥 ${safe} · ❄ ${(q.options?.length || 0) - safe} · ${q.players || MINES.PLAYERS} מתמודדים`;
  }
  if (t === 'word') return `🔤 ${q.word || '—'}${q.code ? ` · מקישים ${q.code}` : ''}`;
  return '';
}

// pack – עריכת משחק מוכן מתוך הניהול (idea_packs): השאלות והשמירה בכתובות של הניהול, נפרד מהמשחקים ומהמאגר האישיים.
// במאגר שבצד – השאלות המוכנות מכל המשחקים והרשימות, או (לבחירה) המאגר האישי; שאלה משם נכנסת כעותק בשמירה
export default function GameEditor({ pack = false }) {
  const { id } = useParams();
  const packUrl = `/api/admin/ideas/${id}`;
  const isNew = !id;
  const navigate = useNavigate();
  const toast = useToast();
  const confirm = useConfirm();
  const { isAdmin } = useAuth();

  const [meta, setMeta] = useState({ status: 'draft', join_code: '' });
  const [name, setName] = useState('');
  const [settings, setSettings] = useState({ ...DEFAULT_SETTINGS, logo: '', logo_view: null, show_sec: '', options_sec: '', teams: false, team_mode: 'auto', team_who: 'all', backdrop: '' });
  const [timing, setTiming] = useState(null); // ברירות המחדל של המערכת לזמני ההצגה
  const [chapters, setChapters] = useState(() => [newChapter()]); // [{key, title, elim}] לפי הסדר
  const chaptersRef = useRef(chapters);
  chaptersRef.current = chapters;
  const [collapsed, setCollapsed] = useState(() => new Set()); // מפתחות הפרקים המצומצמים
  const [dragCh, setDragCh] = useState(null);                  // פרק שנגרר לשינוי מקום
  const [chDrop, setChDrop] = useState(null);                  // {key, after} – לאן ייכנס הפרק הנגרר
  const [items, setItems] = useState([]);                            // כל פריט עם ch = מפתח הפרק שלו
  const [stops, setStops] = useState(() => new Set());
  const [boomFin, setBoomFin] = useState({});            // {question_id של בום: כמה שחקנים יגיעו אליו}
  const [boomDraw, setBoomDraw] = useState({});          // {question_id של בום: {from, top, ids}} – הגרלת שחקני הגמר
  const [allPlayers, setAllPlayers] = useState([]);      // לבחירת שמות להגרלה
  const toggleStop = (qid) => setStops((s) => { const n = new Set(s); if (n.has(qid)) n.delete(qid); else n.add(qid); return n; });
  const [allPool, setPool] = useState([]);
  const [poolReady, setPoolReady] = useState(false);
  // מאיפה מוסיפים: mine – השאלות שלי, ready – שאלות מוכנות. במשחק של לקוח השאלות המוכנות (ideas) נטענות כשפותחים אותן,
  // וכשמוסיפים אחת – היא נשמרת גם במאגר שלו
  const [poolSrc, setPoolSrc] = useState(pack ? 'ready' : 'mine');
  const [ideas, setIdeas] = useState(null);
  const [ideaPack, setIdeaPack] = useState(null);
  const [peek, setPeek] = useState(null);       // שאלה מוכנה שהתשובות שלה פתוחות
  const [setOpen, setSetOpen] = useState(false); // הגדרות המשחק פתוחות
  const [target, setTarget] = useState(null);   // הפרק ששאלות נכנסות לסופו (null – האחרון)
  const [sheet, setSheet] = useState(false);    // בטלפון: "הוספת שאלות" נפתחת על כל המסך
  const pool = useMemo(() => (pack ? allPool.filter((q) => (q.id < 0) === (poolSrc === 'mine')) : allPool), [pack, allPool, poolSrc]);
  const [formQ, setFormQ] = useState(null); // טופס שאלה מתוך עורך המשחק: null = סגור, {} = חדשה, שאלה = עריכה
  const [helpOpen, setHelpOpen] = useState(false);
  const [loaded, setLoaded] = useState(isNew);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [dragKey, setDragKey] = useState(null);
  const [poolDrag, setPoolDrag] = useState(null); // שאלה מהמאגר שנגררת לתוך המשחק
  const [dropAt, setDropAt] = useState(null);     // {ch, index} – איפה תיכנס השאלה הנגררת מהמאגר
  const [tags, setTags] = useState({ topic: [], who: [] });   // משחק מוכן: נושא ולמי מתאים
  const [selQid, setSelQid] = useState(null);     // השאלה המסומנת במשחק – שאלות שמוסיפים נכנסות אחריה
  const [flash, setFlash] = useState(null);
  const glide = useGlide('.pool-list:not(.is-topics) > li, .item-list > li.item, .chapter');
  const [baseline, setBaseline] = useState(null); // JSON של המצב השמור, לזיהוי שינויים

  // ---------- טעינה ----------
  const load = useCallback(async () => {
    const players = (q) => api(`/api/players${q}`).catch(() => []);
    const game = pack ? api(`/api/admin/ideas/${id}/editor`) : isNew ? Promise.resolve(null) : api(`/api/games/${id}`);
    const [qs, g, tm] = await Promise.all([
      // שאלה מהמאגר האישי – עם מזהה שלילי, כדי שלא תתבלבל עם שאלה מוכנה
      pack ? Promise.all([api('/api/admin/library'), api('/api/questions')]).then(([lib, mine]) => ({ items: [...lib.items.map((q) => ({ ...q, ...q.places.find((p) => p.pack_id === Number(id)) })), ...(mine.items || []).map((q) => ({ ...q, id: -q.id }))] })) : game.then((x) => api(`/api/questions${isAdmin && x?.owner_id ? `?owner=${x.owner_id}` : ''}`)),   // המאגר של בעל המשחק
      game,
      api('/api/questions/timing').catch(() => null),
    ]);
    setTiming(tm);
    // שמות להגרלה: השחקנים של בעל המשחק, ולמנהלת גם מי שנרשם מראש ועוד לא באף משחק
    const ps = pack ? [] : (await Promise.all([
      players(isAdmin && g?.owner_id ? `?owner=${g.owner_id}` : ''),
      isAdmin ? players('?owner=none') : [],
    ])).flat();
    setPool(qs.items || []);
    setPoolReady(true);
    // אין לו שאלה פנויה – נפתח ישר בשאלות המוכנות, אם עוד אין לו שאלות בכלל
    if (!pack && !(qs.items || []).length) setPoolSrc('ready');
    setAllPlayers(ps);
    if (g) {
      setMeta({ status: g.status, join_code: g.join_code, id: g.id, active: g.active, big: g.big });
      setName(g.name || '');
      if (pack) setTags(g.tags);
      const s = g.settings || {};
      setSettings({
        backdrop: s.backdrop || '',
        eliminated_mode: s.eliminated_mode === 'out' ? 'out' : 'gallery',
        exact_bonus: s.exact_bonus ?? DEFAULT_SETTINGS.exact_bonus,
        boom_bonus: s.boom_bonus ?? DEFAULT_SETTINGS.boom_bonus,
        boom_guess_sec: s.boom_guess_sec ?? DEFAULT_SETTINGS.boom_guess_sec,
        finalists: clampFin(s.finalists),
        autoplay: Boolean(s.autoplay),
        logo: s.logo || '',
        logo_view: s.logo_view || null,
        show_sec: s.show_sec ?? '',
        options_sec: s.options_sec ?? '',
        // משחק עם קבוצות (אש נגד קרח). משחק ישן בלי ההגדרה – דולקת אם יש בו ניחוש קבוצתי
        teams: Boolean(s.teams) || (g.items || []).some((it) => modeOf(it.question?.type ?? it.type, it.mode) === 'team'),
        team_mode: TEAM_MODES[s.team_mode] ? s.team_mode : 'auto',
        team_who: TEAM_WHO[s.team_who] ? s.team_who : 'all',
      });
      setStops(new Set((s.stops || []).map(Number)));
      // נשמרים רק בומים ששונים מברירת המחדל – השאר הולכים אחריה (בבום: של המשחק; בשדה מוקשים: של השאלה)
      const qOf = (qid) => (g.items || []).find((it) => it.question_id === qid)?.question;
      const defIn = (qid) => (typeOf(qOf(qid)?.type) === 'mines' ? clampFin(qOf(qid).players, clampFin(s.finalists), MINES.MAX_PLAYERS) : clampFin(s.finalists));
      setBoomFin(Object.fromEntries(Object.entries(s.boom_finalists || {})
        .map(([k, v]) => [Number(k), v === 'all' ? 'all' : Number(v)]).filter(([k, v]) => v !== defIn(k))));
      setBoomDraw(Object.fromEntries(Object.entries(s.boom_draw || {}).map(([k, v]) => [Number(k), { ...v }])));
      // אותם מפתחות לפי הסדר – כדי שפרקים מצומצמים יישארו מצומצמים אחרי שמירה
      const prevKeys = chaptersRef.current.map((c) => c.key);
      const chs = (g.chapters || []).map((c, i) => newChapter({
        ...(prevKeys[i] ? { key: prevKeys[i] } : {}), number: Number(c.number), title: c.title || '', elim: c.with_elim !== false,
        team: Boolean(s.teams) && (s.team_chapters || []).map(Number).includes(Number(c.number)),
      }));
      if (!chs.length) chs.push(newChapter({ number: 1 }));
      const keyOf = (n) => (chs.find((c) => c.number === n) || chs[chs.length - 1]).key;
      setChapters(chs.map(({ number, ...c }) => c));
      setItems((g.items || []).map((it) => ({
        key: newKey(), question_id: it.question_id, question: bankForm(it), played: Boolean(it.played), ch: keyOf(Number(it.chapter)),
        mode: modeOf(it.type ?? it.question?.type, it.mode),
      })));
    }
    setBaseline(null);
    setLoaded(true);
  }, [id, isNew, isAdmin, pack]);

  useEffect(() => {
    load().catch((e) => setError(e.message));
  }, [load]);
  // כניסה מטאב השאלות של משחק מורחב: ‎?q – ישר לשאלה, ‎?start – ישר לשאלות המוכנות (ready) או לשאלה חדשה (new). פעם אחת בלבד
  const [params, setParams] = useSearchParams();
  useEffect(() => {
    const qid = Number(params.get('q'));
    const start = params.get('start');
    if (!loaded || (!qid && !start)) return;
    if (start === 'new') setFormQ({});
    if (start === 'ready') { setPoolSrc('ready'); setSheet(window.matchMedia('(max-width: 960px)').matches); }
    const it = items.find((i) => i.question_id === qid);
    if (it) {
      setSelQid(qid);
      setFlash(it.key);
      setTimeout(() => setFlash((f) => (f === it.key ? null : f)), 900);
      requestAnimationFrame(() => document.getElementById(`item-${it.key}`)?.scrollIntoView({ block: 'center' }));
      if (it.question?.needs_edit) setFormQ(it.question);
    }
    setParams({}, { replace: true });
  }, [loaded, params, items, setParams]);
  useEffect(() => { setCollapsed(new Set()); }, [id]); // משחק אחר – כל הפרקים פתוחים

  // ---------- גוף השמירה ----------
  // הפרקים עם הפריטים שלהם ומצבם. number – המספר שיישמר (פרקים ריקים באמצע לא נשמרים)
  const groups = useMemo(() => {
    let n = 0;
    const firstEmptyTail = chapters.reduce((k, c, i) => (items.some((it) => it.ch === c.key) ? i + 1 : k), 0);
    return chapters.map((c, i) => {
      const its = items.filter((it) => it.ch === c.key);
      const keep = its.length > 0 || i >= firstEmptyTail;
      if (keep) n += 1;
      // פרק קבוצתי – תמיד בלי הדחות (וכך כל בום בו נבחר בהגרלה, N מכל קבוצה)
      const team = Boolean(c.team && settings.teams);
      const elim = c.elim && !team;
      return { ...c, index: i, number: keep ? n : null, items: its, ...chapterStatus(its, elim), elim, team, teamOnly: team || chapterStatus(its, elim).teamOnly };
    });
  }, [chapters, items, settings.teams]);
  const lastBoomOf = (g) => (g.lastBoom >= 0 ? g.items[g.lastBoom] : null);
  // הבום האחרון בפרק עם הדחות – אליו מגיעים לפי ההדחות (אין בו הגרלה)
  const isDecider = (g, it) => g.elim && lastBoomOf(g)?.key === it.key;
  // שחקנים בבום: ברירת המחדל של המשחק, ולכל בום אפשר מספר משלו.
  // שדה מוקשים: ברירת המחדל – מספר המתמודדים שנקבע בשאלה עצמה
  const finDef = clampFin(settings.finalists);
  const qOfId = (qid) => items.find((i) => i.question_id === qid)?.question;
  const defOf = (qid) => (typeOf(qOfId(qid)?.type) === 'mines' ? clampFin(qOfId(qid).players, finDef, MINES.MAX_PLAYERS) : finDef);
  const finOf = (qid) => (boomFin[qid] === 'all' ? 'all' : boomFin[qid] == null || boomFin[qid] === '' ? defOf(qid) : clampFin(boomFin[qid], defOf(qid), finMaxOf(qOfId(qid))));
  const body = useMemo(() => ({
    name: name.trim(),
    ...(pack ? { tags } : {}),
    settings: {
      backdrop: settings.backdrop || '',
      eliminated_mode: settings.eliminated_mode,
      exact_bonus: Number(settings.exact_bonus) || 0,
      boom_bonus: Number(settings.boom_bonus) || 0,
      boom_guess_sec: Number(settings.boom_guess_sec) || DEFAULT_SETTINGS.boom_guess_sec,
      finalists: Number(settings.finalists),
      autoplay: Boolean(settings.autoplay),
      logo: settings.logo || '',
      logo_view: settings.logo ? settings.logo_view : null,
      show_sec: settings.show_sec === '' || settings.show_sec == null ? null : Number(settings.show_sec),
      options_sec: settings.options_sec === '' || settings.options_sec == null ? null : Number(settings.options_sec),
      // משחק עם קבוצות: אופן החלוקה לקבוצות ומי משחק
      teams: Boolean(settings.teams),
      team_mode: TEAM_MODES[settings.team_mode] ? settings.team_mode : 'auto',
      team_who: TEAM_WHO[settings.team_who] ? settings.team_who : 'all',
      stops: items.map((i) => i.question_id).filter((qid) => stops.has(qid)),
      boom_finalists: Object.fromEntries(items.filter((i) => isBoomKind(qtype(i)) && finOf(i.question_id) !== defOf(i.question_id))
        .map((i) => [i.question_id, finOf(i.question_id)])),
      no_elim: groups.filter((g) => g.number != null && !g.elim).map((g) => g.number),
      team_chapters: settings.teams ? groups.filter((g) => g.number != null && g.team).map((g) => g.number) : [],
      boom_draw: Object.fromEntries(groups.flatMap((g) => g.items.filter((i) => isBoomKind(qtype(i)) && !isDecider(g, i)
        && boomDraw[i.question_id]?.from && (boomDraw[i.question_id].from !== 'elim' || !g.elim)))
        .map((i) => {
          const d = boomDraw[i.question_id];
          return [i.question_id, d.from === 'list' ? { from: 'list', ids: d.ids || [] }
            : d.from === 'all' || d.from === 'elim' ? { from: 'all' }
            : { from: d.from, top: Math.min(100, Math.max(1, Math.round(Number(d.top) || 5))) }];
        })),
    },
    chapters: groups.filter((g) => g.number != null).map((g) => ({ number: g.number, title: (g.title || '').trim() })),
    items: groups.flatMap((g) => g.items.map((it) => ({ question_id: it.question_id, chapter: g.number, mode: modeOf(it.question?.type, it.mode) }))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [name, tags, pack, settings, groups, items, stops, boomFin, boomDraw]);

  const bodyJson = JSON.stringify(body);
  useEffect(() => { if (loaded && baseline === null) setBaseline(bodyJson); }, [loaded, baseline, bodyJson]);
  const dirty = loaded && baseline !== null && baseline !== bodyJson;

  useEffect(() => {
    if (!dirty) return undefined;
    const h = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [dirty]);

  // שאלה חדשה שנשמרה רק במאגר – גלילה אליה ברשימת המאגר
  useEffect(() => {
    if (typeof flash === 'string' && flash.startsWith('p')) {
      document.getElementById(`pool-${flash.slice(1)}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }, [flash]);

  const started = meta.status !== 'draft';
  const playedCount = items.filter((i) => i.played).length;

  // ---------- שינוי סדר ----------
  // מקבל רשימה חדשה; מוודא שהפריטים ששוחקו נשארים ראשונים ובאותו סדר
  // השאלות ששוחקו נשארות ראשונות, באותו סדר ובאותו פרק
  const commit = (next, chs = chapters) => {
    const sorted = byChapters(next, chs);
    const before = items.filter((i) => i.played).map((i) => `${i.key}:${i.ch}`).join();
    const after = sorted.slice(0, playedCount).map((i) => `${i.key}:${i.ch}`).join();
    if (before !== after || sorted.slice(0, playedCount).some((i) => !i.played)) return false;
    glide.mark();
    setItems(sorted);
    if (chs !== chapters) setChapters(chs);
    return true;
  };

  // after = להכניס אחרי היעד (העכבר בחצי התחתון שלו) או לפניו. הפריט עובר לפרק של היעד
  const moveTo = (key, targetKey, after = false) => {
    if (key === targetKey) return;
    const dragged = items.find((i) => i.key === key);
    const target = items.find((i) => i.key === targetKey);
    if (!dragged || dragged.played || !target) return;
    const list = items.filter((i) => i.key !== key);
    const idx = list.findIndex((i) => i.key === targetKey) + (after ? 1 : 0);
    list.splice(idx, 0, { ...dragged, ch: target.ch });
    if (list.every((x, i) => x.key === items[i].key && x.ch === items[i].ch)) return;
    commit(list);
  };
  // גרירה לפרק ריק (או לסוף פרק)
  const moveToChapter = (key, chKey) => {
    const dragged = items.find((i) => i.key === key);
    if (!dragged || dragged.played || dragged.ch === chKey) return;
    commit([...items.filter((i) => i.key !== key), { ...dragged, ch: chKey }]);
  };

  // חץ למעלה / למטה: בתוך הפרק – החלפה עם השכן; בקצה הפרק – מעבר לפרק הסמוך
  const moveBy = (key, d) => {
    const idx = items.findIndex((i) => i.key === key);
    const it = items[idx];
    const nb = items[idx + d];
    let next;
    if (nb && nb.ch === it.ch) {
      next = [...items];
      [next[idx], next[idx + d]] = [nb, it];
    } else {
      // בקצה הפרק: עוברים לפרק הסמוך. המיון לפי פרקים שם אותו בסוף הפרק הקודם / בתחילת הבא
      const ci = chapters.findIndex((c) => c.key === it.ch) + d;
      if (ci < 0 || ci >= chapters.length) return;
      next = items.map((x) => (x.key === key ? { ...x, ch: chapters[ci].key } : x));
    }
    if (!commit(next)) toast('אי אפשר להזיז לפני שאלה ששוחקה', 'error');
  };

  const selItem = selQid == null ? null : items.find((i) => i.question_id === selQid) || null;
  const toggleSel = (qid) => setSelQid((cur) => (cur === qid ? null : qid));

  // אופן של שאלת מספר / מילה במשחק: בום / ניחוש אישי / ניחוש קבוצתי
  const setMode = (key, mode) => setItems((list) => list.map((i) => (i.key === key && !i.played ? { ...i, mode } : i)));

  // הדלקה / כיבוי של "משחק עם קבוצות". בכיבוי – ניחושים קבוצתיים עוברים לניחוש אישי (אם לא שוחקו)
  const setTeams = async (on) => {
    // הדלקה: אם עוד אין פרק קבוצתי – כל הפרקים נהיים קבוצתיים (משחק אש נגד קרח). למשחק משולב מסמנים חלק מהפרקים כאישיים
    if (on) {
      setSettings((st) => ({ ...st, teams: true }));
      if (!chapters.some((c) => c.team)) {
        setChapters((cs) => cs.map((c) => ({ ...c, elim: false, team: true })));
        toast('כל הפרקים סומנו כפרקים קבוצתיים 🔥❄. למשחק משולב – סמנו בכותרת של פרק "עם הדחות" או "בלי הדחות" והוא יהיה אישי');
      }
      return;
    }
    const teamItems = items.filter((i) => modeOf(i.question?.type, i.mode) === 'team');
    if (teamItems.some((i) => i.played)) { toast('במשחק כבר שוחק ניחוש קבוצתי – אי אפשר לכבות את הקבוצות', 'error'); return; }
    if (teamItems.length) {
      const ok = await confirm({
        title: 'כיבוי הקבוצות',
        text: `${teamItems.length === 1 ? 'שאלה אחת במשחק משובצת' : `${teamItems.length} שאלות במשחק משובצות`} כניחוש קבוצתי. בלי קבוצות ${teamItems.length === 1 ? 'היא תעבור' : 'הן יעברו'} לניחוש אישי.`,
        ok: 'כיבוי ומעבר לניחוש אישי', tone: 'warn',
      });
      if (!ok) return;
      const keys = new Set(teamItems.map((i) => i.key));
      setItems((list) => list.map((i) => (keys.has(i.key) ? { ...i, mode: 'individual' } : i)));
    }
    setSettings((st) => ({ ...st, teams: false }));
  };

  // סוג המשחק בכרטיסים: solo – בלי קבוצות · fire – כל הפרקים קבוצתיים · mixed – חלק אישיים וחלק קבוצתיים
  const gameKind = !settings.teams ? 'solo' : chapters.length > 0 && chapters.every((c) => c.team) ? 'fire' : 'mixed';
  const setGameKind = async (kind) => {
    if (kind === gameKind) return;
    if (kind === 'solo') return setTeams(false);
    setSettings((st) => ({ ...st, teams: true }));
    if (kind === 'fire') {
      setChapters((cs) => cs.map((c) => ({ ...c, elim: false, team: true })));
      return;
    }
    // משולב: אם כל הפרקים קבוצתיים – הראשון נהיה אישי; אם אף אחד – האחרון נהיה קבוצתי (ועם פרק אחד – נוסף פרק קבוצתי)
    setChapters((cs) => {
      if (cs.every((c) => c.team)) return cs.map((c, i) => (i === 0 ? { ...c, elim: true, team: false } : c));
      if (cs.some((c) => c.team)) return cs;
      if (cs.length === 1) return [...cs, newChapter({ elim: false, team: true })];
      return cs.map((c, i) => (i === cs.length - 1 ? { ...c, elim: false, team: true } : c));
    });
    toast('משחק משולב: בכותרת של כל פרק בחרו אם הוא אישי או 🔥❄ קבוצתי');
  };

  const removeItem = (key) => {
    if (selItem?.key === key) setSelQid(null);
    glide.mark();
    setItems((list) => list.filter((i) => i.key !== key));
  };

  const flashOn = (k) => {
    setFlash(k);
    setTimeout(() => setFlash((f) => (f === k ? null : f)), 900);
  };

  // הוספת שאלות לפרק chKey, במקום index בתוכו (ריק = סוף הפרק). ברירת המחדל: סוף הפרק האחרון
  const addQuestions = (qs, chKey = chapters[chapters.length - 1].key, chs = chapters, index = null) => {
    if (!qs.length) return null;
    const room = MAX_QUESTIONS - items.length;
    if (qs.length > room) {
      toast(room > 0 ? `אפשר עד ${MAX_QUESTIONS} שאלות במשחק. נשאר מקום ל-${room}` : `הגעתם ל-${MAX_QUESTIONS} שאלות, המספר המרבי במשחק אחד`, 'error');
      return null;
    }
    const added = qs.map((q) => makeItem(q, chKey, Boolean(settings.teams && chs.find((c) => c.key === chKey)?.team)));
    const chIts = items.filter((i) => i.ch === chKey);
    const at = index != null && index < chIts.length ? items.indexOf(chIts[index]) : items.length;
    if (!commit([...items.slice(0, at), ...added, ...items.slice(at)], chs)) {
      toast('אי אפשר להוסיף לפני שאלה ששוחקה', 'error');
      return null;
    }
    flashOn(added[added.length - 1].key);
    return added;
  };
  // הודעה אחרי הוספה מהרשימה שבצד, עם ביטול
  const toastAdded = (added, chKey) => {
    const keys = new Set(added.map((i) => i.key));
    const no = chapters.findIndex((c) => c.key === chKey) + 1;
    toast(`${added.length === 1 ? 'השאלה נוספה' : `נוספו ${added.length} שאלות`}${chapters.length > 1 ? ` לפרק ${no}` : ' למשחק'}`, 'ok', {
      label: 'ביטול', onClick: () => { glide.mark(); setItems((list) => list.filter((i) => !keys.has(i.key))); setSelQid(null); },
    });
  };

  // ＋ מהמאגר / שאלה חדשה: אחרי השאלה המסומנת; בלי סימון – לסוף הפרק שנבחר (target), וכברירת מחדל הפרק האחרון.
  // הסימון עובר לשאלה האחרונה שנוספה, כך שהבאות נכנסות אחריה לפי הסדר
  const targetCh = chapters.find((c) => c.key === target) || chapters[chapters.length - 1];
  const addHere = (qs) => {
    if (!selItem) {
      // הפרק נגמר בבום – שאלה רגילה נכנסת לפניו, כדי שהבום יישאר הסיום של הפרק
      const its = items.filter((i) => i.ch === targetCh.key);
      const end = its[its.length - 1];
      const before = end && !end.played && isBoomKind(qtype(end)) && !qs.some((q) => isBoomKind(q.type));
      return addQuestions(qs, targetCh.key, chapters, before ? its.length - 1 : null);
    }
    const index = items.filter((i) => i.ch === selItem.ch).indexOf(selItem) + 1;
    const added = addQuestions(qs, selItem.ch, chapters, index);
    if (added) setSelQid(added[added.length - 1].question_id);
    return added;
  };

  // בטלפון: כשהרשימה פתוחה על כל המסך – הדף שמאחוריה לא נגלל, ו-Esc או "חזרה" סוגרים אותה ולא יוצאים מהמשחק
  useEffect(() => {
    if (!sheet) return undefined;
    const root = document.documentElement;
    root.classList.add('has-sheet');
    window.history.pushState(window.history.state, '');
    let back = false;
    const onPop = () => { back = true; setSheet(false); };
    const onKey = (e) => { if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('dialog[open], .cat-multi-pop')) setSheet(false); };
    window.addEventListener('popstate', onPop);
    window.addEventListener('keydown', onKey);
    return () => {
      root.classList.remove('has-sheet');
      window.removeEventListener('popstate', onPop);
      window.removeEventListener('keydown', onKey);
      if (!back) window.history.back();
    };
  }, [sheet]);

  // ---------- גרירה מהמאגר ----------
  // מקום ההכנסה בפרק לפי גובה העכבר: לפני השאלה הראשונה שמרכזה מתחת לעכבר (ואף פעם לא לפני שאלה ששוחקה)
  const dropIndex = (e, g) => {
    const lis = e.currentTarget.querySelectorAll(':scope > .item-list > li.item');
    let at = g.items.length;
    for (let k = 0; k < lis.length; k += 1) {
      const r = lis[k].getBoundingClientRect();
      if (e.clientY < r.top + r.height / 2) { at = k; break; }
    }
    return Math.max(at, g.items.filter((i) => i.played).length);
  };
  // הוספה מהרשימה שבצד. שאלה מוכנה עוברת קודם למאגר של בעל המשחק, ואז נכנסת כמו כל שאלה.
  // הלחיצות נכנסות לתור, כדי שגם לחיצות מהירות ייכנסו לפי הסדר; hereRef – הפונקציות עם המצב העדכני אחרי ההמתנה
  const hereRef = useRef({});
  hereRef.current = { addHere, addQuestions, toastAdded, inGame: new Map(items.map((i) => [i.question_id, i])), room: MAX_QUESTIONS - items.length };
  const queue = useRef(Promise.resolve());
  const [adding, setAdding] = useState(() => new Set());
  const addFromPool = (qs, at = null) => {
    if (pack || poolSrc === 'mine') {
      const added = at ? addQuestions(qs, at.ch, chapters, at.index) : addHere(qs);
      if (added) toastAdded(added, added[0].ch);
      return;
    }
    const ids = qs.map((q) => q.id).filter((x) => !adding.has(x));
    if (!ids.length) return;
    setAdding((s) => new Set([...s, ...ids]));
    queue.current = queue.current.then(async () => {
      try {
        if (ids.length > hereRef.current.room) { hereRef.current.addQuestions(qs); return; }   // מציג את הודעת המגבלה, לפני שנשמר משהו
        const r = await api('/api/ideas/use', { method: 'POST', body: { question_ids: ids, ...(isNew ? {} : { game_id: Number(id) }) } });
        const got = r.items.map((x) => x.question);
        const newIds = new Set(got.map((q) => q.id));
        setPool((list) => [...got, ...list.filter((x) => !newIds.has(x.id))]);
        const now = hereRef.current;
        const fresh = got.filter((q) => !now.inGame.has(q.id));
        const added = fresh.length ? (at ? now.addQuestions(fresh, at.ch, undefined, at.index) : now.addHere(fresh)) : null;
        if (added) now.toastAdded(added, added[0].ch);
        else if (!fresh.length) toast(r.items.length ? 'השאלה כבר במשחק' : 'השאלה כבר לא זמינה', 'error');
        await new Promise((ok) => { setTimeout(ok, 30); });
      } catch (err) {
        toast(err.message || 'השאלה לא נוספה. נסו שוב', 'error');
      } finally {
        setAdding((s) => { const n = new Set(s); ids.forEach((x) => n.delete(x)); return n; });
      }
    });
  };
  const endPoolDrag = () => { setPoolDrag(null); setDropAt(null); };

  // ---------- פרקים ----------
  const setChapter = (key, patch) => setChapters((cs) => cs.map((c) => (c.key === key ? { ...c, ...patch } : c)));
  const addChapter = () => {
    setChapters((cs) => [...cs, newChapter(cs.length && cs[cs.length - 1].team ? { elim: false, team: true } : {})]);
    setSelQid(null); setTarget(null); // כדי ששאלות מהמאגר ייכנסו לפרק החדש ולא אחרי שאלה מסומנת
    toast('נוסף פרק חדש בסוף – שאלות שמוסיפים נכנסות אליו');
  };
  // פיצול: מהשאלה הזו ועד סוף הפרק – פרק חדש מיד אחריו
  const splitAt = (key) => {
    const it = items.find((i) => i.key === key);
    const ci = chapters.findIndex((c) => c.key === it.ch);
    const its = items.filter((i) => i.ch === it.ch);
    const from = its.findIndex((i) => i.key === key);
    if (from <= 0) return;
    const nc = newChapter({ elim: chapters[ci].elim, team: Boolean(chapters[ci].team) });
    const chs = [...chapters.slice(0, ci + 1), nc, ...chapters.slice(ci + 1)];
    const moving = new Set(its.slice(from).map((i) => i.key));
    if (!commit(items.map((i) => (moving.has(i.key) ? { ...i, ch: nc.key } : i)), chs)) toast('אי אפשר לפצל לפני שאלה ששוחקה', 'error');
  };
  // מחיקת פרק: השאלות שבו עוברות לפרק הקודם (או לבא אחריו, אם זה הראשון)
  const removeChapter = async (key) => {
    if (chapters.length < 2) return;
    const ci = chapters.findIndex((c) => c.key === key);
    const its = items.filter((i) => i.ch === key);
    if (its.some((i) => i.played)) { toast('בפרק יש שאלות ששוחקו – אי אפשר למחוק אותו', 'error'); return; }
    const into = chapters[ci > 0 ? ci - 1 : 1];
    if (its.length && !(await confirm({
      title: 'מחיקת הפרק', text: `${its.length} השאלות שבו יעברו ל${ci > 0 ? 'פרק הקודם' : 'פרק הבא'} (הן לא נמחקות).`, ok: 'מחיקת הפרק', tone: 'warn',
    }))) return;
    const chs = chapters.filter((c) => c.key !== key);
    if (!commit(items.map((i) => (i.ch === key ? { ...i, ch: into.key } : i)), chs)) toast('אי אפשר להזיז לפני שאלה ששוחקה', 'error');
  };

  // הזזת פרק שלם (עם השאלות שלו) לפני / אחרי פרק אחר. פרקים עם שאלות ששוחקו נשארים ראשונים
  const moveChapter = (key, targetKey, after = false) => {
    if (key === targetKey) return;
    const moving = chapters.find((c) => c.key === key);
    const rest = chapters.filter((c) => c.key !== key);
    const idx = rest.findIndex((c) => c.key === targetKey) + (after ? 1 : 0);
    const chs = [...rest.slice(0, idx), moving, ...rest.slice(idx)];
    if (chs.every((c, i) => c.key === chapters[i].key)) return;
    if (!commit(items, chs)) toast('אי אפשר להזיז פרק לפני שאלות ששוחקו', 'error');
  };
  const moveChapterBy = (key, d) => {
    const ci = chapters.findIndex((c) => c.key === key);
    const nb = chapters[ci + d];
    if (nb) moveChapter(key, nb.key, d > 0);
  };
  const endChDrag = () => { setDragCh(null); setChDrop(null); };

  // ---------- צמצום פרקים ----------
  const toggleCollapse = (key) => setCollapsed((s) => {
    const n = new Set(s);
    if (n.has(key)) n.delete(key); else n.add(key);
    return n;
  });
  const allCollapsed = chapters.every((c) => collapsed.has(c.key));
  const collapseAll = () => setCollapsed(allCollapsed ? new Set() : new Set(chapters.map((c) => c.key)));
  // מעבר לשאלה במשחק (פותח את הפרק שלה אם הוא מצומצם)
  const revealItem = (it) => {
    const go = () => document.getElementById(`item-${it.key}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    if (collapsed.has(it.ch)) {
      setCollapsed((s) => { const n = new Set(s); n.delete(it.ch); return n; });
      setTimeout(go, 50);
    } else go();
    flashOn(it.key);
  };

  // ---------- בניית פרק אוטומטית ----------
  // משלים את הפרק האחרון אם הוא פתוח (בלי בום), אחרת מוסיף פרק חדש: 6 שאלות הדחה אקראיות + בום
  const autoChapter = () => {
    const used = new Set(items.map((i) => i.question_id));
    const free = pool.filter((q) => !used.has(q.id));
    const freeBooms = shuffle(free.filter((q) => typeOf(q.type) === 'boom'));
    const freeElim = shuffle(free.filter((q) => !isBoomKind(q.type) && !isTeamKind(q.type)));   // שאלה קבוצתית אינה שאלת הדחה
    if (!freeBooms.length) { toast('אין ב"שאלות שלי" שאלת בום פנויה – הוסיפו שאלת בום', 'error'); return; }
    const last = groups[groups.length - 1];
    // הפרק האחרון ריק, או בלי בום – משלימים אותו; אחרת פרק חדש
    const fill = !last.items.length || !last.booms;
    const have = fill ? last.questions : 0;
    const need = Math.max(0, ELIM_PER_CHAPTER - have);
    const picked = freeElim.slice(0, need);
    const chs = fill ? chapters : [...chapters, newChapter()];
    if (!addQuestions([...picked, freeBooms[0]], chs[chs.length - 1].key, chs)) return;
    const where = fill && last.items.length ? `פרק ${last.index + 1} הושלם` : `נוסף פרק ${fill ? last.index + 1 : chapters.length + 1}`;
    if (picked.length < need) toast(`${where}, אבל היו ב"שאלות שלי" רק ${picked.length} שאלות הדחה פנויות`, 'error');
    else toast(`${where}: ${picked.length} שאלות הדחה + בום 💥`);
  };

  // עריכת שאלה במקום – פותח את אותו טופס של מאגר השאלות
  // במשחק מוכן: רק שאלות של המשחק הזה. שאלה ממקום אחר היא עותק שנוצר בשמירה
  const editQuestion = (q) => {
    if (!q?.id) return;
    if (pack && q.pack_id !== Number(id)) {
      toast(inGame.has(q.id) ? 'שמרו את המשחק, ואז אפשר לערוך את השאלה כאן' : 'הוסיפו את השאלה למשחק ושמרו, ואז אפשר לערוך אותה כאן', 'error');
      return;
    }
    setFormQ(q);
  };

  // ---------- משחק מוכן: פרסום והעתקה לאזור האישי ----------
  const togglePublish = async () => {
    if (!meta.active && dirty && !(await save())) return;
    try {
      const p = await api(packUrl, { method: 'PUT', body: { active: !meta.active } });
      setMeta((m) => ({ ...m, active: p.active }));
      toast(p.active ? 'המשחק מפורסם ללקוחות' : 'המשחק ירד מהפרסום');
    } catch (err) { toast(err.message, 'error'); }
  };
  const takeMine = async () => {
    if (dirty && !(await save())) return;
    try {
      const r = await api(`${packUrl}/take`, { method: 'POST' });
      toast('עותק של המשחק נוסף לאזור האישי שלך');
      navigate(`/games?ready=${r.id}`);
    } catch (err) { toast(err.message, 'error'); }
  };


  // משחק עם קבוצות – מציגים את הגדרות הקבוצות
  const hasTeams = Boolean(settings.teams);

  // ---------- איפוס להגדרות מומלצות ----------
  const resetRecommended = async () => {
    const booms = items.filter((i) => isBoomKind(qtype(i)));
    const finChanged = booms.filter((i) => finOf(i.question_id) !== (qtype(i) === 'mines' ? clampFin(i.question?.players, 2, MINES.MAX_PLAYERS) : 2)).length;
    const drawChanged = booms.filter((i) => boomDraw[i.question_id]?.from && boomDraw[i.question_id].from !== 'elim').length;
    // שאלות במשחק (לא בום ולא כאלה ששוחקו) שזמן המענה שלהן שונה מהמומלץ
    // (בשאלה קבוצתית הזמן הוא אורך הסבב – לא משתנה כאן)
    const timeQs = items.filter((i) => !isBoomKind(qtype(i)) && !isTeamKind(qtype(i)) && !i.played && Number(i.question?.time_limit_sec) !== RECOMMENDED_TIME
      && (!pack || i.question?.pack_id === Number(id)));
    const same = (b) => (b ? <small className="sub-note"> · כבר כך ✓</small> : null);
    const lines = [
      [<>💥 <b>2 שחקנים בכל בום</b> – ברירת המחדל של המשחק, בלי מספר אחר לבומים מסוימים</>,
        finChanged === 0 && finDef === 2 && !Object.keys(boomFin).length, finChanged ? `${finChanged} בומים ישתנו` : ''],
      [<>🎯 <b>כל הפרקים עם הדחות</b>, ושחקני הבום – בלי הגרלה</>, drawChanged === 0 && chapters.every((c) => c.elim),
        [drawChanged ? `${drawChanged} בומים עם הגרלה` : '', chapters.some((c) => !c.elim) ? `${chapters.filter((c) => !c.elim).length} פרקים בלי הדחות` : ''].filter(Boolean).join(' · ')],
      [<>🚪 <b>משחק בשיטת הדחות</b> – מי שהודח יוצא עד הפרק הבא. עושה אקשן וכיף</>, settings.eliminated_mode === 'out'],
      [<>🎯 <b>בונוס פגיעה מדויקת</b> – 200 נק׳</>, Number(settings.exact_bonus) === 200],
      [<>💥 <b>בונוס לזוכה בבום</b> – 500 נק׳</>, Number(settings.boom_bonus) === 500],
      [<>⏱ <b>שעון ניחוש בבום</b> – 10 שניות</>, Number(settings.boom_guess_sec) === 10],
      [<>▶ <b>ריצה ידנית</b> – המנחה מתקדם בלחיצה (הריצה האוטומטית כבויה)</>, !settings.autoplay],
      [<>✋ <b>ביטול כל העצירות</b> שסומנו לפני שאלות</>, stops.size === 0],
      ...(hasTeams ? [[<>🔥❄ <b>קבוצות: חלוקה אוטומטית</b>, וכל השחקנים משחקים בניחושים הקבוצתיים</>, settings.team_mode === 'auto' && settings.team_who === 'all']] : []),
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
        await api(pack ? `${packUrl}/questions/bulk` : '/api/questions/bulk', { method: 'POST', body: { ids, set: { time_limit_sec: RECOMMENDED_TIME } } });
        const fix = (q) => (ids.includes(q.id) ? { ...q, time_limit_sec: RECOMMENDED_TIME } : q);
        setItems((list) => list.map((i) => (ids.includes(i.question_id) ? { ...i, question: fix(i.question) } : i)));
        setPool((list) => list.map(fix));
      } catch (err) {
        toast(err.message, 'error');
        return;
      }
    }
    setSettings((st) => ({ ...st, ...RECOMMENDED }));
    setBoomFin({});
    setBoomDraw({});
    setChapters((cs) => cs.map((c) => ({ ...c, elim: true })));
    setStops(new Set());
    toast('ההגדרות המומלצות הוחלו – לא לשכוח "שמירה"');
  };

  // ---------- שמירה ----------
  const validate = () => {
    if (!body.name) return 'יש לתת שם למשחק';
    const s = body.settings;
    if (s.exact_bonus < 0 || s.boom_bonus < 0) return 'בונוס לא יכול להיות שלילי';
    if (!(s.boom_guess_sec >= 3 && s.boom_guess_sec <= 60)) return 'שעון הניחוש בבום צריך להיות בין 3 ל-60 שניות';
    if (!(Number.isInteger(s.finalists) && s.finalists >= 1 && s.finalists <= 10)) return 'מספר השחקנים בבום צריך להיות בין 1 ל-10';
    for (const [k, l] of [['show_sec', 'זמן הצגת השאלה'], ['options_sec', 'זמן הצגת האפשרויות']]) {
      if (s[k] !== null && s[k] !== undefined && !(s[k] >= 0 && s[k] <= 120)) return `${l} צריך להיות בין 0 ל-120 שניות (או ריק)`;
    }
    if (Object.values(s.boom_draw).some((d) => d.from === 'list' && !d.ids.length)) return 'בהגרלה מרשימת שמות צריך לסמן לפחות שחקן אחד';
    // כמו הבדיקות בשרת (docs/SPEC-modes.md §1)
    const teamBad = flowItemsOf().find((it) => modeOf(it.question?.type, it.mode) === 'team');
    if (teamBad && !s.teams) return `ניחוש קבוצתי זמין רק במשחק עם קבוצות – הדליקו "משחק עם קבוצות" או שנו את האופן של שאלה ${teamBad.no}`;
    const noBoom = flowItemsOf().find((it) => modeOf(it.question?.type, it.mode) === 'boom' && !boomReady(it.question));
    if (noBoom) return `בום על שאלת מספר – התשובה חייבת להיות מספר שלם (0 עד 999,999,999). שאלה ${noBoom.no}: שנו את האופן או ערכו את התשובה`;
    return '';
  };

  // הפריטים לפי סדר הערב, עם המספר שלהם (להודעות)
  const flowItemsOf = () => groups.flatMap((g) => g.items).map((it, i) => ({ ...it, no: i + 1 }));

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
        navigate(res?.id ? `/games/${res.id}/edit` : '/games', { replace: true });
      } else {
        await api(pack ? `${packUrl}/editor` : `/api/games/${id}`, { method: 'PUT', body });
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
  // (מופעל מכל קישור פנימי בדף – גם הטאבים של התפריט הראשי – ראו ה-useEffect שאחריו)
  const leave = async (to) => {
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
  const leaveRef = useRef(leave);
  leaveRef.current = leave;

  // כשיש שינויים שלא נשמרו: לחיצה על כל קישור פנימי (תפריט, לוגו, קישורים בעורך) עוצרת ופותחת את חלון השמירה.
  // האזנה בשלב ה-capture על document – לפני ש-Link / NavLink של react-router מנווטים
  useEffect(() => {
    if (!dirty) return undefined;
    const onClick = (e) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = e.target.closest && e.target.closest('a[href]');
      if (!a || (a.target && a.target !== '_self') || a.hasAttribute('download')) return;
      const url = new URL(a.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      const to = url.pathname + url.search + url.hash;
      if (to === window.location.pathname + window.location.search + window.location.hash) return;
      e.preventDefault();
      e.stopPropagation();
      leaveRef.current(to);
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [dirty]);

  // ---------- מאגר ----------
  const [poolSearch, setPoolSearch] = useState('');
  const [poolType, setPoolType] = useState('');
  const [poolCat, setPoolCat] = useState(ALL);
  const inGame = new Set(items.map((i) => i.question_id));
  const cats = [...new Set(pool.map((q) => q.category).filter(Boolean))].sort();
  const s = poolSearch.trim();
  const onReady = !pack && poolSrc === 'ready';
  useEffect(() => {
    if (onReady && !ideas) api('/api/ideas/questions').then(setIdeas).catch((e) => toast(e.message, 'error'));
  }, [onReady, ideas, toast]);
  // שאלה מוכנה שכבר במשחק – לפי הנוסח והסוג (במשחק נמצא העותק שלה, אולי ערוך)
  const inGameText = new Set(items.map((i) => `${baseType(i.question?.type)}|${normText(i.question?.text)}`));
  const isIn = (q) => (onReady ? inGameText.has(`${baseType(q.type)}|${normText(q.text)}`) : inGame.has(q.id));
  // בלי חיפוש וסינון השאלות המוכנות מוצגות לפי נושאים; חיפוש – בכל הנושאים יחד, וכל שאלה פעם אחת
  const topics = onReady && !ideaPack && !s && !poolType;
  const source = useMemo(() => {
    if (!onReady) return pool;
    const seen = new Set();
    return (ideas?.items || []).filter((q) => {
      if (ideaPack) return q.pack_id === ideaPack;
      const k = `${baseType(q.type)}|${normText(q.text)}`;
      return !seen.has(k) && seen.add(k);
    });
  }, [onReady, pool, ideas, ideaPack]);
  const free = source.filter((q) => !isIn(q));
  const pickSrc = (v) => { setPoolSrc(v); setPoolCat(ALL); setIdeaPack(null); };
  const poolRef = useDrill(`${poolSrc}:${topics ? 'topics' : ideaPack || ''}`, !onReady ? 0 : ideaPack ? 2 : 1);
  const available = source.filter((q) => !isIn(q)
    && (!poolType || baseType(q.type) === poolType)
    && (onReady || multiMatch(poolCat, q.category))
    && (!s || q.text.includes(s) || (q.category || '').includes(s) || q.options?.some((o) => o.text.includes(s))));
  const freeBoomCount = pool.filter((q) => !inGame.has(q.id) && isBoomKind(q.type)).length;

  const flowItems = groups.flatMap((g) => g.items.map((it) => ({ ...it, chapter: g.index + 1 })));
  const selNo = selItem ? flowItems.findIndex((it) => it.key === selItem.key) + 1 : 0;
  // שאלה במאגר שהנוסח שלה כבר במשחק (כשאלה אחרת במאגר): זהה לגמרי, או באותו נוסח עם הבדלים
  const gameByText = new Map();
  flowItems.forEach((it, i) => {
    const t = normText(it.question?.text);
    if (t && !gameByText.has(t)) gameByText.set(t, { it, no: i + 1 });
  });
  const dupOf = (q) => {
    const m = gameByText.get(normText(q.text));
    return m ? { ...m, diff: questionDiff(q, m.it.question || {}) } : null;
  };
  const warnCount = groups.filter((g) => g.items.length && !g.ok).length;

  const minutes = gameMinutes(items, { chapters: groups.filter((g) => g.items.length).length, autoplay: settings.autoplay });
  const toFill = items.filter((it) => it.question?.needs_edit);

  if (!loaded) return error ? <div className="alert alert-error">{error}</div> : <Loading />;

  // תקציר ההגדרות בשורה המקופלת: רק מה שמשפיע על הערב
  const fins = Number(settings.finalists) || DEFAULT_SETTINGS.finalists;
  const settingsSummary = [
    GAME_KINDS.find((k) => k.k === gameKind)?.label,
    gameKind !== 'fire' && (settings.eliminated_mode === 'gallery' ? 'מי שהודח עובר ליציע' : 'מי שהודח יוצא עד הפרק הבא'),
    fins === 1 ? 'שחקן אחד בבום' : `${fins} שחקנים בבום`,
    settings.autoplay && 'ריצה אוטומטית',
    !pack && settings.logo && 'לוגו אישי',
  ].filter(Boolean).join(' · ');

  let counter = 0;
  const setNum = (key) => (e) => setSettings((st) => ({ ...st, [key]: e.target.value }));

  return (
    <div className="editor" ref={glide.root}>
      <div className="page-head">
        <div>
          <p className="crumbs">{pack ? <Link to="/admin/ideas">משחקים מוכנים</Link> : meta.big ? <Link to={`/big/${id}?tab=questions`}>ניהול המשחק</Link> : <Link to="/games">משחקים</Link>} ‹</p>
          {/* שם המשחק הוא הכותרת, ועורכים אותו במקום – בלי שדה נוסף מתחת */}
          <h1 className="sr-only">{isNew ? 'משחק חדש' : (name || 'עריכת משחק')}</h1>
          <label className="game-name" title="לחיצה לעריכת השם">
            <span className="sr-only">שם המשחק</span>
            <input type="text" id="g_name" autoFocus={isNew} value={name} onChange={(e) => setName(e.target.value)} placeholder="איך נקרא למשחק?" />
            <i aria-hidden="true">✎</i>
          </label>
          <p className="subtitle">
            {pack && <><span className={`badge ${meta.active ? 'free-badge' : 'wait-badge'}`}>{meta.active ? 'מפורסם ללקוחות' : 'לא מפורסם'}</span></>}
            {!isNew && !pack && !meta.big && <>קוד <JoinCode code={meta.join_code} /> · <span className={`badge status-${meta.status}`}>{STATUS[meta.status]}</span></>}
            {isNew && !items.length && 'נותנים שם, בוחרים שאלות ושומרים'}
            {!isNew && !pack && !meta.big && <> · <Link className="link-quiet" to={`/games/${id}/report`} title="כל ההקשות, הסבר הניקוד, היסטוריה וניקוי">יומן הקשות</Link></>}
          </p>
          {items.length > 0 && (
            <p className="game-sum">
              {modeSummary(items)}{items.length > MAX_QUESTIONS * 0.8 && ` מתוך ${MAX_QUESTIONS}`}
              {minutes > 0 && <span title="הערכה לפי זמני המענה, סוגי השאלות והפסקות קצרות ביניהן. בפועל זה תלוי בקצב שלכם"> · {minutesText(minutes)}</span>}
            </p>
          )}
        </div>
        <div className="actions">
          {!isNew && !pack && !meta.big && <Link className="btn btn-gold" to={`/host/${id}`}>▶ לוח המנחה</Link>}
          {pack && <button type="button" className="btn btn-outline" onClick={takeMine} title="עותק לאזור האישי שלך – לשחק, לנסות או לשנות. המשחק המוכן לא משתנה">העתקה לאזור שלי</button>}
          {pack && <button type="button" className={`btn ${meta.active ? 'btn-ghost' : 'btn-gold'}`} disabled={busy} onClick={togglePublish}>{meta.active ? 'הורדה מהפרסום' : '✓ אישור ופרסום'}</button>}
          <button className={`btn ${dirty || isNew ? 'btn-primary' : 'btn-outline'}`} disabled={busy} onClick={save}>{busy ? 'שומר…' : dirty || isNew ? 'שמירה' : 'נשמר ✓'}</button>
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {!pack && toFill.length > 0 && (
        <div className="alert alert-warn fill-alert">
          <b>{toFill.length === 1 ? 'שאלה אחת מחכה לתשובה שלכם' : `${toFill.length} שאלות מחכות לתשובה שלכם`}</b>
          <span>{toFill.length === 1 ? 'זו שאלה אישית. כתבו את התשובה הנכונה אצלכם, או הסירו אותה מהמשחק.' : 'אלה שאלות אישיות. כתבו את התשובות הנכונות אצלכם, או הסירו אותן מהמשחק.'} עד אז המשחק לא יתחיל.</span>
          <ul>
            {toFill.map((it) => (
              <li key={it.key}><span>{it.question.text}</span><button type="button" className="btn btn-outline btn-sm" onClick={() => editQuestion(it.question)}>השלמת התשובה</button></li>
            ))}
          </ul>
        </div>
      )}
      {started && (
        <div className="alert alert-info">
          המשחק {meta.status === 'live' ? 'פעיל' : 'כבר שוחק'}: {playedCount} שאלות ששוחקו נעולות 🔒. אפשר לשנות את השם, ההגדרות, כותרות הפרקים
          ואת השאלות שעוד לא שוחקו – וגם להוסיף שאלות ופרקים.
        </div>
      )}

      <div className="editor-grid">
        <div className="editor-main">
          <section className={`card set-card ${pack ? 'has-tags' : ''}`}>
            {pack && <TagFields value={tags} onChange={setTags} />}

            {/* ההגדרות מקופלות לשורה אחת עם תקציר – השאלות מופיעות מיד מתחת */}
            <button type="button" className="set-fold" aria-expanded={setOpen} aria-controls="game-settings" onClick={() => setSetOpen((o) => !o)}>
              <b>הגדרות המשחק</b>
              <span className="set-sum">{settingsSummary}</span>
              <i className="set-chev" aria-hidden="true" />
            </button>
            <Fold id="game-settings" className="set-body" open={setOpen} keep>
            {!pack && <LogoPicker value={settings.logo} view={settings.logo_view} onChange={(logo, logo_view) => setSettings((st) => ({ ...st, logo, logo_view }))} />}

            <div className="settings-reset">
              <button type="button" className="btn btn-outline btn-sm" onClick={resetRecommended} title="מחזיר את כל הגדרות המשחק למצב המומלץ – עם פירוט לפני שמשנים">
                ↺ איפוס להגדרות מומלצות
              </button>
            </div>

            <div className="field">
              <label>הרקע של מסך ההקרנה</label>
              <div className="choice-cards backdrop-cards" role="radiogroup" aria-label="הרקע של מסך ההקרנה">
                {[{ k: '', label: 'אש וקרח', desc: 'הרקע הרגיל של 7 בום' }, ...BACKDROPS].map((b) => (
                  <label key={b.k} className={`choice ${settings.backdrop === b.k ? 'on' : ''}`}>
                    <input type="radio" name="backdrop" checked={settings.backdrop === b.k} onChange={() => setSettings((st) => ({ ...st, backdrop: b.k }))} />
                    <i className="backdrop-thumb" style={b.url ? { backgroundImage: `url(${b.url})` } : undefined} aria-hidden="true" />
                    <b>{b.label}</b>
                    <small>{b.desc}</small>
                  </label>
                ))}
              </div>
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
                <label htmlFor="g_show">🕑 זמן הצגת השאלה</label>
                <span className="input-suffix"><input type="number" id="g_show" min="0" max="120" placeholder={timing?.show_sec != null ? String(timing.show_sec) : 'ברירת מחדל'} value={settings.show_sec ?? ''} onChange={setNum('show_sec')} /> שניות</span>
                <p className="hint">כמה זמן השאלה על המסך לפני שאפשר להקיש. ריק = ברירת המחדל של המערכת, 0 = בלי המתנה.</p>
              </div>
              <div className="field">
                <label htmlFor="g_opts">🔤 זמן הצגת האפשרויות</label>
                <span className="input-suffix"><input type="number" id="g_opts" min="0" max="120" placeholder={timing?.options_sec != null ? String(timing.options_sec) : 'ברירת מחדל'} value={settings.options_sec ?? ''} onChange={setNum('options_sec')} /> שניות</span>
                <p className="hint">באמריקאית ובסקר: כמה זמן האפשרויות על המסך לפני שאפשר להקיש. אפשר לשנות גם בשאלה עצמה.</p>
              </div>
              <div className="field">
                <label htmlFor="g_fin">👥 שחקנים בבום</label>
                <span className="input-suffix"><input type="number" id="g_fin" min="1" max="10" value={settings.finalists} onChange={setNum('finalists')} /> שחקנים</span>
                <p className="hint">כמה מגיעים לכל בום – מומלץ 2. אפשר לשנות לבום מסוים, בשורה שלו ברשימת השאלות.
                  במסך: עד 6 – גדולים ומרווחים; 9–10 – צפוף. <Link to="/guide#sizes" target="_blank">כמה מתאים לכל סוג שאלה ↗</Link></p>
              </div>
            </div>

            {/* סוג המשחק: אישי · אש נגד קרח · משולב (docs/SPEC-modes.md §9). אש נגד קרח ומשולב = settings.teams + פרקים קבוצתיים */}
            <div className="field">
              <label>🎮 סוג המשחק</label>
              <div className="choice-cards game-kind-cards" role="radiogroup" aria-label="סוג המשחק">
                {GAME_KINDS.map((k) => (
                  <label key={k.k} className={`choice ${gameKind === k.k ? 'on' : ''}`} title={k.tip}>
                    <input type="radio" name="game_kind" checked={gameKind === k.k} onChange={() => setGameKind(k.k)} />
                    <b>{k.icon} {k.label}</b>
                    <small>{k.desc}</small>
                  </label>
                ))}
              </div>
              <p className="hint">{GAME_KINDS.find((k) => k.k === gameKind)?.tip}{gameKind === 'mixed' ? ' בכותרת של כל פרק: 🎯 / 🎲 – אישי, 🔥❄ – קבוצתי.' : ''}</p>
            </div>
            {hasTeams && (
              <div className="team-settings">
                <h3>🔥 קבוצות (אש נגד קרח) ❄</h3>
                <p className="hint">
                  האולם מתחלק לשתי קבוצות, וכל ניחוש קבוצתי הוא סבב אחד. בלוח המנחה רואים את הקבוצות ואפשר להעביר שחקנים, להגריל ולשנות את ההגדרות גם באמצע הערב.
                </p>
                <p className="hint">
                  👥 במסך, בכל קבוצה: עד 8 – אייקונים גדולים עם שם; 9–20 – קטנים עם שם; 21–60 – רשת צפופה בלי שמות (השם קופץ כשמנחשים).
                  כדאי לפחות 3 בכל קבוצה. <Link to="/guide#sizes" target="_blank">כמה מתאים לכל סוג שאלה ↗</Link>
                </p>
                <div className="field">
                  <label>איך מתחלקים לקבוצות?</label>
                  <div className="choice-cards team-mode-cards">
                    {Object.entries(TEAM_MODES).map(([k, m]) => (
                      <label key={k} className={`choice ${settings.team_mode === k ? 'on' : ''}`}>
                        <input type="radio" name="team_mode" checked={settings.team_mode === k} onChange={() => setSettings((st) => ({ ...st, team_mode: k }))} />
                        <b>{m.icon} {m.label}{m.rec ? ' (ברירת מחדל)' : ''}</b>
                        <small>{m.desc}</small>
                      </label>
                    ))}
                  </div>
                </div>
                <div className="field">
                  <label>מי משחק בניחושים הקבוצתיים?</label>
                  <div className="choice-cards">
                    {Object.entries(TEAM_WHO).map(([k, m]) => (
                      <label key={k} className={`choice ${settings.team_who === k ? 'on' : ''}`}>
                        <input type="radio" name="team_who" checked={settings.team_who === k} onChange={() => setSettings((st) => ({ ...st, team_who: k }))} />
                        <b>{m.label}{m.rec ? ' (מומלץ)' : ''}</b>
                        <small>{m.desc}</small>
                      </label>
                    ))}
                  </div>
                </div>
                <p className="hint team-settings-note">
                  הניחושים הקבוצתיים לא מדיחים ולא נספרים בניקוד הפרק – ציון הקבוצה נכנס לטבלת הערב בלבד, לכל מי שניחש בה.
                  מומלץ: פרק נפרד של ניחושים קבוצתיים (למשל פרק פתיחה או הפסקה בין פרקים), או לפני הבום של הפרק.
                  {!items.some((i) => modeOf(i.question?.type, i.mode) === 'team') && <> עוד אין במשחק ניחוש קבוצתי – בחרו "🔥 קבוצתי" ליד שאלת מספר או מילה ברשימה.</>}
                </p>
              </div>
            )}
            </Fold>
          </section>

          <section className="card items-card">
            <div className="items-head">
              <h2>פרקים ושאלות</h2>
              <div className="items-head-actions">
                <button type="button" className="btn btn-ghost btn-sm" aria-expanded={helpOpen} aria-controls="items-help" onClick={() => setHelpOpen((o) => !o)}>איך עורכים?</button>
                {chapters.length > 1 && (
                  <button type="button" className="btn btn-ghost btn-sm" onClick={collapseAll} title="נוח לגרירת פרקים ולמבט על כל הערב">
                    {allCollapsed ? '▾ פתיחת כל הפרקים' : '◂ צמצום כל הפרקים'}
                  </button>
                )}
                <button
                  type="button" className="btn btn-gold btn-sm" onClick={autoChapter}
                  title={freeBoomCount ? 'מוסיף 6 שאלות הדחה אקראיות ושאלת בום מהמאגר' : 'אין שאלות בום פנויות במאגר'}
                >🎲 בניית פרק אוטומטית</button>
              </div>
            </div>
            <Fold id="items-help" open={helpOpen} keep>
              <ul className="items-help">
                <li><b>פרק עם הדחות</b> בכל שאלה יוצאים המדויקים פחות, עד שנשארים שחקני הבום. מומלץ 6 שאלות ואז בום.</li>
                <li><b>פרק בלי הדחות</b> כולם עונים על הכול. לכל בום מוגרלים שחקנים, והמנצח בפרק נקבע לפי הניקוד.</li>
                <li><b>שינוי הסדר</b> גוררים שאלה או פרק שלם, או לוחצים על החיצים. אפשר לגרור לכאן גם מ"הוספת שאלות".</li>
                <li><b>הוספה באמצע</b> לוחצים על מספר השאלה, ומה שמוסיפים נכנס אחריה.</li>
                <li><b>פיצול פרק</b> ✂ ליד שאלה פותח ממנה פרק חדש.</li>
              </ul>
            </Fold>
            {minutes > 90 && <p className="game-long">זה משחק ארוך. לערב אחד מתאימים בדרך כלל 20 עד 40 שאלות, ואפשר גם לחלק לשני משחקים.</p>}
            {warnCount > 0 && <p className="hint"><span className="warn-inline">{warnCount === 1 ? 'פרק אחד דורש' : `${warnCount} פרקים דורשים`} תשומת לב</span></p>}

            {groups.map((g) => {
              const chItems = g.items;
              const dropHere = dropAt?.ch === g.key ? dropAt.index : null; // מקום ההכנסה של שאלה שנגררת מהמאגר
              const isCol = collapsed.has(g.key);
              const firstNo = counter + 1; // מספר השאלה הראשונה בפרק (למצב מצומצם)
              if (isCol) counter += chItems.length; // המספור ממשיך גם כשהפרק מצומצם
              const chDropCls = chDrop?.key === g.key ? `ch-drop-${chDrop.after ? 'after' : 'before'}` : '';
              return (
                <div
                  key={g.key}
                  className={`chapter ${g.elim ? 'is-elim' : 'is-noelim'} ${chItems.length && !g.ok ? 'has-warn' : ''} ${dropHere != null ? 'is-target' : ''} ${isCol ? 'is-collapsed' : ''} ${dragCh === g.key ? 'is-dragging' : ''} ${chDropCls}`}
                  onDragOver={(e) => {
                    if (dragCh) {
                      // גרירת פרק: לפני הפרק הזה (חצי עליון) או אחריו (חצי תחתון)
                      e.preventDefault();
                      if (dragCh === g.key) { if (chDrop) setChDrop(null); return; }
                      const r = e.currentTarget.getBoundingClientRect();
                      const after = e.clientY > r.top + r.height / 2;
                      if (chDrop?.key !== g.key || chDrop.after !== after) setChDrop({ key: g.key, after });
                      return;
                    }
                    if (dragKey) { e.preventDefault(); return; }
                    if (!poolDrag) return;
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'copy';
                    const at = dropIndex(e, g);
                    if (dropHere !== at) setDropAt({ ch: g.key, index: at });
                  }}
                  onDragLeave={(e) => {
                    if (poolDrag && !e.currentTarget.contains(e.relatedTarget)) setDropAt((d) => (d?.ch === g.key ? null : d));
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (dragCh) {
                      const r = e.currentTarget.getBoundingClientRect();
                      if (dragCh !== g.key) moveChapter(dragCh, g.key, e.clientY > r.top + r.height / 2);
                      endChDrag();
                      return;
                    }
                    if (poolDrag) {
                      addFromPool([poolDrag], { ch: g.key, index: dropIndex(e, g) });
                      endPoolDrag();
                      return;
                    }
                    if (dragKey && !chItems.some((i) => i.key === dragKey)) moveToChapter(dragKey, g.key);
                    setDragKey(null);
                  }}
                >
                  <div className="chapter-head">
                    {chapters.length > 1 && (
                      <span
                        className="ch-handle" draggable title="גרירה – העברת הפרק כולו למקום אחר" aria-hidden
                        onDragStart={(e) => {
                          e.stopPropagation();
                          e.dataTransfer.effectAllowed = 'move';
                          e.dataTransfer.setData('application/x-trivia-chapter', g.key);
                          const head = e.currentTarget.closest('.chapter-head');
                          if (head) e.dataTransfer.setDragImage(head, 24, 18);
                          setDragCh(g.key);
                        }}
                        onDragEnd={endChDrag}
                      >⋮⋮</span>
                    )}
                    <button
                      type="button" className="icon-btn ch-toggle" aria-expanded={!isCol}
                      title={isCol ? 'פתיחת הפרק' : 'צמצום הפרק'} onClick={() => toggleCollapse(g.key)}
                    >{isCol ? '◂' : '▾'}</button>
                    <span className="chapter-num">פרק {g.index + 1}</span>
                    <input
                      type="text" className="chapter-title" value={g.title} placeholder="כותרת הפרק (לא חובה)"
                      onChange={(e) => setChapter(g.key, { title: e.target.value })}
                    />
                    {chapters.length > 1 && (
                      <span className="chapter-tools">
                        <button type="button" className="icon-btn" title="הזזת הפרק למעלה" disabled={g.index === 0} onClick={() => moveChapterBy(g.key, -1)}>▲</button>
                        <button type="button" className="icon-btn" title="הזזת הפרק למטה" disabled={g.index === chapters.length - 1} onClick={() => moveChapterBy(g.key, 1)}>▼</button>
                        <button type="button" className="icon-btn danger" title="מחיקת הפרק (השאלות עוברות לפרק הסמוך)" onClick={() => removeChapter(g.key)}>✕</button>
                      </span>
                    )}
                    {/* שורה שנייה: סוג הפרק והסטטוס – כדי שלכותרת יישאר מקום */}
                    <span className="ch-break" aria-hidden />
                    <div className="seg small chapter-mode" role="radiogroup" aria-label={`הדחות בפרק ${g.index + 1}`}>
                      <button type="button" role="radio" aria-checked={g.elim} className={g.elim ? 'on' : ''} onClick={() => setChapter(g.key, { elim: true, team: false })}
                        title="בכל שאלה יוצאים המדויקים פחות, עד שנשארים שחקני הבום האחרון בפרק">🎯 עם הדחות</button>
                      <button type="button" role="radio" aria-checked={!g.elim && !g.team} className={!g.elim && !g.team ? 'on' : ''} onClick={() => setChapter(g.key, { elim: false, team: false })}
                        title="כולם עונים על כל השאלות; לכל בום מוגרלים שחקנים לפי ההגדרה שלו. המנצח בפרק – לפי הניקוד בפרק">🎲 בלי הדחות</button>
                      {settings.teams && (
                        <button type="button" role="radio" aria-checked={g.team} className={g.team ? 'on' : ''} onClick={() => setChapter(g.key, { elim: false, team: true })}
                          title="מכאן משחקים בקבוצות: כל שאלה היא סבב אש נגד קרח (ממוצע הנקודות של כל קבוצה), בלי הדחות. לבום / לשדה המוקשים עולים נציגים מכל קבוצה">🔥❄ קבוצתי</button>
                      )}
                    </div>
                    {chItems.length > 0 && (
                      <span className={`chapter-status ${g.ok ? 'ok' : 'warn'}`}>
                        {g.team ? <>🔥❄ פרק קבוצתי · {chItems.length === 1 ? 'סבב אחד' : `${chItems.length} סבבים`}</>
                          : g.teamOnly ? <>🔥❄ פרק קבוצתי · {g.teams === 1 ? 'ניחוש אחד' : `${g.teams} ניחושים`}</>
                          : g.elim
                          ? <>{g.elimQs} שאלות הדחה{g.booms ? ` + ${g.booms === 1 ? 'בום' : `${g.booms} בומים`}` : ''}</>
                          : <>{g.questions} שאלות{g.booms ? ` · ${g.booms === 1 ? 'בום' : `${g.booms} בומים`} בהגרלה 🎲` : ''}</>}
                        {!g.teamOnly && g.teams > 0 && <> · 🔥❄ {g.teams}</>}
                        {' '}{g.ok ? '✓' : '⚠'}
                      </span>
                    )}
                  </div>
                  {isCol && (
                    <button
                      type="button" className={`chapter-collapsed ${dropHere != null ? 'drop-here' : ''}`}
                      title="פתיחת הפרק" onClick={() => toggleCollapse(g.key)}
                    >
                      {dropHere != null ? <b>שחררו כאן – השאלה תיכנס לסוף הפרק</b> : chItems.length ? (
                        <>
                          <FlowDots items={chItems} from={firstNo} />
                          {selItem?.ch === g.key && <span title="השאלה המסומנת בפרק הזה">📍</span>}
                        </>
                      ) : <span>אין שאלות</span>}
                    </button>
                  )}
                  <Fold className="chapter-body">{!isCol && <>
                  {/* עם / בלי הדחות מוסבר פעם אחת ב"איך עורכים?"; פרק קבוצתי שונה מהרגיל ולכן מוסבר במקום */}
                  {(g.team || g.teamOnly) && <p className="hint chapter-explain">
                    {g.team
                      ? <>כל שאלה היא סבב אש נגד קרח: ציון הקבוצה הוא ממוצע הנקודות של חבריה (מי שלא ענה = 0), והגבוה מנצח בסבב. אין הדחות.
                        כל מי שענה מקבל בטבלת הערב את ציון הקבוצה. לבום ולשדה המוקשים עולים נציגים מכל קבוצה.</>
                      : <>רק ניחושים קבוצתיים: אין הדחות ואין מנצח בפרק. בסוף הפרק מוצגת תוצאת הקבוצות.</>}
                  </p>}
                  {g.warnings.length > 0 && (
                    <ul className="chapter-warn">{g.warnings.map((w) => <li key={w}>{w}</li>)}</ul>
                  )}
                  <ol className="item-list">
                    {chItems.map((it, k) => {
                      counter += 1;
                      const isB = isBoomKind(qtype(it));
                      const isM = qtype(it) === 'mines';   // שדה מוקשים – סוג של בום
                      const isT = isTeamKind(qtype(it));   // ניחוש קבוצתי – לא שאלת הדחה ולא בום
                      const isOpen = isOpenKind(it.question?.type);   // שאלת מספר / מילה – בוחרים לה אופן
                      const decider = isB && isDecider(g, it);
                      const kindWord = isM ? 'שדה מוקשים' : isOpen ? `בום ${baseType(it.question?.type) === 'word' ? 'מילה' : 'מספר'}` : 'בום';
                      const role = isT
                        ? (k > g.lastBoom && g.lastBoom >= 0 && g.elim ? 'ניחוש קבוצתי · ⚠ אחרי הבום האחרון' : 'ניחוש קבוצתי · 🔥 אש נגד קרח ❄ · לא מדיח')
                        : isB
                        ? (decider ? (g.endsWithBoom ? `${kindWord} · מכריע את המנצח בפרק` : `${kindWord} · ⚠ יש אחריו שאלות – ראו אזהרה`) : g.elim ? `${kindWord} · דו־קרב בונוס (הפרק ממשיך)` : `${kindWord} · דו־קרב בין מוגרלים`)
                        : '';   // שאלה רגילה: המספר והסוג מספיקים
                      const fin = finOf(it.question_id);
                      const def = defOf(it.question_id);
                      const finOwn = boomFin[it.question_id] != null && fin !== def && fin !== 'all'; // שונה מברירת המחדל (של המשחק / של השאלה)
                      return (
                        <ItemRow
                          answers={pack}
                          key={it.key} it={it} n={counter} role={role}
                          dragging={dragKey === it.key} flash={flash === it.key}
                          drop={dropHere === k ? 'before' : dropHere === chItems.length && k === chItems.length - 1 ? 'after' : null}
                          selected={selItem?.key === it.key} onSelect={() => toggleSel(it.question_id)}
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
                          onSplit={k > 0 && !it.played ? () => splitAt(it.key) : null}
                          stop={stops.has(it.question_id)} auto={settings.autoplay}
                          onStop={() => toggleStop(it.question_id)}
                          onEdit={() => editQuestion(it.question)}
                          extra={(isOpen || isB) && (
                            <>
                              {isOpen && <ModePick it={it} teams={Boolean(settings.teams)} onChange={(m) => setMode(it.key, m)} />}
                              {isB && (
                                <label className="chapter-fin" title={decider ? `כמה שחקנים יגיעו ל${isM ? 'שדה המוקשים' : 'בום'}. ההדחות בשאלות הפרק מחושבות לפי המספר הזה` : g.team ? 'כמה שחקנים עולים מכל קבוצה' : 'כמה שחקנים משתתפים בדו־קרב'}>
                                  {isM ? '💣' : '💥'} {decider ? (isM ? 'לשדה עולים' : 'לבום מגיעים') : g.team ? 'מכל קבוצה עולים' : 'בדו־קרב'}
                                  {fin === 'all' ? <b>כל השחקנים</b> : (
                                    <input
                                      type="number" min="1" max={finMaxOf(it.question)} value={boomFin[it.question_id] ?? def}
                                      onChange={(e) => setBoomFin((m) => ({ ...m, [it.question_id]: e.target.value === '' ? '' : Number(e.target.value) }))}
                                    />
                                  )}
                                  {fin === 'all' ? '' : 'שחקנים'}
                                  {isM && (
                                    <span className="seg small" role="radiogroup" aria-label="מי משחק בשדה המוקשים" style={{ marginInlineStart: 6 }}>
                                      <button type="button" role="radio" aria-checked={fin !== 'all'} className={fin !== 'all' ? 'on' : ''}
                                        title="רק מספר השחקנים שנקבע (נציגים / מוגרלים)"
                                        onClick={(e) => { e.preventDefault(); setBoomFin((m) => { const n = { ...m }; delete n[it.question_id]; return n; }); }}>🎯 נציגים</button>
                                      <button type="button" role="radio" aria-checked={fin === 'all'} className={fin === 'all' ? 'on' : ''}
                                        title="כל השחקנים משחקים בתורות – מתאים למשחק קטן"
                                        onClick={(e) => { e.preventDefault(); setBoomFin((m) => ({ ...m, [it.question_id]: 'all' })); }}>👥 כולם</button>
                                    </span>
                                  )}
                                  {finOwn && (
                                    <button
                                      type="button" className="fin-reset" title={`חזרה לברירת המחדל ${isM ? 'של השאלה' : 'של המשחק'} (${def})`}
                                      onClick={(e) => { e.preventDefault(); setBoomFin((m) => { const n = { ...m }; delete n[it.question_id]; return n; }); }}
                                    >↺ {def}</button>
                                  )}
                                </label>
                              )}
                            </>
                          )}
                        >
                          {isB && !decider && fin !== 'all' && (
                            <div className="boom-settings">
                              <BoomPick
                                d={boomDraw[it.question_id]} n={fin} noList={pack} players={allPlayers} mid={g.elim} perTeam={g.team}
                                onChange={(next) => setBoomDraw((m) => ({ ...m, [it.question_id]: next }))}
                              />
                            </div>
                          )}
                        </ItemRow>
                      );
                    })}
                    {!chItems.length && (
                      <li className={`empty-li ${dropHere != null ? 'drop-here' : ''}`}>
                        {dropHere != null ? 'שחררו כאן – השאלה תיכנס לפרק הזה' : 'עוד אין שאלות – גררו לכאן שאלה מהמאגר, הוסיפו ב-＋ (נכנסות לפרק האחרון), או לחצו "בניית פרק אוטומטית"'}
                      </li>
                    )}
                  </ol>
                  </>}</Fold>
                </div>
              );
            })}
            <button type="button" className="btn btn-outline btn-sm add-chapter" onClick={addChapter}>＋ פרק חדש</button>
          </section>

          {(dirty || isNew) && (
            <div className="editor-savebar">
              <span>{isNew ? 'המשחק עוד לא נשמר' : 'יש שינויים שלא נשמרו'}</span>
              <button type="button" className="btn btn-primary" disabled={busy} onClick={save}>{busy ? 'שומר…' : 'שמירה'}</button>
            </div>
          )}
        </div>

        <aside className={`card pool-card ${sheet ? 'is-open' : ''}`} aria-label="הוספת שאלות">
          <div className="pool-head">
            <h2>הוספת שאלות</h2>
            <button
              type="button" className="btn btn-primary btn-sm" onClick={() => setFormQ({})}
              title={pack ? 'השאלה תיכנס למשחק המוכן' : 'השאלה תיכנס למשחק ותישמר גם ב"שאלות שלי"'}
            >+ שאלה חדשה</button>
            <button type="button" className="icon-btn pool-close" onClick={() => setSheet(false)} aria-label="סגירה">✕</button>
          </div>
          {(selItem || chapters.length > 1) && (
            <div className="pool-target">
              מוסיפים
              <FilterMenu text={selItem ? `אחרי שאלה ${selNo}` : `לפרק ${chapters.indexOf(targetCh) + 1}`} label="לאן נכנסות שאלות שמוסיפים">
                {(close) => (
                  <>
                    {selItem && <MenuRow on onClick={() => close()}>אחרי שאלה {selNo}</MenuRow>}
                    {chapters.map((c, i) => <MenuRow key={c.key} on={!selItem && c.key === targetCh.key} onClick={() => { setSelQid(null); setTarget(c.key); close(); }}>לפרק {i + 1}{c.title ? ` · ${c.title}` : ''}</MenuRow>)}
                  </>
                )}
              </FilterMenu>
            </div>
          )}
          <div className="seg small pool-src" role="group" aria-label="מאיפה השאלות">
            {[['mine', 'השאלות שלי'], ['ready', 'שאלות מוכנות']].map(([v, l]) => (
              <button key={v} type="button" className={poolSrc === v ? 'on' : ''} aria-pressed={poolSrc === v} onClick={() => pickSrc(v)}>{l}</button>
            ))}
          </div>
          <FilterBar plain placeholder={onReady ? 'חיפוש בכל השאלות המוכנות' : 'חיפוש שאלה'} value={poolSearch} onChange={(v) => { setPoolSearch(v); if (v.trim()) setIdeaPack(null); }} found={available.length} on={Boolean(poolType) || !isAll(poolCat)} onClear={() => { setPoolType(''); setPoolCat(ALL); }}>
            <FilterPick name="סוג שאלה" all="כל הסוגים" value={poolType} onChange={setPoolType} options={GAME_TYPES.map((t) => ({ value: t, label: QTYPES[t].label, icon: QTYPES[t].icon }))} />
            {cats.length > 0 && !onReady && <MultiSelect options={cats} value={poolCat} onChange={setPoolCat} all="כל הקטגוריות" many="קטגוריות" />}
          </FilterBar>
          {onReady && ideaPack && (
            <div className="pool-topic">
              <button type="button" className="link-btn" onClick={() => setIdeaPack(null)}>כל הנושאים ‹</button>
              <b>{ideas?.packs.find((p) => p.id === ideaPack)?.title}</b>
            </div>
          )}
          <ul ref={poolRef} className={`pool-list ${topics ? 'is-topics' : ''}`}>
            {topics && ideas?.packs.map((p) => {
              const n = ideas.items.filter((q) => q.pack_id === p.id && !isIn(q)).length;
              return (
                <li key={p.id}>
                  <button type="button" onClick={() => setIdeaPack(p.id)}><span>{p.title}</span><small>{n || 'הכול במשחק'}</small></button>
                </li>
              );
            })}
            {!topics && available.map((q) => {
              const t = baseType(q.type);
              const hot = t === 'choice' ? hottestFirst(q.options)[0] : null;
              const hint = answerHint(q);
              const dup = dupOf(q);
              return (
                <li
                  key={q.id} id={`pool-${q.id}`}
                  className={`${isBoomKind(t) ? 'pool-boom' : ''} ${isTeamKind(t) ? 'pool-team' : ''} ${poolDrag?.id === q.id ? 'dragging' : ''} ${flash === `p${q.id}` ? 'flash' : ''} ${dup ? 'pool-dup' : ''}`}
                  draggable title="גררו למקום הרצוי במשחק"
                  onDragStart={(e) => {
                    // סוג נתונים פרטי – כדי ששחרור על שדה טקסט לא יכתוב לתוכו
                    e.dataTransfer.effectAllowed = 'copy';
                    e.dataTransfer.setData('application/x-trivia-question', String(q.id));
                    setPoolDrag(q);
                  }}
                  onDragEnd={endPoolDrag}
                >
                  <button
                    type="button" className="pool-add" aria-disabled={adding.has(q.id)} onClick={() => addFromPool([q])}
                    title={selItem ? `הוספה למשחק אחרי שאלה ${selNo}` : `הוספה לפרק ${chapters.indexOf(targetCh) + 1}`} aria-label={`הוספה למשחק: ${q.text}`}
                  >+</button>
                  <div className="pool-body">
                    {onReady
                      ? <button type="button" className="pool-text pool-peek" aria-expanded={peek === q.id} title="לחיצה מציגה את התשובות" onClick={() => setPeek(peek === q.id ? null : q.id)}>{q.text}</button>
                      : <div className="pool-text is-editable" title="לחיצה לעריכה" onClick={() => editQuestion(q)}>{q.text}</div>}
                    {onReady && <Fold>{peek === q.id && <OptionChips question={q} />}</Fold>}
                    <div className="pool-meta">
                      <TypeBadge type={t} />
                      <EditMark q={q} short />
                      {q.category && !ideaPack && <span className="badge badge-cat">{q.category}</span>}
                      {pack && q.pack_title && <span className="badge">{q.pack_title}</span>}
                      {hot && peek !== q.id && <HeatChip percent={hot.percent ?? 0} text={hot.text} showName={false} />}
                      {hint && <span className="badge">{hint}</span>}
                    </div>
                    {dup && (
                      <button
                        type="button" className={`dup-note ${dup.diff.length ? 'similar' : 'same'}`} onClick={() => revealItem(dup.it)}
                        title={`${dup.diff.length ? `באותו נוסח כמו שאלה ${dup.no} במשחק, עם הבדלים` : `שאלה זהה כבר במשחק (שאלה ${dup.no})`} – לחיצה מראה אותה`}
                      >
                        {dup.diff.length
                          ? <>≈ באותו נוסח כמו <b>שאלה {dup.no}</b> במשחק · שונה: {dup.diff.join(', ')}</>
                          : <>⚠ כבר במשחק – זהה ל<b>שאלה {dup.no}</b></>}
                      </button>
                    )}
                  </div>
                  {!onReady && (!pack || q.pack_id === Number(id)) && <button type="button" className="icon-btn pool-edit" onClick={() => editQuestion(q)} title="עריכת השאלה">✎</button>}
                </li>
              );
            })}
            {!topics && !available.length && <li className="empty-li"><PoolEmpty onReady={onReady} loading={onReady ? !ideas : !poolReady} any={source.length > 0} free={free.length > 0} searching={Boolean(s)} pack={pack} onOther={() => pickSrc(poolSrc === 'ready' ? 'mine' : 'ready')} /></li>}
            {topics && ideas && !ideas.packs.length && <li className="empty-li">עוד אין כאן שאלות מוכנות</li>}
            {topics && !ideas && <li className="empty-li"><Loading /></li>}
          </ul>
          {!topics && available.length > 1 && (!onReady || ideaPack) && (
            <button type="button" className="btn btn-ghost btn-sm" disabled={adding.size > 0} onClick={() => addFromPool(available)}>
              {onReady ? `הוספת כל ${available.length} השאלות` : `הוספת כל המוצגות (${available.length})`}
            </button>
          )}
          <button type="button" className="btn btn-primary pool-done" onClick={() => setSheet(false)}>סיום</button>
        </aside>
      </div>

      <div className="editor-bar">
        <button type="button" className="btn btn-primary" onClick={() => setSheet(true)}>+ הוספת שאלות</button>
        <button type="button" className="btn btn-outline" disabled={busy || (!dirty && !isNew)} onClick={save}>{busy ? 'שומר…' : dirty || isNew ? 'שמירה' : 'נשמר ✓'}</button>
      </div>

      {/* שאלה חדשה: נשמרת במאגר הכללי. אם יש שאלה מסומנת במשחק – נכנסת מיד אחריה; אחרת לסוף הפרק האחרון.
          עריכה: נשמרת מיד במאגר, ומתעדכנת גם ברשימת המשחק (בלי לשנות את המשחק עצמו) */}
      <QuestionForm
        question={formQ} categories={cats} types={GAME_TYPES} canFlag={pack}
        {...(pack ? { endpoint: `${packUrl}/questions`, allowDraft: false } : { createAt: isNew ? '' : `/api/questions?game=${id}` })}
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
          if (pack) {
            if (addHere([q])) toast('השאלה נוספה למשחק – לא לשכוח "שמירה"');
            return;
          }
          if (!selItem) {
            if (addHere([q])) toast('השאלה נוספה למשחק ונשמרה גם ב"שאלות שלי"');
            return;
          }
          if (addHere([q])) toast(`השאלה נוספה למשחק אחרי שאלה ${selNo}, ונשמרה גם ב"שאלות שלי"`);
        }}
      />
    </div>
  );
}

// הרשימה שבצד ריקה – כל מצב והטקסט שלו: אין שאלות בכלל, הכול כבר במשחק, או שהסינון לא מצא
function PoolEmpty({ onReady, loading, any, free, searching, pack, onOther }) {
  if (loading) return <Loading />;
  const other = !pack && <button type="button" className="btn btn-outline btn-sm" onClick={onOther}>{onReady ? 'לשאלות שלי' : searching && free ? 'חיפוש בשאלות המוכנות' : 'לשאלות המוכנות'}</button>;
  if (any && !free) {
    return onReady
      ? <><b>כל השאלות בנושא הזה כבר במשחק</b></>
      : <><b>כל השאלות שלכם כבר במשחק</b><span>אפשר להוסיף עוד בלחיצה על "שאלה חדשה"{pack ? '' : ', או לבחור מהשאלות המוכנות'}</span>{other}</>;
  }
  if (any) return <><b>לא נמצאו שאלות</b><span>אפשר לנסות מילה אחרת או לנקות את הסינון</span>{!onReady && other}</>;
  return onReady ? 'עוד אין כאן שאלות מוכנות' : <><b>עוד אין לכם שאלות</b><span>כתבו שאלה בלחיצה על "שאלה חדשה"{pack ? '' : ', או בחרו מהשאלות המוכנות'}</span>{other}</>;
}

// בחירת אופן ההגעה לבום: הדחות (רגיל) או הגרלה – מכולם / מהמובילים / מרשימת שמות
// mid=true: דו־קרב באמצע פרק עם הדחות – ברירת המחדל: המובילים בפרק. אחרת (פרק בלי הדחות) – תמיד הגרלה, ברירת המחדל: מכולם
// perTeam – בפרק קבוצתי: ההגרלה נעשית בכל קבוצה בנפרד (n מכל קבוצה)
function BoomPick({ noList = false, d, n, players, onChange, mid = false, perTeam = false }) {
  const from = d?.from && (mid || d.from !== 'elim') ? d.from : mid ? 'elim' : 'all';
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
  const among = mid ? ' (מבין מי שעדיין במשחק)' : '';
  const explain = from === 'elim'
    ? `בפתיחת הבום משתתפים ${n} השחקנים שצברו הכי הרבה נקודות בפרק עד עכשיו.`
    : from === 'all' ? `בפתיחת הבום המערכת מגרילה ${n} מכל השחקנים${among}.`
    : from === 'top' ? `בפתיחת הבום המערכת מגרילה ${n} מבין ${top} המובילים בטבלת הערב${among}.`
    : from === 'chapter_top' ? `בפתיחת הבום המערכת מגרילה ${n} מבין ${top} שצברו הכי הרבה נקודות בפרק הזה${among}.`
    : `בפתיחת הבום המערכת מגרילה ${n} מבין ${ids.size} השחקנים שסימנתם${among} (מי שלא הצטרף למשחק – לא ייכלל).`;
  const after = perTeam
    ? ` ההגרלה נעשית בכל קבוצה בנפרד – ${n} מהאש ו-${n} מהקרח ("המובילים" – המובילים בקבוצה). הזוכה מקבל בונוס אישי, והסבב נזקף לקבוצה שלו.`
    : ' הזוכה מקבל את בונוס הבום, וכל השאר ממשיכים לשחק.';
  return (
    <div className="boom-pick">
      <label>
        <span>👥 איך נבחרים שחקני הבום? </span>
        <select value={from} onChange={(e) => set({ from: e.target.value })}>
          {DRAW_OPTIONS.filter((o) => (mid || !o.midOnly) && !(noList && o.k === 'list')).map((o) => <option key={o.k} value={o.k}>{o.label}</option>)}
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
        <SearchField className="is-short" placeholder="חיפוש שם…" value={q} onChange={setQ} found={players.filter((p) => (p.name || '').includes(q.trim())).length} />
      )}
      <p className="hint">{explain}{after}</p>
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

// אופן של שאלת מספר / מילה במשחק: 💥 בום (סיום פרק) / 👤 ניחוש אישי / 🔥 ניחוש קבוצתי.
// קבוצתי – רק במשחק עם קבוצות; בום על שאלת מספר – רק כשהתשובה מספר שלם (חייבים לפגוע בה בדיוק)
function ModePick({ it, teams, onChange }) {
  const q = it.question || {};
  const cur = modeOf(q.type, it.mode);
  const canBoom = boomReady(q);
  const whyOff = (m) => {
    if (it.played) return 'השאלה שוחקה – האופן נעול';
    if (m === 'team' && !teams) return 'ניחוש קבוצתי זמין רק במשחק עם קבוצות – הדליקו "משחק עם קבוצות (אש נגד קרח)" בהגדרות המשחק';
    if (m === 'boom' && !canBoom) return 'בום על שאלת מספר – התשובה חייבת להיות מספר שלם (0 עד 999,999,999). ערכו את התשובה כדי לאפשר';
    return '';
  };
  return (
    <>
      <FilterMenu className="item-mode" text={<>{MODES[cur]?.icon} {MODES[cur]?.short || 'בחירת אופן'}</>} label={`איך משחקים את השאלה: ${MODES[cur]?.label || 'לא נבחר'}`} disabled={it.played} listLabel="איך משחקים את השאלה">
        {(close) => (
          <>
            {MODE_ORDER.map((m) => {
              const why = whyOff(m);
              return (
                <MenuRow key={m} on={cur === m} icon={MODES[m].icon} disabled={Boolean(why) && cur !== m} onClick={() => { if (cur !== m) onChange(m); close(); }}>
                  {MODES[m].short}{why && cur !== m && <small className="mode-why">{m === 'team' ? 'רק במשחק עם קבוצות' : 'רק כשהתשובה מספר שלם'}</small>}
                </MenuRow>
              );
            })}
            {cur && <a className="mode-demo" href={teamDemoUrl(q).replace('/screen/demo-fireice#', `/screen/demo-modes?mode=${cur}#`)} target="_blank" rel="noopener noreferrer">▶ איך זה נראה על המסך</a>}
          </>
        )}
      </FilterMenu>
      {cur === 'boom' && !canBoom && <small className="field-error" role="alert">⚠ בום על שאלת מספר – התשובה חייבת להיות מספר שלם (0 עד 999,999,999)</small>}
    </>
  );
}

// drop: 'before' / 'after' – קו שמראה איפה תיכנס שאלה שנגררת מהמאגר.
// selected: השאלה המסומנת – לחיצה על השורה (לא על הטקסט או הכפתורים) מסמנת / מבטלת
function ItemRow({ answers = false, it, n, role, dragging, flash, drop, selected, onSelect, onDragStart, onDragEnd, onDragOver, onUp, onDown, onRemove, onSplit, stop, auto, onStop, onEdit, extra, children }) {
  const q = it.question || {};
  const t = qtype(it);   // הסוג בפועל – שאלת מספר / מילה באופן בום נראית כמו בום
  const locked = it.played;
  // answers – במשחק מוכן: התשובה הנכונה ליד השאלה, כדי לעבור ולאשר בלי לפתוח כל אחת
  const hint = answerHint(q) || (answers && q.options?.length ? `✓ ${q.options.map((o, i) => (o.percent > 0 ? optLabel(o, i) : '')).filter(Boolean).join(' · ')}` : '');
  const selTitle = selected ? 'ביטול הסימון' : 'סימון – שאלות שמוסיפים מהמאגר ייכנסו אחרי השאלה הזו';
  return (
    <li
      id={`item-${it.key}`}
      className={`item type-${t} ${isTeamKind(t) ? 'is-team' : ''} ${locked ? 'locked' : ''} ${dragging ? 'dragging' : ''} ${flash ? 'flash' : ''} ${stop ? 'has-stop' : ''} ${selected ? 'selected' : ''} ${drop ? `drop-${drop}` : ''}`}
      draggable={!locked}
      onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', it.key); onDragStart(); }}
      onDragEnd={onDragEnd}
      onDragOver={locked ? undefined : onDragOver}
    >
      <div
        className="item-top" title={selTitle}
        onClick={(e) => { if (!e.target.closest('button, input, select, a, label, .cat-multi-pop, .is-editable')) onSelect(); }}
      >
        <span className="drag-handle" aria-hidden>{locked ? '🔒' : '⋮⋮'}</span>
        <button type="button" className="opt-num sel-btn" aria-pressed={selected} title={selTitle} onClick={onSelect}>{n}</button>
        <div className="item-text">
          <div className="pick-text is-editable" title="לחיצה לעריכת השאלה" onClick={onEdit}>{q.text || `שאלה ${it.question_id}`}</div>
          <div className="item-meta">
            <TypeBadge type={baseType(q.type)} />
            {role && <span className={`role-label ${isBoomKind(t) ? 'boom' : ''} ${isTeamKind(t) ? 'team' : ''}`}>{role}</span>}
            <EditMark q={q} />
            {hint && <small className="sub-note">{hint}</small>}
            {extra}
            {locked && <small className="sub-note">שוחקה – נעולה</small>}
            {stop && <span className="stop-label">✋ עצירה לפני השאלה</span>}
            {selected && <span className="sel-label">📍 מסומנת – שאלות חדשות ייכנסו אחריה</span>}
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
            <button type="button" className="icon-btn" style={onSplit ? undefined : { visibility: 'hidden' }} title="פרק חדש מהשאלה הזו (פיצול הפרק)" onClick={onSplit || undefined}>✂</button>
            <button type="button" className="icon-btn" title="למעלה" onClick={onUp}>▲</button>
            <button type="button" className="icon-btn" title="למטה" onClick={onDown}>▼</button>
            <button type="button" className="icon-btn danger" title="הסרה מהמשחק" onClick={onRemove}>✕</button>
          </span>
        )}
      </div>
      {children}
    </li>
  );
}
