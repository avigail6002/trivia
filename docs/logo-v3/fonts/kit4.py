import math,random,glob
from fontTools.ttLib import TTFont
from fontTools.pens.recordingPen import DecomposingRecordingPen
from shapely.geometry import Polygon,Point,MultiPoint,LineString,box
from shapely.ops import unary_union,triangulate
from shapely import affinity as A
R=random.Random(7)
def fpath(n,sub):
    d=glob.glob(f'fonts/s-{n}/package/files/*-{sub}-*-normal.woff2')
    if n.endswith('-hebrew'): d=[x for x in d if f'-hebrew-{sub}-' in x]
    d=[x for x in d if '-ext-' not in x]
    return max(d,key=lambda x:int(x.split('-')[-2]))
_c={}
def glyph(font,ch):
    k=(font,ch)
    if k in _c:return _c[k]
    f=TTFont(fpath(font,'hebrew' if ord(ch)>0x500 else 'latin'));gs=f.getGlyphSet();nm=f.getBestCmap()[ord(ch)]
    p=DecomposingRecordingPen(gs);gs[nm].draw(p);u=f['head'].unitsPerEm
    cs=[];cur=[]
    def q(a,b,c,n=14):return [((1-t)**2*a[0]+2*(1-t)*t*b[0]+t*t*c[0],(1-t)**2*a[1]+2*(1-t)*t*b[1]+t*t*c[1]) for t in [i/n for i in range(1,n+1)]]
    def cu(a,b,c,d,n=18):return [tuple((1-t)**3*a[i]+3*(1-t)**2*t*b[i]+3*(1-t)*t*t*c[i]+t**3*d[i] for i in (0,1)) for t in [i/n for i in range(1,n+1)]]
    for op,a in p.value:
        if op=='moveTo':cur=[a[0]]
        elif op=='lineTo':cur.append(a[0])
        elif op=='curveTo':cur+=cu(cur[-1],*a)
        elif op=='qCurveTo':
            pts=list(a)
            if pts[-1] is None:
                pts=pts[:-1];s=((pts[-1][0]+pts[0][0])/2,(pts[-1][1]+pts[0][1])/2);cur=[s];pts.append(s)
            off=pts[:-1]
            for i,o in enumerate(off):
                e=pts[-1] if i==len(off)-1 else ((o[0]+off[i+1][0])/2,(o[1]+off[i+1][1])/2)
                cur+=q(cur[-1],o,e)
        elif op in('closePath','endPath'):
            if len(cur)>2:cs.append(cur)
    g=Polygon()
    ar=lambda c:sum(a[0]*b[1]-b[0]*a[1] for a,b in zip(c,c[1:]+c[:1]))
    if cs:
        sg=ar(max(cs,key=lambda c:abs(ar(c))))>0
        g=unary_union([Polygon(c).buffer(0) for c in cs if (ar(c)>0)==sg]).difference(unary_union([Polygon(c).buffer(0) for c in cs if (ar(c)>0)!=sg]))
    g=A.scale(g,1/u,-1/u,origin=(0,0));_c[k]=(g,gs[nm].width/u);return _c[k]
def put(font,ch,x,y,h=None,size=None):
    """האות כך שהקצה השמאלי ב-x, הבסיס ב-y; h = גובה בפועל"""
    g,_=glyph(font,ch);b=g.bounds
    s=size or h/(b[3]-b[1]);g=A.scale(g,s,s,origin=(0,0));b=g.bounds
    return A.translate(g,x-b[0],y-(b[3] if h else 0))
def word(font,txt,xr,y,size,gap):
    """מימין לשמאל, מתחיל בקצה הימני xr"""
    out=[]
    for ch in txt:
        g=put(font,ch,0,y,size=size);b=g.bounds;g=A.translate(g,xr-b[2],0);out.append(g);xr=g.bounds[0]-gap
    return out
def d(g,p=1):
    if g.is_empty:return ''
    gs=getattr(g,'geoms',[g]);o=''
    for q in gs:
        if q.geom_type!='Polygon':continue
        q=q.simplify(.08)
        for r in [q.exterior,*q.interiors]:
            c=list(r.coords)[:-1];o+='M'+'L'.join(f'{x:.{p}f} {y:.{p}f}' for x,y in c)+'Z'
    return o
def tongue(x,y,ang,L,W,curl=.5,s=0,n=36):
    """לשון להבה: שדרה מתעקלת, רחבה למטה וחדה בקצה. ang במעלות (90=למעלה)"""
    a=math.radians(ang);px,py=x,y;l=[];r=[]
    for i in range(n+1):
        t=i/n;aa=a+curl*math.sin(t*math.pi*1.15+s)*1.1
        w=W/2*((1-t)**1.15)*(1+.55*math.sin(min(1,t*1.5)*math.pi))
        nx,ny=math.cos(aa+math.pi/2),-math.sin(aa+math.pi/2)
        l.append((px+nx*w,py+ny*w));r.append((px-nx*w,py-ny*w))
        px+=math.cos(aa)*L/n;py-=math.sin(aa)*L/n
    return Polygon(l+r[::-1]).buffer(0)
def fil(g,r):return g.buffer(r,quad_segs=16).buffer(-r,quad_segs=16)
def burst(cx,cy,ro,ri,n=12,rot=0,var=.28,seed=1,sharp=.35):
    q=random.Random(seed);pts=[]
    ks=[1-var*q.random()*(1 if i%2 else .35) for i in range(n)]
    for i in range(n):
        a=rot+i*2*math.pi/n+q.uniform(-.06,.06);b=a+math.pi/n;an=rot+(i+1)*2*math.pi/n
        T=(cx+math.cos(a)*ro*ks[i],cy+math.sin(a)*ro*ks[i]);V=(cx+math.cos(b)*ri,cy+math.sin(b)*ri)
        N=(cx+math.cos(an)*ro*ks[(i+1)%n],cy+math.sin(an)*ro*ks[(i+1)%n]);C=lambda P:(P[0]+(cx-P[0])*sharp,P[1]+(cy-P[1])*sharp)
        def qd(p,c,e):return [tuple((1-t)**2*p[k]+2*(1-t)*t*c[k]+t*t*e[k] for k in(0,1)) for t in [j/8 for j in range(8)]]
        m1=((T[0]+V[0])/2+(cx-(T[0]+V[0])/2)*.13,(T[1]+V[1])/2+(cy-(T[1]+V[1])/2)*.13);m2=((N[0]+V[0])/2+(cx-(N[0]+V[0])/2)*.13,(N[1]+V[1])/2+(cy-(N[1]+V[1])/2)*.13)
        pts+=qd(T,m1,V)+qd(V,m2,N)
    return Polygon(pts).buffer(0)
def shade(c,k):
    r=[int(c[i:i+2],16) for i in(1,3,5)];r=[max(0,min(255,round(v*k if k<1 else v+(255-v)*(k-1)))) for v in r];return '#%02x%02x%02x'%tuple(r)
def mix(a,b,t):
    A_=[int(a[i:i+2],16) for i in(1,3,5)];B=[int(b[i:i+2],16) for i in(1,3,5)];return '#%02x%02x%02x'%tuple(round(x+(y-x)*t) for x,y in zip(A_,B))
def facets(g,step,seed,y0=None,y1=None):
    """פאות קרח: משולשים עם תאורה אקראית-מכוונת. y0→y1 – הופעה הדרגתית"""
    q=random.Random(seed);b=g.bounds;pts=[]
    y=b[1]-step
    while y<b[3]+step:
        x=b[0]-step
        while x<b[2]+step:pts.append(Point(x+q.uniform(-.42,.42)*step,y+q.uniform(-.42,.42)*step*1.3));x+=step
        y+=step*1.35
    for q0 in getattr(g,'geoms',[g]):
        L=q0.exterior.length;k=int(L/step/1.2);pts+=[q0.exterior.interpolate(i*L/k) for i in range(k)]
    o='';cols=['#ffffff','#d9f6ff','#9fe3ff','#5cc4ff','#2b8cf0','#1557c8','#0b2f86']
    for t in triangulate(MultiPoint(pts)):
        c=t.intersection(g)
        if c.is_empty or c.area<.4:continue
        m=c.centroid;op=1 if y0 is None else max(0,min(1,(m.y-y0)/(y1-y0)))
        if op<=.02:continue
        (x1,a1),(x2,a2),(x3,a3)=list(t.exterior.coords)[:3];v=math.atan2(a2-a1,x2-x1)+math.atan2(a3-a1,x3-x1)
        l=.5+.5*math.sin(v*1.7+m.x*.045-m.y*.03);l=max(0,min(.999,l*.8+q.random()*.2));col=cols[int((1-l)*7*.95)]
        o+=f'<path d="{d(c)}" fill="{col}" fill-opacity="{op*.72:.2f}" stroke="#eaffff" stroke-opacity="{op*.35:.2f}" stroke-width=".5"/>'
    return o
def lg(i,x1,y1,x2,y2,*st):return f'<linearGradient id="{i}" gradientUnits="userSpaceOnUse" x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}">'+''.join(f'<stop offset="{o}" stop-color="{c}"'+(f' stop-opacity="{a[0]}"' if a else '')+'/>' for o,c,*a in st)+'</linearGradient>'
def rg(i,cx,cy,r,*st):return f'<radialGradient id="{i}" gradientUnits="userSpaceOnUse" cx="{cx}" cy="{cy}" r="{r}">'+''.join(f'<stop offset="{o}" stop-color="{c}"'+(f' stop-opacity="{a[0]}"' if a else '')+'/>' for o,c,*a in st)+'</radialGradient>'
def P(g,fill,**k):return f'<path d="{d(g)}" fill="{fill}"'+''.join(f' {a.replace("_","-")}="{v}"' for a,v in k.items())+'/>'
def bevel(g,fill,hi=2.2,lo=2.6,hc='#fff8dc',lc='#5a1503',ho=.85,loo=.6):
    top=g.difference(A.translate(g,-hi*.35,hi));bot=g.difference(A.translate(g,lo*.35,-lo))
    return P(g,fill)+P(bot,lc,fill_opacity=loo)+P(top,hc,fill_opacity=ho)
def svg(w,h,defs,body):return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}"><defs>{defs}</defs>{body}</svg>'
GOLD=[(0,'#fff4c9'),(.28,'#ffd45e'),(.6,'#ff9a1a'),(.85,'#ee5a08'),(1,'#b92c05')]
FIRE=[(0,'#ffcf4a'),(.35,'#ff9410'),(.7,'#f4520a'),(1,'#c4260a')]
