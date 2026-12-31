import { Fragment, useLayoutEffect } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { QUOTE_PATH, buttonOf } from '../../../shared/blogMarkup.mjs';
import Rich from '../components/Rich.jsx';
import { prefetchPublic, usePublicData } from '../boot.js';
import SiteHeader, { SiteFooter, useLanding } from './SiteHeader.jsx';
import ReelShowcase from './ReelShowcase.jsx';
import { PromoCard } from './Promo.jsx';
import { usePageMeta } from './Landing.jsx';
import '../styles/landing.css';
import Loading from '../components/Loading.jsx';
import { useNavType } from '../navType.js';

// הבלוג: ‎/blog – רשימת המאמרים, ‎/blog/:slug – מאמר.
// המאמרים במסד ונערכים בניהול מערכת ← תוכן והגדרות ← בלוג (BlogEditor.jsx). הנתונים מגיעים בדרך כלל כבר בתוך הדף
// (services/boot.js), ואחרת מ-GET /api/public/blog ו-‎/api/public/blog/<slug>. השרת מכניס את אותו מאמר גם ל-HTML
// בשביל גוגל ומנועי ה-AI, יחד עם הנתונים המובנים (services/blog.js). בתוך טקסט: **מודגש** ו-[טקסט](/כתובת) – shared/blogMarkup.mjs.
// ‎?preview=1 – תצוגה מקדימה של טיוטה (למנהלת המחוברת בלבד)

const AUTHOR = 'צוות 7-בום';

const dateHe = (iso) => (iso ? new Date(`${iso}T12:00:00Z`).toLocaleDateString('he-IL', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : '');

function Block({ b }) {
  const button = b.p && buttonOf(b.p);
  if (button) return <p className="ln-blog-go"><Link to={button.href} className="ln-btn ln-btn-primary">{button.v}</Link></p>;
  if (b.p) return <p><Rich text={b.p} /></p>;
  if (b.ul) return <ul>{b.ul.map((t, i) => <li key={i}><Rich text={t} /></li>)}</ul>;
  if (b.ol) return <ol>{b.ol.map((t, i) => <li key={i}><Rich text={t} /></li>)}</ol>;
  if (b.tip) return <aside className="ln-blog-tip"><strong>טיפ:</strong> <Rich text={b.tip} /></aside>;
  if (b.table) {
    return (
      <div className="ln-blog-table">
        <table>
          <thead><tr>{b.table.head.map((h, i) => <th key={i} scope="col"><Rich text={h} /></th>)}</tr></thead>
          <tbody>{b.table.rows.map((r, i) => <tr key={i}>{r.map((cell, k) => <td key={k}><Rich text={cell} /></td>)}</tr>)}</tbody>
        </table>
      </div>
    );
  }
  return null;
}

function Crumbs({ items }) {
  return (
    <nav className="ln-crumbs" aria-label="פירורי לחם">
      <ol>
        {items.map((it, i) => (
          <li key={i} aria-current={it.to ? undefined : 'page'}>{it.to ? <Link to={it.to}>{it.name}</Link> : it.name}</li>
        ))}
      </ol>
    </nav>
  );
}

function Meta({ a }) {
  return (
    <p className="ln-blog-meta">
      {AUTHOR}
      {a.published && <> · <time dateTime={a.published}>{dateHe(a.published)}</time></>}
      {a.updated && a.updated !== a.published && <> · עודכן <time dateTime={a.updated}>{dateHe(a.updated)}</time></>}
      {' · '}{a.minutes} דקות קריאה
    </p>
  );
}

// המאמר נטען כבר כשעומדים על הכרטיס, כדי שהמעבר אליו יהיה מיידי
const PostLink = ({ a }) => {
  const warm = () => prefetchPublic(`blog:${a.slug}`, `/api/public/blog/${encodeURIComponent(a.slug)}`);
  return <Link to={`/blog/${a.slug}`} onPointerEnter={warm} onPointerDown={warm} onFocus={warm}>{a.title}</Link>;
};

const Thumb = ({ a, first = false }) => (a.image
  ? <img className="ln-blog-thumb" src={a.image} alt="" loading={first ? 'eager' : 'lazy'} width={a.image_w || undefined} height={a.image_h || undefined} />
  : null);

// כרטיס בדף הבלוג. top – המאמר הראשון: רחב, התמונה לצד הטקסט (הסדר והמאמר שבראש נקבעים בניהול)
function IndexCard({ a, top = false }) {
  return (
    <article className={`ln-blog-card ${top ? 'is-top' : ''}`}>
      <Thumb a={a} first={top} />
      <h2><PostLink a={a} /></h2>
      <p>{a.excerpt}</p>
      <p className="ln-blog-meta">{a.published && <><time dateTime={a.published}>{dateHe(a.published)}</time> · </>}{a.minutes} דקות קריאה</p>
    </article>
  );
}

function BlogIndex({ data }) {
  const idx = data.index;
  usePageMeta(idx.metaTitle, idx.description, '/blog');
  return (
    <>
      <Crumbs items={[{ name: 'דף הבית', to: '/' }, { name: 'בלוג' }]} />
      <h1 className="ln-h1 ln-blog-title">{idx.title}</h1>
      <p className="ln-lead">{idx.lead}</p>
      {data.posts.length ? (
        <>
          <IndexCard a={data.posts[0]} top />
          <ul className="ln-blog-list">
            {data.posts.slice(1).map((a) => <li key={a.slug}><IndexCard a={a} /></li>)}
          </ul>
        </>
      ) : <p>עוד אין מאמרים בבלוג.</p>}
    </>
  );
}

// הקריאה לפעולה בסוף המאמר. quote – מאמר שמזמין להצעת מחיר (יש בו קישור לטופס המוסדות)
function BottomCta({ quote }) {
  return (
    <aside className="ln-blog-cta" aria-labelledby="blog-cta-h">
      <h2 id="blog-cta-h">{quote ? 'רוצים משחק כזה אצלכם?' : 'רוצים לנסות במשחק הבא שלכם?'}</h2>
      <p>{quote ? 'כתבו לנו את שם המוסד, כמה משתתפים בערך ומתי האירוע, ונחזור אליכם עם הצעה.' : 'נרשמים בחינם, בונים משחק בכמה דקות, וכל המשתתפים עונים מהטלפון.'}</p>
      <div className="ln-cta">
        {quote ? <Link to={QUOTE_PATH} className="ln-btn ln-btn-primary">לקבלת הצעת מחיר</Link> : <Link to="/signup" className="ln-btn ln-btn-primary">להרשמה חינם</Link>}
        <Link to="/boom" className="ln-btn ln-btn-ghost">לצפייה בהדגמה</Link>
      </div>
    </aside>
  );
}

function BlogArticle({ a, all }) {
  usePageMeta(a.metaTitle || a.title, a.description, `/blog/${a.slug}`);
  const bySlug = new Map((all?.posts || []).map((p) => [p.slug, p]));
  const related = (a.related || []).map((s) => bySlug.get(s)).filter(Boolean);
  const org = JSON.stringify(a.sections).includes(QUOTE_PATH);   // מאמר למוסדות: יש בו קישור להצעת מחיר
  return (
    <>
      {a.status === 'draft' && <p className="ln-draft" role="note">תצוגה מקדימה של טיוטה – המאמר עוד לא מפורסם</p>}
      <Crumbs items={[{ name: 'דף הבית', to: '/' }, { name: 'בלוג', to: '/blog' }, { name: a.title }]} />
      <article className="ln-blog-article">
        <header>
          <h1 className="ln-h1 ln-blog-title">{a.title}</h1>
          <Meta a={a} />
        </header>

        {a.image && (
          <figure className="ln-blog-cover">
            <img src={a.image} alt={a.image_alt || a.title} width={a.image_w || undefined} height={a.image_h || undefined} />
          </figure>
        )}

        {a.summary && (
          <div className="ln-blog-summary">
            <h2>התשובה הקצרה</h2>
            <p><Rich text={a.summary} /></p>
          </div>
        )}

        {org && (
          <>
            <ReelShowcase set="org" title="כך נראה משחק של 300 שחקנים ב-6 קבוצות" />
            <p className="ln-reel-go"><Link to={QUOTE_PATH} className="ln-btn ln-btn-primary">לקבלת הצעת מחיר</Link></p>
          </>
        )}

        {a.sections.length > 1 && (
          <nav className="ln-blog-toc" aria-label="תוכן העניינים">
            <h2>במאמר</h2>
            <ol>
              {a.sections.map((s) => <li key={s.id}><a href={`#${s.id}`}>{s.h}</a></li>)}
              {a.faq?.length > 0 && <li><a href="#faq">שאלות נפוצות</a></li>}
            </ol>
          </nav>
        )}

        {a.sections.map((s, i) => (
          <Fragment key={s.id}>
          {i === Math.min(1, a.sections.length - 1) && a.promo && <div className="pr-in-blog"><PromoCard promo={a.promo} as="h2" /></div>}
          <section id={s.id} aria-labelledby={`${s.id}-h`}>
            {s.h && <h2 id={`${s.id}-h`}>{s.h}</h2>}
            {s.blocks.map((b, k) => <Block key={k} b={b} />)}
          </section>
          </Fragment>
        ))}

        {a.faq?.length > 0 && (
          <section id="faq" className="ln-blog-faq" aria-labelledby="faq-h">
            <h2 id="faq-h">שאלות נפוצות</h2>
            {a.faq.map((f, i) => (
              <Fragment key={i}>
                <h3><Rich text={f.q} /></h3>
                <p><Rich text={f.a} /></p>
              </Fragment>
            ))}
          </section>
        )}
      </article>

      <BottomCta quote={org} />

      {related.length > 0 && (
        <aside className="ln-blog-related" aria-labelledby="related-h">
          <h2 id="related-h">עוד מהבלוג</h2>
          <ul className="ln-blog-list">
            {related.map((r) => (
              <li key={r.slug}>
                <article className="ln-blog-card">
                  <Thumb a={r} />
                  <h3><PostLink a={r} /></h3>
                  <p>{r.excerpt}</p>
                </article>
              </li>
            ))}
          </ul>
        </aside>
      )}
    </>
  );
}

function NotFound() {
  usePageMeta('הדף לא נמצא – הבלוג של 7-בום', '', '/blog');
  return (
    <div className="ln-blog-missing">
      <h1 className="ln-h1 ln-blog-title">המאמר לא נמצא</h1>
      <p>ייתכן שהכתובת השתנתה. כל המאמרים נמצאים <Link to="/blog">בעמוד הבלוג</Link>.</p>
    </div>
  );
}

function ArticleRoute({ slug }) {
  const [params] = useSearchParams();
  const preview = params.get('preview') === '1';
  // undefined – בטעינה; null – לא נמצא
  const post = usePublicData(preview ? `blog-preview:${slug}` : `blog:${slug}`, `/api/public/blog/${encodeURIComponent(slug)}${preview ? '?preview=1' : ''}`);
  const all = usePublicData('blog', '/api/public/blog');
  if (post === undefined) return <Loading />;
  return post ? <BlogArticle key={post.slug} a={post} all={all} /> : <NotFound />;
}

function IndexRoute() {
  const data = usePublicData('blog', '/api/public/blog');
  if (data === undefined) return <Loading />;
  return data ? <BlogIndex data={data} /> : <p>הבלוג לא נטען. נסו לרענן את הדף.</p>;
}

export default function Blog() {
  const { slug } = useParams();
  const { c, ready } = useLanding();

  // מעבר בין מאמרים – מתחילת הדף (אלא אם הכתובת מפנה לפרק מסוים)
  const navType = useNavType();
  useLayoutEffect(() => { if (navType !== 'POP' && !window.location.hash) window.scrollTo(0, 0); }, [slug]);

  return (
    <div className="ln-root" dir="rtl" lang="he">
      <a href="#main" className="ln-skip">דלג לתוכן</a>
      <SiteHeader />
      <main id="main" tabIndex={-1} className={`ln-wrap ln-blog ${slug ? '' : 'is-index'}`}>
        {slug ? <ArticleRoute slug={slug} /> : <IndexRoute />}
      </main>
      {ready && <SiteFooter c={c} />}
    </div>
  );
}
