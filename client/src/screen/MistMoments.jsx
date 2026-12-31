import { useEffect, useRef } from 'react';
import { FrostFrame } from './GlassBlades.jsx';
import { Logo } from './parts.jsx';
import { program } from './realGl.js';

// הרגעים שממלאים את כל המסך במראה הערפילי. הרקע עצמו משתתף: mistOf ב-ScreenStage.jsx

// "הזמן נגמר": האש מלמעלה והקרח מלמטה נסגרים זה על זה, נפגשים בקו אופק בוהק, והכיתוב עולה מתוכו ומשתקף בקרח.
// uK – שניות מתחילת הרגע. האופק ב-HORIZON מגובה המסך
const HORIZON = 0.56;
const DUSK = `precision highp float;uniform vec2 uRes;uniform float uK;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
float fb(vec2 p){float s=0.,a=.5;for(int i=0;i<4;i++){s+=a*n(p);p=p*2.03+7.1;a*=.5;}return s;}
void main(){
 vec2 u=gl_FragCoord.xy/uRes;float A=uRes.x/uRes.y;vec2 p=vec2((u.x-.5)*A,u.y-(1.-${HORIZON.toFixed(2)}));
 float k=uK,cl=smoothstep(0.,.42,k),fl=k>.38?exp(-(k-.38)*3.6):0.,on=smoothstep(.36,.46,k);
 float gap=mix(.62,0.,cl*cl),ay=abs(p.y);
 float shut=smoothstep(gap-.10,gap+.06,ay)*smoothstep(0.,.12,k);shut=max(shut,smoothstep(.30,.40,k));
 float ext=mix(.12,1.25,smoothstep(.36,.95,k))*mix(1.,.62,smoothstep(1.1,2.8,k));
 float env=exp(-pow(p.x/ext,2.));
 float edge=exp(-abs(ay-gap)/.05)*(1.-on)*smoothstep(.02,.2,k);
 float up=step(0.,p.y);
 vec3 warm=vec3(1.,.40,.10),cold=vec3(.20,.56,1.),c=vec3(0.);
 c+=mix(cold,warm,up)*edge*.85;
 // אש: וילון אור שעולה מהאופק
 float f=fb(vec2(p.x*2.6,p.y*2.2-k*.55)),g=fb(vec2(p.x*6.+f*2.,p.y*3.4-k*1.1));
 float hi=.10+.13*f+.26*fl;
 float w=exp(-max(p.y,0.)/hi)*up*env*on*(.30+1.25*f*g*1.6+fl*.8);
 c+=warm*w*1.15+vec3(1.,.74,.40)*pow(w,2.2)*.75;
 // קרח: אור קר שנשפך על משטח חלק, בפסים אופקיים
 float s=fb(vec2(p.x*1.4,p.y*26.+k*.12)),lo=.07+.08*s+.18*fl;
 float d=exp(min(p.y,0.)/lo)*(1.-up)*env*on*(.34+.95*s+fl*.6);
 c+=cold*d*.95+vec3(.72,.90,1.)*pow(d,2.4)*.55;
 // קו האופק וההבזק
 float line=exp(-ay/(.0016+.006*fl))*exp(-pow(p.x/(ext*.86),2.))*on;
 c+=vec3(1.,.95,.88)*line*1.5+mix(vec3(.72,.88,1.),vec3(1.,.80,.56),smoothstep(-.02,.02,p.y))*exp(-ay/.016)*env*on*.55;
 c+=vec3(1.,.86,.70)*exp(-length(p*vec2(.62,2.3))*4.2)*fl*1.15;
 float out_=1.-smoothstep(2.25,2.8,k);
 float a=clamp(shut*.975,0.,.975)*out_;
 c=(1.-exp(-c*1.35))*out_;
 c+=(h(gl_FragCoord.xy+k)-.5)/200.*a;
 gl_FragColor=vec4(c,max(a,max(c.r,max(c.g,c.b))*.9));
}`;
export function MistTimeUp({ text }) {
  const ref = useRef(null);
  useEffect(() => {
    const cv = ref.current, gl = cv.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false });
    if (!gl) return undefined;
    const U = program(gl, DUSK, ['uRes', 'uK']);
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const w = Math.max(2, Math.round(cv.clientWidth * 0.6)), h = Math.max(2, Math.round(cv.clientHeight * 0.6));
    cv.width = w; cv.height = h; gl.viewport(0, 0, w, h); gl.uniform2f(U.uRes, w, h);
    let raf = 0; const t0 = performance.now();
    const frame = (now) => {
      const k = (now - t0) / 1000;
      gl.uniform1f(U.uK, still ? Math.max(1.4, k) : k); gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (k < 2.9) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); gl.getExtension('WEBGL_lose_context')?.loseContext(); };
  }, []);
  // כל אות קופצת מהאופק בתורה
  const letters = <b>{[...text].map((c, i) => <span key={i} style={{ '--i': i }}>{c === ' ' ? '\u00a0' : c}</span>)}</b>;
  return (
    <div className="ms-end" style={{ '--hz': `${HORIZON * 100}%` }} aria-hidden>
      <canvas ref={ref} />
      <div className="ms-end-up">{letters}</div>
      <div className="ms-end-down">{letters}</div>
    </div>
  );
}

// הקפאה: הערפל נעצר, המשחק מתפוגג, ומעט כפור נח על שולי המסך
export function MistPause() {
  return (
    <div className="sx-paused ms-pause">
      <FrostFrame />
      <div className="ms-pause-in"><Logo small /><b>הפסקה קצרה</b><small>השעון עצר, תכף ממשיכים</small></div>
    </div>
  );
}
