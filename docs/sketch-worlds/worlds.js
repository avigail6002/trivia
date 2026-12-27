// שלושה עולמות, לכל אחד ציור משלו. אין אלמנט שחוזר ביניהם.
const LIB = `precision highp float;
uniform vec2 uRes;uniform float uS;
float h(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float n(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm(vec3 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*n(p);p=p*2.03+7.1;a*=.5;}return s;}
float fb3(vec3 p){return n(p)*.55+n(p*2.1+5.)*.3+n(p*4.3+9.)*.15;}
float ridge(vec3 p){float a=.5,s=0.;for(int i=0;i<4;i++){float v=1.-abs(2.*n(p)-1.);s+=a*v*v*v;p=p*2.1+3.7;a*=.5;}return s;}
vec3 fire(float x){return vec3(1.,.93,.78)*smoothstep(.82,1.25,x)+vec3(1.,.33,.045)*smoothstep(.22,.9,x)+vec3(.42,.035,.008)*smoothstep(0.,.45,x);}
vec2 cell(vec2 x){vec2 i=floor(x),f=fract(x);float a=8.,b=8.,id=0.;for(int j=0;j<9;j++){float k=float(j);vec2 g=vec2(mod(k,3.),floor(k/3.))-1.;float e=h(vec3(i+g,3.));vec2 o=g+.5+.4*sin(vec2(e*43.,e*91.))-f;float d=dot(o,o);if(d<a){b=a;a=d;id=e;}else if(d<b)b=d;}return vec2(sqrt(b)-sqrt(a),id);}
`;
const WORLDS = {
// ---------- במת תיאטרון: מסך קטיפה, במת עץ וארבעה מקשי טלפון ענקיים ----------
ask: { u: ['uK', 'uM', 'uL'], s: `
uniform vec4 uK[4];uniform vec4 uM[4];uniform float uL; // uK: מרכז וחצי גודל. uM: חום, כמה נחשף, לחיצה, נוכחות
float box(vec2 p,vec2 b,float r){vec2 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,q.y),0.)-r;}
void main(){vec2 p=vec2(gl_FragCoord.x,uRes.y-gl_FragCoord.y)*1080./uRes.y;float fl=828.;vec3 c;
 vec2 lp=(p-vec2(960.,300.))/vec2(1150.,760.);float spot=exp(-dot(lp,lp)*1.5);
 if(p.y<fl){float x=p.x/1920.,sw=.012*sin(p.y*.006+uS*.35+x*9.);float w=x*17.+sw*17.+.55*sin(x*23.)+.3*fb3(vec3(x*7.,p.y*.0016,uS*.05));
  float f=.5+.5*sin(w*6.2832),f2=.5+.5*sin(w*12.566+1.3);float sh=pow(f,1.4)*.8+f2*.2;
  c=mix(vec3(.05,.004,.016),vec3(.46,.03,.085),sh);c+=vec3(.75,.2,.2)*pow(f,9.)*.24;c*=.88+.12*n(vec3(p*.35,1.));c*=.16+1.05*spot;
  float hem=smoothstep(fl-34.,fl-28.,p.y);c=mix(c,vec3(.85,.58,.24)*(.3+.8*f)*(.35+spot),hem*.8);c*=1.-smoothstep(fl-14.,fl,p.y)*.8;
 }else{float d=(p.y-fl)/(1080.-fl);vec2 w=vec2((p.x-960.)/(.55+d*1.1),1./(d+.28));float pl=w.x/120.,id=floor(pl);float g=fb3(vec3(w.x*.06+id*9.,w.y*2.6,id))*.7+n(vec3(w.x*.22,w.y*9.,id))*.3;
  c=mix(vec3(.13,.05,.022),vec3(.42,.2,.085),g)*(.65+.35*h(vec3(id,1.,2.)));c*=1.-.65*smoothstep(.04,.0,abs(fract(pl)-.5)-.46)*0.-.6*step(.975,fract(pl));c*=.3+1.05*exp(-pow((p.x-960.)/980.,2.)*1.6)*(1.-d*.45);c+=vec3(.3,.06,.05)*exp(-d*7.)*.35;}
 // אלומות של זרקורים
 for(int i=0;i<2;i++){float s=i==0?-1.:1.;vec2 o=vec2(960.+s*760.,-90.),t=normalize(vec2(-s*560.,820.));vec2 q=p-o;float a=dot(q,t),b=abs(dot(q,vec2(-t.y,t.x)));c+=vec3(1.,.82,.58)*smoothstep(a*.27,a*.05,b)*.055*(.7+.5*fb3(vec3(p*.004,uS*.12)))*uL;}
 // המקשים
 for(int i=0;i<4;i++){vec4 K=uK[i],M=uM[i];if(M.w<.01)continue;vec2 q=p-K.xy;q.y-=M.z*14.;float d=box(q,K.zw,46.),m=M.y,H=M.x;
  float hot=smoothstep(.55,.95,H)*m,cold=smoothstep(.3,.12,H)*m,full=smoothstep(.9,1.,H)*m;
  // צל על הבמה, ואור שהמקש זורק סביבו
  float sd=box(p-K.xy-vec2(0.,K.w*.2+34.),K.zw*vec2(1.02,.9),60.);c*=1.-.62*smoothstep(70.,-30.,sd)*M.w;
  if(d>0.){c+=vec3(1.,.36,.07)*(exp(-d*.012)*.36+exp(-d*.045)*.5)*(hot*.42+full*.75);c+=vec3(.2,.5,1.)*exp(-d*.022)*.34*cold;
   // להבות שעולות מעל המקש הבוער
   if(full>.01){vec2 f=vec2(q.x/K.z,(-q.y-K.w)/220.);float e=1.-smoothstep(.82,1.12,abs(f.x)+max(f.y,0.)*.28);float y=max(f.y,-.6);float a=fbm(vec3(f.x*2.6,y*1.3-uS*1.25,uS*.3)),b=ridge(vec3(f.x*3.1+a*.9,y*1.2-uS*.95,uS*.18));float v=(b*1.15+a*.75-.18-max(y,0.)*1.02)*e*step(-.62,f.y);c=mix(c,fire(v*1.45),smoothstep(.06,.5,v)*full);}
   // נטיפי קרח
   if(cold>.01){float ix=q.x/K.z*9.,id=floor(ix),ln=(26.+74.*h(vec3(id,float(i),5.)))*cold;float yy=q.y-K.w+12.;float w=(1.-yy/ln)*.44;float in1=smoothstep(0.,.08,w-abs(fract(ix)-.5))*step(0.,yy)*step(abs(q.x),K.z-34.);vec3 ic=mix(vec3(.3,.56,.82),vec3(.88,.97,1.),smoothstep(.1,.0,abs(fract(ix)-.42)));c=mix(c,ic,in1*.88);}}
  float side=box(q-vec2(0.,26.-M.z*12.),K.zw,46.);
  vec3 body=mix(vec3(.62,.52,.4),vec3(.2,.09,.04),hot);body=mix(body,vec3(.12,.27,.45),cold);
  c=mix(c,body*(.42+.4*smoothstep(-K.z,K.z,-q.x)),smoothstep(1.,-1.,side)*M.w);
  float inn=smoothstep(1.2,-1.2,d);if(inn>0.){vec2 u=q/K.w;float ed=-d;
   // פנים של מקש שנהב: שקע עדין במרכז, אור מלמעלה
   vec3 iv=vec3(.97,.925,.83)*(1.04-.16*(q.y/K.w));float dish=length(q/K.zw*vec2(.86,.9));iv*=.95+.05*smoothstep(1.05,.55,dish);iv*=.99+.02*n(vec3(q*.9,float(i)));
   float bev=smoothstep(26.,0.,ed);iv+=bev*(q.y<0.?.12:-.2)*abs(q.y)/K.w;
   vec3 s=iv;float sp=smoothstep(-.25,.25,m*1.5-.25-length(u*.55)+(fb3(vec3(u*2.4,float(i)))-.5)*.5);
   if(m>.001){vec3 mat;vec2 w=u*1.15;
    if(H>.9){float a=fbm(vec3(w.x*1.7,w.y*1.4+uS*.7,uS*.16)),b=ridge(vec3(w.x*2.+a,w.y*1.7+uS*.55,uS*.1));mat=fire(a*.95+b*.62+w.y*.2-.02)*1.1;mat*=mix(.5,1.,smoothstep(.15,.9,length(q/K.zw)));}
    else if(H>.55){vec2 v=cell(w*2.6+fb3(vec3(w*3.,2.))*.5);float cr=smoothstep(.13,.0,v.x),pu=.65+.35*sin(uS*1.3+v.y*20.);mat=vec3(.2,.055,.025)*(.7+.9*fb3(vec3(w*8.,1.)))+fire(cr*(.75+.45*pu))*1.1+vec3(1.,.27,.04)*exp(-v.x*5.5)*.42;}
    else if(H>.3){float a=fb3(vec3(w*2.2,uS*.1));mat=mix(vec3(.74,.4,.12),vec3(.98,.7,.3),a*.7+.3-w.y*.18);mat+=vec3(.25,.12,.0)*pow(ridge(vec3(w*1.8,uS*.04)),2.);}
    else{vec2 v=cell(w*1.5+fb3(vec3(w*2.,4.))*.6);float a=fb3(vec3(w*3.,1.)),r1=ridge(vec3(w*1.5,3.));mat=mix(vec3(.1,.27,.5),vec3(.42,.68,.9),a*.75+.1-w.y*.14);mat+=vec3(.75,.9,1.)*(smoothstep(.035,.0,v.x)*.6+pow(r1,3.)*.6);mat=mix(mat,vec3(.86,.95,1.),smoothstep(70.,0.,ed+(a-.5)*70.)*.75);}
    mat+=bev*(q.y<0.?.22:-.16)*abs(q.y)/K.w;s=mix(iv,mat,sp);float fr=exp(-pow((sp-.5)*5.,2.))*step(.02,m)*step(m,.98);s+=(H>.5?vec3(1.,.5,.12):H>.3?vec3(.9,.6,.2):vec3(.5,.8,1.))*fr*.9;}
   c=mix(c,s,inn*M.w);}
 }
 vec2 vg=(p-vec2(960.,540.))/vec2(1250.,800.);c*=1.-.4*smoothstep(.55,1.15,length(vg));c+=(h(vec3(p,uS))-.5)/110.;gl_FragColor=vec4(c,1.);}` },

// ---------- קו חזית אחד: מימין קיר אש, משמאל קיר קרח ----------
duel: { u: ['uF', 'uH', 'uW'], s: `
uniform float uF,uH,uW; // מקום הקו, חום הקרב, הכרעה
void main(){vec2 p=vec2(gl_FragCoord.x,uRes.y-gl_FragCoord.y)*1080./uRes.y;vec2 u=p/1080.;
 float wob=(fb3(vec3(u.y*3.2,uS*.22,1.))-.5)*.2+(n(vec3(u.y*11.,uS*.6,4.))-.5)*.045+.018*sin(u.y*24.+uS*2.);float x=u.x-uF*1.7778-wob*(1.-uW*.5);
 // אש: לשונות שעולות, כהות יותר מאחורי השחקנים
 vec2 f=vec2(u.x*2.3,u.y*1.05+uS*.42);float a=fbm(vec3(f*1.5,uS*.12));vec2 g=f+vec2(a*.9,a*.35);float b=ridge(vec3(g*vec2(1.75,.72),uS*.1)),e=fbm(vec3(g*3.1,uS*.2));
 b=pow(b,1.25)*1.35;float en=b*1.05+e*.62-.42+(u.y-.5)*.75;vec3 hot=fire(en+.12*uH)*.8+vec3(.15,.02,.006);hot*=mix(.62,1.15,smoothstep(.55,.0,x));hot+=vec3(1.,.42,.08)*exp(-max(x,0.)*7.)*.55;
 // קרח: פאות של קרחון, סדקים ועומק
 vec2 w=u*vec2(3.1,2.5)+vec2(fb3(vec3(u*2.,3.)),fb3(vec3(u*2.+4.,3.)))*.75;vec2 v=cell(w),v2=cell(w*2.7+4.);float sl=dot(vec2(fract(v.y*7.),fract(v.y*13.))-.5,(u-.5)*2.4);
 vec3 ice=mix(vec3(.012,.055,.13),vec3(.09,.31,.52),clamp(v.y*.7+sl*.5+.18-(u.y-.45)*.32,0.,1.));ice+=vec3(.55,.83,1.)*(smoothstep(.03,.0,v.x)*.5+smoothstep(.018,.0,v2.x)*.13);ice+=vec3(.3,.62,.88)*pow(ridge(vec3(w*.8,uS*.015)),3.)*.55;
 ice+=vec3(.8,.93,1.)*pow(max(0.,1.-abs(fract(v.y*5.+u.x*.7+u.y*.5-uS*.03)-.5)*9.),2.)*.12;ice+=vec3(.35,.7,1.)*exp(min(x,0.)*6.)*.45;ice*=mix(.75,1.1,smoothstep(-.7,.0,x));
 vec3 c=mix(ice,hot,smoothstep(-.006,.006,x));
 // החזית עצמה: ליבה לבנה, קיטור בצד הקר, נצנוצים
 c+=vec3(1.,.9,.72)*exp(-abs(x)*85.)*1.25+vec3(1.,.5,.16)*exp(-abs(x)*17.)*.55;
 float st=fb3(vec3(u.x*4.+uS*.05,u.y*4.+uS*.5,uS*.2));c=mix(c,vec3(.82,.88,.95),smoothstep(.42,.78,st)*smoothstep(-.27,-.01,x)*step(x,.01)*.6);
 // רצועות כהות שקטות מאחורי הטקסט
 float mid=exp(-pow((u.x-.8889)/.36,4.))*smoothstep(.13,.2,u.y)*smoothstep(1.02,.8,u.y);c*=1.-.6*mid;c*=1.-.72*smoothstep(.16,.0,u.y);
 c=mix(c,vec3(1.,.95,.85),uW*exp(-abs(x)*2.5)*.5);c=1.-exp(-c*1.25);c+=(h(vec3(p,uS))-.5)/120.;gl_FragColor=vec4(c,1.);}` },

// ---------- הבום: חדר חשוך, כוכב אחד שמתחמם עם כל ניחוש, ואז סופר־נובה ----------
boom: { u: ['uC', 'uR', 'uT', 'uN', 'uD', 'uP'], s: `
uniform vec2 uC;uniform float uR,uT,uN,uD,uP; // מרכז, רדיוס, חום, שניות מהפיצוץ, מנצח, דופק
void main(){vec2 px=vec2(gl_FragCoord.x,uRes.y-gl_FragCoord.y)*1080./uRes.y;vec2 p=(px-uC)/uR;p.y=-p.y;float r=length(p);vec3 c=vec3(.012,.011,.016);
 vec3 tint=mix(vec3(.2,.42,.85),vec3(1.,.42,.1),smoothstep(.25,.65,uT));vec2 dir=p/max(r,.001);
 if(uN<=0.){float d=max(r-1.,0.);c+=tint*(exp(-d*4.5)*mix(.22,.8,uT)+exp(-d*1.05)*mix(.07,.28,uT))*(1.+uP*.5);
  float an=fbm(vec3(dir*2.4,uS*.2-r*1.2)),b=ridge(vec3(dir*3.2+an*.6,uS*.12-d*1.6));c+=fire(pow(b,1.2)*1.9*exp(-d*3.4)+an*.35-d*1.2)*smoothstep(.6,.0,d)*smoothstep(.45,1.,uT)*(.9+uP*.6);
  float aa=2./uR;if(r<1.+aa){float z=sqrt(max(1.-r*r,0.));vec3 N=vec3(p,z);float cs=cos(uS*.07),sn=sin(uS*.07);vec3 q=vec3(cs*N.x+sn*N.z,N.y,-sn*N.x+cs*N.z);
   vec3 L=normalize(vec3(-.45,.75,.55));float df=max(dot(N,L),0.),v1=ridge(q*1.9+2.),v2=ridge(q*3.1+9.),fr=pow(1.-z,3.);
   vec3 ice=mix(vec3(.012,.03,.07),vec3(.1,.26,.45),df*.8+.1)+vec3(.42,.68,.92)*pow(v1,2.2)*(.4+df)*.8+vec3(.6,.8,.96)*pow(v2,4.)*(.2+df)*.7+vec3(.5,.76,1.)*fr*.6;
   ice+=vec3(1.,.36,.07)*pow(v1,1.6)*smoothstep(.12,.55,uT)*1.6;vec3 f=q*2.3;f+=.75*vec3(fbm(f+uS*.09),fbm(f+5.2-uS*.07),fbm(f+9.7));float a=fbm(f+vec3(0,-uS*.12,0)),ve=ridge(q*2.6+a*1.3+uS*.03);
   vec3 hot=fire(a*1.15+ve*.72-.36+(uT-.55)*.62+uP*.25)*1.12+vec3(1.,.42,.1)*fr*.95;float m=smoothstep(-.05,.12,uT*1.75-.62-fbm(q*1.7)*.62);vec3 s=mix(ice,hot,m);s+=vec3(1.,.9,.7)*uP*exp(-r*r*2.)*.5;c=mix(c,s,1.-smoothstep(1.-aa,1.+aa,r));}
 }else{ // סופר־נובה: הבזק, מעטפת שמתרחבת עם סיבים, ולב לבן שדועך
  float t=uN,R=1.+4.4*(1.-exp(-t*.85)),k=r/R;float fl=exp(-t*2.1);vec3 q=vec3(dir*2.2,k*1.6-t*.12);float w=fbm(q*1.5+vec3(0.,0.,t*.1)),fi=ridge(vec3(dir*(2.6+k*2.)+w*1.1,k*3.-t*.25)),fi2=ridge(vec3(p*.75/(1.+t*.22)+w*.8,t*.07+3.));
  float sh=exp(-pow((k-.93-.16*(w-.5))*6.5,2.)),ins=smoothstep(1.06,.5,k);float dim=mix(1.,.44,uD)*(.55+.9*exp(-t*.35));
  vec3 cl=mix(vec3(1.,.62,.2),vec3(.95,.2,.12),smoothstep(.3,.8,k+w*.3-.15));cl=mix(cl,vec3(.3,.42,.95),smoothstep(.72,1.05,k+(w-.5)*.6)*.8);
  c+=cl*(pow(fi,1.5)*1.7*sh+pow(fi2,1.8)*1.5*ins+w*w*.55*ins)*dim;c+=vec3(1.,.8,.5)*sh*.24*dim;
  c+=vec3(1.,.9,.72)*(exp(-r*r*(1.2+t*.9))*(1.1-uD*.7)+.16/(1.+r*r*1.6)*(1.-uD*.5));
  float ray=pow(n(vec3(atan(p.y,p.x)*7.,1.,t*.25)),3.);c+=vec3(1.,.72,.36)*ray*exp(-r*.42)*(.65*exp(-t*.5)+.24*uD);
  float ring=exp(-pow((r-t*6.5)*1.9,2.))*exp(-t*1.1);c+=vec3(1.,.88,.7)*ring*1.4;c+=vec3(1.,.8,.5)*fl*.8;}
 c=1.-exp(-c*1.3);vec2 vg=(px-vec2(960.,540.))/vec2(1250.,800.);c*=1.-.35*smoothstep(.6,1.2,length(vg))*(uN>0.?.45:1.);if(uN>0.)c=mix(c,vec3(1.,.965,.88),clamp(exp(-uN*3.1)*1.3,0.,1.));c+=(h(vec3(px,uS))-.5)/130.;gl_FragColor=vec4(c,1.);}` },
};
