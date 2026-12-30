import SearchField from './SearchField.jsx';
import { useMemo, useState } from 'react';
import { optLabel } from '../admin/optLabel.js';
import {
  BANK_TYPES, DIFFICULTY, MINES, MINES_TURNS, QTYPES, SCALES, baseType, fmtNum, hottestFirst, typeOf,
} from '../admin/heat.js';
import { HeatChip, TypeBadge } from './HeatChip.jsx';
import MultiSelect, { ALL, isAll, multiMatch, optionsOf } from './MultiSelect.jsx';
import SelectStrip from './SelectStrip.jsx';
import BulkBar from './BulkBar.jsx';

// רשימת שאלות – אותו סינון, אותה טבלה ואותה בחירה מרובה בכל המקומות:
// המאגר האישי (pages/Questions.jsx), רשימות הרעיונות (pages/Ideas.jsx), ובניהול – המאגר הכללי, רשימת שאלות והעתקה לרשימה.

const KIND_ICON = { image: '🖼', video: '🎬', audio: '🔊' };
// תקציר התשובה לפי סוג השאלה
export function OptionChips({ question }) {
  if (question.needs_edit && !hasAnswer(question)) return null;   // עוד אין תשובה – הסימון ליד הנוסח מסביר
  const type = baseType(question.type);
  const options = question.options || [];
  if (type === 'poll') {
    const ask = Number(question.ask_option) || 1;
    return (
      <div className="opt-chips">
        {options.map((o, i) => (
          <span key={i} className={`poll-chip ${i + 1 === ask ? 'asked' : ''}`} title={i + 1 === ask ? 'שואלים עליה בשלב ההערכה' : undefined}>
            {i + 1 === ask && '★ '}{o.text}
          </span>
        ))}
      </div>
    );
  }
  if (type === 'number') {
    const sc = SCALES[question.scale] || SCALES.percent;
    const tol = question.tolerance ?? sc.def;
    const tolText = question.scale === 'log' ? `K=${tol}` : question.scale === 'linear' ? `טווח ${tol}` : `T=${tol}%`;
    return (
      <div className="opt-chips">
        <span className="answer-chip">✓ {fmtNum(question.answer_value)}{question.unit ? ` ${question.unit}` : ''}</span>
        <span className="poll-chip">סולם {sc.label} · {tolText}</span>
        {question.range_min != null && question.range_max != null && (
          <span className="team-chip is-meta">רמז: בין {fmtNum(question.range_min)} ל-{fmtNum(question.range_max)}</span>
        )}
      </div>
    );
  }
  if (type === 'mines') {
    // תקציר: כמה נכונות וכמה מוקשים במאגר (הרשימה המלאה – במעבר עכבר), מתמודדים, סדר התורות והנקודות
    const safe = options.filter((c) => c.ok);
    const mines = options.filter((c) => !c.ok);
    const turns = MINES_TURNS[question.turn_mode] || MINES_TURNS.order;
    return (
      <div className="opt-chips">
        <span className="mines-chip is-ok" title={safe.map((c) => c.text).join(' · ')}>✓ {safe.length} נכונות</span>
        <span className="mines-chip is-mine" title={mines.map((c) => c.text).join(' · ')}>💣 {mines.length} מוקשים</span>
        <span className="mines-chip is-meta">👥 {question.players ?? MINES.PLAYERS} מתמודדים</span>
        <span className="mines-chip is-meta">{turns.icon} {turns.label}</span>
        <span className="answer-chip">🏆 {fmtNum(question.pool ?? MINES.POOL)} נק׳ לשורדים</span>
      </div>
    );
  }
  if (type === 'word') {
    // שאלת מילה: המילה, קוד התשובה (אם נקבע) והמסיחים
    return (
      <div className="opt-chips">
        <span className="answer-chip" dir="auto">🔤 {question.word || '—'}</span>
        {question.code && (
          <span className="team-chip is-meta" title="קוד התשובה קבוע: אותיות המילה תמיד על המקשים האלה">📌 מקישים <b dir="ltr">{question.code}</b></span>
        )}
        <span className="team-chip is-meta" title="אותיות נוספות ללוח. מה שחסר עד 9 – המערכת משלימה">
          מסיחים: {question.decoys ? [...question.decoys].join(' ') : 'המערכת תשלים'}
        </span>
      </div>
    );
  }
  if (type === 'boom') {
    return (
      <div className="opt-chips">
        <span className="answer-chip boom">
          {question.target != null ? `🎯 יעד ${question.target}` : '🎲 הגרלה אוטומטית'}
          {question.target_prime ? ' · ראשוני' : ''}
        </span>
      </div>
    );
  }
  return (
    <div className="opt-chips">
      {hottestFirst(options.map((o, i) => ({ ...o, text: `${o.media ? KIND_ICON[o.media.kind] : ''} ${optLabel(o, i)}`.trim() }))).map((o) => (
        <HeatChip key={o.n} percent={o.percent ?? 0} text={o.text} showName={false} className={`is-soft${o.percent >= 100 ? ' is-right' : ''}`} />
      ))}
    </div>
  );
}

// שאלה אישית שהלקוח צריך להשלים (needs_edit): האם כבר יש בה תשובה (לדוגמה)
const hasAnswer = (q) => {
  const t = baseType(q.type);
  if (t === 'number') return q.answer_value != null;
  if (t === 'word') return Boolean(q.word);
  if (t === 'boom') return q.target != null;
  return (q.options || []).some((o) => (t === 'poll' ? true : o.percent > 0));
};
export const EditMark = ({ q, short = false }) => (q.needs_edit
  ? <span className="needs-edit" title="שאלה אישית: צריך להשלים בה את התשובה לפני שמתחילים לשחק">✎ {short ? 'להשלים תשובה' : 'צריך להשלים תשובה לפני המשחק'}</span> : null);

// כל הטקסט שאפשר לחפש בו: הנוסח, התשובות, המילה, המספר והקטגוריה
const haystack = (q) => [q.text, q.word, q.answer_value, q.unit, q.category, ...(q.options || []).map((o) => o.text)].filter((x) => x != null).join(' ');

// הסינון בדפדפן: { filter (ל-QuestionToolbar), shown }
export function useQuestionFilter(items) {
  const [search, setSearch] = useState('');
  const [type, setType] = useState('');
  const [cat, setCat] = useState(ALL);
  const [difficulty, setDifficulty] = useState(ALL);
  const [open, setOpen] = useState(false);
  const cats = useMemo(() => [...new Set((items || []).map((q) => q.category).filter(Boolean))].sort(), [items]);
  const s = search.trim();
  const shown = useMemo(() => (items || []).filter((q) => (!type || baseType(q.type) === type) && multiMatch(cat, q.category) && (!open || q.needs_edit)
    && multiMatch(difficulty, String(q.difficulty)) && (!s || haystack(q).includes(s))), [items, type, cat, open, difficulty, s]);
  return {
    shown,
    on: Boolean(s || type || !isAll(cat) || !isAll(difficulty) || open),
    filter: { found: shown.length, search, setSearch, type, setType, cat, setCat, cats, difficulty, setDifficulty, open, setOpen, openCount: (items || []).filter((q) => q.needs_edit).length },
  };
}

// שורת הסינון. found – כמה מוצגות, אם המסך מסנן עוד. children – מסננים נוספים של המסך (למשל משחק או רשימה)
export function QuestionToolbar({ filter: f, plain = false, found, children }) {
  return (
    <div className={plain ? 'toolbar compact' : 'card toolbar'}>
      <SearchField placeholder="חיפוש בשאלות ובתשובות…" aria-label="חיפוש בשאלות ובתשובות" value={f.search} onChange={f.setSearch} found={found ?? f.found} />
      <div className="seg" role="radiogroup" aria-label="סוג">
        {[['', 'הכול'], ...BANK_TYPES.map((t) => [t, `${QTYPES[t].icon} ${QTYPES[t].label}`])].map(([v, l]) => (
          <button
            key={v} type="button" role="radio" aria-checked={f.type === v} className={f.type === v ? 'on' : ''} onClick={() => f.setType(v)}
            title={v === 'number' || v === 'word' ? 'שאלה אחת – במשחק בוחרים לה בום / ניחוש אישי / ניחוש קבוצתי' : undefined}
          >{l}</button>
        ))}
      </div>
      <MultiSelect options={f.cats} value={f.cat} onChange={f.setCat} all="כל הקטגוריות" many="קטגוריות" />
      <MultiSelect options={optionsOf(DIFFICULTY)} value={f.difficulty} onChange={f.setDifficulty} all="כל רמות הקושי" many="רמות" />
      {children}
      {(f.openCount > 0 || f.open) && (
        <button type="button" className={`chip-btn ${f.open ? 'is-on' : ''}`} aria-pressed={f.open} onClick={() => f.setOpen(!f.open)}
          title="רק שאלות אישיות שמחכות לתשובה">✎ להשלמה<b>{f.openCount}</b></button>
      )}
    </div>
  );
}

// הטבלה. items – מה שמוצג אחרי הסינון; all – כל השאלות (כדי שמה שסומן יישאר מסומן גם אחרי שינוי הסינון).
// sel / setSel – המסומנות. bulk – { endpoint, remove, categories, onDone }: שינוי מרוכז ומחיקה למסומנות; tools(selected) – פעולות נוספות עליהן.
// marks(q) – תגיות ליד הנוסח; notes(q) – שורה מתחת לתשובות; actions(q) – הכפתורים בסוף השורה. page – כמה להציג בכל פעם
export default function QuestionTable({ items, all = items, count, loading = false, sel, setSel, bulk = null, tools = null, hint = '', marks = null, notes = null, actions = null, page = 100, empty = 'לא נמצאו שאלות.' }) {
  const [limit, setLimit] = useState(page);
  const shown = items.slice(0, limit);
  const allOn = items.length > 0 && items.every((q) => sel.has(q.id));
  const selected = all.filter((q) => sel.has(q.id));
  const toggle = (id) => setSel((cur) => { const n = new Set(cur); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const toggleAll = () => setSel((cur) => {
    const n = new Set(cur);
    items.forEach((q) => { if (allOn) n.delete(q.id); else n.add(q.id); });
    return n;
  });
  const clear = () => setSel(new Set());
  return (
    <div className="card table-card">
      <SelectStrip
        count={selected.length} label={selected.length === 1 ? 'שאלה אחת מסומנת' : `${selected.length} שאלות מסומנות`} onClear={clear}
        idle={loading ? 'טוען…' : count ?? `${items.length} שאלות`} hint={hint}
      >
        {(bulk || tools) && selected.length > 0 && (bulk
          ? <BulkBar selected={selected} {...bulk} onDone={() => { clear(); bulk.onDone(); }}>{tools?.(selected)}</BulkBar>
          : tools(selected))}
      </SelectStrip>
      <div className={`table-wrap q-table ${items.length ? '' : 'is-none'}`}>
        <table className="table">
          <thead>
            <tr>
              <th className="sel">
                <input type="checkbox" checked={allOn} onChange={toggleAll} disabled={!items.length} title={allOn ? 'ביטול הסימון' : 'סימון כל השאלות המוצגות'} aria-label="סימון כל המוצגות" />
              </th>
              <th>#</th><th>סוג</th><th>שאלה ותשובות</th><th>קטגוריה</th><th>קושי</th><th>זמן</th>{actions && <th />}
            </tr>
          </thead>
          <tbody>
            {shown.map((q, i) => (
              <tr key={q.id} className={sel.has(q.id) ? 'is-selected' : ''}>
                <td className="sel"><input type="checkbox" checked={sel.has(q.id)} onChange={() => toggle(q.id)} aria-label={`סימון שאלה ${i + 1}`} /></td>
                <td className="num" title={`מזהה פנימי: ${q.id}`}>{i + 1}</td>
                <td><TypeBadge type={baseType(q.type)} /></td>
                <td>
                  <div className="q-text">{q.text} <EditMark q={q} />{marks?.(q)}</div>
                  <OptionChips question={q} />
                  {notes?.(q)}
                </td>
                <td>{q.category && <span className="badge badge-cat">{q.category}</span>}</td>
                <td><span className={`badge badge-d${q.difficulty}`}>{DIFFICULTY[q.difficulty]}</span></td>
                <td className="num nowrap" title={typeOf(q.type) === 'mines' ? 'זמן לכל תור' : undefined}>
                  {typeOf(q.type) === 'boom' ? '—' : typeOf(q.type) === 'mines' ? `${q.time_limit_sec}״ לתור` : `${q.time_limit_sec}״`}
                </td>
                {actions && <td className="row-actions">{actions(q)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
        {!loading && !items.length && <div className="empty">{empty}</div>}
      </div>
      {items.length > limit && (
        <div className="table-more"><button type="button" className="btn btn-outline btn-sm" onClick={() => setLimit((n) => n + page)}>עוד שאלות ({items.length - limit})</button></div>
      )}
    </div>
  );
}
