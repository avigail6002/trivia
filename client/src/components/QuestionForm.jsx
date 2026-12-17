import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import {
  BANDS, bandOf, bandOfAcc, QTYPES, TYPE_ORDER, TYPE_GROUPS, SCALES, typeOf,
  numberAccuracy, pointsFor, fmt, fmtNum, isPrime, MINES, MINES_TURNS, minesDemoUrl,
  TEAM, TEAM_Q, TEAM_WORD_COLOR, isTeamKind, teamBandWord, teamNumberHeat, teamDemoUrl,
  teamWordProblem, teamCodeProblem, teamPreviewTiles, cleanWord, cleanDecoys, cleanCode, baseLetter, isLatinWord,
} from '../admin/heat.js';
import Modal from './Modal.jsx';
import { HeatChip } from './HeatChip.jsx';
import { useToast } from './Toast.jsx';
import { removeDraft, saveDraft } from './drafts.js';

const PRESETS = [100, 70, 40, 10, 0];
const DEFAULT_PERCENTS = [0, 0, 0, 0];   // שאלה חדשה מתחילה נקייה – כל התשובות 0%
const BOOM_MAX = 999999999;
const MEDIA_MODES = [
  { k: 'before', icon: '⏮', label: 'לפני השאלה', desc: 'שלב בפני עצמו: המדיה מוצגת על כל המסך, ובלחיצה הבאה נפתחת השאלה' },
  { k: 'with', icon: '🖼', label: 'יחד עם השאלה', desc: 'המדיה מוצגת על המסך לצד נוסח השאלה בזמן המענה' },
  { k: 'after', icon: '⏭', label: 'אחרי השאלה', desc: 'שלב בפני עצמו אחרי החשיפה – למשל תמונה מהנופש כחלק מהחוויה' },
];
const MEDIA_KIND_NAME = { image: 'תמונה', video: 'וידאו', audio: 'אודיו' };
const MEDIA_SECS = [0, 5, 10, 15, 30];
const MIN_OPTS = 2;
const MAX_OPTS = 4;

const blankOptions = () => DEFAULT_PERCENTS.map((percent) => ({ text: '', percent }));

const EMPTY = {
  text: '', type: 'choice', category: '', difficulty: 2, time_limit_sec: 15, options: [],
  answer_value: '', unit: '', scale: 'percent', tolerance: '', ask_option: 1,
  target: '', target_random: true, target_prime: false, media: [],
  show_sec: '', options_sec: '',
  // שדה מוקשים: מאגר התשובות [{text, ok, why}], הנקודות לחלוקה, מספר המתמודדים וסדר התורות
  cells: [], pool: MINES.POOL, players: MINES.PLAYERS, turn_mode: 'order',
  // שאלות קבוצתיות: טווח לרמז (מספר), המילה והמסיחים (מילה), העלמת אות, נקודות לקבוצה ובונוס פגיעה
  range_min: '', range_max: '', word: '', decoys: '', code: '', burn_sec: TEAM_Q.BURN, team_points: TEAM_Q.POINTS, hit_bonus: TEAM_Q.BONUS,
};
// זמן ברירת המחדל לכל סוג: בשדה מוקשים – לכל תור; בשאלה קבוצתית – אורך הסבב
const DEF_TIME = { mines: MINES.TURN_SEC, team_number: TEAM_Q.SEC, team_word: TEAM_Q.SEC };
const defTime = (t) => DEF_TIME[t] ?? EMPTY.time_limit_sec;
// מה הזמן אומר בכל סוג: זמן מענה (רגילות), זמן לכל תור (מוקשים), אורך הסבב (קבוצתיות). בבום הוא לא בשימוש
const timeKind = (t) => (t === 'mines' ? 'turn' : isTeamKind(t) ? 'round' : t === 'boom' ? 'none' : 'answer');

const PLACEHOLDER = {
  choice: 'למשל: כמה ספרים יש בתנ״ך?',
  number: 'למשל: כמה תושבים יש בירושלים? (במאות אלפים)',
  poll: 'למשל: מה המאכל הכי טעים בשבת?',
  boom: 'למשל: המערכת בחרה מספר ראשוני בן ארבע ספרות – מצאו אותו!',
  mines: 'למשל: מי מהם מבני יעקב אבינו?',
  team_number: 'למשל: כמה שנים חי מתושלח?',
  team_word: 'למשל: נשארת לוחשת אחרי שהאש כבתה',
};

// ---------- שדה מוקשים: מאגר תשובות (נכונות + מוקשים) ----------
// שאלה חדשה מתחילה עם שורות ריקות: 9 נכונות ו-4 מוקשים. שורות שנשארו ריקות לא נשמרות
let cellSeq = 0;
const cell = (ok, text = '', why = '') => ({ text, ok, why, key: ++cellSeq });
const blankCells = () => [...Array.from({ length: 9 }, () => cell(true)), ...Array.from({ length: 4 }, () => cell(false))];
const toCells = (opts) => {
  const list = (opts || []).map((c) => cell(c.ok !== undefined ? Boolean(c.ok) : true, c.text ?? '', c.why ?? ''));
  return list.length ? list : blankCells();
};
const filledCells = (cells = []) => cells.filter((c) => String(c.text || '').trim());

let keySeq = 0;
const withKeys = (opts) => opts.map((o) => ({ ...o, key: ++keySeq }));

function clampPct(v) {
  if (v === '' || v === null || v === undefined) return '';
  const n = Math.round(Number(v));
  if (Number.isNaN(n)) return 0;
  return Math.max(0, Math.min(100, n));
}
const isNum = (v) => v !== '' && v !== null && v !== undefined && !Number.isNaN(Number(v));
const isBlank = (v) => v === '' || v === null || v === undefined;

// ---------- שגיאות שמירה ליד השדה ----------
// at – איפה בטופס מוצגת ההודעה (לרוב ה-id של השדה), id – השדה שמסומן באדום ומקבל את הסמן (null = אף שדה מסוים)
const bad = (at, msg, id = at, extra = {}) => ({ at, msg, id, ...extra });
// aria-invalid לשדה – מסמן אותו באדום (ב-CSS)
const invalid = (err, id) => (err?.id === id ? true : undefined);
// ההודעה עצמה. data-save-err – אליה גוללים אחרי ניסיון שמירה. key=seq – האנימציה חוזרת בכל ניסיון
function SaveError({ err, at, when = true }) {
  if (!err || err.at !== at || !when) return null;
  return <p key={err.seq} className="q-err" role="alert" data-save-err>⚠ {err.msg}</p>;
}

// חלון הוספה ועריכה. question: null = סגור, {} = שאלה חדשה, אובייקט עם id = עריכה
// endpoint: כתובת השמירה (ברירת מחדל – המאגר האישי; רשימות רעיונות משתמשות בכתובת אחרת). allowDraft: כפתור "שמירה כטיוטה"
// types: הסוגים שאפשר לבחור (ברירת מחדל – ארבעת הסוגים הראשונים). במאגר השאלות, בעורך המשחק וברשימות הרעיונות – כל הסוגים (BANK_TYPES / GAME_TYPES)
export default function QuestionForm({ question, categories, onClose, onSaved, endpoint = '/api/questions', allowDraft = true, types = TYPE_ORDER }) {
  const [form, setForm] = useState(EMPTY);
  // שגיאת שמירה: { msg, at, id, seq } – at: איפה בטופס מוצגת ההודעה, id: השדה שמסומן ומקבל את הסמן,
  // seq: מתחלף בכל ניסיון שמירה (גלילה אל ההודעה). בלי at (למשל שגיאה מהשרת) – ההודעה בראש הטופס
  const [error, setError] = useState(null);
  const errSeq = useRef(0);
  const [busy, setBusy] = useState(false);
  const focusKey = useRef(null);
  const draftId = useRef(null);      // הטיוטה שממנה נפתח הטופס (אם נפתח מטיוטה)
  const [openSeq, setOpenSeq] = useState(0);
  const [timing, setTiming] = useState(null); // ברירות המחדל של המערכת (ל-placeholder)
  useEffect(() => {
    if (question) api('/api/questions/timing').then(setTiming).catch(() => {});
  }, [question]);
  const toast = useToast();
  const isEdit = Boolean(question?.id);

  useEffect(() => {
    if (!question) return;
    setOpenSeq((n) => n + 1);
    // המשך עבודה על טיוטה שמורה
    if (question._draft) {
      const d = question._draft;
      draftId.current = d.did;
      setForm({ ...EMPTY, ...d.form, options: withKeys(d.form?.options || []), media: toMediaList(d.form?.media), cells: toCells(d.form?.cells) });
      setError(null);
      return;
    }
    draftId.current = null;
    const type = typeOf(question.type);
    const opts = question.options?.length && type !== 'mines' && !isTeamKind(type)
      ? question.options.slice(0, MAX_OPTS).map((o) => ({ text: o.text ?? '', percent: o.percent ?? 0 }))
      : blankOptions();
    setForm({
      ...EMPTY,
      ...question,
      type,
      category: question.category || '',
      options: withKeys(opts),
      answer_value: question.answer_value ?? '',
      unit: question.unit || '',
      scale: question.scale || 'percent',
      tolerance: question.tolerance ?? '',
      ask_option: question.ask_option || 1,
      target: question.target ?? '',
      target_random: question.id ? question.target == null : true,
      target_prime: Boolean(question.target_prime),
      show_sec: question.show_sec ?? '',
      options_sec: question.options_sec ?? '',
      media: toMediaList(question.media),
      cells: type === 'mines' ? toCells(question.options) : blankCells(),
      pool: question.pool ?? MINES.POOL,
      players: question.players ?? MINES.PLAYERS,
      turn_mode: question.turn_mode === 'random' ? 'random' : 'order',
      time_limit_sec: question.time_limit_sec ?? defTime(type),
      range_min: question.range_min ?? '',
      range_max: question.range_max ?? '',
      word: question.word || '',
      decoys: question.decoys || '',
      code: question.code || '',
      burn_sec: question.burn_sec ?? TEAM_Q.BURN,
      team_points: question.team_points ?? TEAM_Q.POINTS,
      hit_bonus: question.hit_bonus ?? TEAM_Q.BONUS,
    });
    setError(null);
  }, [question]);

  const { type } = form;
  const hasOptions = type === 'choice' || type === 'poll';
  const isChoice = type === 'choice';
  const isPoll = type === 'poll';
  const isTeam = isTeamKind(type);
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const setOpt = (i, patch) => setForm((f) => ({
    ...f, options: f.options.map((o, j) => (j === i ? { ...o, ...patch } : o)),
  }));

  const addOption = () => setForm((f) => {
    if (f.options.length >= MAX_OPTS) return f;
    const [o] = withKeys([{ text: '', percent: 0 }]);
    focusKey.current = o.key;
    return { ...f, options: [...f.options, o] };
  });
  const removeOption = (i) => setForm((f) => {
    if (f.options.length <= MIN_OPTS) return f;
    const ask = Number(f.ask_option);
    return {
      ...f,
      options: f.options.filter((_, j) => j !== i),
      ask_option: ask === i + 1 ? 1 : ask > i + 1 ? ask - 1 : ask,
    };
  });
  const sortHot = () => setForm((f) => ({
    ...f, options: [...f.options].sort((a, b) => (Number(b.percent) || 0) - (Number(a.percent) || 0)),
  }));
  const moveOpt = (i, d) => setForm((f) => {
    const j = i + d;
    if (j < 0 || j >= f.options.length) return f;
    const list = [...f.options];
    [list[i], list[j]] = [list[j], list[i]];
    const ask = Number(f.ask_option);
    const nextAsk = ask === i + 1 ? j + 1 : ask === j + 1 ? i + 1 : ask;
    return { ...f, options: list, ask_option: nextAsk };
  });

  // הבעיה הראשונה בטופס, או null אם הכול תקין. ההודעה מוצגת ליד השדה – ראו bad()
  const validate = () => {
    if (!form.text.trim()) return bad('f_text', type === 'boom' ? 'יש לכתוב את סיפור המסגרת של שאלת הבום' : type === 'team_word' ? 'יש לכתוב את הרמז' : 'יש לכתוב את נוסח השאלה');
    if (hasOptions) {
      const empty = form.options.findIndex((o) => !o.text.trim());
      if (empty >= 0) return bad('options', 'התשובה ריקה – מלאו אותה או הסירו אותה (✕)', `f_opt${empty}`, { idx: empty });
      if (form.options.length < MIN_OPTS) return bad('options', 'צריך לפחות שתי תשובות', null);
      if (form.options.length > MAX_OPTS) return bad('options', 'אפשר עד ארבע תשובות', null);
    }
    if (isChoice) {
      const noPct = form.options.findIndex((o) => !isNum(o.percent));
      if (noPct >= 0) return bad('options', 'יש לקבוע אחוז לתשובה הזו', `f_pct${noPct}`, { idx: noPct });
      const outPct = form.options.findIndex((o) => Number(o.percent) < 0 || Number(o.percent) > 100);
      if (outPct >= 0) return bad('options', 'האחוז חייב להיות בין 0 ל-100', `f_pct${outPct}`, { idx: outPct });
      if (!form.options.some((o) => Number(o.percent) > 0)) return bad('options', 'לפחות תשובה אחת צריכה להיות חמה (מעל 0%)', null);
    }
    if (isPoll) {
      const a = Number(form.ask_option);
      if (!(a >= 1 && a <= form.options.length)) return bad('options', 'יש לסמן ★ על איזו תשובה שואלים בשלב ההערכה', null);
    }
    if (type === 'number') {
      if (!isNum(form.answer_value)) return bad('f_ans', 'יש להזין את התשובה הנכונה (מספר)');
      if (!Number.isInteger(Number(form.answer_value)) || Number(form.answer_value) < 0) {
        return bad('f_ans', 'בטלפון מקישים מספרים שלמים בלבד – התשובה צריכה להיות מספר שלם וחיובי (השתמשו ביחידה, למשל "במיליונים")');
      }
      if (form.tolerance !== '' && !(Number(form.tolerance) > 0)) return bad('f_tol', 'גבול הטעות חייב להיות מספר חיובי');
      if (form.scale === 'log' && form.tolerance !== '' && !(Number(form.tolerance) > 1)) return bad('f_tol', 'בסולם יחסי K חייב להיות גדול מ-1');
      if (form.scale === 'log' && Number(form.answer_value) <= 0) return bad('f_ans', 'בסולם יחסי התשובה חייבת להיות גדולה מ-0');
      const needsRange = form.scale === 'linear' || (form.scale === 'percent' && Number(form.answer_value) === 0);
      if (needsRange && !(Number(form.tolerance) > 0)) {
        return bad('f_tol', form.scale === 'linear' ? 'בסולם ליניארי חובה לקבוע טווח' : 'כשהתשובה היא 0 משתמשים בטווח ליניארי – יש לקבוע אותו');
      }
    }
    if (type === 'boom' && !form.target_random) {
      const t = Number(form.target);
      if (form.target === '' || !Number.isInteger(t) || t < 0 || t > BOOM_MAX) return bad('f_target', 'המספר הסודי חייב להיות מספר שלם חיובי (עד 9 ספרות)');
    }
    if (type === 'mines') {
      const m = minesIssue(form.cells);
      if (m) return bad('cells', m.msg, null, { list: m.list });
      const p = Number(form.pool);
      if (!Number.isInteger(p) || p < 1 || p > MINES.POOL_MAX) return bad('f_pool', `הנקודות לחלוקה – מספר שלם בין 1 ל-${MINES.POOL_MAX}`);
      const n = Number(form.players);
      if (!Number.isInteger(n) || n < MINES.MIN_PLAYERS || n > MINES.MAX_PLAYERS) return bad('f_players', `מספר המתמודדים – בין ${MINES.MIN_PLAYERS} ל-${MINES.MAX_PLAYERS}`);
      const t = Number(form.time_limit_sec);
      if (!Number.isInteger(t) || t < MINES.MIN_TURN || t > MINES.MAX_TURN) return bad('f_time', `הזמן לכל תור – בין ${MINES.MIN_TURN} ל-${MINES.MAX_TURN} שניות`);
    } else if (isTeam) {
      const t = teamIssue(form);
      if (t) return t;
    } else if (type !== 'boom') {
      const t = Number(form.time_limit_sec);
      if (!t || t < 5 || t > 120) return bad('f_time', 'זמן המענה חייב להיות בין 5 ל-120 שניות');
    }
    for (const [k, id, l] of [['show_sec', 'f_show', 'זמן הצגת השאלה'], ['options_sec', 'f_opts', 'זמן הצגת האפשרויות']]) {
      if (k === 'options_sec' && !(isChoice || isPoll)) continue;
      if (form[k] === '' || form[k] == null) continue;
      const n = Number(form[k]);
      if (!Number.isFinite(n) || n < 0 || n > 120) return bad(id, `${l} חייב להיות בין 0 ל-120 שניות (או ריק)`);
    }
    return null;
  };

  // אחרי ניסיון שמירה שנכשל: כשמתקנים את השדה – ההודעה שלו נעלמת (או מתעדכנת, אם הוא עדיין לא תקין). בלי לגלול שוב
  useEffect(() => {
    setError((e) => {
      if (!e?.at) return e;
      const v = validate();
      return v && v.at === e.at ? { ...v, seq: e.seq } : null;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form]);

  // שמירה שנכשלה: גוללים אל ההודעה (ליד השדה הבעייתי) ומעמידים את הסמן בשדה עצמו
  useEffect(() => {
    if (!error?.seq) return;
    const el = document.querySelector('.dialog-body [data-save-err]');
    if (!el) return;
    const smooth = !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    el.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'center' });
    if (error.id) document.getElementById(error.id)?.focus({ preventScroll: true });
  }, [error?.seq]); // eslint-disable-line react-hooks/exhaustive-deps

  const buildBody = () => {
    const body = {
      text: form.text.trim(),
      type,
      category: (form.category || '').trim(),
      difficulty: Number(form.difficulty),
      time_limit_sec: type === 'boom' ? Number(form.time_limit_sec) || 20 : Number(form.time_limit_sec),
      show_sec: form.show_sec === '' || form.show_sec == null ? null : Number(form.show_sec),
      options_sec: (isChoice || isPoll) && form.options_sec !== '' && form.options_sec != null ? Number(form.options_sec) : null,
      options: [],
      answer_value: null, unit: null, scale: null, tolerance: null, ask_option: null,
      target: null, target_prime: 0,
      // בבום – קובץ אחד בלבד, תמיד לפני הבום
      media: (type === 'boom' ? toMediaList(form.media).slice(0, 1).map((m) => ({ ...m, mode: 'before' })) : toMediaList(form.media))
        .map((m) => ({ file: m.file, kind: m.kind, mode: m.mode, sec: m.kind === 'image' ? Number(m.sec) || 0 : 0, caption: (m.caption || '').trim() })),
    };
    if (isChoice) body.options = form.options.map((o) => ({ text: o.text.trim(), percent: Number(o.percent) }));
    if (isPoll) {
      body.options = form.options.map((o) => ({ text: o.text.trim() }));
      body.ask_option = Number(form.ask_option) || 1;
    }
    if (type === 'number') {
      body.answer_value = Number(form.answer_value);
      body.unit = form.unit.trim();
      body.scale = form.scale;
      body.tolerance = form.tolerance === '' ? SCALES[form.scale].def : Number(form.tolerance);
    }
    if (type === 'boom') {
      body.target = form.target_random ? null : Number(form.target);
      body.target_prime = form.target_prime ? 1 : 0;
    }
    if (type === 'mines') {
      body.options = filledCells(form.cells).map((c) => ({ text: c.text.trim(), ok: c.ok ? 1 : 0, why: c.ok ? '' : (c.why || '').trim() }));
      body.pool = Number(form.pool);
      body.players = Number(form.players);
      body.turn_mode = form.turn_mode === 'random' ? 'random' : 'order';
      body.media = [];
    }
    if (isTeam) {
      // שאלה קבוצתית: time_limit_sec = אורך הסבב. בלי מדיה ובלי אפשרויות (המילה נשמרת בשדה משלה)
      body.media = [];
      body.team_points = Number(form.team_points);
      body.hit_bonus = Number(form.hit_bonus);
    }
    if (type === 'team_number') {
      const ranged = !isBlank(form.range_min) && !isBlank(form.range_max);
      body.answer_value = Number(form.answer_value);
      body.unit = String(form.unit || '').trim();
      body.range_min = ranged ? Number(form.range_min) : null;
      body.range_max = ranged ? Number(form.range_max) : null;
    }
    if (type === 'team_word') {
      body.word = cleanWord(form.word);
      body.decoys = cleanDecoys(form.decoys);
      body.code = cleanCode(form.code);
      body.burn_sec = Number(form.burn_sec);
    }
    return body;
  };

  const handleSubmit = async () => {
    const problem = validate();
    if (problem) { setError({ ...problem, seq: ++errSeq.current }); return; }
    const body = buildBody();
    setBusy(true);
    try {
      // השאלה השמורה חוזרת מהשרת – כדי שמי שפתח את הטופס (למשל עורך המשחק) יוכל להשתמש בה מיד
      const saved = isEdit
        ? await api(`${endpoint}/${question.id}`, { method: 'PUT', body })
        : await api(endpoint, { method: 'POST', body });
      removeDraft(draftId.current);
      draftId.current = null;
      onSaved(!isEdit, saved);
    } catch (err) {
      setError({ msg: err.message, seq: ++errSeq.current });
    } finally {
      setBusy(false);
    }
  };

  // שמירה כטיוטה: בלי בדיקות תקינות. נשמרת בדפדפן בלבד – לא נכנסת למאגר ולא למשחקים עד שמשלימים ושומרים
  const handleDraft = () => {
    const did = draftId.current || `d${Date.now()}${Math.random().toString(36).slice(2, 6)}`;
    const { options, ...rest } = form;
    saveDraft({
      did, qid: question?.id || null, savedAt: Date.now(),
      form: { ...rest, options: options.map(({ key, ...o }) => o) },
    });
    draftId.current = did;
    toast?.('נשמר כטיוטה – אפשר להמשיך ממנה בעמוד "מאגר השאלות"');
    onClose();
  };

  const hasBoiling = form.options.some((o) => Number(o.percent) >= 90);
  const texts = form.options.map((o) => o.text.trim()).filter(Boolean);
  const hasDup = new Set(texts).size !== texts.length;

  return (
    <Modal
      open={Boolean(question)} wide
      title={isEdit ? `עריכת שאלה ${question.id}` : 'שאלה חדשה'}
      onClose={onClose}
      onSubmit={handleSubmit}
      footer={<>
        <button type="submit" className="btn btn-primary" disabled={busy}>שמירה</button>
        {allowDraft && <button type="button" className="btn btn-outline" disabled={busy} onClick={handleDraft} title="שמירה בלי להשלים את כל השדות – השאלה לא תיכנס למאגר עד שתשלימו אותה">שמירה כטיוטה</button>}
        <button type="button" className="btn btn-ghost" onClick={onClose}>ביטול</button>
      </>}
    >
      {error && !error.at && <div key={error.seq} className="alert alert-error" role="alert" data-save-err>{error.msg}</div>}

      {/* הסוגים הרגילים, ומתחתם – בנפרד – השאלות הקבוצתיות (רק אם הן ברשימת הסוגים שמותר לבחור כאן) */}
      {TYPE_GROUPS.map((g) => {
        const list = g.types.filter((t) => types.includes(t));
        if (!list.length) return null;
        return (
          <div key={g.key} className={`type-group type-group-${g.key}`}>
            {g.title && (
              <div className="type-group-h">
                <b>🔥❄ {g.title}</b>
                <small>{g.sub}</small>
              </div>
            )}
            <div className={`type-switch four ${list.length > 4 ? 'five' : ''} ${g.key === 'team' ? 'two' : ''}`} role="radiogroup" aria-label={g.title || 'סוג השאלה'}>
              {list.map((t) => (
                <button
                  key={t} type="button" role="radio" aria-checked={type === t}
                  className={`${type === t ? 'on' : ''} ts-${t}`}
                  onClick={() => setForm((f) => {
                    // מעבר לסוג שבו הזמן אומר משהו אחר (למשל מבום לשאלה קבוצתית – אורך הסבב) – ברירת המחדל של הסוג החדש.
                    // בין סוגים שהזמן בהם זהה (אמריקאית ↔ מספרית, מספר ↔ מילה קבוצתית) – הערך נשמר
                    const time = isBlank(f.time_limit_sec) || timeKind(f.type) !== timeKind(t) ? defTime(t) : f.time_limit_sec;
                    // מבום למספר קבוצתי: המספר הסודי שנקבע בבום הוא גם המספר הסודי של הסבב (אם עוד לא מולא)
                    const carry = f.type === 'boom' && t === 'team_number' && !f.target_random && !isBlank(f.target) && isBlank(f.answer_value);
                    return {
                      ...f, type: t, time_limit_sec: time, cells: f.cells?.length ? f.cells : blankCells(),
                      ...(carry ? { answer_value: f.target } : {}),
                    };
                  })}
                >
                  <span className="ts-icon">{QTYPES[t].icon}</span>
                  <span><b>{QTYPES[t].label}</b><small>{QTYPES[t].desc}</small></span>
                </button>
              ))}
            </div>
          </div>
        );
      })}

      <div className="field">
        <label htmlFor="f_text">
          {type === 'boom' ? 'סיפור המסגרת (מה מוצג ונאמר לשחקנים)' : type === 'mines' ? 'השאלה (מוצגת מעל הלוח)'
            : type === 'team_word' ? 'הרמז (מוצג על המסך מעל הלוח)' : type === 'team_number' ? 'נוסח השאלה (מוצג על המסך)' : 'נוסח השאלה'}
        </label>
        <textarea id="f_text" dir="auto" autoFocus value={form.text} onChange={set('text')} placeholder={PLACEHOLDER[type]} aria-invalid={invalid(error, 'f_text')} />
        <SaveError err={error} at="f_text" />
        {type === 'number' && <p className="hint">כתבו את היחידה בתוך השאלה – בטלפון אי אפשר להקיש נקודה עשרונית.</p>}
        {type === 'team_word' && <p className="hint">משפט קצר שמוביל למילה. המילה עצמה לא מוצגת – רק משבצות ריקות לפי מספר האותיות.</p>}
      </div>

      {hasOptions && (
        <fieldset className={`options ${error?.at === 'options' && error.idx == null ? 'has-error' : ''}`}>
          <legend>
            תשובות ({form.options.length}/{MAX_OPTS})
            {isChoice && <span className="legend-hint"> · כמה כל תשובה "חמה"? 100% = מדויק, 0% = קפוא</span>}
            {isPoll && <span className="legend-hint"> · אין תשובה נכונה. סמנו ★ את התשובה שעליה ישאלו "כמה אחוז בחרו בה?"</span>}
          </legend>

          {isChoice && (
            <div className="heat-legend">
              {BANDS.slice().reverse().map((b) => (
                <span key={b.name} style={{ background: b.color, color: b.ink }}>{b.name} {b.min}+</span>
              ))}
            </div>
          )}

          {form.options.map((o, i) => {
            const b = bandOf(o.percent);
            const asked = isPoll && Number(form.ask_option) === i + 1;
            return (
              <div
                className={`qopt ${isPoll ? 'is-poll' : ''} ${asked ? 'asked' : ''}`} key={o.key}
                style={isChoice ? { '--heat': b.color } : undefined}
              >
                <div className="qopt-main">
                  <span className="opt-num">{i + 1}</span>
                  <input
                    type="text" id={`f_opt${i}`} value={o.text} placeholder={`תשובה ${i + 1}`} aria-invalid={invalid(error, `f_opt${i}`)}
                    ref={(el) => { if (el && focusKey.current === o.key) { el.focus(); focusKey.current = null; } }}
                    onChange={(e) => setOpt(i, { text: e.target.value })}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        if (i === form.options.length - 1) addOption();
                        else e.currentTarget.closest('.options')?.querySelectorAll('.qopt-main input[type=text]')[i + 1]?.focus();
                      }
                    }}
                  />
                  {isChoice && <HeatChip percent={o.percent === '' ? 0 : o.percent} className="qopt-chip" />}
                  {isPoll && (
                    <button
                      type="button" className={`ask-btn ${asked ? 'on' : ''}`} aria-pressed={asked}
                      title="על התשובה הזו ישאלו בשלב ההערכה"
                      onClick={() => setForm((f) => ({ ...f, ask_option: i + 1 }))}
                    >{asked ? '★ שואלים עליה' : '☆'}</button>
                  )}
                  <span className="qopt-tools">
                    <button type="button" className="icon-btn" title="למעלה" disabled={i === 0} onClick={() => moveOpt(i, -1)}>▲</button>
                    <button type="button" className="icon-btn" title="למטה" disabled={i === form.options.length - 1} onClick={() => moveOpt(i, 1)}>▼</button>
                    <button
                      type="button" className="icon-btn danger" title="הסרת התשובה"
                      disabled={form.options.length <= MIN_OPTS} onClick={() => removeOption(i)}
                    >✕</button>
                  </span>
                </div>
                {isChoice && (
                  <div className="qopt-heat">
                    <input
                      type="range" min="0" max="100" step="5" className="heat-range"
                      value={o.percent === '' ? 0 : o.percent} aria-label={`אחוז לתשובה ${i + 1}`}
                      onChange={(e) => setOpt(i, { percent: Number(e.target.value) })}
                    />
                    <input
                      type="number" min="0" max="100" className="pct-input" id={`f_pct${i}`} value={o.percent}
                      onChange={(e) => setOpt(i, { percent: clampPct(e.target.value) })}
                      aria-label="אחוז" aria-invalid={invalid(error, `f_pct${i}`)}
                    />
                    <span className="presets">
                      {PRESETS.map((p) => (
                        <button
                          type="button" key={p} className={Number(o.percent) === p ? 'on' : ''}
                          style={{ '--c': bandOf(p).color }} onClick={() => setOpt(i, { percent: p })}
                        >{p}</button>
                      ))}
                    </span>
                  </div>
                )}
                <SaveError err={error} at="options" when={error?.idx === i} />
              </div>
            );
          })}

          <SaveError err={error} at="options" when={error?.idx == null} />
          <div className="options-foot">
            <button type="button" className="btn btn-outline btn-sm" disabled={form.options.length >= MAX_OPTS} onClick={addOption}>+ הוספת תשובה</button>
            {isChoice && <button type="button" className="btn btn-ghost btn-sm" onClick={sortHot}>מיון מהחם לקר ↓</button>}
          </div>
          {isChoice && !hasBoiling && form.options.length > 0 && (
            <p className="soft-warn">שימו לב: אין אף תשובה "רותחת" (90% ומעלה). זה מותר, אבל בדרך כלל יש תשובה מדויקת.</p>
          )}
          {hasDup && <p className="soft-warn">יש שתי תשובות עם אותו טקסט.</p>}
          {isPoll && (
            <p className="hint poll-explain">
              <b>איך זה עובד:</b> שלב א – כולם מצביעים 1–{form.options.length} (לא נספר בניקוד).
              שלב ב – שואלים: "כמה אחוז בחרו ב<b>{form.options[Number(form.ask_option) - 1]?.text || `תשובה ${form.ask_option}`}</b>?"
              וכל אחד מקיש מספר וסולמית. הדיוק נמדד מול התוצאה האמיתית בסולם ליניארי (טעות של 50 נקודות אחוז = 0).
            </p>
          )}
        </fieldset>
      )}

      {type === 'number' && <NumberFields form={form} setForm={setForm} err={error} />}
      {type === 'boom' && <BoomFields form={form} setForm={setForm} err={error} />}
      {type === 'mines' && <MinesFields form={form} setForm={setForm} err={error} />}
      {type === 'team_number' && <TeamNumberFields form={form} setForm={setForm} err={error} />}
      {type === 'team_word' && <TeamWordFields form={form} setForm={setForm} err={error} />}

      {type !== 'mines' && !isTeam && <MediaFields form={form} setForm={setForm} isBoom={type === 'boom'} />}


      <div className="row">
        <div className="field">
          <label htmlFor="f_category">קטגוריה</label>
          <CategoryPicker
            key={openSeq} value={form.category || ''} categories={categories}
            onChange={(v) => setForm((f) => ({ ...f, category: v }))}
          />
        </div>
        <div className="field">
          <label htmlFor="f_difficulty">רמת קושי</label>
          <select id="f_difficulty" value={form.difficulty} onChange={set('difficulty')}>
            <option value="1">קל</option>
            <option value="2">בינוני</option>
            <option value="3">קשה</option>
          </select>
        </div>
        {type !== 'boom' && !isTeam && (
          <div className="field">
            <label htmlFor="f_time">{type === 'mines' ? 'זמן לכל תור (שניות)' : 'זמן מענה (שניות)'}</label>
            <input
              type="number" id="f_time" min="5" max={type === 'mines' ? MINES.MAX_TURN : 120}
              value={form.time_limit_sec} onChange={set('time_limit_sec')} aria-invalid={invalid(error, 'f_time')}
            />
            <SaveError err={error} at="f_time" />
            {type === 'mines' && <p className="hint">כמה זמן יש לשחקן שבתור להקיש. מי שלא מקיש בזמן – מודח.</p>}
          </div>
        )}
        <div className="field">
          <label htmlFor="f_show">זמן הצגת השאלה (שניות, רשות)</label>
          <input
            type="number" id="f_show" min="0" max="120"
            placeholder={(type === 'boom' ? timing?.boom_show_sec : timing?.show_sec) != null ? String(type === 'boom' ? timing.boom_show_sec : timing.show_sec) : 'ברירת מחדל'}
            value={form.show_sec} onChange={set('show_sec')} aria-invalid={invalid(error, 'f_show')}
          />
          <SaveError err={error} at="f_show" />
          <p className="hint">{type === 'boom' ? 'ריק = ברירת המחדל לשאלת בום. השאלה מוצגת אחרי כרטיס "בום!" ולפני מסך הניחושים.'
            : isTeam ? 'ריק = לפי המשחק. כמה זמן מוצג כרטיס הסבב (השאלה ואיך מקישים) לפני שמתחילים לנחש.'
              : 'ריק = לפי המשחק. מתאים לשאלה ארוכה או עם מדיה.'}</p>
        </div>
        {(isChoice || isPoll) && (
          <div className="field">
            <label htmlFor="f_opts">זמן הצגת האפשרויות (שניות, רשות)</label>
            <input
              type="number" id="f_opts" min="0" max="120"
              placeholder={timing?.options_sec != null ? String(timing.options_sec) : 'ברירת מחדל'}
              value={form.options_sec} onChange={set('options_sec')} aria-invalid={invalid(error, 'f_opts')}
            />
            <SaveError err={error} at="f_opts" />
            <p className="hint">ריק = לפי המשחק. מתאים לשאלה ארוכה או עם מדיה.</p>
          </div>
        )}
      </div>
    </Modal>
  );
}

// ---------- קטגוריה: בחירה מהרשימה הקיימת, או הקלדת קטגוריה חדשה ----------
const NEW_CAT = '__new__';
function CategoryPicker({ value, categories, onChange }) {
  const list = categories || [];
  const [typing, setTyping] = useState(() => Boolean(value) && !list.includes(value));
  const focusNow = useRef(false);
  // קטגוריה שנטענה ואינה ברשימה (למשל מטיוטה) – מציגים אותה בשדה ההקלדה
  useEffect(() => {
    if (value && !list.includes(value)) setTyping(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  if (typing) {
    return (
      <div className="cat-pick">
        <input
          type="text" id="f_category" value={value} placeholder="שם הקטגוריה החדשה"
          ref={(el) => { if (el && focusNow.current) { el.focus(); focusNow.current = false; } }}
          onChange={(e) => onChange(e.target.value)}
        />
        {list.length > 0 && (
          <button
            type="button" className="btn btn-ghost btn-sm"
            onClick={() => { setTyping(false); if (!list.includes(value.trim())) onChange(''); else onChange(value.trim()); }}
          >מהרשימה</button>
        )}
      </div>
    );
  }
  return (
    <select
      id="f_category" value={list.includes(value) ? value : ''}
      onChange={(e) => {
        if (e.target.value === NEW_CAT) { focusNow.current = true; setTyping(true); onChange(''); }
        else onChange(e.target.value);
      }}
    >
      <option value="">— ללא קטגוריה —</option>
      {list.map((c) => <option key={c} value={c}>{c}</option>)}
      <option value={NEW_CAT}>➕ קטגוריה חדשה…</option>
    </select>
  );
}

// ---------- שאלה מספרית ----------
function NumberFields({ form, setForm, err }) {
  const [guess, setGuess] = useState('');
  const sc = SCALES[form.scale] || SCALES.percent;
  const truth = Number(form.answer_value);
  const hasTruth = isNum(form.answer_value);
  const setF = (patch) => setForm((f) => ({ ...f, ...patch }));
  const tolPlaceholder = sc.def == null ? 'חובה' : `ברירת מחדל ${sc.def}`;
  const zeroTruth = form.scale === 'percent' && hasTruth && truth === 0;

  // ניחושים לדוגמה סביב התשובה
  const factors = form.scale === 'log' ? [0.1, 0.5, 0.8, 1, 1.25, 2, 10] : [0.5, 0.8, 0.9, 1, 1.1, 1.25, 1.5];
  const samples = hasTruth && truth > 0
    ? [...new Set(factors.map((f) => Math.round(truth * f)))].filter((g) => g >= 0)
    : [];
  const unit = form.unit?.trim();

  return (
    <fieldset className="options number-fields">
      <legend>התשובה ואופן הניקוד</legend>
      <div className="row">
        <div className="field">
          <label htmlFor="f_ans">התשובה הנכונה</label>
          <input type="number" id="f_ans" min="0" step="1" value={form.answer_value} onChange={(e) => setF({ answer_value: e.target.value })} placeholder="מספר שלם" aria-invalid={invalid(err, 'f_ans')} />
          <SaveError err={err} at="f_ans" />
        </div>
        <div className="field">
          <label htmlFor="f_unit">יחידה (לא חובה)</label>
          <input type="text" id="f_unit" value={form.unit} onChange={(e) => setF({ unit: e.target.value })} placeholder='למשל: "במיליונים", "שנים", "ק״מ"' />
        </div>
      </div>

      <label>סולם הדיוק</label>
      <div className="scale-cards">
        {Object.entries(SCALES).map(([k, s]) => (
          <label key={k} className={`choice ${form.scale === k ? 'on' : ''}`}>
            <input type="radio" name="scale" checked={form.scale === k} onChange={() => setF({ scale: k, tolerance: '' })} />
            <b>{s.label}{k === 'percent' && ' (מומלץ)'}</b>
            <small>{s.explain}</small>
          </label>
        ))}
      </div>

      <div className="field field-inline tol-field">
        <label htmlFor="f_tol">{zeroTruth ? 'טווח (התשובה 0, לכן הסולם ליניארי)' : sc.tolLabel}</label>
        <input
          type="number" id="f_tol" min="0" step="any" value={form.tolerance} placeholder={zeroTruth ? 'חובה' : tolPlaceholder}
          onChange={(e) => setF({ tolerance: e.target.value })} aria-invalid={invalid(err, 'f_tol')}
        />
        <span className="hint">{zeroTruth ? 'יחידות' : sc.tolUnit}</span>
      </div>
      <SaveError err={err} at="f_tol" />

      <div className="preview-box">
        <div className="preview-try">
          <label htmlFor="f_guess">נסו ניחוש:</label>
          <input type="number" id="f_guess" value={guess} onChange={(e) => setGuess(e.target.value)} placeholder="מספר" />
          <PreviewLine form={form} guess={guess} unit={unit} />
        </div>
        {samples.length > 0 && (
          <table className="preview-table">
            <thead><tr><th>ניחוש</th><th>דיוק</th><th>נקודות (איטי ← מהיר)</th></tr></thead>
            <tbody>
              {samples.map((g) => {
                const acc = numberAccuracy(form, g);
                return (
                  <tr key={g} className={g === truth ? 'exact' : ''}>
                    <td>{fmtNum(g)}{unit ? ` ${unit}` : ''}</td>
                    <td>{acc == null ? '—' : <AccChip acc={acc} />}</td>
                    <td>{acc == null ? '—' : `${fmt(pointsFor(acc, 0))} – ${fmt(pointsFor(acc, 1))}`}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        <p className="hint" style={{ margin: '6px 0 0' }}>
          עד 1,000 נקודות: 85% לפי הדיוק ו-15% לפי המהירות · פגיעה מדויקת +200. חישוב משוער לתצוגה בלבד.
        </p>
      </div>
    </fieldset>
  );
}

function AccChip({ acc }) {
  const b = bandOfAcc(acc);
  return <span className="heat-chip" style={{ background: b.color, color: b.ink }}><b>{Math.round(acc * 100)}%</b> {b.name}</span>;
}

function PreviewLine({ form, guess, unit }) {
  if (guess === '') return <span className="hint">הקלידו מספר כדי לראות כמה נקודות הוא שווה</span>;
  const acc = numberAccuracy(form, guess);
  if (acc == null) return <span className="hint">השלימו את התשובה הנכונה ואת גבול הטעות</span>;
  return (
    <span className="preview-line">
      ניחוש <b>{fmtNum(guess)}{unit ? ` ${unit}` : ''}</b> → דיוק <AccChip acc={acc} /> → כ-<b>{fmt(pointsFor(acc, 0.5))}</b> נקודות
      <small> (בין {fmt(pointsFor(acc, 0))} ל-{fmt(pointsFor(acc, 1))} לפי המהירות)</small>
    </span>
  );
}

// ---------- שאלת בום ----------
function BoomFields({ form, setForm, err }) {
  const setF = (patch) => setForm((f) => ({ ...f, ...patch }));
  const t = Number(form.target);
  const validTarget = form.target !== '' && Number.isInteger(t) && t >= 0 && t <= BOOM_MAX;
  const mentionsPrime = /ראשוני/.test(form.text);
  return (
    <fieldset className="options boom-fields">
      <legend>המספר הסודי</legend>
      <div className="choice-cards">
        <label className={`choice ${form.target_random ? 'on' : ''}`}>
          <input type="radio" name="target_mode" checked={form.target_random} onChange={() => setF({ target_random: true })} />
          <b>הגרלה אוטומטית (מומלץ)</b>
          <small>השרת מגריל מספר בן 4 ספרות ברגע פתיחת הבום. אף אחד – גם לא המנחה – לא יודע אותו מראש.</small>
        </label>
        <label className={`choice ${!form.target_random ? 'on' : ''}`}>
          <input type="radio" name="target_mode" checked={!form.target_random} onChange={() => setF({ target_random: false })} />
          <b>מספר קבוע</b>
          <small>
            <input
              type="number" id="f_target" min="0" max={BOOM_MAX} className="target-input" value={form.target} placeholder="למשל 10341"
              onFocus={() => setF({ target_random: false })} aria-invalid={invalid(err, 'f_target')}
              onChange={(e) => setF({ target: e.target.value.replace(/\D/g, '').slice(0, 9), target_random: false })}
            />
            <span> כל מספר שלם, גם מעל 9999 (עד 9 ספרות)</span>
          </small>
        </label>
      </div>
      <SaveError err={err} at="f_target" />
      <label className="check-line">
        <input type="checkbox" checked={form.target_prime} onChange={(e) => setF({ target_prime: e.target.checked })} />
        ראשוני בלבד – ההגרלה תבחר רק מספר ראשוני
      </label>
      {!form.target_random && validTarget && form.target_prime && !isPrime(t) && (
        <p className="soft-warn">{t} אינו מספר ראשוני – אם הסיפור מדבר על "ראשוני", כדאי לבחור מספר ראשוני.</p>
      )}
      {mentionsPrime && !form.target_prime && form.target_random && (
        <p className="soft-warn">הסיפור מזכיר "מספר ראשוני" – כדאי לסמן "ראשוני בלבד".</p>
      )}
      <p className="hint" style={{ marginTop: 8 }}>
        בבום כל שחקן גמר מקיש מספר שוב ושוב (ההקשה נשלחת אוטומטית כשמגיעים למספר הספרות של המספר הסודי, או בסולמית),
        ומקבל רק "רותח/חם/פושר/קר/קפוא" ו"התחממת/התקררת" – בלי למעלה/למטה.
        לכל ניחוש יש 10 שניות. הראשון שפוגע מנצח בפרק. אין זמן מענה כולל לשאלה הזו.
      </p>
    </fieldset>
  );
}

// ---------- שדה מוקשים ----------
// בעיה במאגר התשובות (לשמירה ולהדמיה): { msg, list } – list: איזו רשימה צריך לתקן ('ok' / 'mine', בלי = שתיהן); או null.
// שורות ריקות לא נחשבות
function minesIssue(cells = []) {
  const list = filledCells(cells);
  const texts = list.map((c) => c.text.trim());
  if (list.length < MINES.MIN_ANSWERS) return { msg: `צריך לפחות ${MINES.MIN_ANSWERS} תשובות כדי למלא את הלוח – יש ${list.length}` };
  if (list.length > MINES.MAX_ANSWERS) return { msg: `עד ${MINES.MAX_ANSWERS} תשובות בשאלה` };
  if (texts.some((t) => t.length > MINES.TEXT_MAX)) return { msg: `הטקסט בכל תשובה – עד ${MINES.TEXT_MAX} תווים` };
  if (!list.some((c) => c.ok)) return { msg: 'צריכה להיות לפחות תשובה נכונה אחת', list: 'ok' };
  if (list.every((c) => c.ok)) return { msg: 'צריך לפחות מוקש אחד', list: 'mine' };
  return null;
}
const minesProblem = (cells) => minesIssue(cells)?.msg || '';

// תשובות שחוזרות באותו טקסט – מותר לשמור, רק מזהירים. מחזיר [{ key, text, n, mixed }] (mixed = גם נכונה וגם מוקש)
const dupKey = (t) => t.trim().replace(/\s+/g, ' ');
function minesDups(list) {
  const by = new Map();
  for (const c of list) {
    const key = dupKey(c.text);
    const d = by.get(key) || { key, text: key, n: 0, ok: false, mine: false };
    d.n++;
    if (c.ok) d.ok = true; else d.mine = true;
    by.set(key, d);
  }
  return [...by.values()].filter((d) => d.n > 1).map((d) => ({ ...d, mixed: d.ok && d.mine }));
}

// רשימת תשובות מסוג אחד (נכונות / מוקשים). Enter – שורה חדשה; הדבקה של כמה שורות – כל שורה לתשובה נפרדת
function MinesList({ ok, cells, setForm, dups, flagged }) {
  const focusKey = useRef(null);
  const rows = cells.filter((c) => c.ok === ok);
  const filled = rows.filter((c) => c.text.trim()).length;
  const update = (key, patch) => setForm((f) => ({ ...f, cells: f.cells.map((c) => (c.key === key ? { ...c, ...patch } : c)) }));
  const remove = (key) => setForm((f) => ({ ...f, cells: f.cells.filter((c) => c.key !== key) }));
  // הוספה אחרי שורה מסוימת (או בסוף), עם טקסטים מוכנים (בהדבקה)
  const addAfter = (key, texts = ['']) => setForm((f) => {
    const add = texts.map((t) => cell(ok, t));
    focusKey.current = add[add.length - 1].key;
    const i = key == null ? -1 : f.cells.findIndex((c) => c.key === key);
    if (i < 0) return { ...f, cells: [...f.cells, ...add] };
    return { ...f, cells: [...f.cells.slice(0, i + 1), ...add, ...f.cells.slice(i + 1)] };
  });
  const onPaste = (c) => (e) => {
    const lines = e.clipboardData.getData('text').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (lines.length < 2) return;
    e.preventDefault();
    update(c.key, { text: (c.text.trim() ? c.text : '') || lines[0] });
    addAfter(c.key, c.text.trim() ? lines : lines.slice(1));
  };
  return (
    <div className={`mines-list ${ok ? 'is-ok' : 'is-mine'} ${flagged ? 'has-error' : ''}`}>
      <div className="mines-list-h">
        <b>{ok ? '✓ תשובות נכונות' : '💣 מוקשים'}</b>
        <span className="mines-list-n">{filled}</span>
      </div>
      <div className="mines-rows">
        {rows.map((c, i) => (
          <div key={c.key} className="mines-row">
            <span className="mines-row-n">{i + 1}</span>
            <div className="mines-row-in">
              <input
                type="text" value={c.text} maxLength={MINES.TEXT_MAX}
                className={dups?.has(dupKey(c.text)) ? 'is-dup' : undefined}
                title={dups?.has(dupKey(c.text)) ? 'יש תשובה נוספת עם אותו טקסט' : undefined}
                placeholder={ok ? 'תשובה נכונה' : 'תשובה שגויה (מוקש)'} aria-label={`${ok ? 'תשובה נכונה' : 'מוקש'} ${i + 1}`}
                ref={(el) => { if (el && focusKey.current === c.key) { el.focus(); focusKey.current = null; } }}
                onChange={(e) => update(c.key, { text: e.target.value })}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addAfter(c.key); } }}
                onPaste={onPaste(c)}
              />
              {!ok && (
                <input
                  type="text" className="mines-why" value={c.why} maxLength={MINES.WHY_MAX} aria-label={`הסבר למוקש ${i + 1}`}
                  placeholder="הסבר קצר (רשות) – מוצג כשעולים עליו"
                  onChange={(e) => update(c.key, { why: e.target.value })}
                />
              )}
            </div>
            <button type="button" className="icon-btn danger" title="הסרה" onClick={() => remove(c.key)}>✕</button>
          </div>
        ))}
      </div>
      <button type="button" className="btn btn-outline btn-sm" onClick={() => addAfter(null)}>+ {ok ? 'תשובה נכונה' : 'מוקש'}</button>
    </div>
  );
}

function MinesFields({ form, setForm, err }) {
  const cells = form.cells || [];
  const list = filledCells(cells);
  const nSafe = list.filter((c) => c.ok).length;
  const nMines = list.length - nSafe;
  const pool = Number(form.pool) > 0 ? Number(form.pool) : MINES.POOL;
  const players = Number(form.players) >= MINES.MIN_PLAYERS ? Number(form.players) : MINES.PLAYERS;
  const share = (n) => Math.round(pool / n).toLocaleString('he-IL');
  const problem = minesProblem(cells);
  const dups = minesDups(list);
  const dupSet = new Set(dups.map((d) => d.key));
  const setF = (patch) => setForm((f) => ({ ...f, ...patch }));
  // שגיאת שמירה במאגר: מסמנים את הרשימה שצריך להשלים (או את שתיהן)
  const flag = (kind) => err?.at === 'cells' && (!err.list || err.list === kind);
  const preview = () => window.open(minesDemoUrl({ text: form.text, options: list, pool, time_limit_sec: form.time_limit_sec, players, turn_mode: form.turn_mode }), '_blank', 'noopener');
  return (
    <fieldset className="options mines-fields">
      <legend>
        מאגר התשובות
        <span className="legend-hint"> · על הלוח מוצגות 9 בכל רגע. כל תשובה שנחשפת נרשמת בצד המסך ומתחלפת באחרת מהמאגר</span>
      </legend>
      <div className="mines-cols">
        <MinesList ok cells={cells} setForm={setForm} dups={dupSet} flagged={flag('ok')} />
        <MinesList ok={false} cells={cells} setForm={setForm} dups={dupSet} flagged={flag('mine')} />
      </div>
      <SaveError err={err} at="cells" />
      {dups.length > 0 && (
        <p className="soft-warn">
          שימו לב: יש תשובות עם אותו טקסט –{' '}
          {dups.map((d, i) => (
            <span key={d.key}>{i > 0 && ', '}<b>"{d.text}"</b> ({d.mixed ? 'גם נכונה וגם מוקש' : `${d.n} פעמים`})</span>
          ))}.
          {' '}על הלוח הן ייראו זהות{dups.some((d) => d.mixed) ? ', ואי אפשר יהיה לדעת אם זו האש או המוקש' : ''}. אפשר לשמור בכל זאת.
        </p>
      )}
      <div className="mines-summary">
        <span className="mines-count">{list.length} תשובות במאגר <small>(לפחות {MINES.MIN_ANSWERS})</small></span>
        <span className="hint mines-tip">טיפ: אפשר להדביק רשימה – כל שורה הופכת לתשובה</span>
        <button
          type="button" className="btn btn-outline btn-sm mines-preview" onClick={preview} disabled={Boolean(problem)}
          title={problem || 'פתיחת הדמיה של השאלה הזו על מסך ההקרנה (בחלון חדש)'}
        >▶ הדמיה על המסך</button>
      </div>
      {!problem && nSafe < players && (
        <p className="soft-warn">יש {nSafe} תשובות נכונות ו-{players} מתמודדים – ייתכן שהשאלה תיגמר לפני שכולם יגיעו לתור. כדאי לפחות תשובה נכונה לכל מתמודד.</p>
      )}
      {!problem && nMines > nSafe && <p className="soft-warn">יותר מוקשים מתשובות נכונות – רוב השחקנים ייפלו מהר.</p>}

      <div className="row mines-settings">
        <div className="field">
          <label htmlFor="f_players">👥 מתמודדים</label>
          <input type="number" id="f_players" min={MINES.MIN_PLAYERS} max={MINES.MAX_PLAYERS} value={form.players} onChange={(e) => setF({ players: e.target.value })} aria-invalid={invalid(err, 'f_players')} />
          <SaveError err={err} at="f_players" />
          <p className="hint">כמה שחקנים משחקים בלוח ({MINES.MIN_PLAYERS}–{MINES.MAX_PLAYERS}). במסך הכי טוב 4–6; מעל 8 – אייקונים קטנים, והתורות מגיעים לאט</p>
        </div>
        <div className="field">
          <label htmlFor="f_pool">🏆 נקודות לחלוקה בין השורדים</label>
          <input type="number" id="f_pool" min="1" max={MINES.POOL_MAX} step="1" value={form.pool} onChange={(e) => setF({ pool: e.target.value })} aria-invalid={invalid(err, 'f_pool')} />
          <SaveError err={err} at="f_pool" />
          <p className="hint">
            כולם שרדו – <b>{share(players)}</b> לכל אחד · שרדו 2 – <b>{share(2)}</b> · שרד אחד – <b>{share(1)}</b> · אף אחד – אף אחד לא זוכה
          </p>
        </div>
      </div>

      <div className="mines-turns-h">סדר התורות</div>
      <div className="choice-cards mines-turns">
        {Object.entries(MINES_TURNS).map(([k, t]) => (
          <label key={k} className={`choice ${form.turn_mode === k ? 'on' : ''}`}>
            <input type="radio" name="turn_mode" checked={form.turn_mode === k} onChange={() => setF({ turn_mode: k })} />
            <b>{t.icon} {t.label}</b>
            <small>{t.desc}</small>
          </label>
        ))}
      </div>

      <p className="hint mines-explain">
        <b>איך זה עובד:</b> כל שחקן בתורו מקיש ספרה 1–9. תשובה נכונה – בטוח. מוקש, או מי שלא הקיש בזמן – קופא ויוצא מהשאלה.
        כל תשובה שנחשפה נרשמת בצד המסך ומתחלפת באחרת מהמאגר, ותמיד יש על הלוח לפחות תשובה נכונה אחת.
        ממשיכים עד שכל התשובות הנכונות במאגר נמצאו (או שלא נשארו מוקשים), גם אם נשאר רק שחקן אחד – והשורדים מתחלקים בנקודות.
        <br /><b>במשחק:</b> שדה מוקשים הוא סוג של שאלת בום – משבצים אותו בפרק כמו בום: בסוף פרק עם הדחות הוא מכריע (כל השורדים מנצחים בפרק),
        ובאמצע פרק – דו־קרב בונוס. מספר המתמודדים כאן הוא ברירת המחדל, ואפשר לשנות אותו לכל משחק בעורך המשחק.
      </p>
    </fieldset>
  );
}

// ---------- שאלות קבוצתיות: אש נגד קרח ----------
// הבדיקות כמו בשרת: הבעיה הראשונה שנמצאה (כמו bad() – עם השדה שלידו מוצגת ההודעה), או null אם הכול תקין
const intIn = (v, lo, hi) => { const n = Number(v); return !isBlank(v) && Number.isInteger(n) && n >= lo && n <= hi; };
function teamIssue(form) {
  const type = typeOf(form.type);
  if (type === 'team_number') {
    if (!isNum(form.answer_value)) return bad('f_tans', 'יש להזין את המספר הסודי');
    const a = Number(form.answer_value);
    if (!Number.isInteger(a) || a < 0 || a > TEAM_Q.ANS_MAX) return bad('f_tans', 'המספר הסודי – מספר שלם בין 0 ל-999,999,999 (בטלפון אי אפשר להקיש נקודה עשרונית)');
    const hasMin = !isBlank(form.range_min);
    const hasMax = !isBlank(form.range_max);
    if (hasMin !== hasMax) return bad('range', 'בטווח לרמז ממלאים את שני הערכים (או משאירים את שניהם ריקים)', hasMin ? 'f_rmax' : 'f_rmin');
    if (hasMin) {
      if (!intIn(form.range_min, 0, TEAM_Q.ANS_MAX)) return bad('range', 'הטווח לרמז – מספרים שלמים וחיוביים', 'f_rmin');
      if (!intIn(form.range_max, 0, TEAM_Q.ANS_MAX)) return bad('range', 'הטווח לרמז – מספרים שלמים וחיוביים', 'f_rmax');
      if (Number(form.range_min) >= Number(form.range_max)) return bad('range', 'בטווח לרמז – הערך הראשון קטן מהשני', 'f_rmin');
      if (a < Number(form.range_min) || a > Number(form.range_max)) return bad('f_tans', 'המספר הסודי חייב להיות בתוך הטווח לרמז');
    }
  }
  if (type === 'team_word') {
    const msg = teamWordProblem(form.word, form.decoys);
    // הבעיה במילה עצמה, או רק באותיות המסיחות
    if (msg) return bad('word', msg, teamWordProblem(form.word, '') ? 'f_word' : 'f_decoys');
    const codeMsg = teamCodeProblem(form.word, form.code);
    if (codeMsg) return bad('code', codeMsg, 'f_code');
    const b = Number(form.burn_sec);
    if (!intIn(form.burn_sec, 0, TEAM_Q.BURN_MAX) || (b > 0 && b < TEAM_Q.BURN_MIN)) return bad('f_burn', `העלמת אות – 0 (כבוי) או בין ${TEAM_Q.BURN_MIN} ל-${TEAM_Q.BURN_MAX} שניות`);
  }
  if (!intIn(form.time_limit_sec, TEAM_Q.MIN_SEC, TEAM_Q.MAX_SEC)) return bad('f_round', `אורך הסבב – בין ${TEAM_Q.MIN_SEC} ל-${TEAM_Q.MAX_SEC} שניות`);
  if (!intIn(form.team_points, 0, TEAM_Q.PTS_MAX)) return bad('f_tpts', `הנקודות לקבוצה המנצחת – מספר שלם בין 0 ל-${TEAM_Q.PTS_MAX.toLocaleString('he-IL')}`);
  if (!intIn(form.hit_bonus, 0, TEAM_Q.PTS_MAX)) return bad('f_tbonus', `בונוס הפגיעה – מספר שלם בין 0 ל-${TEAM_Q.PTS_MAX.toLocaleString('he-IL')}`);
  return null;
}
const teamProblem = (form) => teamIssue(form)?.msg || '';

// תג של המילה ששומעים בטלפון (באש ובקרח המילים הפוכות)
function BandWord({ team, heat }) {
  const w = teamBandWord(team, heat);
  const c = TEAM_WORD_COLOR[w] || '#FFB800';
  return <span className="tb-word" style={{ background: c, color: w === 'פושר' || w === 'פגיעה!' ? '#2A1600' : '#fff' }}>{w}</span>;
}

// "איך זה נראה" – ההדמיה של מסך ההקרנה עם השאלה הזו (בחלון חדש)
function TeamDemoButton({ form, problem }) {
  return (
    <button
      type="button" className="btn btn-outline btn-sm team-demo-btn" disabled={Boolean(problem)}
      title={problem || 'פתיחת הדמיה של השאלה הזו על מסך ההקרנה (בחלון חדש) – שחקנים מדומים מנחשים לבד'}
      onClick={() => window.open(teamDemoUrl(form), '_blank', 'noopener')}
    >▶ איך זה נראה</button>
  );
}

// השדות המשותפים: אורך הסבב, נקודות לקבוצה המנצחת, בונוס פגיעה (ובמילה – העלמת אות מיותרת)
function TeamRoundFields({ form, setForm, err, word = false }) {
  const setF = (patch) => setForm((f) => ({ ...f, ...patch }));
  return (
    <div className="team-round">
      <div className="field">
        <label htmlFor="f_round">⏱ אורך הסבב</label>
        <span className="input-suffix">
          <input type="number" id="f_round" min={TEAM_Q.MIN_SEC} max={TEAM_Q.MAX_SEC} step="5" value={form.time_limit_sec} onChange={(e) => setF({ time_limit_sec: e.target.value })} aria-invalid={invalid(err, 'f_round')} /> שניות
        </span>
        <SaveError err={err} at="f_round" />
        <p className="hint">כמה זמן מנחשים ({TEAM_Q.MIN_SEC}–{TEAM_Q.MAX_SEC}). פגיעה מדויקת עוצרת את הסבב מיד.</p>
      </div>
      <div className="field">
        <label htmlFor="f_tpts">🏆 נקודות לקבוצה המנצחת</label>
        <span className="input-suffix">
          <input type="number" id="f_tpts" min="0" max={TEAM_Q.PTS_MAX} step="10" value={form.team_points} onChange={(e) => setF({ team_points: e.target.value })} aria-invalid={invalid(err, 'f_tpts')} /> נק׳
        </span>
        <SaveError err={err} at="f_tpts" />
        <p className="hint">לכל מי שניחש לפחות פעם אחת בקבוצה המנצחת.</p>
      </div>
      <div className="field">
        <label htmlFor="f_tbonus">🎯 בונוס פגיעה</label>
        <span className="input-suffix">
          <input type="number" id="f_tbonus" min="0" max={TEAM_Q.PTS_MAX} step="10" value={form.hit_bonus} onChange={(e) => setF({ hit_bonus: e.target.value })} aria-invalid={invalid(err, 'f_tbonus')} /> נק׳
        </span>
        <SaveError err={err} at="f_tbonus" />
        <p className="hint">למי שפגע בדיוק – בנוסף.</p>
      </div>
      {word && (
        <div className="field">
          <label htmlFor="f_burn">🔥❄ העלמת אות מיותרת</label>
          <span className="input-suffix">
            כל <input type="number" id="f_burn" min="0" max={TEAM_Q.BURN_MAX} value={form.burn_sec} onChange={(e) => setF({ burn_sec: e.target.value })} aria-invalid={invalid(err, 'f_burn')} /> שניות
          </span>
          <SaveError err={err} at="f_burn" />
          <p className="hint">הקבוצה המובילה מעלימה אות מסיחה מהלוח (האש שורפת, הקרח מנפץ). 0 = כבוי.</p>
        </div>
      )}
    </div>
  );
}

function TeamNumberFields({ form, setForm, err }) {
  const [guess, setGuess] = useState('');
  const setF = (patch) => setForm((f) => ({ ...f, ...patch }));
  const ans = Number(form.answer_value);
  const hasAns = isNum(form.answer_value) && Number.isInteger(ans) && ans >= 0;
  const unit = String(form.unit || '').trim();
  const u = unit ? ` ${unit}` : '';
  const problem = teamProblem({ ...form, type: 'team_number' });
  // ניחושים לדוגמה סביב התשובה: כמה קרוב, ומה שומעים באש ובקרח
  const samples = hasAns && ans > 0 ? [...new Set([1, 0.95, 1.2, 0.75, 0.5, 2].map((k) => Math.round(ans * k)))] : [];
  const g = guess === '' ? null : Number(guess);
  const gHeat = g == null || !hasAns || Number.isNaN(g) ? null : teamNumberHeat(g, ans);
  return (
    <fieldset className="options team-fields">
      <legend>
        🔥 המספר הסודי
        <span className="legend-hint"> · כולם מנחשים שוב ושוב, ושומעים כמה הם קרובים</span>
      </legend>
      <div className="row">
        <div className="field">
          <label htmlFor="f_tans">המספר הסודי (התשובה)</label>
          <input type="number" id="f_tans" min="0" max={TEAM_Q.ANS_MAX} step="1" value={form.answer_value} onChange={(e) => setF({ answer_value: e.target.value })} placeholder="מספר שלם, למשל 969" aria-invalid={invalid(err, 'f_tans')} />
          <SaveError err={err} at="f_tans" />
          {hasAns && <p className="hint">בטלפון מקישים מספר וסולמית – או {String(ans).length} ספרות, ואז הניחוש נשלח לבד.</p>}
        </div>
        <div className="field">
          <label htmlFor="f_tunit">יחידה (לא חובה)</label>
          <input type="text" id="f_tunit" value={form.unit} onChange={(e) => setF({ unit: e.target.value })} placeholder='למשל: "שנים", "מטר"' />
          <p className="hint">מוצגת על המסך ליד השאלה.</p>
        </div>
      </div>
      <div className="field team-range">
        <label htmlFor="f_rmin">טווח לרמז (לא חובה)</label>
        <span className="input-suffix">
          בין <input type="number" id="f_rmin" min="0" value={form.range_min} onChange={(e) => setF({ range_min: e.target.value })} placeholder="1" aria-label="מ-" aria-invalid={invalid(err, 'f_rmin')} />
          ל- <input type="number" id="f_rmax" min="0" value={form.range_max} onChange={(e) => setF({ range_max: e.target.value })} placeholder="1000" aria-label="עד" aria-invalid={invalid(err, 'f_rmax')} />{u}
        </span>
        <SaveError err={err} at="range" />
        <p className="hint">מוצג על המסך כרמז ("בין 1 ל-1000"). ממלאים את שני הערכים, והמספר הסודי חייב להיות בתוכם.</p>
      </div>

      <div className="preview-box team-try">
        <div className="preview-try">
          <label htmlFor="f_tguess">נסו ניחוש:</label>
          <input type="number" id="f_tguess" value={guess} onChange={(e) => setGuess(e.target.value)} placeholder="מספר" />
          {gHeat == null
            ? <span className="hint">{hasAns ? 'הקלידו מספר כדי לראות מה שומעים בכל קבוצה' : 'השלימו את המספר הסודי'}</span>
            : (
              <span className="preview-line">
                קרבה <b>{Math.round(gHeat * 100)}%</b> · {TEAM.fire.icon} באש שומעים <BandWord team="fire" heat={gHeat} /> · {TEAM.ice.icon} בקרח שומעים <BandWord team="ice" heat={gHeat} />
              </span>
            )}
        </div>
        {samples.length > 0 && (
          <table className="preview-table">
            <thead><tr><th>ניחוש</th><th>קרבה</th><th>🔥 באש שומעים</th><th>❄ בקרח שומעים</th></tr></thead>
            <tbody>
              {samples.map((s) => {
                const h = teamNumberHeat(s, ans);
                return (
                  <tr key={s} className={s === ans ? 'exact' : ''}>
                    <td>{fmtNum(s)}{u}</td>
                    <td>{Math.round(h * 100)}%</td>
                    <td><BandWord team="fire" heat={h} /></td>
                    <td><BandWord team="ice" heat={h} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        <p className="hint" style={{ margin: '6px 0 0' }}>
          הקרבה = 1 − המרחק מהתשובה ÷ התשובה (כמו בבום). בקרח המילים הפוכות: מתקרבים = "קפוא". על המסך לא מוצגים הניחושים עצמם – רק המילים.
        </p>
      </div>

      <TeamRoundFields form={form} setForm={setForm} err={err} />

      <div className="team-foot">
        <p className="hint team-explain">
          <b>איך זה עובד:</b> האולם מחולק לשתי קבוצות – 🔥 אש ו-❄ קרח. כל אחד מקיש ניחוש שוב ושוב, ושומע מילה אחת: רותח / חם / פושר / קר / קפוא.
          מי שפוגע בדיוק – לוקח את הסבב לקבוצה שלו. נגמר הזמן – מנצחת הקבוצה שהגיעה הכי קרוב.
          הנקודות נכנסות לטבלת הערב בלבד – זו לא שאלת הדחה.
        </p>
        <TeamDemoButton form={form} problem={problem || (!form.text.trim() ? 'כתבו קודם את נוסח השאלה' : '')} />
      </div>
    </fieldset>
  );
}

function TeamWordFields({ form, setForm, err }) {
  const [seed, setSeed] = useState(7);
  const setF = (patch) => setForm((f) => ({ ...f, ...patch }));
  const w = cleanWord(form.word);
  const problem = teamWordProblem(form.word, form.decoys);
  const saveErr = err?.at === 'word';  // ניסיון שמירה נכשל בגלל המילה או המסיחים
  const wordOk = w && !teamWordProblem(form.word, '');
  const letters = [...w].map(baseLetter);
  const uniq = new Set(letters).size;
  const repeated = [...new Set(letters.filter((l, i) => letters.indexOf(l) !== i))];
  const finals = [...w].filter((ch) => baseLetter(ch) !== ch);
  const room = Math.max(0, 9 - uniq);
  // קוד התשובה: הבעיה בו (רק כשהמילה והמסיחים תקינים); קוד תקין – הלוח בתצוגה מסודר לפיו
  const code = cleanCode(form.code);
  const codeProblem = wordOk && !problem ? teamCodeProblem(w, code) : '';
  const codeSaveErr = err?.at === 'code';
  const fixed = Boolean(wordOk && !problem && code && !codeProblem);
  const preview = wordOk ? teamPreviewTiles(w, problem ? '' : form.decoys, seed, fixed ? code : '') : null;
  const autoN = preview ? preview.tiles.filter((t) => t.kind === 'auto').length : 0;
  return (
    <fieldset className="options team-fields team-word-fields">
      <legend>
        🔤 המילה והלוח
        <span className="legend-hint"> · 9 אותיות על המסך, אות לכל מקש. מקישים את הספרות לפי סדר האותיות של המילה</span>
      </legend>
      <div className="team-word-grid">
        <div className="team-word-in">
          <div className="field">
            <label htmlFor="f_word">המילה</label>
            <input
              type="text" id="f_word" dir="auto" className="team-word-input" maxLength={12} value={form.word} placeholder="למשל: גחלת · FIRE"
              aria-invalid={(Boolean(w) && !wordOk) || invalid(err, 'f_word')} onChange={(e) => setF({ word: e.target.value })}
            />
            <p className="hint">{TEAM_Q.WORD_MIN}–{TEAM_Q.WORD_MAX} אותיות – בעברית או באנגלית (באנגלית המשבצות על המסך משמאל לימין).</p>
          </div>
          <div className="field">
            <label htmlFor="f_decoys">אותיות מסיחות (לא חובה)</label>
            <input
              type="text" id="f_decoys" dir="auto" value={form.decoys} maxLength={20} onChange={(e) => setF({ decoys: e.target.value })}
              aria-invalid={invalid(err, 'f_decoys')}
              placeholder={`${wordOk ? `עד ${room} אותיות, ` : ''}למשל: ${isLatinWord(w) ? 'XQZ' : 'שרמקנ'}`}
            />
            <p className="hint">אותיות נוספות ללוח, כדי לבלבל. מה שחסר עד 9 – המערכת תשלים. אסור אות שנמצאת במילה.</p>
          </div>
          {/* הבעיה מוצגת כבר בזמן ההקלדה; מילה ריקה – רק אחרי ניסיון שמירה. data-save-err – אליה גוללים */}
          {(w || saveErr) && problem && (
            <p key={saveErr ? err.seq : 'live'} className="field-error" role="alert" data-save-err={saveErr || undefined}>⚠ {problem}</p>
          )}
          <div className="field">
            <label htmlFor="f_code">קוד התשובה (לא חובה)</label>
            <input
              type="text" id="f_code" dir="ltr" inputMode="numeric" className="team-code-input" maxLength={12} value={form.code}
              onChange={(e) => setF({ code: e.target.value })} aria-invalid={Boolean(codeProblem) || invalid(err, 'f_code')}
              placeholder={preview ? `למשל: ${preview.keys.join('')}` : 'למשל: 3175'}
            />
            <p className="hint">הספרות שמקישים למילה הנכונה – ספרה 1–9 לכל אות, לפי הסדר (אות שחוזרת – אותה ספרה). האותיות של המילה יעמדו על המקשים האלה בכל משחק. ריק – הסידור אקראי בכל משחק.</p>
          </div>
          {(codeProblem || (codeSaveErr && err.msg)) && (
            <p key={codeSaveErr ? err.seq : 'live-code'} className="field-error" role="alert" data-save-err={codeSaveErr || undefined}>⚠ {codeProblem || err.msg}</p>
          )}
          {wordOk && repeated.length > 0 && (
            <p className="soft-info">ℹ האות {repeated.join(', ')} חוזרת במילה – זה מותר: מקישים את אותה ספרה פעמיים.</p>
          )}
          {wordOk && finals.length > 0 && (
            <p className="soft-info">ℹ אות סופית ({finals.join(' ')}) מוצגת על הלוח בצורה הרגילה ({finals.map(baseLetter).join(' ')}).</p>
          )}
        </div>
        <div className="team-keypad-wrap">
          <div className="team-keypad" dir="ltr" aria-label="תצוגה מקדימה של הלוח במסך">
            {(preview ? preview.tiles : Array.from({ length: 9 }, () => null)).map((t, i) => (
              <div key={i} className={`tk-tile ${t ? `is-${t.kind}` : 'is-empty'}`} title={t?.kind === 'auto' ? 'המערכת תשלים' : t?.kind === 'word' ? 'אות מהמילה' : t ? 'אות מסיחה' : undefined}>
                <span className="tk-key">{i + 1}</span>
                <b>{t ? t.l : '?'}</b>
              </div>
            ))}
          </div>
          {preview ? (
            <>
              <p className="tk-code">כאן מקישים: <b dir="ltr">{preview.keys.join(' ')}</b>{fixed && <span className="tk-fixed"> 📌 קבוע</span>}</p>
              {fixed ? (
                <p className="hint tk-note">
                  האותיות של המילה תמיד על המקשים האלה. שאר האותיות – בסדר אקראי בכל משחק.{' '}
                  <button type="button" className="link-btn" onClick={() => setSeed((s) => s + 1)}>🔀 סידור אחר לשאר</button>
                  {' · '}
                  <button type="button" className="link-btn" onClick={() => setF({ code: '' })}>✕ בלי קוד (הכול אקראי)</button>
                </p>
              ) : (
                <p className="hint tk-note">
                  {code ? 'הקוד לא תקין – הלוח כאן בלי הקוד. ' : 'לדוגמה – במשחק הסידור אקראי. '}
                  <button type="button" className="link-btn" onClick={() => setSeed((s) => s + 1)}>🔀 סידור אחר</button>
                  {!problem && (
                    <>
                      {' · '}
                      <button type="button" className="link-btn" onClick={() => setF({ code: preview.keys.join('') })} title="הקוד של הסידור הזה נכתב בשדה 'קוד התשובה', ואותיות המילה יישארו על המקשים האלה בכל משחק">📌 לקבוע את הסידור הזה</button>
                    </>
                  )}
                </p>
              )}
              <p className="tk-legend">
                <span className="tk-sw is-word" /> מהמילה
                {' '}<span className="tk-sw is-decoy" /> מסיחים שלכם
                {autoN > 0 && <>{' '}<span className="tk-sw is-auto" /> המערכת תשלים ({autoN})</>}
              </p>
            </>
          ) : <p className="hint tk-note">כתבו מילה כדי לראות את הלוח</p>}
        </div>
      </div>

      <TeamRoundFields form={form} setForm={setForm} err={err} word />

      <div className="team-foot">
        <p className="hint team-explain">
          <b>איך זה עובד:</b> על המסך הרמז ומשבצות ריקות, ומתחתן 9 אותיות בסידור מקשי הטלפון. כל אחד מקיש ספרות לפי סדר האותיות (בדיוק כמספר האותיות – נשלח לבד),
          ושומע כמה הוא קרוב: אות במקום הנכון שווה נקודה, אות שבמילה אבל לא במקומה – חצי. 🔥 באש מחפשים חום, ❄ בקרח – קור.
          מי שמקיש את המילה המדויקת – לוקח את הסבב לקבוצה שלו. נגמר הזמן – מנצחת הקבוצה שהגיעה הכי קרוב. לא שאלת הדחה – הנקודות לטבלת הערב בלבד.
        </p>
        <TeamDemoButton form={form} problem={problem || (!form.text.trim() ? 'כתבו קודם את הרמז' : '')} />
      </div>
    </fieldset>
  );
}

// ---------- מדיה מצורפת: תמונה / וידאו / אודיו – עד קובץ אחד לכל מועד (לפני / עם השאלה / אחרי) ----------
// form.media הוא מערך [{file, kind, url, name, mode, sec, caption}]. אפשר את שלושת המועדים יחד
export const toMediaList = (m) => (Array.isArray(m) ? m : m ? [m] : [])
  .filter((x) => x && x.file).map((x) => ({ ...x, mode: x.mode || 'with' }));

function MediaFields({ form, setForm, isBoom }) {
  const list = toMediaList(form.media);
  // בבום: קובץ אחד בלבד, שמוצג תמיד לפני הבום
  const slots = isBoom ? MEDIA_MODES.filter((o) => o.k === 'before') : MEDIA_MODES;
  const slotMedia = (k) => (isBoom ? list[0] || null : list.find((m) => m.mode === k) || null);
  const setSlot = (k, patch) => setForm((f) => {
    const cur = toMediaList(f.media);
    const mine = isBoom ? cur[0] : cur.find((m) => m.mode === k);
    const rest = cur.filter((m) => m !== mine);
    if (patch === null) return { ...f, media: rest };
    const next = { ...(mine || {}), ...patch, mode: k };
    return { ...f, media: [...rest, next].sort((a, b) => MEDIA_ORDER[a.mode] - MEDIA_ORDER[b.mode]) };
  });
  const count = list.length;

  return (
    <fieldset className="options media-fields">
      <legend>מדיה (לא חובה) · תמונה, וידאו או אודיו{count ? ` · ${count} ${count === 1 ? 'קובץ' : 'קבצים'}` : ''}</legend>
      <p className="hint" style={{ marginTop: 0 }}>
        {isBoom
          ? 'בשאלת בום המדיה מוצגת תמיד לפני הבום.'
          : 'אפשר לצרף קובץ לכל אחד מהמועדים – לפני השאלה, בזמן השאלה ואחריה – או לכמה מהם יחד.'}
      </p>
      <div className="media-slots">
        {slots.map((o) => (
          <MediaSlot key={o.k} slot={o} m={slotMedia(o.k)} onChange={(patch) => setSlot(o.k, patch)} />
        ))}
      </div>
    </fieldset>
  );
}

const MEDIA_ORDER = { before: 0, with: 1, after: 2 };
const MEDIA_MAX_BYTES = 500 * 1024 * 1024; // כמו בשרת (routes/questions.js)
const STALL_MS = 45 * 1000;                // בלי שום התקדמות זמן כזה – ההעלאה נחשבת תקועה

// העלאת קובץ מדיה עם דיווח התקדמות (fetch לא מדווח על התקדמות העלאה).
// onProgress(0–100). נכשל אם אין התקדמות STALL_MS, כדי שהכפתור לא יישאר על "מעלה…" בלי סוף.
// מחזיר { promise, abort }
function uploadMedia(file, onProgress) {
  const xhr = new XMLHttpRequest();
  let stall = null;
  let aborted = false;
  const promise = new Promise((resolve, reject) => {
    const fail = (msg) => { clearTimeout(stall); reject(new Error(msg)); };
    const arm = () => {
      clearTimeout(stall);
      stall = setTimeout(() => { xhr.abort(); fail('ההעלאה נתקעה – אין חיבור יציב לשרת. נסי שוב, או מרשת אחרת'); }, STALL_MS);
    };
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100)); arm(); };
    xhr.upload.onload = () => { onProgress(100); arm(); }; // הקובץ נשלח – מחכים לתשובת השרת
    xhr.onload = () => {
      clearTimeout(stall);
      let data = {};
      try { data = JSON.parse(xhr.responseText); } catch { /* תשובה שאינה JSON */ }
      if (xhr.status >= 200 && xhr.status < 300) resolve(data);
      else if (xhr.status === 401) reject(new Error('פג תוקף הכניסה. יש להתחבר מחדש'));
      else if (xhr.status === 413) reject(new Error('הקובץ גדול מדי'));
      else reject(new Error(data.error || 'העלאת הקובץ נכשלה'));
    };
    xhr.onerror = () => fail('ההעלאה נכשלה – בעיית חיבור לשרת. נסי שוב, או מרשת אחרת');
    xhr.onabort = () => { if (aborted) fail('ההעלאה בוטלה'); };
    xhr.open('POST', '/api/questions/media');
    const fd = new FormData();
    fd.append('file', file);
    xhr.send(fd);
    arm();
  });
  return { promise, abort: () => { aborted = true; xhr.abort(); } };
}

function MediaSlot({ slot, m, onChange }) {
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [err, setErr] = useState('');
  const fileRef = useRef(null);
  const job = useRef(null);
  const capId = `media_caption_${slot.k}`;

  // יציאה מהטופס באמצע העלאה – מבטלים אותה
  useEffect(() => () => job.current?.abort(), []);

  const upload = async (file) => {
    if (!file) return;
    setErr('');
    if (file.size > MEDIA_MAX_BYTES) {
      setErr('הקובץ גדול מדי (עד 500MB). כדאי לכווץ או לקצר את הסרטון');
      if (fileRef.current) fileRef.current.value = '';
      return;
    }
    setBusy(true);
    setProgress(0);
    const j = uploadMedia(file, setProgress);
    job.current = j;
    try {
      const r = await j.promise;
      onChange({ file: r.file, kind: r.kind, url: r.url, name: r.name, sec: r.kind === 'image' ? m?.sec || 0 : 0 });
    } catch (e) {
      if (job.current === j) setErr(e.message);
    } finally {
      if (job.current === j) {
        job.current = null;
        setBusy(false);
        if (fileRef.current) fileRef.current.value = '';
      }
    }
  };

  const progressBar = busy && (
    <div className="media-progress" role="status">
      <progress max="100" value={progress} aria-label="התקדמות ההעלאה" style={{ flex: 1 }} />
      <small>{progress < 100 ? `${progress}%` : 'שומר…'}</small>
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => job.current?.abort()}>ביטול</button>
    </div>
  );

  return (
    <div className={`media-slot ${m ? 'has-file' : ''}`}>
      <div className="media-slot-head">
        <b>{slot.icon} {slot.label}</b>
        <small>{slot.desc}</small>
        {!m && (
          <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => fileRef.current?.click()}>
            {busy ? `מעלה… ${progress}%` : '📎 בחירת קובץ'}
          </button>
        )}
      </div>
      {progressBar}
      {err && <div className="alert alert-error">{err}</div>}
      <input
        ref={fileRef} type="file" hidden accept="image/*,video/*,audio/*"
        onChange={(e) => upload(e.target.files?.[0])}
      />
      {m && (
        <>
          <div className="media-row">
            <div className="media-preview">
              {m.kind === 'image' && <img src={m.url} alt="" />}
              {m.kind === 'video' && <video src={m.url} controls preload="metadata" />}
              {m.kind === 'audio' && <audio src={m.url} controls preload="metadata" />}
            </div>
            <div className="media-info">
              <b>{MEDIA_KIND_NAME[m.kind] || 'קובץ'}</b>{m.name ? <small> · {m.name}</small> : null}
              <div className="media-actions">
                <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => fileRef.current?.click()}>
                  {busy ? `מעלה… ${progress}%` : 'החלפה'}
                </button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => onChange(null)}>הסרה</button>
              </div>
            </div>
          </div>
          <label style={{ marginTop: 10 }} htmlFor={capId}>משפט שיופיע על המסך (לא חובה)</label>
          <input
            id={capId} type="text" maxLength={140} value={m.caption || ''}
            placeholder="למשל: שימו לב לפרט הקטן בפינה…"
            onChange={(e) => onChange({ caption: e.target.value })}
          />
          <p className="hint">כתובית בתחתית התמונה / הסרטון. {(m.caption || '').length}/140</p>
          {m.kind === 'image' && (
            <>
              <label style={{ marginTop: 10 }}>כמה זמן התמונה מוצגת?</label>
              <div className="presets media-secs">
                {MEDIA_SECS.map((s) => (
                  <button
                    type="button" key={s} className={(Number(m.sec) || 0) === s ? 'on' : ''}
                    onClick={() => onChange({ sec: s })}
                  >{s ? `${s} שנ׳` : 'ללא הגבלה'}</button>
                ))}
                <input
                  type="number" min="0" max="120" className="pct-input" aria-label="שניות"
                  value={m.sec || ''} placeholder="שניות"
                  onChange={(e) => onChange({ sec: Math.max(0, Math.min(120, Math.round(Number(e.target.value) || 0))) })}
                />
              </div>
              <p className="hint">
                {Number(m.sec) > 0
                  ? `על המסך יופיע טיימר, ואחרי ${m.sec} שניות התמונה תיעלם.${slot.k === 'with' ? ' השחקנים ימשיכו לענות בלי לראות אותה – מתאים לשאלות זיכרון.' : ''}`
                  : 'התמונה תישאר על המסך עד הלחיצה הבאה של המנחה.'}
              </p>
            </>
          )}
        </>
      )}
    </div>
  );
}
