import { useEffect, useRef, useState } from 'react';
import { sound } from './sound.js';

// סרגל שליטה צף למצב הדגמה – באותם קיצורים של מסך ההקרנה האמיתי:
// רווח/Enter/← – השלב הבא · → – הקודם · S – כל התגובות מיד (ואם כבר הגיעו – הלאה)
// P / R – ריצה עצמית: הפעלה / השהיה · Z – הקפאה / המשך · L – טבלה · A – כל התגובות · + – תגובה אחת
// G – יציע/יציאה · D – הסתרת הסרגל · H / ? – עזרה · Esc – סגירת עזרה/טבלה · F – מסך מלא
export default function DemoBar({ demo }) {
  const [hidden, setHidden] = useState(false);
  const [help, setHelp] = useState(false);
  const { step, stepIdx, steps, go, next, prev, add, fill, auto, setAuto, lb, setLb, mode, setMode, count, max, restart, play, setPlay, paused, togglePause } = demo;

  const keyHandler = useRef(() => {});
  keyHandler.current = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target.closest?.('select, input, textarea')) return;
    const primary = e.key === ' ' || e.key === 'Enter';
    // רווח/Enter על כפתור ממוקד – מפעיל את הכפתור עצמו
    if (primary && e.target.closest?.('button, a, [role=button]')) return;
    if (e.repeat && !e.key.startsWith('Arrow')) return;
    const fillOrNext = () => (max && count < max ? fill() : next());
    if (primary || e.key === 'ArrowLeft' || e.key === 'PageDown') { e.preventDefault(); next(); return; }
    if (e.key === 'ArrowRight' || e.key === 'PageUp') { e.preventDefault(); prev(); return; }
    if (e.key === '+' || e.code === 'NumpadAdd') { e.preventDefault(); add(); return; }
    switch (e.code) {
      case 'KeyS': e.preventDefault(); fillOrNext(); break;
      case 'KeyZ': e.preventDefault(); togglePause(); break;
      case 'KeyP': case 'KeyR': e.preventDefault(); setPlay((p) => !p); break;
      case 'KeyA': e.preventDefault(); fill(); break;
      case 'KeyL': e.preventDefault(); setLb((x) => !x); break;
      case 'KeyB': e.preventDefault(); sound.unlock(); sound.setMusicOn(!sound.musicOn); break;
      case 'KeyN': e.preventDefault(); sound.unlock(); sound.setMuted(!sound.muted); break;
      case 'KeyG': e.preventDefault(); setMode((m) => (m === 'gallery' ? 'out' : 'gallery')); break;
      case 'KeyD': e.preventDefault(); setHidden((x) => !x); break;
      case 'KeyH': case 'Slash': e.preventDefault(); setHelp((h) => !h); break;
      case 'Escape':
        if (help) setHelp(false);
        else if (lb) setLb(false);
        break;
      default:
    }
  };
  useEffect(() => {
    const h = (e) => keyHandler.current(e);
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);

  const helpBox = help && (
    <div className="sx-rm-help" onClick={() => setHelp(false)}>
      <div className="sx-rm-help-in">
        <h2>קיצורי מקלדת – הדגמה</h2>
        <dl>
          <dt>רווח / Enter / ←</dt><dd>השלב הבא</dd>
          <dt>→</dt><dd>השלב הקודם</dd>
          <dt>P / R</dt><dd>ריצה עצמית – הפעלה / השהיה</dd>
          <dt>Z</dt><dd>הקפאת ההדמיה (שעון, תגובות וריצה) / המשך</dd>
          <dt>S</dt><dd>כל התגובות מיד (ואם כבר הגיעו – הלאה)</dd>
          <dt>A</dt><dd>כל התגובות מיד</dd>
          <dt>+</dt><dd>תגובה / ניחוש אחד</dd>
          <dt>L</dt><dd>הצגת / הסתרת טבלה</dd>
          <dt>B</dt><dd>הפעלת / כיבוי מוזיקת רקע</dd>
          <dt>N</dt><dd>הפעלת / השתקת הצלילים (בלי המנגינה)</dd>
          <dt>G</dt><dd>מודחים: יציע / יציאה</dd>
          <dt>F</dt><dd>מסך מלא</dd>
          <dt>D</dt><dd>הסתרת / הצגת סרגל ההדגמה</dd>
          <dt>Esc</dt><dd>סגירת עזרה / טבלה</dd>
        </dl>
      </div>
    </div>
  );

  if (hidden) {
    return <>{helpBox}<button type="button" className="sx-demo-pill" onClick={() => setHidden(false)}>הדגמה{paused ? ' ❄' : play ? ' ▶' : ''} ▴</button></>;
  }
  const lobby = step.scene === 'lobby';
  const boom = step.scene === 'boom';
  const stop = (fn) => (e) => { e.currentTarget.blur(); fn(e); };
  return (
    <>
      {helpBox}
      <div className="sx-demo">
        <span className="sx-demo-tag">מצב הדגמה</span>
        <button type="button" className={play ? 'is-on' : ''} onClick={stop(() => setPlay((p) => !p))} title="ריצה עצמית בין כל השלבים (P / R)">
          {play ? '⏸ השהיה' : '▶ הרצה'}
        </button>
        <button type="button" className={paused ? 'is-on' : ''} onClick={stop(togglePause)} title="הקפאת ההדמיה – השעון, התגובות והריצה העצמית נעצרים (Z)">
          {paused ? '▶ המשך' : '❄ הקפאה'}
        </button>
        <span className="sx-demo-sep" />
        <button type="button" onClick={stop(prev)} disabled={stepIdx === 0} title="הקודם (→)">→</button>
        <select value={stepIdx} onChange={(e) => { go(Number(e.target.value)); e.target.blur(); }}>
          {steps.map((s, i) => <option key={s.id} value={i}>{i + 1}. {s.label}</option>)}
        </select>
        <button type="button" onClick={stop(next)} disabled={stepIdx === steps.length - 1} title="הבא (רווח / ←)">←</button>
        <span className="sx-demo-sep" />
        <button type="button" onClick={stop(add)} disabled={!max || count >= max} title="+">{lobby ? '+ שחקן' : boom ? '+ ניחוש' : '+ תגובה'}</button>
        <button type="button" onClick={stop(fill)} disabled={!max || count >= max} title="A">הכל</button>
        {max > 0 && <span className="sx-demo-count">{count}/{max}</span>}
        <label className="sx-demo-chk"><input type="checkbox" checked={auto} onChange={(e) => { setAuto(e.target.checked); e.target.blur(); }} /> תגובות אוטומטיות</label>
        <button type="button" onClick={stop(restart)} title="איפוס שעון ותגובות">↺</button>
        <button type="button" className={lb ? 'is-on' : ''} onClick={stop(() => setLb((x) => !x))} title="L">טבלה</button>
        <button type="button" className={mode === 'gallery' ? 'is-on' : ''} onClick={stop(() => setMode((m) => (m === 'gallery' ? 'out' : 'gallery')))} title="G – מצב מודחים">{mode === 'gallery' ? 'יציע' : 'יציאה'}</button>
        <button type="button" onClick={stop(() => setHelp((h) => !h))} title="קיצורי מקלדת (H)">?</button>
        <button type="button" onClick={stop(() => setHidden(true))} title="הסתרה (D)">✕</button>
      </div>
    </>
  );
}
