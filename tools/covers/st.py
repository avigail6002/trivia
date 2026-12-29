# סטודיו: אותו שולחן, אותה תאורת אש-וקרח, אותו עומק שדה לכל התמונות
import bpy, math, random, sys, os
from mathutils import Vector, Matrix, noise, Euler
R=random.Random(7)
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    global R; R.seed(7)
def link(o):
    bpy.context.scene.collection.objects.link(o); return o
def mat(name,col=(.8,.8,.8),rough=.4,metal=0,sss=0,sssc=None,trans=0,ior=1.45,coat=0,emit=None,es=0,sheen=0,alpha=1,col2=None,nscale=4,bump=0,bscale=30,ramp=(.35,.65),rough2=None,detail=4,coord='Object',stretch=None):
    m=bpy.data.materials.new(name); m.use_nodes=True; nt=m.node_tree; b=nt.nodes.get('Principled BSDF')
    c=lambda x:(*x,1)
    b.inputs['Base Color'].default_value=c(col); b.inputs['Roughness'].default_value=rough; b.inputs['Metallic'].default_value=metal
    b.inputs['IOR'].default_value=ior; b.inputs['Transmission Weight'].default_value=trans; b.inputs['Coat Weight'].default_value=coat; b.inputs['Coat Roughness'].default_value=.08
    if sss: b.inputs['Subsurface Weight'].default_value=sss; b.inputs['Subsurface Radius'].default_value=sssc or (1,.3,.15); b.inputs['Subsurface Scale'].default_value=.05
    if emit: b.inputs['Emission Color'].default_value=c(emit); b.inputs['Emission Strength'].default_value=es
    if sheen: b.inputs['Sheen Weight'].default_value=sheen
    if col2 or bump or rough2 is not None:
        tc=nt.nodes.new('ShaderNodeTexCoord'); mp=nt.nodes.new('ShaderNodeMapping'); nt.links.new(tc.outputs[coord],mp.inputs[0])
        if stretch: mp.inputs['Scale'].default_value=stretch
    if col2 or rough2 is not None:
        n=nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value=nscale; n.inputs['Detail'].default_value=detail; nt.links.new(mp.outputs[0],n.inputs['Vector'])
        r=nt.nodes.new('ShaderNodeMapRange'); r.inputs[1].default_value,r.inputs[2].default_value=ramp; nt.links.new(n.outputs[0],r.inputs[0])
        if col2:
            x=nt.nodes.new('ShaderNodeMix'); x.data_type='RGBA'; x.inputs[6].default_value=c(col); x.inputs[7].default_value=c(col2); nt.links.new(r.outputs[0],x.inputs[0]); nt.links.new(x.outputs[2],b.inputs['Base Color'])
        if rough2 is not None:
            x=nt.nodes.new('ShaderNodeMapRange'); x.inputs[3].default_value=rough; x.inputs[4].default_value=rough2; nt.links.new(r.outputs[0],x.inputs[0]); nt.links.new(x.outputs[0],b.inputs['Roughness'])
    if bump:
        n=nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value=bscale; n.inputs['Detail'].default_value=6; nt.links.new(mp.outputs[0],n.inputs['Vector'])
        u=nt.nodes.new('ShaderNodeBump'); u.inputs['Strength'].default_value=bump; u.inputs['Distance'].default_value=.02; nt.links.new(n.outputs[0],u.inputs['Height']); nt.links.new(u.outputs[0],b.inputs['Normal'])
    return m
def mesh(name,v,f,m=None,smooth=True,sub=0):
    me=bpy.data.meshes.new(name); me.from_pydata(v,[],f); me.update()
    if smooth: me.polygons.foreach_set('use_smooth',[True]*len(me.polygons))
    o=link(bpy.data.objects.new(name,me))
    if m: me.materials.append(m)
    if sub: s=o.modifiers.new('s','SUBSURF'); s.levels=s.render_levels=sub
    return o
def lathe(prof,m,seg=96,loc=(0,0,0),rot=(0,0,0),sc=1,fn=None,sub=0):
    v=[];f=[];n=len(prof)
    for i in range(seg):
        a=2*math.pi*i/seg
        for (r,z) in prof:
            k=fn(a,r,z) if fn else r
            v.append((k*math.cos(a),k*math.sin(a),z))
    for i in range(seg):
        for j in range(n-1): a=i*n+j; b=((i+1)%seg)*n+j; f.append((a,b,b+1,a+1))
    o=mesh('lathe',v,f,m,sub=sub); o.location=loc; o.rotation_euler=rot; o.scale=(sc,)*3 if not hasattr(sc,'__len__') else sc
    return o
def smooth(pts,k=8):
    # catmull-rom לפרופיל חלק
    P=[pts[0]]+list(pts)+[pts[-1]];o=[]
    for i in range(1,len(P)-2):
        a,b,c,d=P[i-1:i+3]
        for s in range(k):
            t=s/k;o.append(tuple(.5*(2*b[q]+(c[q]-a[q])*t+(2*a[q]-5*b[q]+4*c[q]-d[q])*t*t+(3*b[q]-a[q]-3*c[q]+d[q])*t**3) for q in range(len(b))))
    o.append(pts[-1]);return o
def ball(r,m,loc=(0,0,0),sc=(1,1,1),rot=(0,0,0),seg=48,disp=0,ds=2,seed=0,fn=None):
    v=[];f=[];ring=seg//2
    for j in range(ring+1):
        t=math.pi*j/ring
        for i in range(seg):
            a=2*math.pi*i/seg;p=Vector((math.sin(t)*math.cos(a),math.sin(t)*math.sin(a),math.cos(t)))
            k=r*(1+disp*noise.noise(p*ds+Vector((seed*3.1,0,0)))) if disp else r
            if fn:k*=fn(a,t)
            v.append(p*k)
    for j in range(ring):
        for i in range(seg): f.append((j*seg+i,(j+1)*seg+i,(j+1)*seg+(i+1)%seg,j*seg+(i+1)%seg))
    o=mesh('ball',v,f,m);o.location=loc;o.scale=sc;o.rotation_euler=rot;return o
def tube(pts,r,m,radii=None,res=6,loc=(0,0,0),rot=(0,0,0),cyclic=False):
    c=bpy.data.curves.new('t','CURVE');c.dimensions='3D';c.bevel_depth=r;c.bevel_resolution=res;c.resolution_u=10;c.use_fill_caps=True
    s=c.splines.new('NURBS' if len(pts)>3 else 'POLY');s.points.add(len(pts)-1)
    for i,p in enumerate(pts): s.points[i].co=(*p,1); s.points[i].radius=radii[i] if radii else 1
    if s.type=='NURBS': s.use_endpoint_u=True;s.order_u=4
    s.use_cyclic_u=cyclic
    c.materials.append(m);o=link(bpy.data.objects.new('t',c));o.location=loc;o.rotation_euler=rot;return o
def box(sz,m,loc=(0,0,0),rot=(0,0,0),bev=.02,seg=4):
    x,y,z=[q/2 for q in sz];v=[(a*x,b*y,c*z) for a in(-1,1) for b in(-1,1) for c in(-1,1)]
    o=mesh('box',v,[(0,1,3,2),(4,6,7,5),(0,4,5,1),(2,3,7,6),(0,2,6,4),(1,5,7,3)],m,smooth=True)
    if bev: b=o.modifiers.new('b','BEVEL');b.width=bev;b.segments=seg;b.harden_normals=True
    o.location=loc;o.rotation_euler=rot;return o
def dup(o,loc,rot=(0,0,0),sc=1):
    n=link(o.copy());n.location=loc;n.rotation_euler=rot;n.scale=(sc,)*3 if not hasattr(sc,'__len__') else sc;return n
def leaf(L,W,m,loc=(0,0,0),rot=(0,0,0),curl=.25,fold=.18,n=14,tip=1.5):
    v=[];f=[];k=7
    for i in range(n+1):
        t=i/n;w=W*math.sin(math.pi*min(1,t**.8))**.85*(1-.25*t) if 0<t<1 else 0.001
        for j in range(k):
            s=(j/(k-1)*2-1);v.append((s*w,t*L,abs(s)*w*fold*2-curl*L*t*t+.03*W*math.sin(t*16)*abs(s)))
    for i in range(n):
        for j in range(k-1): a=i*k+j;f.append((a,a+1,a+k+1,a+k))
    o=mesh('leaf',v,f,m,sub=1);o.location=loc;o.rotation_euler=rot;return o
def light(loc,target,size,power,col,sy=None):
    l=bpy.data.lights.new('l','AREA');l.size=size;l.energy=power;l.color=col
    if sy:l.shape='RECTANGLE';l.size_y=sy
    o=link(bpy.data.objects.new('l',l));o.location=loc;o.rotation_euler=(Vector(target)-Vector(loc)).to_track_quat('-Z','Y').to_euler();return o
GOLD=dict(col=(.92,.62,.24),rough=.2,metal=1); SILV=dict(col=(.86,.87,.9),rough=.17,metal=1)
def wood(name='w',c1=(.030,.014,.008),c2=(.085,.038,.018),rough=.32,st=(1.2,9,1)):
    return mat(name,c1,rough,col2=c2,nscale=2.2,stretch=st,detail=9,ramp=(.3,.7),bump=.12,bscale=6,rough2=rough+.14,coat=.25)
def studio(floor=None,bokeh=True,warm=1,cool=1,key=1,back=(.010,.020,.045),seed=3,hdr=.10):
    sc=bpy.context.scene
    w=bpy.data.worlds.new('w');sc.world=w;w.use_nodes=True;nt=w.node_tree;bg=nt.nodes['Background']
    env=nt.nodes.new('ShaderNodeTexEnvironment');env.image=bpy.data.images.load(os.path.abspath('tex/venice_sunset_1k.hdr'))
    lp=nt.nodes.new('ShaderNodeLightPath');b2=nt.nodes.new('ShaderNodeBackground');
    tw=nt.nodes.new('ShaderNodeTexCoord');sx=nt.nodes.new('ShaderNodeSeparateXYZ');nt.links.new(tw.outputs['Window'],sx.inputs[0]);cr=nt.nodes.new('ShaderNodeValToRGB');cr.color_ramp.interpolation='EASE'
    E=cr.color_ramp.elements;E[0].position=0;E[0].color=(.008,.026,.070,1);E[1].position=1;E[1].color=(.058,.022,.016,1);k=E.new(.5);k.color=(*back,1);nt.links.new(sx.outputs[0],cr.inputs[0])
    b2.inputs[0].default_value=(*back,1);nt.links.new(cr.outputs[0],b2.inputs[0]);mx=nt.nodes.new('ShaderNodeMixShader')
    nt.links.new(env.outputs[0],bg.inputs[0]);bg.inputs[1].default_value=hdr
    nt.links.new(lp.outputs['Is Camera Ray'],mx.inputs[0]);nt.links.new(bg.outputs[0],mx.inputs[1]);nt.links.new(b2.outputs[0],mx.inputs[2]);nt.links.new(mx.outputs[0],nt.nodes['World Output'].inputs[0])
    if floor!=False:
        fm=floor or wood();o=mesh('floor',[(-30,-20,0),(30,-20,0),(30,16,0),(-30,16,0)],[(0,1,2,3)],fm,smooth=False)
    light((1.5,-3.2,5.5),(0,0,.6),3,190*key,(1,.95,.88))
    light((-1.8,-6.5,2.2),(0,0,.8),4,60*key,(.93,.96,1))
    light((5,2.6,2.6),(0,0,.7),1.6,330*warm,(1,.42,.12))
    light((-5,2.4,2.6),(0,0,.7),1.6,330*cool,(.22,.52,1))
    if bokeh:
        r=random.Random(seed)
        for i in range(110):
            x=r.uniform(-15,15);cw=x>r.uniform(-3.5,3.5)
            col=(1,.40,.08) if cw else (.18,.50,1)
            e=mat('bk',(0,0,0),emit=col,es=r.choice([1.2,2,3,5,9]));ball(r.uniform(.03,.085),e,(x,r.uniform(14,19),r.uniform(-.4,7.5)),seg=24)
_dark=studio
def studio(floor=None,bokeh=True,warm=1,cool=1,key=1,back=None,seed=3,hdr=.10):
    # LIGHT=1: בלי הסטודיו הכהה – רקע שמנת נקי ואור יום רך
    if not os.environ.get('LIGHT'): return _dark(floor,bokeh,warm,cool,key,back or (.010,.020,.045),seed,hdr)
    sc=bpy.context.scene;w=bpy.data.worlds.new('w');sc.world=w;w.use_nodes=True;nt=w.node_tree;bg=nt.nodes['Background']
    env=nt.nodes.new('ShaderNodeTexEnvironment');env.image=bpy.data.images.load(os.path.abspath('tex/venice_sunset_1k.hdr'));hs=nt.nodes.new('ShaderNodeHueSaturation');hs.inputs['Saturation'].default_value=.35;nt.links.new(env.outputs[0],hs.inputs['Color']);nt.links.new(hs.outputs[0],bg.inputs[0]);bg.inputs[1].default_value=.55
    n=24;v=[];fc=[]
    pr=[(-30,0)]+[(9+6*math.sin(i/12*math.pi/2),6-6*math.cos(i/12*math.pi/2)) for i in range(13)]+[(15,40)]
    for y,z in pr: v+=[(-60,y,z),(60,y,z)]
    for i in range(len(pr)-1): fc.append((2*i,2*i+1,2*i+3,2*i+2))
    mesh('floor',v,fc,mat('cyc',(.86,.77,.63),.75))
    light((-4,-3.5,6.5),(0,0,.5),3,900,(1,.96,.9));light((5,-2,3.5),(0,0,.6),5,170,(.9,.95,1));light((0,7,7),(0,12,3),6,700,(1,.93,.82))
def camera(loc=(0,-6.2,1.9),target=(0,0,.75),lens=62,f=2.0,focus=None,z=1.5):
    loc=tuple(Vector(target)+(Vector(loc)-Vector(target))*z);f=f*.16
    c=bpy.data.cameras.new('c');c.lens=lens;o=link(bpy.data.objects.new('c',c));o.location=loc
    o.rotation_euler=(Vector(target)-Vector(loc)).to_track_quat('-Z','Y').to_euler();c.dof.use_dof=True;c.dof.aperture_fstop=f*.1 if False else f
    c.dof.focus_distance=(Vector(focus or target)-Vector(loc)).length;c.dof.aperture_blades=0;bpy.context.scene.camera=o;return o
def render(name,q=0,w=1080,h=528,transparent=False,exp=0):
    s=bpy.context.scene;s.render.engine='CYCLES';s.render.threads_mode='FIXED';s.render.threads=int(os.environ.get('TH','4'));s.cycles.device='CPU';s.cycles.samples=[24,48][q];s.cycles.use_adaptive_sampling=True;s.cycles.adaptive_threshold=.02;s.cycles.use_denoising=True;s.cycles.denoiser='OPENIMAGEDENOISE'
    s.cycles.max_bounces=10;s.cycles.transmission_bounces=10;s.cycles.caustics_reflective=False;s.cycles.caustics_refractive=False;s.cycles.sample_clamp_indirect=6
    s.render.resolution_x=w if q else w//2;s.render.resolution_y=h if q else h//2;s.render.film_transparent=transparent
    s.view_settings.view_transform='AgX'
    try:s.view_settings.look='AgX - Medium High Contrast'
    except Exception as e:print(e)
    s.view_settings.exposure=exp-(.42 if os.environ.get('LIGHT') else 0);s.render.image_settings.file_format='PNG';s.render.filepath=os.path.abspath(f'out/{name}.png');bpy.ops.render.render(write_still=True)
