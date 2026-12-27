'use strict';
{
// הלהבה: אותה צורה בדיוק כמו בלוגו ובשורת האש שבראש מסך המשחק (parts.jsx, Logo7Boom.jsx). תיבה 100×160
const FLAME = 'M50 160 C22 160 6 140 8 112 C10 84 30 70 34 44 C36 30 32 18 28 8 C46 18 58 34 60 52 C64 40 70 32 78 26 C78 44 92 64 92 100 C92 136 76 160 50 160 Z';
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), mix = (a, b, k) => a + (b - a) * k;
const step = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const CALM = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- הלהבה ב-WebGL ---------- */
const cv = $('#flame'), gl = cv.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false });
const PAD = [60, 80], TW = 220, TH = 270;   // המרקם: הצורה עם שוליים

// שדה מרחק מהקצה (R) וגובה חלק (G), פעם אחת בטעינה
function field() {
  const w = TW, h = TH, c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true }); g.translate(PAD[0], PAD[1]); g.fill(new Path2D(FLAME));
  const a = g.getImageData(0, 0, w, h).data, INF = 1e9;
  const edt = (inside) => {
    const f = new Float32Array(w * h); for (let i = 0; i < f.length; i++) { const v = a[i * 4 + 3] / 255; f[i] = inside ? (v <= 0 ? 0 : v >= 1 ? INF : v * v) : (v >= 1 ? 0 : v <= 0 ? INF : (1 - v) ** 2); }
    const line = (get, set, n) => { const v = new Int32Array(n), z = new Float32Array(n + 1), q = new Float32Array(n); for (let i = 0; i < n; i++) q[i] = get(i); let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
      for (let i = 1; i < n; i++) { let s; do { const r = v[k]; s = (q[i] - q[r] + i * i - r * r) / (i - r) / 2; } while (s <= z[k] && --k > -1); k++; v[k] = i; z[k] = s; z[k + 1] = INF; }
      k = 0; for (let i = 0; i < n; i++) { while (z[k + 1] < i) k++; set(i, (i - v[k]) ** 2 + q[v[k]]); } };
    for (let x = 0; x < w; x++) line((y) => f[y * w + x], (y, v) => { f[y * w + x] = v; }, h);
    for (let y = 0; y < h; y++) line((x) => f[y * w + x], (x, v) => { f[y * w + x] = v; }, w);
    return f;
  };
  const i = edt(true), o = edt(false), d = new Float32Array(w * h); for (let k = 0; k < d.length; k++) d[k] = Math.sqrt(i[k]) - Math.sqrt(o[k]);
  let b = Float32Array.from(d, (v) => (v > 0 ? Math.sqrt(Math.max(0, 1 - (1 - Math.min(v, 30) / 30) ** 2)) * 30 : 0));
  for (let p = 0; p < 3; p++) for (const [dx, n] of [[1, 0], [w, 0]]) { const t = new Float32Array(b.length), R = 3; void n; for (let k = 0; k < b.length; k++) { let s = 0; for (let r = -R; r <= R; r++) s += b[clamp(k + r * dx, 0, b.length - 1)]; t[k] = s / (2 * R + 1); } b = t; }
  const out = new Float32Array(w * h * 2); for (let k = 0; k < d.length; k++) { out[k * 2] = d[k]; out[k * 2 + 1] = b[k]; }
  return out;
}

const VS = `#version 300 es
in vec2 p;uniform vec4 box;uniform vec2 res;out vec2 v;void main(){v=p;vec2 s=(box.xy+p*box.zw)/res*2.-1.;gl_Position=vec4(s.x,-s.y,0,1);}`;
const FS = `#version 300 es
precision highp float;in vec2 v;out vec4 o;
uniform sampler2D tex;uniform float t,temp,seed,power,mode,aspect,warm;
float h1(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
vec2 h2(vec2 p){float n=h1(p);return vec2(n,h1(p+n+3.7));}
float no(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*no(p);p=mat2(1.6,1.2,-1.2,1.6)*p+3.1;a*=.5;}return s;}
vec2 sh(vec2 q){return texture(tex,(q+vec2(60,80))/vec2(220,270)).rg;}
// התאים של הקרח: מרחק מהסדק, ומספר אקראי לכל פאה
vec4 cells(vec2 p){vec2 n=floor(p),f=fract(p),mg,mr,id;float m=9.;for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){vec2 g=vec2(i,j),r=g+h2(n+g)-f;float d=dot(r,r);if(d<m){m=d;mr=r;mg=g;id=n+g;}}
 float e=9.;for(int j=-2;j<=2;j++)for(int i=-2;i<=2;i++){vec2 g=mg+vec2(i,j),r=g+h2(n+g)-f;if(dot(mr-r,mr-r)>1e-5)e=min(e,dot(.5*(mr+r),normalize(r-mr)));}return vec4(e,h2(id+7.),m);}
vec3 ramp(float x){vec3 c=mix(vec3(.42,.03,.0),vec3(.95,.2,.01),smoothstep(0.,.24,x));c=mix(c,vec3(1.,.47,.03),smoothstep(.18,.44,x));c=mix(c,vec3(1.,.8,.27),smoothstep(.4,.72,x));return mix(c,vec3(1.,.97,.86),smoothstep(.7,1.05,x));}
vec4 fire(vec2 q,float s){
 float h=clamp((160.-q.y)/150.,0.,1.5);
 float a=fbm(vec2(q.x*.02+s,q.y*.016+t*.95)),b=fbm(vec2(q.x*.05-s,q.y*.034+t*1.9));
 vec2 w=q;w.x+=((a-.47)*62.+(b-.47)*20.)*h*(.35+h*.75);w.y+=((b-.47)*34.+(a-.4)*22.)*h-4.*h;
 float d=sh(w).r;d+=(b-.5)*17.*h;
 float body=smoothstep(-1.5,8.,d);
 float x=clamp(d/31.,0.,1.)*(1.08-.42*h)+(a-.5)*.42+.1;
 vec3 c=ramp(x)*(.93+.2*b);
 // הבסיס מתרכך, כמו בלהבה אמיתית
 float base=smoothstep(162.,138.,q.y+(a-.5)*16.);
 float al=body*mix(.55,1.,smoothstep(.1,.5,x))*mix(.6,1.,base);
 float glow=exp(-max(-sh(q).r,0.)/17.)*.36+exp(-max(-sh(q).r,0.)/42.)*.17;
 return vec4(c*al+vec3(1.,.31,.04)*glow*(1.-body*.8),al);}
vec3 room(vec3 r){ // מה שהקרח מחזיר: חלון קר מלמעלה, פס אור צדדי, רצפה כהה
 vec3 c=mix(vec3(.02,.07,.16),vec3(.16,.4,.66),smoothstep(-.7,.8,r.y));
 c+=vec3(.86,.96,1.)*smoothstep(.62,.78,r.y)*smoothstep(-.75,.1,r.x)*1.1;
 c+=vec3(.6,.85,1.)*smoothstep(.10,.0,abs(r.x-.72))*.75;
 c+=vec3(.35,.62,.95)*smoothstep(.14,.0,abs(r.x+.8))*.6;return c;}
vec4 ice(vec2 q,float glow){
 vec2 s=sh(q);float d=s.r,al=smoothstep(-.7,.7,d);if(al<=0.)return vec4(0);
 vec2 e=vec2(1.2,0);vec2 g=vec2(sh(q+e).g-sh(q-e).g,sh(q+e.yx).g-sh(q-e.yx).g)/2.4;
 vec2 wq=q+vec2(no(q*.05)-.5,no(q*.05+9.)-.5)*9.;
 vec4 A=cells(wq*vec2(.042,.029)+seed),B=cells(wq*vec2(.10,.065)+seed+4.);
 vec2 tilt=(A.yz-.5)*1.05+(B.yz-.5)*.34;
 vec3 n=normalize(vec3(-g.x*1.05+tilt.x,g.y*1.05+tilt.y,1.05));
 float fr=pow(1.-n.z,2.2);
 vec3 r=reflect(vec3(0,0,-1),n);
 vec2 iq=q+vec2(-n.x,n.y)*15.;                                   // שבירה: מבט אל תוך הקרח
 float deep=fbm(iq*vec2(.035,.024)+seed+2.);
 vec3 c=mix(vec3(.03,.13,.28),vec3(.36,.7,.92),deep*deep*1.5+.12*n.y);
 c=mix(c,vec3(.74,.92,1.),smoothstep(.56,.8,fbm(iq*vec2(.09,.022)+seed*3.))*.5); // עננות לבנה
 c=mix(c,room(r),.3+.55*fr);
 float cr=smoothstep(.05,.0,A.x)*.75+smoothstep(.04,.0,B.x)*.22*step(.55,A.y);c+=vec3(.8,.95,1.)*cr*(.35+.5*deep);
 vec4 C=cells(iq*vec2(.026,.02)+seed+11.);c+=vec3(.9,.98,1.)*smoothstep(.022,.0,C.x)*.34;            // סדקים פנימיים
 float bu=h1(floor(iq*.22)+3.);if(bu>.955){vec2 f=fract(iq*.22)-.5;c+=vec3(.8,.95,1.)*smoothstep(.2+.2*(bu-.955)*20.,.1,length(f))*.4;}
 c+=vec3(1.)*pow(max(dot(n,normalize(vec3(-.45,.75,.62))),0.),38.)*1.15;                              // ברק
 float rim=smoothstep(7.,.0,d);c+=vec3(.62,.87,1.)*rim*(.32+.55*no(q*.3));                            // כפור בקצה
 // הגחלת שבפנים: נראית דרך הפאות, ומתחזקת ככל שמתחמם
 vec2 ec=iq-vec2(53.,103.);float ed=length(ec*vec2(1.12,.8));float pul=.86+.14*sin(t*2.1+seed);
 float em=exp(-ed/(5.+16.*glow))*(.85+1.9*glow)*pul;
 c+=vec3(1.,.36,.05)*em*1.25+vec3(1.,.8,.4)*exp(-ed/(2.6+5.*glow))*(.75+glow)*pul;
 c*=1.-.32*smoothstep(60.,160.,q.y)*(1.-em);
 return vec4(c*al,al*.97);}
void main(){
 if(mode>.5){ // שורת הלהבות של מסך המשחק: אותה צורה, תלויה מלמעלה
  vec2 u=vec2(v.x*aspect,v.y);vec4 s=vec4(0);
  for(int l=0;l<2;l++){float fl=float(l),w=.52-.12*fl,cx=u.x/w+fl*.5;float id=floor(cx);
   for(int k=-1;k<=1;k++){float c=id+float(k),r=h1(vec2(c,fl+2.));float tall=(.55+.45*r)*(.45+.55*smoothstep(.0,.5,abs(v.x-.5)))*clamp(power*1.6-r*.6,0.,1.);if(tall<.04)continue;
    vec2 q=vec2((cx-c-.5+(r-.5)*.3)*78.+50.,160.-(u.y+.03)/tall*150.);if(q.x<-50.||q.x>150.||q.y<-70.)continue;q.y=min(q.y,150.);
    vec4 f=fire(q,r*19.+fl);f*=.92-.25*fl;s=f+s*(1.-f.a*.75);}}
  s*=smoothstep(1.,.55,v.y);o=s*min(power*2.,1.);return;}
 vec2 q=vec2(v.x*220.-60.,v.y*270.-80.);
 float h=(160.-q.y)/150.;
 float f=smoothstep(.3,.97,temp);
 float edge=(1.-h)+(fbm(q*.045+vec2(seed,t*.12))-.5)*.34;                      // האש יורדת מהקצה העליון אל הבסיס
 float m=f<=0.?0.:f>=1.?1.:smoothstep(.05,-.05,edge-mix(-.35,1.3,f));
 vec4 I=vec4(0),F=vec4(0);
 if(m<1.)I=ice(q,clamp(temp*2.2+warm*.5,0.,1.35));
 if(f>0.)F=fire(q,seed);
 vec4 c=mix(I,vec4(0),m);
 float line=f>0.&&f<1.?smoothstep(.13,.0,abs(edge-mix(-.35,1.3,f)))*I.a:0.;
 c.rgb+=vec3(1.,.55,.14)*line*1.1;
 float soft=smoothstep(.75,-.55,edge-mix(-.35,1.3,f));F*=smoothstep(.0,.12,f)*(f>=1.?1.:mix(soft*f,max(m,.2*smoothstep(.0,.5,f)),clamp(F.a*1.6,0.,1.)));
 c=F+c*(1.-F.a);
 float out_=max(-sh(q).r,0.);                                                    // הילה
 float fade=smoothstep(0.,.12,v.x)*smoothstep(1.,.88,v.x)*smoothstep(0.,.1,v.y)*smoothstep(1.,.9,v.y);
 c.rgb+=(1.-f)*(1.-c.a)*(vec3(.18,.5,.82)*exp(-out_/20.)*.3+vec3(1.,.4,.08)*exp(-out_/26.)*.32*clamp(temp*2.,0.,1.));
 c.rgb*=mix(fade,1.,c.a);o=c*power;}`;

let U = null, prog = null;
if (gl) {
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(s)); return s; };
  prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog); gl.useProgram(prog);
  U = new Proxy({}, { get: (o, k) => (k in o ? o[k] : (o[k] = gl.getUniformLocation(prog, k))) });
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG16F, TW, TH, 0, gl.RG, gl.FLOAT, field());
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
}

/* ---------- מידות ---------- */
let W = 0, H = 0, D = 1, quality = 1, slow = 0;
const bits = $('#bits'), bx = bits.getContext('2d'), crowd = $('#crowd'), cx = crowd.getContext('2d');
function size() {
  W = innerWidth; H = innerHeight; D = Math.min(devicePixelRatio || 1, W < 820 ? 1.75 : 1.5) * quality;
  cv.width = W * D; cv.height = H * D; bits.width = W * D; bits.height = H * D;
  crowd.width = crowd.clientWidth * D; crowd.height = crowd.clientHeight * D;
}
addEventListener('resize', size); size();

/* ---------- חלקיקים: גיצים, רסיסי קרח, טיפות ---------- */
const P = [];
const add = (kind, x, y, vx, vy, life, s) => { if (P.length < 500) P.push({ kind, x, y, vx, vy, life, max: life, s, a: Math.random() * 7, va: (Math.random() - .5) * 9 }); };
function burst(x, y, n, hot, force) {
  for (let i = 0; i < n; i++) { const a = Math.random() * 7, v = force * (.25 + Math.random()); add(hot && i % 3 ? 'ember' : 'shard', x, y, Math.cos(a) * v, Math.sin(a) * v - force * .25, 1 + Math.random() * 1.5, hot && i % 3 ? 1 + Math.random() * 2.6 : 5 + Math.random() * 17); }
}
function drawBits(dt) {
  bx.setTransform(D, 0, 0, D, 0, 0); bx.clearRect(0, 0, W, H);
  for (let i = P.length; i--;) {
    const p = P[i]; p.life -= dt; if (p.life <= 0 || p.y > H + 40) { P.splice(i, 1); continue; }
    const k = p.life / p.max;
    if (p.kind === 'ember') { p.vy -= 60 * dt; p.vx += Math.sin(p.a += dt * 3) * 40 * dt; p.vx *= 1 - dt * .9; p.vy *= 1 - dt * .9; } else p.vy += (p.kind === 'drop' ? 900 : 620) * dt;
    p.x += p.vx * dt; p.y += p.vy * dt;
    if (p.kind === 'ember') {
      bx.globalCompositeOperation = 'lighter'; const a = Math.min(1, k * 2);
      bx.fillStyle = `rgba(255,${90 + 130 * k | 0},${30 + 60 * k | 0},${a * .16})`; bx.beginPath(); bx.arc(p.x, p.y, p.s * 4, 0, 7); bx.fill();
      bx.fillStyle = `rgba(255,${120 + 120 * k | 0},${50 + 110 * k | 0},${a})`; bx.beginPath(); bx.arc(p.x, p.y, p.s, 0, 7); bx.fill();
    } else if (p.kind === 'shard') {
      bx.globalCompositeOperation = 'source-over'; p.a += p.va * dt; bx.save(); bx.translate(p.x, p.y); bx.rotate(p.a); bx.scale(1, .35 + .65 * Math.abs(Math.cos(p.a * 1.3)));
      const g = bx.createLinearGradient(-p.s, -p.s, p.s, p.s); g.addColorStop(0, `rgba(245,253,255,${.95 * Math.min(1, k * 2.5)})`); g.addColorStop(1, `rgba(74,150,215,${.55 * Math.min(1, k * 2.5)})`);
      bx.fillStyle = g; bx.beginPath(); bx.moveTo(-p.s * .6, -p.s); bx.lineTo(p.s * .8, -p.s * .3); bx.lineTo(p.s * .25, p.s); bx.lineTo(-p.s * .8, p.s * .35); bx.fill(); bx.restore();
    } else { bx.globalCompositeOperation = 'source-over'; bx.fillStyle = `rgba(205,238,255,${.8 * Math.min(1, k * 3)})`; bx.beginPath(); bx.ellipse(p.x, p.y, p.s * .7, p.s * (1 + p.vy / 700), 0, 0, 7); bx.fill(); }
  }
  bx.globalCompositeOperation = 'source-over';
}

/* ---------- הלהבות הקטנות: כל להבה היא שחקן ---------- */
const sprite = (() => {
  const s = document.createElement('canvas'), k = 1.5; s.width = 200 * k; s.height = 240 * k; const g = s.getContext('2d'); g.scale(k, k); g.translate(50, 60);
  const gl2 = g.createRadialGradient(50, 100, 0, 50, 100, 100); gl2.addColorStop(0, 'rgba(255,140,30,.5)'); gl2.addColorStop(.5, 'rgba(255,90,10,.14)'); gl2.addColorStop(1, 'rgba(255,60,0,0)'); g.fillStyle = gl2; g.fillRect(-50, -60, 200, 240);
  const path = new Path2D(FLAME);
  for (const [sx, sy, blur, stops] of [[1, 1, 3, ['#ff5200', '#ff7a12', 'rgba(255,130,30,.55)']], [.74, .76, 5, ['#ff9a10', '#ffbd2c', 'rgba(255,205,80,.5)']], [.44, .5, 5, ['#fffdf2', '#fff0b4', 'rgba(255,225,120,.2)']]]) {
    g.save(); g.translate(50, 160); g.scale(sx, sy); g.translate(-50, -160); g.filter = `blur(${blur}px)`; const f = g.createLinearGradient(0, 160, 0, 8); stops.forEach((c, i) => f.addColorStop(i / 2, c)); f.addColorStop(1, stops[2]); g.fillStyle = f; g.fill(path); g.restore();
  }
  return s;
})();
// איפה עומדת כל להבה: זוג, שולחן, כיתה, אולם. x,y ביחס למסך, s – גודל
const SEATS = [2, 8, 24, 100].map((n) => {
  const out = [];
  if (n === 2) return [[-.5, .55, 1], [.5, .55, 1]];
  if (n === 8) { for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; out.push([Math.cos(a) * .8, .44 + Math.sin(a) * .36, .38 + Math.sin(a) * .09]); } return out; }
  if (n === 24) { for (let r = 0; r < 4; r++) for (let i = 0; i < 6; i++) out.push([(i - 2.5 + (r % 2 ? .25 : -.25)) / 2.75 * (.56 + r * .14), .1 + r * .22, .2 + r * .035]); return out; }
  for (let r = 0; r < 8; r++) { const m = [9, 10, 11, 12, 13, 14, 15, 16][r]; for (let i = 0; i < m; i++) out.push([(i - (m - 1) / 2) / ((m - 1) / 2) * (.5 + r * .072), .1 + r * .085 + r * r * .0052 + Math.abs(i - (m - 1) / 2) ** 2 * -.0011, .1 + r * .021]); } return out;
});
function drawCrowd(p, t) {
  const cw = crowd.width / D, ch = crowd.height / D; cx.setTransform(D, 0, 0, D, 0, 0); cx.clearRect(0, 0, cw, ch);
  const s = clamp(p * 4 - .25, 0, 3), a = Math.floor(s), k = step(.55, 1, s - a), A = SEATS[a], B = SEATS[Math.min(3, a + 1)];
  const half = Math.min(cw * .46, 560), top = ch * .14, hh = ch * .52, unit = Math.min(ch * .4, cw * .62), n = k > 0 ? Math.max(A.length, B.length) : A.length, fit = mix(1, clamp(cw / 760, .5, 1), clamp(s - 1.5));
  const list = [];
  for (let i = 0; i < n; i++) {
    const f = A[i % A.length], g = k > 0 ? B[i % B.length] : f, birth = i >= A.length ? step(0, .5, k) : 1;   // להבה חדשה נדלקת מלהבה קיימת
    list.push([mix(f[0], g[0], k), mix(f[1], g[1], k), mix(f[2], g[2], k) * mix(.4, 1, birth), birth, i]);
  }
  list.sort((x, y) => x[1] - y[1]);
  cx.globalAlpha = 1; const on = step(0, .05, p);
  for (const [x, y, z, b, i] of list) {
    const h = z * unit * 1.5 * fit, w = h * 200 / 240, sway = Math.sin(t * 2.3 + i * 1.7) * .05 + Math.sin(t * 5.1 + i) * .025, br = 1 + Math.sin(t * 7 + i * 2.1) * .035;
    cx.save(); cx.globalAlpha = b * on; cx.translate(cw / 2 + x * half, top + y * hh + h * .33); cx.transform(1, 0, sway, br, 0, 0); cx.drawImage(sprite, -w / 2, -h * .917, w, h); cx.restore();
  }
}

/* ---------- הסיפור ---------- */
const scenes = $$('[data-scene]'), spots = Object.fromEntries($$('[data-spot]').map((s) => [s.dataset.spot, s]));
const kinds = [$('#k0'), $('#k1'), $('#k2')], tiles = $$('.tiles span'), letters = $$('.letters b'), answers = $$('#answers li'), many = $$('#many div');
const ORDER = [0, 5, 3, 6, 8, 4], GUESS = [[9200, 'קפוא', .2, '#8fb8ff'], [7100, 'קר', .32, '#6cc3f2'], [5600, 'פושר', .46, '#f2c14e'], [4400, 'חם', .62, '#ffa040'], [3900, 'רותח', .8, '#ff7a30'], [3816, 'אש', .9, '#ffc43d']];
const set = (el, k, v) => { v = typeof v === 'number' ? +v.toFixed(3) : v; if (el['_' + k] !== v) { el['_' + k] = v; el.style.setProperty(k, v); } };
const rectOf = (el, grow = 1) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, h: r.height * grow }; };
const blend = (a, b, k) => ({ x: mix(a.x, b.x, k), y: mix(a.y, b.y, k), h: mix(a.h, b.h, k) });
const cur = { x: 0, y: 0, h: 0, temp: 0, power: 1, seed: 1 }, two = { power: 0 };
let boomed = false, flash = 0, shake = 0, curtain = 0, pointer = null, warm = 0, first = true, lastTile = -1, forced = null;
addEventListener('pointermove', (e) => { pointer = [e.clientX, e.clientY]; }, { passive: true });

function story(t, dt) {
  const y = scrollY, prog = {}, ent = {};
  for (const s of scenes) {
    const top = s.offsetTop, h = s.offsetHeight; prog[s.dataset.scene] = clamp((y - top) / Math.max(1, h - H)); ent[s.dataset.scene] = clamp((y - (top - H * .85)) / (H * .7));   // כניסה של סצנה
  }
  // 1. קרח
  let at = rectOf(spots.hero), temp = .05, power = 1, cur2 = 0, frost = 1, heat = 0, pair = 0;
  // 2. שאלה: התשובות נחשפות מהקרה לחמה
  let k = step(0, 1, ent.ask);
  if (k > 0) {
    at = blend(at, rectOf(spots.ask), k); const p = prog.ask;
    answers.forEach((a, i) => set(a, '--o', step(.06 + i * .17, .2 + i * .17, p))); set($('#askline'), '--o', step(.72, .84, p));
    temp = mix(.05, .1, k) + step(.05, .8, p) * .2; frost = 1 - step(.3, 1, p) * .4;
  }
  // 3. הבום
  k = step(0, 1, ent.boom);
  if (k > 0) {
    const p = prog.boom, say = 1 - step(.1, .15, p); at = blend(at, rectOf(spots.boom), k);
    const g = (p - .16) / .56, i = clamp(Math.floor(g * GUESS.length), 0, GUESS.length - 1), G = GUESS[i], f = clamp(g * GUESS.length - i);
    set($('.say'), '--o', say * k); set($('.guess'), '--o', p > .15 && p < .74 ? 1 : 0); $('#num').textContent = G[0]; $('#word').textContent = G[1]; set($('.guess'), '--c', G[3]);
    const from = i ? GUESS[i - 1][2] : .3; if (g > 0) temp = mix(from, G[2], step(0, .6, f)); if (i === 0 && g > 0) temp = mix(.3, G[2], step(0, .6, f));
    at.h *= mix(.72, 1, 1 - say); at.y += say * H * .1;
    heat = step(.4, .72, p); frost *= 1 - heat;
    const hit = p > .74; temp = hit ? 1 : temp;
    if (hit && !boomed) { boomed = true; if (!first) { flash = 1; shake = 1; burst(at.x, at.y, W < 820 ? 110 : 230, true, Math.min(W, H) * 1.1); } }
    if (p < .7) boomed = false;
    const b = step(.74, .77, p); set($('#blast'), '--o', b * (1 - step(.93, 1, p))); set($('#blast'), '--s', 1.5 - .5 * b);
    power = 1 - b * (1 - step(.93, 1, p)); at.h *= 1 + b * .6 * (1 - step(.9, 1, p));
    cur2 = step(.74, .84, p);
  }
  // 4. השאלות המיוחדות
  k = step(0, 1, ent.kinds);
  if (k > 0) {
    const p = prog.kinds, vis = [step(-.01, .0, p) * (1 - step(.33, .37, p)) * k, step(.38, .42, p) * (1 - step(.63, .67, p)), step(.68, .72, p)];
    kinds.forEach((el, i) => { set(el, '--o', vis[i]); el.classList.toggle('on', vis[i] > .01); });
    heat = 1; frost = 0; temp = 1; cur2 = mix(1, .0, step(.4, 1, ent.kinds)); power = 1;
    // שדה מוקשים: הלהבה קופצת ממשבצת למשבצת, ובמוקש היא קופאת
    const m = clamp(p / .3) * ORDER.length, i = Math.min(ORDER.length - 1, Math.floor(m)), f = m - i;
    ORDER.forEach((n, j) => { const lit = j < i || (j === i && f > .35); tiles[n].classList.toggle(j === ORDER.length - 1 ? 'ice' : 'hot', lit); });
    const tileAt = (n) => { const r = rectOf(tiles[n]); return { x: r.x - r.h * .56, y: r.y - r.h * .5, h: r.h * .62 }; };
    let spot = tileAt(ORDER[i]); if (i > 0) { const q = step(0, .35, f); spot = blend(tileAt(ORDER[i - 1]), spot, q); spot.y -= Math.sin(q * Math.PI) * spot.h * .5; }
    if (i === ORDER.length - 1) { temp = 1 - step(.35, .8, f); frost = step(.35, .8, f) * .8; heat = 1 - frost; if (lastTile !== i && f > .35 && !first) { const r = rectOf(tiles[4]); burst(r.x, r.y, 26, false, 260); lastTile = i; } } else lastTile = -1;
    // אש נגד קרח: הלהבה נחלקת לשתיים
    const d = step(.34, .43, p); if (d > 0) { spot = blend(spot, rectOf($('#fire2')), d); temp = mix(temp, 1, step(.3, .9, d)); pair = d * (1 - step(.64, .69, p)); heat = mix(heat, .55, d); frost = mix(frost, .8, d); }
    // מילה: הלהבה עוברת מעל האותיות
    const w = step(.64, .72, p);
    const l = clamp((p - .73) / .2) * 5, li = Math.min(4, Math.floor(l)); letters.forEach((b, j) => b.classList.toggle('hot', p > .72 && (j < li || (j === li && l - li > .3))));
    if (w > 0) { const over = (n) => { const r = rectOf(letters[n]); return { x: r.x, y: r.y - r.h * .72, h: r.h * .62 }; }; let o = over(li); if (li) o = blend(over(li - 1), o, step(0, .4, l - li)); spot = blend(spot, o, w); heat = mix(heat, 1, w); frost *= 1 - w; }
    at = blend(at, spot, k);
  }
  // 5. כמה להבות
  k = step(0, 1, ent.where);
  if (k > 0) {
    const p = prog.where, half = Math.min(W * .46, 560), r = $('#crowd').getBoundingClientRect();
    const s = clamp(p * 4 - .25, 0, 3); many.forEach((m, i) => set(m, '--o', i === 0 ? k * (1 - step(.5, .7, s)) : step(i - .25, i - .05, s) * (i < 3 ? 1 - step(i + .5, i + .7, s) : 1)));
    const u = Math.min(H * .4, W * .62) * 1.5; at = blend(at, { x: W / 2 + half * .5, y: r.top + H * .14 + H * .52 * .55 - u * .13, h: u * .68 }, k); power = 1 - step(.8, 1, ent.where); heat = 1; frost = 0; temp = 1; cur2 = 0;
  }
  // 6. סיום
  k = step(0, 1, ent.end);
  if (k > 0) { at = rectOf(spots.end); power = step(.3, 1, ent.end); temp = 1; cur2 = step(.35, 1, ent.end) * .95; heat = 1 - step(.5, 1, ent.end) * .35; }

  curtain = cur2; two.power = pair;
  const e = first || CALM ? 1 : 1 - Math.exp(-dt * 14), eh = first || CALM ? 1 : 1 - Math.exp(-dt * 5);
  cur.x = mix(cur.x, at.x, e); cur.y = mix(cur.y, at.y, e); cur.h = mix(cur.h, at.h, e); cur.temp = mix(cur.temp, temp, boomed && temp === 1 ? 1 : eh); cur.power = power; const over = ent.kinds > .5 && ent.where < .3; if (cv._o !== over) { cv._o = over; cv.style.zIndex = over ? 3 : ''; }
  if (pair > 0) { const r = rectOf($('#ice2')); two.x = mix(cur.x, r.x, step(0, 1, pair)); two.y = mix(cur.y, r.y, pair); two.h = r.h; }
  // היד מחממת את הקרח
  const near = pointer && y < H ? clamp(1 - Math.hypot(pointer[0] - cur.x, pointer[1] - cur.y) / (cur.h * .75)) : 0; warm = mix(warm, near, 1 - Math.exp(-dt * 3));
  set(document.documentElement, '--heat', heat); set(document.documentElement, '--frost', frost);
  // גיצים וטיפות
  if (!CALM && pair < .3 && power > .3 && cur.y > -cur.h && cur.y < H + cur.h) {
    const f = step(.35, .95, cur.temp), w = cur.h * .5;
    if (Math.random() < dt * 22 * f * clamp(cur.h / 260)) add('ember', cur.x + (Math.random() - .5) * w * .7, cur.y - cur.h * (.1 + Math.random() * .4), (Math.random() - .5) * 60, -60 - Math.random() * 150, 1.2 + Math.random() * 1.6, .8 + Math.random() * 1.6);
    if (cur.temp > .14 && cur.temp < .9 && Math.random() < dt * (1 + warm * 3) * 1.6) add('drop', cur.x + (Math.random() - .5) * w * .6, cur.y + cur.h * .49, 0, 10, 1.4, 2 + Math.random() * 1.6);
  }
  if (curtain > .5 && !CALM && Math.random() < dt * 16) add('ember', Math.random() * W, H * .1, (Math.random() - .5) * 40, 120, 1.8, 1 + Math.random() * 1.6);
}

function draw(t) {
  if (!gl) return;
  gl.viewport(0, 0, cv.width, cv.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.uniform2f(U.res, W, H); gl.uniform1f(U.t, CALM ? 3 : t);
  const one = (f, temp, power, seed, w) => {
    if (power <= .01 || f.y + f.h < -40 || f.y - f.h > H + 40) return; const s = f.h / 152;   // הגובה של הצורה עצמה = 152 יחידות
    gl.uniform1f(U.mode, 0); gl.uniform1f(U.temp, temp); gl.uniform1f(U.power, power); gl.uniform1f(U.seed, seed); gl.uniform1f(U.warm, w);
    gl.uniform4f(U.box, f.x - 110 * s, f.y - (84 + 80) * s, 220 * s, 270 * s); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };
  if (curtain > .01) { const h = Math.min(H * .27, 250), hd = $('header').offsetHeight - 6; gl.uniform1f(U.mode, 1); gl.uniform1f(U.power, curtain); gl.uniform1f(U.aspect, W / h); gl.uniform4f(U.box, 0, hd, W, h); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
  if (two.power > .01) one(two, .1, two.power, 6, 0);
  one(cur, cur.temp, cur.power, 1.7, warm);
}

// בלי WebGL: אותה להבה כתמונה, קפואה או בוערת
function plain() {
  if (gl) return; const w = cur.h * 200 / 152, h = cur.h * 240 / 152;
  bx.save(); bx.globalAlpha = cur.power; if (cur.temp < .5) bx.filter = 'hue-rotate(170deg) saturate(.8)'; bx.drawImage(sprite, cur.x - w / 2, cur.y - h * .6, w, h); bx.restore();
}

let last = 0;
function frame(now) {
  const t = now / 1000, dt = Math.min(.05, t - last || .016); last = t;
  story(t, dt); draw(t); drawBits(dt); plain();
  // מכשיר איטי: מורידים רזולוציה במקום לגמגם
  slow = dt > .03 ? slow + 1 : Math.max(0, slow - .5); if (slow > 45 && quality > .5) { quality *= .75; slow = 0; size(); }
  const r = crowd.getBoundingClientRect(); if (r.bottom > 0 && r.top < H) { const w = $('#where'); drawCrowd(clamp((scrollY - w.offsetTop) / (w.offsetHeight - H)) + .001 + step(.7, 1, clamp((scrollY - (w.offsetTop - H)) / H)) * .05, CALM ? 1 : t); }
  flash = Math.max(0, flash - dt * 1.5); $('#flash').style.opacity = CALM ? 0 : flash * flash * .9;
  shake = Math.max(0, shake - dt * 1.7); const q = CALM ? 0 : shake * shake * 13; $('main').style.transform = q > .1 ? `translate(${(Math.random() - .5) * q}px,${(Math.random() - .5) * q}px)` : '';
  $('header').classList.toggle('on', scrollY > 40);
  first = false; requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
addEventListener('load', size);
}
