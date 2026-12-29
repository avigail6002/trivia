import { createContext, useContext, useEffect, useRef } from 'react';
import { BALL, BLAST, program } from './realGl.js';
import '../styles/real.css';

// "המראה הריאליסטי" של מסך המשחק: אותו עיצוב ואותה פריסה, אבל רקע מצולם, אש וקרח אמיתיים,
// חפצים ובעלי חיים אמיתיים במקום האייקונים, ובבום – כל שחקן הוא כדור קרח שנדלק לאש ככל שהוא מתקרב.
// כרגע סקיצה: /screen/demo?look=real
const Look = createContext(false);
export const RealLook = Look.Provider;
export const useReal = () => useContext(Look) === true;
// הכדורים והפיצוץ משותפים למראה הריאליסטי ולמראה הערפילי
export const useMist = () => useContext(Look) === 'mist';
export const useBalls = () => Boolean(useContext(Look));

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// האש בוערת על הקרח בגובה של 100%, ומשתקפת בו
// duel – אש נגד קרח: האש בוערת בצד ימין, וקיר קרח בצד שמאל
export function RealScene({ duel = false }) {
  return (
    <div className={`rl-bg ${duel ? 'is-duel' : ''}`} aria-hidden>
      
      <div className="rl-ice" />
      <video className="rl-refl" src="/real/fire.mp4" autoPlay muted loop playsInline />
      <video className="rl-fire" src="/real/fire.mp4" autoPlay muted loop playsInline />
      {duel && <div className="rl-cliff" />}
      <div className="rl-cold" />
    </div>
  );
}

// הרקע של מסך מלא (פתיחת פרק, "בום!", מנצח, טבלה, סוף שדה): fire – אש שעולה מלמטה · ice – קיר קרח · lake – האגם. רק במראה הריאליסטי
export function RealBack({ kind = 'lake' }) {
  if (!useReal()) return null;
  return (
    <div className={`rl-back is-${kind}`} aria-hidden>
      {(kind === 'fire' || kind === 'tie') && <video src="/real/fire.mp4" autoPlay muted loop playsInline />}
    </div>
  );
}

// משבצת שנחשפה: גיצים שעולים מהאש, או שברי קרח שעפים
export function RealTile({ ok }) {
  const ref = useRef(null);
  const real = useReal();
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return undefined;
    const g = cv.getContext('2d'); const W = (cv.width = cv.clientWidth), H = (cv.height = cv.clientHeight);
    const u = W / 60;   // בערך rem אחד
    const bits = Array.from({ length: calm() ? 0 : ok ? 70 : 46 }, (_, i) => {
      const a = Math.random() * 6.283, v = (4 + Math.random() ** 2 * 26) * u;
      return { x: W / 2 + (Math.random() - 0.5) * 20 * u, y: H / 2 + (Math.random() - 0.5) * 8 * u, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.7 - (ok ? 9 * u : 3 * u), s: ok ? (0.1 + Math.random() * 0.16) * u : (0.3 + Math.random() * 0.8) * u, life: 0.7 + Math.random() * 1.1, r: i, w: (Math.random() - 0.5) * 9, k: [0, 1, 2, 3, 4].map(() => 0.45 + Math.random() * 0.55) };
    });
    const t0 = performance.now(); let raf = 0;
    const frame = (now) => {
      const t = window.__blastT ?? (now - t0) / 1000;
      g.clearRect(0, 0, W, H);
      for (const b of bits) {
        const k = t / b.life; if (k > 1) continue;
        const d = (1 - Math.exp(-t * 2)) / 2; const x = b.x + b.vx * d, y = b.y + b.vy * d + t * t * (ok ? -2 : 26) * u;
        if (ok) spark(g, b, x, y, k, t); else shard(g, b, x, y, k, t);
      }
      if (t < 1.9) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [ok]);
  if (!real) return null;
  return (
    <>
      <span className={`rl-tile ${ok ? 'is-fire' : 'is-ice'}`} aria-hidden>{ok && <video src="/real/fire.mp4" autoPlay muted loop playsInline />}</span>
      <canvas ref={ref} className="rl-tile-fx" aria-hidden />
    </>
  );
}

function shard(g, b, x, y, k, t) {
  g.save(); g.translate(x, y); g.rotate(b.r + b.w * t); g.globalAlpha = Math.min(1, (1 - k) * 2.2);
  const gr = g.createLinearGradient(-b.s, -b.s, b.s, b.s); gr.addColorStop(0, 'rgba(250,254,255,.95)'); gr.addColorStop(0.45, 'rgba(150,205,240,.55)'); gr.addColorStop(0.55, 'rgba(60,120,180,.55)'); gr.addColorStop(1, 'rgba(225,245,255,.9)');
  g.fillStyle = gr; g.beginPath(); b.k.forEach((m, i) => { const q = (i / 5) * 6.283; g[i ? 'lineTo' : 'moveTo'](Math.cos(q) * b.s * m, Math.sin(q) * b.s * m * 1.4); }); g.closePath(); g.fill(); g.restore();
}
function spark(g, b, x, y, k, t) {
  const sp = Math.exp(-t * 1.7) * 0.05; g.globalCompositeOperation = 'lighter'; g.globalAlpha = 1 - k; g.lineCap = 'round'; g.lineWidth = b.s;
  g.strokeStyle = k < 0.25 ? '#FFE9B8' : k < 0.6 ? '#FF9A33' : '#D8420C';
  g.beginPath(); g.moveTo(x, y); g.lineTo(x - b.vx * sp, y - b.vy * sp - 2); g.stroke(); g.globalCompositeOperation = 'source-over';
}

// טקסטורה לשחקן: הצילום שלו; בלי תמונה – השם, כאילו נחרת בתוך הקרח
function texture(gl, p) {
  const t = gl.createTexture();
  const put = (src) => {
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
  };
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const url = p.avatar?.url;
  if (url) {
    put(c);
    const im = new Image(); im.crossOrigin = 'anonymous'; im.onload = () => put(im); im.src = url;
  } else {
    const g = c.getContext('2d'); const s = String(p.avatar?.text || p.name).split(' ')[0];
    g.fillStyle = '#F4FAFF'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `800 ${Math.min(92, 330 / s.length)}px Heebo, sans-serif`;
    g.fillText(s, 128, 132); put(c);
  }
  return t;
}

// balls: [{ p, heat 0..1, iced, hide }]. המיקום נקרא מהשחקן עצמו (Field), ולכן כל התנועות נשארות אותן תנועות
export function RealBalls({ balls }) {
  const ref = useRef(null);
  const data = useRef(balls); data.current = balls;
  useEffect(() => {
    const cv = ref.current;
    const gl = cv.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false });
    if (!gl) return undefined;
    const U = program(gl, BALL, ['uC', 'uRes', 'uR', 'uT', 'uS', 'uSeed', 'uIce', 'uA']);
    gl.enable(gl.SCISSOR_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const tex = new Map(), heat = new Map();
    let raf = 0, last = performance.now(), q = 1, slow = 0;
    const t0 = last, still = calm();
    const frame = (now) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.1, (now - last) / 1000); last = now;
      slow = Math.max(0, Math.min(40, slow + (dt > 0.028 ? 1 : -1)));   // מחשב חלש: פחות רזולוציה, אותה תנועה
      if (slow === 40 && q > 0.5) { q *= 0.8; slow = 0; }
      const box = cv.getBoundingClientRect(); const D = Math.min(window.devicePixelRatio || 1, 1.5) * q;
      const w = Math.round(box.width * D), h = Math.round(box.height * D);
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; gl.viewport(0, 0, w, h); }
      gl.scissor(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform2f(U.uRes, w, h); gl.uniform1f(U.uS, still ? 12 : 12 + (now - t0) / 1000);
      for (const b of data.current) {
        if (b.hide) continue;
        const el = cv.parentElement.querySelector(`[data-pid="${b.p.id}"] .sx-av`);
        if (!el) continue;
        const r = el.getBoundingClientRect(); const R = (r.width / 2) * 1.12 * D;
        if (R < 2) continue;
        const x = (r.left + r.width / 2 - box.left) * D, y = (r.top + r.height / 2 - box.top) * D;
        const to = b.iced ? 0 : 0.1 + 0.9 * b.heat ** 1.35; const a = heat.get(b.p.id) ?? to;
        const v = a + (to - a) * (1 - Math.exp(-dt * 2.6)); heat.set(b.p.id, v);
        if (!tex.has(b.p.id)) tex.set(b.p.id, texture(gl, b.p));
        const e = Math.ceil(R * 2.05);
        gl.scissor(Math.floor(x - e), Math.floor(h - y - e), 2 * e, 2 * e);
        gl.bindTexture(gl.TEXTURE_2D, tex.get(b.p.id));
        gl.uniform2f(U.uC, x, y); gl.uniform1f(U.uR, R); gl.uniform1f(U.uT, v); gl.uniform1f(U.uSeed, (Number(b.p.id) || 1) * 1.7); gl.uniform1f(U.uIce, b.iced ? 1 : 0.35);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); gl.getExtension('WEBGL_lose_context')?.loseContext(); };
  }, []);
  return <canvas ref={ref} className="rl-balls" />;
}

// פגיעה מדויקת: כדור אש אמיתי שמתפשט מהשחקן, עם גיצים ושברי קרח
export function RealBlast({ x, y }) {
  const ref = useRef(null), dust = useRef(null);
  useEffect(() => {
    const cv = ref.current, c2 = dust.current; const g = c2.getContext('2d');
    const gl = cv.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false });
    const W = cv.clientWidth, H = cv.clientHeight;
    c2.width = W; c2.height = H;
    let U = null;
    if (gl) {
      cv.width = Math.round(W * 0.6); cv.height = Math.round(H * 0.6); gl.viewport(0, 0, cv.width, cv.height);
      U = program(gl, BLAST, ['uC', 'uRes', 'uA', 'uS']); gl.uniform2f(U.uRes, cv.width, cv.height); gl.uniform2f(U.uC, x * 0.6, y * 0.6);
    }
    const bits = Array.from({ length: calm() ? 0 : 190 }, (_, i) => {
      const a = Math.random() * 6.283, v = (0.35 + Math.random() ** 2 * 1.5) * H, ice = i % 5 === 0;
      return { a, vx: Math.cos(a) * v, vy: Math.sin(a) * v, s: ice ? 5 + Math.random() * 15 : 1 + Math.random() * 2.6, life: 0.9 + Math.random() * 1.5, ice, r: Math.random() * 6, w: (Math.random() - 0.5) * 9, k: [0, 1, 2, 3, 4].map(() => 0.45 + Math.random() * 0.55) };
    });
    const t0 = performance.now(); let raf = 0;
    const frame = (now) => {
      const t = window.__blastT ?? (now - t0) / 1000;   // __blastT: לצילום פריים מדויק בבדיקות
      if (U) { gl.uniform1f(U.uA, t); gl.uniform1f(U.uS, t); gl.drawArrays(gl.TRIANGLES, 0, 3); }
      g.clearRect(0, 0, W, H);
      for (const b of bits) {
        const k = t / b.life; if (k > 1) continue;
        const d = (1 - Math.exp(-t * 1.7)) / 1.7; const px = x + b.vx * d, py = y + b.vy * d + t * t * H * (b.ice ? 0.32 : 0.13);
        if (b.ice) shard(g, b, px, py, k, t); else spark(g, b, px, py, k, t);
      }
      if (t < 2.9) raf = requestAnimationFrame(frame); else { cv.style.display = 'none'; c2.style.display = 'none'; }
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); gl?.getExtension('WEBGL_lose_context')?.loseContext(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (<><canvas ref={ref} className="rl-blast" /><canvas ref={dust} className="rl-blast" /></>);
}
