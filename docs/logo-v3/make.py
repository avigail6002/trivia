import sys;sys.path.insert(0,'lg5')
from kit import *
F='frank-ruhl-libre'
out={}
# ---------- 1. קר · ניצוץ · חם : המקף הוא הפיצוץ ----------
def l1():
    seven=put('tinos','7',700,330,h=250);b7=seven.bounds
    w=word(F,'בום',560,330,300,14)
    w=[A.translate(g,0,0) for g in w]
    cx,cy=632,232
    W=unary_union(w);b=W.bounds
    B1=burst(cx,cy,100,37,12,.12,.3,5);B2=burst(cx,cy,72,30,12,.12,.3,5);B3=burst(cx,cy,44,20,12,.12,.3,5)
    defs=lg('a',0,b[1],0,b[3],*GOLD)+lg('i',0,b7[1],0,b7[3],(0,'#f2fdff'),(.3,'#a6e6ff'),(.65,'#3f9ff5'),(1,'#1748b8'))+rg('h',cx,cy,190,(0,'#ffb02e',.55),(.5,'#ff5a0a',.16),(1,'#ff2a00',0))+rg('b1',cx,cy,100,(0,'#ffb300'),(.5,'#ff7a00'),(1,'#e52f05'))+rg('b2',cx,cy,72,(0,'#fff6c0'),(.6,'#ffd23c'),(1,'#ff9c0a'))+rg('b3',cx,cy,44,(0,'#ffffff'),(1,'#fff3b8'))
    body=f'<circle cx="{cx}" cy="{cy}" r="190" fill="url(#h)"/>'+''.join(bevel(g,'url(#a)') for g in w)+P(seven,'url(#i)')+facets(seven,30,3)+bevel(seven,'none',2.4,2.6,'#ffffff','#04154a')+P(B1,'url(#b1)')+P(B2,'url(#b2)')+P(B3,'url(#b3)')
    return svg(1000,420,defs,f'<g transform="translate({500-(b[0]+b7[2])/2:.0f} 5)">{body}</g>')
# ---------- 2. ה-7 הגדול: ראש בוער, רגל קפואה ----------
def l2():
    s=put(F,'7',610,480,h=360);b=s.bounds
    # להבות שנמשכות מהפס העליון שמאלה-למעלה
    bw_=b[2]-b[0];T=[tongue(b[0]+bw_*u,b[1]+44,an,L,W,cu) for u,an,L,W,cu in((.07,128,92,48,-.55),(.2,112,150,58,-.5),(.36,104,214,72,-.42),(.53,98,150,60,-.5),(.68,94,186,64,-.44),(.83,86,118,52,-.5),(.94,80,70,36,-.55))]
    top=box(b[0]-5,b[1],b[2]+5,b[1]+70).intersection(s)
    fl=fil(unary_union(T+[top]),5)
    T2=[A.scale(t,.56,.62,origin=(t.centroid.x,b[1]+44)) for t in T];f2=fil(unary_union(T2),5)
    T3=[A.scale(t,.32,.4,origin=(t.centroid.x,b[1]+44)) for t in T];f3=fil(unary_union(T3),3)
    w=word(F,'בום',b[0]+34,480,300,12);W=unary_union(w);bw=W.bounds
    defs=lg('a',0,bw[1],0,bw[3],*GOLD)+lg('s',0,b[1],0,b[3],(0,'#ffe27a'),(.16,'#ffab1f'),(.34,'#f4600a'),(.5,'#d8486a'),(.62,'#5aa8f5'),(.8,'#2f86ee'),(1,'#1748b8'))+lg('f',0,b[1]-150,0,b[1]+60,(0,'#ff8a12'),(.5,'#f4520a'),(1,'#d5300a'))+lg('g',0,b[1]-100,0,b[1]+50,(0,'#ffb01f'),(1,'#ff8a0a'))+lg('k',0,b[1]-60,0,b[1]+50,(0,'#fff0a8'),(1,'#ffd84a'))+rg('h',b[0]+110,b[1]+20,215,(0,'#ff8a10',.45),(1,'#ff2a00',0))+rg('c',b[0]+90,b[3]-30,150,(0,'#3fb0ff',.32),(1,'#1a6bff',0))
    body=f'<circle cx="{b[0]+110}" cy="{b[1]+20}" r="215" fill="url(#h)"/><circle cx="{b[0]+90}" cy="{b[3]-30}" r="150" fill="url(#c)"/>'+P(fl,'url(#f)')+P(f2,'url(#g)')+P(f3,'url(#k)')+''.join(bevel(g,'url(#a)') for g in w)+P(s,'url(#s)')+facets(s,34,11,b[1]+150,b[1]+250)+bevel(s,'none',2.6,2.6,'#fffbe6','#2a0a10',.8,.35)
    return svg(1000,600,defs,f'<g transform="translate({500-(bw[0]+b[2])/2:.0f} 80)">{body}</g>')
# ---------- 3. חותם: טבעת החום ----------
def l3():
    cx,cy,r=300,300,214
    def arc(a0,a1,w0,w1,n=90):
        o=[];i=[]
        for k in range(n+1):
            t=k/n;a=math.radians(a0+(a1-a0)*t);w=w0+(w1-w0)*t;o.append((cx+math.cos(a)*(r+w/2),cy+math.sin(a)*(r+w/2)));i.append((cx+math.cos(a)*(r-w/2),cy+math.sin(a)*(r-w/2)))
        return Polygon(o+i[::-1])
    cols=[(0,'#1748b8'),(.2,'#3f9ff5'),(.4,'#a9e8ff'),(.56,'#ffe9a0'),(.74,'#ffb01f'),(.9,'#f4600a'),(1,'#ff3d0a')]
    def at(t):
        for (a,c),(b,e) in zip(cols,cols[1:]):
            if t<=b:return mix(c,e,(t-a)/(b-a))
        return cols[-1][1]
    N=120;ring='';a0,a1=112,112+300
    for k in range(N):
        t=k/N;w=5+27*t**1.25;ring+=P(arc(a0+(a1-a0)*t,a0+(a1-a0)*min(1,(k+1.35)/N),w,w+.2,3),at(t))
    ea=math.radians(a1);ex,ey=cx+math.cos(ea)*r,cy+math.sin(ea)*r
    s=put('tinos','7',0,0,h=232);b=s.bounds;s=A.translate(s,cx-(b[0]+b[2])/2+4,cy+104-b[3]);b=s.bounds
    B=[burst(ex,ey,q,q*.38,12,.3,.3,9) for q in(74,52,31)]
    w=word(F,'בום',0,0,345,16);W=unary_union(w);bw=W.bounds;w=[A.translate(g,980-bw[2]+0,cy+100-bw[3]) for g in w];W=unary_union(w);bw=W.bounds
    # המילה משמאל לסמל (קריאה מימין: 7 ואז בום)
    dx=0
    defs=lg('a',0,bw[1],0,bw[3],*GOLD)+lg('s',b[0],b[1],b[0]+60,b[3],*GOLD)+rg('d',cx,cy,205,(0,'#241028'),(.7,'#120b1c'),(1,'#0a0a16'))+rg('h',ex,ey,150,(0,'#ffb02e',.6),(1,'#ff2a00',0))+rg('b1',ex,ey,74,(0,'#ffb300'),(.5,'#ff7a00'),(1,'#e52f05'))+rg('b2',ex,ey,52,(0,'#fff6c0'),(1,'#ffa50a'))
    em=f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="url(#d)"/>'+ring+f'<circle cx="{ex:.0f}" cy="{ey:.0f}" r="150" fill="url(#h)"/>'+bevel(s,'url(#s)')+P(B[0],'url(#b1)')+P(B[1],'url(#b2)')+P(B[2],'#fffbe8')
    return svg(1000,560,defs,f'<g transform="translate(435 -20)">{em}</g>'+f'<g transform="translate({480-bw[2]:.0f} -20)">'+''.join(bevel(g,'url(#a)') for g in w)+'</g>')
# ---------- 4. משיכת מכחול אחת ----------
def l4():
    # שדרה של 7 קליגרפי עם רוחב משתנה
    def bz(p,n=40):return [tuple((1-t)**3*p[0][i]+3*(1-t)**2*t*p[1][i]+3*(1-t)*t*t*p[2][i]+t**3*p[3][i] for i in(0,1)) for t in [k/n for k in range(n+1)]]
    bar=bz([(596,214),(660,150),(760,206),(880,150)]);leg=bz([(880,150),(800,236),(716,330),(700,476)])
    def stroke(sp,wf):
        l=[];r=[];n=len(sp)-1
        for i,(x,y) in enumerate(sp):
            a=sp[max(0,i-1)];b=sp[min(n,i+1)];q=math.hypot(b[0]-a[0],b[1]-a[1]) or 1;nx,ny=-(b[1]-a[1])/q,(b[0]-a[0])/q;w=wf(i/n)/2;l.append((x+nx*w,y+ny*w));r.append((x-nx*w,y-ny*w))
        return Polygon(l+r[::-1]).buffer(0)
    S=fil(unary_union([stroke(bar,lambda t:10+62*math.sin(math.pi*min(1,.12+t*.62))**1.1),stroke(leg,lambda t:52*(1-t)**.55*(1+.35*math.sin(t*math.pi))+3)]),9)
    T=[tongue(700,196,176,330,70,-.34),tongue(720,176,166,240,62,-.5),tongue(700,214,186,210,54,-.42),tongue(790,172,152,170,54,-.6),tongue(850,160,138,96,40,-.6)]
    fl=fil(unary_union(T+[stroke(bar,lambda t:50*math.sin(math.pi*(.1+t*.8)))]),7)
    f2=fil(unary_union([A.scale(t,.62,.5,origin=(t.bounds[2]-10,t.centroid.y)) for t in T]),4)
    w=word(F,'בום',668,474,300,10);W=unary_union(w);bw=W.bounds
    drop=Polygon([(700+26*math.sin(a)*math.sin(a/2)**1.6*1.05,520-30*math.cos(a)) for a in [i*2*math.pi/60 for i in range(60)]]).buffer(0)
    drop=A.rotate(drop,0)
    defs=lg('a',0,bw[1],0,bw[3],*GOLD)+lg('s',0,140,0,476,(0,'#fff0a8'),(.14,'#ffc233'),(.34,'#ff7a0a'),(.5,'#ff9a5a'),(.62,'#a9dcff'),(.8,'#3f9ff5'),(1,'#1a56d8'))+lg('f',360,0,840,0,(0,'#e2380a'),(.45,'#f4600a'),(1,'#ffa51c'))+lg('g',480,0,840,0,(0,'#ff9a0a'),(1,'#ffe06a'))+rg('h',620,170,250,(0,'#ff8a10',.42),(1,'#ff2a00',0))+rg('dr',692,512,40,(0,'#ffffff'),(.45,'#9fe3ff'),(1,'#1a6bff'))
    body='<circle cx="620" cy="170" r="250" fill="url(#h)"/>'+P(fl,'url(#f)')+P(f2,'url(#g)')+''.join(bevel(g,'url(#a)') for g in w)+bevel(S,'url(#s)',3,2,'#ffffff','#3a1020',.7,.25)+P(drop,'url(#dr)')
    return svg(1000,640,defs,f'<g transform="translate({500-(min(bw[0],fl.bounds[0])+900)/2:.0f} 50)">{body}</g>')
# ---------- 5. הלב של ה-ם: המילה עצמה מתפוצצת ----------
def l5():
    w=word('suez-one','בום',560,430,380,10);W=unary_union(w);bw=W.bounds
    mem=w[2];hole=Polygon(max((i for q in getattr(mem,'geoms',[mem]) for i in q.interiors),key=lambda r:Polygon(r).area));c=hole.centroid;hb=hole.bounds;hr=min(hb[2]-hb[0],hb[3]-hb[1])*.62;cx,cy=c.x,c.y
    s=put('suez-one','7',bw[2]+34,430,h=bw[3]-bw[1]+40);s=A.translate(s,0,bw[3]-s.bounds[3]);b=s.bounds
    q=random.Random(4);cr=[]
    for k in range(11):
        a=k*2*math.pi/11+q.uniform(-.15,.15);L=q.uniform(95,150);p=[(cx,cy)]
        for j in range(1,6):t=j/5;p.append((cx+math.cos(a+q.uniform(-.09,.09))*L*t,cy+math.sin(a+q.uniform(-.09,.09))*L*t))
        n=len(p);l=[];r=[]
        for i,(x,y) in enumerate(p):
            ww=3.4*(1-i/(n-1));nx,ny=-math.sin(a),math.cos(a);l.append((x+nx*ww,y+ny*ww));r.append((x-nx*ww,y-ny*ww))
        cr.append(Polygon(l+r[::-1]).buffer(0))
    C=unary_union(cr);B=[burst(cx,cy,q2,q2*.4,14,.2,.35,3) for q2 in(hr*1.28,hr*.92,hr*.56)]
    defs=rg('a',cx,cy,470,(0,'#fff2b0'),(.2,'#ffcf4a'),(.45,'#ff8a10'),(.72,'#e8480a'),(1,'#a3240a'))+lg('s',0,b[1],0,b[3],(0,'#ffb01f'),(.4,'#e8520a'),(.58,'#7aa8e8'),(1,'#1748b8'))+rg('h',cx,cy,200,(0,'#ffb02e',.6),(.5,'#ff5a0a',.18),(1,'#ff2a00',0))+rg('b1',cx,cy,hr*1.28,(0,'#ffb300'),(.55,'#ff7a00'),(1,'#e52f05',.9))+rg('b2',cx,cy,hr*.92,(0,'#fff6c0'),(1,'#ffa50a'))
    body=f'<circle cx="{cx:.0f}" cy="{cy:.0f}" r="200" fill="url(#h)"/>'+''.join(bevel(g.difference(C),'url(#a)') for g in w)+P(C.intersection(W),'#fff3b0',fill_opacity=.9)+P(s,'url(#s)')+facets(s,38,6,b[1]+110,b[1]+200)+bevel(s,'none',3,2.6,'#fffbe6','#2a0a10',.75,.35)+P(B[0],'url(#b1)')+P(B[1],'url(#b2)')+P(B[2],'#fffdf0')
    return svg(1000,520,defs,f'<g transform="translate({500-(bw[0]+b[2])/2:.0f} 0)">{body}</g>')
for i,f in enumerate((l1,l2,l3,l4,l5),1):open(f'lg5/v1-{i}.svg','w').write(f())
