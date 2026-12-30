import FilterBar from '../components/FilterBar.jsx';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { api } from '../api.js';
import { useToast } from '../components/Toast.jsx';
import { BANK_TYPES, QTYPES, typeCounts } from '../admin/heat.js';
import BoostTag from '../components/BoostTag.jsx';
import QuestionTable, { QuestionToolbar, useQuestionFilter } from '../components/QuestionList.jsx';
import MultiSelect, { ALL, isAll, multiParam } from '../components/MultiSelect.jsx';

// רשימות רעיונות: עיון, סינון ובחירת שאלות – והעתקה למאגר האישי
export default function Ideas() {
  const toast = useToast();
  const [packs, setPacks] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [category, setCategory] = useState(ALL);
  const [type, setType] = useState(ALL);
  const [openId, setOpenId] = useState(null);

  useEffect(() => {
    const qs = new URLSearchParams();
    if (!isAll(category)) qs.set('category', multiParam(category));
    if (!isAll(type)) qs.set('type', multiParam(type));
    api('/api/ideas?' + qs).then((p) => { setPacks(p); setLoaded(true); }).catch((e) => toast(e.message, 'error'));
  }, [category, type, toast]);

  // הקטגוריות – מכל הרשימות (נטען פעם אחת בלי סינון)
  const [allCats, setAllCats] = useState([]);
  useEffect(() => {
    api('/api/ideas').then((p) => setAllCats([...new Set(p.map((x) => x.category).filter(Boolean))].sort())).catch(() => {});
  }, []);

  if (openId) return <PackView id={openId} type={type} onBack={() => setOpenId(null)} />;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>רשימות רעיונות</h1>
          <p className="subtitle">שאלות מוכנות לפי נושאים. בוחרים שאלות ומעתיקים למאגר שלכם – ושם אפשר לערוך אותן כרצונכם</p>
        </div>
      </div>

      <FilterBar found={packs.length} on={!isAll(category) || !isAll(type)} onClear={() => { setCategory(ALL); setType(ALL); }}>
        <MultiSelect options={allCats} value={category} onChange={setCategory} all="כל הקטגוריות" many="קטגוריות" />
        <MultiSelect options={BANK_TYPES.map((t) => ({ value: t, label: QTYPES[t].label }))} value={type} onChange={setType} all="כל סוגי השאלות" many="סוגי שאלות" />
      </FilterBar>

      <div className="pack-cards">
        {packs.map((p) => (
          <article key={p.id} className={`card pack-card list-card ${p.boosted ? 'is-boosted' : ''}`}>
            {p.boosted && <BoostTag label={p.boost_label} />}
            <h2><button type="button" className="btn-link pack-title" onClick={() => setOpenId(p.id)}>{p.title}</button></h2>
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
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setOpenId(p.id)}>לעיון ובחירת שאלות</button>
          </article>
        ))}
      </div>
      {loaded && !packs.length && <div className="card empty">לא נמצאו רשימות{!isAll(category) || !isAll(type) ? ' לפי הסינון שנבחר' : ' עדיין'}.</div>}
    </>
  );
}

function PackView({ id, type, onBack }) {
  const toast = useToast();
  const [pack, setPack] = useState(null);
  const [sel, setSel] = useState(() => new Set());
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);

  useEffect(() => {
    api(`/api/ideas/${id}${isAll(type) ? '' : `?type=${encodeURIComponent(multiParam(type))}`}`).then(setPack).catch((e) => toast(e.message, 'error'));
  }, [id, type, toast]);

  const questions = useMemo(() => pack?.questions || [], [pack]);
  const { shown, filter } = useQuestionFilter(questions);

  const copy = async () => {
    setBusy(true);
    try {
      const r = await api('/api/ideas/copy', { method: 'POST', body: { question_ids: [...sel] } });
      setDone(r);
      setSel(new Set());
      toast(r.copied ? `נוספו ${r.copied} שאלות למאגר שלך${r.skipped ? ` (${r.skipped} כבר היו)` : ''}` : 'השאלות שנבחרו כבר נמצאות במאגר שלך');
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
          <button type="button" className="btn-link crumbs" onClick={onBack}>רשימות רעיונות ‹</button>
          <h1>{pack?.title || '…'}</h1>
          {pack?.description && <p className="subtitle">{pack.description}</p>}
        </div>
        <div className="actions">
          <button type="button" className="btn btn-primary" disabled={!sel.size || busy} onClick={copy}>
            הוספה למאגר שלי{sel.size ? ` (${sel.size})` : ''}
          </button>
        </div>
      </div>
      {done && done.copied > 0 && (
        <div className="alert alert-ok" role="status">
          השאלות הועתקו. אפשר לערוך אותן ב<Link to="/questions">מאגר השאלות</Link> ולהוסיף אותן למשחק.
        </div>
      )}
      {questions.length > 0 && <QuestionToolbar filter={filter} />}
      <QuestionTable items={shown} all={questions} loading={!pack} sel={sel} setSel={setSel} hint="סמנו שאלות, ואז לחצו למעלה על הוספה למאגר שלי" empty={questions.length ? 'אין שאלות מתאימות' : `אין שאלות ברשימה${isAll(type) ? '' : ' מהסוגים שנבחרו'}.`} />
    </>
  );
}
