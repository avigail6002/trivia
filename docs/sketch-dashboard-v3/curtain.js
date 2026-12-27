'use strict';
/* הווילון של מסך המשחק, בגרסה קצרה ורגועה. אותם צורות, שכבות ומידות כמו ב-parts.jsx, ואור ב-WebGL (מתוך sketch-curtain).
   Curtain(canvas, { px }) – px: אורך הלהבות בפיקסלים. רץ רק כשהקנבס נראה. */
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), mix = (a, b, k) => a + (b - a) * k;
const step = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const CALM = matchMedia('(prefers-reduced-motion: reduce)').matches;
const PTS = [50, 160, 22, 160, 6, 140, 8, 112, 10, 84, 30, 70, 34, 44, 36, 30, 32, 18, 28, 8, 46, 18, 58, 34, 60, 52, 64, 40, 70, 32, 78, 26, 78, 44, 92, 64, 92, 100, 92, 136, 76, 160, 50, 160];
const LAYERS = [
  { sx: 1, sy: 1, hot: [[0, 255, 74, 0, 1], [.55, 255, 106, 0, 1], [1, 255, 154, 31, .2]], ice: [[0, 38, 104, 190, .95], [.55, 62, 142, 220, .9], [1, 130, 205, 246, .3]] },
  { sx: .72, sy: .74, hot: [[0, 255, 154, 0, 1], [.6, 255, 194, 26, 1], [1, 255, 224, 102, .3]], ice: [[0, 116, 184, 236, .9], [.6, 160, 216, 247, .85], [1, 205, 241, 255, .3]] },
  { sx: .42, sy: .46, hot: [[0, 255, 255, 255, 1], [.5, 255, 243, 176, 1], [1, 255, 224, 102, 0]], ice: [[0, 255, 255, 255, 1], [.5, 226, 246, 255, .9], [1, 205, 241, 255, 0]] },
];
const VS = '#version 300 es\nin vec2 p;out vec2 v;void main(){v=vec2(p.x*.5+.5,.5-p.y*.5);gl_Position=vec4(p,0,1);}';
const FS = `#version 300 es
precision highp float;in vec2 v;out vec4 o;uniform sampler2D c;uniform float t,front,asp,len,cover,live;
float h1(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float no(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*no(p);p=mat2(1.6,1.2,-1.2,1.6)*p+7.7;a*=.5;}return s;}
vec4 T(vec2 u,float l){return textureLod(c,vec2(u.x,u.y/1.02),l);}
void main(){
 vec2 q=vec2(v.x*asp,v.y);
 float hot=smoothstep(-.16,.16,v.x-(1.-front)+(fbm(q*2.6+vec2(0,t*.05))-.5)*.12);
 // חדר כהה: כחול עמוק בצד הקר, שזיף חם בצד הבוער
 vec3 col=mix(mix(vec3(.030,.062,.125),vec3(.012,.022,.05),v.y),mix(vec3(.115,.040,.034),vec3(.042,.018,.034),v.y),hot);
 float mist=fbm(q*vec2(1.5,1.1)+vec2(t*.018,-t*.03*hot));
 // האור של הווילון נופל על האוויר ועל הקירות
 vec3 far=T(vec2(mix(.5,v.x,.86),.12),7.).rgb*.55+T(vec2(v.x,.2),6.).rgb*.45;
 float fl=1.+live*hot*.09*(sin(t*7.3)+sin(t*11.9+1.));
 col+=far*far*exp(-v.y*mix(3.1,1.2,cover))*(.18+.42*mist)*fl;
 // ריצוד: קצות הלהבה זורמים, הקרח עומד
 float a=fbm(vec2(q.x*7.,q.y*5.+t*.9)),b=fbm(vec2(q.x*17.+3.,q.y*10.+t*1.7));
 vec2 w=vec2((a-.47)*.030+(b-.47)*.011,(b-.47)*.020)*hot*live*smoothstep(.0,.35,v.y+.1);
 // קרח: שבירה רכה של האור, כמו זכוכית לא חלקה
 vec2 r=vec2(no(q*vec2(26.,5.))-.5,no(q*vec2(20.,7.)+9.)-.5)*.0075*(1.-hot);
 vec2 u=v+w+r;vec4 f=T(u,.6);
 // אש: אותן שכבות, אבל שקופות ורכות יותר ככל שיורדים, עם זרימה פנימית
 float soft=clamp((v.y/max(len,.1)-.25)*2.2,0.,1.)*(1.-cover);
 vec4 s1=T(u,1.+1.6*soft),s2=T(u+vec2((a-.5)*.012,.018*(b-.3)),2.6);
 float up=fbm(vec2(q.x*11.+(a-.5)*2.4,q.y*3.2+t*1.25*live));
 vec3 fire=mix(s1.rgb,s2.rgb,.35);float fa=mix(s1.a,s2.a,.35);
 fire*=mix(vec3(.90,.60,.40),vec3(1.08,1.,.94),smoothstep(.22,.68,up));fire+=vec3(1.,.5,.2)*fire*fire*.2*smoothstep(.45,.8,up);
 fire*=mix(vec3(1.),vec3(1.,.70,.52),soft);
 // קרח: גוף עמוק ושקוף, שפה מוארת, חריצים אנכיים רכים וברק חד
 float e=.0026;vec2 dx=vec2(e,0),dy=vec2(0,e*asp);
 #define A(p,l) dot(T(p,l),vec4(.22,.22,.22,.55))
 vec2 g=vec2(A(u+dx,1.6)-A(u-dx,1.6),A(u+dy,1.6)-A(u-dy,1.6))*1.4+vec2(A(u+dx*3.,3.4)-A(u-dx*3.,3.4),A(u+dy*3.,3.4)-A(u-dy*3.,3.4));
 vec2 fl2=vec2(no(vec2(q.x*62.+no(q*7.)*2.,q.y*4.))-.5,(no(q*vec2(24.,13.)+4.)-.5)*.5);
 vec3 n=normalize(vec3(-g*3.4+fl2*.95,1.));
 float body=T(u,1.2).a,deep=fbm(q*vec2(15.,3.4)+n.xy*1.6+3.),thin=T(u,3.6).a;
 vec3 ice=mix(vec3(.012,.07,.17),vec3(.10,.36,.62),smoothstep(.2,.75,deep));
 ice=mix(ice,vec3(.52,.80,.97),smoothstep(.55,.86,deep)*.55+pow(1.-n.z,1.4)*.75);
 ice+=dot(f.rgb,vec3(.33))*vec3(.16,.24,.30);
 ice+=vec3(.9,.97,1.)*(pow(max(dot(n,normalize(vec3(-.62,-.42,.66))),0.),30.)*1.25+pow(max(dot(n,normalize(vec3(.7,-.1,.7))),0.),44.)*.6);
 ice+=vec3(.55,.82,1.)*smoothstep(.75,.2,thin)*body*.32;
 vec3 bloom=T(u,3.5).rgb*.10+T(u,5.).rgb*.17+T(u,6.3).rgb*.19;
 col+=bloom*mix(.42,1.,hot);
 vec3 cf=col*(1.-fa*.94)+fire*.97;
 vec3 ci=mix(col,ice,smoothstep(.02,.55,body)*.88);
 col=mix(ci,cf,hot);
 // הבום: הלב של האש מתבהר
 col+=vec3(1.,.72,.34)*cover*exp(-dot((v-vec2(.5,.5))*vec2(1.5,2.),(v-vec2(.5,.5))*vec2(1.5,2.))*3.)*.42;
 col+=(h1(gl_FragCoord.xy+t)-.5)*.012;
 o=vec4(col,1);}`;

function Curtain(cv, opt) {
  const tex = document.createElement('canvas'), tx = tex.getContext('2d');
  let W = 0, H = 0, rem = 10, flames = [], quality = 1, slow = 0, on = false, raf = 0, last = 0;
  const state = { front: .7, len: .4, dip: .55, cover: 0 }, goal = { front: .7, dip: .55, cover: 0 };
  const heatAt = (u) => step(-.13, .13, u - (1 - state.front) + Math.sin(u * 9) * .015);
  const gl = cv.getContext('webgl2', { alpha: false, antialias: false }), flat = gl ? null : cv.getContext('2d'); let U = null;
  if (gl) {
  const sh = (k, s) => { const x = gl.createShader(k); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(x)); return x; };
  const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(p); gl.useProgram(p);
  U = Object.fromEntries(['t', 'front', 'asp', 'len', 'cover', 'live'].map((k) => [k, gl.getUniformLocation(p, k)]));
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW); const l = gl.getAttribLocation(p, 'p'); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 2, gl.FLOAT, false, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  }
  function drawCurtain(t) {
  const w = tex.width, h = tex.height, CH = H * 1.02; tx.setTransform(w / W, 0, 0, h / CH, 0, 0); tx.clearRect(0, 0, W, CH);
  for (const f of flames) {
    const u = f.x / W, hot = heatAt(clamp(u)), side = Math.abs(u - .5) * 2, live = hot * (CALM ? 0 : 1);
    const prof = mix(1, .34 + .66 * step(.12, .95, side), state.dip);
    const L = H * state.len * prof * (f.h / 98) * (1 + live * .07 * Math.sin(t * f.s + f.p)) + H * 1.5 * state.cover * (.7 + .3 * f.h / 98);
    const wd = f.w * rem * (1 + state.cover * .45);
    LAYERS.forEach((l, n) => {
      const g = tx.createLinearGradient(0, 0, 0, L * l.sy);
      l.hot.forEach((a, i) => { const b = l.ice[i]; g.addColorStop(a[0], `rgba(${mix(b[1], a[1], hot) | 0},${mix(b[2], a[2], hot) | 0},${mix(b[3], a[3], hot) | 0},${mix(b[4], a[4], hot).toFixed(3)})`); });
      const X = (i) => { const v = (160 - PTS[i + 1]) / 160, sway = live * v * v * (Math.sin(t * 1.55 * f.s + f.p + v * 2.6 + n * .5) * .2 + Math.sin(t * 3.3 * f.s + f.p * 2 + v * 5 + n) * .07); return f.x + ((PTS[i] - 50) / 100 * l.sx + sway * (n ? .8 : 1)) * wd; };
      const Y = (i) => (160 - PTS[i + 1]) / 160 * L * l.sy - 4;
      tx.beginPath(); tx.moveTo(X(0), Y(0)); for (let i = 2; i < PTS.length; i += 6) tx.bezierCurveTo(X(i), Y(i), X(i + 2), Y(i + 2), X(i + 4), Y(i + 4));
      tx.fillStyle = g; tx.fill();
    });
  }
  // כמו המסכה של המשחק: הלשונות נמוגות אל תוך המסך
  if (state.cover < .98) {
    const e = Math.min(1, (state.len + state.cover * 1.5) / 1.02); tx.globalCompositeOperation = 'destination-in';
    const m = tx.createLinearGradient(0, 0, 0, CH); m.addColorStop(0, '#000'); m.addColorStop(e * .42, '#000'); m.addColorStop(Math.min(1, e * .98), `rgba(0,0,0,${clamp(state.cover)})`); tx.fillStyle = m; tx.fillRect(0, 0, W, CH); tx.globalCompositeOperation = 'source-over';
  }
  }
  function light(t) {
    if (!gl) { flat.fillStyle = '#1b0c0c'; flat.fillRect(0, 0, cv.width, cv.height); flat.drawImage(tex, 0, 0, cv.width, cv.height * 1.02); return; }
    gl.viewport(0, 0, cv.width, cv.height); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, tex); gl.generateMipmap(gl.TEXTURE_2D);
    gl.uniform1f(U.t, CALM ? 4 : t); gl.uniform1f(U.front, state.front); gl.uniform1f(U.asp, W / H); gl.uniform1f(U.len, state.len); gl.uniform1f(U.cover, state.cover); gl.uniform1f(U.live, CALM ? 0 : 1); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  function size() {
    W = cv.clientWidth; H = cv.clientHeight; if (!W || !H) return; const g = Math.min(devicePixelRatio || 1, 1.25) * quality; cv.width = W * g; cv.height = H * g;
    const k = Math.min(1, 1300 / W) * (quality < 1 ? .75 : 1); tex.width = W * k; tex.height = H * 1.02 * k; rem = opt.rem ? opt.rem(W) : Math.max(W / 120, 8); state.len = opt.px(W, H) / H; flames = [];
    const n = Math.ceil(W / (7 * rem)) + 1; for (let i = 0; i < n; i++) flames.push({ x: (i * 7 + ((i * 37) % 6) * .5 - 1) * rem, w: 9 + ((i * 53) % 5), h: 50 + ((i * 71) % 49), s: 1 / (1 + ((i * 29) % 7) / 10) * 1.1, p: i * 2.4 });
    if (CALM) once();
  }
  const once = () => { Object.assign(state, goal); drawCurtain(4); light(4); };
  function frame(now) {
    raf = 0; if (!on) return; const t = now / 1000, dt = Math.min(.05, t - last || .016); last = t;
    for (const k of ['front', 'dip']) state[k] = mix(state[k], goal[k], 1 - Math.exp(-dt * 2.6)); state.cover = mix(state.cover, goal.cover, 1 - Math.exp(-dt * 7));
    if (W) { drawCurtain(t); light(t); }
    slow = dt > .034 ? slow + 1 : Math.max(0, slow - .5); if (slow > 40 && quality > .45) { quality *= .7; slow = 0; size(); }
    raf = requestAnimationFrame(frame);
  }
  const run = (v) => { on = v && !CALM; if (on && !raf) { last = 0; raf = requestAnimationFrame(frame); } };
  const ro = new ResizeObserver(size), io = new IntersectionObserver((e) => run(e[e.length - 1].isIntersecting)); ro.observe(cv); io.observe(cv); size();
  return { get cover() { return state.cover; }, shot(g) { Object.assign(goal, g); once(); return cv.toDataURL('image/jpeg', .86); }, set(g) { Object.assign(goal, g); if (CALM) once(); }, stop() { run(false); ro.disconnect(); io.disconnect(); gl?.getExtension('WEBGL_lose_context')?.loseContext(); } };
}
