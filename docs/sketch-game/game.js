{
// מסך המשחק: הכול כדורים. לכל כדור מקום, גודל וחום (0 קרח, 1 אש), וכל רגע במשחק הוא פונקציה של הזמן שעבר בו.
const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), mix = (a, b, k) => a + (b - a) * k;
const step = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };

// ---------- ציור (אותו כדור כמו בדף הבית: docs/sketch-ember) ----------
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
const DUST = NOISE + `uniform vec2 uRes;uniform float uT,uS;
float dust(vec2 u,float sc,float sp,float dir,float sd){
 u*=sc;u.y+=dir*uS*sp;u.x+=sin(uS*.35+u.y*.7+sd)*.22;vec2 i=floor(u),f=fract(u)-.5;float a=h(vec3(i,sd)),b=h(vec3(i,sd+3.7));
 vec2 o=(vec2(a,b)-.5)*.7;float z=.018+.03*fract(a*7.3);
 return smoothstep(z,z*.25,length((f-o)*vec2(1.,dir>0.?.62:1.)))*step(.66,b)*(.35+.65*fract(a*13.1))*(.65+.35*sin(uS*(1.+a*2.)+b*40.));}
void main(){vec2 v=vec2(gl_FragCoord.x,uRes.y-gl_FragCoord.y)/uRes.y;
 float c=(dust(v,9.,.22,-1.,1.)*.75+dust(v+.37,16.,.3,-1.,5.)*.5)*(1.-uT),w=(dust(v,8.,.5,1.,2.)+dust(v+.21,15.,.75,1.,8.)*.7)*uT;
 vec3 k=vec3(.72,.86,1.)*c+vec3(1.,.5,.14)*w;gl_FragColor=vec4(k,max(k.r,max(k.g,k.b)));}`;
const cv = $('#gl'), gl = cv.getContext('webgl', { alpha: true, antialias: false, powerPreference: 'high-performance' });
let orbP, dustP;
function program(frag, names) {
  const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
  const p = gl.createProgram(); gl.bindAttribLocation(p, 0, 'a');
  gl.attachShader(p, sh(gl.VERTEX_SHADER, 'attribute vec2 a;uniform vec4 uQ;void main(){gl_Position=vec4(uQ.xy+a*uQ.zw,0.,1.);}'));
  gl.attachShader(p, sh(gl.FRAGMENT_SHADER, frag)); gl.linkProgram(p);
  return { p, u: Object.fromEntries(['uQ', ...names].map((k) => [k, gl.getUniformLocation(p, k)])) };
}
function build() {
  orbP = program(ORB, ['uC', 'uRes', 'uR', 'uT', 'uS', 'uB', 'uL', 'uA', 'uG', 'uN', 'uI']); dustP = program(DUST, ['uRes', 'uT', 'uS']);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
}
if (gl) { build(); cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); orbP = null; }); cv.addEventListener('webglcontextrestored', build); }

// ---------- השחקנים (שמות לדוגמה) ----------
const NAMES = ['אברהם', 'יוסף', 'שמעון', 'דוד', 'נתן', 'יעקב', 'אליהו', 'משה', 'בנימין', 'פנחס', 'אהרן', 'ישראל', 'מנחם', 'שלמה', 'יהודה', 'לוי', 'חיים', 'ברוך', 'מאיר', 'אשר', 'גרשון', 'עקיבא', 'זאב', 'נחום', 'צבי', 'שמואל', 'אריה', 'מרדכי', 'עזרא', 'רפאל'];
const N = NAMES.length;
// מה כל אחד ענה: 17 נכון, 7 פושר, 3 קר, 3 קפוא. הסדר מעורבב כדי שלא יעלו בשורות מסודרות
const RANK = [0, 7, 21, 2, 1, 12, 26, 5, 17, 9, 3, 29, 14, 6, 19, 23, 10, 4, 24, 13, 8, 28, 16, 11, 20, 15, 27, 18, 25, 22];
const wob = (i, k) => Math.sin(i * 12.9898 + k * 78.233) * .5;   // סטייה קבועה לכל שחקן
function height(i) {
  const k = RANK[i], j = wob(i, 1) * 26, y = wob(i, 2) * 16;
  if (k < 17) { const row = Math.floor(k / 6), n = row === 2 ? 5 : 6; return { x: 130 + (k % 6 + (6 - n) / 2) * 172 + j, y: 235 + row * 98 + y, t: 1 }; }
  if (k < 24) return { x: 120 + (k - 17) * 146 + j, y: 540 + y, t: .5 };
  if (k < 27) return { x: 250 + (k - 24) * 320 + j, y: 640 + y, t: .33 };
  return { x: 150 + (k - 27) * 350 + j, y: 722 + y, t: .06 };
}
const FINAL = [[4, 420], [1, 800], [3, 1180]];   // נתן, יוסף, דוד
const GUESS = [[1.2, 1, 40], [3.4, 0, 90], [5.6, 2, 70], [7.8, 1, 120], [10, 0, 144], [12.4, 1, 135]], SECRET = 150;
const BAND = [[100, 'אש'], [90, 'רותח'], [70, 'חם'], [40, 'פושר'], [15, 'קר'], [0, 'קפוא']];
const pct = (g) => (g === SECRET ? 100 : Math.min(99, Math.round(100 * (1 - Math.abs(g - SECRET) / SECRET))));
const word = (p) => BAND.find((b) => p >= b[0])[1], heat = (p) => (p >= 90 ? .78 : p >= 70 ? .57 : p >= 40 ? .47 : p >= 15 ? .36 : .1);
const TILES = ['ראובן', 'דן', 'יהודה', 'יוסף', 'לוי', 'גד', 'זבולון', 'אשר', 'יששכר'];
const TURNS = [[2.2, 0, 'אברהם', 1], [4.6, 4, 'שלמה', 1], [7, 3, 'מאיר', 0], [9.4, 6, 'צבי', 1], [11.6, 8, 'אברהם', 1]];
const tile = (i) => ({ x: 940 - (i % 3) * 270, y: 235 + Math.floor(i / 3) * 235 });
$('#board').innerHTML = TILES.map((t, i) => `<b style="left:${tile(i).x}px;top:${tile(i).y}px"><small>${i + 1}</small>${t}</b>`).join('');

// ---------- הרגעים: o(id, s) מחזיר לאן הכדור הולך, ui(s) מעדכן את הטקסט ----------
const SUN = { x: 560, y: -1290, r: 1400, t: 1, n: 5, g: 420 }, FLOOR = { x: 560, y: 2430, r: 1620, t: 0, n: 5, g: 240, a: .93 };
const hide = { a: 0 };
const txt = (el, v) => { if (el.textContent !== String(v)) el.textContent = v; };
const S = [
  { id: 'lobby', name: 'לובי', dur: 11, dust: 0, title: 'כולם נכנסים', say: 'כל מי שמתקשר נהיה כדור קרח קטן, ומצטרף למסלול סביב הכדור הגדול.', where: 'שבע ברכות לזיוי ומוישי', left: () => '',
    main: () => ({ x: 420, y: 480, r: 165, t: .12 }), floor: () => hide,
    p: (i, s) => { const on = s > .6 + i * .27, ring = i % 5 < 2 ? 0 : 1, k = ring ? Math.floor(i / 5) * 3 + i % 5 - 2 : Math.floor(i / 5) * 2 + i % 5, a = k / (ring ? 18 : 12) * 6.283 + (ring ? -.035 : .05) * clock + ring * .2; const R = ring ? 372 : 262; return { x: 420 + Math.cos(a) * R * (on ? 1 : 1.9), y: 480 + Math.sin(a) * R * (on ? .98 : 1.9), r: 21, t: .06, a: on ? 1 : 0 }; },
    ui: (s) => txt($('#joined b'), clamp(Math.floor((s - .6) / .27) + 1, 0, N)) },
  { id: 'ask', name: 'שאלה', dur: 11, dust: .1, title: 'השאלה עולה', say: 'הכדור הוא השעון: ככל שהזמן אוזל הוא מתחמם. מי שענה, הכדור שלו נדלק.', where: 'פרק 1, שאלה 1 מתוך 3', left: () => '30 שחקנים',
    main: (s) => ({ x: 330, y: 430, r: 150, t: mix(.1, .82, clamp(s / 10.5)) }), floor: () => hide,
    p: (i, s) => ({ x: 1500 - (i % 15) * 100, y: i < 15 ? 715 : 805, r: 21, t: .1, l: s > 1.2 + ((i * 7) % N) * .29 ? 1.15 : .26, dimName: s > 1.2 + ((i * 7) % N) * .29 ? 1 : .45 }),
    ui: (s) => { txt($('#clock b'), Math.max(0, Math.ceil(15 - s * 1.42))); txt($('#answered'), `ענו ${clamp(Math.floor((s - 1.2) / .29) + 1, 0, N)} מתוך ${N}`); } },
  { id: 'reveal', name: 'חשיפה', dur: 9, dust: .5, title: 'מי קרוב לאש', say: 'כל שחקן עולה לפי הטמפרטורה של התשובה שלו. הנכונים נדלקים ומגיעים עד השמש.', where: 'פרק 1, שאלה 1 מתוך 3', left: () => '30 שחקנים',
    main: () => SUN, floor: () => FLOOR,
    p: (i, s) => { const h = height(i), k = step(1 + (RANK[i] < 17 ? .5 : 0) + wob(i, 3) * .7, 3.6 + wob(i, 4), s); return { x: h.x, y: mix(748, h.y, k), r: 25, t: mix(.08, h.t, k) }; },
    ui: (s) => $$('#res li').forEach((li, i) => li.classList.toggle('hit', i === 1 && s > 2)) },
  { id: 'ice', name: 'הדחה', dur: 9, dust: .25, title: 'הקרח עולה', say: 'קו הקרח מטפס מלמטה. מי שלא התחמם מספיק נבלע בו וקופא.', where: 'פרק 1, שאלה 1 מתוך 3', left: (s) => (s > 5 ? 'נשארו 24' : '30 שחקנים'),
    main: () => SUN, floor: (s) => ({ ...FLOOR, y: 2430 - 218 * step(1, 4.8, s), a: .84 }),
    p: (i, s) => { const h = height(i), f = RANK[i] >= 24 && s > (RANK[i] < 27 ? 3.5 : 2.2); return { ...h, y: h.y + (f ? 14 : 0), r: 25, t: f ? 0 : h.t, l: f ? .8 : 1, dimName: f ? .5 : 1 }; },
    ui: (s) => { txt($('#icet'), s > 5 ? 'שישה קפאו' : 'הקרח עולה'); txt($('#icep'), s > 5 ? 'הם ימשיכו לשחק בשאלות הקבוצתיות.' : 'מי שרחוק מהתשובה נשאר למטה.'); } },
  // בקרח מילות החום הפוכות: ככל שמתקרבים נעשה קר יותר (services/teams.js, BANDS)
  { id: 'teams', name: 'אש נגד קרח', dur: 12, dust: .5, title: 'שתי קבוצות, מספר סודי אחד', say: 'הקבוצה המובילה מתקדמת אל המרכז. מי שפוגע ראשון שוטף את המסך.', where: 'סבב 3 מתוך 3', left: (s) => (s > 9 ? 'האש 2, הקרח 1' : 'האש 1, הקרח 1'),
    main: (s) => ({ x: 1600 + [150, 190, 100, 270][s > 9 ? 3 : s > 6 ? 2 : s > 3 ? 1 : 0], y: 470, r: s > 9 ? 700 : 480, t: 1, n: 2.2, g: 380 }),
    floor: (s) => ({ x: -[150, 90, 190, 420][s > 9 ? 3 : s > 6 ? 2 : s > 3 ? 1 : 0], y: 470, r: 480, t: 0, n: 2.2, g: 340, a: 1 }),
    p: () => hide,
    ui: (s) => {
      const hit = s > 9; $$('#tsec b').forEach((b, i) => txt(b, hit ? '969'[i] : '?')); $('#tsec').style.color = hit ? '#FFB23E' : '';
      txt($('#tf'), hit ? 'משה ניחש 969' : s > 6 ? 'דוד ניחש 910, רותח' : s > 1 ? 'משה ניחש 700, חם' : ''); txt($('#ti'), s > 3 ? 'לוי ניחש 800, קר' : s > 2 ? 'חיים ניחש 300, חם' : '');
      txt($('#tn'), hit ? 'פגיעה. הסבב לקבוצת האש' : 'האש מחפשת חום, הקרח מחפש קור'); } },
  { id: 'mines', name: 'שדה מוקשים', dur: 14, dust: .3, title: 'תשע תשובות, ארבע מהן מוקשים', say: 'תשובה נכונה נדלקת. מי שעולה על מוקש רואה אותו קופא, ויוצא מהשדה.', where: 'פרק 2, הגמר', left: (s) => (s > 7 ? 'שורדים 3 מתוך 4' : 'שורדים 4'),
    main: () => ({ ...SUN, x: 1300, y: -1340, l: .8 }), floor: () => ({ ...FLOOR, y: 2560, a: 0 }), p: () => hide,
    m: (i, s) => { const t = TURNS.find((k) => k[1] === i), on = t && s > t[0]; return { ...tile(i), r: on ? 104 : 92, t: on && t[3] ? .95 : 0, l: on ? (t[3] ? 1 : 1.55) : .32, a: 1 }; },
    ui: (s) => { const t = TURNS.filter((k) => s > k[0]).pop(), nx = TURNS.find((k) => s <= k[0]); const fresh = t && s - t[0] < 1.5;
      txt($('#mn'), fresh ? (t[3] ? `${t[2]} בחר ${TILES[t[1]]}. נכון` : `${t[2]} עלה על מוקש`) : nx ? `התור של ${nx[2]}` : 'כל התשובות נמצאו חוץ מאחת'); } },
  { id: 'boom', name: 'שאלת הבום', dur: 16, dust: .6, title: 'הגמר', say: 'כל ניחוש צובע את הכדור הגדול. אין רמז למעלה או למטה, רק חם וקר.', where: 'פרק 1, שאלת הבום', left: () => '3 בגמר',
    main: (s) => { const g = last(s); return { x: 800, y: 440, r: 190 + (g && s - g[0] < .35 ? 10 : 0), t: g ? heat(pct(g[2])) : .08 }; }, floor: () => hide,
    p: (i, s) => { const f = FINAL.findIndex((k) => k[0] === i); if (f < 0) return hide; const g = last(s, f); const act = last(s)?.[1] === f; return { x: FINAL[f][1], y: 730, r: act ? 44 : 36, t: g ? heat(pct(g[2])) : .08, l: act ? 1.1 : .75, big: g ? `${g[2]}, ${word(pct(g[2]))}` : 'מקיש' }; },
    ui: (s) => { const g = last(s); txt($('#bg b'), g ? g[2] : '?'); txt($('#bg span'), g ? word(pct(g[2])) : ''); } },
  { id: 'win', name: 'בום', dur: 10, dust: 1, title: 'בום', say: 'פגיעה מדויקת. האש שוטפת את המסך, ומתוכה עולה המנצח.', where: '', left: () => '',
    main: (s) => (s < 2.6 ? { x: 800, y: 440, r: 1250, t: 1, b: 1, fast: 1 } : { x: 800, y: 1190, r: 640, t: 1, n: 1.5 }), floor: () => hide, p: () => hide,
    ui: (s) => { const e = calm.matches ? 0 : step(.25, .6, s) * (1 - step(2.5, 2.9, s)), w = calm.matches ? 1 : step(3.4, 4.2, s); $('#bang').style.cssText = `opacity:${e};transform:scale(${mix(.94, 1, e)})`; $('#winner').style.cssText = `opacity:${w};transform:translateY(${(1 - w) * 14}px)`; } },
];
function last(s, f) { return GUESS.filter((g) => s > g[0] && (f === undefined || g[1] === f)).pop(); }

// ---------- מצב ----------
const names = $('#names'); names.innerHTML = NAMES.map((n) => `<span>${n}</span>`).join('');
const tags = [...names.children], base = { x: 800, y: 450, r: 20, t: 0, l: 1, a: 1, b: 0, n: 1, g: 0 };
const mk = (id, rate, o) => ({ id, rate, i: o, c: null });
const floor = mk('floor', 3.4, .4), mainO = mk('main', 4, 0), P = NAMES.map((_, i) => mk(i, 4.2 + wob(i, 5) * 2.2, i + 1.7)), M = TILES.map((_, i) => mk(i, 6, i * 1.3 + 40));
const order = [mainO, ...P, floor, ...M];
let cur = 0, s = 0, clock = 0, playing = !calm.matches, D = 1, K = 1, ox = 0, oy = 0, CW = 0, CH = 0, q = 1, slow = 0, dust = 0, prev = 0;
const goal = (o) => { const c = S[cur]; return o === mainO ? c.main(s) : o === floor ? c.floor(s) : P.includes(o) ? c.p(o.id, s) : c.m ? c.m(o.id, s) : hide; };
function size() {
  const b = $('#screen').getBoundingClientRect(); CW = b.width; CH = b.height; K = Math.min(CW / 1600, CH / 900); ox = (CW - 1600 * K) / 2; oy = (CH - 900 * K) / 2;
  D = Math.min(devicePixelRatio || 1, 1.5, 2000 / CW) * q; cv.width = Math.round(CW * D); cv.height = Math.round(CH * D); gl?.viewport(0, 0, cv.width, cv.height);
  $('#stage').style.transform = `translate(${ox}px,${oy}px) scale(${K})`;
}
function draw(o) {
  const c = o.c; if (c.a < .01 || c.r < .5) return;
  const R = c.r * K * D, x = (c.x * K + ox) * D, y = (c.y * K + oy) * D, G = (c.g || c.r) * K * D, e = R + G * 1.6 + 2;
  if (x + e < 0 || y + e < 0 || x - e > cv.width || y - e > cv.height) return;
  const u = orbP.u; gl.uniform4f(u.uQ, x / cv.width * 2 - 1, 1 - y / cv.height * 2, e / cv.width * 2, e / cv.height * 2);
  gl.uniform2f(u.uC, x, y); gl.uniform2f(u.uRes, cv.width, cv.height);
  for (const [k, v] of [['uR', R], ['uT', c.t], ['uS', clock + 12], ['uB', c.b], ['uL', c.l], ['uA', c.a], ['uG', G], ['uN', c.n], ['uI', o.i]]) gl.uniform1f(u[k], v);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
}
function inside(el, o, dy) { el.style.transform = `translate(${o.c.x}px,${o.c.y + dy}px) translateY(-50%)`; }
function frame(now) {
  const dt = Math.min(.05, (now - prev) / 1000 || .016); prev = now;
  slow = clamp(slow + (dt > .026 ? 1 : -1), 0, 40); if (slow === 40 && q > .45) { q *= .78; slow = 0; size(); }
  if (!calm.matches) clock += dt;
  if (playing) { s += dt; if (s > S[cur].dur) return go(cur + 1), requestAnimationFrame(frame); }
  const c = S[cur]; dust = mix(dust, c.dust, 1 - Math.exp(-dt * 1.5));
  for (const o of order) {
    const g = { ...base, ...(o.c ? { x: o.c.x, y: o.c.y, r: o.c.r, t: o.c.t, n: o.c.n, g: o.c.g } : {}), ...goal(o) }; if (!('g' in goal(o))) g.g = g.r;
    if (!('n' in goal(o)) && g.a) g.n = 1; o.t = g;
    // כדור שמופיע מאפס מופיע במקומו, ולא טס לשם
    if (!o.c || calm.matches || (o.c.a < .02 && g.a > 0 && cur !== 0)) { o.c = { ...g, a: calm.matches ? g.a : 0 }; }
    const e = calm.matches ? 1 : 1 - Math.exp(-dt * (g.fast ? 9 : o.rate));
    for (const k of ['x', 'y', 't', 'l', 'a', 'b', 'n']) o.c[k] = mix(o.c[k], g[k], e);
    for (const k of ['r', 'g']) o.c[k] = Math.exp(mix(Math.log(Math.max(1, o.c[k])), Math.log(Math.max(1, g[k])), e));   // קצב שינוי אחיד לעין
  }
  if (orbP) {
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(dustP.p); gl.uniform4f(dustP.u.uQ, 0, 0, 1, 1); gl.uniform2f(dustP.u.uRes, cv.width, cv.height); gl.uniform1f(dustP.u.uT, dust); gl.uniform1f(dustP.u.uS, clock + 12); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.useProgram(orbP.p); order.forEach(draw);
  }
  P.forEach((o, i) => { const t = tags[i], g = o.t; t.style.opacity = o.c.a * (g.dimName ?? 1); if (o.c.a < .02) return;
    const h = g.big ? `${NAMES[i]}<small>${g.big}</small>` : NAMES[i]; if (o.h !== h) { t.innerHTML = o.h = h; t.classList.toggle('big', !!g.big); }
    t.style.transform = `translate(${o.c.x}px,${o.c.y + o.c.r + 9}px) translateX(-50%)`; });
  inside($('#joined'), mainO, 4); inside($('#clock'), mainO, 4); inside($('#bg'), mainO, 6);
  c.ui(s); txt($('#where'), c.where); txt($('#left'), c.left(s));
  requestAnimationFrame(frame);
}

// ---------- שליטה ----------
$('#tabs').innerHTML = S.map((c, i) => `<button data-i="${i}">${c.name}</button>`).join('');
function go(i) {
  cur = (i + S.length) % S.length; s = calm.matches || !playing ? S[cur].dur * .8 : 0;
  $$('section').forEach((e) => e.classList.toggle('on', e.dataset.s === S[cur].id)); $('#screen').classList.toggle('over', S[cur].id === 'win');
  $$('#tabs button').forEach((b, k) => b.toggleAttribute('aria-current', k === cur)); txt($('#st'), S[cur].title); txt($('#sp'), S[cur].say);
}
const toggle = () => { playing = !playing; $('#play').textContent = playing ? 'השהיה' : 'הפעלה'; };
$('#tabs').onclick = (e) => { const b = e.target.closest('button'); if (b) go(+b.dataset.i); };
$('#next').onclick = () => go(cur + 1); $('#prev').onclick = () => go(cur - 1); $('#play').onclick = toggle;
$('#full').onclick = () => { const f = document.fullscreenElement ? document.exitFullscreen() : $('#screen').requestFullscreen?.(); f?.catch?.(() => {}); };
addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft') go(cur + 1); else if (e.key === 'ArrowRight') go(cur - 1); else if (e.key === ' ' && e.target.tagName !== 'BUTTON') { e.preventDefault(); toggle(); } });
new ResizeObserver(size).observe($('#screen'));
if (!playing) $('#play').textContent = 'הפעלה';
size(); go(0); requestAnimationFrame(frame);
// לבדיקות בלבד
window.__game = { set: (i, t) => { playing = true; go(i); s = t; playing = false; }, scenes: S.map((c) => c.id) };
}
