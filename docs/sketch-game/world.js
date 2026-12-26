{
// הכדורים החיים: אותו ציור כמו בדף הבית (docs/sketch-ember). חום 0 = קרח, 1 = אש. הכול בקואורדינטות של הבמה (1600×900).
const NOISE = `precision highp float;
float h(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float n(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
 return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),
  mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z);}
`;
const ORB = NOISE + `uniform vec2 uC,uRes;uniform float uR,uT,uS,uB,uL,uA,uG,uN,uI;
float fbm(vec3 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*n(p);p=p*2.03+7.1;a*=.5;}return s;}
float ridge(vec3 p){float a=.5,s=0.;for(int i=0;i<4;i++){float v=1.-abs(2.*n(p)-1.);s+=a*v*v*v;p=p*2.1+3.7;a*=.5;}return s;}
vec3 fire(float x){return vec3(1.,.93,.78)*smoothstep(.82,1.25,x)+vec3(1.,.33,.045)*smoothstep(.22,.9,x)+vec3(.42,.035,.008)*smoothstep(0.,.45,x);}
void main(){
 vec2 px=vec2(gl_FragCoord.x,uRes.y-gl_FragCoord.y),p=(px-uC)/uR;p.y=-p.y;float r=length(p);
 vec3 tint=mix(vec3(.25,.52,.86),vec3(1.,.36,.07),smoothstep(.3,.72,uT));
 float d=max(r-1.,0.)*uR/uG;
 float g=exp(-d*5.5)*mix(.2,.62,uT)+exp(-d*1.9)*mix(.09,.27,uT);
 vec3 col=tint*g*uL*smoothstep(1.6,.5,d);float aa=1.4/uR;
 if(r<1.+aa){
  float z=sqrt(max(1.-r*r,0.));vec3 nn=vec3(p,z);
  float c=cos(uS*.05+uI),s0=sin(uS*.05+uI);mat3 R=mat3(c,0,s0,0,1,0,-s0,0,c);
  vec3 q=R*nn*uN+uI*3.1;float fr=pow(1.-z,3.);float big=fbm(q*1.7);
  vec3 in1=R*normalize(vec3(p*.72,z*.9+.25))*(.55+.45*z)*uN+uI;
  float v1=ridge(in1*1.9+2.),v2=ridge(q*3.1+9.),frost=smoothstep(.42,.78,fbm(q*3.4+4.));
  vec3 L=normalize(vec3(-.45,.75,.55));float df=max(dot(nn,L),0.);
  vec3 ice=mix(vec3(.012,.035,.085),vec3(.1,.27,.47),df*.75+.12);
  ice+=vec3(.42,.68,.92)*pow(v1,2.2)*(.5+df)*.95+vec3(.6,.8,.96)*pow(v2,4.)*(.2+df)*.8;
  ice=mix(ice,vec3(.62,.76,.88)*(.16+df*.95),frost*.34);
  ice+=vec3(.5,.76,1.)*fr*(.3+.85*smoothstep(-.5,.9,p.y));
  vec3 H=reflect(vec3(0,0,-1),nn);
  ice+=pow(max(dot(H,L),0.),50.)*.7*(1.-smoothstep(.4,.8,uT));
  float cr=length(p+vec2(v1-.4,v2-.3)*.3),core=exp(-cr*cr*mix(16.,2.1,uT))*smoothstep(.1,.6,uT);
  ice+=(vec3(1.,.4,.08)*1.35+vec3(1.,.75,.4)*core*.6)*core+vec3(1.,.38,.08)*pow(v1,2.)*smoothstep(.3,.66,uT)*1.1;
  vec3 f=q*2.3;f+=.75*vec3(fbm(f+uS*.07),fbm(f+5.2-uS*.05),fbm(f+9.7));
  float a=fbm(f+vec3(0,-uS*.09,0)),vein=ridge(q*2.6+a*1.3+uS*.02);
  vec3 hot=fire(a*1.15+vein*.72-.36+(uT-.6)*.62+uB*.3)*1.08+vec3(1.,.42,.1)*fr*.95;
  float front=uT*1.75-.62-big*.62,m=smoothstep(-.03,.09,front);
  float edge=exp(-front*front*260.)*smoothstep(.35,.6,uT)*(1.-smoothstep(.93,1.,uT));
  vec3 s=(mix(ice,hot,m)+vec3(1.,.66,.28)*edge*.9)*uL;
  col=mix(col,s,1.-smoothstep(1.-aa,1.+aa,r));
 }else if(uT>.6&&uR>60.){
  float an=fbm(vec3(p/r*2.6*uN,uS*.16-r*1.1));
  col+=vec3(1.,.42,.1)*exp(-d*mix(17.,6.5,an))*smoothstep(.6,1.,uT)*an*.95*uL;
 }
 col=1.-exp(-col*1.32);col=mix(col,vec3(1.,.47,.05)+col*.1,uB*.74);
 col+=(h(vec3(px,uS))-.5)/190.;
 float al=clamp(max(col.r,max(col.g,col.b))*1.05,0.,1.);
 if(r<1.)al=max(al,1.-smoothstep(1.-aa,1.,r));
 gl_FragColor=vec4(min(max(col,0.),vec3(al)),al)*uA;
}`;
// האוויר סביב: ערפל קר שזז לאט, וגיצים שעולים רק כשחם. בלי נקודות לבנות, כדי שלא ייראה כמו כוכבים
const AIR = NOISE + `uniform vec2 uRes;uniform float uT,uS;
float fb(vec3 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*n(p);p=p*2.03+7.1;a*=.5;}return s;}
float spark(vec2 u,float sc,float sp,float sd){u*=sc;u.y+=uS*sp;u.x+=sin(uS*.5+u.y*1.3+sd)*.25;
 vec2 i=floor(u),f=fract(u)-.5;float a=h(vec3(i,sd)),b=h(vec3(i,sd+3.7));vec2 o=(vec2(a,b)-.5)*.6;
 return smoothstep(.034,.004,length((f-o)*vec2(1.,.42)))*step(.8,b)*(.4+.6*sin(uS*(2.+a*3.)+b*40.));}
void main(){vec2 v=vec2(gl_FragCoord.x,uRes.y-gl_FragCoord.y)/uRes.y;
 float m=fb(vec3(v.x*1.5+uS*.018,v.y*2.6-uS*.01,uS*.035));m=smoothstep(.38,.8,m);
 vec3 k=vec3(.1,.2,.32)*m*(1.-uT*.8)*(.35+.65*v.y)+vec3(.2,.055,.015)*m*uT;
 k+=vec3(1.,.46,.12)*max(0.,spark(v,8.,.55,2.)+spark(v+.21,13.,.8,8.)*.7)*uT;
 gl_FragColor=vec4(k,max(k.r,max(k.g,k.b)));}`;
const cv = document.querySelector('#gl'), gl = cv.getContext('webgl', { alpha: true, antialias: false, powerPreference: 'high-performance' });
let orbP, airP;
function program(frag, names) {
  const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
  const p = gl.createProgram(); gl.bindAttribLocation(p, 0, 'a');
  gl.attachShader(p, sh(gl.VERTEX_SHADER, 'attribute vec2 a;uniform vec4 uQ;void main(){gl_Position=vec4(uQ.xy+a*uQ.zw,0.,1.);}'));
  gl.attachShader(p, sh(gl.FRAGMENT_SHADER, frag)); gl.linkProgram(p);
  return { p, u: Object.fromEntries(['uQ', ...names].map((k) => [k, gl.getUniformLocation(p, k)])) };
}
const ORBU = ['uC', 'uRes', 'uR', 'uT', 'uS', 'uB', 'uL', 'uA', 'uG', 'uN', 'uI'];
function build() {
  orbP = program(ORB, ORBU); airP = program(AIR, ['uRes', 'uT', 'uS']);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
}
if (gl) { build(); cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); orbP = null; }); cv.addEventListener('webglcontextrestored', build); }
let D = 1, K = 1, ox = 0, oy = 0;
window.World = {
  size(w, h, d, x, y, k) { D = d; K = k; ox = x; oy = y; cv.width = Math.round(w * d); cv.height = Math.round(h * d); gl?.viewport(0, 0, cv.width, cv.height); },
  draw(orbs, warm, t) {
    if (!orbP) return; gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(airP.p); gl.uniform4f(airP.u.uQ, 0, 0, 1, 1); gl.uniform2f(airP.u.uRes, cv.width, cv.height); gl.uniform1f(airP.u.uT, warm); gl.uniform1f(airP.u.uS, t); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.useProgram(orbP.p); const u = orbP.u;
    for (const o of orbs) {
      if (o.a < .01 || o.r < .5) continue;
      const R = o.r * K * D, x = (o.x * K + ox) * D, y = (o.y * K + oy) * D, G = (o.g || o.r) * K * D, e = R + G * 1.6 + 2;
      if (x + e < 0 || y + e < 0 || x - e > cv.width || y - e > cv.height) continue;
      gl.uniform4f(u.uQ, x / cv.width * 2 - 1, 1 - y / cv.height * 2, e / cv.width * 2, e / cv.height * 2); gl.uniform2f(u.uC, x, y); gl.uniform2f(u.uRes, cv.width, cv.height);
      for (const [k, v] of [['uR', R], ['uT', o.t], ['uS', t], ['uB', o.b || 0], ['uL', o.l], ['uA', o.a], ['uG', G], ['uN', o.n || 1], ['uI', o.i]]) gl.uniform1f(u[k], v);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
  },
};
}
