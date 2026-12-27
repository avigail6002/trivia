// גולות זכוכית: כל גולה היא ריבוע אחד שהשיידר מצייר עליו כדור זכוכית אמיתי (שבירה, השתקפות של אור סטודיו, ורצועות צבע בפנים).
// Marbles.draw(list) – list של { x, y, r, t (0 קרח, 1 אש), a (שקיפות), q (סיבוב), top (0 עומדת על רצפה, 1 מבט מלמעלה), lift, crack }
const Marbles = (() => {
  const cv = document.getElementById('gl');
  const gl = cv.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: 'high-performance' });
  let W = 1, H = 1, D = 1, quality = 1;
  const FLOATS = 12, MAX = 104, data = new Float32Array(FLOATS * MAX);

  const VS = (pad) => `#version 300 es
layout(location=0) in vec2 a; layout(location=1) in vec4 iC; layout(location=2) in vec4 iQ; layout(location=3) in vec4 iS;
uniform vec2 uRes; uniform float uD; out vec2 p; flat out vec4 C, Q, S;
void main(){ C=iC; Q=iQ; S=iS; p=a*${pad}; vec2 c=(iC.xy+p*iC.z)*uD/uRes; gl_Position=vec4(c.x*2.-1.,1.-c.y*2.,0.,1.); }`;

  // הצל: נגיעה כהה מתחת לגולה, וכתם אור צבעוני שהזכוכית מרכזת
  const SHADOW = `#version 300 es
precision highp float; in vec2 p; flat in vec4 C, Q, S; out vec4 o;
void main(){
 float top=S.y, h=S.z, t=C.w;
 vec2 f=(p-vec2(.06,1.0+h*.2))/vec2(1.,.2), u=(p-vec2(.10+h*.1,.26+h*.5))/vec2(1.);
 float df=dot(f,f), du=dot(u,u);
 float soft=mix(exp(-df*.55)*.26+exp(-df*3.2)*.42, exp(-pow(du,1.6)*.62)*.34, top);
 vec2 g=mix((p-vec2(.16,1.03+h*.2))/vec2(.62,.1),(p-vec2(.34,.86+h*.4))/vec2(.42,.3),top);
 float ca=exp(-dot(g,g)*1.5)*mix(.75,.5,top);
 float k=1./(1.+h*1.6);
 vec3 sh=mix(vec3(.10,.17,.28),vec3(.27,.13,.06),t), cc=mix(vec3(.72,.91,1.),vec3(1.,.72,.30),t);
 float as=soft*k, ac=ca*k*.9; vec3 col=sh*as; col=mix(col,cc,ac*.8); float al=max(as,ac*.8);
 al*=smoothstep(2.35,1.6,length(p*vec2(1.,.85)));
 o=vec4(col*(al/max(max(as,ac*.8),1e-4)),al)*S.x; }`;

  const GLASS = `#version 300 es
precision highp float; in vec2 p; flat in vec4 C, Q, S; uniform float uD; uniform vec2 uM; uniform vec3 uRoom; out vec4 o;
vec3 rot(vec4 q, vec3 v){ return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v); }
float h31(vec3 p){ p=fract(p*.3183099+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float ns(vec3 x){ vec3 i=floor(x),f=fract(x); f=f*f*(3.-2.*f);
 return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),
  mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z); }
float box(vec3 d, vec3 c, vec3 u, vec3 v, vec2 s, float e){ float z=dot(d,c); if(z<.05) return 0.; vec2 q=abs(vec2(dot(d,u),dot(d,v))/z)-s; return smoothstep(e,-e,max(q.x,q.y)); }
// הסטודיו: תקרה בהירה, רצפה בצבע החדר, קו אופק ודגלים כהים בצדדים שנותנים לזכוכית קו מתאר
vec3 room(vec3 d){
 vec3 c=mix(uRoom*.90,vec3(1.),smoothstep(-.1,.85,d.y));
 c=mix(c,uRoom*.97,smoothstep(.0,-.55,d.y));
 c*=1.-.30*exp(-pow((d.y+.04)/.17,2.));
 c*=1.-.34*smoothstep(.45,1.,abs(d.x));
 return c; }
float lights(vec3 d){
 vec3 c=normalize(vec3(-.52+uM.x*.16,.70-uM.y*.12,.50)), u=normalize(cross(vec3(0,1,0),c)), v=cross(c,u);
 float k=box(d,c,u,v,vec2(.40,.30),.035); vec2 w=vec2(dot(d,u),dot(d,v))/max(dot(d,c),.05);
 k*=1.-.75*smoothstep(.022,.012,abs(w.x))-.0; k*=1.-.75*smoothstep(.022,.012,abs(w.y));
 vec3 c2=normalize(vec3(.86,.18,.36)), u2=normalize(cross(vec3(0,1,0),c2)), v2=cross(c2,u2);
 return k*1.0+box(d,c2,u2,v2,vec2(.07,.85),.05)*.55; }
void main(){
 float r=length(p), aa=1.2/(C.z*uD); if(r>1.+aa) discard;
 vec2 pp=p*min(1.,.9995/max(r,1e-4)); vec3 n=vec3(pp.x,-pp.y,sqrt(max(1.-dot(pp,pp),0.)));
 float T=C.w, px=C.z*uD; vec4 iq=vec4(-Q.xyz,Q.w);
 vec3 rd=vec3(0,0,-1), R=reflect(rd,n); float fr=.04+.96*pow(1.-n.z,4.5);
 vec3 rf=refract(rd,n,1./1.46); float L=-2.*dot(n,rf); vec3 e=n+rf*L; vec3 ou=refract(rf,-e,1.46); if(dot(ou,ou)<.1) ou=reflect(rf,-e);
 // מה שרואים דרך הזכוכית, הפוך כמו בעדשה
 vec3 back=room(normalize(vec3(ou.x,ou.y,abs(ou.z)*.4)))+lights(vec3(ou.x,ou.y,-ou.z))*.35;
 vec3 ab=mix(vec3(.34,.115,.045),vec3(.015,.26,.95),smoothstep(.25,.85,T));
 back*=exp(-ab*L*.62);
 // הרצועות: שלושה עלים מפותלים, כמו בגולה של ילדים. החום יוצא מהמרכז
 int N=px>60.?30:(px>22.?16:9); vec3 acc=vec3(0); float tr=1.; vec3 q0=rot(iq,n), dq=rot(iq,rf)*L/float(N);
 float j=h31(vec3(gl_FragCoord.xy,1.)); float dn=30./float(N);
 for(int i=0;i<N;i++){
  vec3 q=q0+dq*(float(i)+j); float rho=length(q.xy);
  float an=atan(q.y,q.x)+q.z*2.1+.5*sin(q.z*2.6);
  float sw=ns(q*3.1);
  float vane=abs(sin(an*1.5+.3))*rho+ (sw-.5)*.10;
  float env=smoothstep(.84,.62,length(q*vec3(1.,1.,.92)));
  float d=smoothstep(.115,.02,vane)*env;
  float w2=smoothstep(.07,.01,abs(vane-.17))*env*.55;
  float ht=smoothstep(-.12,.16,T*1.32-.16-rho*.62-(sw-.5)*.42);
  float grad=smoothstep(.05,.8,rho);
  vec3 cold=mix(vec3(.96,.99,1.),vec3(.13,.47,.80),grad), hot=mix(vec3(1.,.86,.42),vec3(.98,.33,.03),grad);
  vec3 cold2=vec3(.52,.80,.95), hot2=vec3(1.,.60,.10);
  float lit=.72+.34*smoothstep(-.7,.8,rot(Q,q).y);
  vec3 c=mix(cold,hot,ht)*lit+vec3(1.,.42,.08)*ht*.22;
  float al=1.-pow(1.-d*.36,dn); acc+=tr*al*c; tr*=1.-al;
  al=1.-pow(1.-w2*.26,dn); acc+=tr*al*mix(cold2,hot2,ht)*lit; tr*=1.-al;
  if(tr<.03) break; }
 vec3 col=acc+back*tr;
 // ליבה זוהרת כשהגולה לוהטת
 float core=exp(-dot(pp-vec2(.02,.03),pp-vec2(.02,.03))*2.6)*smoothstep(.45,1.,T); col+=vec3(1.,.50,.12)*core*.30;
 // כפור וסדקים
 vec3 sq=rot(iq,n); float cold=1.-smoothstep(.12,.55,T);
 if(px>14. && cold>0.){
  float f1=ns(sq*5.)*.6+ns(sq*13.)*.4; float rim=smoothstep(.35,1.,r);
  float fs=smoothstep(.52,.80,f1+rim*.16)*(.20+.34*rim)*cold; col=mix(col,vec3(.93,.97,1.),fs);
  float cr=S.w; if(cr>0.){ float wb=(ns(sq*4.)-.5)*.10, ln=0., dk=0.;
   for(int i=0;i<9;i++){ float f=float(i); vec3 a=normalize(vec3(h31(vec3(f,1.,2.)),h31(vec3(f,5.,3.)),h31(vec3(f,9.,7.)))-.5), b=normalize(cross(a,vec3(.3,.8,.5)));
    float d=abs(dot(sq,a)-(h31(vec3(f,3.,8.))-.5)*1.1+wb), half1=smoothstep(-.02,.05,dot(sq,b)-(h31(vec3(f,2.,6.))-.6)*.9);
    float on=smoothstep(f/9.,f/9.+.25,cr*1.35)*half1;
    ln=max(ln,smoothstep(.013,.002,d)*on); dk=max(dk,smoothstep(.10,.0,d)*on*.30); }
   col=mix(col,vec3(.90,.96,1.),(dk+ln*.85)*cold); } }
 // קצה הזכוכית, השתקפות וברק
 col*=1.-.42*smoothstep(.80,1.,r)*(.55+.45*smoothstep(-.4,.9,-n.y+.2))*mix(1.,.62,T);
 vec3 refl=room(R)*mix(vec3(.93,.97,1.),vec3(1.,.93,.84),T);
 col=mix(col,refl,fr*.62); col+=lights(R)*(.80+fr*.5);
 // אור שמתרכז בתחתית
 col+=mix(vec3(.55,.80,.95),vec3(1.,.62,.18),T)*smoothstep(.55,1.,dot(normalize(vec3(.35,-.78,.42)),n))*.34;
 float al=(1.-smoothstep(1.-aa,1.+aa,r))*S.x; o=vec4(clamp(col,0.,1.)*al,al); }`;

  let progS, progG, vao, buf;
  const quat = [0, 0, 0, 1];
  function prog(vs, fs) {
    const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(x)); return x; };
    const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
    return { p, u: Object.fromEntries(['uRes', 'uD', 'uM', 'uRoom'].map((n) => [n, gl.getUniformLocation(p, n)])) };
  }
  function build() {
    progS = prog(VS('2.4'), SHADOW); progG = prog(VS('1.06'), GLASS);
    vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
    for (let i = 0; i < 3; i++) { gl.enableVertexAttribArray(i + 1); gl.vertexAttribPointer(i + 1, 4, gl.FLOAT, false, FLOATS * 4, i * 16); gl.vertexAttribDivisor(i + 1, 1); }
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }
  const c2 = gl ? null : cv.getContext('2d');   // בלי WebGL: כדורים פשוטים עם מעבר צבע
  let ok = false;
  if (gl) {
    build(); ok = true;
    cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); ok = false; });
    cv.addEventListener('webglcontextrestored', () => { build(); ok = true; resize(); window.dispatchEvent(new Event('resize')); });
  }
  function resize() {
    W = cv.clientWidth; H = cv.clientHeight; D = Math.min(window.devicePixelRatio || 1, 2, 2600 / Math.max(W, H)) * quality;
    cv.width = Math.round(W * D); cv.height = Math.round(H * D); if (gl) gl.viewport(0, 0, cv.width, cv.height);
  }
  function flat(list) {
    c2.setTransform(D, 0, 0, D, 0, 0); c2.clearRect(0, 0, W, H);
    for (const b of list) {
      if (b.r < 0.5 || b.a <= 0) continue;
      c2.globalAlpha = b.a; const g = c2.createRadialGradient(b.x - b.r * 0.35, b.y - b.r * 0.4, b.r * 0.05, b.x, b.y, b.r);
      (b.t > 0.5 ? ['#FFF1CF', '#FFB03A', '#E0560A'] : ['#FFFFFF', '#A9DBF5', '#3E93C9']).forEach((c, i) => g.addColorStop([0, 0.45, 1][i], c));
      c2.fillStyle = g; c2.beginPath(); c2.arc(b.x, b.y, b.r, 0, 7); c2.fill();
    }
  }
  function draw(list, room, mouse) {
    if (c2) return flat(list);
    if (!ok) return undefined;
    let n = 0;
    for (const b of list) {
      if (n >= MAX || b.r < 0.6 || b.a <= 0.003 || b.x < -b.r * 2.4 || b.x > W + b.r * 2.4 || b.y < -b.r * 2.4 || b.y > H + b.r * 2.4) continue;
      const q = b.q || quat; data.set([b.x, b.y, b.r, b.t, q[0], q[1], q[2], q[3], b.a, b.top, b.lift, b.crack], n++ * FLOATS);
    }
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); if (!n) return undefined;
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, data.subarray(0, n * FLOATS));
    for (const g of [progS, progG]) {
      gl.useProgram(g.p); gl.uniform2f(g.u.uRes, cv.width, cv.height); gl.uniform1f(g.u.uD, D);
      if (g.u.uM) gl.uniform2f(g.u.uM, mouse[0], mouse[1]);
      if (g.u.uRoom) gl.uniform3f(g.u.uRoom, room[0], room[1], room[2]);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
    }
    return undefined;
  }
  // מכשיר חלש: פחות פיקסלים, אותה תמונה
  const slower = () => { if (quality > 0.55) { quality *= 0.8; resize(); return true; } return false; };
  return { draw, resize, slower };
})();
