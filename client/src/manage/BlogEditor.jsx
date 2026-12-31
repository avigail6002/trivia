import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { api } from '../api.js';
import { useToast } from '../components/Toast.jsx';
import { useUnsaved } from '../components/useUnsaved.js';
import { useConfirm } from '../components/ConfirmDialog.jsx';
import Loading from '../components/Loading.jsx';

// ניהול הבלוג (ניהול מערכת ← תוכן והגדרות ← בלוג):
//   BlogAdmin       – ‎/admin/blog: הגדרות דף הבלוג, ורשימת המאמרים עם סטטוס (פורסם / טיוטה), צפייה, עריכה ומחיקה
//   BlogPostEditor  – ‎/admin/blog/:id (או new): כל שדות המאמר, תמונת השער, פרקים, שאלות נפוצות ומאמרים קשורים
// השרת: routes/admin.js (‎/api/admin/blog…) ו-services/blogStore.js. מאמר בטיוטה לא מופיע באתר, במפת האתר ובגוגל

const dateHe = (iso) => (iso ? iso.split('-').reverse().join('/') : '—');
const viewUrl = (p) => (p.status === 'published' ? `/blog/${p.slug}` : `/blog/${p.slug}?preview=1`);

// ---------- רשימת המאמרים ----------

export default function BlogAdmin() {
  const toast = useToast();
  const confirm = useConfirm();
  const [data, setData] = useState(null);
  const reload = useCallback(() => api('/api/admin/blog').then(setData).catch((e) => toast(e.message, 'error')), [toast]);
  useEffect(() => { reload(); }, [reload]);

  const toggle = async (p) => {
    const status = p.status === 'published' ? 'draft' : 'published';
    try {
      await api(`/api/admin/blog/${p.id}/status`, { method: 'PUT', body: { status } });
      toast(status === 'published' ? 'המאמר פורסם' : 'המאמר הועבר לטיוטה והוסר מהאתר');
      reload();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const remove = async (p) => {
    if (!(await confirm({ title: 'מחיקת מאמר', text: `למחוק לצמיתות את "${p.title}"? הוא יוסר מהאתר וממפת האתר, והכתובת שלו תחזיר "לא נמצא". רק להסתיר אותו – עדיף להעביר לטיוטה.`, ok: 'מחיקה', tone: 'danger' }))) return;
    try {
      await api(`/api/admin/blog/${p.id}`, { method: 'DELETE' });
      toast('המאמר נמחק');
      reload();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  // הסדר באתר ({ ids }, או null – לפי תאריך) והמאמר הרחב שבראש ({ id }) – נשמר מיד
  const put = async (path, body, done) => {
    try {
      setData(await api(`/api/admin/blog/${path}`, { method: 'PUT', body }));
      if (done) toast(done);
    } catch (err) {
      toast(err.message, 'error');
      reload();
    }
  };
  const [drag, setDrag] = useState(null);
  const canSwap = (x, y) => x && y && x.id !== y.id && !x.pinned && !y.pinned;
  const reorder = (from, to) => {
    if (!canSwap(data.posts[from], data.posts[to])) return;
    const posts = [...data.posts];
    posts.splice(to, 0, ...posts.splice(from, 1));
    setData((d) => ({ ...d, posts }));
    put('order', { ids: posts.map((p) => p.id) });
  };

  if (!data) return <Loading />;
  const { posts } = data;
  const topId = posts.find((p) => p.status === 'published')?.id;   // המאמר הרחב: הראשון שמפורסם
  return (
    <>
      <div className="page-head">
        <div>
          <h1>בלוג</h1>
          <p className="subtitle">מאמר שפורסם מופיע ב‎/blog, בדף הבית ("מהבלוג"), במפת האתר לגוגל וב-llms.txt. טיוטה – רק כאן. הסדר כאן הוא הסדר באתר, והמאמר הראשון מוצג רחב בראש הדף</p>
        </div>
        <div className="actions">
          {data.ordered && <button type="button" className="btn btn-ghost" onClick={() => put('order', { ids: null }, 'המאמרים מסודרים לפי תאריך הפרסום')}>סידור לפי תאריך</button>}
          <a href="/blog" target="_blank" rel="noreferrer" className="btn btn-ghost">לבלוג באתר ↗</a>
          <Link to="/admin/blog/new" className="btn btn-primary">+ מאמר חדש</Link>
        </div>
      </div>

      <IndexSettings index={data.index} onSaved={(index) => setData((d) => ({ ...d, index }))} />

      <div className="card table-wrap pack-group be-list">
        <table className="table be-table">
          <thead>
            <tr><th>סדר</th><th>תמונה</th><th>מאמר</th><th>סטטוס</th><th>תאריך</th><th /></tr>
          </thead>
          <tbody>
            {posts.map((p, i) => (
              <tr
                key={p.id} className={`${p.status === 'published' ? '' : 'row-muted'} ${p.pinned ? 'row-boosted' : ''} ${drag === i ? 'is-dragging' : ''}`}
                onDragOver={(e) => { if (drag != null && canSwap(posts[drag], p)) e.preventDefault(); }}
                onDrop={(e) => { e.preventDefault(); if (drag != null) reorder(drag, i); setDrag(null); }}
              >
                <td className="pack-order">
                  <span className="pack-handle" draggable={!p.pinned} title="גרירה לשינוי הסדר" aria-hidden
                    onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(p.id)); setDrag(i); }} onDragEnd={() => setDrag(null)}>⠿</span>
                  <button type="button" className="icon-btn" title="למעלה" aria-label={`${p.title} – למעלה`} disabled={!canSwap(p, posts[i - 1])} onClick={() => reorder(i, i - 1)}>▲</button>
                  <button type="button" className="icon-btn" title="למטה" aria-label={`${p.title} – למטה`} disabled={!canSwap(p, posts[i + 1])} onClick={() => reorder(i, i + 1)}>▼</button>
                </td>
                <td className="be-pic">{p.image ? <img className="be-thumb" src={p.image} alt="" /> : <span className="be-thumb be-thumb-none" aria-label="בלי תמונה">—</span>}</td>
                <td className="pack-name">
                  <div className="q-text"><Link to={`/admin/blog/${p.id}`}>{p.title}</Link></div>
                  <div className="sub-note" dir="ltr">/blog/{p.slug}</div>
                  {p.id === topId && <span className="badge free-badge">{p.pinned ? 'קבוע בראש הבלוג' : 'מוצג רחב בראש הבלוג'}</span>}
                  {p.pinned && p.id !== topId && <span className="badge wait-badge">יופיע בראש הבלוג כשיפורסם</span>}
                </td>
                <td>
                  <label className="switch">
                    <input type="checkbox" checked={p.status === 'published'} onChange={() => toggle(p)} aria-label={`${p.title} – פורסם`} />
                    <span>{p.status === 'published' ? 'פורסם' : 'טיוטה'}</span>
                  </label>
                </td>
                <td className="nowrap pack-extra">{dateHe(p.published)}{p.updated && p.updated !== p.published && <div className="sub-note">עודכן {dateHe(p.updated)}</div>}</td>
                <td className="row-actions">
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => put('pinned', { id: p.pinned ? null : p.id }, p.pinned ? 'המאמר חזר למקומו ברשימה' : 'המאמר בראש הבלוג')}>{p.pinned ? 'ביטול ההקפצה' : 'לראש הבלוג'}</button>
                  <Link to={`/admin/blog/${p.id}`} className="btn btn-outline btn-sm">עריכה</Link>
                  <a href={viewUrl(p)} target="_blank" rel="noreferrer" className="btn btn-ghost btn-sm">{p.status === 'published' ? 'צפייה ↗' : 'תצוגה מקדימה ↗'}</a>
                  <button type="button" className="btn btn-danger btn-sm" onClick={() => remove(p)}>מחיקה</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!posts.length && <div className="empty">אין מאמרים. <Link to="/admin/blog/new">כתיבת מאמר ראשון</Link></div>}
      </div>
    </>
  );
}

// הכותרת, התיאור לגוגל והפתיח של דף הבלוג (‎/blog)
function IndexSettings({ index, onSaved }) {
  const toast = useToast();
  const [f, setF] = useState(index);
  const [busy, setBusy] = useState(false);
  useEffect(() => setF(index), [index]);
  const dirty = JSON.stringify(f) !== JSON.stringify(index);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      onSaved(await api('/api/admin/blog/index', { method: 'PUT', body: f }));
      toast('הגדרות דף הבלוג נשמרו');
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <details className="card be-index">
      <summary><b>הגדרות דף הבלוג</b> <span className="muted">(כותרת, תיאור לגוגל ופתיח)</span></summary>
      <form onSubmit={save}>
        <div className="le-fields">
          <Field id="bi-title" label="כותרת הדף (H1)" value={f.title} onChange={set('title')} max={120} />
          <Field id="bi-meta" label="כותרת בגוגל ובלשונית" value={f.metaTitle} onChange={set('metaTitle')} max={120} rec={60} />
        </div>
        <Field id="bi-desc" label="תיאור בגוגל ובשיתוף" value={f.description} onChange={set('description')} max={320} rec={155} multiline />
        <Field id="bi-lead" label="פתיח (מתחת לכותרת)" value={f.lead} onChange={set('lead')} max={1000} multiline />
        <div className="actions"><button type="submit" className="btn btn-primary btn-sm" disabled={!dirty || busy}>שמירה</button></div>
      </form>
    </details>
  );
}

// שדה טקסט עם מונה תווים. rec – האורך המומלץ (מעבר לו גוגל חותך)
function Field({ id, label, value, onChange, max, rec, multiline, rows = 3, hint, dir, required }) {
  const n = String(value || '').length;
  return (
    <div className="field le-field">
      <label htmlFor={id}>
        <span>{label}{required && ' *'}</span>
        {rec ? <small className={n > rec ? 'be-over' : 'muted'}>{n}/{rec}</small> : null}
      </label>
      {multiline
        ? <textarea id={id} rows={rows} maxLength={max} value={value || ''} onChange={onChange} dir={dir} />
        : <input type="text" id={id} maxLength={max} value={value || ''} onChange={onChange} dir={dir} required={required} />}
      {hint && <p className="hint">{hint}</p>}
    </div>
  );
}

// ---------- עורך מאמר ----------

const BLOCK_TYPES = [
  { id: 'p', label: 'פסקה' },
  { id: 'ul', label: 'רשימה (תבליטים)' },
  { id: 'ol', label: 'רשימה ממוספרת' },
  { id: 'tip', label: 'טיפ (תיבה מודגשת)' },
  { id: 'table', label: 'טבלה' },
];
const BLOCK_HINT = {
  ul: 'כל שורה = פריט ברשימה',
  ol: 'כל שורה = שלב ממוספר',
  table: 'שורה ראשונה = כותרות העמודות. כל שורה = שורה בטבלה, והתאים מופרדים ב- |   למשל: אמריקאית | בוחרים תשובה | חימום',
};

let uid = 0;
const key = () => `k${++uid}`;

function blockToForm(b) {
  if (b.ul) return { _k: key(), type: 'ul', text: b.ul.join('\n') };
  if (b.ol) return { _k: key(), type: 'ol', text: b.ol.join('\n') };
  if (b.tip !== undefined) return { _k: key(), type: 'tip', text: b.tip };
  if (b.table) return { _k: key(), type: 'table', text: [b.table.head, ...b.table.rows].map((r) => r.join(' | ')).join('\n') };
  return { _k: key(), type: 'p', text: b.p || '' };
}
function formToBlock(b) {
  const text = b.text || '';
  const rows = () => text.split('\n').map((l) => l.trim()).filter(Boolean);
  if (b.type === 'ul' || b.type === 'ol') return { [b.type]: rows() };
  if (b.type === 'table') {
    const all = rows().map((l) => l.split('|').map((c) => c.trim()));
    return { table: { head: all[0] || [], rows: all.slice(1) } };
  }
  return { [b.type]: text };
}

const EMPTY_POST = {
  slug: '', status: 'draft', published: '', updated: '', title: '', metaTitle: '', description: '', excerpt: '', keywords: '', summary: '',
  image_alt: '', related: [], promo_pack: '', sections: [{ _k: key(), id: '', h: '', blocks: [{ _k: key(), type: 'p', text: '' }] }], faq: [],
};

function toForm(p) {
  return {
    slug: p.slug, status: p.status, published: p.published || '', updated: p.updated || '', title: p.title || '', metaTitle: p.metaTitle || '',
    description: p.description || '', excerpt: p.excerpt || '', keywords: (p.keywords || []).join(', '), summary: p.summary || '',
    image_alt: p.image_alt || '', related: p.related || [], promo_pack: p.promo_pack || '',
    sections: (p.sections || []).map((s) => ({ _k: key(), id: s.id, h: s.h, blocks: s.blocks.map(blockToForm) })),
    faq: (p.faq || []).map((f) => ({ _k: key(), q: f.q, a: f.a })),
  };
}
const toBody = (f) => ({
  ...f,
  keywords: f.keywords.split(',').map((k) => k.trim()).filter(Boolean),
  sections: f.sections.map((s) => ({ id: s.id, h: s.h, blocks: s.blocks.map(formToBlock) })),
  faq: f.faq.map(({ q, a }) => ({ q, a })),
});
// להשוואה (יש שינויים שלא נשמרו?) – בלי המפתחות הפנימיים
const sig = (f) => (f ? JSON.stringify(toBody(f)) : '');

// הזזה / מחיקה בתוך רשימה
const move = (arr, i, d) => { const a = [...arr]; const j = i + d; if (j < 0 || j >= a.length) return a; [a[i], a[j]] = [a[j], a[i]]; return a; };
const drop = (arr, i) => arr.filter((_, k) => k !== i);

function ItemTools({ i, n, onMove, onDrop, label }) {
  return (
    <span className="be-tools">
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => onMove(-1)} disabled={i === 0} aria-label={`העברת ${label} למעלה`}>↑</button>
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => onMove(1)} disabled={i === n - 1} aria-label={`העברת ${label} למטה`}>↓</button>
      <button type="button" className="btn btn-ghost btn-sm be-drop" onClick={onDrop} aria-label={`מחיקת ${label}`}>🗑</button>
    </span>
  );
}

export function BlogPostEditor() {
  const { id } = useParams();
  const isNew = id === 'new';
  const navigate = useNavigate();
  const toast = useToast();
  const confirm = useConfirm();
  const [post, setPost] = useState(null);      // המאמר כפי שנשמר (בשרת)
  const [form, setForm] = useState(isNew ? EMPTY_POST : null);
  const [packs, setPacks] = useState([]);      // המשחקים המוכנים (לכרטיס במאמר)
  const [others, setOthers] = useState([]);    // שאר המאמרים (למאמרים קשורים)
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const saved = useRef(isNew ? sig(EMPTY_POST) : '');

  useEffect(() => {
    api('/api/admin/blog').then((d) => setOthers(d.posts)).catch(() => {});
    api('/api/admin/ideas').then((l) => setPacks(l.filter((x) => x.kind === 'game'))).catch(() => {});
    if (isNew) return;
    api(`/api/admin/blog/${id}`).then((p) => {
      setPost(p);
      const f = toForm(p);
      saved.current = sig(f);
      setForm(f);
    }).catch((e) => { toast(e.message, 'error'); navigate('/admin/blog', { replace: true }); });
  }, [id, isNew, navigate, toast]);

  const dirty = form && sig(form) !== saved.current;
  useUnsaved(Boolean(dirty));

  const related = useMemo(() => others.filter((o) => o.slug !== form?.slug), [others, form?.slug]);
  if (!form) return <Loading />;

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const setSection = (i, patch) => setForm((f) => ({ ...f, sections: f.sections.map((s, k) => (k === i ? { ...s, ...patch } : s)) }));
  const setBlock = (si, bi, patch) => setSection(si, { blocks: form.sections[si].blocks.map((b, k) => (k === bi ? { ...b, ...patch } : b)) });
  const setFaq = (i, patch) => setForm((f) => ({ ...f, faq: f.faq.map((x, k) => (k === i ? { ...x, ...patch } : x)) }));

  const save = async (e, status = form.status) => {
    e?.preventDefault();
    setError('');
    setBusy(true);
    try {
      const body = toBody({ ...form, status });
      const p = isNew
        ? await api('/api/admin/blog', { method: 'POST', body })
        : await api(`/api/admin/blog/${post.id}`, { method: 'PUT', body });
      const f = toForm(p);
      saved.current = sig(f);
      setForm(f);
      setPost(p);
      toast(p.status === 'published' ? 'המאמר נשמר ופורסם' : 'הטיוטה נשמרה');
      if (isNew) navigate(`/admin/blog/${p.id}`, { replace: true });
    } catch (err) {
      setError(err.message);
      toast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!(await confirm({ title: 'מחיקת מאמר', text: `למחוק לצמיתות את "${post.title}"? רק להסתיר אותו – עדיף להעביר לטיוטה.`, ok: 'מחיקה', tone: 'danger' }))) return;
    try {
      await api(`/api/admin/blog/${post.id}`, { method: 'DELETE' });
      saved.current = sig(form);
      toast('המאמר נמחק');
      navigate('/admin/blog');
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  return (
    <form className="be-editor" onSubmit={save}>
      <div className="page-head">
        <div>
          <p className="subtitle"><Link to="/admin/blog">← כל המאמרים</Link></p>
          <h1>{isNew ? 'מאמר חדש' : form.title || 'עריכת מאמר'}</h1>
          {post && <p className="subtitle">{post.status === 'published' ? '🟢 פורסם' : '📝 טיוטה'} · פורסם: {dateHe(post.published)} · עודכן: {dateHe(post.updated)}</p>}
        </div>
        <div className="actions">
          {post && <a href={viewUrl(post)} target="_blank" rel="noreferrer" className="btn btn-ghost">{post.status === 'published' ? 'צפייה באתר ↗' : 'תצוגה מקדימה ↗'}</a>}
          {post && <button type="button" className="btn btn-danger" onClick={remove}>מחיקה</button>}
        </div>
      </div>

      {error && <div className="alert alert-error" role="alert">{error}</div>}

      <section className="card be-card" aria-labelledby="be-basic">
        <h2 id="be-basic">פרטי המאמר</h2>
        <Field id="be-title" label="כותרת המאמר (H1)" value={form.title} onChange={set('title')} max={200} required />
        <div className="row">
          <div className="field le-field">
            <label htmlFor="be-slug">כתובת באתר (באנגלית) *</label>
            <div className="be-slug" dir="ltr"><span>/blog/</span><input id="be-slug" type="text" required maxLength={80} value={form.slug}
              onChange={(e) => setForm((f) => ({ ...f, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/-{2,}/g, '-') }))}
              placeholder="my-article" /></div>
            <p className="hint">אותיות באנגלית, ספרות ומקפים. שינוי כתובת של מאמר שפורסם – הכתובת הישנה מפנה אוטומטית לחדשה</p>
          </div>
          <div className="field le-field">
            <label htmlFor="be-status">סטטוס</label>
            <select id="be-status" value={form.status} onChange={set('status')}>
              <option value="draft">טיוטה (לא מוצג באתר)</option>
              <option value="published">פורסם</option>
            </select>
          </div>
          <div className="field le-field">
            <label htmlFor="be-pub">תאריך פרסום</label>
            <input id="be-pub" type="date" value={form.published} onChange={set('published')} />
            <p className="hint">ריק – נקבע אוטומטית בפרסום</p>
          </div>
          <div className="field le-field">
            <label htmlFor="be-upd">תאריך עדכון</label>
            <input id="be-upd" type="date" value={form.updated} onChange={set('updated')} />
            <p className="hint">מתעדכן לבד כשהתוכן משתנה</p>
          </div>
        </div>
      </section>

      <section className="card be-card" aria-labelledby="be-seo">
        <h2 id="be-seo">גוגל ושיתוף</h2>
        <Field id="be-meta" label="כותרת בגוגל ובלשונית" value={form.metaTitle} onChange={set('metaTitle')} max={120} rec={60} hint="ריק – כותרת המאמר. מומלץ לסיים ב- | 7-בום" />
        <Field id="be-desc" label="תיאור בגוגל ובשיתוף" value={form.description} onChange={set('description')} max={320} rec={155} multiline rows={2} />
        <Field id="be-excerpt" label="תקציר לכרטיס (ברשימת המאמרים ובדף הבית)" value={form.excerpt} onChange={set('excerpt')} max={600} multiline rows={2} />
        <Field id="be-kw" label="מילות מפתח (מופרדות בפסיק)" value={form.keywords} onChange={set('keywords')} max={1000} />
      </section>

      <section className="card be-card" aria-labelledby="be-img">
        <h2 id="be-img">תמונת שער</h2>
        {post ? <ImageBox post={post} onChange={(p) => { setPost(p); }} /> : <p className="hint">אחרי השמירה הראשונה אפשר להעלות תמונה.</p>}
        <Field id="be-alt" label="תיאור התמונה (לקוראי מסך ולגוגל)" value={form.image_alt} onChange={set('image_alt')} max={200} hint="ריק – כותרת המאמר" />
      </section>

      <section className="card be-card" aria-labelledby="be-sum">
        <h2 id="be-sum">התשובה הקצרה</h2>
        <p className="hint">2–3 משפטים שעונים ישירות על השאלה של המאמר. מוצגים בראש המאמר, וגוגל ומנועי ה-AI מצטטים אותם.</p>
        <Field id="be-summary" label="התשובה הקצרה" value={form.summary} onChange={set('summary')} max={3000} multiline rows={4} />
      </section>

      <section className="card be-card" aria-labelledby="be-secs">
        <h2 id="be-secs">פרקים</h2>
        <p className="hint">
          כל פרק = כותרת (H2) ובלוקים של תוכן. בתוך הטקסט: <code>**מודגש**</code> ו-<code>[טקסט הקישור](/how-it-works)</code> –
          קישור שמתחיל ב-/ הוא קישור פנימי באתר. פסקה שיש בה רק קישור פנימי אחד מוצגת ככפתור.
        </p>
        {form.sections.map((s, si) => (
          <fieldset key={s._k} className="be-section">
            <legend>פרק {si + 1}</legend>
            <div className="be-row">
              <input type="text" className="be-h" aria-label={`כותרת פרק ${si + 1}`} placeholder="כותרת הפרק (מומלץ בצורת שאלה)" maxLength={200}
                value={s.h} onChange={(e) => setSection(si, { h: e.target.value })} />
              <ItemTools i={si} n={form.sections.length} label={`פרק ${si + 1}`}
                onMove={(d) => setForm((f) => ({ ...f, sections: move(f.sections, si, d) }))}
                onDrop={() => setForm((f) => ({ ...f, sections: drop(f.sections, si) }))} />
            </div>
            {s.blocks.map((b, bi) => (
              <div key={b._k} className="be-block">
                <div className="be-row">
                  <select aria-label="סוג הבלוק" value={b.type} onChange={(e) => setBlock(si, bi, { type: e.target.value })}>
                    {BLOCK_TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                  </select>
                  <ItemTools i={bi} n={s.blocks.length} label="בלוק"
                    onMove={(d) => setSection(si, { blocks: move(s.blocks, bi, d) })}
                    onDrop={() => setSection(si, { blocks: drop(s.blocks, bi) })} />
                </div>
                <textarea aria-label="תוכן הבלוק" rows={b.type === 'p' || b.type === 'tip' ? 3 : 5} maxLength={6000} value={b.text}
                  onChange={(e) => setBlock(si, bi, { text: e.target.value })} />
                {BLOCK_HINT[b.type] && <p className="hint">{BLOCK_HINT[b.type]}</p>}
              </div>
            ))}
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setSection(si, { blocks: [...s.blocks, { _k: key(), type: 'p', text: '' }] })}>+ בלוק</button>
          </fieldset>
        ))}
        <button type="button" className="btn btn-outline" onClick={() => setForm((f) => ({ ...f, sections: [...f.sections, { _k: key(), id: '', h: '', blocks: [{ _k: key(), type: 'p', text: '' }] }] }))}>+ פרק</button>
      </section>

      <section className="card be-card" aria-labelledby="be-faq">
        <h2 id="be-faq">שאלות נפוצות</h2>
        <p className="hint">מוצגות בסוף המאמר, ונשלחות לגוגל כנתונים מובנים (FAQ). שאלה בלי תשובה לא נשמרת.</p>
        {form.faq.map((q, i) => (
          <div key={q._k} className="be-block">
            <div className="be-row">
              <input type="text" aria-label={`שאלה ${i + 1}`} placeholder="השאלה" maxLength={400} value={q.q} onChange={(e) => setFaq(i, { q: e.target.value })} />
              <ItemTools i={i} n={form.faq.length} label={`שאלה ${i + 1}`}
                onMove={(d) => setForm((f) => ({ ...f, faq: move(f.faq, i, d) }))}
                onDrop={() => setForm((f) => ({ ...f, faq: drop(f.faq, i) }))} />
            </div>
            <textarea aria-label={`תשובה ${i + 1}`} placeholder="התשובה" rows={2} maxLength={3000} value={q.a} onChange={(e) => setFaq(i, { a: e.target.value })} />
          </div>
        ))}
        <button type="button" className="btn btn-outline btn-sm" onClick={() => setForm((f) => ({ ...f, faq: [...f.faq, { _k: key(), q: '', a: '' }] }))}>+ שאלה</button>
      </section>

      <section className="card be-card" aria-labelledby="be-promo">
        <h2 id="be-promo">משחק מוכן בתוך המאמר</h2>
        <p className="hint">כרטיס עם שאלה לטעימה וכפתור לקבלת המשחק, אחרי הפרק הראשון. הטקסט והעיצוב – בניהול ← משחקים מוכנים ← "הקפצה ופרסום". מוצג כל עוד המשחק פעיל, גם אחרי החג.</p>
        <div className="field le-field">
          <label htmlFor="be-pack">המשחק</label>
          <select id="be-pack" value={form.promo_pack} onChange={set('promo_pack')}>
            <option value="">בלי כרטיס</option>
            {packs.map((p) => <option key={p.id} value={p.id}>{p.title}{p.active ? '' : ' (מושבת, לא יוצג עד שיופעל)'}</option>)}
          </select>
        </div>
      </section>

      <section className="card be-card" aria-labelledby="be-rel">
        <h2 id="be-rel">מאמרים קשורים</h2>
        <p className="hint">מוצגים בסוף המאמר ("עוד מהבלוג"). רק מאמרים שפורסמו מוצגים באתר.</p>
        {related.length ? (
          <div className="be-related">
            {related.map((o) => (
              <label key={o.id} className="check-line">
                <input type="checkbox" checked={form.related.includes(o.slug)}
                  onChange={(e) => setForm((f) => ({ ...f, related: e.target.checked ? [...f.related, o.slug] : f.related.filter((r) => r !== o.slug) }))} />
                <span>{o.title}{o.status !== 'published' && <small className="muted"> (טיוטה)</small>}</span>
              </label>
            ))}
          </div>
        ) : <p className="muted">אין עוד מאמרים.</p>}
      </section>

      <div className={`le-savebar be-savebar${dirty ? '' : ' is-clean'}`}>
        <span>{dirty ? 'יש שינויים שלא נשמרו' : isNew ? 'מאמר חדש' : 'כל השינויים נשמרו'}</span>
        {form.status === 'draft' && <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={(e) => save(e, 'published')}>שמירה ופרסום</button>}
        <button type="submit" className="btn btn-primary btn-sm" disabled={busy || (!dirty && !isNew)}>{form.status === 'published' ? 'שמירה' : 'שמירת טיוטה'}</button>
      </div>
    </form>
  );
}

// תמונת השער: תצוגה, העלאה / החלפה, פתיחה בגודל מלא (להורדה) והסרה
function ImageBox({ post, onChange }) {
  const toast = useToast();
  const confirm = useConfirm();
  const input = useRef(null);
  const [busy, setBusy] = useState(false);

  const upload = async (file) => {
    if (!file) return;
    const fd = new FormData();
    fd.append('image', file);
    setBusy(true);
    try {
      onChange(await api(`/api/admin/blog/${post.id}/image`, { method: 'POST', body: fd }));
      toast('התמונה עודכנה');
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };
  const removeImage = async () => {
    if (!(await confirm({ title: 'הסרת התמונה', text: 'להסיר את תמונת השער מהמאמר? המאמר יוצג בלי תמונה, ובשיתוף יופיע הסמל של 7-בום.', ok: 'הסרה', tone: 'warn' }))) return;
    setBusy(true);
    try {
      onChange(await api(`/api/admin/blog/${post.id}/image`, { method: 'DELETE' }));
      toast('התמונה הוסרה');
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="be-image">
      {post.image
        ? <img src={post.image} alt="" className="be-image-preview" />
        : <div className="be-image-preview be-image-empty">אין תמונת שער</div>}
      <div className="be-image-side">
        {post.image && <p className="hint">{post.image_w && `${post.image_w}×${post.image_h} פיקסלים`}</p>}
        <input ref={input} type="file" accept="image/png,image/jpeg,image/gif" hidden onChange={(e) => upload(e.target.files?.[0])} />
        <div className="actions">
          <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => input.current?.click()}>{post.image ? 'החלפת תמונה' : 'העלאת תמונה'}</button>
          {post.image && <a href={post.image} target="_blank" rel="noreferrer" download className="btn btn-ghost btn-sm">הורדה / פתיחה</a>}
          {post.image && <button type="button" className="btn btn-danger btn-sm" disabled={busy} onClick={removeImage}>הסרת התמונה</button>}
        </div>
        <p className="hint">JPG, PNG או GIF עד 4MB. מומלץ 1200×630 פיקסלים – כך היא נראית טוב גם בשיתוף בוואטסאפ ובגוגל.</p>
      </div>
    </div>
  );
}
