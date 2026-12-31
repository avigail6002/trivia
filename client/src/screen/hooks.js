import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { TIMED } from './heat.js';

// גודל אלמנט (רוחב/גובה בפיקסלים), מתעדכן בשינוי גודל
export function useBox() {
  const ref = useRef(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const measure = () => {
      const w = el.offsetWidth, h = el.offsetHeight;
      setBox((b) => (Math.abs(b.w - w) < 0.5 && Math.abs(b.h - h) < 0.5 ? b : { w, h }));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, box];
}

// גודל rem בפיקסלים – תואם לנוסחה ב-screen.css (html.sx-html)
// הדמיה של משחק של מוסד: הסרגל תופס שטח משלו מתחת למסך (sx-has-bar, styles/squads.css) ולא מכסה אותו
const barH = () => (document.documentElement.classList.contains('sx-has-bar') ? (window.innerWidth <= 760 ? 104 : 58) : 0);
const highNow = () => window.innerHeight - barH();
const remNow = () => Math.min(window.innerWidth * 0.0083333, highNow() * 0.0148148);
const vpNow = () => ({ w: window.innerWidth, h: highNow(), rem: remNow() });
export function useRem() {
  return useViewport().rem;
}
export function useViewport() {
  const [vp, setVp] = useState(vpNow);
  useEffect(() => {
    const on = () => setVp(vpNow());
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return vp;
}

// שלבי אנימציה מתוזמנים: מחזיר כמה מהזמנים ב-schedule כבר עברו מאז שהמפתח השתנה
// בהקפאה השלבים עומדים, וממשיכים אחריה מאותה נקודה. hold – לרכיב שמעל ScreenPaused (הבמה עצמה)
export const ScreenPaused = createContext(false);
export function usePhase(key, schedule, hold) {
  const inherited = useContext(ScreenPaused);
  const paused = hold ?? inherited;
  const run = useRef({ key: null, spent: 0 });
  const [st, setSt] = useState({ key, n: 0 });
  if (st.key !== key) setSt({ key, n: 0 });
  useEffect(() => {
    if (run.current.key !== key) run.current = { key, spent: 0 };
    if (paused) return undefined;
    const me = run.current;
    const from = Date.now();
    const ts = schedule.map((ms, i) =>
      setTimeout(() => setSt((s) => (s.key === key ? { key, n: Math.max(s.n, i + 1) } : s)), Math.max(0, ms - me.spent)));
    return () => { ts.forEach(clearTimeout); me.spent += Date.now() - from; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, paused]);
  return st.key === key ? st.n : 0;
}

// שניות שנותרו לשלב מתוזמן (open / est_open) – כולל שלב ההערכה בסקר
export function useLeft(state, serverNow) {
  const [left, setLeft] = useState(0);
  const stage = state?.stage;
  const openedAt = state?.opened_at;
  const limit = state?.time_limit_sec;
  useEffect(() => {
    if (!TIMED.includes(stage) || !openedAt || !limit) { setLeft(0); return undefined; }
    const end = openedAt + limit * 1000;
    const tick = () => setLeft(Math.max(0, Math.ceil((end - serverNow()) / 1000)));
    tick();
    const t = setInterval(tick, 200);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, openedAt, limit]);
  return left;
}

// שעון השלבים המקדימים (intro / show / options / est_show): לפי pre.ends_at (שעון שרת).
// ends_at יכול להתקצר באמצע השלב (המנחה דילגה) – לכן החישוב בכל פעימה מהערך העדכני.
// בהקפאה serverNow קבוע, ולכן הטיימר עומד. ends_at=null – ידני (עד לחיצת המנחה).
export function usePreClock(pre, serverNow) {
  const [, setTick] = useState(0);
  const endsAt = pre?.ends_at ?? null;
  useEffect(() => {
    if (endsAt == null) return undefined;
    const t = setInterval(() => setTick((n) => n + 1), 150);
    return () => clearInterval(t);
  }, [endsAt, serverNow]);
  if (!pre) return null;
  const totalMs = Math.max(0, (Number(pre.sec) || 0) * 1000);
  if (endsAt == null) return { manual: true, ms: null, sec: null, frac: 1, totalMs };
  const ms = Math.max(0, endsAt - serverNow());
  return { manual: false, ms, sec: Math.ceil(ms / 1000), frac: totalMs ? Math.min(1, ms / totalMs) : (ms > 0 ? 1 : 0), totalMs };
}

// שעון מקומי שמתעדכן כל ms (לטבעות הזמן בבום)
export function useNow(ms, on = true) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return undefined;
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms, on]);
  return now;
}

// מספר שעולה/יורד בהדרגה
export function useCountUp(to, dur = 1300) {
  const [v, setV] = useState(to);
  const cur = useRef(to);
  useEffect(() => {
    const from = cur.current;
    if (from === to) return undefined;
    let raf;
    const t0 = performance.now();
    const step = (t) => {
      const k = Math.min(1, Math.max(0, (t - t0) / dur));   // זמן הפריים יכול להיות מעט לפני t0 – בלי ערכים שליליים
      const e = 1 - Math.pow(1 - k, 3);
      const x = Math.round(from + (to - from) * e);
      cur.current = x;
      setV(x);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [to, dur]);
  return v;
}

export function CountUp({ to, dur }) {
  return useCountUp(Math.round(to || 0), dur).toLocaleString('en-US');
}

// ערך שמחושב פעם אחת לכל מפתח (למשל היסט ההתחלה של אנימציית טיימר).
// חשוב: animation-delay שמשתנה באמצע אנימציה גורם לה לקפוץ קדימה – לכן מקבעים אותו.
export function useOnce(key, compute) {
  const ref = useRef(null);
  if (!ref.current || ref.current.key !== key) ref.current = { key, v: compute() };
  return ref.current.v;
}

// התאמה אוטומטית: כשהתוכן גבוה מהמסגרת (שאלה / תשובות ארוכות) – מקטינים את התוכן (zoom) עד שהוא נכנס כולו.
// לא חותכים טקסט אף פעם. ref = המסגרת בגובה קבוע; target = מה מקטינים (ברירת מחדל: כל הילדים של המסגרת)
export function useAutoFit(ref, targetRef = null) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const fit = () => {
      const targets = targetRef?.current ? [targetRef.current] : [...el.children];
      targets.forEach((t) => { t.style.zoom = ''; });
      let z = 1;
      for (let i = 0; i < 8; i++) {
        const need = el.scrollHeight;
        const have = el.clientHeight;
        if (!have || need <= have + 1) break;
        z = Math.max(0.3, z * (have / need) * 0.97);
        targets.forEach((t) => { t.style.zoom = String(z); });
        if (z <= 0.3) break;
      }
    };
    fit();
    // תמונות / גופנים שנטענים אחר כך, ושינוי גודל חלון
    const ro = new ResizeObserver(() => fit());
    ro.observe(el);
    const t = setTimeout(fit, 400);
    return () => { ro.disconnect(); clearTimeout(t); };
  });
}
