from sc1 import *
import st,sys
def sprig(q):
    reset();studio(floor=False,bokeh=False,key=2.3,cool=.6);st.R.seed(21)
    bark=mat('bark',(.055,.030,.020),.8,col2=(.16,.10,.075),nscale=9,bump=.9,bscale=22);ms=(petalmat(),mat('cen',(.55,.05,.16),.5),mat('fil',(1,.80,.86),.5),mat('ant',(1,.55,.08),.5))
    bud=mat('bud',(.85,.28,.45),.45,sss=.3,col2=(1,.62,.72),nscale=3);sep=mat('sep',(.30,.07,.06),.6);lf=mat('lf',(.16,.32,.05),.4,sss=.15,sssc=(.3,1,.1),col2=(.28,.45,.09))
    B=[([(-2.9,0,-.95),(-2.45,0,-.2),(-1.7,0,.42),(-.7,0,.68),(.4,0,.62),(1.4,0,.80),(2.3,0,1.02),(2.95,0,.98)],.085,(.95,.22)),([(-1.75,0,.40),(-1.5,-.1,.85),(-1.05,-.1,1.15)],.045,(1.1,.35)),([(.3,0,.64),(.75,-.1,1.02),(1.2,-.1,1.22)],.04,(1.1,.35)),([(-.75,0,.68),(-.25,-.15,.35),(.2,-.2,.15)],.04,(1.1,.35)),([(-2.5,0,-.3),(-2.0,-.1,-.42),(-1.6,-.1,-.75)],.04,(1.1,.35)),([(1.5,0,.82),(1.95,-.1,.55),(2.35,-.15,.42)],.035,(1.1,.35))]
    P=[flower(1,ms) for _ in range(3)]
    def place(p,sz,face):
        src=st.R.choice(P);e=link(bpy.data.objects.new('i',None));qq=Vector(face).to_track_quat('Z','Y');e.location=p;e.rotation_mode='QUATERNION';e.rotation_quaternion=qq@Euler((0,0,st.R.uniform(0,6.28))).to_quaternion();e.scale=(sz,)*3
        for c in src.children: n=link(c.copy());n.parent=e
    for li,(pts,r,(a,b)) in enumerate(B):
        s=smooth(pts,9);s=[(p[0]+.05*noise.noise(Vector(p)*3),p[1],p[2]+.05*noise.noise(Vector(p)*3+Vector((9,0,0)))) for p in s];n=len(s)
        tube(s,r,bark,[a+(b-a)*i/n for i in range(n)],res=8)
        for i in range(8 if li==0 else 7,n,6 if li==0 else 5):
            p=Vector(s[i]);
            for _ in range(st.R.choice([1,1,2])):
                d=Vector((st.R.uniform(-1,1),st.R.uniform(-1.4,-.4),st.R.uniform(-.8,1))).normalized();place(p+d*.17,st.R.uniform(.25,.33),d+Vector((0,-.6,0)))
        for i in range(5,n,7):
            p=Vector(s[i]);d=Vector((st.R.uniform(-1,1),st.R.uniform(-.6,.2),st.R.uniform(-1,1))).normalized();ball(.065,bud,p+d*.2,sc=(1,1,1.35),rot=d.to_track_quat('Z','Y').to_euler(),seg=20);ball(.045,sep,p+d*.13,seg=12);tube([p,p+d*.13],.012,sep,res=2)
        p=Vector(s[-1]);d=(p-Vector(s[-3])).normalized();place(p,.27,(d.x*.5,-1,.3))
        if li in(0,1,5): 
            for k in(-.5,.5): leaf(.34,.075,lf,p,((d+Vector((0,-.2,k))).to_track_quat('Y','Z')).to_euler(),curl=.1)
    for s in P:
        for c in list(s.children): c.hide_render=True
    camera((0,-9,.15),(0,0,.15),46,20,(0,-.2,.2),z=1);render('sprig',q,w=1200,h=560,transparent=True,exp=.3)
sprig(int(sys.argv[1]))
