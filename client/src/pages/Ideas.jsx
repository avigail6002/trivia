import { optLabel } from '../admin/optLabel.js';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { api } from '../api.js';
import { useToast } from '../components/Toast.jsx';
import { BANK_TYPES, QTYPES, baseType, fmtNum, typeCounts } from '../admin/heat.js';
import BoostTag from '../components/BoostTag.jsx';
import { TypeBadge } from '../components/HeatChip.jsx';

// רשימות רעיונות: עיון, סינון ובחירת שאלות – והעתקה למאגר האישי
export default function Ideas() {
  const toast = useToast();
  const [packs, setPacks] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [category, setCategory] = useState('');
  const [type, setType] = useState('');
  const [openId, setOpenId] = useState(null);

  useEffect(() => {
    const qs = new URLSearchParams();
    if (category) qs.set('category', category);
    if (type) qs.set('type', type);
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

      <div className="card toolbar">
        <label className="field-inline">
          <span>קטגוריה</span>
          <select value={category} onChange={(e) => setCategory(e.target.value)} aria-label="סינון לפי קטגוריה">
            <option value="">כל הקטגוריות</option>
            {allCats.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
        <label className="field-inline">
          <span>סוג שאלה</span>
          <select value={type} onChange={(e) => setType(e.target.value)} aria-label="סינון לפי סוג שאלה">
            <option value="">כל הסוגים</option>
            {BANK_TYPES.map((t) => <option key={t} value={t}>{QTYPES[t].label}</option>)}
          </select>
        </label>
      </div>

      <div className="pack-cards">
        {packs.map((p) => (
          <article key={p.id} className={`card pack-card ${p.boosted ? 'is-boosted' : ''}`}>
            {p.boosted && <BoostTag label={p.boost_label} />}
            <h2><button type="button" className="btn-link pack-title" onClick={() => setOpenId(p.id)}>{p.title}</button></h2>
            <div className="gc-meta">
              {p.category && <span className="badge badge-cat">{p.category}</span>}
              <span>{p.question_count || 0} שאלות</span>
              {Object.entries(typeCounts(p.type_counts)).map(([t, n]) => <TypeBadge key={t} type={t} count={n} />)}
            </div>
            {p.description && <p className="gc-summary">{p.description}</p>}
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setOpenId(p.id)}>לעיון ובחירת שאלות</button>
          </article>
        ))}
      </div>
      {loaded && !packs.length && <div className="card empty">לא נמצאו רשימות{category || type ? ' לפי הסינון שנבחר' : ' עדיין'}.</div>}
    </>
  );
}

function questionSummary(q) {
  const t = baseType(q.type);
  if (t === 'choice' || t === 'poll') return (q.options || []).map(optLabel).join(' · ');
  if (t === 'number') return `תשובה: ${q.answer_value != null ? fmtNum(q.answer_value) : '—'}${q.unit ? ` ${q.unit}` : ''}`;
  if (t === 'word') return `המילה: ${q.word || '—'}${q.code ? ` · מקישים ${q.code}` : ''}`;
  if (t === 'mines') {
    const safe = (q.options || []).filter((c) => c.ok).length;
    return `✓ ${safe} נכונות · 💣 ${(q.options || []).length - safe} מוקשים`;
  }
  return '';
}

function PackView({ id, type, onBack }) {
  const toast = useToast();
  const [pack, setPack] = useState(null);
  const [sel, setSel] = useState(() => new Set());
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);

  useEffect(() => {
    api(`/api/ideas/${id}${type ? `?type=${encodeURIComponent(type)}` : ''}`).then(setPack).catch((e) => toast(e.message, 'error'));
  }, [id, type, toast]);

  const questions = useMemo(() => pack?.questions || [], [pack]);
  const allOn = questions.length > 0 && questions.every((q) => sel.has(q.id));
  const toggle = (qid) => setSel((s) => {
    const n = new Set(s);
    if (n.has(qid)) n.delete(qid); else n.add(qid);
    return n;
  });
  const toggleAll = () => setSel(allOn ? new Set() : new Set(questions.map((q) => q.id)));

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
      <div className="card table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th className="num">
                <input type="checkbox" checked={allOn} onChange={toggleAll} aria-label="בחירת כל השאלות" />
              </th>
              <th>שאלה</th>
              <th>סוג</th>
              <th>קטגוריה</th>
            </tr>
          </thead>
          <tbody>
            {questions.map((q) => (
              <tr key={q.id} className={sel.has(q.id) ? 'row-selected' : ''}>
                <td className="num">
                  <input type="checkbox" checked={sel.has(q.id)} onChange={() => toggle(q.id)} aria-label={`בחירת השאלה: ${q.text}`} />
                </td>
                <td>
                  <div className="q-text">{q.text}</div>
                  {questionSummary(q) && <div className="sub-note">{questionSummary(q)}</div>}
                </td>
                <td><TypeBadge type={baseType(q.type)} /></td>
                <td>{q.category ? <span className="badge badge-cat">{q.category}</span> : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {pack && !questions.length && <div className="empty">אין שאלות ברשימה{type ? ' מהסוג שנבחר' : ''}.</div>}
      </div>
    </>
  );
}
