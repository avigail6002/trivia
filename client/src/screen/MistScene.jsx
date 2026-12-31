import { useEffect, useRef } from 'react';
import { MIST } from './mistGl.js';
import { program } from './realGl.js';
import '../styles/mist.css';
import '../styles/mist-games.css';

// הרקע הערפילי של מסך המשחק. dir 1 – אש מימין וקרח משמאל · bal ‎-1..1‎ – כמה קר או חם · power – עוצמת האור · dim – הכהיה מאחורי טקסט · speed – קצב הערפל (0 = קפא)
export default function MistScene({ dir = 0, bal = 0, power = 0.4, dim = 0, speed = 1 }) {
  const ref = useRef(null);
  const to = useRef(null); to.current = [dir, bal, power, dim, speed];
  useEffect(() => {
    const cv = ref.current;
    const gl = cv.getContext('webgl', { alpha: false, antialias: false });
    if (!gl) return undefined;   // בלי WebGL נשאר המעבר הרך של ה-CSS
    const U = program(gl, MIST, ['uRes', 'uT', 'uDir', 'uBal', 'uE', 'uDim']);
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const v = [...to.current];
    let raf = 0, last = 0, q = 0.5, slow = 0;
    let T = 40;
    const frame = (now) => {
      raf = requestAnimationFrame(frame);
      if (now - last < 30) return;   // כ-30 פריימים בשנייה מספיקים לתנועה איטית, והמחשב נשאר פנוי למשחק
      const dt = Math.min(0.1, (now - last) / 1000); last = now;
      slow = Math.max(0, Math.min(40, slow + (dt > 0.05 ? 1 : -1)));
      if (slow === 40 && q > 0.25) { q *= 0.75; slow = 0; }
      const w = Math.max(2, Math.round(cv.clientWidth * q)), h = Math.max(2, Math.round(cv.clientHeight * q));
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; gl.viewport(0, 0, w, h); }
      const k = 1 - Math.exp(-dt * 1.5);
      to.current.forEach((x, i) => { v[i] += (x - v[i]) * k; });
      gl.uniform2f(U.uRes, w, h); T += still ? 0 : dt * v[4]; gl.uniform1f(U.uT, T);
      gl.uniform1f(U.uDir, v[0]); gl.uniform1f(U.uBal, v[1]); gl.uniform1f(U.uE, v[2]); gl.uniform1f(U.uDim, v[3]);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); gl.getExtension('WEBGL_lose_context')?.loseContext(); };
  }, []);
  return <canvas ref={ref} className="ms-bg" aria-hidden />;
}
