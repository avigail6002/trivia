{
// כדור אחד מלווה את כל הדף. כל <i class="spot"> הוא תחנה: המקום והגודל שלו בדף הם המקום והגודל של הכדור,
// ו-data-t הוא החום (0 קרח, 1 אש). בין תחנה לתחנה הכדור נע לפי הגלילה.
const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const mix = (a, b, k) => a + (b - a) * k;
const step = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };

// ---------- הציור: כדור קרח שגרעין של אש נדלק בתוכו, ואז האש אוכלת אותו מבפנים ----------
const FRAG = `precision highp float;
uniform vec2 uC,uRes,uM;uniform float uR,uT,uS,uB,uP,uY;
float h(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float n(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
 return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),
  mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm(vec3 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*n(p);p=p*2.03+7.1;a*=.5;}return s;}
float ridge(vec3 p){float a=.5,s=0.;for(int i=0;i<4;i++){float v=1.-abs(2.*n(p)-1.);s+=a*v*v*v;p=p*2.1+3.7;a*=.5;}return s;}
vec3 fire(float x){return vec3(1.,.93,.78)*smoothstep(.82,1.25,x)+vec3(1.,.33,.045)*smoothstep(.22,.9,x)+vec3(.42,.035,.008)*smoothstep(0.,.45,x);}
mat3 ry(float a){float c=cos(a),s=sin(a);return mat3(c,0,s,0,1,0,-s,0,c);}
// שלג דק שיורד כל עוד קר, וגיצים שעולים אחרי שנדלק
float dust(vec2 u,float sc,float sp,float dir,float sd){
 u*=sc;u.y+=dir*uS*sp;u.x+=sin(uS*.35+u.y*.7+sd)*.22;
 vec2 i=floor(u),f=fract(u)-.5;float a=h(vec3(i,sd)),b=h(vec3(i,sd+3.7));
 vec2 o=(vec2(a,b)-.5)*.7;float z=.018+.03*fract(a*7.3);
 return smoothstep(z,z*.25,length((f-o)*vec2(1.,dir>0.?.62:1.)))*step(.66,b)*(.35+.65*fract(a*13.1))*(.65+.35*sin(uS*(1.+a*2.)+b*40.));}
void main(){
 vec2 px=vec2(gl_FragCoord.x,uRes.y-gl_FragCoord.y);
 vec2 p=(px-uC)/uR;p.y=-p.y;float r=length(p);
 vec3 cold=vec3(.25,.52,.86),warm=vec3(1.,.36,.07);
 vec3 tint=mix(cold,warm,smoothstep(.3,.72,uT));
 // הילה סביב הכדור
 float d=max(r-1.,0.);
 float g=exp(-d*5.5)*mix(.2,.62,uT)+exp(-d*1.35)*mix(.09,.27,uT);
 vec3 col=tint*g*(1.-uP*.35);
 vec2 sv=(px+vec2(0.,uY))/uRes.y;float cd=1.-smoothstep(.36,.6,uT),ht=smoothstep(.62,.95,uT);
 float fl=0.;
 if(r>1.&&uB<.5){
  if(cd>0.)fl=(dust(sv,9.,.22,-1.,1.)*.75+dust(sv+.37,16.,.3,-1.,5.)*.5)*cd;
  if(ht>0.)fl+=(dust(sv,8.,.5,1.,2.)+dust(sv+.21,15.,.75,1.,8.)*.7)*ht;
 }
 col+=mix(vec3(.72,.86,1.),vec3(1.,.5,.14)*1.5,ht)*fl;
 float aa=1.5/uR;
 if(r<1.+aa){
  float z=sqrt(max(1.-r*r,0.));vec3 nn=vec3(p,z);
  mat3 R=ry(uS*.05);vec3 q=R*nn;
  float fr=pow(1.-z,3.);
  float big=fbm(q*1.7);
  // קרח: עומק כהה, סדקים פנימיים וקצה בהיר
  vec3 in1=R*normalize(vec3(p*.72,z*.9+.25))*(.55+.45*z);
  float v1=ridge(in1*1.9+2.),v2=ridge(q*3.1+9.);
  float frost=smoothstep(.42,.78,fbm(q*3.4+4.));
  vec3 L=normalize(vec3(-.45+uM.x*.35,.75-uM.y*.25,.55));
  float df=max(dot(nn,L),0.);
  vec3 ice=mix(vec3(.012,.035,.085),vec3(.1,.27,.47),df*.75+.12);
  ice+=vec3(.42,.68,.92)*pow(v1,2.2)*(.5+df)*.95;
  ice+=vec3(.6,.8,.96)*pow(v2,4.)*(.2+df)*.8;
  ice=mix(ice,vec3(.62,.76,.88)*(.16+df*.95),frost*.34);
  ice+=vec3(.5,.76,1.)*fr*(.3+.85*smoothstep(-.5,.9,p.y));
  // השתקפות של חלון אור, כמו בצילום מוצר
  vec3 H=reflect(vec3(0,0,-1),nn);float w=smoothstep(.17,.05,abs(H.x+.52-uM.x*.2))*smoothstep(.34,.12,abs(H.y-.62+uM.y*.15));
  ice+=vec3(.86,.94,1.)*w*.5*(1.-smoothstep(.3,.7,uT));
  ice+=pow(max(dot(H,L),0.),70.)*.55;
  // גרעין: נראה מבעד לקרח, מעוות על ידי הסדקים
  float cr=length(p+vec2(v1-.4,v2-.3)*.3);
  float core=exp(-cr*cr*mix(16.,2.1,uT))*smoothstep(.1,.6,uT);
  ice+=(vec3(1.,.4,.08)*1.35+vec3(1.,.75,.4)*core*.6)*core;
  ice+=vec3(1.,.38,.08)*pow(v1,2.)*smoothstep(.3,.66,uT)*1.1;
  // אש: זרימה איטית על פני הכדור
  vec3 f=q*2.3;f+=.75*vec3(fbm(f+uS*.07),fbm(f+5.2-uS*.05),fbm(f+9.7));
  float a=fbm(f+vec3(0,-uS*.09,0));float vein=ridge(q*2.6+a*1.3+uS*.02);
  float en=a*1.15+vein*.72-.36+(uT-.6)*.62+uB*.3;
  vec3 hot=fire(en)*1.08+vec3(1.,.42,.1)*fr*.95;
  // החזית שבה האש אוכלת את הקרח
  float front=uT*1.75-.62-big*.62;
  float m=smoothstep(-.03,.09,front);
  float edge=exp(-front*front*260.)*smoothstep(.35,.6,uT)*(1.-smoothstep(.93,1.,uT));
  vec3 s=mix(ice,hot,m)+vec3(1.,.66,.28)*edge*.9;
  col=mix(col,s,1.-smoothstep(1.-aa,1.+aa,r));
 }else if(uT>.6){
  // לשונות חום דקות מעבר לקצה
  float an=fbm(vec3(p/r*2.6,uS*.16-r*1.1));
  col+=vec3(1.,.42,.1)*exp(-d*mix(17.,6.5,an))*smoothstep(.6,1.,uT)*an*.95;
 }
 col=1.-exp(-col*1.32);
 col=mix(col,vec3(1.,.47,.05)+col*.1,uB*.74);
 col+=(h(vec3(px,uS))-.5)/190.;
 float al=clamp(max(col.r,max(col.g,col.b))*1.05,0.,1.);
 if(r<1.)al=max(al,1.-smoothstep(1.-aa,1.,r));
 gl_FragColor=vec4(min(col,vec3(al)),al);
}`;
const cv = $('#ball');
const gl = cv.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: 'high-performance' });
let U = null;
function build() {
  const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
  const pr = gl.createProgram();
  gl.attachShader(pr, sh(gl.VERTEX_SHADER, 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}'));
  gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(pr); gl.useProgram(pr);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.bindAttribLocation(pr, 0, 'a'); gl.vertexAttribPointer(gl.getAttribLocation(pr, 'a'), 2, gl.FLOAT, false, 0, 0);
  U = Object.fromEntries(['uC', 'uRes', 'uM', 'uR', 'uT', 'uS', 'uB', 'uP', 'uY'].map((k) => [k, gl.getUniformLocation(pr, k)]));
}
if (gl) { build(); cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); U = null; }); cv.addEventListener('webglcontextrestored', () => { build(); wake(); }); } else document.documentElement.classList.add('flat');

// ---------- התחנות ----------
const heat = $('#heat'), num = $('#num'), word = $('#word'), boom = $('#boom'), guess = $('.guess'), ask = $('.stage h2'), read = $('#read');
const shot = $('.screen img'), rows = $$('#rows li'), views = $$('#view img'), lit = $('#lit');
lit.innerHTML = lit.textContent.split(' ').map((w) => `<span>${w}</span>`).join(' ');
const words = [...lit.children];
let W = 0, H = 0, D = 1, spots = [], hot0 = 0, hot1 = 1, wide = true, litY = [0, 1];
function measure() {
  W = document.documentElement.clientWidth; H = innerHeight; wide = W > 820;
  // רזולוציה: עד 1.5 לפיקסל, ובמסכים ענקיים פחות, כדי שהתנועה תישאר חלקה
  D = Math.min(devicePixelRatio || 1, 1.5, 2100 / Math.max(W, H)) * q;
  cv.width = Math.round(W * D); cv.height = Math.round(H * D); gl?.viewport(0, 0, cv.width, cv.height);
  const y = scrollY, hr = heat.getBoundingClientRect();
  hot0 = hr.top + y; hot1 = hot0 + hr.height - H;
  spots = $$('.spot').map((el) => {
    const b = el.getBoundingClientRect(), hold = 'hold' in el.dataset, rise = 'rise' in el.dataset;
    const top = hold ? b.top - el.closest('.stage').getBoundingClientRect().top : b.top + y;
    const s = { x: b.left + b.width / 2, y: top + b.width / 2, r: b.width / 2, t: +el.dataset.t, hold, rise };
    s.k0 = hold ? hot0 : clamp(s.y - H / 2, 0, document.documentElement.scrollHeight - H); s.k1 = hold ? hot1 : s.k0;
    return s;
  });
  spots[0].k0 = spots[0].k1 = 0;
  const l = lit.getBoundingClientRect(); litY = [l.top + y - H * .78, l.bottom + y - H * .55];
}
const at = (s, y) => ({ x: s.x, y: s.hold ? s.y : s.y - y, r: s.r, t: s.t });

// ---------- הניחושים ----------
const SECRET = 969, G = [120, 250, 480, 740, 930, SECRET], BAND = [[100, 'אש'], [90, 'רותח'], [70, 'חם'], [40, 'פושר'], [15, 'קר'], [0, 'קפוא']];
const pct = (g) => (g === SECRET ? 100 : Math.min(99, Math.round(100 * (1 - Math.abs(g - SECRET) / SECRET))));
const name = (p) => BAND.find((b) => p >= b[0])[1];
const HOT = [.3, .38, .47, .57, .74, 1];
let gi = -1;
function heatAt(k) {   // k: 0..1 לאורך הקטע. עד .74 ניחושים, ואז הבום
  const f = clamp(k / .74) * (G.length - 1), i = Math.min(G.length - 2, Math.floor(f));
  const e = step(.5, 1, f - i);
  const g = Math.round(mix(G[i], G[i + 1], e));
  if (g !== gi) { gi = g; num.textContent = g; word.textContent = name(pct(g)); }
  return mix(HOT[i], HOT[i + 1], e);
}

// ---------- מצב הכדור לפי הגלילה ----------
const cover = () => Math.hypot(W, H) * .78;
function pose(y) {
  let a = spots[0], b = spots[0];
  for (const s of spots) { if (y >= s.k0) { a = s; b = s; } else { b = s; break; } }
  let o = { ...at(a, y), b: 0, k: 0 };
  if (a.hold && y <= a.k1) {
    const k = (y - a.k0) / (a.k1 - a.k0 || 1); o.t = heatAt(k); o.k = k;
    const e = calm.matches ? 0 : step(.78, .9, k); o.r = mix(a.r, cover(), e * e); o.b = calm.matches ? 0 : step(.8, .9, k); o.bang = step(calm.matches ? .8 : .85, .91, k);
    return o;
  }
  if (a !== b) {
    const from = at(a, y), to = at(b, y), k = clamp((y - a.k1) / (b.k0 - a.k1 || 1)), e = calm.matches ? Math.round(k) : step(.12, .9, k);
    if (a.hold) {   // אחרי הבום: כל האש מתכנסת חזרה לגחלת אחת
      const c = calm.matches ? e : step(0, .72, k);
      return { x: mix(from.x, to.x, c), y: mix(from.y, to.y, c), r: calm.matches ? mix(from.r, to.r, e) : Math.exp(mix(Math.log(cover()), Math.log(to.r), c)), t: 1, b: calm.matches ? 0 : 1 - step(0, .4, k), bang: 1 - step(0, .16, k), k: 1 };
    }
    // הסיום: הגחלת דועכת במקומה, והשמש הגדולה עולה עם הקטע האחרון בלי לחצות את הטקסט
    if (b.rise && !calm.matches) return k < .4 ? { ...from, r: Math.max(.5, from.r * (1 - step(0, .36, k))), b: 0, k: 0, leg: 0 } : { ...to, b: 0, k: 0, leg: 1 };
    // בין גחלת קטנה לכוכב גדול הגודל משתנה בקצב אחיד לעין
    o = { x: mix(from.x, to.x, e), y: mix(from.y, to.y, e), r: Math.exp(mix(Math.log(from.r), Math.log(to.r), e)), t: mix(from.t, b.hold ? HOT[0] : to.t, e), b: 0, k: 0 };
    if (b.hold) heatAt(0);
  }
  return o;
}

// ---------- הלולאה: קפיץ בלי ריסון יתר אחרי הגלילה; נעצרת כשאין תנועה בלשונית ----------
// מכשיר איטי: מורידים רזולוציה של הכדור, לא את קצב התנועה
let slow = 0, q = 1;
function pace(dt) {
  slow = clamp(slow + (dt > .024 ? 1 : -1), 0, 30);
  if (slow === 30 && q > .4) { q *= .75; slow = 0; measure(); }
}
let cur = null, last = 0, raf = 0, mx = 0, my = 0, sx = 0, sy = 0, idle = 0;
const t0 = performance.now();
function frame(now) {
  raf = 0;
  const dt = Math.min(.05, (now - last) / 1000 || .016); last = now;
  const y = scrollY, to = pose(y), e = calm.matches ? 1 : 1 - Math.exp(-dt * 16);
  if (!cur || (to.leg ?? cur.leg) !== cur.leg) cur = { ...to };   // החלפת כדור בסיום: בלי תעופה ביניהם
  pace(dt);
  for (const k of ['x', 'y', 'r', 't', 'b']) cur[k] = mix(cur[k], to[k], e);
  sx = mix(sx, mx, 1 - Math.exp(-dt * 4)); sy = mix(sy, my, 1 - Math.exp(-dt * 4));
  if (U) {
    gl.uniform2f(U.uC, cur.x * D, cur.y * D); gl.uniform2f(U.uRes, cv.width, cv.height); gl.uniform2f(U.uM, sx, sy);
    gl.uniform1f(U.uR, cur.r * D); gl.uniform1f(U.uT, cur.t); gl.uniform1f(U.uB, cur.b);
    gl.uniform1f(U.uY, (calm.matches ? 0 : y * .35 * D) % (H * D * 40));   // השלג והגיצים נעים לאט יותר מהדף, ונוצר עומק
    gl.uniform1f(U.uP, cur.r > W * .4 ? 1 : 0); gl.uniform1f(U.uS, calm.matches ? 12 : 12 + (now - t0) / 1000);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  // שלב הבום
  document.documentElement.classList.toggle('bang', !calm.matches && (to.bang || 0) > .5);
  const bang = to.bang || 0, inHeat = y > hot0 - H && y < hot1 + H;
  if (inHeat) {
    boom.style.opacity = bang; boom.style.transform = calm.matches ? 'none' : `scale(${mix(.94, 1, bang)})`;
    const gone = 1 - step(.76, .82, to.k); guess.style.opacity = gone * step(hot0 - H * .35, hot0 - H * .05, y); ask.style.opacity = gone;
  }
  // המילה שליד הכדור, רק בשתי התחנות שלפני הניחושים
  const showRead = wide ? step(H * .55, H * .9, y) * (1 - step(hot0 - H * .6, hot0 - H * .3, y)) : 0;
  read.style.opacity = showRead;
  if (showRead) { read.textContent = name(Math.round(cur.t * 100)); read.style.transform = `translate(${cur.x}px,${cur.y + cur.r + 26}px) translateX(-50%)`; }
  // המסך מתיישר כשהוא נכנס
  if (!calm.matches) { const r = clamp((shot.parentElement.getBoundingClientRect().top - H * .2) / (H * .8)); shot.style.transform = `rotateX(${r * 24}deg) scale(${1 - r * .07})`; }
  if (wide) { let on = 0; rows.forEach((li, i) => { if (li.getBoundingClientRect().top < H * .5) on = i; }); rows.forEach((li, i) => li.classList.toggle('on', i === on)); views.forEach((v, i) => v.classList.toggle('on', i === on)); }
  if (!calm.matches) { const k = clamp((y - litY[0]) / (litY[1] - litY[0])) * (words.length + 3); words.forEach((w, i) => { w.style.opacity = mix(.16, 1, clamp((k - i) / 3)); }); }
  if (calm.matches) { idle = Math.abs(cur.y - to.y) + Math.abs(cur.r - to.r) < .5 ? idle + 1 : 0; if (idle > 3) return; }
  wake();
}
function wake() { if (!raf && !document.hidden) raf = requestAnimationFrame(frame); }
const re = () => { measure(); wake(); };
addEventListener('resize', re); addEventListener('load', re); document.fonts?.ready.then(re);
addEventListener('scroll', () => { idle = 0; wake(); }, { passive: true });
document.addEventListener('visibilitychange', wake);
if (matchMedia('(hover: hover) and (pointer: fine)').matches) addEventListener('pointermove', (e) => { mx = e.clientX / W * 2 - 1; my = e.clientY / H * 2 - 1; }, { passive: true });
measure(); wake();
// לבדיקות בלבד
window.__ember = { spots: () => spots, heat: () => [hot0, hot1] };
}
