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
