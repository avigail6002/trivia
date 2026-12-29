from st import *
import st
# ---------- שקדייה ----------
def flower(size,mats):
    pet,cen,fil,ant=mats;root=[]
    empt=link(bpy.data.objects.new('fl',None))
    for i in range(5):
        a=i*72+st.R.uniform(-5,5);n=12;k=11;v=[];f=[];cup=st.R.uniform(.25,.5)
        for r in range(n+1):
            t=r/n;w=.56*math.sin(math.pi*(.06+.80*t**.72))**.8*(1-.0*t)
            if t>.93:w*=.96
            for j in range(k):
                s=j/(k-1)*2-1;notch=.10*max(0,1-abs(s)*3)*max(0,t-.75)*4
                y=.06+t*(1-.10*s*s*t)-notch
                z=cup*t*t*.75-.10*math.sin(t*3)+.10*s*s*t+.035*math.sin(s*7+i)*t+.02*math.sin(t*11+i*2)
                v.append((s*w,y,z))
        for r in range(n):
            for j in range(k-1):q=r*k+j;f.append((q,q+1,q+k+1,q+k))
        o=mesh('petal',v,f,pet,sub=1);o.rotation_euler=(0,0,math.radians(a));o.parent=empt
    c=ball(.10,cen,(0,0,.02),seg=16);c.parent=empt
    for i in range(22):
        a=st.R.uniform(0,6.28);l=st.R.uniform(.28,.46);sp=st.R.uniform(.12,.34)
        p=(math.cos(a)*sp,math.sin(a)*sp,l);t=tube([(0,0,.03),(p[0]*.45,p[1]*.45,l*.55),p],.007,fil,res=2);t.parent=empt
        b=ball(.024,ant,p,seg=10,sc=(1,1,1.4));b.parent=empt
    empt.scale=(size,)*3;return empt
def petalmat():
    m=mat('pet',(1,.90,.93),.45,sss=.35,sssc=(1,.5,.55),sheen=.2);nt=m.node_tree;b=nt.nodes['Principled BSDF']
    tc=nt.nodes.new('ShaderNodeTexCoord');s=nt.nodes.new('ShaderNodeVectorMath');s.operation='LENGTH';nt.links.new(tc.outputs['Object'],s.inputs[0])
    r=nt.nodes.new('ShaderNodeValToRGB');r.color_ramp.elements[0].position=.10;r.color_ramp.elements[0].color=(.70,.07,.22,1);r.color_ramp.elements[1].position=.60;r.color_ramp.elements[1].color=(1,.70,.80,1)
    e=r.color_ramp.elements.new(.95);e.color=(1,.91,.94,1);nt.links.new(s.outputs['Value'],r.inputs[0]);nt.links.new(r.outputs[0],b.inputs['Base Color']);return m
def branch(dense=1):
    bark=mat('bark',(.055,.030,.020),.8,col2=(.16,.10,.075),nscale=9,bump=.9,bscale=22)
    ms=(petalmat(),mat('cen',(.55,.05,.16),.5),mat('fil',(1,.80,.86),.5),mat('ant',(1,.55,.08),.5))
    bud=mat('bud',(.85,.28,.45),.45,sss=.3,col2=(1,.62,.72),nscale=3);sep=mat('sep',(.30,.07,.06),.6);lf=mat('lf',(.16,.32,.05),.4,sss=.15,sssc=(.3,1,.1),col2=(.28,.45,.09))
    main=[(-4.6,.5,.7),(-3,.2,1.15),(-1.6,0,1.25),(-.3,-.1,1.75),(1,0,1.85),(2.3,.1,2.35),(3.3,.2,2.5)]
    B=[(main,.095,[1.5,1.3,1.1,.9,.7,.5,.25]),([(-2.2,.1,1.2),(-1.6,-.2,1.75),(-1.3,-.3,2.3),(-.7,-.3,2.75)],.05,[1.2,1,.7,.3]),
       ([(-.2,-.1,1.75),(.5,-.4,1.35),(1.2,-.5,1.1),(1.9,-.6,.62)],.048,[1.2,1,.7,.3]),([(-3.3,.2,1.1),(-2.8,-.3,.75),(-2.2,-.5,.55),(-1.5,-.6,.2)],.045,[1.2,1,.7,.3]),
       ([(1.1,0,1.9),(1.5,-.1,2.3),(1.6,-.1,2.8),(2,-.1,3.1)],.04,[1.1,.9,.6,.3])]
    spots=[]
    for pts,r,rd in B:
        s=smooth(pts,10);s2=[(p[0]+.05*noise.noise(Vector(p)*3),p[1],p[2]+.05*noise.noise(Vector(p)*3+Vector((9,0,0)))) for p in s]
        tube(s2,r,bark,[rd[min(len(rd)-1,int(i/10))]*(1-(i%10)/10)+rd[min(len(rd)-1,int(i/10)+1)]*(i%10)/10 for i in range(len(s2))],res=8);spots.append(s2)
    P=[flower(1,ms) for _ in range(3)]
    def place(p,sz,face):
        src=st.R.choice(P);e=link(bpy.data.objects.new('i',None));q=Vector(face).to_track_quat('Z','Y');e.location=p;e.rotation_mode='QUATERNION';e.rotation_quaternion=q@Euler((0,0,st.R.uniform(0,6.28))).to_quaternion();e.scale=(sz,)*3
        for c in src.children:
            n=link(c.copy());n.parent=e
    for li,s2 in enumerate(spots):
        step=5 if li==0 else 5
        for i in range(3 if li else 5,len(s2),step):
            p=Vector(s2[i])
            for _ in range(st.R.choice([1,1,2])):
                d=Vector((st.R.uniform(-1,1),st.R.uniform(-1.5,-.35),st.R.uniform(-.7,1))).normalized();place(p+d*.2,st.R.uniform(.25,.35),d+Vector((0,-.5,0)))
            if st.R.random()<.6:
                d=Vector((st.R.uniform(-1,1),st.R.uniform(-1,.3),st.R.uniform(-.4,1))).normalized();ball(.075,bud,p+d*.22,sc=(1,1,1.35),rot=d.to_track_quat('Z','Y').to_euler(),seg=20);ball(.05,sep,p+d*.15,seg=12)
        p=Vector(s2[-1]);place(p,.34,(0,-1,.4))
        for q in (-.2,.15): leaf(.42,.09,lf,p,(st.R.uniform(-.4,.6),q,st.R.uniform(-1,1)))
    for s in P:
        for c in list(s.children): c.hide_render=True
def shvat(q):
    reset();studio(floor=False,key=2.1,cool=.7,warm=1.1);branch();camera((0,-7.4,1.7),(0,0,1.62),62,2.2,(0,-.3,1.7),z=1.32);render('shvat',q,exp=.25)
def blossom(q):
    reset();studio(floor=False,bokeh=False,key=2.3,cool=.6);branch();camera((0,-7.6,1.7),(0,0,1.62),58,12,(0,-.3,1.7),z=1.25);render('blossom',q,w=1600,h=782,transparent=True,exp=.3)
# ---------- שבעת המינים ----------
def pomegranate(loc,rot,sc,m,mc):
    e=link(bpy.data.objects.new('p',None));o=ball(.5,m,fn=lambda a,t:1+.022*math.cos(a*6)*math.sin(t)**2-.05*max(0,math.cos(t))**6,disp=.03,seg=72);o.parent=e
    for i in range(6):
        a=i*math.pi/3;v=[];f=[]
        for r in range(6):
            t=r/5;w=.085*(1-t**1.6)+.004;R0=.10+.11*t**1.5;z=.43+.23*t
            for j in range(5):
                s=(j/4*2-1)*w/ R0*.95;v.append((R0*math.cos(a+s),R0*math.sin(a+s),z))
        for r in range(5):
            for j in range(4):q=r*5+j;f.append((q,q+1,q+6,q+5))
        x=mesh('cr',v,f,mc,sub=1);x.modifiers.new('so','SOLIDIFY').thickness=.018;x.parent=e
    y=lathe([(.10,.42),(.115,.47),(.105,.5)],mc,24);y.parent=e
    e.location=loc;e.rotation_euler=rot;e.scale=(sc,)*3;return e
def pommats(): return mat('pom',(.42,.018,.018),.3,col2=(.72,.16,.05),nscale=2.2,sss=.1,coat=.35,bump=.06,bscale=60,ramp=(.42,.75)),mat('pc',(.50,.09,.03),.5,col2=(.72,.33,.12),nscale=6)
def halfpom(loc,rot,sc):
    e=link(bpy.data.objects.new('hp',None));sk,_=pommats();fl=mat('fl',(.96,.80,.55),.5,sss=.3);ar=mat('ar',(.62,.006,.022),.08,trans=.55,ior=1.36,sss=0,coat=.6)
    p=[(math.sin(t/20*math.pi/2)*.5,-math.cos(t/20*math.pi/2)*.5) for t in range(21)];o=lathe(p,sk,72);o.parent=e
    o=lathe([(.5,0),(.485,.012),(.455,.0),(.43,-.05),(.0,-.09)],fl,72);o.parent=e
    src=ball(.05,ar,(0,0,-9),sc=(1,1,1),seg=14,fn=lambda a,t:1+.12*math.cos(a*3));src.hide_render=False
    for i in range(330):
        r=.415*math.sqrt((i+.5)/330);a=i*2.39996
        sec=(a%(math.pi/3))/(math.pi/3)
        if abs(sec-.5)>.44 and r>.09: continue
        d=dup(src,(r*math.cos(a),r*math.sin(a),-.035+st.R.uniform(-.012,.03)),(st.R.uniform(-1,1),st.R.uniform(-1,1),st.R.uniform(0,6)),(st.R.uniform(.62,.82),st.R.uniform(.62,.82),st.R.uniform(.85,1.15)));d.parent=e
    e.location=loc;e.rotation_euler=rot;e.scale=(sc,)*3;return e
def grapes(loc,n=70,col=(.045,.012,.07),L=1.25,W=.44,rz=0,seed=1):
    r=random.Random(seed);m=mat('gr',col,.18,col2=(.16,.10,.26),nscale=3.5,sss=.25,sssc=(.6,.1,.5),rough2=.5,ramp=(.4,.7),coat=.2);e=link(bpy.data.objects.new('g',None));src=ball(.115,m,(0,0,-9),seg=28);P=[]
    for _ in range(9000):
        t=r.random();w=W*(1-t)**.6*(.55+.45*min(1,t*5));a=r.uniform(0,6.28);q=math.sqrt(r.random());p=Vector((t*L,w*q*math.cos(a),.115+abs(w*q*math.sin(a))*1.05))
        if all((p-x).length>.185 for x in P):P.append(p)
        if len(P)>=n:break
    for p in P: d=dup(src,p,(r.uniform(0,3),r.uniform(0,3),0),(r.uniform(.92,1.08),r.uniform(.92,1.08),r.uniform(1,1.15)));d.parent=e
    s=tube([(.15,0,.3),(-.1,0,.42),(-.35,.05,.5),(-.5,.1,.62)],.022,mat('stem',(.10,.07,.02),.7),res=4);s.parent=e
    e.location=loc;e.rotation_euler=(0,0,rz);return e
def fig(loc,rot,sc,m):
    p=smooth([(0,0),(.16,.015),(.29,.13),(.32,.30),(.25,.47),(.13,.61),(.065,.72),(.045,.80),(.03,.83),(0,.835)],6)
    return lathe(p,m,64,loc,rot,sc,fn=lambda a,r,z:r*(1+.018*math.cos(a*11)))
def wheat(loc,rot,sc,m,m2):
    e=link(bpy.data.objects.new('w',None));s=tube([(0,0,-2.6),(.04,0,-1.2),(0,0,0),(-.01,0,.9)],.018,m2,res=3);s.parent=e
    for i in range(22):
        t=i/22;side=i%4;a=side*math.pi/2+.3;d=Vector((math.cos(a),math.sin(a),0))
        k=ball(.075,m,d*(.075*(1-.35*t))+Vector((0,0,.05+t*.92)),(.62,.52,1.55),(d.y*-.32,d.x*.32,a),seg=16,fn=lambda a,t:1+.08*math.cos(a*2));k.parent=e
        top=d*(.10*(1-.35*t))+Vector((0,0,.13+t*.92));l=st.R.uniform(.55,.8);w=tube([top,top+d*.07+Vector((0,0,l*.5)),top+d*.16+Vector((0,0,l))],.0045,m,[1,.7,.25],res=1);w.parent=e
    e.location=loc;e.rotation_euler=rot;e.scale=(sc,)*3;return e
def species(q):
    reset();studio(key=1.25);pm,pc=pommats()
    pomegranate((-.62,.35,.60),(-.35,.25,.5),1.22,pm,pc);pomegranate((.25,.75,.52),(.3,-.5,2),1.05,pm,pc);halfpom((-1.15,-.62,.42),(1.15,.0,-.35),.92)
    grapes((.42,.0,0),120,L=1.55,W=.62,rz=-.28)
    fm=mat('fig',(.045,.016,.055),.42,col2=(.20,.09,.16),nscale=5,stretch=(3,3,.6),bump=.1,bscale=18,sss=.1)
    fig((-.02,-.72,.0),(.0,.12,0),.78,fm);fig((.42,-.86,.24),(1.45,.1,.9),.70,fm);fig((-2.05,.05,0),(0,-.1,.4),.82,fm)
    dm=mat('date',(.060,.014,.006),.30,col2=(.17,.050,.016),nscale=3,stretch=(2.2,2.2,1),bump=.55,bscale=5,coat=.3,sss=.08)
    for x,y,z,a in [(1.55,-.62,.12,.3),(1.85,-.42,.12,1.3),(1.35,-.95,.12,-.5),(1.72,-.62,.31,.9),(2.2,-.72,.12,2.2)]: ball(.13,dm,(x,y,z),(.92,.92,1.9),(1.57,0,a),disp=.10,ds=3,seed=x)
    om=mat('ol',(.15,.19,.03),.25,col2=(.25,.28,.06),nscale=9,coat=.3);lm=mat('oll',(.10,.17,.06),.45,col2=(.18,.26,.11),nscale=3)
    for x,y,a in [(-2.3,-.72,.2),(-2.62,-.55,1.2),(-2.05,-.95,2.4),(-2.7,-.95,.6)]: ball(.115,om,(x,y,.115),(1,1,1.35),(1.57,.0,a),seg=32)
    for x,y,a in [(-2.9,-.3,1.4),(-2.45,-.2,.8),(-3.1,-.75,2),(-1.85,-1.15,-1.9)]: leaf(.75,.11,lm,(x,y,.05),(.12,0,a),curl=.05)
    wm=mat('wh',(.80,.50,.16),.5,col2=(.95,.70,.30),nscale=8,sss=.1);w2=mat('wh2',(.72,.48,.18),.5)
    for i,(x,a,b) in enumerate([(1.5,.35,.2),(1.8,.5,.0),(2.1,.62,.15),(1.25,.2,.1),(2.45,.78,-.05)]): wheat((x*.8+.35,1.0+.06*i,1.18-.09*i),(b*.5,a,i),.92,wm,w2)
    camera((0,-6.6,2.0),(-.2,0,.80),58,1.8,(0,-.35,.6),z=1.27);render('species',q,exp=.15)
# ---------- שחמט ----------
def king(m,loc,sc=1):
    p=smooth([(0,0),(.40,0),(.42,.06),(.38,.13),(.33,.17),(.34,.22),(.25,.30),(.17,.48),(.135,.85),(.15,1.12),(.24,1.17),(.24,1.21),(.16,1.25),(.20,1.31),(.16,1.34),(.19,1.46),(.265,1.70),(.24,1.73),(.10,1.80),(.05,1.83),(.075,1.88),(.05,1.93),(0,1.95)],5)
    return lathe(p,m,96,loc,sc=sc)
def pawn(m,loc,sc=1):
    p=smooth([(0,0),(.32,0),(.34,.06),(.29,.13),(.27,.18),(.17,.27),(.115,.50),(.11,.66),(.20,.70),(.20,.735),(.12,.77),(.19,.88),(.215,1.0),(.17,1.12),(.08,1.18),(0,1.19)],6);return lathe(p,m,72,loc,sc=sc)
def smart(q):
    reset();studio(floor=False,key=.9);g=mat('g',**GOLD);ice=mat('ice',(.80,.93,1),.04,trans=1,ior=1.42);a=mat('sqa',(.62,.50,.36),.12,coat=.5,col2=(.72,.60,.45),nscale=3,stretch=(1,5,1));b=wood('sqb',(.02,.010,.007),(.055,.025,.014),.15)
    for i in range(-7,8):
        for j in range(-4,8): box((.998,.998,.2),a if (i+j)%2 else b,(i*1.0+.5,j*1.0,-.1),bev=.006)
    king(g,(.55,0,0),1.05);king(ice,(-1.45,-.0,0),1.0);pawn(g,(1.6,-.75,0));pawn(g,(2.55,.2,0));pawn(g,(1.55,1.1,0));pawn(ice,(-2.5,-.8,0));pawn(ice,(-3.4,.3,0));pawn(ice,(-2.5,1.2,0));pawn(ice,(-.5,2,0));pawn(g,(.5,2.2,0))
    camera((.0,-6.0,1.7),(-.35,0,.93),56,1.6,(-.4,0,1.2),z=1.3);render('smart',q)
# ---------- שבת ----------
def flame(loc,s=1):
    p=smooth([(0,0),(.028,.03),(.05,.10),(.043,.19),(.02,.28),(0,.35)],6);m=mat('fl',(0,0,0),emit=(1,.50,.12),es=9)
    nt=m.node_tree;b=nt.nodes['Principled BSDF'];tc=nt.nodes.new('ShaderNodeTexCoord');sp=nt.nodes.new('ShaderNodeSeparateXYZ');nt.links.new(tc.outputs['Generated'],sp.inputs[0]);r=nt.nodes.new('ShaderNodeValToRGB');e=r.color_ramp.elements;e[0].color=(.12,.22,1,1);e[0].position=.0;e[1].color=(1,.30,.04,1);e[1].position=1;x=e.new(.16);x.color=(1,.42,.08,1);x=e.new(.42);x.color=(1,.72,.34,1);nt.links.new(sp.outputs[2],r.inputs[0]);nt.links.new(r.outputs[0],b.inputs['Emission Color'])
    lathe(p,m,24,loc,sc=s);l=bpy.data.lights.new('p','POINT');l.energy=9*s;l.color=(1,.55,.2);l.shadow_soft_size=.05;o=link(bpy.data.objects.new('p',l));o.location=(loc[0],loc[1],loc[2]+.18*s);o.visible_camera=False
def candle(loc,h,r=.075,m=None):
    m=m or mat('wax',(.95,.90,.80),.45,sss=.7,sssc=(1,.6,.35));lathe(smooth([(0,0),(r,0),(r,h*.5),(r,h-.02),(r*.85,h),(r*.5,h-.02),(0,h-.03)],4),m,40,loc);tube([(loc[0],loc[1],loc[2]+h-.03),(loc[0]+.004,loc[1],loc[2]+h+.05)],.007,mat('wick',(.02,.02,.02),.9),res=2);flame((loc[0]+.004,loc[1],loc[2]+h+.03))
def stick(loc,m,sc=1):
    p=smooth([(0,0),(.36,0),(.37,.035),(.30,.08),(.16,.13),(.07,.22),(.06,.30),(.13,.38),(.14,.43),(.06,.50),(.05,.62),(.10,.74),(.115,.84),(.055,.96),(.06,1.02),(.17,1.09),(.18,1.12),(.09,1.13),(.09,1.24),(.115,1.25),(.115,1.27),(.075,1.27),(.07,1.2),(0,1.2)],6);return lathe(p,m,72,loc,sc=sc)
def goblet(loc,m,wine=None,sc=1):
    p=smooth([(0,0),(.27,0),(.28,.025),(.20,.06),(.06,.12),(.045,.25),(.08,.32),(.045,.39),(.07,.45),(.20,.54),(.27,.70),(.285,.88),(.30,1.0),(.29,1.0),(.27,.88),(.25,.71),(.17,.57),(0,.53)],6);o=lathe(p,m,96,loc,sc=sc)
    if wine: lathe([(0,.90),(.268,.90)],wine,64,loc,sc=sc)
    return o
def challah(loc,rot,sc=1):
    m=mat('ch',(.50,.20,.05),.5,col2=(.30,.095,.022),nscale=2.6,bump=.35,bscale=18,sss=.12,sssc=(1,.5,.2),coat=.12);sd=mat('se',(.88,.74,.48),.5)
    e=link(bpy.data.objects.new('c',None));N=90;src=ball(.021,sd,(0,0,-9),sc=(1,.62,.45),seg=10);r=random.Random(3)
    for k in range(3):
        pts=[];rd=[]
        for i in range(N):
            t=i/(N-1);env=max(.10,math.sin(math.pi*(.02+.96*t)))**.6;ph=t*math.pi*2*2.35+k*2*math.pi/3
            pts.append((-1.08+2.16*t,.30*env*math.sin(ph),.27*env+.02+.115*env*math.sin(2*ph)));rd.append(env)
        o=tube(pts,.205,m,rd,res=12);o.parent=e
        for _ in range(230):
            i=r.randrange(4,N-4);d=Vector((r.uniform(-.5,.5),r.gauss(-.1,.6),r.uniform(.35,1))).normalized();p=Vector(pts[i])+d*.204*rd[i]
            n=dup(src,p);n.rotation_euler=(d.to_track_quat('Z','Y')@Euler((0,0,r.uniform(0,6))).to_quaternion()).to_euler();n.scale=(1,.62,.45);n.parent=e
    e.location=loc;e.rotation_euler=rot;e.scale=(sc,)*3
def shabbat(q):
    reset();studio(key=.55,warm=.8);s=mat('s',**SILV);stick((-1.75,.45,0),s,1.05);stick((-1.0,.85,0),s,1.05)
    candle((-1.75,.45,1.28),.62);candle((-1.0,.85,1.28),.62);goblet((.05,.35,0),s,mat('wi',(.10,.002,.01),.05,coat=1),1.12)
    challah((1.45,-.05,.0),(0,0,.16),1.05);camera((0,-6.6,1.75),(.12,0,1.0),56,1.7,(0,.1,.9),z=1.36);render('shabbat',q,exp=.1)
if __name__=='__main__':
    q=int(sys.argv[1])
    for n in sys.argv[2:]: globals()[n](q)
