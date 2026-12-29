import { optLabel } from '../admin/optLabel.js';
import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { useToast } from '../components/Toast.jsx';
import { useConfirm } from '../components/ConfirmDialog.jsx';
import QuestionForm from '../components/QuestionForm.jsx';
import ImportDialog from '../components/ImportDialog.jsx';
import CategoryMulti, { catMatch } from '../components/CategoryMulti.jsx';
import { removeDraft, useDrafts } from '../components/drafts.js';
import { HeatChip, TypeBadge } from '../components/HeatChip.jsx';
import BulkBar from '../components/BulkBar.jsx';
import {
  BANK_TYPES, DIFFICULTY, MINES, MINES_TURNS, QTYPES, SCALES, baseType, fmtNum, hottestFirst, minesDemoUrl, teamDemoUrl, typeOf,
} from '../admin/heat.js';

export { DIFFICULTY };

const KIND_ICON = { image: '🖼', video: '🎬', audio: '🔊' };
// תקציר התשובה לפי סוג השאלה
export function OptionChips({ question }) {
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

export default function Questions() {
  const toast = useToast();
  const confirm = useConfirm();
  const [filters, setFilters] = useState({ q: '', type: '' });
  const [catSel, setCatSel] = useState([]); // קטגוריות שנבחרו – ריק = הכל
  const [difficulty, setDifficulty] = useState('');
  const [search, setSearch] = useState('');
  const [data, setData] = useState({ total: 0, items: [] });
  const [loaded, setLoaded] = useState(false);
  const [categories, setCategories] = useState([]);
  const [editing, setEditing] = useState(null); // null = סגור, {} = חדשה, שאלה = עריכה
  const [importOpen, setImportOpen] = useState(false);
  const [sel, setSel] = useState(() => new Set()); // שאלות מסומנות לעריכה מרוכזת
  // כפילויות (docs/SPEC-duplicates.md): sameText – מוצגות רק השאלות בנוסח הזה; repeats – רק נוסחים שחוזרים
  const [sameText, setSameText] = useState(null);
  const [repeats, setRepeats] = useState(false);
  const drafts = useDrafts();

  // חיפוש עם השהיה קצרה כדי לא לפנות לשרת בכל הקשה
  useEffect(() => {
    const t = setTimeout(() => setFilters((f) => ({ ...f, q: search })), 250);
    return () => clearTimeout(t);
  }, [search]);

  const reload = useCallback(async () => {
    const [list, cats] = await Promise.all([
      api('/api/questions?' + new URLSearchParams(sameText ? { text: sameText } : filters)),
      api('/api/questions/categories'),
    ]);
    setData(list);
    setCategories(cats);
    setLoaded(true);
  }, [filters, sameText]);

  useEffect(() => { reload().catch((e) => toast(e.message, 'error')); }, [reload, toast]);

  const handleDelete = async (q) => {
    if (!(await confirm({ title: 'למחוק את השאלה?', text: `"${q.text}"`, ok: 'מחק', tone: 'danger' }))) return;
    try {
      await api(`/api/questions/${q.id}`, { method: 'DELETE' });
      toast('השאלה נמחקה');
      reload();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  // שאלה אחת במקום כמה: הגרסה id נשארת, השאר לארכיון, והמשחקים עוברים אליה
  const keepOnly = async (id, ids) => {
    try {
      const r = await api(`/api/questions/${id}/keep`, { method: 'POST', body: { ids } });
      const busy = r.busy.length ? ` · ${r.busy.length} לא אוחדו: ${[...new Set(r.busy.map((b) => b.reason))].join(', ')}` : '';
      toast(`${r.merged ? 'נשארה שאלה אחת' : 'לא היה מה לאחד'}${busy}`, r.busy.length ? 'error' : undefined);
    } catch (err) {
      toast(err.message, 'error');
    }
  };
  const keepThis = async (q) => {
    const ids = data.items.filter((x) => x.id !== q.id && x.text === q.text && x.type === q.type && x.owner_id === q.owner_id).map((x) => x.id);
    if (!(await confirm({
      title: 'להשאיר רק את הגרסה הזו?', ok: 'להשאיר רק אותה',
      text: `${ids.length === 1 ? 'הגרסה השנייה תעבור' : `${ids.length} הגרסאות האחרות יעברו`} לארכיון, ומשחקים שעוד לא שוחקו יקבלו את הגרסה הזו. משחקים ששוחקו לא משתנים.`,
    }))) return;
    await keepOnly(q.id, ids);
    setSameText(null);
    reload();
  };

  const handleSaved = async (isNew, saved) => {
    // לשאלה שנערכה היו עותקים זהים: בלי העדכון הזה הם היו נשארים בגרסה הישנה, והמאגר היה מציג את השאלה פעמיים
    const root = editing?.twin_of || editing?.id;
    const ids = !isNew && editing?.twins > 0 ? data.items.filter((x) => x.id !== editing.id && (x.twin_of || x.id) === root).map((x) => x.id) : [];
    setEditing(null);
    toast(isNew ? 'השאלה נוספה למאגר' : 'השאלה עודכנה');
    if (ids.length && saved && await confirm({
      title: ids.length === 1 ? 'לשאלה הזו היה עוד עותק זהה' : `לשאלה הזו היו עוד ${ids.length} עותקים זהים`,
      text: 'להשאיר במאגר רק את השאלה המעודכנת? העותקים הישנים יעברו לארכיון, ומשחקים שעוד לא שוחקו יקבלו את העדכון.',
      ok: 'להשאיר רק את המעודכנת', cancel: 'להשאיר את כולן',
    })) await keepOnly(saved.id, ids);
    reload();
  };

  const deleteDraft = async (d) => {
    if (!(await confirm({ title: 'למחוק את הטיוטה?', text: d.form?.text ? `"${d.form.text}"` : 'טיוטה ללא נוסח', ok: 'מחק', tone: 'danger' }))) return;
    removeDraft(d.did);
    toast('הטיוטה נמחקה');
  };

  const toggleSel = (id) => setSel((cur) => { const n = new Set(cur); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  // כל השאלות בנוסח הזה (מהתג "⧉ N פעמים")
  const openSame = (text) => {
    setSameText(text);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // איחוד עותקים זהים לגמרי: בתצוגת נוסח אחד – רק שלו; אחרת – כל המאגר
  const mergeTwins = async (extra) => {
    const ok = await confirm({
      title: 'לאחד את העותקים הזהים?',
      text: `${extra === 1 ? 'עותק אחד יעבור' : `${extra} עותקים יעברו`} לארכיון, ומכל שאלה תישאר אחת – הוותיקה. `
        + 'משחקים שהשתמשו בעותקים יעברו אליה, בלי שום שינוי בתוכן או בתוצאות. אפשר לשחזר מהארכיון.',
      ok: 'איחוד',
    });
    if (!ok) return;
    try {
      const r = await api('/api/questions/merge', { method: 'POST', body: sameText ? { ids: data.items.map((q) => q.id) } : {} });
      const busy = r.busy.length ? ` · ${r.busy.length} לא אוחדו: ${[...new Set(r.busy.map((b) => b.reason))].join(', ')}` : '';
      toast(`${r.merged === 1 ? 'אוחד עותק אחד' : `אוחדו ${r.merged} עותקים`}${busy}`, r.busy.length ? 'error' : undefined);
      reload();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const { total } = data;
  const dupSum = data.dups || { texts: 0, extra: 0 };
  // סינון קטגוריות (בחירה מרובה) ורמת קושי בצד הלקוח (השרת מסנן לפי טקסט וסוג).
  // נוסח אחד – כל השאלות בו, בלי סינון. "חוזרות" – רק נוסחים שחוזרים, מקובצים לפי הנוסח
  let items = sameText ? data.items
    : data.items.filter((q) => catMatch(catSel, q) && (!difficulty || String(q.difficulty) === difficulty) && (!repeats || q.same_text > 1));
  if (repeats && !sameText) items = [...items].sort((a, b) => a.text.localeCompare(b.text, 'he') || a.id - b.id);
  // עותקים מיותרים בתצוגה (בנוסח אחד) / בכל המאגר
  const extra = sameText ? data.items.filter((q) => q.twin_of).length : dupSum.extra;
  const shownIds = items.map((q) => q.id);
  const allShownSel = shownIds.length > 0 && shownIds.every((id) => sel.has(id));
  const toggleAllShown = () => setSel((cur) => {
    const n = new Set(cur);
    if (allShownSel) shownIds.forEach((id) => n.delete(id)); else shownIds.forEach((id) => n.add(id));
    return n;
  });
  const selected = data.items.filter((q) => sel.has(q.id));
  const countText = !loaded ? 'טוען…'
    : sameText ? `${items.length} שאלות בנוסח הזה · ${total} במאגר`
    : items.length !== total ? `מוצגות ${items.length} מתוך ${total} שאלות`
    : `${total} שאלות במאגר`;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>מאגר השאלות</h1>
          <p className="subtitle">{countText}</p>
        </div>
        <div className="actions">
          <a className="btn btn-ghost" href="/api/questions/template.xlsx">הורדת תבנית לאקסל</a>
          <a className="btn btn-ghost" href="/api/questions/export.xlsx" download title="כל השאלות במאגר, בתבנית הייבוא – אפשר לייבא את הקובץ כמו שהוא למאגר אחר">ייצוא לאקסל</a>
          <button className="btn btn-outline" onClick={() => setImportOpen(true)}>ייבוא מקובץ</button>
          <button className="btn btn-primary" onClick={() => setEditing({})}>+ שאלה חדשה</button>
        </div>
      </div>

      {sameText ? (
        <div className="card toolbar dup-view">
          <span className="dup-view-t">⧉ כל השאלות בנוסח: <b>«{sameText}»</b></span>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => setSameText(null)}>✕ חזרה לכל המאגר</button>
        </div>
      ) : (
      <div className="card toolbar">
        <input
          type="search" placeholder="חיפוש בשאלות ובתשובות…"
          value={search} onChange={(e) => setSearch(e.target.value)}
        />
        <div className="seg" role="radiogroup" aria-label="סוג">
          {[['', 'הכול'], ...BANK_TYPES.map((t) => [t, `${QTYPES[t].icon} ${QTYPES[t].label}`])].map(([v, l]) => (
            <button
              key={v} type="button" role="radio" aria-checked={filters.type === v}
              className={filters.type === v ? 'on' : ''}
              title={v === 'number' || v === 'word' ? 'שאלה אחת – במשחק בוחרים לה בום / ניחוש אישי / ניחוש קבוצתי' : undefined}
              onClick={() => setFilters({ ...filters, type: v })}
            >{l}</button>
          ))}
        </div>
        <CategoryMulti categories={categories} value={catSel} onChange={setCatSel} />
        <select value={difficulty} onChange={(e) => setDifficulty(e.target.value)}>
          <option value="">כל רמות הקושי</option>
          {Object.entries(DIFFICULTY).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        {(dupSum.texts > 0 || repeats) && (
          <button
            type="button" className={`chip-btn ${repeats ? 'is-on' : ''}`} aria-pressed={repeats} onClick={() => setRepeats((v) => !v)}
            title="רק שאלות שהנוסח שלהן מופיע במאגר יותר מפעם אחת, מקובצות לפי הנוסח"
          >⧉ חוזרות<b>{dupSum.texts}</b></button>
        )}
      </div>
      )}

      {loaded && extra > 0 && (
        <div className="card dup-card">
          <div>
            <b>⧉ {extra === 1 ? 'עותק אחד מיותר' : `${extra} עותקים מיותרים`} של שאלות זהות לגמרי{sameText ? ' בנוסח הזה' : ' במאגר'}</b>
            <small>אותו נוסח, אותן תשובות, אותה קטגוריה ואותן הגדרות – כנראה ממשחק מוכן שהתקבל יותר מפעם אחת.</small>
          </div>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => mergeTwins(extra)}>איחוד העותקים</button>
        </div>
      )}

      {drafts.length > 0 && (
        <div className="card drafts-card">
          <h2>📝 טיוטות ({drafts.length}) <small>· שמורות במחשב הזה בלבד, ולא נכנסות למאגר ולמשחקים עד שמשלימים ושומרים</small></h2>
          <ul className="drafts-list">
            {drafts.map((d) => {
              const t = baseType(d.form?.type);
              return (
                <li key={d.did}>
                  <span className="draft-type">{QTYPES[t]?.icon}</span>
                  <span className="draft-text">
                    {d.form?.text?.trim() || <i>ללא נוסח</i>}
                    <small>{d.qid ? `עריכה של שאלה ${d.qid} · ` : ''}{new Date(d.savedAt).toLocaleString('he-IL', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })}</small>
                  </span>
                  <button className="btn btn-outline btn-sm" onClick={() => setEditing({ id: d.qid || undefined, _draft: d })}>המשך עריכה</button>
                  <button className="btn btn-ghost btn-sm" onClick={() => deleteDraft(d)}>מחיקה</button>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {selected.length > 0 && (
        <BulkBar
          selected={selected} categories={categories}
          onClear={() => setSel(new Set())}
          onDone={() => { setSel(new Set()); reload(); }}
        />
      )}

      <div className="card table-wrap q-table">
        <table className="table">
          <thead>
            <tr>
              <th className="sel">
                <input
                  type="checkbox" checked={allShownSel} onChange={toggleAllShown}
                  title={allShownSel ? 'ביטול הסימון' : 'סימון כל השאלות המוצגות – לשינוי זמן מענה, קושי או קטגוריה לכולן יחד'}
                  aria-label="סימון כל המוצגות"
                />
              </th>
              <th>#</th><th>סוג</th><th>שאלה ותשובות</th><th>קטגוריה</th><th>קושי</th><th>זמן</th><th />
            </tr>
          </thead>
          <tbody>
            {items.map((q, i) => (
              <tr key={q.id} className={sel.has(q.id) ? 'is-selected' : ''}>
                <td className="sel">
                  <input type="checkbox" checked={sel.has(q.id)} onChange={() => toggleSel(q.id)} aria-label={`סימון שאלה ${i + 1}`} />
                </td>
                <td className="num" title={`מזהה פנימי: ${q.id}`}>{i + 1}</td>
                <td><TypeBadge type={baseType(q.type)} /></td>
                <td>
                  <div className="q-text">
                    {q.text}
                    {q.same_text > 1 && !sameText && (
                      <button type="button" className="dup-chip" onClick={() => openSame(q.text)} title={`יש במאגר ${q.same_text} שאלות בנוסח הזה – לחיצה מציגה את כולן`}>
                        ⧉ {q.same_text} פעמים
                      </button>
                    )}
                    {q.twins > 0 && (
                      <span className="dup-chip is-twin" title="אותו נוסח, אותן תשובות, אותה קטגוריה ואותן הגדרות">
                        {q.twin_of ? 'עותק זהה' : q.twins === 1 ? 'יש לה עותק זהה' : `יש לה ${q.twins} עותקים זהים`}
                      </span>
                    )}
                  </div>
                  <OptionChips question={q} />
                </td>
                <td>{q.category && <span className="badge badge-cat">{q.category}</span>}</td>
                <td><span className={`badge badge-d${q.difficulty}`}>{DIFFICULTY[q.difficulty]}</span></td>
                <td className="num" style={{ whiteSpace: 'nowrap' }} title={typeOf(q.type) === 'mines' ? 'זמן לכל תור' : undefined}>
                  {typeOf(q.type) === 'boom' ? '—' : typeOf(q.type) === 'mines' ? `${q.time_limit_sec}״ לתור` : `${q.time_limit_sec}״`}
                </td>
                <td className="row-actions">
                  {typeOf(q.type) === 'mines' && (
                    <a className="btn btn-ghost btn-sm" href={minesDemoUrl(q)} target="_blank" rel="noopener noreferrer" title="הדמיה של השאלה על מסך ההקרנה (בחלון חדש)">▶ הדמיה</a>
                  )}
                  {baseType(q.type) === 'word' && (
                    <a className="btn btn-ghost btn-sm" href={teamDemoUrl(q)} target="_blank" rel="noopener noreferrer" title="הדמיה של ניחוש קבוצתי בשאלה הזו על מסך ההקרנה (בחלון חדש)">▶ איך זה נראה</a>
                  )}
                  {sameText && items.filter((x) => x.type === q.type && x.owner_id === q.owner_id).length > 1 && (
                    <button className="btn btn-primary btn-sm" onClick={() => keepThis(q)}>להשאיר רק את זו</button>
                  )}
                  <button className="btn btn-outline btn-sm" onClick={() => setEditing(q)}>עריכה</button>
                  <button className="btn btn-danger btn-sm" onClick={() => handleDelete(q)}>מחיקה</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {loaded && items.length === 0 && <div className="empty">לא נמצאו שאלות.</div>}
      </div>

      <QuestionForm
        question={editing} categories={categories} types={BANK_TYPES}
        onClose={() => setEditing(null)} onSaved={handleSaved}
      />
      <ImportDialog open={importOpen} onClose={() => setImportOpen(false)} onImported={reload} />
    </>
  );
}
