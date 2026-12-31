import ReelShowcase from './ReelShowcase.jsx';
import PublicContact from './PublicContact.jsx';
import { FaqItem, FeatureList, Steps } from './LandingParts.jsx';

// ‎/institutions – הדף למוסדות: ההדמיה, היתרונות, השלבים, מי מפעיל, שאלות וטופס להצעת מחיר.
// הטקסטים – ניהול ← דפי האתר ← "דף למוסדות". הטופס הוא טופס "צור קשר" עם הנושא "מוסדות וקבוצות" (PublicContact)
const toForm = (e) => { e.preventDefault(); document.getElementById('quote')?.scrollIntoView({ behavior: 'smooth' }); };
const Cta = ({ c, big }) => <a href="#quote" onClick={toForm} className={`ln-btn ln-btn-primary ${big ? 'ln-btn-lg' : ''}`}>{c.t('institutions.cta')}</a>;

export default function Institutions({ c }) {
  const why = c.items('institutions');
  const steps = c.items('institutions.how');
  const run = c.items('institutions.run');
  const faq = c.items('institutions.faq', 'q');
  return (
    <div className="ln-org">
      <section className="ln-hero" aria-labelledby="org-title">
        <div className="ln-wrap ln-hero-in">
          <div className="ln-hero-main">
            <h1 id="org-title" className="ln-h1">{c.t('institutions.title')}</h1>
            {c.show('institutions.lead') && <p className="ln-hero-sub">{c.t('institutions.lead')}</p>}
            <div className="ln-cta"><Cta c={c} big /></div>
          </div>
          {c.show('institutions.reel') && <ReelShowcase set="org" title={c.t('institutions.reel')} text={(f) => (f === 'sound' ? c.t('hero.reel', f) : '')} />}
        </div>
      </section>

      {why.length > 0 && (
        <section className="ln-section" aria-labelledby="org-why">
          <div className="ln-wrap">
            <h2 id="org-why" className="ln-h2">{c.t('institutions.why')}</h2>
            <FeatureList c={c} items={why} />
          </div>
        </section>
      )}

      {steps.length > 0 && (
        <section className="ln-section ln-section-alt" aria-labelledby="org-steps">
          <div className="ln-wrap">
            <h2 id="org-steps" className="ln-h2">{c.t('institutions.steps')}</h2>
            <Steps c={c} items={steps} as="h3" />
          </div>
        </section>
      )}

      {run.length > 0 && (
        <section className="ln-section" aria-labelledby="org-run">
          <div className="ln-wrap">
            <h2 id="org-run" className="ln-h2">{c.t('institutions.run')}</h2>
            <FeatureList c={c} items={run} />
            <div className="ln-cta ln-org-cta"><Cta c={c} /></div>
          </div>
        </section>
      )}

      {faq.length > 0 && (
        <section className="ln-section ln-section-alt" aria-labelledby="org-faq">
          <div className="ln-wrap">
            <h2 id="org-faq" className="ln-h2">{c.t('institutions.faq')}</h2>
            <div className="ln-faq">{faq.map((k) => <FaqItem key={k} q={c.t(k, 'q')} a={c.t(k, 'a')} as="h3" />)}</div>
          </div>
        </section>
      )}

      <PublicContact c={c} embed />
    </div>
  );
}
