'use strict';
{
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), mix = (a, b, k) => a + (b - a) * k;
const step = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const CALM = matchMedia('(prefers-reduced-motion: reduce)').matches;
const css = (el, k, v) => { v = +v.toFixed(3); if (el['_' + k] !== v) { el['_' + k] = v; el.style.setProperty(k, v); } };

/* ---------- וילון הלהבות של מסך המשחק ----------
   אותה צורה (FLAME_PATH), אותן שלוש שכבות, אותם צבעים, ואותם רוחב/גובה כמו ב-parts.jsx (FLAMES, sx-flame-o/m/c).
   כשהוא קפוא: אותן לשונות בדיוק, בצבעי הקרח של המשחק, ובלי תנועה. */
const PTS = [50, 160, 22, 160, 6, 140, 8, 112, 10, 84, 30, 70, 34, 44, 36, 30, 32, 18, 28, 8, 46, 18, 58, 34, 60, 52, 64, 40, 70, 32, 78, 26, 78, 44, 92, 64, 92, 100, 92, 136, 76, 160, 50, 160];
const LAYERS = [
  { sx: 1, sy: 1, hot: [[0, 255, 74, 0, 1], [.55, 255, 106, 0, 1], [1, 255, 154, 31, .2]], ice: [[0, 38, 104, 190, .95], [.55, 62, 142, 220, .9], [1, 130, 205, 246, .3]] },
  { sx: .72, sy: .74, hot: [[0, 255, 154, 0, 1], [.6, 255, 194, 26, 1], [1, 255, 224, 102, .3]], ice: [[0, 116, 184, 236, .9], [.6, 160, 216, 247, .85], [1, 205, 241, 255, .3]] },
  { sx: .42, sy: .46, hot: [[0, 255, 255, 255, 1], [.5, 255, 243, 176, 1], [1, 255, 224, 102, 0]], ice: [[0, 255, 255, 255, 1], [.5, 226, 246, 255, .9], [1, 205, 241, 255, 0]] },
];
const tex = document.createElement('canvas'), tx = tex.getContext('2d');
let W = 0, H = 0, D = 1, rem = 10, flames = [];
const state = { front: .5, len: .5, dip: .5, cover: 0 };   // front: כמה מהרוחב בוער (מימין), len: אורך הווילון, dip: כמה המרכז קצר
const heatAt = (u) => step(-.13, .13, u - (1 - state.front) + Math.sin(u * 9) * .015);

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

/* ---------- אור אמיתי מסביב: WebGL מוסיף ריצוד עדין, זוהר, ועומק לקרח ---------- */
const cv = $('#fire'), gl = cv.getContext('webgl2', { alpha: false, antialias: false });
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
let U = null;
if (gl) {
  const sh = (k, s) => { const x = gl.createShader(k); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(x)); return x; };
  const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(p); gl.useProgram(p);
  U = Object.fromEntries(['t', 'front', 'asp', 'len', 'cover', 'live'].map((k) => [k, gl.getUniformLocation(p, k)]));
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW); const l = gl.getAttribLocation(p, 'p'); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 2, gl.FLOAT, false, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
}
const flat = gl ? null : cv.getContext('2d');
function light(t) {
  if (!gl) { flat.fillStyle = '#0d0a12'; flat.fillRect(0, 0, cv.width, cv.height); flat.drawImage(tex, 0, 0, cv.width, cv.height * 1.02); return; }
  gl.viewport(0, 0, cv.width, cv.height); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, tex); gl.generateMipmap(gl.TEXTURE_2D);
  gl.uniform1f(U.t, CALM ? 4 : t); gl.uniform1f(U.front, state.front); gl.uniform1f(U.asp, W / H); gl.uniform1f(U.len, state.len); gl.uniform1f(U.cover, state.cover); gl.uniform1f(U.live, CALM ? 0 : 1); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
}

/* ---------- השחקנים: עיגולי שם, כמו במשחק ---------- */
const men = $('#men'), mx = men.getContext('2d');
const NAMES = ['משה', 'יוסף', 'אברהם', 'יעקב', 'שמואל', 'דוד', 'חיים', 'אהרן', 'מאיר', 'נתן', 'אליהו', 'שלמה', 'יצחק', 'מנחם', 'צבי', 'אשר', 'פנחס', 'ישראל', 'יהודה', 'שמעון', 'בנימין', 'דב', 'זאב', 'נחום'];
const P = Array.from({ length: 100 }, (_, i) => ({ x: 0, y: 0, r: 0, a: 0, h: .5, name: NAMES[i % NAMES.length], ph: i * 1.9, label: '', la: 0 }));
const BAND = (h) => (h < .2 ? '#8fb8ff' : h < .4 ? '#7fd0f5' : h < .65 ? '#f7d264' : h < .85 ? '#ffb04a' : '#ffd24a');
function drawMen(t) {
  mx.setTransform(D, 0, 0, D, 0, 0); mx.clearRect(0, 0, W, H);
  const order = P.filter((p) => p.a > .01 && p.r > .5).sort((a, b) => a.y - b.y);
  for (const p of order) {
    const bob = CALM ? 0 : Math.sin(t * .9 + p.ph) * p.r * .05, x = p.x, y = p.y + bob, r = p.r, hot = p.h, cold = step(.42, .08, hot);
    mx.globalAlpha = p.a;
    if (r > 14) { const g = mx.createRadialGradient(x, y, r * .9, x, y, r * 2.1); g.addColorStop(0, hot > .5 ? `rgba(255,140,30,${.34 * step(.5, 1, hot)})` : `rgba(90,170,245,${.24 * cold})`); g.addColorStop(1, 'rgba(0,0,0,0)'); mx.fillStyle = g; mx.beginPath(); mx.arc(x, y, r * 2.1, 0, 7); mx.fill(); }
    // חומר אחד לכולם, והחום קובע: זכוכית קפואה, פחם כבוי, גחלת
    const ember = step(.55, 1, hot), M = (c, f, e) => { const v = [0, 1, 2].map((i) => mix(mix(c[i], f[i], cold), e[i], ember) | 0); return `rgb(${v})`; };
    const g = mx.createRadialGradient(x - r * .22, y - r * .5, r * .05, x, y, r * 1.02);
    g.addColorStop(0, M([92, 74, 74], [226, 244, 255], [255, 214, 110])); g.addColorStop(.45, M([54, 40, 46], [122, 178, 220], [255, 146, 28])); g.addColorStop(1, M([20, 14, 20], [32, 84, 142], [150, 38, 6]));
    mx.fillStyle = g; mx.beginPath(); mx.arc(x, y, r, 0, 7); mx.fill();
    mx.lineWidth = Math.max(1, r * .035); const e = mx.createLinearGradient(x, y - r, x, y + r * .8); e.addColorStop(0, M([226, 190, 160], [255, 255, 255], [255, 246, 208])); e.addColorStop(1, 'rgba(255,255,255,.05)'); mx.strokeStyle = e; mx.beginPath(); mx.arc(x, y, r - mx.lineWidth / 2, 0, 7); mx.stroke();
    if (r > 13) { mx.fillStyle = '#fff'; mx.font = `700 ${r * (p.name.length > 5 ? .5 : p.name.length > 4 ? .56 : .66)}px Assistant, Arial`; mx.textAlign = 'center'; mx.textBaseline = 'middle'; mx.shadowColor = cold > .3 ? 'rgba(6,30,66,.95)' : 'rgba(40,8,0,.85)'; mx.shadowBlur = r * .2; mx.fillText(p.name, x, y + r * .04); mx.fillText(p.name, x, y + r * .04); mx.shadowBlur = 0; }
    if (p.la > .01) { mx.globalAlpha = p.a * p.la; mx.fillStyle = BAND(hot); mx.font = `700 ${Math.max(20, r * .72)}px Assistant, Arial`; mx.textAlign = 'center'; mx.shadowColor = 'rgba(0,0,0,.6)'; mx.shadowBlur = 8; mx.fillText(p.label, x, y + r + Math.max(20, r * .56)); mx.shadowBlur = 0; }
  }
  mx.globalAlpha = 1;
}

/* ---------- הסיפור ---------- */
const S = Object.fromEntries($$('[data-s]').map((e) => [e.dataset.s, e]));
const tiles = $$('.tiles span'), letters = $$('.letters b'), many = $$('#where .copy'), hit = $('#hit'), cb = $('#c-boom');
const ASK = [[0, '969', 1], [2, '930', .84], [3, '780', .64], [4, '600', .46], [5, '400', .27], [6, '120', .06]];
// שאלת הבום: כל תור הוא שחקן אחד, מספר אחד וכמה חם
const FIN = [1, 0, 3, 5], TURN = [[1, '9200', .1], [2, '7100', .28], [3, '5600', .45], [0, '3100', .62], [2, '4400', .7], [3, '3500', .8], [0, '3816', 1]];
const ORDER = [0, 5, 3, 6, 8, 4];
const layout = (n) => {   // זוג, שולחן, כיתה, אולם
  const m = W < 820, out = []; const cx = W / 2;
  if (n === 2) { const r = Math.min(H * .115, W * .15); return [[cx + r * 1.7, H * .5, r], [cx - r * 1.7, H * .5, r]]; }
  if (n === 8) { const r = Math.min(H * .062, W * .095), a = Math.min(W * .38, 440); for (let i = 0; i < 8; i++) { const t = i / 8 * Math.PI * 2; out.push([cx + Math.cos(t) * a, H * .5 + Math.sin(t) * H * (m ? .16 : .155), r]); } return out; }
  const cols = n === 24 ? (m ? 6 : 8) : (m ? 10 : 20), rows = Math.ceil(n / cols), gap = Math.min((W - (m ? 30 : 160)) / cols, H * (n === 24 ? .125 : m ? .047 : .078), n === 24 ? 120 : 62);
  for (let i = 0; i < n; i++) { const R = i / cols | 0, c = i % cols; out.push([cx + (c - (cols - 1) / 2) * gap, H * .5 + (R - (rows - 1) / 2) * gap * (n === 24 ? 1 : 1), gap * .4]); } return out;
};
let seats = [];
const blank = () => P.map((p) => ({ x: W / 2, y: H * 1.12, r: 0, a: 0, h: .5, label: '', la: 0 }));
const lerpAll = (A, B, k) => A.map((a, i) => { const b = B[i], hidden = a.a < .01, gone = b.a < .01; return { x: hidden ? b.x : gone ? a.x : mix(a.x, b.x, k), y: hidden ? b.y : gone ? a.y : mix(a.y, b.y, k), r: hidden ? b.r : gone ? a.r : mix(a.r, b.r, k), a: mix(a.a, b.a, k), h: hidden ? b.h : gone ? a.h : mix(a.h, b.h, k), label: k < .5 ? a.label : b.label, la: k < .5 ? a.la * (1 - k * 2) : b.la * (k * 2 - 1) }; });

const scene = {
  hero() { const T = blank(), n = W < 820 ? 5 : 7, g = Math.min(W / (n + .6), 150), r = g * .3; for (let i = 0; i < n; i++) { const x = W / 2 + ((n - 1) / 2 - i) * g; T[i] = { x, y: H * .89 - Math.sin(i / (n - 1) * Math.PI) * -H * .012, r, a: 1, h: mix(.95, .04, i / (n - 1)), label: '', la: 0 }; } return { T, front: .5, len: .5, dip: .55 }; },
  ask(p) {
    const T = blank(), m = W < 820, x0 = m ? W * .09 : Math.max(24, W / 2 - 610), w = m ? W * .82 : Math.min(W * .53, 690), r = Math.min(w / 6 * .39, H * .062), up = step(.18, .62, p), top = H * (m ? .27 : .3), bot = H * (m ? .6 : .82);
    ASK.forEach(([i, l, h], k) => { const kk = step(k * .02, 1, up); T[i] = { x: x0 + w * (1 - (k + .5) / 6), y: mix(bot, mix(bot, top, h), kk), r, a: 1, h: mix(.5, h, kk), label: l, la: step(.08, .18, p) }; });
    css($('#n-ask'), '--o', step(.6, .7, p)); return { T, front: mix(.5, .62, p), len: .36, dip: 0 };
  },
  boom(p) {
    const T = blank(), m = W < 820, g = Math.min(W / 4.3, 250), r = Math.min(g * .3, H * .085), q = clamp((p - .1) / .56) * TURN.length, hs = [.5, .5, .5, .5], ls = ['', '', '', ''], la = [0, 0, 0, 0]; let best = 0;
    TURN.forEach(([w, l, h], i) => { const k = step(i + .05, i + .6, q); if (k > 0) { hs[w] = mix(hs[w], h, k); ls[w] = l; la[w] = 1; best = Math.max(best, h * k); } });
    const cov = CALM ? 0 : step(.66, .735, p) * (1 - step(.755, .85, p)), done = step(.69, .715, p);
    FIN.forEach((i, k) => { const y0 = H * (m ? .58 : .62), y1 = H * (m ? .27 : .29); T[i] = { x: W / 2 + (1.5 - k) * g, y: mix(y0, y1, hs[k]), r, a: 1 - done, h: hs[k], label: ls[k], la: la[k] }; });
    if (done > .5) T[1] = { x: W / 2, y: H * (m ? .33 : .27), r: Math.min(H * .07, 62), a: step(.78, .86, p), h: 1, label: '', la: 0 };
    css(cb, '--o', 1 - step(.64, .68, p)); css(hit, '--o', step(.79, .83, p)); return { T, front: mix(.55, 1.2, step(.1, .66, p)), len: mix(.34, .5, best), dip: .1 + done * .5, cover: cov, snap: p > .7 && p < .76 };
  },
  teams(p) {
    const T = blank(), m = W < 820, f = .5 + (CALM ? 0 : .27) * Math.sin(p * Math.PI * 3), n = m ? 3 : 5, r = Math.min(H * .058, W * (m ? .06 : .032)), y0 = H * (m ? .44 : .5);
    for (let s = 0; s < 2; s++) for (let i = 0; i < n * (m ? 2 : 1); i++) { const row = i / n | 0, u = m ? .07 + (i % n + .5) / n * .4 : .06 + (i + .5) / n * .37, x = s ? W * u : W * (1 - u), lead = s ? 1 - f : f; T[s * 10 + i] = { x, y: y0 + row * r * 2.7 - (lead - .5) * H * .2 + Math.sin(i * 2.4) * r * .5, r, a: 1, h: s ? .04 : 1, label: '', la: 0 }; }
    return { T, front: f, len: .46, dip: 0 };
  },
  mines(p) {
    const m = clamp((p - .08) / .8) * ORDER.length, i = Math.min(ORDER.length - 1, Math.floor(m)), f = m - i, on = p > .08; ORDER.forEach((n, j) => tiles[n].classList.toggle(j === ORDER.length - 1 ? 'ice' : 'hot', on && (j < i || (j === i && f > .35))));
    const ice = i === ORDER.length - 1 ? step(.35, .75, f) : 0; return { T: blank(), front: mix(1.2, -.2, ice), len: .36, dip: 0 };
  },
  word(p) { const l = clamp((p - .12) / .68) * 5; letters.forEach((b, j) => b.classList.toggle('hot', l > j + .4)); return { T: blank(), front: mix(-.2, 1.2, clamp(l / 5)), len: .36, dip: 0 }; },
  where(p) {
    const s = clamp(p * 4 - .3, 0, 3), a = Math.floor(s), b = Math.min(3, a + 1), k = step(.5, .95, s - a), T = blank(); many.forEach((e, i) => css(e, '--o', (i ? step(i - .28, i - .08, s) : 1) * (i < 3 ? 1 - step(i + .5, i + .68, s) : 1)));
    const A = seats[a], B = seats[b]; for (let i = 0; i < 100; i++) { const f = A[i], g = B[i]; if (!f && !g) continue; const src = f || A[i % A.length], d = g || src, q = i < A.length ? 1 : k; T[i] = { x: mix(src[0], d[0], k), y: mix(src[1], d[1], k), r: mix(f ? src[2] : 0, d[2], k), a: q, h: .62 + .3 * ((i * 37) % 10) / 10, label: '', la: 0 }; }
    return { T, front: 1.2, len: .34, dip: 0 };
  },
  end() { return { T: blank(), front: .5, len: .5, dip: .55 }; },
};
const KEYS = Object.keys(scene); let first = true;
function story(dt) {
  const y = scrollY; let i = 0; KEYS.forEach((k, n) => { if (y >= S[k].offsetTop - 1) i = n; });
  const el = S[KEYS[i]], span = el.offsetHeight - H, p = clamp((y - el.offsetTop) / Math.max(1, span)), out = clamp((y - (el.offsetTop + Math.max(0, span))) / H);
  let g = scene[KEYS[i]](p);
  if (out > 0 && KEYS[i + 1]) { const nx = scene[KEYS[i + 1]](0), k = step(.1, .9, out); g = { T: lerpAll(g.T, nx.T, k), front: mix(g.front, nx.front, k), len: mix(g.len, nx.len, k), dip: mix(g.dip, nx.dip, k), cover: 0 }; }
  const e = first ? 1 : 1 - Math.exp(-dt * 7), s = first ? 1 : 1 - Math.exp(-dt * 4.5);
  state.front = mix(state.front, g.front, s); state.len = mix(state.len, g.len, s); state.dip = mix(state.dip, g.dip, s); state.cover = mix(state.cover, g.cover || 0, first ? 1 : 1 - Math.exp(-dt * 16));
  P.forEach((q, n) => { const b = g.T[n], hid = q.a < .02; for (const k of ['x', 'y', 'r', 'h']) q[k] = hid && b.a > 0 ? b[k] : b.a > 0 ? mix(q[k], b[k], e) : q[k]; q.a = mix(q.a, b.a, 1 - Math.exp(-dt * (first ? 999 : 12))); if (b.label) q.label = b.label; q.la = mix(q.la, b.la, e); });
  first = false;
}

let quality = 1, slow = 0;
function size() {
  W = document.documentElement.clientWidth; H = innerHeight; D = Math.min(devicePixelRatio || 1, 2);
  const g = Math.min(devicePixelRatio || 1, 1.5) * quality; cv.width = W * g; cv.height = H * g; men.width = W * D; men.height = H * D;
  const k = Math.min(1.25, 1500 / W) * (quality < 1 ? .75 : 1); tex.width = W * k; tex.height = H * 1.02 * k;
  rem = Math.max(W / 120, H / 88, 8); flames = [];   // כמו במשחק: מסך = 120rem
  const n = Math.ceil(W / (7 * rem)) + 1; for (let i = 0; i < n; i++) flames.push({ x: (i * 7 + ((i * 37) % 6) * .5 - 1) * rem, w: 9 + ((i * 53) % 5), h: 50 + ((i * 71) % 49), s: 1 / (1 + ((i * 29) % 7) / 10) * 1.3, p: i * 2.4 });
  seats = [2, 8, 24, 100].map(layout);
}
addEventListener('resize', size); size(); document.fonts?.ready.then(size);
let last = 0;
function frame(now) {
  const t = now / 1000, dt = Math.min(.05, t - last || .016); last = t;
  story(dt); drawCurtain(t); light(t); drawMen(t);
  slow = dt > .034 ? slow + 1 : Math.max(0, slow - .5); if (slow > 50 && quality > .45) { quality *= .72; slow = 0; size(); }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
}
