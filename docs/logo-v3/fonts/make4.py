import sys;sys.path.insert(0,'lg5')
from kit4 import *
from shapely.ops import split
import os;F=os.environ.get('F','rubik');SH=float(os.environ.get('SH','0'));FAT=float(os.environ.get('FAT','0'));SV=os.environ.get('SV','1');OUT=os.environ.get('OUT','x');GAP=float(os.environ.get('GAP','15'));HT=float(os.environ.get('HT','250'))
def path(*seg):
    p=[seg[0]]
    for s in seg[1:]:
        a=p[-1]
        if len(s)==2 and not isinstance(s[0],tuple):p.append(s)
        elif len(s)==2:p+=[tuple((1-t)**2*a[i]+2*(1-t)*t*s[0][i]+t*t*s[1][i] for i in(0,1)) for t in [k/24 for k in range(1,25)]]
        else:p+=[tuple((1-t)**3*a[i]+3*(1-t)**2*t*s[0][i]+3*(1-t)*t*t*s[1][i]+t**3*s[2][i] for i in(0,1)) for t in [k/32 for k in range(1,33)]]
    return Polygon(p).buffer(0)
# 7 מצויר ביד: גג קעור קלות, תג חד כמו של ה-ב, רגל מתעקלת שמסתיימת בחיתוך אלכסוני
SEV=path((0,-16),((8,8),(34,8)),((112,14),(214,-4)),(208,34),((158,112),(134,196),(128,286)),(52,300),((56,204),(92,128),(146,68)),((96,72),(56,68)),((34,70),(26,112)),(2,118),((6,60),(0,-16)))
if SV=='2':   # 7 מודרני: גג ישר, קצוות חתוכים בשיפוע, רגל רחבה שמתעקלת בעדינות
    SEV=path((14,-14),(222,-14),(211,44),((156,118),(136,196),(126,300)),(38,300),((48,212),(78,134),(124,62)),(-2,62)).buffer(-4).buffer(8,quad_segs=8).buffer(-4,quad_segs=8)
if SV=='3':   # אותו רעיון עם פינות עגולות
    SEV=path((14,-14),(222,-14),(211,44),((156,118),(136,196),(126,300)),(38,300),((48,212),(78,134),(124,62)),(-2,62)).buffer(-14,join_style=1).buffer(28,quad_segs=12).buffer(-14,quad_segs=12)
def cuts(g,lines):
    ps=[g]
    for l in lines:
        n=[]
        for p in ps:
            for q in getattr(split(p,LineString(l)),'geoms',[p]):
                if q.geom_type=='Polygon':n.append(q)
        ps=n
    return ps
def seven(x,y,h,ice=None,white=False,small=False):
    """ice: גוף הקרח (ברירת מחדל – הכול). פאות ארוכות לאורך הרגל, צד מואר משמאל וצד עמוק מימין"""
    k=h/316;T=lambda g:A.translate(A.scale(g,k,k,origin=(0,0)),x,y+16*k);L=lambda l:[(x+a*k,y+(b+16)*k) for a,b in l]
    S=T(SEV)
    MID=[(196,20),(176,56),(143,104),(116,152),(98,206),(91,262),(88,330)]
    um=lambda v:next((p[0]+(q_[0]-p[0])*(v-p[1])/(q_[1]-p[1]) for p,q_ in zip(MID,MID[1:]) if p[1]<=v<=q_[1]),88)
    BAR=[(-20,30),(40,40),(120,36),(196,20),(240,8)]
    parts=[p for p in cuts(S,[L(BAR),L(MID)])];top=[];lf=[];rt=[]
    for p in parts:
        c=p.centroid;u=(c.x-x)/k;v=(c.y-y)/k-16
        (top if v<30 else lf if (v<44 and u<um(56)) or u<um(max(21,v)) else rt).append(p)
    if small: ct,cl,cr_=[],[],[[(60,190),(200,150)]]
    else:
        ct=[[(52,-20),(30,60)],[(118,-20),(140,60)],[(178,-20),(160,60)]]
        cl=[[(20,30),(48,90)],[(84,30),(104,80)],[(150,30),(110,90)],[(60,110),(150,140)],[(30,196),(130,170)],[(30,214),(120,262)]]
        cr_=[[(140,60),(230,74)],[(110,150),(190,96)],[(90,196),(180,178)],[(80,232),(150,270)]]
    pal=['#ffffff','#dcf7ff','#aee8ff','#74ccff','#3fa6f8','#2380ea','#185fcf','#1242a0','#0c2c78'] if not white else ['#bfe9fd','#9cdcfb','#74c9f8','#4db2f2','#2f97e8','#1d78d8','#155bbd','#103f97','#0a2a6e']
    q=random.Random(5);o='';E=[]
    for grp,cc,base,amp in((top,ct,.0,.2),(lf,cl,.12,.34),(rt,cr_,.55,.38)):
        for p in grp:
            fs=sorted(cuts(p,[L(l) for l in cc]),key=lambda f:f.centroid.y+f.centroid.x*.3)
            for i,f in enumerate(fs):
                v=(f.centroid.y-y)/k-16;t=base+amp*(v/290)+(.17 if i%2 else 0)*(1 if base<.5 else .8)
                o+=P(f.buffer(.35),pal[int(max(0,min(.999,t))*9)]);E.append(f)
    if not small:
        eg=unary_union([f.exterior for f in E]).buffer(.75*k).intersection(S.buffer(-1.5));o+=P(eg,'#ffffff',fill_opacity=.5)
    if ice is not None:pass
    return S,o
def shard(cx,cy,r,a,seed):
    q=random.Random(seed);ps=[(cx+math.cos(a+t)*r*m,cy+math.sin(a+t)*r*m) for t,m in((0,1.5),(1.9+q.uniform(-.2,.2),.6),(3.3,.75),(4.5+q.uniform(-.2,.2),.62))]
    g=Polygon(ps);c=(cx+math.cos(a)*r*.05,cy+math.sin(a)*r*.05);h=Polygon([ps[0],ps[1],c]);h2=Polygon([ps[2],ps[3],c])
    return g,P(g,'#5cc0fb')+P(h,'#eafbff')+P(h2,'#1c62d6')
def star(cx,cy,r,ri,few=False):
    # קרניים לא אחידות, שתיים ארוכות על אלכסון (שמאל-למטה → ימין-למעלה)
    an=[-52,-18,14,48,84,128,163,199,234,268];ln=[1.36,.84,1.0,.74,1.02,1.22,.74,.72,.74,.7];p=[]
    if few:an=[-50,0,48,96,144,196,248];ln=[1.4,1.0,.95,1.0,1.25,.95,.85]
    for i,(a,l) in enumerate(zip(an,ln)):
        b=an[(i+1)%len(an)]+(360 if i==len(an)-1 else 0);m=math.radians((a+b)/2);a=math.radians(a)
        p+=[(cx+math.cos(a)*r*l,cy+math.sin(a)*r*l),(cx+math.cos(m)*ri,cy+math.sin(m)*ri)]
    return Polygon(p)
def optical(font,txt,xr,y,size,gaps):
    """גובה אחיד לכל גופן, עובי נוסף, נטייה קדימה, ופינות מרוככות"""
    ref=put(font,'ם',0,0,size=100).bounds;sz=100*HT/(ref[3]-ref[1]);out=[]
    base=ref[3]*sz/100
    G=[]
    for ch in txt:
        g=put(font,ch,0,y,size=sz);g=A.translate(g,0,-(ref[3]*sz/100))
        if ch=='ו' and os.environ.get('HOOK'):   # ראש קטן ל-ו, כדי שתיקרא מיד
            b_=g.bounds;H_=float(os.environ['HOOK']);tp=g.intersection(box(b_[0],b_[1],b_[2],b_[1]+HT*.25));g=unary_union([g,A.translate(tp.buffer(-1),-H_,0).union(tp).convex_hull.intersection(box(b_[0]-H_,b_[1],b_[2],b_[1]+HT*.25)).buffer(-9).buffer(9,quad_segs=8)])
        if FAT:g=g.buffer(FAT,quad_segs=8)
        g=g.buffer(-4).buffer(8,quad_segs=8).buffer(-4,quad_segs=8)
        g=A.affine_transform(g,[1,-SH,0,1,SH*y,0]);G.append(g)
    prev=None
    for g in G:   # ריווח אופטי: המרחק הקטן ביותר בין צורות סמוכות
        g=A.translate(g,xr-g.bounds[2],0)
        if prev is not None:
            g=A.translate(g,prev.bounds[0]-xr+60,0)
            while g.distance(prev)<GAP or g.intersects(prev):g=A.translate(g,-1.5,0)
        out.append(g);prev=g
    return out
MAR='#2a0710'
def main(mode='dark',parts=False):
    white=mode=='white';small=mode=='small'
    xs=float(os.environ.get('XS','612'));S,ice=seven(xs,60,330,white=white,small=small);by=S.bounds[3]
    w=optical(F,'בום',568,by-3,395,(13,17,0));W=unary_union(w);b=W.bounds
    cx,cy=617,(b[1]+b[3])/2+10
    r=68 if small else 70
    B=[star(cx,cy,r*1.0,r*.52,small),star(cx,cy,r*.74,r*.42,small),star(cx,cy,r*.42,r*.27,small)]
    sh=[] if small else [shard(*a) for a in((796,236,18,-.55,1),(812,288,9,.05,2),(776,318,7,.5,3),(646,386,9,2.0,6))]
    em=[]
    if not small:   # גחלים שעפות מהניצוץ: מוארכות בכיוון התנועה, כל אחת אחרת
        for ex,ey,L_,W_ in((566,96,22,7),(520,66,11,5),(484,112,9,4)):
            a=math.atan2(ey-cy,ex-cx);n=(-math.sin(a),math.cos(a));u=(math.cos(a),math.sin(a))
            em.append(Polygon([(ex+u[0]*L_*.45,ey+u[1]*L_*.45),(ex+n[0]*W_*.5,ey+n[1]*W_*.5),(ex-u[0]*L_*.75,ey-u[1]*L_*.75),(ex-n[0]*W_*.5,ey-n[1]*W_*.5)]))
    # הפגיעה נוגסת ברגל של ה-7, וסדקים קצרים
    cr=[]
    if not small:   # סדקים מתפצלים מנקודת הפגיעה בשפת הרגל
        ix=max(x for x,y in LineString([(cx,cy+4),(cx+200,cy+4)]).intersection(S).coords[:1])-1;iy=cy+4
        def crack(pts,w0):
            l=[];r_=[];n=len(pts)-1
            for i,(x,y) in enumerate(pts):
                p0=pts[max(0,i-1)];p1=pts[min(n,i+1)];q_=math.hypot(p1[0]-p0[0],p1[1]-p0[1]);nx,ny=-(p1[1]-p0[1])/q_,(p1[0]-p0[0])/q_;w=w0*(1-i/n)/2+.3;l.append((x+nx*w,y+ny*w));r_.append((x-nx*w,y-ny*w))
            return Polygon(l+r_[::-1]).buffer(0)
        cr=[crack([(ix,iy),(ix+16,iy-9),(ix+27,iy-7),(ix+46,iy-27),(ix+62,iy-31)],7),crack([(ix,iy),(ix+14,iy+8),(ix+22,iy+22),(ix+38,iy+31),(ix+44,iy+47)],7),crack([(ix+16,iy-9),(ix+22,iy-24),(ix+34,iy-36)],3.6),crack([(ix+22,iy+22),(ix+19,iy+36),(ix+23,iy+48)],3)]
    top='#ffc94a' if not white else '#f59a00'
    defs=rg('a',cx,cy,520,(0,'#fff0b0' if not white else '#ffb31a'),(.12,'#ffdc72' if not white else '#f9a10a'),(.32,'#ffb02a'),(.66,'#ff8516'),(1,'#f2560e'))+rg('h',cx,cy,150,(0,'#ffb02e',.55),(.45,'#ff5a0a',.2),(1,'#ff2a00',0))+rg('b1',cx,cy,r*1.42,(0,'#ffa800'),(.5,'#ff6a00'),(1,'#e02808'))+rg('b2',cx,cy,r,(0,'#fff3a8'),(.7,'#ffc42a'),(1,'#ff930a'))+lg('v',0,b[1],0,b[3],(0,'#ffb347',.28 if not white else .1),(.45,'#ff9a1a',0),(1,'#d23600',.55))
    k=8 if not small else 10;J=dict(join_style=1,quad_segs=10)
    fill=lambda g:unary_union([Polygon(q.exterior,[i for i in q.interiors if Polygon(i).area>900]) for q in getattr(g,'geoms',[g])])
    C=fill(unary_union([S,*w,B[0]]).buffer(k+3,**J).buffer(-3,**J));CB=B[0].buffer(5 if not small else 6,join_style=1).intersection(C)
    CW=w[0].buffer(4.5 if not small else 6,**J).intersection(CB.buffer(1))
    C2=unary_union([g.buffer(5) for g,_ in sh]+[g.buffer(3.5) for g in em]) if sh else Polygon()
    rim=S.difference(A.translate(S,4,1.5)).intersection(Point(cx,cy).buffer(170)).difference(CB)
    hot=[g.difference(A.translate(g,-3.6,0)) for g in w]
    line=P(C,MAR)+(P(C2,MAR) if sh else '')
    G={'glow':'' if white else f'<circle cx="{cx}" cy="{cy:.0f}" r="150" fill="url(#h)"/>','line':line,
     'seven':ice+bevel(S,'none',2.6,2.6,'#ffffff','#061c58',.75,.55)+''.join(P(c.intersection(S),'#0c2a70') for c in cr)+P(rim,'#ffb340',fill_opacity=.85),
     'burst':P(CB,MAR)+P(B[0],'url(#b1)')+P(B[1],'url(#b2)')+P(B[2],'#fffdf2'),
     'word':''.join(P(g,'url(#a)')+P(g,'url(#v)')+bevel(g,'none',2.4,2.6,'#fff6cf','#7a1a02',.85,.45)+P(h_,'#fff3b0',fill_opacity=o_) for g,h_,o_ in zip(w,hot,(.95,.6,.38))),
     'bits':''.join(x for _,x in sh)+''.join(P(g,c) for g,c in zip(em,('#ffd45e','#ff8a1a','#ffb52a')))}
    body=''.join(f'<g id="{n_}">{G[n_]}</g>' for n_ in('glow','line','seven','word','burst','bits'))
    if mode in('seven','sevenbg'):
        C=fill(unary_union([S,B[0]]).buffer(k+3,**J).buffer(-3,**J));CB=B[0].buffer(5,join_style=1).intersection(C)
        G['line']=P(C,MAR)+P(C2,MAR);G['burst']=P(CB,MAR)+P(B[0],'url(#b1)')+P(B[1],'url(#b2)')+P(B[2],'#fffdf2')
        core=''.join(f'<g id="{n_}">{G[n_]}</g>' for n_ in('line','seven','burst','bits'))
        if mode=='seven':
            u=unary_union([C,C2]).bounds;return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{u[0]-6:.0f} {u[1]-6:.0f} {u[2]-u[0]+12:.0f} {u[3]-u[1]+12:.0f}"><defs>{defs}</defs>{core}</svg>'
        import shapely;mc=shapely.minimum_bounding_circle(unary_union([C,C2]));mx,my=mc.centroid.coords[0];z=236/math.sqrt(mc.area/math.pi)
        defs+=lg('t',0,0,512,512,(0,'#16264f'),(.5,'#241435'),(1,'#5a1420'))+rg('hh',cx,cy,250,(0,'#ffb02e',.55),(1,'#ff2a00',0))
        return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><defs>{defs}</defs><rect width="512" height="512" fill="url(#t)"/><g transform="translate(256 256) scale({z:.4f}) translate({-mx:.1f} {-my:.1f})"><circle cx="{cx}" cy="{cy:.0f}" r="250" fill="url(#hh)"/>{core}</g></svg>'
    if mode=='mono':
        ST=star(cx,cy,r,r*.52,True);gap=ST.buffer(8,join_style=1);body=P(w[0],'#111')+P(unary_union(w[1:]),'#111')+P(S.difference(gap),'#111')+P(ST.difference(w[0].buffer(8)),'#111')
    m=16;v=(b[0]-m,min(S.bounds[1],100)-m-4,S.bounds[2]-b[0]+2*m,by-min(S.bounds[1],100)+2*m+4)
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{v[0]:.0f} {v[1]:.0f} {v[2]:.0f} {v[3]:.0f}" role="img" aria-label="7-בום"><defs>{defs}</defs>{body}</svg>'
def icon(px=64):
    tiny=px<=20;mid=px<=40
    S,ice=seven(96,14,472,small=True) if tiny else seven(150,44,420,small=mid);cx,cy=150,330;r=104 if mid else 98
    B=[] if tiny else [star(cx,cy,r,r*.52,mid),star(cx,cy,r*.74,r*.42,mid),star(cx,cy,r*.42,r*.27,mid)]
    defs=lg('t',0,0,512,512,(0,'#16264f'),(.5,'#241435'),(1,'#5a1420'))+lg('e',0,0,512,512,(0,'#6fc8ff'),(.5,'#ffb347',.55),(1,'#ff7a1a'))+rg('h',cx,cy,220,(0,'#ffb02e',.55),(1,'#ff2a00',0))+rg('b1',cx,cy,r*1.42,(0,'#ffa800'),(.5,'#ff6a00'),(1,'#e02808'))+rg('b2',cx,cy,r,(0,'#fff3a8'),(1,'#ff930a'))
    bu='' if tiny else P(B[0].buffer(9),'#1a0812')+P(B[0],'url(#b1)')+P(B[1],'url(#b2)')+P(B[2],'#fffdf2')
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><defs>{defs}<clipPath id="q"><rect width="512" height="512" rx="112"/></clipPath></defs><g clip-path="url(#q)"><rect width="512" height="512" fill="url(#t)"/>'+('' if tiny else f'<circle cx="{cx}" cy="{cy}" r="220" fill="url(#h)"/>')+P(S.buffer(11,join_style=1),'#1a0812')+ice+('' if tiny else bevel(S,'none',2.6,2.6,'#fff','#061c58',.75,.5))+bu+('' if mid else '<rect x="5" y="5" width="502" height="502" rx="107" fill="none" stroke="url(#e)" stroke-width="7"/>')+'</g></svg>'
# ---------- 2 משופר: הלהבה צומחת מתוך ה-7 ----------
def two(white=False):
    x,y,h=600,130,420;k=h/316;S,ice=seven(x,y,h,white=white);b=S.bounds;q=lambda u,v:(x+u*k,y+(v+16)*k)
    T=[tongue(*q(u,24),an,L,W,cu) for u,an,L,W,cu in((8,138,74,40,-.55),(36,122,124,54,-.5),(70,114,92,50,-.5),(104,106,176,70,-.45),(140,100,112,56,-.5),(172,94,146,58,-.46),(200,84,80,38,-.55))]
    J=LineString([q(-60,196),q(60,172),q(84,146),(q(104,162)),q(124,120),q(150,130),q(240,92)])
    top=[g for g in cuts(S,[list(J.coords)]) if g.centroid.y<q(0,150)[1] and g.centroid.y<J.interpolate(.5,normalized=True).y+4]
    fire=unary_union(top);FL=fil(unary_union([fire]+T),4);bot=S.difference(fire)
    f2=fil(unary_union([A.translate(A.scale(t,.52,.6,origin=(t.centroid.x,q(0,24)[1])),6,4) for t in T]),4)
    w=optical(F,'בום',x+34*k,b[3]-3,400,(13,17,0));W=unary_union(w);bw=W.bounds
    jx,jy=q(100,142);B=[star(jx,jy,r,r*.5) for r in(46,33,18)]
    C=unary_union([FL,S,*w]).buffer(8)
    defs=lg('a',0,bw[1],0,bw[3],(0,'#ffd873'),(.4,'#ffa51f'),(.75,'#f0620c'),(1,'#c8300a'))+lg('f',0,FL.bounds[1],0,jy+40,(0,'#ff9a12'),(.3,'#f4600a'),(.55,'#ff8f12'),(.8,'#ffc23a'),(1,'#ffe07a'))+lg('g',0,FL.bounds[1]+40,0,y+30,(0,'#ffb52a'),(1,'#ffdf70'))+rg('h',jx,y+60,280,(0,'#ff8a10',.45),(1,'#ff2a00',0))+rg('b1',jx,jy,60,(0,'#ffa800'),(1,'#e02808'))
    body=f'<circle cx="{jx:.0f}" cy="{y+60}" r="280" fill="url(#h)"/>'+P(C,MAR)+f'<g>{ice}</g>'+bevel(S,'none',2.6,2.6,'#fff','#061c58',.7,.5)+P(FL,'url(#f)')+P(f2,'url(#g)',fill_opacity=.9)+f'<path d="{d(J.buffer(1.8).intersection(S))}" fill="#fff"/>'+''.join(bevel(g,'url(#a)') for g in w)+P(B[0],'url(#b1)')+P(B[1],'#ffd45e')+P(B[2],'#fffdf2')
    m=16;v=(bw[0]-m,FL.bounds[1]-m,max(b[2],FL.bounds[2])-bw[0]+2*m,b[3]-FL.bounds[1]+2*m)
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{v[0]:.0f} {v[1]:.0f} {v[2]:.0f} {v[3]:.0f}"><defs>{defs}</defs>{body}</svg>'
if __name__=='__main__':
    for n,m in(('','dark'),('-7bg','sevenbg'),('-7','seven'),('-1w','white'),('-s','small')):open(f'lg6/{OUT}{n}.svg','w').write(main(m))
