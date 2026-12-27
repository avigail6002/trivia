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
uniform vec2 uC,uRes,uM;uniform float uR,uT,uS,uB,uP,uY,uV,uX;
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
 // כשהכדור חצוי (uV=1): מימין לקו uX אש, משמאלו קרח
 float T=mix(uT,smoothstep(-.1-max(r-1.,0.)*.9,.1+max(r-1.,0.)*.9,p.x-uX+(n(vec3(p*2.6,uS*.12))-.5)*.36),uV);
 vec3 cold=vec3(.25,.52,.86),warm=vec3(1.,.36,.07);
 vec3 tint=mix(cold,warm,smoothstep(.3,.72,T));
 // הילה סביב הכדור
 float d=max(r-1.,0.);
 float g=exp(-d*5.5)*mix(.2,.62,T)+exp(-d*1.35)*mix(.09,.27,T);
 vec3 col=tint*g*(1.-uP*.35);
 vec2 sv=(px+vec2(0.,uY))/uRes.y;float cd=1.-smoothstep(.36,.6,T),ht=smoothstep(.62,.95,T);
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
  ice+=vec3(.86,.94,1.)*w*.5*(1.-smoothstep(.3,.7,T));
  ice+=pow(max(dot(H,L),0.),70.)*.55;
  // גרעין: נראה מבעד לקרח, מעוות על ידי הסדקים
  float cr=length(p+vec2(v1-.4,v2-.3)*.3);
  float core=exp(-cr*cr*mix(16.,2.1,T))*smoothstep(.1,.6,T);
  ice+=(vec3(1.,.4,.08)*1.35+vec3(1.,.75,.4)*core*.6)*core;
  ice+=vec3(1.,.38,.08)*pow(v1,2.)*smoothstep(.3,.66,T)*1.1;
  // אש: זרימה איטית על פני הכדור
  vec3 f=q*2.3;f+=.75*vec3(fbm(f+uS*.07),fbm(f+5.2-uS*.05),fbm(f+9.7));
  float a=fbm(f+vec3(0,-uS*.09,0));float vein=ridge(q*2.6+a*1.3+uS*.02);
  float en=a*1.15+vein*.72-.36+(T-.6)*.62+uB*.3;
  vec3 hot=fire(en)*1.08+vec3(1.,.42,.1)*fr*.95;
  // החזית שבה האש אוכלת את הקרח
  float front=T*1.75-.62-big*.62;
  float m=smoothstep(-.03,.09,front);
  float edge=exp(-front*front*260.)*smoothstep(.35,.6,T)*(1.-smoothstep(.93,1.,T));
  vec3 s=mix(ice,hot,m)+vec3(1.,.66,.28)*edge*.9;
  col=mix(col,s,1.-smoothstep(1.-aa,1.+aa,r));
 }else if(T>.6){
  // לשונות חום דקות מעבר לקצה
  float an=fbm(vec3(p/r*2.6,uS*.16-r*1.1));
  col+=vec3(1.,.42,.1)*exp(-d*mix(17.,6.5,an))*smoothstep(.6,1.,T)*an*.95;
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
  U = Object.fromEntries(['uC', 'uRes', 'uM', 'uR', 'uT', 'uS', 'uB', 'uP', 'uY', 'uV', 'uX'].map((k) => [k, gl.getUniformLocation(pr, k)]));
}
if (gl) { build(); cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); U = null; }); cv.addEventListener('webglcontextrestored', () => { build(); wake(); }); } else document.documentElement.classList.add('flat');

// ---------- התחנות ----------
const heat = $('#heat'), num = $('#num'), word = $('#word'), boom = $('#boom'), guess = $('.guess'), ask = $('.stage h2'), read = $('#read'), many = [...$('#many').children], flock = $('#crowd'), fx = flock.getContext('2d'), scenes = $$('.scene'), hits = $$('.tries u');
const play = $('#play'), kinds = $('#kinds'), steps = [...$('#steps').children], demos = $$('.demo'), cells = $$('.keys [data-n]'), letters = $$('.letters b'), duel = $$('.duel b');
let W = 0, H = 0, D = 1, spots = [], hot0 = 0, hot1 = 1, wide = true;
function measure() {
  W = document.documentElement.clientWidth; H = innerHeight; wide = W > 820;
  // רזולוציה: עד 1.5 לפיקסל, ובמסכים ענקיים פחות, כדי שהתנועה תישאר חלקה
  D = Math.min(devicePixelRatio || 1, 1.5, 2100 / Math.max(W, H)) * q;
  cv.width = Math.round(W * D); cv.height = Math.round(H * D); gl?.viewport(0, 0, cv.width, cv.height);
  const y = scrollY, hr = heat.getBoundingClientRect();
  hot0 = hr.top + y; hot1 = hot0 + hr.height - H;
  spots = $$('.spot').map((el) => {
    const b = el.getBoundingClientRect(), pin = el.dataset.pin, hold = !!pin, rise = 'rise' in el.dataset;
    const top = hold ? b.top - el.closest('.stage').getBoundingClientRect().top : b.top + y;
    const s = { x: b.left + b.width / 2, y: top + b.width / 2, r: b.width / 2, t: +el.dataset.t || 0, pin, hold, rise };
    const sec = hold && el.closest('.pin').getBoundingClientRect(); s.k0 = hold ? sec.top + y : clamp(s.y - H / 2, 0, document.documentElement.scrollHeight - H); s.k1 = hold ? s.k0 + sec.height - H : s.k0;
    return s;
  });
  spots[0].k0 = spots[0].k1 = 0;
  const fd = Math.min(devicePixelRatio || 1, 1.75); flock.width = W * fd; flock.height = H * fd; fx.setTransform(fd, 0, 0, fd, 0, 0); if (U && !sprites.length) bake();
}
const at = (s, y) => ({ x: s.x, y: s.hold ? s.y : s.y - y, r: s.r, t: s.t, v: 0, s: 0 });
const tIn = (s) => ({ heat: HOT[0], play: playT, kinds: .3 }[s.pin] ?? s.t), tOut = (s) => ({ heat: 1, play: playT, kinds: 1 }[s.pin] ?? s.t);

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
  if (a.pin === 'play' && y <= a.k1) { o.t = playT; const e = calm.matches ? 0 : step(0, .42, burst) * (1 - step(1.5, 2.3, burst)); o.r = Math.exp(mix(Math.log(a.r), Math.log(cover()), e)); o.b = e; o.bang = burst > 0 ? step(.2, .5, burst) * (1 - step(1.45, 1.75, burst)) : 0; return o; }
  if (a.pin === 'kinds' && y <= a.k1) return { ...o, ...turn((y - a.k0) / (a.k1 - a.k0 || 1)) };
  if (a.pin === 'where' && y <= a.k1) { const k = (y - a.k0) / (a.k1 - a.k0 || 1); return { ...o, t: 1, r: mix(a.r, .5, step(.015, .05, k)) }; }
  if (a.hold && y <= a.k1) {
    const k = (y - a.k0) / (a.k1 - a.k0 || 1); o.t = heatAt(k); o.k = k;
    const e = calm.matches ? 0 : step(.78, .9, k); o.r = mix(a.r, cover(), e * e); o.b = calm.matches ? 0 : step(.8, .9, k); o.bang = step(calm.matches ? .8 : .85, .91, k);
    return o;
  }
  if (a !== b) {
    const from = at(a, y), to = at(b, y), k = clamp((y - a.k1) / (b.k0 - a.k1 || 1)), e = calm.matches ? Math.round(k) : step(.12, .9, k);
    if (a.pin === 'heat') {   // אחרי הבום: כל האש מתכנסת חזרה לגחלת אחת
      const c = calm.matches ? e : step(0, .72, k);
      return { x: mix(from.x, to.x, c), y: mix(from.y, to.y, c), r: calm.matches ? mix(from.r, to.r, e) : Math.exp(mix(Math.log(cover()), Math.log(to.r), c)), t: mix(1, tIn(b), step(.55, .98, k)), v: 0, s: 0, b: calm.matches ? 0 : 1 - step(0, .4, k), bang: 1 - step(0, .16, k), k: 1 };
    }
    // הסיום: הגחלת דועכת במקומה, והשמש הגדולה עולה עם הקטע האחרון בלי לחצות את הטקסט
    if (b.rise && !calm.matches) return k < .4 ? { ...from, t: 1, r: Math.max(.5, (a.pin === 'where' ? 0 : from.r) * (1 - step(0, .36, k))), b: 0, k: 0, leg: 0 } : { ...to, b: 0, k: 0, leg: 1 };
    // בין גחלת קטנה לכוכב גדול הגודל משתנה בקצב אחיד לעין
    o = { x: mix(from.x, to.x, e), y: mix(from.y, to.y, e), r: Math.exp(mix(Math.log(from.r), Math.log(to.r), e)), t: mix(tOut(a), tIn(b), e), v: 0, s: 0, b: 0, k: 0 };
    if (b.pin === 'heat') heatAt(0);
  }
  return o;
}

// ---------- עוד דרכים: k הוא 0..1 לאורך שלושת השלבים ----------
function turn(k) {
  const n = Math.min(2, Math.floor(k * 3)), l = k * 3 - n;
  steps.forEach((e, i) => e.classList.toggle('on', i === n)); demos.forEach((e, i) => e.classList.toggle('on', i === n && l > (i ? .06 : 0) && l < (i < 2 ? .95 : 2)));
  if (n === 0) {   // ארבע תשובות נכונות מחממות, ומוקש אחד מקפיא
    const w = [.12, .26, .4, .54, .74]; cells.forEach((c) => { const x = c.dataset.n === 'x', on = l > w[x ? 4 : c.dataset.n - 1]; c.classList.toggle(x ? 'ice' : 'lit', on); });
    return { t: mix(mix(.3, .74, step(.1, .6, l)), 0, step(.72, .82, l)) };
  }
  if (n === 1) {   // הקו זז בין הקבוצות, ובסוף האש לוקחת
    const P = [0, -.3, .34, -.12, -.5], f = clamp((l - .12) / .7) * 4, i = Math.min(3, Math.floor(f)), s = mix(P[i], P[i + 1], step(.2, .9, f - i)), v = step(0, .1, l) * (1 - step(.9, 1, l));
    duel[0].style.right = `${(1 - s) * 25}%`; duel[1].style.right = `${100 - (1 + s) * 25}%`;
    return { t: l < .5 ? 0 : .3, v, s };
  }
  letters.forEach((b, i) => b.classList.toggle('lit', l > .12 + i * .12));
  return { t: mix(.3, 1, step(.1, .78, l)) };
}

// ---------- מאחד למאה: תמונות קטנות של אותו כדור עצמו, שמתחלקות מול העיניים ----------
const sprites = [];
function bake() {   // מצלמים את הכדור עצמו: ארבעה של קרח וארבעה של אש
  const S = 300, w = cv.width, h = cv.height; cv.width = cv.height = S; gl.viewport(0, 0, S, S);
  for (let i = 0; i < 8; i++) {
    gl.uniform2f(U.uC, S / 2, S / 2); gl.uniform2f(U.uRes, S, S); gl.uniform2f(U.uM, 0, 0); gl.uniform1f(U.uR, S * .36); gl.uniform1f(U.uT, i < 4 ? .1 : 1);
    for (const u of ['uB', 'uP', 'uY', 'uV', 'uX']) gl.uniform1f(U[u], 0);
    gl.uniform1f(U.uS, [205, 340, 415, 560][i % 4]); gl.clear(gl.COLOR_BUFFER_BIT); gl.drawArrays(gl.TRIANGLES, 0, 3);
    const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = c.height = S; g.drawImage(cv, 0, 0);
    // ההילה דועכת לפני שולי התמונה
    g.globalCompositeOperation = 'destination-in'; const z = g.createRadialGradient(S / 2, S / 2, S * .365, S / 2, S / 2, S * .5);
    z.addColorStop(0, '#000'); z.addColorStop(.3, 'rgba(0,0,0,.45)'); z.addColorStop(1, 'transparent'); g.fillStyle = z; g.fillRect(0, 0, S, S); sprites.push(c);
  }
  cv.width = w; cv.height = h; gl.viewport(0, 0, w, h);
}
const STOP = [1, 2, 8, 24, 100];
let clean = true;
function crowd(y, now) {
  const s = spots.find((x) => x.pin === 'where'), k = (y - s.k0) / (s.k1 - s.k0 || 1), n = clamp(Math.floor(k * 4), 0, 3), l = clamp(k) * 4 - n;
  many.forEach((e, i) => e.classList.toggle('on', i === n && k > -.12));
  if (k <= .01 || k > 1.3 || !sprites.length) { if (!clean) { fx.clearRect(0, 0, W, H); clean = true; } return; }
  clean = false; fx.clearRect(0, 0, W, H);
  const N = Math.exp(mix(Math.log(STOP[n]), Math.log(STOP[n + 1]), step(.02, .62, l))), spin = calm.matches ? 0 : now / 26000;
  // השטח הפנוי מתחת לכותרת, וגודל הכדורים שממלא אותו
  const top = many[n].offsetTop + many[n].offsetHeight + H * .02, h0 = Math.max(H * .3, H * .97 - top), cy1 = top + h0 / 2, cy = mix(s.y, cy1, step(1, 6, N)), cx = s.x;
  const ay = h0 / 2, ax = Math.min(W * .46, 700, ay * 2.7), R = Math.min(s.r, W * .2, .74 * Math.sqrt(ax * ay / (N + 2.2))), G = 2.39996;
  const pair = 1 - step(2, 5, N);
  const at0 = (i) => {
    const d = Math.sqrt((i + .5) / N) * .95, a = i * G + spin + Math.PI, p = [Math.cos(a) * d * (ax - R), Math.sin(a) * d * (ay - R)];
    return i < 2 ? [mix(p[0], (i ? -1 : 1) * R * 1.3 * step(1, 2, N), pair), mix(p[1], 0, pair)] : p;   // שניים עומדים זה לצד זה
  };
  const all = [], heat1 = step(.88, .99, k), first = step(.012, .03, k), out = 1 - step(1, 1.2, k);
  for (let i = 0; i < Math.min(100, Math.ceil(N)); i++) {
    const g = i ? step(0, 1, N - i) : 1, p = at0(i), f = i ? at0(i >> 1) : p;
    all.push([i, mix(f[0], p[0], g), mix(f[1], p[1], g), R * mix(.25, 1, g) * (i < 2 ? 1 : .88 + (i * 37 % 10) * .02), g]);
  }
  // כדורים שנוגעים זה בזה נדחפים קלות הצידה
  for (let t = 0; t < 5; t++) for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
    const a = all[i], b = all[j], dx = b[1] - a[1], dy = b[2] - a[2], d = Math.hypot(dx, dy) || 1, need = (a[3] + b[3]) * 1.06;
    if (d < need) { const m = (need - d) / d * .5 * Math.min(a[4], b[4]) * .8 * (1 - pair); a[1] -= dx * m; a[2] -= dy * m; b[1] += dx * m; b[2] += dy * m; }
  }
  all.sort((a, b) => a[2] - b[2]);
  for (const [i, x, v, r, g] of all) {
    const bob = calm.matches ? 0 : Math.sin(now / 1100 + i * 1.7) * r * .05, z = r / .36, px = cx + x - z / 2, py = cy + v + bob - z / 2, fire = i % 2 === 0, al = Math.min(1, g * 1.6) * (i ? 1 : first) * out;
    fx.globalAlpha = al; fx.drawImage(sprites[(fire ? 4 : 0) + (i >> 1) % 4], px, py, z, z);
    if (!fire && heat1) { fx.globalAlpha = al * clamp(heat1 * 2.6 - i / 62); fx.drawImage(sprites[4 + (i >> 1) % 4], px, py, z, z); }
  }
  fx.globalAlpha = 1;
}

// ---------- תורכם: מספר סודי חדש בכל טעינה ואחרי כל בום ----------
let playT = .12, playTo = .12, burst = 0, secret = 0, typed = '', tries = [], done = false;
const mine = $('#mine'), warm = $('#how-hot'), pad = $('#pad'), tried = $('#tried'), panel = $('.play .copy'), won = $('#won'), askP = $('#ask'), say = $('#say'), boom2 = $('#boom2');
const ASK = askP.textContent, NEAR = [[2, 'רותח', .8, '#FF7A2E'], [7, 'חם', .66, '#FFA047'], [16, 'פושר', .5, '#E9D3B5'], [32, 'קר', .34, '#8FC1F5'], [100, 'קפוא', .06, '#5E9BE6']];
pad.innerHTML = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button type="button" data-k="${n}">${n}</button>`).join('') + '<button type="button" class="del" data-k="del">מחק</button><button type="button" data-k="0">0</button><button type="button" class="go" data-k="go">נחשו</button>';
function draw() { const p = secret; do secret = 1 + Math.floor(Math.random() * 100); while (secret === p); typed = ''; tries = []; done = false; playTo = .12; mine.textContent = '?'; warm.textContent = ''; tried.textContent = ''; askP.textContent = ASK; pad.hidden = false; won.hidden = true; }
function press(k) {
  if (done || burst) return;
  if (k === 'del') typed = typed.slice(0, -1);
  else if (k !== 'go') { const v = String(+(typed + k)); if (+v > 100) { warm.textContent = 'עד 100'; return; } typed = v === '0' ? '' : v; }
  if (k !== 'go') { mine.textContent = typed || '?'; warm.textContent = ''; return; }
  if (!typed) { warm.textContent = 'מקישים מספר'; say.textContent = 'קודם מקישים מספר בין 1 ל-100'; return; }
  const g = +typed, d = Math.abs(g - secret); typed = ''; mine.textContent = g;
  if (!d) {
    const n = tries.length + 1; done = true; playTo = 1; burst = calm.matches ? 0 : .001; panel.classList.toggle('off', !calm.matches); warm.textContent = 'בום!'; say.textContent = `בום! ${g} הוא המספר הסודי`;
    askP.textContent = `${n === 1 ? 'בניחוש ראשון!' : `תוך ${n} ניחושים.`} עכשיו תארו לכם את זה עם כולם.`; tried.textContent = ''; pad.hidden = true; won.hidden = false; return wake();
  }
  const b = NEAR.find((x) => d <= x[0]); playTo = b[2]; warm.textContent = b[1]; say.textContent = `${g}, ${b[1]}`; tries = [[g, b[3]], ...tries.filter((x) => x[0] !== g)]; tried.innerHTML = tries.slice(0, 6).map(([v, c]) => `<span style="color:${c}">${v}</span>`).join(''); wake();
}
pad.addEventListener('click', (e) => { const k = e.target.closest('button')?.dataset.k; if (k) press(k); });
$('#again').addEventListener('click', () => { draw(); pad.querySelector('button').focus({ preventScroll: true }); wake(); });
addEventListener('keydown', (e) => {
  const b = play.getBoundingClientRect(); if (b.top > H * .4 || b.bottom < H * .6 || e.ctrlKey || e.metaKey || e.altKey) return;
  if (/^\d$/.test(e.key)) press(e.key); else if (e.key === 'Backspace') press('del'); else if (e.key === 'Enter' && typed && !e.target.closest('a,.del')) { e.preventDefault(); press('go'); }
});
draw();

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
  playT = calm.matches ? playTo : mix(playT, playTo, 1 - Math.exp(-dt * 3.2)); if (burst) { burst += dt; if (burst > 1.6) panel.classList.remove('off'); if (burst > 2.4) burst = 0; }
  const y = scrollY, to = pose(y), e = calm.matches ? 1 : 1 - Math.exp(-dt * 16);
  if (!cur || (to.leg ?? cur.leg) !== cur.leg) cur = { ...to };   // החלפת כדור בסיום: בלי תעופה ביניהם
  pace(dt);
  for (const k of ['x', 'y', 'r', 't', 'b', 'v', 's']) cur[k] = mix(cur[k], to[k], e);
  sx = mix(sx, mx, 1 - Math.exp(-dt * 4)); sy = mix(sy, my, 1 - Math.exp(-dt * 4));
  if (U) {
    gl.uniform2f(U.uC, cur.x * D, cur.y * D); gl.uniform2f(U.uRes, cv.width, cv.height); gl.uniform2f(U.uM, sx, sy);
    gl.uniform1f(U.uR, cur.r * D); gl.uniform1f(U.uT, cur.t); gl.uniform1f(U.uB, cur.b); gl.uniform1f(U.uV, cur.v || 0); gl.uniform1f(U.uX, cur.s || 0);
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
  const b2 = burst ? bang : 0; boom2.style.opacity = b2; boom2.style.transform = `scale(${mix(.94, 1, b2)})`; // מה שכתוב על הכדור נראה רק כשהכדור במקום
  const settle = (s) => { const b = s.getBoundingClientRect(); return 1 - step(.04, .3, Math.max(b.top, H - b.bottom) / H); }, inPlay = settle(play);
  mine.parentElement.style.opacity = inPlay * (burst ? 1 - step(0, .3, burst) + step(2, 2.4, burst) : 1); const inKinds = settle(kinds); $('.kinds .orb').style.opacity = inKinds; steps[0].parentElement.style.opacity = wide ? '' : inKinds;
  { const s = spots.find((x) => x.pin === 'kinds'); if (y < s.k0 || y > s.k1) turn(clamp((y - s.k0) / (s.k1 - s.k0 || 1))); } if (!burst) panel.style.opacity = wide ? '' : inPlay; else panel.style.opacity = '';
  // המילה שליד הכדור, רק בשתי התחנות שלפני הניחושים
  const showRead = wide ? step(H * .55, H * .9, y) * (1 - step(hot0 - H * .6, hot0 - H * .3, y)) : 0;
  read.style.opacity = showRead;
  if (showRead) { read.textContent = name(Math.round(cur.t * 100)); read.style.transform = `translate(${cur.x}px,${cur.y + cur.r + 26}px) translateX(-50%)`; }
  // הטקסטים נכנסים עם הגלילה, והניחושים נמשכים אל הכדור
  const off = (s) => { const b = s.getBoundingClientRect(); return (b.top + b.height / 2 - H / 2) / H; };
  if (!calm.matches) {
    scenes.forEach((s) => { const d = off(s), c = s.firstElementChild; c.style.opacity = clamp(1.3 - Math.abs(d) * 1.5); c.style.transform = `translateY(${d * 70}px)`; });
    const k = .5 - off(scenes[1]) * .8;
    hits.forEach((u, i) => {
      const l = clamp((k - .16 - i * .075) / .4), e = l * l * (3 - 2 * l), g = i * 2.4 + 1.1 + e * .7, r = mix(cur.r * (wide ? 1.6 : 1.4), cur.r * (.72 - i * .08), e);
      u.style.transform = `translate(${Math.cos(g) * r}px,${Math.sin(g) * r}px) scale(${mix(1.25, .8, e)})`; u.style.opacity = step(0, .25, l) * (1 - step(.72, 1, l)); u.style.color = ['#8FC1F5', '#A9CDF2', '#E9D3B5', '#FFB56B', '#FF8A3D'][i];
    });
  }
  crowd(y, now);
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
window.__ember = { sprites, secret: () => secret, spots: () => spots, heat: () => [hot0, hot1] };
}
