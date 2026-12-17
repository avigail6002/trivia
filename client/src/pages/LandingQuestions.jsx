import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { TOUR_SHOTS } from '../screen/reelShots.js';
import { PAGES } from './landingContent.js';
import { useReelFrame } from './useReelFrame.js';

// דף "השאלות המיוחדות" (/boom) והכרטיסים שלו בדף הבית.
// לכל סוג שאלה מיוחד (TOUR_SHOTS: בום, שדה מוקשים, אש נגד קרח, ניחוש מילה) – כרטיס בעורך (boom.<id>):
// שם, תגית, שורה קצרה (לדף הבית), הסבר ו-4 שלבים. ההדגמה – המסך האמיתי של המשחק (/screen/reel?set=tour, ב-iframe),
// עם קטע ארוך לכל סוג; היא מדווחת איזה שלב על המסך (beat), והכרטיס מדגיש אותו. כרטיס מוסתר – גם הקטע שלו יורד מההדגמה.
// ‎/boom#q-mines – פותח את הדף על ההדגמה של שדה המוקשים (כך מקשרים אליו הכרטיסים שבדף הבית).

const STEP_FIELDS = ['s1', 's2', 's3', 's4'];
const pathOf = (id) => PAGES.find((p) => p.id === id)?.path || '/';

// הסוגים שהכרטיס שלהם מוצג (בסדר של ההדגמה)
export const shownTypes = (c) => TOUR_SHOTS.filter((s) => c.show(`boom.${s.id}`));

// מעטפה – בקישור "צרו קשר" (כמו בשורת המוסדות שבדף המחירים)
export const MailIcon = () => (
  <svg className="ln-org-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <rect x="3" y="5" width="18" height="14" rx="3" />
    <path d="m4.5 7.5 7.5 5.5 7.5-5.5" />
  </svg>
);

// ---------- הדף /boom ----------
export function Questions({ c }) {
  const types = shownTypes(c);
  const { hash } = useLocation();
  const { frame, st, send, toggleSound } = useReelFrame();
  const gridRef = useRef(null);
  const stageRef = useRef(null);
  const fromHash = (h) => types.find((s) => `#q-${s.id}` === h)?.id || null;

  // הכתובת של ההדמיה – פעם אחת (שינוי שלה טוען את המסגרת מחדש): רק הקטעים של הכרטיסים המוצגים, ומאיפה להתחיל
  const [src] = useState(() => {
    const q = new URLSearchParams({ set: 'tour' });
    if (types.length && types.length < TOUR_SHOTS.length) q.set('only', types.map((s) => s.id).join(','));
    const first = fromHash(hash);
    if (first) q.set('shot', first);
    return `/screen/reel?${q}`;
  });

  // הגעה עם #q-… – גוללים לכרטיס (במחשב ההדגמה נשארת לידו; בטלפון – להדגמה, שמעל הכרטיסים); ואם כבר בדף – גם עוברים לקטע הזה
  useEffect(() => {
    const id = fromHash(hash);
    if (!id) return;
    const wide = window.matchMedia('(min-width: 1000px)').matches;
    (wide ? document.getElementById(`q-${id}`) : gridRef.current)?.scrollIntoView({ block: 'start' });
    if (st.ready) send({ goId: id });
  }, [hash]); // eslint-disable-line react-hooks/exhaustive-deps

  const watch = (id) => {
    send({ goId: id });
    // בטלפון ההדגמה מעל הכרטיסים – אם היא לא בתצוגה, גוללים אליה
    const r = stageRef.current?.getBoundingClientRect();
    if (r && (r.bottom < 80 || r.top > window.innerHeight - 120)) stageRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const cur = types.find((s) => s.id === st.id) || types[0];
  const title = c.t('boom.player');

  return (
    <section className="ln-section ln-qs" id="boom" aria-labelledby="boom-title">
      <div className="ln-wrap">
        <h1 id="boom-title" className="ln-h2 ln-page-title">{c.t('boom.title')}</h1>
        {c.show('boom.lead') && <p className="ln-lead">{c.t('boom.lead')}</p>}

        <div className="ln-qs-grid" ref={gridRef}>
          {types.length > 0 && (
            <div className="ln-qs-stage" ref={stageRef}>
              <figure className="ln-reel">
                {title && <figcaption className="ln-reel-kicker">{title}</figcaption>}
                <div className={`ln-reel-frame${st.ready ? ' is-ready' : ''}`}>
                  {/* תצוגה בלבד: הכרטיסים שליד ההדגמה מסבירים את מה שעל המסך */}
                  <iframe ref={frame} src={src} title={title || 'הדגמה מהמשחק'} loading="lazy" tabIndex={-1} aria-hidden="true" allow="autoplay" />
                  {st.ready && !st.sound && (
                    <button type="button" className="ln-reel-hint" onClick={toggleSound}>
                      <span aria-hidden="true">🔊</span> {c.t('boom.player', 'sound').trim() || 'הפעלת צלילים'}
                    </button>
                  )}
                </div>
                <div className="ln-reel-bar">
                  <button
                    type="button" className="ln-reel-play" onClick={() => send({ toggle: true })} disabled={!st.ready}
                    aria-label={st.paused ? 'הפעלת ההדגמה' : 'השהיית ההדגמה'} title={st.paused ? 'הפעלה' : 'השהיה'}
                  >
                    <span aria-hidden="true">{st.paused ? '▶' : '❚❚'}</span>
                  </button>
                  <button
                    type="button" className={`ln-reel-play ln-reel-snd${st.sound ? ' is-on' : ''}`} onClick={toggleSound} disabled={!st.ready}
                    aria-pressed={st.sound} aria-label="צלילים" title={st.sound ? 'השתקת הצלילים' : 'הפעלת צלילים'}
                  >
                    <span aria-hidden="true">{st.sound ? '🔊' : '🔇'}</span>
                  </button>
                  <ul className="ln-reel-shots" aria-label="סוגי השאלות בהדגמה">
                    {types.map((s) => {
                      const on = st.ready && s.id === cur?.id;
                      return (
                        <li key={s.id}>
                          <button type="button" className={on ? 'is-on' : ''} aria-current={on ? 'true' : undefined} onClick={() => send({ goId: s.id })} disabled={!st.ready}>
                            <span aria-hidden="true">{s.icon}</span> {c.t(`boom.${s.id}`, 'title')}
                            {on && (
                              <i
                                key={st.n} className="ln-reel-prog" aria-hidden="true"
                                style={{ animationDuration: `${s.dur}ms`, animationPlayState: st.paused ? 'paused' : 'running' }}
                              />
                            )}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              </figure>
            </div>
          )}

          <ol className="ln-qs-cards">
            {types.map((s) => {
              const key = `boom.${s.id}`;
              const on = st.ready && s.id === cur?.id;
              const steps = STEP_FIELDS.map((f, k) => ({ k, text: c.t(key, f).trim() })).filter((x) => x.text);
              const tag = c.t(key, 'tag').trim();
              const text = c.t(key, 'text').trim();
              return (
                <li key={s.id} id={`q-${s.id}`} className={`ln-qcard q-${s.id}${on ? ' is-on' : ''}`}>
                  <div className="ln-qcard-head">
                    <span className="ln-qcard-icon" aria-hidden="true">{s.icon}</span>
                    <div>
                      <h2>{c.t(key, 'title')}</h2>
                      {tag && <span className="ln-qcard-tag">{tag}</span>}
                    </div>
                  </div>
                  {text && <p className="ln-qcard-text">{text}</p>}
                  {steps.length > 0 && (
                    <ol className="ln-qcard-steps">
                      {steps.map(({ k, text: stepText }) => {
                        const state = !on ? '' : k < st.beat ? 'is-done' : k === st.beat ? 'is-now' : '';
                        return (
                          <li key={k} className={state} aria-current={state === 'is-now' ? 'step' : undefined}>
                            <span className="ln-qcard-n" aria-hidden="true">{k + 1}</span>
                            <span>{stepText}</span>
                          </li>
                        );
                      })}
                    </ol>
                  )}
                  <button type="button" className="ln-qcard-watch" onClick={() => watch(s.id)} disabled={!st.ready} aria-pressed={on}>
                    {on ? <><span className="ln-qcard-live" aria-hidden="true" />{c.t('boom.player', 'now')}</> :<><span aria-hidden="true">▶ </span>{c.t('boom.player', 'watch')}</>}
                  </button>
                </li>
              );
            })}
          </ol>
        </div>

        {c.show('boom.groups') && (
          <aside className="ln-qs-groups" aria-labelledby="groups-title">
            <span className="ln-qs-groups-icon" aria-hidden="true">👥</span>
            <div className="ln-qs-groups-text">
              <h2 id="groups-title">{c.t('boom.groups', 'title')}</h2>
              <p>{c.t('boom.groups', 'text')}</p>
            </div>
            {c.t('boom.groups', 'link').trim() && (
              <Link to="/contact?topic=org" className="ln-org-link"><MailIcon />{c.t('boom.groups', 'link')}</Link>
            )}
          </aside>
        )}
      </div>
    </section>
  );
}

// ---------- דף הבית: כרטיס קטן לכל סוג, עם קישור להדגמה שלו ----------
export function UniqueStrip({ c }) {
  const types = shownTypes(c);
  if (!c.section('unique') || !c.pageShown('boom') || !types.length) return null;
  const path = pathOf('boom');
  return (
    <section className="ln-section ln-uniq" id="unique" aria-labelledby="uniq-title">
      <div className="ln-wrap">
        <h2 id="uniq-title" className="ln-h2">{c.t('unique.title')}</h2>
        {c.show('unique.lead') && <p className="ln-lead">{c.t('unique.lead')}</p>}
        <ul className="ln-uniq-list" data-n={types.length}>
          {types.map((s) => {
            const key = `boom.${s.id}`;
            const tag = c.t(key, 'tag').trim();
            const short = c.t(key, 'short').trim();
            return (
              <li key={s.id}>
                <Link to={`${path}#q-${s.id}`} className={`ln-uniq-card q-${s.id}`}>
                  <span className="ln-uniq-icon" aria-hidden="true">{s.icon}</span>
                  <h3>{c.t(key, 'title')}</h3>
                  {tag && <span className="ln-uniq-tag">{tag}</span>}
                  {short && <p>{short}</p>}
                  <span className="ln-uniq-go">▶ {c.t('boom.player', 'watch')}</span>
                </Link>
              </li>
            );
          })}
        </ul>
        {c.show('unique.cta') && (
          <p className="ln-uniq-more"><Link to={path} className="ln-btn ln-btn-ghost">{c.t('unique.cta')} ←</Link></p>
        )}
      </div>
    </section>
  );
}
