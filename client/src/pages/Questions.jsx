import { Link, useSearchParams } from 'react-router';
import ReadyQuestions from './ReadyQuestions.jsx';
import { FilterToggle } from '../components/FilterBar.jsx';
import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useToast } from '../components/Toast.jsx';
import { useConfirm } from '../components/ConfirmDialog.jsx';
import QuestionForm from '../components/QuestionForm.jsx';
import ImportDialog from '../components/ImportDialog.jsx';
import QuestionTable, { QuestionToolbar, useQuestionFilter } from '../components/QuestionList.jsx';
import { removeDraft, useDrafts } from '../components/drafts.js';
import { BANK_TYPES, QTYPES, baseType, minesDemoUrl, teamDemoUrl, typeOf } from '../admin/heat.js';

// "שאלות": השאלות שלי (המאגר האישי) ושאלות מוכנות (הרשימות של המערכת) – באותו עמוד. הלשונית בכתובת (‎?tab=ready)
export default function QuestionsPage() {
  const [params] = useSearchParams();
  const ready = params.get('tab') === 'ready';
  const tabs = (
    <nav className="seg q-tabs" data-panes="" aria-label="שאלות">
      <Link to="/questions" className={ready ? '' : 'on'} aria-current={ready ? undefined : 'page'}>השאלות שלי</Link>
      <Link to="/questions?tab=ready" className={ready ? 'on' : ''} aria-current={ready ? 'page' : undefined}>שאלות מוכנות</Link>
    </nav>
  );
  return ready ? <ReadyQuestions tabs={tabs} /> : <MyQuestions tabs={tabs} />;
}

function MyQuestions({ tabs }) {
  const toast = useToast();
  const confirm = useConfirm();
  const { isAdmin } = useAuth();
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

  const reload = useCallback(async () => {
    const [list, cats] = await Promise.all([
      api('/api/questions' + (sameText ? `?${new URLSearchParams({ text: sameText })}` : '')),
      api('/api/questions/categories'),
    ]);
    setData(list);
    setCategories(cats);
    setLoaded(true);
  }, [sameText]);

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
    toast(isNew ? 'השאלה נוספה' : 'השאלה עודכנה');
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

  const { shown, filter } = useQuestionFilter(data.items);
  const { total } = data;
  const dupSum = data.dups || { texts: 0, extra: 0 };
  // נוסח אחד – כל השאלות בו, בלי סינון. "חוזרות" – רק נוסחים שחוזרים, מקובצים לפי הנוסח
  let items = sameText ? data.items : shown.filter((q) => !repeats || q.same_text > 1);
  if (repeats && !sameText) items = [...items].sort((a, b) => a.text.localeCompare(b.text, 'he') || a.id - b.id);
  // עותקים מיותרים בתצוגה (בנוסח אחד) / בכל המאגר
  const extra = sameText ? data.items.filter((q) => q.twin_of).length : dupSum.extra;
  const countText = !loaded ? 'טוען…'
    : sameText ? `${items.length} שאלות בנוסח הזה · ${total} בסך הכול`
    : items.length !== total ? `מוצגות ${items.length} מתוך ${total} שאלות`
    : `${total} שאלות`;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>שאלות</h1>
          <p className="subtitle">{!loaded ? 'טוען…' : total ? `${countText} · כל שאלה שכתבתם או הוספתם למשחק נשמרת כאן` : 'כאן נשמרות השאלות שלכם'}</p>
        </div>
        <div className="actions">
          <a className="btn btn-ghost" href="/api/questions/template.xlsx">הורדת תבנית לאקסל</a>
          <a className="btn btn-ghost" href="/api/questions/export.xlsx" download title="כל השאלות במאגר, בתבנית הייבוא – אפשר לייבא את הקובץ כמו שהוא למאגר אחר">ייצוא לאקסל</a>
          <button className="btn btn-outline" onClick={() => setImportOpen(true)}>ייבוא מקובץ</button>
          <button className="btn btn-primary" onClick={() => setEditing({})}>+ שאלה חדשה</button>
        </div>
      </div>

      {tabs}

      {sameText ? (
        <div className="card toolbar dup-view">
          <span className="dup-view-t">⧉ כל השאלות בנוסח: <b>«{sameText}»</b></span>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => setSameText(null)}>✕ חזרה לכל השאלות</button>
        </div>
      ) : (
      <QuestionToolbar filter={filter} found={items.length} on={repeats} onClear={() => setRepeats(false)}>
        {(dupSum.texts > 0 || repeats) && (
          <FilterToggle on={repeats} onChange={setRepeats} count={dupSum.texts} title="רק שאלות שהנוסח שלהן מופיע במאגר יותר מפעם אחת, מקובצות לפי הנוסח">חוזרות</FilterToggle>
        )}
      </QuestionToolbar>
      )}

      {loaded && extra > 0 && (
        <div className="card dup-card">
          <div>
            <b>⧉ {extra === 1 ? 'עותק אחד מיותר' : `${extra} עותקים מיותרים`} של שאלות זהות לגמרי{sameText ? ' בנוסח הזה' : ' אצלכם'}</b>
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

      <QuestionTable
        items={items} all={data.items} count={countText} loading={!loaded} sel={sel} setSel={setSel}
        hint="סימון שאלות מאפשר לשנות כמה יחד"
        empty={total ? 'לא נמצאו שאלות.' : <>עוד אין לכם שאלות. כתבו שאלה חדשה, או בחרו מה<Link className="link-btn" to="/questions?tab=ready">שאלות המוכנות</Link>.</>}
        bulk={{ categories, canFlag: isAdmin, onDone: reload }}
        marks={(q) => (
          <>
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
          </>
        )}
        actions={(q) => (
          <>
            {typeOf(q.type) === 'mines' && (
              <a className="btn btn-ghost btn-sm" href={minesDemoUrl(q)} target="_blank" rel="noopener noreferrer" title="הדמיה של השאלה על מסך ההקרנה (בחלון חדש)">▶ הדמיה</a>
            )}
            {baseType(q.type) === 'word' && q.word && (
              <a className="btn btn-ghost btn-sm" href={teamDemoUrl(q)} target="_blank" rel="noopener noreferrer" title="הדמיה של ניחוש קבוצתי בשאלה הזו על מסך ההקרנה (בחלון חדש)">▶ איך זה נראה</a>
            )}
            {sameText && items.filter((x) => x.type === q.type && x.owner_id === q.owner_id).length > 1 && (
              <button className="btn btn-primary btn-sm" onClick={() => keepThis(q)}>להשאיר רק את זו</button>
            )}
            <button className="btn btn-outline btn-sm" onClick={() => setEditing(q)}>{q.needs_edit ? 'השלמת התשובה' : 'עריכה'}</button>
            <button className="btn btn-danger btn-sm" onClick={() => handleDelete(q)}>מחיקה</button>
          </>
        )}
      />

      <QuestionForm
        question={editing} categories={categories} canFlag={isAdmin} types={BANK_TYPES}
        onClose={() => setEditing(null)} onSaved={handleSaved}
      />
      <ImportDialog open={importOpen} onClose={() => setImportOpen(false)} onImported={reload} />
    </>
  );
}
