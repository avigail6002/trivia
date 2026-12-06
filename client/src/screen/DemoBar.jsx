import { useEffect, useState } from 'react';

// סרגל שליטה צף למצב הדגמה. קיצורים: ← הבא, → הקודם, רווח = תגובה/ניחוש, A = הכל, L = טבלה, G = יציע/יציאה, H = הסתרה
export default function DemoBar({ demo }) {
  const [hidden, setHidden] = useState(false);
  const { step, stepIdx, steps, go, next, prev, add, fill, auto, setAuto, lb, setLb, mode, setMode, count, max, restart } = demo;

  useEffect(() => {
    const onKey = (e) => {
      if (e.target.closest?.('select, input, textarea')) return;
      const key = (e.key || '').toLowerCase();
      if (e.key === 'ArrowLeft' || e.key === 'PageDown') { e.preventDefault(); next(); }
      else if (e.key === 'ArrowRight' || e.key === 'PageUp') { e.preventDefault(); prev(); }
      else if (e.key === ' ' || e.key === '+') { e.preventDefault(); add(); }
      else if (key === 'a') fill();
      else if (key === 'l') setLb((x) => !x);
      else if (key === 'g') setMode((m) => (m === 'gallery' ? 'out' : 'gallery'));
      else if (key === 'h') setHidden((x) => !x);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [next, prev, add, fill, setLb, setMode]);

  if (hidden) {
    return <button type="button" className="sx-demo-pill" onClick={() => setHidden(false)}>הדגמה ▴</button>;
  }
  const lobby = step.scene === 'lobby';
  const boom = step.scene === 'boom';
  return (
    <div className="sx-demo">
      <span className="sx-demo-tag">מצב הדגמה</span>
      <button type="button" onClick={prev} disabled={stepIdx === 0} title="הקודם (→)">→</button>
      <select value={stepIdx} onChange={(e) => go(Number(e.target.value))}>
        {steps.map((s, i) => <option key={s.id} value={i}>{i + 1}. {s.label}</option>)}
      </select>
      <button type="button" onClick={next} disabled={stepIdx === steps.length - 1} title="הבא (←)">←</button>
      <span className="sx-demo-sep" />
      <button type="button" onClick={add} disabled={!max || count >= max} title="רווח">{lobby ? '+ שחקן' : boom ? '+ ניחוש' : '+ תגובה'}</button>
      <button type="button" onClick={fill} disabled={!max || count >= max} title="A">הכל</button>
      {max > 0 && <span className="sx-demo-count">{count}/{max}</span>}
      <label className="sx-demo-chk"><input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} /> אוטומטי</label>
      <button type="button" onClick={restart} title="איפוס שעון ותגובות">↺</button>
      <button type="button" className={lb ? 'is-on' : ''} onClick={() => setLb((x) => !x)} title="L">טבלה</button>
      <button type="button" className={mode === 'gallery' ? 'is-on' : ''} onClick={() => setMode((m) => (m === 'gallery' ? 'out' : 'gallery'))} title="G – מצב מודחים">{mode === 'gallery' ? 'יציע' : 'יציאה'}</button>
      <button type="button" onClick={() => setHidden(true)} title="H">✕</button>
    </div>
  );
}
