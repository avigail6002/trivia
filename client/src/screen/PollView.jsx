import { useEffect, useState } from 'react';

// חלקי שאלת הסקר: שאלת ההערכה ("כמה אחוז בחרו ב-X?") ולוח התוצאות בחשיפה.
// הזרימה עצמה (הצבעה -> הערכה -> חשיפה -> הדחה) מנוהלת ב-QuestionView.

const askOpt = (q) => (q.options || []).find((o) => o.n === (q.ask_option ?? 1)) || q.options?.[0];

export function pollPrompt(q, asText) {
  const o = askOpt(q);
  const label = o ? o.text : `תשובה ${q.ask_option ?? 1}`;
  if (asText) return `כמה אחוז בחרו ב"${label}"?`;
  return (
    <div className="sx-estq">
      <small>{q.text}</small>
      <h1>כמה אחוז בחרו ב<em>«{label}»</em>?</h1>
    </div>
  );
}

export function PollAnswer({ q, poll }) {
  const [grown, setGrown] = useState(false);
  useEffect(() => { const t = setTimeout(() => setGrown(true), 120); return () => clearTimeout(t); }, []);
  const opts = q.options || [];
  const ask = poll?.ask_option ?? q.ask_option ?? 1;
  const pctOf = (o) => {
    const v = poll?.percents?.[o.n - 1];
    if (v != null) return Number(v);
    const votes = poll?.votes || [];
    const sum = votes.reduce((a, b) => a + (Number(b) || 0), 0);
    return sum ? ((Number(votes[o.n - 1]) || 0) / sum) * 100 : 0;
  };
  const target = opts.find((o) => o.n === ask);
  return (
    <div className="sx-pollans">
      {target && (
        <div className="sx-truth sx-truth-poll">
          <small>בחרו ב«{target.text}»</small>
          <b dir="ltr">{Math.round(pctOf(target))}%</b>
        </div>
      )}
      <div className="sx-pbars">
        {opts.map((o, i) => {
          const p = pctOf(o);
          const votes = poll?.votes?.[o.n - 1];
          return (
            <div key={o.n} className={`sx-pbar ${o.n === ask ? 'is-ask' : ''}`} style={{ '--i': i }}>
              <span className="sx-opt-n">{o.n}</span>
              <div className="sx-pbar-main">
                <div className="sx-pbar-t"><span>{o.text}</span><b dir="ltr">{Math.round(p)}%</b></div>
                <div className="sx-pbar-track"><i style={{ width: grown ? `${Math.max(1.5, p)}%` : '0%', transitionDelay: `${i * 120}ms` }} /></div>
              </div>
              {votes != null && <small className="sx-pbar-v">{votes}</small>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// מספר שעולה בהדרגה מ-0 עד הערך (לאחוזים בלוח התוצאות)
function useCountUp(value, { delay = 0, ms = 1400 } = {}) {
  const [v, setV] = useState(0);
  useEffect(() => {
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) { setV(value); return undefined; }
    let raf = 0;
    const t0 = performance.now() + delay;
    const tick = (now) => {
      const k = Math.min(1, Math.max(0, (now - t0) / ms));
      setV(value * (1 - (1 - k) ** 3));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, delay, ms]);
  return v;
}

function ResultColumn({ o, i, p, votes, max, ask }) {
  const shown = useCountUp(p, { delay: 300 + i * 160 });
  const h = max > 0 ? Math.max(3, (p / max) * 100) : 3;
  return (
    <div className={`sx-prc ${ask ? 'is-ask' : ''}`} style={{ '--i': i }}>
      <b className="sx-prc-pct" dir="ltr">{Math.round(shown)}%</b>
      <div className="sx-prc-well">
        <i className="sx-prc-bar" style={{ '--h': `${h}%` }} />
      </div>
      <span className="sx-prc-n">{o.n}</span>
      <span className="sx-prc-t">{o.text}</span>
      {votes != null && <small className="sx-prc-v">{votes === 1 ? 'קול אחד' : `${votes} קולות`}</small>}
    </div>
  );
}

// שלב poll_result: תוצאות ההצבעה על כל המסך – עמודות שעולות, ההערכה שנשאלה מודגשת.
// רק אחרי זה (בלחיצה הבאה) מגיעה החשיפה וההדחה לפי ההערכות
export function PollResultView({ q, poll }) {
  const opts = q.options || [];
  const ask = poll?.ask_option ?? q.ask_option ?? 1;
  const votes = poll?.votes || [];
  const total = poll?.total ?? votes.reduce((a, b) => a + (Number(b) || 0), 0);
  const pctOf = (o) => {
    const v = poll?.percents?.[o.n - 1];
    if (v != null) return Number(v);
    return total ? ((Number(votes[o.n - 1]) || 0) / total) * 100 : 0;
  };
  const max = Math.max(0, ...opts.map(pctOf));
  const target = opts.find((o) => o.n === ask);
  const askPct = useCountUp(target ? pctOf(target) : 0, { delay: 300 + opts.length * 160 + 900, ms: 1100 });
  return (
    <div className="sx-pollres">
      <div className="sx-pollres-head">
        <span className="sx-pollres-tag">🗳 תוצאות הסקר</span>
        <h1>{q.text}</h1>
      </div>
      <div className={`sx-prc-row n${opts.length}`}>
        {opts.map((o, i) => (
          <ResultColumn key={o.n} o={o} i={i} p={pctOf(o)} votes={votes[o.n - 1] ?? null} max={max} ask={o.n === ask} />
        ))}
      </div>
      {target && (
        <div className="sx-pollres-call" style={{ '--d': `${300 + opts.length * 160 + 800}ms` }}>
          <span>בחרו ב«{target.text}»</span>
          <b dir="ltr">{Math.round(askPct)}%</b>
          <small>{total ? `${total} הצביעו` : 'אף אחד לא הצביע'} · עכשיו נראה מי העריך הכי קרוב 🎯</small>
        </div>
      )}
    </div>
  );
}
