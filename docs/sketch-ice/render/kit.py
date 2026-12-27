import bpy, bmesh, sys, math, random, os, time
from mathutils import Vector, noise, Matrix
bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene
ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(max(0, min(1, (x - a) / (b - a)))); mix = lambda a, b, t: a + (b - a) * t
def mat(name):
    m = bpy.data.materials.new(name); m.use_nodes = True; n = m.node_tree; n.nodes.clear(); return m, n, n.nodes.new('ShaderNodeOutputMaterial')
def obj(name, me, m, smooth=True):
    o = bpy.data.objects.new(name, me); sc.collection.objects.link(o)
    if m and not me.materials: me.materials.append(m)
    if smooth:
        for f in me.polygons: f.use_smooth = True
    return o
def solid(name, col, rough=.4, metal=0, coat=0, emit=None, es=0):
    m, n, O = mat(name); p = n.nodes.new('ShaderNodeBsdfPrincipled'); p.inputs['Base Color'].default_value = (*col, 1); p.inputs['Roughness'].default_value = rough; p.inputs['Metallic'].default_value = metal; p.inputs['Coat Weight'].default_value = coat; p.inputs['Coat Roughness'].default_value = .12
    if emit: p.inputs['Emission Color'].default_value = (*emit, 1); p.inputs['Emission Strength'].default_value = es
    n.links.new(p.outputs[0], O.inputs[0]); m['p'] = 1; return m
P = lambda m: next(x for x in m.node_tree.nodes if x.type == 'BSDF_PRINCIPLED')
def ice(name='ice', tint=(.93, .975, 1), absorb=(.55, .82, .95), dens=.3, scale=2.2, glow=False):
    m, n, O = mat(name); L = n.links.new; N = n.nodes.new
    g = N('ShaderNodeBsdfPrincipled'); g.inputs['Transmission Weight'].default_value = 1; g.inputs['IOR'].default_value = 1.31; g.inputs['Base Color'].default_value = (*tint, 1); tc = N('ShaderNodeTexCoord'); no = N('ShaderNodeTexNoise'); no.inputs['Scale'].default_value = scale; no.inputs['Detail'].default_value = 6
    ra = N('ShaderNodeMapRange'); ra.inputs[1].default_value = .48; ra.inputs[2].default_value = .74; ra.inputs[3].default_value = .02; ra.inputs[4].default_value = .32; L(tc.outputs['Object'], no.inputs['Vector']); L(no.outputs[0], ra.inputs[0]); L(ra.outputs[0], g.inputs['Roughness'])
    bu = N('ShaderNodeBump'); bu.inputs['Strength'].default_value = .12; bu.inputs['Distance'].default_value = .05; L(no.outputs[0], bu.inputs['Height']); L(bu.outputs[0], g.inputs['Normal'])
    lp = N('ShaderNodeLightPath'); tr = N('ShaderNodeBsdfTransparent'); tr.inputs[0].default_value = (.84, .93, .98, 1); mx = N('ShaderNodeMixShader'); L(lp.outputs['Is Shadow Ray'], mx.inputs[0]); L(g.outputs[0], mx.inputs[1]); L(tr.outputs[0], mx.inputs[2]); L(mx.outputs[0], O.inputs[0])
    ab = N('ShaderNodeVolumeAbsorption'); ab.inputs['Color'].default_value = (*absorb, 1); ab.inputs['Density'].default_value = dens; L(ab.outputs[0], O.inputs[1]); return m
def lava(name='lava', strength=1.3, scale=2.1, heat=.25):
    m, n, O = mat(name); L = n.links.new; N = n.nodes.new; p = N('ShaderNodeBsdfPrincipled'); p.inputs['Base Color'].default_value = (.30, .07, .02, 1); p.inputs['Metallic'].default_value = .8; p.inputs['Roughness'].default_value = .3
    tc = N('ShaderNodeTexCoord'); no = N('ShaderNodeTexNoise'); no.inputs['Scale'].default_value = scale; no.inputs['Detail'].default_value = 8; no.inputs['Roughness'].default_value = .62; no.inputs['Distortion'].default_value = .5; ad = N('ShaderNodeMath'); ad.inputs[1].default_value = heat; ad.name = 'heat'; cr = N('ShaderNodeValToRGB'); e = cr.color_ramp.elements
    e[0].position = .36; e[0].color = (0, 0, 0, 1); e[1].position = .98; e[1].color = (1, .36, .035, 1)
    for pos, c in [(.50, (.09, .003, 0, 1)), (.64, (.55, .035, .001, 1)), (.82, (1, .15, .006, 1))]: x = e.new(pos); x.color = c
    lw = N('ShaderNodeLayerWeight'); lw.inputs[0].default_value = .45; r = N('ShaderNodeMapRange'); r.inputs[1].default_value = .05; r.inputs[2].default_value = .8; r.inputs[3].default_value = strength; r.inputs[4].default_value = strength * .16
    for a, b in [(tc.outputs['Object'], no.inputs['Vector']), (no.outputs[0], ad.inputs[0]), (ad.outputs[0], cr.inputs[0]), (cr.outputs[0], p.inputs['Emission Color']), (lw.outputs[1], r.inputs[0]), (r.outputs[0], p.inputs['Emission Strength']), (p.outputs[0], O.inputs[0])]: L(a, b)
    return m
def rbox(sx, sy, sz, r, seg=6):
    b = bmesh.new(); bmesh.ops.create_cube(b, size=1); bmesh.ops.scale(b, vec=(sx, sy, sz), verts=b.verts[:]); bmesh.ops.bevel(b, geom=b.edges[:] + b.verts[:], offset=r, segments=seg, profile=.5, affect='EDGES'); me = bpy.data.meshes.new('b'); b.to_mesh(me); return me
def rough_ice(sx, sy, sz, r, seed=0, cuts=16, amp=1):
    b = bmesh.new(); bmesh.ops.create_cube(b, size=2); bmesh.ops.subdivide_edges(b, edges=b.edges[:], cuts=cuts, use_grid_fill=True); off = Vector((seed * 3.1, seed * 1.7, 7)); h = Vector((sx, sy, sz)) / 2
    for v in b.verts:
        c = Vector([a * k for a, k in zip(v.co, h)]); q = Vector([max(-k + r, min(k - r, a)) for a, k in zip(c, h)]); d = c - q; c = q + d.normalized() * r if d.length > 1e-6 else c
        c += c.normalized() * amp * (.07 * noise.noise(c * 1.1 + off) + .02 * noise.noise(c * 3 + off)); v.co = c
    me = bpy.data.meshes.new('i'); b.to_mesh(me); return me
def area(loc, sx, sy, col, power, aim=(0, 0, 0)):
    l = bpy.data.lights.new('a', 'AREA'); l.shape = 'RECTANGLE'; l.size = sx; l.size_y = sy; l.color = col; l.energy = power; o = bpy.data.objects.new('a', l); sc.collection.objects.link(o); o.location = loc; o.rotation_euler = (Vector(aim) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); return o
def keep_off(floor):
    # הפנסים לא משתקפים ברצפה, רק באובייקטים
    col = bpy.data.collections.new('lit'); [col.objects.link(o) for o in sc.objects if o.type in ('MESH', 'FONT') and o is not floor]
    for o in sc.objects:
        if o.type == 'LIGHT' and o.data.type == 'AREA': o.light_linking.receiver_collection = col
def card(loc, sx, sy, col, s, rot=0):
    m, n, O = mat('card'); e = n.nodes.new('ShaderNodeEmission'); tc = n.nodes.new('ShaderNodeTexCoord'); g = n.nodes.new('ShaderNodeTexGradient'); g.gradient_type = 'SPHERICAL'; k = n.nodes.new('ShaderNodeMath'); k.operation = 'MULTIPLY'; k.inputs[1].default_value = s; e.inputs[0].default_value = (*col, 1)
    n.links.new(tc.outputs['Object'], g.inputs[0]); n.links.new(g.outputs[0], k.inputs[0]); n.links.new(k.outputs[0], e.inputs[1]); n.links.new(e.outputs[0], O.inputs[0]); b = bmesh.new(); bmesh.ops.create_grid(b, x_segments=1, y_segments=1, size=1); me = bpy.data.meshes.new('c'); b.to_mesh(me); o = obj('card', me, m); o.matrix_world = Matrix.Translation(loc) @ Matrix.Rotation(math.pi / 2, 4, 'X') @ Matrix.Diagonal((sx, sy, 1, 1)); o.visible_camera = o.visible_glossy = o.visible_diffuse = o.visible_shadow = False; return o
def two(name, heat):
    # ליבה שעוברת מכחול לגחלת
    m = lava(name, 1.3, 1.6, heat); n = m.node_tree; O = next(x for x in n.nodes if x.type == 'OUTPUT_MATERIAL'); p = P(m); q = n.nodes.new('ShaderNodeBsdfPrincipled'); q.inputs['Base Color'].default_value = (.03, .22, .7, 1); q.inputs['Roughness'].default_value = .3; q.inputs['Emission Color'].default_value = (.02, .24, .9, 1); q.inputs['Emission Strength'].default_value = .55; x = n.nodes.new('ShaderNodeMixShader'); x.name = 'mix'; x.inputs[0].default_value = 0
    n.links.new(q.outputs[0], x.inputs[1]); n.links.new(p.outputs[0], x.inputs[2]); n.links.new(x.outputs[0], O.inputs[0]); return m
def point(loc, col, power, size=.2):
    l = bpy.data.lights.new('p', 'POINT'); l.color = col; l.energy = power; l.shadow_soft_size = size; o = bpy.data.objects.new('p', l); sc.collection.objects.link(o); o.location = loc; o.visible_camera = o.visible_transmission = o.visible_glossy = False; return o
def world(col, s):
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; b = w.node_tree.nodes['Background']; b.inputs[0].default_value = (*col, 1); b.inputs[1].default_value = s
def camera(lens=70):
    c = bpy.data.cameras.new('c'); o = bpy.data.objects.new('c', c); sc.collection.objects.link(o); sc.camera = o; c.lens = lens; c.sensor_fit = 'VERTICAL'; c.sensor_height = 24; return o
def look(o, loc, aim): o.location = loc; o.rotation_euler = (Vector(aim) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
def render(out, w, h, spp, frames, setup, bounces=12):
    os.makedirs(out, exist_ok=True); r = sc.render; r.engine = 'CYCLES'; r.resolution_x = w; r.resolution_y = h; r.image_settings.file_format = 'PNG'; r.image_settings.color_depth = '16'; r.use_persistent_data = True; c = sc.cycles; c.device = 'CPU'; c.samples = spp; c.use_adaptive_sampling = True; c.adaptive_threshold = .03; c.use_denoising = True; c.denoiser = 'OPENIMAGEDENOISE'
    c.max_bounces = c.transmission_bounces = bounces; c.transparent_max_bounces = 20; c.glossy_bounces = 5; c.diffuse_bounces = 3; c.caustics_reflective = False; c.sample_clamp_indirect = 6; c.blur_glossy = .5; sc.view_settings.view_transform = 'Khronos PBR Neutral'; sc.view_settings.exposure = -.05
    for f in frames:
        p = f'{out}/{f:03d}.png'
        if os.path.exists(p): continue
        setup(f); r.filepath = p; t = time.time(); bpy.ops.render.render(write_still=True); print('FRAME', f, round(time.time() - t, 1), flush=True)
def args():
    a = sys.argv; fr = a[5]; return a[1], int(a[2]), int(a[3]), int(a[4]), ([int(x) for x in fr.split(',')] if '-' not in fr else list(range(*[int(x) + i for i, x in enumerate(fr.split('-'))])))
def text(s, size, depth, m, font, bevel=0):
    c = bpy.data.curves.new('t', 'FONT'); c.body = s; c.font = bpy.data.fonts.load(font); c.size = size; c.extrude = depth; c.bevel_depth = bevel; c.align_x = 'CENTER'; c.align_y = 'CENTER'; o = bpy.data.objects.new('t', c); sc.collection.objects.link(o); c.materials.append(m); return o
