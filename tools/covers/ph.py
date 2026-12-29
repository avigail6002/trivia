# חפצים סרוקים אמיתיים (Poly Haven, CC0) בתוך אותו סטודיו
from st import *
import st
def clear(m):
    m.use_nodes=True;nt=m.node_tree;nt.nodes.clear();o=nt.nodes.new('ShaderNodeOutputMaterial');mx=nt.nodes.new('ShaderNodeMixShader');t=nt.nodes.new('ShaderNodeBsdfTransparent');g=nt.nodes.new('ShaderNodeBsdfGlossy');f=nt.nodes.new('ShaderNodeFresnel');f.inputs['IOR'].default_value=1.35
    g.inputs['Roughness'].default_value=.02;t.inputs[0].default_value=(.97,.98,1,1);nt.links.new(f.outputs[0],mx.inputs[0]);nt.links.new(t.outputs[0],mx.inputs[1]);nt.links.new(g.outputs[0],mx.inputs[2]);nt.links.new(mx.outputs[0],o.inputs[0])
def load(m,only=None,size=1,axis=None,split=False):
    b=set(bpy.data.objects);bpy.ops.import_scene.gltf(filepath=os.path.abspath(f'ph/{m}/{m}.gltf'));new=[o for o in bpy.data.objects if o not in b]
    if only:
        for o in [o for o in new if o.type=='MESH' and not any(k in o.name for k in only)]: new.remove(o);bpy.data.objects.remove(o)
    bpy.context.view_layer.update()
    P=[o.matrix_world@Vector(c) for o in new if o.type=='MESH' for c in o.bound_box]
    lo=Vector([min(p[i] for p in P) for i in range(3)]);hi=Vector([max(p[i] for p in P) for i in range(3)]);d=hi-lo
    s=size/(max(d) if axis is None else d[axis])
    for o in new:
        if o.type=='MESH':
            for m_ in o.data.materials:
                if m_ and ('glass' in m_.name.lower() or 'lense' in m_.name) and 'wine' not in m_.name: clear(m_)
    c=link(bpy.data.objects.new('c',None));e=link(bpy.data.objects.new('e',None))
    for o in new:
        if not o.parent:o.parent=c
    c.location=(-(lo.x+hi.x)/2*s,-(lo.y+hi.y)/2*s,-lo.z*s);c.scale=(s,)*3;c.parent=e;e['h']=d.z*s;return e
def put(e,loc=(0,0,0),rot=(0,0,0),sc=1):
    e.location=loc;e.rotation_euler=rot;e.scale=(sc,)*3;return e
def ground(e,z=0):
    # מניח את החפץ על השולחן גם כשהוא מוטה
    bpy.context.view_layer.update();dg=bpy.context.evaluated_depsgraph_get();m=1e9
    def w(o):
        nonlocal m
        if o.type=='MESH':
            M=o.matrix_world
            for v in o.data.vertices:m=min(m,(M@v.co).z)
        for c in o.children:w(c)
    w(e);e.location.z+=z-m;return e
def obj(m,loc,rot=(0,0,0),size=1,only=None,axis=None): return ground(put(load(m,only,size,axis),loc,rot),loc[2])
