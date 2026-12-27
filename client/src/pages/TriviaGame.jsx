import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import DATA from '../../../shared/trivia-free.json';
import { bandOf } from '../admin/heat.js';
import '../styles/trivia.css';

// הטריוויה החינמית (‎/trivia): שחקן אחד, בדפדפן, בלי הרשמה ובלי שיחה. 10 שאלות על ארבעה מקשים, כמו בטלפון (1–4),
// ואז שאלת בום: מספר סודי ב-7 ניחושים לפי קר וחם. הכול רץ בדפדפן, השרת לא שומר כלום.
// השאלות: shared/trivia-free.json. שאלות שכבר נראו לא חוזרות עד שהמאגר נגמר (localStorage)
export const ROUND = 10;
const TRIES = 7;
const QUESTION_POINTS = 100;
const boomPoints = (tries) => (TRIES + 1 - tries) * 100;   // בום בניחוש הראשון – 700, בשביעי – 100
const SEEN = '7b-trivia-seen';

const shuffle = (list) => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};
const readSeen = () => { try { const v = JSON.parse(localStorage.getItem(SEEN)); return { q: v?.q || [], b: v?.b || [] }; } catch { return { q: [], b: [] }; } };

function pick(all, seen, n) {
  const left = all.filter((x) => !seen.includes(x.q));
  const chosen = shuffle(left).slice(0, n);
  if (chosen.length === n) return { chosen, seen: [...seen, ...chosen.map((x) => x.q)] };
  const more = shuffle(all.filter((x) => !chosen.includes(x))).slice(0, n - chosen.length);   // המאגר נגמר – מתחילים מחדש
  return { chosen: [...chosen, ...more], seen: more.map((x) => x.q) };
}

function newRound() {
  const seen = readSeen();
  const q = pick(DATA.questions, seen.q, ROUND);
  const b = pick(DATA.boom, seen.b, 1);
  try { localStorage.setItem(SEEN, JSON.stringify({ q: q.seen, b: b.seen })); } catch { /* גלישה פרטית – שאלות עלולות לחזור */ }
  return { questions: q.chosen.map((x) => ({ ...x, options: shuffle(x.a) })), boom: b.chosen[0] };
}

// כמה חם: 100 – בול. הטווח הוא 1–100, והחום יורד ככל שמתרחקים
const heatOf = (guess, n) => (guess === n ? 100 : Math.max(0, Math.min(99, Math.round(100 - Math.abs(guess - n) * 2.4))));

// הרקע החי: שלג כשקר, גיצים כשחם. temp: ‎-1 (קפוא) עד 1 (אש). burst – התפרצות (תשובה או בום)
function Weather({ temp, burst }) {
  const ref = useRef(null);
  const state = useRef({ temp: 0, now: 0, parts: [], kick: null });
  state.current.temp = temp;
  useEffect(() => { if (burst.n) state.current.kick = burst; }, [burst]);
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    const cv = ref.current; const g = cv.getContext('2d'); const s = state.current;
    let raf = 0; let last = performance.now(); let W = 0; let H = 0;
    const size = () => {
      const d = Math.min(window.devicePixelRatio || 1, 2);
      W = cv.clientWidth; H = cv.clientHeight; cv.width = W * d; cv.height = H * d; g.setTransform(d, 0, 0, d, 0, 0);
    };
    const ro = new ResizeObserver(size); ro.observe(cv); size();
    const add = (hot, x, y, vx, vy, life, r) => { if (s.parts.length < 420) s.parts.push({ hot, x, y, vx, vy, life, max: life, r, w: Math.random() * 7 }); };
    const tick = (t) => {
      raf = requestAnimationFrame(tick);
      const dt = Math.min((t - last) / 1000, 0.05); last = t;
      s.now += (s.temp - s.now) * Math.min(1, dt * 2);
      const rate = (10 + Math.abs(s.now) * 50) * dt * Math.min(1.6, W / 700);
      if (Math.random() < rate) {
        const hot = Math.random() * 2 - 1 < s.now;
        if (hot) add(true, Math.random() * W, H + 8, (Math.random() - 0.5) * 26, -60 - Math.random() * 130, 3 + Math.random() * 3, 0.8 + Math.random() * 1.7);
        else add(false, Math.random() * W, -8, (Math.random() - 0.5) * 22, 24 + Math.random() * 46, 14, 0.8 + Math.random() * 2.2);
      }
      if (s.kick) {
        const { hot, x, y, big } = s.kick; s.kick = null;
        for (let i = 0; i < (big ? 260 : 60); i++) {
          const a = Math.random() * Math.PI * 2; const v = (big ? 620 : 240) * Math.sqrt(Math.random());
          add(hot, x * W, y * H, Math.cos(a) * v, Math.sin(a) * v - (hot ? 90 : 0), 0.7 + Math.random() * (big ? 1.8 : 0.9), 1 + Math.random() * (big ? 3.4 : 2.2));
        }
      }
      g.clearRect(0, 0, W, H);
      g.globalCompositeOperation = 'lighter';
      s.parts = s.parts.filter((p) => p.life > 0 && p.y < H + 20 && p.y > -30);
      for (const p of s.parts) {
        p.life -= dt; p.w += dt * 2;
        const drag = Math.exp(-dt * (Math.hypot(p.vx, p.vy) > 200 ? 2.4 : 0.1)); p.vx *= drag; p.vy *= drag;
        p.x += (p.vx + Math.sin(p.w) * 12) * dt; p.y += p.vy * dt;
        const a = Math.min(1, p.life / (p.max * 0.5));
        const k = p.life / p.max;
        g.fillStyle = p.hot ? `rgba(255,${Math.round(70 + 150 * k)},${Math.round(20 + 70 * k * k)},${a})` : `rgba(205,236,255,${a * 0.75})`;
        g.beginPath(); g.arc(p.x, p.y, p.r, 0, 7); g.fill();
        if (p.hot) { g.fillStyle = `rgba(255,110,20,${a * 0.16})`; g.beginPath(); g.arc(p.x, p.y, p.r * 4, 0, 7); g.fill(); }
      }
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, []);
  return <canvas ref={ref} className="tv-weather" aria-hidden="true" />;
}

function Question({ item, index, marks, onAnswer, onNext }) {
  const [chosen, setChosen] = useState(null);
  const right = item.a[0];
  const nextRef = useRef(null);
  const answer = useCallback((opt, el) => {
    if (chosen !== null) return;
    setChosen(opt);
    onAnswer(opt === right, el);
  }, [chosen, right, onAnswer]);
  useEffect(() => { if (chosen !== null) nextRef.current?.focus({ preventScroll: true }); }, [chosen]);
  // במחשב אפשר גם להקיש 1–4, בדיוק כמו במקשי הטלפון במשחק עצמו
  useEffect(() => {
    const onKey = (e) => {
      const i = Number(e.key) - 1;
      if (e.ctrlKey || e.metaKey || e.altKey || !(i in item.options)) return;
      answer(item.options[i], document.querySelectorAll('.tv-key')[i]);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [item, answer]);

  return (
    <section className="tv-q" aria-label={`שאלה ${index + 1} מתוך ${ROUND}`}>
      <ol className="tv-marks" aria-label="התשובות עד עכשיו">
        {Array.from({ length: ROUND }, (_, i) => <li key={i} className={marks[i] === undefined ? (i === index ? 'now' : '') : marks[i] ? 'hot' : 'cold'}><span className="ln-sr">{marks[i] === undefined ? `שאלה ${i + 1}` : marks[i] ? 'נכון' : 'לא נכון'}</span></li>)}
      </ol>
      <h2>{item.q}</h2>
      <div className="tv-keys">
        {item.options.map((opt, i) => {
          const cls = chosen === null ? '' : opt === right ? 'is-hot' : opt === chosen ? 'is-cold' : 'is-off';
          return (
            <button key={opt} type="button" className={`tv-key ${cls}`} style={{ '--i': i }} aria-disabled={chosen !== null} onClick={(e) => answer(opt, e.currentTarget)}>
              <kbd>{i + 1}</kbd><span><bdi>{opt}</bdi></span>
            </button>
          );
        })}
      </div>
      <div className="tv-after" aria-live="polite">
        {chosen !== null && (<>
          <p><b>{chosen === right ? 'נכון!' : `התשובה: ${right}.`}</b> {item.x}</p>
          <button ref={nextRef} type="button" className="ln-btn ln-btn-primary" onClick={onNext}>{index + 1 < ROUND ? 'לשאלה הבאה' : 'לשאלת הבום'}</button>
        </>)}
      </div>
    </section>
  );
}

function Boom({ item, onHeat, onDone }) {
  const [value, setValue] = useState(item.n === 50 ? 40 : 50);   // לא להתחיל על התשובה עצמה
  const [guesses, setGuesses] = useState([]);
  const last = guesses.at(-1);
  const over = last && (last.v === item.n || guesses.length >= TRIES);
  const won = last?.v === item.n;
  const doneRef = useRef(null);
  useEffect(() => { if (over) doneRef.current?.focus({ preventScroll: true }); }, [over]);
  const set = (v) => setValue(Math.max(1, Math.min(100, Math.round(Number(v)) || 1)));
  const guess = (e) => {
    e.preventDefault();
    if (over || guesses.some((g) => g.v === value)) return;
    const heat = heatOf(value, item.n);
    setGuesses([...guesses, { v: value, heat }]);
    onHeat(heat);
  };
  const again = guesses.some((g) => g.v === value);
  const shown = over ? item.n : value;
  const band = last ? bandOf(last.heat) : null;

  return (
    <section className={`tv-boom${won ? ' is-boom' : ''}`} aria-label="שאלת הבום">
      <p className="tv-boom-tag">שאלת הבום</p>
      <h2>{item.q}</h2>
      <p className="tv-heat" aria-live="polite" style={band ? { color: band.name === 'קפוא' ? '#8FB8FF' : band.color } : undefined}>
        {won ? 'בום!' : over ? 'נגמרו הניחושים' : last ? <>{last.v}: {band.name}</> : 'נחשו מספר, ונגיד אם הוא קר או חם'}
      </p>
      <form onSubmit={guess}>
        <div className="tv-dial">
          <button type="button" aria-label="אחד פחות" disabled={over || value <= 1} onClick={() => set(value - 1)}>−</button>
          <output className="tv-num" htmlFor="tv-range">{shown}</output>
          <button type="button" aria-label="אחד יותר" disabled={over || value >= 100} onClick={() => set(value + 1)}>+</button>
        </div>
        <div className="tv-ruler" dir="ltr">
          {guesses.map((g) => <span key={g.v} className="tv-pin" style={{ '--p': (g.v - 1) / 99, '--c': bandOf(g.heat).color, '--ink': bandOf(g.heat).ink }}><b>{g.v}</b></span>)}
          <input id="tv-range" type="range" min="1" max="100" value={shown} disabled={over} aria-label="המספר שלכם" onChange={(e) => set(e.target.value)} />
          <div className="tv-ticks" aria-hidden="true"><span>1</span><span>25</span><span>50</span><span>75</span><span>100</span></div>
        </div>
        {!over && (<>
          <button type="submit" className="ln-btn ln-btn-primary ln-btn-lg" disabled={again}>{again ? 'כבר ניחשתם' : `לנחש ${value}`}</button>
          <p className="tv-left">{TRIES - guesses.length === 1 ? 'ניחוש אחרון' : `נשארו ${TRIES - guesses.length} ניחושים`}</p>
        </>)}
      </form>
      {over && (
        <div className="tv-after">
          <p><b>{won ? (guesses.length === 1 ? 'בניחוש הראשון!' : `פגעתם אחרי ${guesses.length} ניחושים.`) : `התשובה: ${item.n}.`}</b> {item.x}</p>
          <button ref={doneRef} type="button" className="ln-btn ln-btn-primary" onClick={() => onDone(won ? guesses.length : 0)}>לתוצאה שלי</button>
        </div>
      )}
    </section>
  );
}

const verdict = (right, boom) => {
  if (right === ROUND && boom) return 'מושלם. הכול בוער!';
  if (right >= 8) return 'לוהט!';
  if (right >= 5) return 'חם מאוד';
  if (right >= 3) return 'מתחמם';
  return 'קפוא, אבל רק בסיבוב הזה';
};

function End({ marks, boom, onAgain, LinkTo }) {
  const right = marks.filter(Boolean).length;
  const score = right * QUESTION_POINTS + (boom ? boomPoints(boom) : 0);
  const [copied, setCopied] = useState(false);
  const share = async () => {
    const url = `${window.location.origin}/trivia`;
    const text = `עניתי נכון על ${right} מתוך ${ROUND} שאלות טריוויה${boom ? ' ופגעתי בשאלת הבום' : ''}. כמה תצליחו?`;
    try {
      if (navigator.share) await navigator.share({ text, url });
      else { await navigator.clipboard.writeText(`${text} ${url}`); setCopied(true); }
    } catch { /* השיתוף בוטל */ }
  };
  return (
    <section className="tv-end" aria-label="התוצאה">
      <h2>{verdict(right, boom)}</h2>
      <p className="tv-score"><b>{score.toLocaleString('he-IL')}</b> נקודות</p>
      <p className="tv-sum">{right} תשובות נכונות מתוך {ROUND}. {boom ? `בום ${boom === 1 ? 'בניחוש הראשון' : `אחרי ${boom} ניחושים`}.` : 'הבום חיכה לסיבוב הבא.'}</p>
      <div className="tv-actions">
        <button type="button" className="ln-btn ln-btn-primary ln-btn-lg" onClick={onAgain}>סיבוב נוסף</button>
        <button type="button" className="ln-btn tv-ghost" onClick={share}>{copied ? 'הועתק' : 'לשתף את התוצאה'}</button>
      </div>
      <div className="tv-invite">
        <h3>ועכשיו עם כל המשפחה</h3>
        <p>ב-7-בום השאלות על מסך גדול, כולם עונים יחד בטלפון, והשאלות יכולות להיות עליכם.</p>
        <LinkTo to="/signup" className="tv-link">לבנות משחק משלי</LinkTo>
        <LinkTo to="/how-it-works" className="tv-link">איך זה עובד</LinkTo>
      </div>
    </section>
  );
}

export default function TriviaGame({ LinkTo }) {
  const [round, setRound] = useState(newRound);
  const [step, setStep] = useState(0);            // 0–9 שאלות, 10 – הבום, 11 – התוצאה
  const [marks, setMarks] = useState([]);
  const [boom, setBoom] = useState(0);
  const [heat, setHeat] = useState(null);
  const [burst, setBurst] = useState({ n: 0 });
  const stage = useRef(null);
  const top = useRef(null);

  // החום של הבמה: בשאלות – לפי רצף התשובות, בבום – לפי הניחוש האחרון, בסוף – לפי התוצאה
  const temp = useMemo(() => {
    if (step === ROUND) return heat === null ? -0.5 : heat / 50 - 1;
    const recent = step > ROUND ? marks : marks.slice(-4);
    return recent.length ? (recent.reduce((s, ok) => s + (ok ? 1 : -1), 0) / Math.max(recent.length, 3)) * 0.9 : -0.25;
  }, [step, marks, heat]);

  const fire = (hot, el, big = false) => {
    const s = stage.current.getBoundingClientRect(); const r = el?.getBoundingClientRect();
    setBurst((b) => ({ n: b.n + 1, hot, big, x: r ? (r.left + r.width / 2 - s.left) / s.width : 0.5, y: r ? (r.top + r.height / 2 - s.top) / s.height : 0.45 }));
  };
  const go = (n) => {
    setStep(n);
    if (top.current && top.current.getBoundingClientRect().top < 60) top.current.scrollIntoView({ block: 'start' });
  };
  const again = () => { setRound(newRound()); setMarks([]); setBoom(0); setHeat(null); go(0); };

  return (
    <div className="tv" ref={stage} style={{ '--fire': Math.max(0, temp).toFixed(2), '--ice': Math.max(0, -temp).toFixed(2) }}>
      <div className="tv-glow" aria-hidden="true" />
      <Weather temp={temp} burst={burst} />
      <div className="ln-wrap tv-in" ref={top}>
        <h1>טריוויה</h1>
        {step < ROUND && (
          <Question
            key={round.questions[step].q} item={round.questions[step]} index={step} marks={marks}
            onAnswer={(ok, el) => { setMarks((m) => [...m, ok]); fire(ok, el); }} onNext={() => go(step + 1)}
          />
        )}
        {step === ROUND && (
          <Boom
            item={round.boom} onDone={(n) => { setBoom(n); go(ROUND + 1); }}
            onHeat={(h) => { setHeat(h); if (h === 100) fire(true, document.querySelector('.tv-num'), true); }}
          />
        )}
        {step > ROUND && <End marks={marks} boom={boom} onAgain={again} LinkTo={LinkTo} />}
      </div>
    </div>
  );
}
