'use strict';
{
/* הציור: חדר חשוך עם רצפת קרח שמחזירה אור, ארבעה כוכבים כבויים, ופיצוץ אחד. הכול בנקודות של הבמה */
const NOISE = `#version 300 es
precision highp float;
float h1(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
vec3 h3(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.xxy+p.yxx)*p.zyx);}
float n(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
 return mix(mix(mix(h1(i),h1(i+vec3(1,0,0)),f.x),mix(h1(i+vec3(0,1,0)),h1(i+vec3(1,1,0)),f.x),f.y),
  mix(mix(h1(i+vec3(0,0,1)),h1(i+vec3(1,0,1)),f.x),mix(h1(i+vec3(0,1,1)),h1(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm(vec3 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*n(p);p=p*2.03+7.1;a*=.5;}return s;}
float fb3(vec3 p){float a=.5,s=0.;for(int i=0;i<3;i++){s+=a*n(p);p=p*2.03+7.1;a*=.5;}return s;}
float ridge(vec3 p){float a=.5,s=0.;for(int i=0;i<4;i++){float v=1.-abs(2.*n(p)-1.);s+=a*v*v*v;p=p*2.1+3.7;a*=.5;}return s;}
vec3 fire(float x){return vec3(1.,.93,.78)*smoothstep(.82,1.25,x)+vec3(1.,.33,.045)*smoothstep(.22,.9,x)+vec3(.42,.035,.008)*smoothstep(0.,.45,x);}
uniform vec4 uV;            // מפיקסלים לבמה: היסט, מידה, גובה הקנבס
vec2 at(){return (vec2(gl_FragCoord.x,uV.w-gl_FragCoord.y)-uV.xy)/uV.z;}
out vec4 O;
`;
const ROOM = NOISE + `uniform vec4 uP[4];uniform vec3 uK[4];uniform vec2 uWH;uniform float uS,uWarm,uDim,uFl;
void main(){vec2 v=at();float hz=uFl-70.,y=v.y/uWH.y;
 float fog=fb3(vec3(v.x*.0022+uS*.02,v.y*.0036-uS*.012,uS*.04));fog=fog*fog*2.2;
 vec3 c=mix(vec3(.017,.016,.020),vec3(.024,.042,.064),smoothstep(.15,.85,y))*(.6+1.*fog);
 c+=vec3(.55,.15,.03)*exp(-y*7.)*(.09+.26*uWarm)*(.5+1.1*fog);           // החום ממתין למעלה
 c+=vec3(.10,.19,.29)*smoothstep(.55,1.,y)*fog*.30*(1.-.6*uWarm);         // קור על הרצפה
 float fl=smoothstep(hz-8.,hz+34.,v.y),dep=max(v.y-hz,0.);
 for(int i=0;i<4;i++){vec4 p=uP[i];float d=length(v-p.xy)/p.z;c+=uK[i]*p.w*(exp(-d*.85)*.34*(.4+1.3*fog));}
 if(fl>0.){
  float per=1.+dep*.012;vec2 u=vec2((v.x-uWH.x*.5)/per,dep/per);
  float rg=fb3(vec3(u.x*.02,dep*.06/per,3.)),gr=n(vec3(u.x*.16,dep*.35/per,9.));
  vec3 f=vec3(.017,.029,.043)*(1.+.9*rg)+vec3(.03,.05,.07)*smoothstep(.35,.8,rg)*.4;
  for(int i=0;i<4;i++){vec4 p=uP[i];float my=2.*uFl-p.y+p.z*.2;             // הכוכב במראה של הקרח, מטושטש בחספוס
   vec2 q=(v-vec2(p.x,my))/p.z;q.x+=(rg-.45)*.75+(gr-.5)*.16;q.y*=.62;float d=length(q);
   f+=uK[i]*p.w*(exp(-d*d*1.0)*.85+exp(-d*.95)*.40)*(.5+.7*rg+.35*gr);
   vec2 s=(v-vec2(p.x,uFl+4.))/vec2(p.z*1.2,p.z*.22);float near=1.-smoothstep(p.z*.8,p.z*3.4,uFl-p.y);
   f*=1.-.75*near*exp(-dot(s,s)*1.3)*(1.-min(p.w,1.));}
  c=mix(c,f,fl);}
 vec2 q=(v/uWH-.5);c*=1.-dot(q,q)*.75;c*=uDim;
 c=1.-exp(-c*1.5);c+=(h1(vec3(v,uS))-.5)/160.;O=vec4(c,1.);}`;
// כוכב כבוי: קרום שהתקרר בלוחות, גחלים בסדקים, כפור כשקר. כשהוא נדלק הקרום נעלם ונשארת אש חיה
const STAR = NOISE + `uniform vec2 uC;uniform float uR,uT,uS,uB,uA,uG,uI,uX;uniform vec4 uQL;uniform vec3 uQK;
vec3 rot(vec3 v,float a){float c=cos(a),s=sin(a);return vec3(c*v.x+s*v.z,v.y,-s*v.x+c*v.z);}
// הלוחות: מרחק מהסדק (x), מספר ללוח (y)
vec2 plates(vec3 x){x+=(vec3(n(x*1.7),n(x*1.7+5.),n(x*1.7+11.))-.5)*.75;vec3 i=floor(x),f=fract(x);float a=9.,b=9.;vec3 id;
 for(int k=-1;k<=1;k++)for(int j=-1;j<=1;j++)for(int l=-1;l<=1;l++){vec3 g=vec3(l,j,k);vec3 r=g+h3(i+g)-f;float d=dot(r,r);if(d<a){b=a;a=d;id=i+g;}else if(d<b)b=d;}
 return vec2(sqrt(b)-sqrt(a),h1(id));}
float hgt(vec3 q,float e){return smoothstep(.0,.22,e)*.10+fbm(q*4.2)*.17+n(q*17.)*.022;}
void main(){vec2 p=(at()-uC)/uR;p.y=-p.y;float r=length(p),px=1.4/(uR*uV.z);
 float d=max(r-1.,0.)*uR/uG,heat=smoothstep(.25,1.,uT);
 vec3 gl=mix(vec3(.9,.16,.03),vec3(1.,.42,.1),heat);
 vec3 col=gl*(exp(-d*4.6)*.55+exp(-d*1.7)*.22)*(heat*heat*.75+uB*1.1)*smoothstep(2.1,.7,d);
 float al=0.;
 if(r<1.+px){
  float z=sqrt(max(1.-r*r,0.));vec3 nn=vec3(p,z);float sp=uS*.045+uI*2.;
  vec3 q=rot(nn,sp)*1.0+uI*3.17;vec2 pl=plates(q*2.35);float e=pl.x;
  float h0=hgt(q,e),ee=.02;vec3 tx=normalize(cross(vec3(0,1,.01),nn)),ty=cross(nn,tx);
  vec3 qa=rot(normalize(nn+tx*ee),sp)+uI*3.17,qb=rot(normalize(nn+ty*ee),sp)+uI*3.17;
  float ha=hgt(qa,plates(qa*2.35).x),hb=hgt(qb,plates(qb*2.35).x);
  vec3 nb=normalize(nn-(tx*(ha-h0)+ty*(hb-h0))/ee*.62);
  vec3 L=normalize(vec3(-.42,.78,.5));float df=max(dot(nb,L),0.),up=smoothstep(-.1,.9,nb.y);
  float rough=fbm(q*7.),ao=smoothstep(-.02,.2,e)*.75+.25;
  vec3 rock=mix(vec3(.050,.046,.046),vec3(.155,.138,.128),rough*rough*1.7)*(.75+.5*pl.y);
  vec3 s=rock*(df*1.55+.16)*ao;
  s+=rock*vec3(.35,.55,.85)*pow(1.-z,2.5)*1.5*smoothstep(-.6,.8,p.y);        // אור קר מהצד
  s+=vec3(.5,.55,.6)*pow(max(dot(reflect(vec3(0,0,-1),nb),L),0.),22.)*.16;
  // אור של כוכב אחר שבוער
  vec3 T=normalize(vec3(uQL.xy,.35));s+=rock*uQK*max(dot(nb,T),0.)*uQL.z*7.;
  // כפור
  float cold=1.-smoothstep(.10,.46,uT),fz=smoothstep(.52-.34*cold,.86-.34*cold,rough*.62+up*.66+n(q*2.2)*.22+.06);
  vec3 ice=mix(vec3(.30,.50,.74),vec3(.80,.90,.97),df)*(.17+df*1.25+.26*pow(1.-z,2.))+vec3(.75,.9,1.)*step(.94,n(q*70.))*df*1.1;
  s=mix(s,ice,fz*cold*(.35+.65*ao));
  // גחלים: קודם סדק אחד, אחר כך כולם
  float wake=fb3(q*1.5+3.),br=.86+.14*sin(uS*1.6+uI*9.+wake*9.);
  float on=smoothstep(.72-uT*.74,.86-uT*.62,wake+.10),w=mix(.030,.17,uT*uT);
  float seam=exp(-e*e/(w*w)),halo=exp(-e/(w*2.6));
  s*=1.-.6*seam*on;
  float ht=mix(.42,1.12,smoothstep(.1,.95,uT))*(.8+.35*n(q*8.+uS*.12));
  s+=fire(ht*(.55+.6*seam))*seam*on*br*(.55+1.6*heat)+vec3(1.,.17,.03)*halo*on*br*(.10+.62*heat);
  s+=vec3(.75,.08,.015)*smoothstep(.62,1.,uT)*(.12+.42*(1.-rough))*br;        // הלוחות עצמם מתחילים להאדים
  s+=vec3(1.,.2,.03)*.05*exp(-e*3.)*(1.-cold);
  // מתח לפני הפיצוץ: הסדקים מלבינים
  s+=vec3(1.,.72,.36)*uX*(seam*2.6+halo*1.5+.25);
  // אש חיה
  if(uB>0.){vec3 f=q*2.3;f+=.75*vec3(fbm(f+uS*.09),fbm(f+5.2-uS*.07),fbm(f+9.7));float a=fbm(f+vec3(0,-uS*.12,0)),v=ridge(q*2.6+a*1.3+uS*.03);
   vec3 hot=fire(a*1.15+v*.72-.14+uB*.05)*1.12+vec3(1.,.42,.1)*pow(1.-z,3.)*.95;s=mix(s,hot,uB);}
  float m=1.-smoothstep(1.-px,1.+px,r);col=mix(col,s,m);al=m;
 }else if(uB>0.){float an=fbm(vec3(p/r*2.6+uI,uS*.2-r*1.3));col+=vec3(1.,.42,.1)*exp(-d*mix(15.,4.6,an))*an*1.25*uB;}
 col=1.-exp(-col*1.42);al=clamp(max(al,max(col.r,max(col.g,col.b))),0.,1.);O=vec4(min(max(col,0.),vec3(al)),al)*uA;}`;
// הפיצוץ: כדור אש מתגלגל שמתרחב לכל המסך, מתקרר ומתפרק
const BLAST = NOISE + `uniform vec3 uE;uniform vec2 uWH;uniform float uCalm;
void main(){vec2 p=at()-uE.xy;float a=uE.z,m=length(uWH),R=m*(.055+.80*(1.-exp(-a*1.75))),r=length(p),x=r/R;vec2 dr=p/max(r,R*.4);
 vec3 q=vec3(p/R*2.5,a*.42);
 float w1=fbm(q*1.15+vec3(0,0,4.)),w2=fbm(q*1.15+vec3(8.3,2.1,-a*.3));
 vec3 qq=q*1.7+vec3(w1,w2,w1)*2.1-vec3(dr*a*.55,0);
 float b=fbm(qq),rd=ridge(qq*.8+2.);
 float bill=b*.95+rd*.42;                                                     // גושים מתגלגלים
 float dens=smoothstep(.0,.28,(1.-x)+(bill-.62)*.85);
 float t=1.32*exp(-a*.72)-x*.34+(bill-.5)*1.25*(.45+a*.34);
 vec3 c=fire(t)*(1.05+.7*exp(-a*3.));
 c+=vec3(.05,.03,.025)*bill*smoothstep(.5,1.4,a);                             // עשן כהה בין הלהבות
 float k=smoothstep(2.9,1.05,a+x*.35-bill*.55);
 float al=dens*k;
 // גל החום שרץ לפני האש
 float wv=m*(.03+1.25*(1.-exp(-a*1.5)));float ring=exp(-pow((r-wv)/(m*.045),2.))*exp(-a*2.4)*.55;
 vec3 g=vec3(1.,.36,.08)*(exp(-r/(m*.30))*1.5*exp(-a*1.5)+ring)*(1.-uCalm*.5);
 g+=vec3(1.,.88,.66)*exp(-a*13.)*exp(-r/(m*.35))*2.4*(1.-uCalm);
 c=c*al+g;c=1.-exp(-c*1.35);float A=clamp(max(al,max(c.r,max(c.g,c.b))),0.,1.);O=vec4(min(c,vec3(A)),A);}`;
const cv = document.querySelector('#gl'), gl = cv.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' });
let P = null, V = [0, 0, 1, 1], WH = [1600, 900];
function program(frag) {
  const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(o)); return o; };
  const p = gl.createProgram(); gl.bindAttribLocation(p, 0, 'a'); gl.attachShader(p, sh(gl.VERTEX_SHADER, '#version 300 es\nin vec2 a;uniform vec4 uQ;void main(){gl_Position=vec4(uQ.xy+a*uQ.zw,0.,1.);}')); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, frag)); gl.linkProgram(p);
  const u = {}; return { p, u: (k) => (k in u ? u[k] : (u[k] = gl.getUniformLocation(p, k))) };
}
function build() {
  P = { room: program(ROOM), star: program(STAR), blast: program(BLAST) };
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
}
if (gl) { build(); cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); P = null; }); cv.addEventListener('webglcontextrestored', build); }
const use = (g, set) => { gl.useProgram(g.p); gl.uniform4f(g.u('uV'), ...V); for (const [k, v] of Object.entries(set)) { const l = g.u(k); Array.isArray(v) ? gl[`uniform${v.length}f`](l, ...v) : gl.uniform1f(l, v); } };
window.Stars = {
  ok: !!gl,
  size(w, h, d, ox, oy, k, W, H) { cv.width = Math.round(w * d); cv.height = Math.round(h * d); V = [ox * d, oy * d, k * d, cv.height]; WH = [W, H]; gl?.viewport(0, 0, cv.width, cv.height); },
  // stars: {x,y,r,t,b,x2,a,i,ql,qk,light,tint}   env: {s,warm,dim,floor,blast:{x,y,a}|null,last}
  draw(stars, env) {
    if (!P) return; const four = [0, 1, 2, 3].map((i) => stars[i]);
    use(P.room, { uQ: [0, 0, 1, 1], uWH: WH, uS: env.s, uWarm: env.warm, uDim: env.dim, uFl: env.floor });
    gl.uniform4fv(P.room.u('uP[0]'), four.flatMap((o) => [o.x, o.y, o.r, o.light])); gl.uniform3fv(P.room.u('uK[0]'), four.flatMap((o) => o.tint)); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    const one = (o) => {
      if (o.a < .01) return; const G = o.r, e = o.r + G * 2.1, X = (o.x * V[2] + V[0]) / cv.width * 2 - 1, Y = 1 - (o.y * V[2] + V[1]) / cv.height * 2;
      use(P.star, { uQ: [X, Y, e * V[2] / cv.width * 2, e * V[2] / cv.height * 2], uC: [o.x, o.y], uR: o.r, uT: o.t, uS: env.s, uB: o.b, uA: o.a, uG: G, uI: o.i, uX: o.x2, uQL: o.ql, uQK: [1, .42, .12] }); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };
    stars.forEach((o, i) => { if (i !== env.last) one(o); });
    if (env.last >= 0 && !env.blast) one(stars[env.last]);
    if (env.blast) { use(P.blast, { uQ: [0, 0, 1, 1], uE: [env.blast.x, env.blast.y, env.blast.a], uWH: WH, uCalm: env.calm }); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); one(stars[env.last]); }
  },
};
}
