import { useCallback, useEffect, useMemo, useState } from 'react';
import Loading from '../components/Loading.jsx';
import { Link, useSearchParams } from 'react-router';
import { api } from '../api.js';
import { useToast } from '../components/Toast.jsx';
import { QTYPES, typeCounts } from '../admin/heat.js';
import { useDrill } from '../components/motion.jsx';
import BoostTag from '../components/BoostTag.jsx';
import QuestionTable, { QuestionToolbar, useQuestionFilter } from '../components/QuestionList.jsx';

// "שאלות מוכנות": הרשימות של המערכת לפי נושאים. חיפוש או סינון – בכל הרשימות יחד.
// הרשימה הפתוחה בכתובת (‎&list=), כדי ש"חזרה" בדפדפן תחזור לנושאים
export default function ReadyQuestions({ tabs }) {
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState(null);
  const [sel, setSel] = useState(() => new Set());
  const [busy, setBusy] = useState(false);
  const listId = Number(params.get('list')) || null;
  const load = useCallback(() => api('/api/ideas/questions').then(setData).catch((e) => toast(e.message, 'error')), [toast]);
  useEffect(() => { load(); }, [load]);

  const pack = listId ? data?.packs.find((p) => p.id === listId) : null;
  const items = useMemo(() => (data?.items || []).filter((q) => !pack || q.pack_id === pack.id), [data, pack]);
  const { shown, on, filter } = useQuestionFilter(items);
  const { clear } = filter;
  const view = useDrill(pack ? `list${pack.id}` : 'topics', pack ? 1 : 0);
  const open = (id) => {
    setSel(new Set());
    clear();
    setParams(id ? { tab: 'ready', list: String(id) } : { tab: 'ready' });
    window.scrollTo({ top: 0 });
  };

  const copy = async () => {
    setBusy(true);
    try {
      const r = await api('/api/ideas/copy', { method: 'POST', body: { question_ids: [...sel] } });
      setSel(new Set());
      toast(r.copied ? `${r.copied === 1 ? 'השאלה נוספה' : `נוספו ${r.copied} שאלות`} ל"שאלות שלי"${r.skipped ? ` (${r.skipped} כבר היו)` : ''}` : 'השאלות שנבחרו כבר נמצאות ב"שאלות שלי"');
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>שאלות</h1>
          <p className="subtitle">שאלות מוכנות לפי נושאים. אפשר לשמור אותן אצלכם ולערוך, או להוסיף ישר מתוך עריכת המשחק</p>
        </div>
      </div>
      {tabs}

      <QuestionToolbar filter={filter} />

      <div ref={view}>
      {pack && (
        <div className="q-list-head">
          <button type="button" className="btn-link crumbs" onClick={() => open(null)}>כל הנושאים ‹</button>
          <h2>{pack.title}</h2>
          {pack.description && <p className="subtitle">{pack.description}</p>}
        </div>
      )}

      {pack || on ? (
        <QuestionTable
          items={shown} all={items} loading={!data} sel={sel} setSel={setSel} hint="סמנו שאלות כדי לשמור אותן אצלכם"
          tools={() => <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={copy}>הוספה לשאלות שלי</button>}
          notes={pack ? null : (q) => <button type="button" className="link-btn q-from" onClick={() => open(q.pack_id)}>{q.pack_title}</button>}
          empty="לא נמצאו שאלות מוכנות."
        />
      ) : (
        <div className="pack-cards">
          {data?.packs.map((p) => (
            <article key={p.id} className={`card pack-card list-card ${p.boosted ? 'is-boosted' : ''}`}>
              {p.boosted && <BoostTag label={p.boost_label} />}
              <h2><button type="button" className="btn-link pack-title" onClick={() => open(p.id)}>{p.title}</button></h2>
              {p.description && <p className="lc-text">{p.description}</p>}
              <p className="lc-count">
                <b>{p.question_count || 0}</b> שאלות
                {p.category && p.category !== p.title && <span> · {p.category}</span>}
              </p>
              <ul className="lc-types" aria-label="סוגי השאלות ברשימה">
                {Object.entries(typeCounts(p.type_counts)).sort((a, b) => b[1] - a[1]).map(([t, n]) => (
                  <li key={t} className={`lc-${t}`} title={QTYPES[t]?.desc}>{QTYPES[t]?.icon}<span>{QTYPES[t]?.label || t}</span><b>{n}</b></li>
                ))}
              </ul>
              <button type="button" className="btn btn-outline btn-sm" onClick={() => open(p.id)}>לעיון ובחירת שאלות</button>
            </article>
          ))}
        </div>
      )}
      </div>
      {!data && <Loading />}
      {data && !data.packs.length && <div className="card empty">עוד אין שאלות מוכנות. אפשר לכתוב שאלות ב<Link to="/questions">"השאלות שלי"</Link>.</div>}
    </>
  );
}
