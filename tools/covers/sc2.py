from st import *
import st
from sc1 import *
def glass(col=(1,1,1),rough=.02): return mat('glass',col,rough,trans=1,ior=1.45)
def text(s,m,h=1,ext=.12,loc=(0,0,0),rot=(math.pi/2,0,0),bev=.018,font='font.ttf'):
    c=bpy.data.curves.new('x','FONT');c.body=s;c.font=bpy.data.fonts.load(os.path.abspath(font),check_existing=True);c.size=h;c.extrude=ext;c.bevel_depth=bev;c.bevel_resolution=4;c.align_x='CENTER';c.materials.append(m)
    o=link(bpy.data.objects.new('x',c));o.location=loc;o.rotation_euler=rot;return o
def torus(R0,r,m,loc=(0,0,0),rot=(0,0,0),flat=1):
    v=[];f=[];A=128;B=24
    for i in range(A):
        a=2*math.pi*i/A
        for j in range(B):
            b=2*math.pi*j/B;q=R0+r*math.cos(b);v.append((q*math.cos(a),q*math.sin(a),r*flat*math.sin(b)))
    for i in range(A):
        for j in range(B): f.append((i*B+j,((i+1)%A)*B+j,((i+1)%A)*B+(j+1)%B,i*B+(j+1)%B))
    o=mesh('to',v,f,m);o.location=loc;o.rotation_euler=rot;return o
WINE=lambda:mat('wi',(.16,.003,.014),.03,coat=1,trans=.3)
def simcha(q):
    reset();studio(key=1.0);gl=glass()
    p=smooth([(0,0),(.36,0),(.37,.015),(.22,.035),(.04,.07),(.026,.3),(.026,.8),(.05,.9),(.17,1.02),(.265,1.3),(.28,1.6),(.25,1.95),(.243,1.95),(.27,1.6),(.255,1.3),(.16,1.04),(0,.95)],6)
    ch=mat('ch',(1,.78,.34),.02,trans=.9,ior=1.33);wp=[(0,.965),(.155,1.05),(.245,1.3),(.262,1.55),(0,1.55)]
    for x,y in((-.55,-.05),(.18,.35)): lathe(p,gl,96,(x,y,0));lathe(wp,ch,64,(x,y,0))
    r=random.Random(4);bb=ball(.012,glass(),(0,0,-9),seg=10)
    for x,y in((-.55,-.05),(.18,.35)):
        for _ in range(50): a=r.uniform(0,6.28);d=r.uniform(0,.2);dup(bb,(x+d*math.cos(a),y+d*math.sin(a),r.uniform(1.12,1.54)),sc=r.uniform(.5,1.2))
    ms=(petalmat(),mat('cen',(.55,.05,.16),.5),mat('fil',(1,.80,.86),.5),mat('ant',(1,.55,.08),.5));lf=mat('lf',(.05,.13,.04),.35,col2=(.10,.22,.07),nscale=3)
    for i in range(17):
        a=r.uniform(0,6.28);d=r.uniform(0,.62);e=flower(r.uniform(.34,.44),ms);e.location=(1.75+d*math.cos(a)*1.25,.0+d*math.sin(a)*.8,.28+.42*(1-d/.7));e.rotation_euler=(.75-d*math.sin(a)*.8,d*math.cos(a)*1.1,r.uniform(0,6))
    for i in range(16): a=i*.4;leaf(.75,.15,lf,(1.75+.35*math.cos(a),.05+.3*math.sin(a),.16),(r.uniform(.1,.5),0,a-1.57),curl=.2)
    g=mat('g',**GOLD);torus(.24,.035,g,(-1.75,-.55,.036),(0,0,0),1.2);torus(.215,.032,g,(-1.55,-.62,.13),(.42,.25,0),1.2)
    for x,y,h in((-2.4,.9,.9),(-1.7,1.35,1.25)): candle((x,y,0),h,.15)
    camera((0,-6.4,1.75),(-.1,0,.92),56,1.7,(-.2,-.1,1.2),z=1.28);render('simcha',q,exp=.15)
def duo(q):
    reset();v=mat('vel',(.010,.018,.045),.55,sheen=.05,bump=.25,bscale=3);studio(v,key=.9);g=mat('g',**GOLD);ic=mat('ice',(.80,.93,1),.03,trans=1,ior=1.5)
    torus(.78,.10,g,(-.42,0,.90),(math.pi/2,0,.35),1.7);torus(.78,.10,ic,(.45,.05,.90),(math.pi/2,0,-.55),1.7)
    d=mat('dia',(1,1,1),0,trans=1,ior=2.2);dia=ball(.035,d,(0,0,-9),seg=6)
    r=random.Random(5)
    for _ in range(40): dup(dia,(r.uniform(-3,3),r.uniform(-1.2,1.6),.02),(r.uniform(0,3),r.uniform(0,3),0),r.uniform(.5,1.4))
    for x,y,h in((-2.1,1.1,.8),(2.2,1.0,.8)): candle((x,y,0),h,.17)
    camera((0,-6.2,1.6),(0,0,.82),58,1.4,(0,-.1,.9),z=1.22);render('duo',q,exp=.15)
def hamantash(loc,rz,jam,sc=1,tilt=0):
    d=mat('dough',(.62,.31,.10),.55,col2=(.86,.58,.28),nscale=3,bump=.25,bscale=30,sss=.1);v=[];f=[];A=72;prof=[(0,.02),(.92,0),(1,.06),(.98,.17),(.86,.27),(.66,.30),(.50,.24),(.40,.15),(0,.13)]
    P=smooth([(0,.02),(.90,0),(1,.07),(.95,.20),(.80,.29),(.60,.27),(.42,.17),(.2,.14),(0,.13)],4)
    tri=lambda a:.40/max(.52,math.cos(((a+math.pi/3)%(2*math.pi/3))-math.pi/3))
    e=link(bpy.data.objects.new('h',None));o=lathe([(r*.62,z) for r,z in P],d,A,fn=lambda a,r,z:r*(tri(a)/.62 if True else 1)*(1+.03*noise.noise(Vector((math.cos(a)*2,math.sin(a)*2,z*3))))*1.15);o.parent=e
    j=ball(.27,jam,(0,0,.21),(1,1,.42),seg=32,disp=.12,ds=4);j.parent=e;e.location=loc;e.rotation_euler=(tilt,0,rz);e.scale=(sc,)*3
def scroll(loc,rot,sc=1):
    pa=mat('par',(.72,.55,.33),.6,col2=(.86,.72,.50),nscale=5,bump=.2,bscale=12,sss=.1);g=mat('g',**GOLD);w=wood('hw',(.10,.035,.012),(.20,.08,.028),.25);e=link(bpy.data.objects.new('s',None))
    v=[];f=[];N=220;n=2
    for i in range(N): t=i/N;a=t*2*math.pi*6;r=.10+.17*t;[v.append((r*math.cos(a),r*math.sin(a),z)) for z in(-.72,.72)]
    for i in range(N-1): f.append((i*2,i*2+2,i*2+3,i*2+1))
    o=mesh('sc',v,f,pa);o.modifiers.new('s','SOLIDIFY').thickness=.007;o.parent=e
    for s in(1,-1):
        h=lathe(smooth([(0,.70),(.05,.70),(.05,.80),(.16,.82),(.165,.86),(.06,.90),(.045,1.0),(.08,1.12),(.07,1.22),(.03,1.30),(0,1.31)],5),w if s==1 else w,48);h.rotation_euler=(0 if s==1 else math.pi,0,0);h.parent=e
        t=torus(.166,.012,g,(0,0,s*.84));t.parent=e
    rb=mat('rib',(.50,.02,.03),.35,sheen=.6);
    k=lathe([(.279,-.07),(.283,0),(.279,.07)],rb,64);k.parent=e
    for s in(1,-1): l=tube([(0,-.28,0),(s*.12,-.36,.10),(s*.22,-.36,.02),(s*.10,-.33,-.05),(0,-.29,0)],.022,rb,res=3);l.parent=e
    e.location=loc;e.rotation_euler=rot;e.scale=(sc,)*3
def purim(q):
    reset();studio(key=1.15);scroll((-1.35,.15,.31),(math.pi/2,0,1.15),1.12)
    s=mat('s',**SILV);goblet((.25,.75,0),s,WINE(),1.2)
    pl=mat('pl',(.86,.88,.92),.12,coat=.6);lathe(smooth([(0,.0),(.5,0),(.62,.03),(.95,.10),(1.02,.13),(.95,.12),(.62,.06),(0,.05)],5),pl,96,(1.65,-.25,0),sc=1.02)
    j1=mat('j1',(.10,.008,.03),.12,coat=.8);j2=mat('j2',(.75,.22,.02),.12,coat=.8,sss=.2)
    for i,(x,y,z,a,j,t) in enumerate([(1.12,-.10,.10,.2,j1,.12),(2.12,-.02,.10,1.3,j2,.12),(1.62,.34,.32,.75,j1,.45),(1.62,-.62,.20,.52,j2,.50)]): hamantash((x,y,z),a,j,.86,t)
    camera((0,-6.4,2.2),(.1,0,.68),56,1.8,(.2,-.2,.5),z=1.22);render('purim',q,exp=.15)
def pesach(q):
    reset();studio(key=1.15);m=mat('mz',(.80,.60,.34),.7,col2=(.30,.12,.035),nscale=7,ramp=(.56,.78),detail=8,bump=.5,bscale=26)
    r=random.Random(2)
    def mz(loc,rot,seed):
        N=56;v=[];f=[]
        for i in range(N+1):
            for k in range(N+1):
                x=i/N*2-1;y=k/N*2-1;h=.035*noise.noise(Vector((x*2.2,y*2.2,seed)))+.022*noise.noise(Vector((x*7,y*7,seed)));hole=(.018 if (i%4==2 and k%3==1) else 0)
                e=.02*noise.noise(Vector((x*5,y*5,seed+9)));v.append((x*(.78+e),y*(.78+e),h-hole))
        for i in range(N):
            for k in range(N):a=i*(N+1)+k;f.append((a,a+N+1,a+N+2,a+1))
        o=mesh('mz',v,f,m);o.modifiers.new('s','SOLIDIFY').thickness=.03;o.location=loc;o.rotation_euler=rot
    for i in range(5): mz((-.95+r.uniform(-.05,.05),.1+r.uniform(-.05,.05),.06+.075*i),(0,0,.35+r.uniform(-.12,.12)),i*3.3)
    mz((-1.35,1.15,.80),(1.22,.0,.18),40)
    s=mat('s',**SILV);goblet((.65,.1,0),s,WINE(),1.35)
    gl=glass((.93,1,.96));p=smooth([(0,0),(.38,0),(.42,.05),(.42,.75),(.36,1.0),(.16,1.22),(.12,1.35),(.12,1.72),(.155,1.75),(.15,1.80),(.105,1.80),(.10,1.35),(.13,1.22),(.33,.98),(.39,.74),(.39,.07),(0,.04)],6);lathe(p,gl,96,(1.75,.75,0));lathe(smooth([(0,.05),(.385,.08),(.385,.74),(.345,.92),(0,.92)],4),mat('wd',(.10,.001,.008),.02,trans=.6,ior=1.34),72,(1.75,.75,0))
    ms=(petalmat(),mat('cen',(.55,.05,.16),.5),mat('fil',(1,.80,.86),.5),mat('ant',(1,.55,.08),.5));lf=mat('lf',(.05,.13,.04),.35,col2=(.10,.22,.07),nscale=3)
    for x,y,z,a in((1.35,-.75,.16,0),(1.75,-.62,.16,1),(1.55,-.95,.12,2)): e=flower(.34,ms);e.location=(x,y,z);e.rotation_euler=(.5,.2*a-.2,a)
    for a in(.3,1.6,2.6,4.2): leaf(.6,.12,lf,(1.55,-.75,.05),(.15,0,a),curl=.1)
    camera((0,-6.4,2.1),(.1,0,.82),56,1.8,(0,-.1,.7),z=1.24);render('pesach',q,exp=.15)
def book(loc,rot,sz,col,seed=0,ribs=4):
    w,d,h=sz;e=link(bpy.data.objects.new('b',None));m=mat('lea',col,.42,col2=tuple(c*.45 for c in col),nscale=5,bump=.35,bscale=70,rough2=.6,coat=.15);g=mat('g',(.85,.55,.20),.3,1);pg=mat('pg',(.78,.58,.28),.38,.75,bump=.5,bscale=30,stretch=(.2,.2,14))
    P=[box((w-.06,d-.10,h-.09),pg,(.02,0,0),bev=.005),box((w,d,.045),m,(0,0,h/2-.02),bev=.015),box((w,d,.045),m,(0,0,-h/2+.02),bev=.015)]
    sp=[];N=16;v=[];f=[]
    for i in range(N+1):
        a=math.pi/2+math.pi*i/N
        for y in(-d/2,d/2): v.append((-w/2+.02+math.cos(a)*.10,y,math.sin(a)*h/2))
    for i in range(N): f.append((i*2,i*2+1,i*2+3,i*2+2))
    o=mesh('sp',v,f,m);o.modifiers.new('s','SOLIDIFY').thickness=.03;P.append(o)
    for k in range(ribs):
        y=-d/2+d*(k+.7)/(ribs+.4)
        P.append(tube([(-w/2+.02+math.cos(math.pi/2+math.pi*i/12)*.115,y,math.sin(math.pi/2+math.pi*i/12)*h/2*1.02) for i in range(13)],.022,m,res=3))
        for s in(-.055,.055): P.append(tube([(-w/2+.02+math.cos(math.pi/2+math.pi*i/12)*.104,y+s,math.sin(math.pi/2+math.pi*i/12)*h/2*1.01) for i in range(13)],.007,g,res=2))
    for z in(h/2+.003,):
        fr=[(-w/2+.10,-d/2+.08,z),(w/2-.08,-d/2+.08,z),(w/2-.08,d/2-.08,z),(-w/2+.10,d/2-.08,z)]
        for a,b in zip(fr,fr[1:]+fr[:1]): P.append(tube([a,b],.007,g,res=2))
    for p in P:p.parent=e
    e.location=loc;e.rotation_euler=rot;return e
def tanach(q):
    reset();studio(key=1.0)
    book((-.75,.1,.17),(0,0,1.35),(1.25,1.75,.34),(.20,.035,.022),1);book((-.70,.12,.50),(0,0,1.62),(1.2,1.6,.30),(.03,.07,.16),2);book((-.78,.1,.79),(0,0,1.25),(1.05,1.45,.27),(.16,.075,.02),3)
    b=mat('br',(.80,.50,.18),.22,1);stick((1.25,.35,0),b,1.05);candle((1.25,.35,1.28),.55)
    book((2.55,.75,.17),(0,0,1.8),(1.2,1.6,.32),(.05,.10,.06),4)
    s=mat('s',**SILV);tube([(.1,-.95,.05),(1.0,-.88,.05),(1.9,-.80,.05)],.028,s,[1,1,1.3]);ball(.06,s,(1.9,-.80,.06));ball(.045,s,(1.0,-.88,.055));tube([(.1,-.95,.05),(-.12,-.97,.05),(-.25,-.98,.04)],.02,s,[1,.9,.45])
    camera((0,-6.4,2.1),(.25,0,.95),56,1.7,(0,-.3,.7),z=1.32);render('tanach',q,exp=.15)
def israel(q):
    reset();studio(floor=False,bokeh=False,key=.35,cool=.5,warm=.5,hdr=.14);r=random.Random(11)
    ms=[mat('st%d'%i,c,.92,col2=tuple(x*k for x,k in zip(c,(.52,.46,.40))),nscale=1.6,bump=1,bscale=16,detail=12,ramp=(.38,.72)) for i,c in enumerate([(.60,.46,.30),(.68,.55,.38),(.50,.39,.26),(.63,.47,.29),(.56,.46,.34)])]
    z=-1.1
    while z<3.8:
        h=r.uniform(.72,1.05);x=-6+r.uniform(-1,0)
        while x<6:
            w=r.uniform(1.1,2.7);N=int(34*w/1.5);M=22;v=[];f=[];sd=r.uniform(0,99);bul=r.uniform(.05,.20);dep=r.uniform(-.05,.05)
            for i in range(N+1):
                for k in range(M+1):
                    a=i/N;b=k/M;px,pz=a*w,b*h;P=Vector((px*1.4,pz*1.4,sd));wob=.045*noise.noise(P*2.2);ed=min(px,w-px,pz,h-pz)+wob
                    mar=1/(1+math.exp(-(ed-.11)*38));cr=noise.noise(P*1.1)*.5+noise.noise(P*2.7)*.28+noise.noise(P*6.5)*.13+noise.noise(P*15)*.06
                    pit=max(0,noise.noise(P*4.2+Vector((3,3,3)))-.38)*.30;y=dep-bul*mar*(.75+.5*cr)-.10*mar*cr+pit+.018*noise.noise(P*12)+(.20 if ed<.012 else 0)
                    v.append((x+px*(1-.012)+.012*noise.noise(P*3),1+y,z+pz*(1-.018)+.012*noise.noise(P*3+Vector((7,0,0)))))
            for i in range(N):
                for k in range(M):q0=i*(M+1)+k;f.append((q0,q0+M+1,q0+M+2,q0+1))
            mesh('s',v,f,r.choice(ms));x+=w
        z+=h
    mesh('bk',[(-9,1.16,-3),(9,1.16,-3),(9,1.16,5),(-9,1.16,5)],[(0,1,2,3)],mat('gap',(.03,.02,.012),1))
    light((-5.6,-.6,4.4),(.6,1,.9),.35,1250,(1,.66,.34))
    lm=mat('oll',(.075,.13,.045),.42,col2=(.16,.22,.10),nscale=3);bk=mat('bk',(.10,.07,.045),.8,bump=.6);om=mat('ol',(.035,.045,.010),.22,col2=(.11,.13,.025),nscale=9,coat=.5)
    for pts in([(4.4,-.2,2.7),(3.2,-.4,2.3),(2.2,-.6,2.05),(1.3,-.7,1.62),(.7,-.75,1.15)],[(3.9,-.2,2.2),(3.1,-.5,1.55),(2.7,-.7,.95),(2.5,-.7,.35)]):
        s2=smooth(pts,7);tube(s2,.03,bk,[1.7-1.3*i/len(s2) for i in range(len(s2))])
        for i in range(2,len(s2),2):
            p=Vector(s2[i]);d=(Vector(s2[i])-Vector(s2[i-1])).normalized();sd=d.cross(Vector((0,1,0)))
            for s in(1,-1):
                dr=(d*r.uniform(.5,1.1)+Vector((0,r.uniform(-.9,.35),-.25))+sd*s*r.uniform(.5,1)).normalized();leaf(r.uniform(.42,.68),r.uniform(.085,.12),lm,p,(dr.to_track_quat('Y','Z')@Euler((0,r.uniform(-.8,.8),0)).to_quaternion()).to_euler(),curl=r.uniform(.05,.3))
            if r.random()<.5: ball(.095,om,p+Vector((r.uniform(-.1,.1),-.10,-.17)),(1,1,1.28),(r.uniform(-.3,.3),r.uniform(-.3,.3),0),seg=28)
    camera((0,-6.4,1.35),(0,0,1.0),56,2.6,(1.4,-.2,1.5),z=1.2);render('israel',q,exp=.35)
def world(q):
    reset();studio(key=.9);b=mat('br',(.80,.50,.18),.2,1);m=bpy.data.materials.new('earth');m.use_nodes=True;nt=m.node_tree;pb=nt.nodes['Principled BSDF'];pb.inputs['Roughness'].default_value=.22;pb.inputs['Coat Weight'].default_value=.6
    t=nt.nodes.new('ShaderNodeTexImage');t.image=bpy.data.images.load(os.path.abspath('tex/earth_atmos_2048.jpg'));tc=nt.nodes.new('ShaderNodeTexCoord');nt.links.new(tc.outputs['UV'],t.inputs[0])
    sp=nt.nodes.new('ShaderNodeTexImage');sp.image=bpy.data.images.load(os.path.abspath('tex/earth_specular_2048.jpg'));nt.links.new(tc.outputs['UV'],sp.inputs[0])
    mx=nt.nodes.new('ShaderNodeMix');mx.data_type='RGBA';mx.inputs[7].default_value=(.012,.045,.12,1)
    gm=nt.nodes.new('ShaderNodeMix');gm.data_type='RGBA';gm.blend_type='MIX';gm.inputs[0].default_value=.45;gm.inputs[7].default_value=(.62,.36,.13,1);nt.links.new(t.outputs[0],gm.inputs[6]);nt.links.new(gm.outputs[2],mx.inputs[6]);nt.links.new(sp.outputs[0],mx.inputs[0]);nt.links.new(mx.outputs[2],pb.inputs['Base Color'])
    bpy.ops.mesh.primitive_uv_sphere_add(segments=96,ring_count=48,radius=.92);g=bpy.context.object;g.data.materials.append(m);bpy.ops.object.shade_smooth();g.location=(-.35,0,1.42);g.rotation_euler=(math.radians(18),math.radians(23),math.radians(-128))
    a0=[(-.35+1.02*math.sin(t)*1,0,1.42+1.02*math.cos(t)) for t in [math.radians(23-180*i/24) for i in range(25)]];tube(a0,.035,b)
    for t in(23,203): p=(-.35+.99*math.sin(math.radians(t)),0,1.42+.99*math.cos(math.radians(t)));ball(.055,b,p)
    lathe(smooth([(0,0),(.55,0),(.57,.05),(.46,.10),(.20,.15),(.09,.24),(.07,.34),(.10,.40),(0,.42)],6),b,72,(-.35,0,0))
    book((1.75,.45,.17),(0,0,1.75),(1.2,1.6,.32),(.20,.035,.022));book((1.72,.42,.48),(0,0,1.5),(1.1,1.5,.28),(.03,.07,.16))
    # מצפן
    c=lathe(smooth([(0,0),(.33,0),(.36,.05),(.36,.14),(.33,.16),(.30,.16),(.30,.11),(0,.11)],5),b,72,(-2.05,-.45,0));lathe([(0,.115),(.30,.115)],mat('face',(.88,.82,.68),.5),64,(-2.05,-.45,0))
    for s,k in((1,(.65,.04,.02)),(-1,(.03,.06,.14))): mesh('n',[(-2.05-.03,-.45,.13),(-2.05+.03,-.45,.13),(-2.05+.14*s,-.45+.22*s,.13)],[(0,1,2)],mat('nn',k,.3))
    camera((0,-6.4,1.95),(0,0,1.18),56,1.7,(-.3,-.8,1.4),z=1.36);render('world',q,exp=.2)
def tulip(loc,rot,sc,m,st0,h=1.9):
    e=link(bpy.data.objects.new('t',None))
    for i in range(6):
        a=i*math.pi/3;o=i%2;v=[];f=[];n=12;k=9
        for r in range(n+1):
            t=r/n;rad=(.07+.26*math.sin(math.pi*min(1,t*.62+.06)))*(1+.05*o);w=(.62*math.sin(math.pi*(.08+.86*t**.85))**.7)
            for j in range(k):
                s=(j/(k-1)*2-1)*w;v.append(((rad-.02*s*s)*math.cos(a+s),(rad-.02*s*s)*math.sin(a+s),t*.72-.05*abs(s)*t))
        for r in range(n):
            for j in range(k-1):q0=r*k+j;f.append((q0,q0+1,q0+k+1,q0+k))
        p=mesh('pt',v,f,m,sub=1);p.parent=e
    s=tube([(0,0,0),(.03,0,-h*.4),(-.05,0,-h)],.035,st0,res=4);s.parent=e;e.location=loc;e.rotation_euler=rot;e.scale=(sc,)*3
def trees(q):
    reset();studio(key=1.2);st0=mat('stm',(.12,.26,.05),.4,sss=.1);lf=mat('tl',(.06,.17,.05),.38,col2=(.12,.27,.08),nscale=2,stretch=(9,.6,1),sss=.1)
    A=mat('ta',(.95,.22,.02),.38,col2=(1,.55,.08),nscale=2.4,sss=.35,sssc=(1,.4,.1),stretch=(3,3,.7));B=mat('tb',(.98,.93,.84),.4,sss=.4,sssc=(1,.8,.6));C=mat('tc',(.80,.03,.02),.36,col2=(.95,.22,.04),nscale=2.4,sss=.3,sssc=(1,.2,.1))
    gl=glass((.88,.95,1));lathe(smooth([(0,0),(.36,0),(.40,.06),(.38,.4),(.30,.8),(.34,1.05),(.31,1.05),(.27,.8),(.35,.4),(.36,.08),(0,.06)],6),gl,96,(0,0,0));lathe(smooth([(0,.07),(.35,.10),(.345,.4),(.30,.62),(0,.62)],4),mat('wt',(.95,.98,1),0,trans=1,ior=1.33),64)
    r=random.Random(8);T=[(-.95,.1,1.75,-.62,A),(-.5,-.15,2.0,-.33,B),(-.05,.15,2.25,-.02,C),(.42,-.15,2.02,.28,A),(.90,.1,1.78,.58,B),(.12,-.35,1.72,.08,A),(-.30,.35,1.62,-.25,C),(.65,.35,1.55,.45,C),(1.3,0,1.35,.9,A),(-1.35,.0,1.35,-.92,B)]
    for x,y,z,a,m in T: X=x*1.12;Z=z-.30;H=math.hypot(X*.82,Z-.15);tulip((X,y,Z),(0,math.asin(X*.82/H),0),1.0,m,st0,H)
    for i in range(11): a=r.uniform(-1.2,1.2);leaf(1.35,.14,lf,(a*.15,r.uniform(-.15,.2),.75),(1.15+r.uniform(-.2,.2),0,-a*1.25+r.choice([0,0,.3])),curl=.35)
    tulip((-2.0,-.55,.28),(1.4,0,.9),.95,A,st0,1.2);tulip((2.2,-.2,.28),(1.45,0,-1.2),.95,B,st0,1.2)
    camera((0,-6.4,1.85),(0,0,1.22),56,1.7,(0,-.3,1.5),z=1.42);render('trees',q,exp=.15)
def animals(q):
    reset();studio(key=1.2,bokeh=True);r=random.Random(6);ms=[mat('tw%d'%i,c,.8,bump=.5) for i,c in enumerate([(.22,.13,.065),(.34,.22,.11),(.13,.075,.04),(.45,.32,.17)])]
    for i in range(520):
        lay=r.random();R0=.62+.42*lay;z=.05+.62*lay+r.uniform(-.05,.05);a=r.uniform(0,6.28);L=r.uniform(.5,1.5);n=6;j=r.uniform(-.09,.09);dz=r.uniform(-.14,.14)
        tube([((R0+j+.05*math.sin(k*2+i))*math.cos(a+L*k/n),(R0+j+.05*math.sin(k*2+i))*math.sin(a+L*k/n),z+dz*(k/n-.5)+.03*math.sin(k*3+i)) for k in range(n+1)],r.uniform(.006,.017),r.choice(ms),res=1)
    lathe([(0,.12),(.4,.14),(.68,.30),(.85,.5)],ms[2],48)
    eg=mat('egg',(.24,.55,.62),.42,col2=(.34,.66,.72),nscale=5,sss=.2,sssc=(.4,.8,1));egs=mat('egg2',(.20,.10,.05),.6)
    for x,y,a in((-.24,-.10,.5),(.24,-.14,-.6),(.02,.28,1.6)):
        ball(.235,eg,(x,y,.47),(1,1,1.32),(1.2,0,a),fn=lambda a,t:1+.06*math.cos(t));
    wh=mat('fe',(.92,.90,.86),.6,sss=.2,sheen=.5);
    def feather(loc,rot,L=1.5):
        e=link(bpy.data.objects.new('f',None));o=tube([(0,0,0),(0,L*.5,.10),(.05,L,.03)],.011,wh,[1.5,1,.3]);o.parent=e
        for i in range(95):
            t=.18+.82*i/95;w=.21*math.sin(math.pi*min(1,(t-.12)/.9))**.6+.02
            for s in(1,-1):
                if r.random()<.05: continue
                y=t*L;z=.10*math.sin(t*math.pi);o=tube([(0,y,z),(s*w*.6,y+w*.42,z+.035),(s*w,y+w*1.05,z+.02)],.0075,wh,[1,.9,.4],res=1);o.parent=e
        e.location=loc;e.rotation_euler=rot
    
    lf=mat('lf',(.05,.13,.04),.35,col2=(.10,.22,.07),nscale=3)
    for i in range(9): leaf(.6,.13,lf,(r.uniform(-1,1)*1.15,.6+r.uniform(-.2,.4),.35+r.uniform(0,.35)),(r.uniform(-.2,.7),0,r.uniform(-2,2)))
    ps=(petalmat(),mat('cen',(.55,.05,.16),.5),mat('fil',(1,.80,.86),.5),mat('ant',(1,.55,.08),.5))
    for x,y,z,t in((-1.05,-.62,.22,.7),(-1.35,-.35,.18,.4),(1.12,-.45,.30,.6),(1.45,-.75,.12,.5),(1.75,-.35,.12,.3)): e=flower(.33,ps);e.location=(x,y,z);e.rotation_euler=(t,.2*x,x*3)
    for x,y,a in((-1.5,-.7,1.2),(1.3,-.9,-1.2),(1.9,-.6,-2),(-1.1,-.9,2)): leaf(.55,.12,lf,(x,y,.04),(.12,0,a),curl=.08)
    camera((0,-6.0,2.9),(0,0,.42),56,1.7,(0,-.3,.6),z=1.02);render('animals',q,exp=.15)
def numbers(q):
    reset();studio(key=1.1);light((0,-7,5),(0,0,1),5,260,(1,.9,.78));g=mat('g',(.95,.62,.22),.30,1);ic=mat('ice',(.62,.86,1),.10,trans=.75,ior=1.35);s=mat('s',(.86,.87,.9),.28,1)
    text('7',g,2.35,.20,(-.05,0,.02));text('3',ic,1.55,.16,(-1.55,.35,.02),(math.pi/2,0,.25));text('5',s,1.25,.13,(1.45,.35,.02),(math.pi/2,0,-.28))
    text('9',g,.95,.11,(2.45,.05,.02),(math.pi/2,0,-.4));text('1',s,1.05,.11,(-2.55,.0,.02),(math.pi/2,0,.35));text('2',g,.75,.09,(-.98,-.95,.02),(math.pi/2,0,.2));text('4',ic,.75,.09,(.95,-1.0,.02),(math.pi/2,0,-.2));text('8',s,1.2,.12,(-.95,1.6,.02));text('6',g,1.1,.12,(.95,1.7,.02))
    camera((0,-6.4,1.7),(0,0,.86),56,1.6,(0,-.2,.9),z=1.34);render('numbers',q,exp=.1)
def general(q):
    reset();studio(key=.7);gl=glass();b=mat('br',(.80,.50,.18),.22,1)
    book((-.1,.1,.17),(0,0,1.45),(1.35,1.9,.34),(.03,.07,.16));book((-.05,.12,.49),(0,0,1.7),(1.2,1.7,.29),(.20,.035,.022))
    z=.64;X=-.05
    lathe(smooth([(0,0),(.17,0),(.175,.03),(.16,.05),(.175,.07),(.16,.09),(.175,.11),(.16,.13),(.175,.15),(.16,.17),(.175,.20),(.15,.23),(0,.23)],4),b,64,(X,0,z))
    lathe(smooth([(.145,.22),(.16,.32),(.27,.55),(.38,.80),(.40,1.0),(.32,1.22),(.16,1.34),(0,1.37)],8),mat('blb',(1,1,1),0,trans=1,ior=1.02),96,(X,0,z));o=lathe(smooth([(.146,.22),(.161,.32),(.271,.55),(.381,.80),(.401,1.0),(.321,1.22),(.161,1.34),(0,1.371)],8),mat('blc',(1,.93,.84),.0,trans=1,ior=1.3),96,(X,0,z))
    o.modifiers.new('s','SOLIDIFY').thickness=.008
    fm=mat('fi',(0,0,0),emit=(1,.42,.08),es=70);pts=[]
    for i in range(140): t=i/139;a=-2.6+5.2*t;pts.append((X+.19*math.sin(a)+.022*math.cos(i*1.3),.022*math.sin(i*1.3)+.05*math.cos(a),z+.86+.20*math.cos(a)))
    tube(pts,.0075,fm,res=2);tube([(X-.05,0,z+.22),(X-.05,0,z+.5),pts[0]],.008,b);tube([(X+.05,0,z+.22),(X+.05,0,z+.5),pts[-1]],.008,b)
    l=bpy.data.lights.new('p','POINT');l.energy=48;l.color=(1,.55,.2);l.shadow_soft_size=.16;ob=link(bpy.data.objects.new('p',l));ob.location=(X,-.02,z+.9);ob.visible_camera=False;ob.visible_transmission=False
    book((-2.3,.7,.17),(0,0,1.2),(1.2,1.6,.32),(.16,.075,.02));gs=mat('gs',**GOLD)
    torus(.36,.035,gs,(1.75,-.45,.40),(1.15,0,-.5),1.2);lathe(smooth([(0,-.03),(.2,-.02),(.34,0),(.2,.02),(0,.03)],5),glass(),64,(1.75,-.45,.40),(1.15,0,-.5));tube([(1.93,-.62,.24),(2.35,-1.02,.07)],.05,wood('h',(.10,.035,.012),(.20,.08,.028),.25),[.9,1.2])
    camera((0,-6.4,1.85),(0,0,1.0),56,1.7,(0,-.3,1.3),z=1.26);render('general',q,exp=.15)
def boom(q):
    reset();studio(key=.8);k=mat('bk0',(.012,.014,.02),.16,coat=1,bump=.05,bscale=40);b=mat('br',(.80,.50,.18),.22,1);ball(.86,k,(0,0,.86),seg=96)
    e=link(bpy.data.objects.new('n',None));o=lathe(smooth([(0,.80),(.25,.80),(.27,.84),(.27,.98),(.24,1.02),(.10,1.02),(.09,.96),(0,.96)],5),b,64);o.parent=e;e.location=(0,0,.86);e.rotation_euler=(0,.42,0)
    d=Vector((math.sin(.42),0,math.cos(.42)));p0=Vector((0,0,.86))+d*.98;fu=mat('fu',(.42,.30,.16),.9,bump=1,bscale=40,stretch=(1,1,6));P=[p0,p0+d*.25,p0+Vector((.45,-.05,.42)),p0+Vector((.80,-.1,.32)),p0+Vector((1.05,-.1,.45))];tube(P,.036,fu)
    tip=P[-1];h=mat('hot',(0,0,0),emit=(1,.62,.22),es=160);ball(.05,h,tip,seg=16);r=random.Random(12)
    for i in range(120):
        v=Vector((r.gauss(0,1),r.gauss(0,1),r.gauss(.25,1))).normalized();L=r.uniform(.08,.75)**1.2;s=r.uniform(.03,.45)*L;c=r.choice([(1,.45,.08),(1,.70,.28),(1,.28,.04)]);w=mat('sp',(0,0,0),emit=c,es=r.uniform(25,75))
        a=tip+v*s;bb=tip+v*(s+L*r.uniform(.3,.75))+Vector((0,0,-.10*L));tube([a,bb],r.uniform(.003,.007),w,[1,.3],res=1)
        if r.random()<.3: ball(r.uniform(.007,.015),w,bb,seg=8)
    l=bpy.data.lights.new('p','POINT');l.energy=95;l.color=(1,.5,.16);l.shadow_soft_size=.1;ob=link(bpy.data.objects.new('p',l));ob.location=tip+Vector((0,-.1,0));ob.visible_camera=False
    ic=mat('ice',(.86,.95,1),.06,trans=1,ior=1.31,bump=.4,bscale=5)
    for x,y,s,a in((-1.55,-.25,.55,.4),(-2.05,.35,.7,1.0),(-1.2,-.85,.34,.2),(-2.5,-.45,.42,.7)): box((s,s,s),ic,(x,y,s/2),(0,0,a),bev=.05)
    camera((0,-6.4,1.7),(-.1,0,1.2),56,1.6,(0,-.7,1),z=1.42);render('boom',q,exp=.1)
def shvatkids(q):
    reset();studio(key=1.3);tc=mat('ter',(.42,.13,.05),.75,col2=(.58,.22,.10),nscale=4,bump=.3,bscale=30);so=mat('soil',(.030,.016,.009),.95,col2=(.075,.042,.024),nscale=16,bump=1,bscale=26)
    def pot(x,y,s):
        lathe(smooth([(0,0),(.36,0),(.38,.03),(.50,.62),(.505,.63)],4)+smooth([(.57,.64),(.59,.68),(.60,.88),(.57,.91),(.52,.90),(.50,.80)],4),tc,72,(x,y,0),sc=s);ball(.5,so,(x,y,.80*s),(s,s,.16*s),disp=.5,ds=9,seg=64)
    lf=mat('sl',(.13,.34,.05),.35,col2=(.24,.48,.09),nscale=2.5,sss=.25,sssc=(.4,1,.1));stm=mat('ss',(.17,.32,.07),.5)
    def sprout(x,y,z,s,k):
        tube([(x,y,z),(x+.03*s,y,z+.35*s),(x-.02*s,y,z+.75*s),(x,y,z+1.05*s)],.026*s,stm,[1.2,1,.8,.6]);r=random.Random(k)
        for i in range(k): t=.35+.65*i/(k-1);a=i*2.4+.3;leaf(.55*s*(1.15-.45*t),.17*s*(1.1-.4*t),lf,(x,y,z+1.05*s*t),(.55+.35*t,0,a),curl=.22)
    pot(-.05,0,1);sprout(-.05,0,.85,1.12,8);pot(1.5,.75,.72);sprout(1.5,.75,.62,.72,6)
    c=mat('cop',(.80,.32,.14),.24,1);X=-1.75;lathe(smooth([(0,0),(.42,0),(.44,.04),(.42,.62),(.36,.70),(.34,.70),(.40,.60),(.40,.06),(0,.05)],5),c,72,(X,.15,0))
    tube([(X+.38,.12,.22),(X+.62,.08,.42),(X+.86,.04,.86)],.06,c,[1.3,.9,.7]);lathe([(0,0),(.05,0),(.15,.12),(.15,.14),(0,.15)],c,32,(X+.86,.04,.84),(0,.62,0));tube([(X-.38,.15,.18),(X-.72,.15,.30),(X-.70,.15,.68),(X-.34,.15,.66)],.03,c);tube([(X-.30,.15,.68),(X-.1,.15,1.02),(X+.18,.15,1.0),(X+.34,.15,.66)],.028,c)
    r=random.Random(3);cl=ball(.05,so,(0,0,-9),disp=.6,ds=5,seg=16)
    for _ in range(70): dup(cl,(r.gauss(.75,.55),r.gauss(-.75,.25),.015),(r.uniform(0,3),r.uniform(0,3),0),r.uniform(.3,1.1))
    camera((0,-6.4,1.85),(0,0,.98),56,1.7,(0,-.3,1.2),z=1.26);render('shvatkids',q,exp=.2)
def kids(q):
    reset();studio(key=1.2);w=mat('wd',(.62,.36,.15),.45,col2=(.75,.48,.23),nscale=2,stretch=(1,8,1),coat=.25);cols=[(.85,.20,.02),(.04,.22,.62),(.90,.52,.05),(.10,.42,.75)]
    P=[mat('pn%d'%i,c,.3,coat=.4) for i,c in enumerate(cols)]
    def block(ch,loc,rz,m,s=.72):
        e=link(bpy.data.objects.new('bl',None));o=box((s,s,s),w,bev=.05);o.parent=e
        t=text(ch,m,s*1.02,.012,(0,-s/2-.002,-s*.31),bev=.004);t.parent=e;t=text(ch,m,s*1.02,.012,(s/2+.002,0,-s*.31),(math.pi/2,0,math.pi/2),bev=.004);t.parent=e
        for (a,b) in(((-1,-1),(1,-1)),((1,-1),(1,1)),((1,1),(-1,1)),((-1,1),(-1,-1))): h=s*.42;t=tube([(a[0]*h,-s/2-.002,a[1]*h),(b[0]*h,-s/2-.002,b[1]*h)],.012,m,res=2);t.parent=e
        e.location=loc;e.rotation_euler=(0,0,rz)
    block('א',(.75,0,.36),-.18,P[0]);block('ב',(-.05,.05,.36),.12,P[1]);block('ג',(.36,.02,1.08),-.05,P[2])
    b=ball(.46,P[3],(-1.25,-.1,.46),seg=64);lathe([(.462,-.07),(.467,0),(.462,.07)],P[2],96,(-1.25,-.1,.46),(.5,.35,0))
    g=P[0];lathe(smooth([(0,0),(.03,.03),(.10,.14),(.33,.32),(.40,.42),(.33,.50),(.10,.54),(.045,.58),(.04,.86),(0,.87)],6),P[0],72,(2.05,-.25,.0),(.0,.32,0));lathe([(.402,.41),(.41,.42),(.402,.44)],P[2],72,(2.05,-.25,0),(0,.32,0))
    for x,y,z,c in((-2.5,1.6,2.0,0),(-1.75,2.2,2.5,2),(-3.1,2.3,2.7,3),(2.6,2.0,2.35,1),(3.2,1.7,1.7,2)):
        m=mat('bal',cols[c],.14,coat=.7,sss=.3);ball(.52,m,(x,y,z),(1,1,1.17),fn=lambda a,t:1-.10*max(0,-math.cos(t))**3,seg=64);tube(smooth([(x,y,z-.6),(x+.07,y,z-1.1),(x-.04,y,z-1.7),(x+.05,y,-.4)],8),.006,mat('str',(.8,.8,.8),.6),res=1)
    camera((0,-6.4,1.7),(0,0,1.02),56,1.6,(0,-.35,.8),z=1.29);render('kids',q,exp=.15)
def family(q):
    reset();studio(key=1.15);c=mat('por',(.88,.90,.94),.1,coat=.8);g=mat('g',**GOLD);tea=mat('tea',(.35,.09,.012),.03,trans=.5,ior=1.33,coat=1);bl=mat('blu',(.02,.07,.24),.12,coat=.8)
    X=-.75;lathe(smooth([(0,0),(.30,0),(.33,.04),(.30,.09),(.52,.30),(.64,.58),(.58,.86),(.36,1.02),(.30,1.05)],7),bl,96,(X,.2,0));lathe(smooth([(.32,1.05),(.30,1.10),(.18,1.19),(.05,1.24),(.045,1.28),(.09,1.33),(.08,1.40),(0,1.43)],6),bl,96,(X,.2,0));torus(.325,.018,g,(X,.2,1.06));torus(.31,.018,g,(X,.2,.075));ball(.085,g,(X,.2,1.37))
    tube([(X+.52,.2,.42),(X+.80,.2,.52),(X+.90,.2,.88),(X+1.00,.2,1.10)],.085,bl,[1.7,1.15,.8,.72]);tube([(X-.50,.2,.88),(X-.95,.2,1.02),(X-1.05,.2,.55),(X-.56,.2,.36)],.045,bl)
    def cup(x,y):
        lathe(smooth([(0,.0),(.22,0),(.46,.05),(.52,.09),(.46,.08),(.2,.04),(0,.04)],5),c,72,(x,y,0));torus(.515,.010,g,(x,y,.088));lathe(smooth([(0,.05),(.15,.05),(.17,.09),(.28,.22),(.335,.45),(.35,.55),(.33,.55),(.31,.45),(.26,.24),(.14,.12),(0,.11)],5),c,72,(x,y,0));torus(.34,.010,g,(x,y,.55));lathe([(0,.47),(.315,.47)],tea,48,(x,y,0));tube([(x+.31,y,.47),(x+.52,y,.48),(x+.50,y,.24),(x+.26,y,.22)],.024,c)
    cup(.75,-.45);cup(1.75,.35)
    ck=mat('ck',(.50,.25,.08),.75,col2=(.68,.40,.16),nscale=4,bump=1,bscale=14);cp=mat('cp',(.045,.018,.008),.35);r=random.Random(9)
    for x,y,z,t in((-2.0,-.55,.08,0),(-1.95,-.5,.21,.05),(-2.05,-.52,.34,-.04),(-1.42,-.85,.30,1.05),(2.35,-.75,.08,0)):
        e=link(bpy.data.objects.new('c',None));o=ball(.34,ck,(0,0,0),(1,1,.23),disp=.10,ds=3,seed=x,seg=56);o.parent=e
        for _ in range(11): a=r.uniform(0,6.28);d=.27*math.sqrt(r.random());k=ball(.036,cp,(d*math.cos(a),d*math.sin(a),.072),(1,1,.8),seg=12,disp=.3,ds=3,seed=a);k.parent=e
        e.location=(x,y,z);e.rotation_euler=(t,0,r.uniform(0,6) if not t else .3)
    candle((2.7,1.2,0),.7,.17);candle((-2.7,1.4,0),1.0,.17)
    camera((0,-6.4,2.0),(0,0,.75),56,1.7,(0,-.2,.6),z=1.3);render('family',q,exp=.15)
def hanuka(q):
    reset();studio(key=.6);b=mat('br',(.86,.55,.20),.2,1);Z=.0
    lathe(smooth([(0,0),(.62,0),(.64,.05),(.50,.10),(.22,.16),(.09,.26),(.07,.42),(.13,.50),(.07,.58),(.06,.9),(.12,.98),(.06,1.06),(.06,1.72),(.14,1.80),(.10,1.84),(0,1.84)],5),b,72,(0,.2,0))
    def cupc(x,z): lathe(smooth([(0,0),(.05,.0),(.12,.07),(.13,.12),(.08,.13),(0,.13)],4),b,40,(x,.2,z))
    for i in range(1,5):
        R0=.36*i
        for s in(1,): 
            pts=[(R0*math.cos(t),.2,1.62-R0*.92*abs(math.sin(t))) for t in [math.pi*k/24 for k in range(25)]];tube(pts,.034,b)
        for s in(1,-1): cupc(s*R0,1.58);candle((s*R0,.2,1.70),.34,.042)
    candle((0,.2,1.84),.38,.045)
    bl=mat('dr',(.03,.12,.40),.25,coat=.5);w=wood('dw',(.20,.08,.028),(.34,.15,.06),.3);gd=mat('g',**GOLD)
    def dreidel(loc,rot,m,ch,s=1):
        e=link(bpy.data.objects.new('d',None));o=box((.42,.42,.42),m,(0,0,.45),bev=.03);o.parent=e
        o=mesh('py',[(-.2,-.2,.25),(.2,-.2,.25),(.2,.2,.25),(-.2,.2,.25),(0,0,0)],[(0,1,4),(1,2,4),(2,3,4),(3,0,4)],m,smooth=False);o.parent=e;o=lathe([(0,.66),(.035,.66),(.03,.95),(.045,.97),(0,.99)],gd,24);o.parent=e
        for i,c in enumerate(ch): t=text(c,gd,.36,.01,(.213*math.sin(i*math.pi/2),-.213*math.cos(i*math.pi/2),.0),(math.pi/2,0,i*math.pi/2),bev=.003);t.location=(t.location[0],t.location[1],.33);t.parent=e
        e.location=loc;e.rotation_euler=rot;e.scale=(s,)*3
    dreidel((-2.0,-.55,.16),(0,1.15,.5),bl,'נגהפ',1.05);dreidel((2.15,-.35,.0),(.10,.12,-.35),w,'גהפנ',1.1)
    cn=[lathe(smooth([(0,0),(.15,0),(.16,.012),(.15,.026),(.12,.022),(0,.022)],3),gd,40,(0,0,-9))][0];r=random.Random(2)
    for i in range(13): dup(cn,(1.35+r.uniform(-.35,.45),-.75+r.uniform(-.25,.2),.028*(i%3)),(r.uniform(-.06,.06),r.uniform(-.06,.06),0))
    camera((0,-6.4,1.9),(0,0,1.12),56,1.7,(0,-.1,1.2),z=1.35);render('hanuka',q,exp=.05)
def rosh(q):
    reset();studio(key=1.2);pm,pc=pommats()
    ap=mat('ap',(.46,.02,.015),.22,col2=(.80,.42,.08),nscale=2.2,stretch=(5,5,.7),coat=.5,ramp=(.45,.85));st0=mat('stm',(.12,.07,.03),.8);lf=mat('lf',(.10,.24,.05),.35,col2=(.18,.34,.08),nscale=3)
    pr=smooth([(0,.10),(.08,.03),(.20,.0),(.36,.14),(.47,.38),(.50,.60),(.42,.80),(.26,.88),(.12,.86),(.04,.78),(0,.75)],7)
    for x,y,s,ro in((-1.0,.1,1.12,(0,.06,0)),(-1.95,.55,1.0,(.08,-.1,1)),(-1.75,-.6,.92,(0,.1,2))):
        lathe(pr,ap,80,(x,y,0),ro,s,fn=lambda a,r,z:r*(1+.022*math.cos(a*5)*(1.2-z)));tube([(x,y,.72*s),(x+.03,y,.95*s),(x+.10,y,1.12*s)],.02,st0,[1,.8,1.2])
    leaf(.42,.13,lf,(-.92,.1,1.10),(.3,0,-1.1))
    gl=glass();ho=mat('ho',(.95,.42,.03),.02,trans=.92,ior=1.48);X=.72
    lathe(smooth([(0,0),(.40,0),(.46,.05),(.53,.32),(.50,.62),(.38,.82),(.38,.95),(.41,.97),(.36,.97),(.355,.82),(.47,.60),(.50,.32),(.43,.08),(0,.06)],6),gl,96,(X,.1,0));lathe(smooth([(0,.065),(.42,.085),(.492,.32),(.462,.60),(0,.60)],5),ho,72,(X,.1,0))
    w=wood('dw',(.30,.14,.05),(.48,.25,.10),.4);e=link(bpy.data.objects.new('dp',None))
    o=lathe([(0,1.35),(.035,1.34),(.03,.1)]+[(.12 if i%2 else .20,.08-.052*i) for i in range(9)]+[(0,-.42)],w,48);o.parent=e;e.location=(X+.02,.1,.92);e.rotation_euler=(0,.42,0)
    pomegranate((2.05,.35,.56),(-.35,.3,.5),1.12,pm,pc);halfpom((1.75,-.75,.38),(1.15,0,.2),.80)
    camera((0,-6.4,1.9),(.05,0,.82),56,1.7,(0,-.2,.7),z=1.24);render('rosh',q,exp=.15)
def trophy(q):
    reset();studio(key=.9);g=mat('g',**GOLD);k=mat('mb',(.012,.014,.022),.12,coat=.8,col2=(.05,.055,.075),nscale=3)
    box((.95,.95,.30),k,(0,0,.15),bev=.03);box((.78,.78,.10),g,(0,0,.35),bev=.02)
    lathe(smooth([(0,.40),(.30,.40),(.31,.44),(.18,.50),(.08,.60),(.07,.72),(.13,.80),(.07,.88),(.16,.98),(.42,1.16),(.56,1.48),(.60,1.85),(.63,1.90),(.60,1.92),(.56,1.86),(.52,1.5),(.38,1.2),(0,1.05)],7),g,96)
    for s in(1,-1): tube([(s*.56,0,1.72),(s*.95,0,1.82),(s*1.0,0,1.42),(s*.68,0,1.18),(s*.40,0,1.16)],.045,g)
    r=random.Random(4);C=[mat('cf%d'%i,c,.25,m) for i,(c,m) in enumerate([((.95,.65,.25),1),((.25,.60,1),.4),((1,.35,.06),.3),((.9,.93,.97),.9)])]
    for i in range(170):
        z=0.012 if i<80 else r.uniform(.1,2.6);x=r.uniform(-3.6,3.6);y=r.uniform(-1.6,2.2)
        if abs(x)<.8 and abs(y)<.8: continue
        o=mesh('c',[(-.05,-.025,0),(.05,-.025,.012),(.05,.025,0),(-.05,.025,.012)],[(0,1,2,3)],r.choice(C),smooth=False);o.location=(x,y,z);o.rotation_euler=(0,0,r.uniform(0,6)) if i<80 else (r.uniform(0,6),r.uniform(0,6),r.uniform(0,6))
    camera((0,-6.4,1.75),(0,0,1.08),56,1.6,(0,-.4,1.3),z=1.30);render('trophy',q,exp=.1)
def phone(q):
    reset();studio(key=1.0);k=mat('ph',(.012,.022,.055),.14,coat=1);g=mat('g',**GOLD);c=mat('pc0',(.90,.88,.82),.3)
    # גוף
    v=[];f=[];N=14;A=64
    P=smooth([(1.0,0),(1.02,.06),(.97,.16),(.80,.40),(.62,.66),(.52,.80),(.44,.86),(0,.88)],5)
    sq=lambda a:1/max(abs(math.cos(a))**5+abs(math.sin(a))**5,1e-6)**(1/5)
    o=lathe(P,k,A*2,fn=lambda a,r,z:r*sq(a)*.92);o.scale=(1.05,.86,1);o.rotation_euler=(0,0,0)
    d=link(bpy.data.objects.new('dl',None));T=[lathe(smooth([(0,.0),(.50,0),(.52,.03),(.50,.06),(0,.06)],4),g,72)]
    T.append(lathe([(0,.065),(.30,.065)],c,64));T.append(lathe(smooth([(0,.09),(.17,.09),(.19,.07)],3),g,48))
    pl=mat('hole',(.93,.91,.86),.35)
    for i in range(10):
        a=math.radians(60+i*30-90);p=(.385*math.cos(a),.385*math.sin(a));T.append(lathe([(0,.064),(.075,.064)],pl,32,(p[0],p[1],.001)));T.append(torus(.078,.012,g,(p[0],p[1],.066)));t=text(str((10-i)%10),mat('ink',(.01,.015,.04),.4),.105,.001,(p[0],p[1]-.035,.068),(0,0,0),bev=0);T.append(t)
    for t in T:t.parent=d
    d.location=(0,-.70,.47);d.rotation_euler=(math.radians(52),0,0)
    for s in(1,-1):
        for y in(-.12,.12): tube([(s*.42,y,.82),(s*.42,y,1.06)],.035,g)
    tube([(-.95,0,1.16),(-.5,0,1.24),(0,0,1.26),(.5,0,1.24),(.95,0,1.16)],.135,k,[1,.9,.85,.9,1])
    for s in(1,-1): lathe(smooth([(0,-.30),(.22,-.30),(.27,-.27),(.26,-.18),(.15,-.05),(.12,.06),(0,.10)],5),k,56,(s*1.02,0,1.14),(0,-s*.12,0));torus(.262,.012,g,(s*1.05,0,.90),(0,-s*.12,0))
    pts=[];base=smooth([(-1.04,0,.86),(-1.10,-.05,.45),(-1.45,-.22,.08),(-2.0,-.35,.075),(-2.35,.1,.075),(-1.9,.6,.075),(-1.2,.75,.075),(-.7,.7,.12)],60)
    for i,p in enumerate(base): a=i*.95;pts.append((p[0]+.048*math.cos(a),p[1]+.03*math.sin(a),p[2]+.048*math.sin(a)))
    tube(pts,.017,k,res=2)
    camera((0,-6.4,2.3),(0,0,.74),56,1.7,(0,-.7,.6),z=1.17);render('phone',q,exp=.2)
if __name__=='__main__':
    q=int(sys.argv[1])
    for n in sys.argv[2:]:
        try: globals()[n](q)
        except Exception as e:
            import traceback;traceback.print_exc();print('FAILED',n)
