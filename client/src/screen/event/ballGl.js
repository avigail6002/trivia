// הציור של "המראה הריאליסטי" (WebGL): כדור קרח שנדלק לאש, ופיצוץ האש של הפגיעה המדויקת
export const BALL = `precision highp float;
uniform vec2 uC,uRes;uniform float uR,uT,uS,uSeed,uIce;uniform sampler2D uA;
const vec2 uM=vec2(0.);const float uB=0.;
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
 vec3 col=tint*g*(1.-smoothstep(.55,1.05,d));
 float ht=smoothstep(.62,.95,uT);
 float aa=1.5/uR;
 if(r<1.+aa){
  float z=sqrt(max(1.-r*r,0.));vec3 nn=vec3(p,z);
  mat3 R=ry(uS*.05+uSeed);vec3 q=R*nn;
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
  // התמונה של השחקן: כלואה בלב הקרח, ומתעוותת קצת בסדקים
  vec2 au=p*mix(.60,.57,z)+(vec2(v1,v2)-.35)*.035*(1.-uT)+.5;
  vec4 ph=texture2D(uA,vec2(au.x,1.-au.y))*step(0.,au.x)*step(au.x,1.)*step(0.,au.y)*step(au.y,1.);
  ph*=smoothstep(1.,.86,r);
  vec3 pc=pow(ph.rgb/max(ph.a,.001),vec3(1.55));
  vec3 frz=mix(pc*vec3(.80,1.02,1.22)*1.5,vec3(.62,.80,.95),.10+uIce*.45*frost)+vec3(.55,.75,.95)*pow(v1,3.)*.35;
  ice=mix(ice,frz,ph.a*.9);
  ice+=vec3(.86,.94,1.)*w*.22*(1.-uT)*ph.a+vec3(.55,.8,1.)*fr*.35*ph.a;
  // גרעין: נראה מבעד לקרח, מעוות על ידי הסדקים
  float cr=length(p+vec2(v1-.4,v2-.3)*.3);
  float core=exp(-cr*cr*mix(16.,2.1,uT))*smoothstep(.1,.6,uT);
  ice+=(vec3(1.,.4,.08)*1.35+vec3(1.,.75,.4)*core*.6)*core*(1.-ph.a*.7);
  ice+=vec3(1.,.38,.08)*pow(v1,2.)*smoothstep(.3,.66,uT)*1.1;
  // אש: זרימה איטית על פני הכדור
  vec3 f=q*2.3;f+=.75*vec3(fbm(f+uS*.07),fbm(f+5.2-uS*.05),fbm(f+9.7));
  float a=fbm(f+vec3(0,-uS*.09,0));float vein=ridge(q*2.6+a*1.3+uS*.02);
  float en=a*1.15+vein*.72-.36+(uT-.6)*.62+uB*.3;
  vec3 hot=fire(en)*1.08+vec3(1.,.42,.1)*fr*.95;
  hot=mix(hot,pc*vec3(1.75,1.28,.92)+fire(en)*.30,ph.a*.88);
  // החזית שבה האש אוכלת את הקרח
  float front=uT*1.75-.62-big*.62;
  float m=smoothstep(-.03,.09,front);
  float edge=exp(-front*front*260.)*smoothstep(.35,.6,uT)*(1.-smoothstep(.93,1.,uT));
  vec3 s=mix(ice,hot,m)+vec3(1.,.66,.28)*edge*.9;
  col=mix(col,s,1.-smoothstep(1.-aa,1.+aa,r));
 }else if(uT>.6){
  // לשונות חום דקות מעבר לקצה
  float an=fbm(vec3(p/r*2.6,uS*.16-r*1.1));
  float up=smoothstep(-.6,1.,p.y/r);vec3 lp=vec3(p.x*2.3+uSeed,p.y*1.25-uS*1.25,uS*.35);
  float ln=fbm(lp+fbm(lp*1.7)*.9);float lic=smoothstep(.30,.95,ln*1.35+.42*up-d*mix(2.6,1.05,up));
  col+=fire(lic*1.25)*lic*smoothstep(.72,1.,uT)*(1.-smoothstep(.75,1.05,d));
  col+=vec3(1.,.42,.1)*exp(-d*mix(17.,6.5,an))*smoothstep(.6,1.,uT)*an*.95;
 }
 col=1.-exp(-col*1.32);
 col+=(h(vec3(px,uS))-.5)/190.;
 float al=clamp(max(col.r,max(col.g,col.b))*1.05,0.,1.);
 if(r<1.)al=max(al,1.-smoothstep(1.-aa,1.,r));
 gl_FragColor=vec4(min(col,vec3(al)),al);
}`;

export const BLAST = `precision highp float;
uniform vec2 uC,uRes;uniform float uA,uS;
float h(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float n(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
 return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),
  mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm(vec3 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*n(p);p=p*2.07+5.3;a*=.5;}return s;}
vec3 fire(float x){return vec3(1.,.95,.82)*smoothstep(.72,1.2,x)*1.4+vec3(1.,.40,.06)*smoothstep(.2,.85,x)*1.25+vec3(.45,.05,.01)*smoothstep(0.,.42,x);}
void main(){
 vec2 px=vec2(gl_FragCoord.x,uRes.y-gl_FragCoord.y);vec2 p=(px-uC)/uRes.y;p.y=-p.y;
 float R=.06+.62*(1.-exp(-uA*3.1));float cool=exp(-uA*1.15);float r=length(p);
 vec3 col=vec3(0.);float T=1.;
 if(r<R*1.25){
  float jit=h(vec3(px,uA))*.9;
  for(int i=0;i<22;i++){
   if(T<.03)break;
   float z=(1.-(float(i)+jit)/11.)*R*1.15;vec3 q=vec3(p,z);float l=length(q)/R;if(l>1.25)continue;
   vec3 s=q/R*2.5+vec3(3.1,uA*-.35,1.7);s-=normalize(q)*uA*.9;
   float f=fbm(s+fbm(s*1.6)*.8);
   float d=smoothstep(0.,.32,1.02-l+(f-.5)*1.9-.10-uA*.05-uA*uA*.13-max(uA-.35,0.)*1.5*(1.-l))*smoothstep(1.24,1.02,l);
   if(d<.01)continue;
   float vein=smoothstep(.40,.74,f+.10*n(s*7.));   // סילונים לוהטים בין גושי עשן כהים
   float t=(vein*1.05+(1.-smoothstep(0.,.85,l))*.55)*mix(1.08,.42,smoothstep(.1,1.9,uA));
   vec3 c=fire(t)*1.6+vec3(.040,.032,.032)*(1.-smoothstep(.05,.4,t));
   float a=1.-exp(-d*2.2*(.35+.65*smoothstep(2.6,1.2,uA)));
   col+=T*a*c;T*=1.-a;
  }
 }
 // הבזק וגל הדף
 float fl=exp(-uA*7.);col+=vec3(1.,.9,.7)*fl*exp(-r*2.2)*2.2+vec3(1.,.42,.1)*exp(-r*3.)*cool*.5*smoothstep(2.4,.6,uA);
 float w=uA*1.9;col+=vec3(1.,.72,.42)*exp(-pow((r-w)*26.,2.))*exp(-uA*2.6)*.8;
 float k=smoothstep(2.8,1.7,uA);col=(1.-exp(-col*1.05))*k;
 float al=max((1.-T)*k,max(col.r,max(col.g,col.b)));
 gl_FragColor=vec4(min(col,vec3(al)),al);
}`;

export function program(gl, frag, names) {
  const sh = (t, s) => {
    const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o);
    if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o));
    return o;
  };
  const pr = gl.createProgram();
  gl.attachShader(pr, sh(gl.VERTEX_SHADER, 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}'));
  gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, frag));
  gl.bindAttribLocation(pr, 0, 'a'); gl.linkProgram(pr); gl.useProgram(pr);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  return Object.fromEntries(names.map((k) => [k, gl.getUniformLocation(pr, k)]));
}
