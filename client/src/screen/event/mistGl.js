// הרקע הערפילי: ערפל אחד רציף שעובר מקור לחום. לא ציור ולא צילום – רק אור, עומק ותנועה איטית.
// למעלה סיבי אור לוהטים שעולים כמו להבות מבעד לעשן, למטה אד קפוא עם מישורי קרח מטושטשים.
export const MIST = `precision highp float;
uniform vec2 uRes;uniform float uT,uDir,uBal,uE,uDim;
float h(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float n(vec2 x){vec2 i=floor(x),f=fract(x);f=f*f*f*(f*(f*6.-15.)+10.);
 return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
const mat2 M=mat2(.8,.6,-.6,.8);
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*n(p);p=M*p*2.03+3.1;a*=.5;}return s;}
vec3 ramp(float x){
 vec3 c=mix(vec3(.010,.040,.115),vec3(.020,.125,.300),smoothstep(0.,.26,x));
 c=mix(c,vec3(.075,.085,.165),smoothstep(.24,.50,x));
 c=mix(c,vec3(.250,.070,.050),smoothstep(.48,.74,x));
 return mix(c,vec3(.560,.160,.035),smoothstep(.72,1.02,x));}
// מישור קרח: תא וורונוי עם הצללה אלכסונית (z) ותפר רך לשכן (w)
vec4 facet(vec2 p){vec2 i=floor(p),q=fract(p);float a=9.,b=9.;vec2 o=vec2(0.),r=vec2(0.);
 for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){vec2 g=vec2(float(x),float(y));vec2 z=vec2(h(i+g),h(i+g+37.2))*.9;vec2 v=g+z-q;float d=dot(v,v);
  if(d<a){b=a;a=d;o=i+g;r=v;}else if(d<b)b=d;}
 float an=h(o+5.1)*6.283;float e=sqrt(b)-sqrt(a);
 float s=clamp(.5+dot(r,vec2(cos(an),sin(an)))*.95,0.,1.);
 return vec4(o,s*smoothstep(0.,.30,e)*(.35+.65*h(o+1.3)),exp(-e*e*95.));}
void main(){
 vec2 u=gl_FragCoord.xy/uRes;float as=uRes.x/uRes.y;vec2 p=vec2(u.x*as,u.y);
 float t=uT;
 vec2 w=vec2(fbm(p*1.25+vec2(t*.018,-t*.026)),fbm(p*1.25+vec2(7.3-t*.015,2.1-t*.030)));
 float f=fbm(p*1.7+w*1.9+vec2(-t*.012,-t*.035));
 float x=mix(u.y,mix(u.x,u.y,.12),uDir)+(w.x-.47)*.46+(f-.47)*.20+uBal*.42;
 vec3 c=ramp(clamp(x,0.,1.1))*(.50+f*1.15)*(.86+uE*.34);
 // חום: לשונות רכות שעולות בתוך העשן – גוף רחב ועמום, וליבה בהירה רק במקום הסמיך
 float hot=smoothstep(.50,1.04,x);
 vec2 a=vec2(p.x*2.7+(w.y-.5)*1.7,p.y*1.05-t*.13);
 float g1=fbm(a+vec2(fbm(a*1.4+vec2(0.,-t*.10)),0.)*1.5);
 float g2=fbm(vec2(a.x*2.1+g1*2.4,a.y*1.5-t*.10)+11.);
 float fl=smoothstep(.40,.80,g1*.70+g2*.42+hot*.16-.06);
 c+=vec3(.92,.20,.030)*fl*hot*(.34+uE*.62);
 c+=vec3(1.,.46,.11)*pow(fl,2.4)*hot*(.34+uE*.85);
 c+=vec3(1.,.80,.46)*pow(fl,6.)*hot*hot*(.10+uE*.42);
 // קור: מישורי קרח גדולים ומטושטשים – לכל אחד זווית אור משלו, והתפר ביניהם מאיר בעדינות
 float cold=smoothstep(.50,.02,x);
 vec2 b=(M*p)*vec2(2.1,1.5)+(w-.5)*.55+vec2(t*.006,0.);
 vec4 f1=facet(b),f2=facet(b*2.15+4.7);
 c+=vec3(.15,.38,.70)*(f1.z*.62+f2.z*.26)*cold*(.45+f*.8);
 c+=vec3(.50,.80,1.)*(f1.w*.17+f2.w*.10)*cold*(.35+f);
 c+=vec3(.13,.34,.62)*pow(cold,1.8)*f*.40;
 // נקודות אור: גיצים עדינים למעלה, גבישים שמנצנצים למטה
 for(int i=0;i<2;i++){
  float z=float(i),sc=9.+z*7.;vec2 g=p*sc;g.y-=t*(.10+.09*z)*(x>.5?1.8:-.45);g.x+=sin(t*.17+floor(g.y)*1.3)*.25;
  vec2 id=floor(g),q=fract(g)-.5;float r=h(id+z*31.);
  float d=length(q-(vec2(h(id+2.7),h(id+9.1))-.5)*.62);
  float on=step(.86,r)*smoothstep(.045,0.,d)*(.35+.65*sin(t*(.5+r)+r*60.));
  c+=max(on,0.)*(vec3(1.,.62,.28)*hot*.9+vec3(.72,.90,1.)*cold*.75);}
 // מקום שקט לטקסט
 vec2 m=(u-vec2(.5,.56))*vec2(1.25,1.55);
 c*=1.-uDim*.62*smoothstep(.85,.10,length(m));
 c*=1.-.30*smoothstep(.45,.95,length((u-.5)*vec2(1.05,1.)));
 c=1.-exp(-c*1.55);
 c+=(h(gl_FragCoord.xy+fract(t)*61.)-.5)/160.;
 gl_FragColor=vec4(c,1.);
}`;
