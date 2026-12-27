# סרט הפתיחה: הספרה 7 קפואה בגוש קרח, מתלהטת, הקרח נסדק ומתפוצץ.
# python film.py <out> <w> <h> <samples> <frames: 0,20,40 or 0-119> [frames total]
import bpy, bmesh, sys, math, random, os
from mathutils import Vector, noise, Matrix
out, RW, RH, SPP, fr = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), int(sys.argv[4]), sys.argv[5]
TOTAL = 120
frames = [int(x) for x in fr.split(',')] if ',' in fr or '-' not in fr else list(range(int(fr.split('-')[0]), int(fr.split('-')[1]) + 1, int(sys.argv[6]) if len(sys.argv) > 6 else 1))
os.makedirs(out, exist_ok=True)
random.seed(7)
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(max(0, min(1, (x - a) / (b - a))))
mix = lambda a, b, t: a + (b - a) * t

def mat(name):
    m = bpy.data.materials.new(name); m.use_nodes = True; n = m.node_tree; n.nodes.clear(); return m, n, n.nodes.new('ShaderNodeOutputMaterial')
def link(n, a, b): n.links.new(a, b)
def obj(name, me, m):
    o = bpy.data.objects.new(name, me); sc.collection.objects.link(o); o.data.materials.clear(); o.data.materials.append(m); return o

# ---------- קרח
ICE, n, O = mat('ice')
g = n.nodes.new('ShaderNodeBsdfPrincipled'); g.inputs['Transmission Weight'].default_value = 1; g.inputs['IOR'].default_value = 1.31; g.inputs['Base Color'].default_value = (.93, .975, 1, 1)
tc = n.nodes.new('ShaderNodeTexCoord'); no = n.nodes.new('ShaderNodeTexNoise'); no.inputs['Scale'].default_value = 2.2; no.inputs['Detail'].default_value = 7
ra = n.nodes.new('ShaderNodeMapRange'); ra.inputs[1].default_value = .5; ra.inputs[2].default_value = .72; ra.inputs[3].default_value = .015; ra.inputs[4].default_value = .30
link(n, tc.outputs['Object'], no.inputs['Vector']); link(n, no.outputs[0], ra.inputs[0]); link(n, ra.outputs[0], g.inputs['Roughness'])
bu = n.nodes.new('ShaderNodeBump'); bu.inputs['Strength'].default_value = .10; bu.inputs['Distance'].default_value = .05; no2 = n.nodes.new('ShaderNodeTexNoise'); no2.inputs['Scale'].default_value = 5; no2.inputs['Detail'].default_value = 4
link(n, tc.outputs['Object'], no2.inputs['Vector']); link(n, no2.outputs[0], bu.inputs['Height']); link(n, bu.outputs[0], g.inputs['Normal'])
lp = n.nodes.new('ShaderNodeLightPath'); tr = n.nodes.new('ShaderNodeBsdfTransparent'); tr.inputs[0].default_value = (.86, .94, .98, 1); mx = n.nodes.new('ShaderNodeMixShader')
link(n, lp.outputs['Is Shadow Ray'], mx.inputs[0]); link(n, g.outputs[0], mx.inputs[1]); link(n, tr.outputs[0], mx.inputs[2]); link(n, mx.outputs[0], O.inputs[0])
ab = n.nodes.new('ShaderNodeVolumeAbsorption'); ab.inputs['Color'].default_value = (.55, .82, .95, 1); ab.inputs['Density'].default_value = .16; link(n, ab.outputs[0], O.inputs[1])
# ---------- ענן בועות וסדקים לבנים
FROST, n, O = mat('frost')
d = n.nodes.new('ShaderNodeBsdfTranslucent'); d.inputs[0].default_value = (.9, .96, 1, 1); gl = n.nodes.new('ShaderNodeBsdfGlossy'); gl.inputs['Roughness'].default_value = .25; a1 = n.nodes.new('ShaderNodeMixShader'); a1.inputs[0].default_value = .45
t = n.nodes.new('ShaderNodeBsdfTransparent'); a2 = n.nodes.new('ShaderNodeMixShader'); tc = n.nodes.new('ShaderNodeTexCoord'); no = n.nodes.new('ShaderNodeTexNoise'); no.inputs['Scale'].default_value = 3.5; no.inputs['Detail'].default_value = 9; no.inputs['Roughness'].default_value = .7
ra = n.nodes.new('ShaderNodeMapRange'); ra.inputs[1].default_value = .50; ra.inputs[2].default_value = .78; ra.inputs[3].default_value = 0; ra.inputs[4].default_value = .55
for a, b in [(d.outputs[0], a1.inputs[1]), (gl.outputs[0], a1.inputs[2]), (tc.outputs['Object'], no.inputs['Vector']), (no.outputs[0], ra.inputs[0]), (ra.outputs[0], a2.inputs[0]), (t.outputs[0], a2.inputs[1]), (a1.outputs[0], a2.inputs[2]), (a2.outputs[0], O.inputs[0])]: link(n, a, b)
# ---------- הספרה: מתכת קרה שהופכת ללהט
HOT, n, O = mat('hot')
p = n.nodes.new('ShaderNodeBsdfPrincipled'); p.inputs['Metallic'].default_value = .85; p.inputs['Roughness'].default_value = .30
tc = n.nodes.new('ShaderNodeTexCoord'); no = n.nodes.new('ShaderNodeTexNoise'); no.inputs['Scale'].default_value = 2.1; no.inputs['Detail'].default_value = 8; no.inputs['Roughness'].default_value = .62; no.inputs['Distortion'].default_value = .5
sep = n.nodes.new('ShaderNodeSeparateXYZ'); add = n.nodes.new('ShaderNodeMath'); add.operation = 'MULTIPLY_ADD'; add.inputs[1].default_value = -.13
heat = n.nodes.new('ShaderNodeValue'); hs = n.nodes.new('ShaderNodeMath'); hs.operation = 'ADD'
cr = n.nodes.new('ShaderNodeValToRGB'); e = cr.color_ramp.elements
e[0].position = .36; e[0].color = (0, 0, 0, 1); e[1].position = .98; e[1].color = (1, .36, .035, 1)
for pos, c in [(.50, (.09, .003, 0, 1)), (.64, (.55, .035, .001, 1)), (.82, (1, .15, .006, 1))]: x = e.new(pos); x.color = c
cc = n.nodes.new('ShaderNodeMix'); cc.data_type = 'RGBA'; cc.inputs[6].default_value = (1, .30, .045, 1); cc.inputs[7].default_value = (.30, .07, .02, 1)
est = n.nodes.new('ShaderNodeValue'); lw = n.nodes.new('ShaderNodeLayerWeight'); lw.inputs[0].default_value = .45; rmp = n.nodes.new('ShaderNodeMapRange'); rmp.inputs[1].default_value = .05; rmp.inputs[2].default_value = .8; rmp.inputs[3].default_value = 1; rmp.inputs[4].default_value = .16; em2 = n.nodes.new('ShaderNodeMath'); em2.operation = 'MULTIPLY'
for a, b in [(tc.outputs['Object'], no.inputs['Vector']), (tc.outputs['Object'], sep.inputs[0]), (sep.outputs[2], add.inputs[0]), (no.outputs[0], add.inputs[2]), (add.outputs[0], hs.inputs[0]), (heat.outputs[0], hs.inputs[1]), (hs.outputs[0], cr.inputs[0]), (cr.outputs[0], p.inputs['Emission Color']), (em2.outputs[0], p.inputs['Emission Strength']), (est.outputs[0], em2.inputs[0]), (lw.outputs[1], rmp.inputs[0]), (rmp.outputs[0], em2.inputs[1]), (cc.outputs[2], p.inputs['Base Color']), (p.outputs[0], O.inputs[0])]: link(n, a, b)

cu = bpy.data.curves.new('seven', 'CURVE'); cu.dimensions = '2D'; cu.fill_mode = 'BOTH'
# קו מרכז אחד רציף עם ברך עגולה ורגל מעט קשתית, ומסביבו עובי
def bez(a, b, c, d, k): return [tuple((1-t)**3*a[i] + 3*(1-t)**2*t*b[i] + 3*(1-t)*t*t*c[i] + t**3*d[i] for i in (0, 1)) for t in [j / k for j in range(k)]]
line = bez((-.56, .74), (-.2, .74), (.1, .74), (.30, .74), 8) + bez((.30, .74), (.60, .74), (.60, .56), (.46, .34), 16) + bez((.46, .34), (.12, -.14), (-.10, -.48), (-.20, -.90), 16) + [(-.20, -.90)]
L, RR = [], []; hw = .18
for i, q in enumerate(line):
    a, b = line[max(0, i - 1)], line[min(len(line) - 1, i + 1)]; dx, dy = b[0] - a[0], b[1] - a[1]; l = math.hypot(dx, dy); L.append((q[0] - dy / l * hw, q[1] + dx / l * hw)); RR.append((q[0] + dy / l * hw, q[1] - dx / l * hw))
def cap(c, a0): return [(c[0] + hw * math.cos(a0 + math.pi * j / 12), c[1] + hw * math.sin(a0 + math.pi * j / 12)) for j in range(1, 12)]
pts = L + cap(line[-1], math.atan2(L[-1][1] - line[-1][1], L[-1][0] - line[-1][0]) - math.pi)[::-1] + RR[::-1] + cap(line[0], math.pi / 2)[::-1]
sp = cu.splines.new('POLY'); sp.points.add(len(pts) - 1)
for q, (x, y) in zip(sp.points, pts): q.co = (x * 1.08, y * 1.08, 0, 1)
sp.use_cyclic_u = True; cu.extrude = .10; cu.bevel_depth = .085; cu.bevel_resolution = 7; cu.offset = -.05
tmp = bpy.data.objects.new('t', cu); sc.collection.objects.link(tmp); bpy.context.view_layer.update()
me = bpy.data.meshes.new_from_object(tmp.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(tmp)
me.transform(Matrix.Rotation(math.pi / 2, 4, 'X')); seven = obj('seven', me, HOT)
for f in me.polygons: f.use_smooth = True
try: me.set_sharp_from_angle(angle=math.radians(32))
except Exception: pass

# ---------- גוש הקרח: תיבה לא סימטרית עם פינות נמסות
def block():
    b = bmesh.new(); bmesh.ops.create_cube(b, size=2); bmesh.ops.subdivide_edges(b, edges=b.edges[:], cuts=34, use_grid_fill=True)
    for v in b.verts:
        c = v.co.copy(); r = .30; q = Vector([max(-1 + r, min(1 - r, k)) for k in c]); d = c - q
        if d.length > 1e-6: c = q + d.normalized() * r
        c = Vector((c.x * 1.18, c.y * .74, c.z * 1.40)); c.x *= 1 + .07 * c.z + .03 * c.y; c.z += .10 * c.x; c.x += .05 * c.z * c.z
        nn = c.normalized(); c += nn * (.11 * noise.noise(c * .9 + Vector((3, 1, 7))) + .030 * noise.noise(c * 2.7)); v.co = c
    bmesh.ops.recalc_face_normals(b, faces=b.faces[:]); return b
bm = block(); me = bpy.data.meshes.new('block'); bm.to_mesh(me); whole = obj('whole', me, ICE)
for f in me.polygons: f.use_smooth = True

# ---------- שברים (וורונוי), קטנים ליד נקודת הסדק
hit = Vector((.35, -.6, .55)); seeds = []
while len(seeds) < 104:
    s = Vector((random.uniform(-1.3, 1.3), random.uniform(-.8, .8), random.uniform(-1.5, 1.5)))
    if random.random() < .35 + .9 * math.exp(-(s - hit).length * 1.1) and all((s - o).length > .19 for o in seeds): seeds.append(s)
shards = []; cb = bmesh.new()
for i, s in enumerate(seeds):
    b = bm.copy(); near = sorted((o for o in seeds if o is not s), key=lambda o: (o - s).length)[:26]
    for o in near:
        if not b.verts: break
        r = bmesh.ops.bisect_plane(b, geom=b.verts[:] + b.edges[:] + b.faces[:], plane_co=(s + o) / 2, plane_no=o - s, clear_outer=True)
        ed = [x for x in r['geom_cut'] if isinstance(x, bmesh.types.BMEdge)]
        if ed: bmesh.ops.contextual_create(b, geom=ed)
    if len(b.verts) < 8: continue
    for fc in b.faces:
        if len(fc.verts) > 4 or fc.calc_area() > .02:
            if hash(tuple(round(k, 2) for k in fc.calc_center_median())) % 10 < 7:
                try: cb.faces.new([cb.verts.new(v.co) for v in fc.verts])
                except Exception: pass
    c = sum((v.co for v in b.verts), Vector()) / len(b.verts); bmesh.ops.translate(b, verts=b.verts[:], vec=-c); bmesh.ops.recalc_face_normals(b, faces=b.faces[:])
    me = bpy.data.meshes.new(f's{i}'); b.to_mesh(me); o = obj(f's{i}', me, ICE)
    away = Vector((c.x, c.y * 1.6, c.z)); away = (away.normalized() + Vector((random.uniform(-.3, .3), random.uniform(-.75, .15), random.uniform(-.15, .45)))).normalized()
    if c.y < .1 and abs(c.x) < .75: away = Vector((math.copysign(1.1, c.x + .01), away.y * .35, away.z)).normalized()
    shards.append((o, c, away * random.uniform(3.4, 8.2) / (.7 + .5 * len(b.verts) ** .12), Vector([random.uniform(-1, 1) for _ in 'xyz']).normalized(), random.uniform(1.5, 5), (c - hit).length))

bmesh.ops.triangulate(cb, faces=cb.faces[:]); bmesh.ops.subdivide_edges(cb, edges=cb.edges[:], cuts=2, use_grid_fill=True)
for v in cb.verts: v.co += .035 * noise.noise_vector(v.co * 2.2)
CRACK, n, O = mat('crack'); gl = n.nodes.new('ShaderNodeBsdfGlossy'); gl.inputs['Roughness'].default_value = .12; tl = n.nodes.new('ShaderNodeBsdfTranslucent'); a1 = n.nodes.new('ShaderNodeMixShader'); a1.inputs[0].default_value = .35; t = n.nodes.new('ShaderNodeBsdfTransparent'); a2 = n.nodes.new('ShaderNodeMixShader')
tc = n.nodes.new('ShaderNodeTexCoord'); dv = n.nodes.new('ShaderNodeVectorMath'); dv.operation = 'DISTANCE'; dv.inputs[1].default_value = hit; no = n.nodes.new('ShaderNodeTexNoise'); no.inputs['Scale'].default_value = 3.2; no.inputs['Detail'].default_value = 6
rad = n.nodes.new('ShaderNodeValue'); m1 = n.nodes.new('ShaderNodeMath'); m1.operation = 'MULTIPLY_ADD'; m1.inputs[1].default_value = 1.1; m2 = n.nodes.new('ShaderNodeMath'); m2.operation = 'SUBTRACT'; m3 = n.nodes.new('ShaderNodeMapRange'); m3.inputs[1].default_value = 0; m3.inputs[2].default_value = .16; m3.inputs[3].default_value = 0; m3.inputs[4].default_value = 1
fr2 = n.nodes.new('ShaderNodeLayerWeight'); fr2.inputs[0].default_value = .32; m4 = n.nodes.new('ShaderNodeMath'); m4.operation = 'MULTIPLY_ADD'; m4.inputs[1].default_value = .62; m4.inputs[2].default_value = .03; m5 = n.nodes.new('ShaderNodeMath'); m5.operation = 'MULTIPLY'
for a, b in [(gl.outputs[0], a1.inputs[1]), (tl.outputs[0], a1.inputs[2]), (tc.outputs['Object'], dv.inputs[0]), (tc.outputs['Object'], no.inputs['Vector']), (dv.outputs['Value'], m1.inputs[0]), (no.outputs[0], m1.inputs[2]), (rad.outputs[0], m2.inputs[0]), (m1.outputs[0], m2.inputs[1]), (m2.outputs[0], m3.inputs[0]), (fr2.outputs[1], m4.inputs[0]), (m4.outputs[0], m5.inputs[0]), (m3.outputs[0], m5.inputs[1]), (m5.outputs[0], a2.inputs[0]), (t.outputs[0], a2.inputs[1]), (a1.outputs[0], a2.inputs[2]), (a2.outputs[0], O.inputs[0])]: link(n, a, b)
me = bpy.data.meshes.new('cracks'); cb.to_mesh(me); cracks = obj('cracks', me, CRACK)

# בועות ומשטחי סדק בתוך הגוש
bub = bmesh.new()
for _ in range(170):
    a = random.uniform(0, 7); q = random.gauss(0, .30); z = random.uniform(-1.25, 1.1); bmesh.ops.create_icosphere(bub, subdivisions=2, radius=random.uniform(.006, .026) * (1.6 if random.random() < .08 else 1), matrix=Matrix.Translation((.8 * math.cos(a) * (.55 + q), .5 * math.sin(a) * (.6 + q), z)))
me = bpy.data.meshes.new('bub'); bub.to_mesh(me); BUB, n, O = mat('bub'); gg = n.nodes.new('ShaderNodeBsdfGlass'); gg.inputs['IOR'].default_value = .76; link(n, gg.outputs[0], O.inputs[0]); bubbles = obj('bub', me, BUB)
for f in me.polygons: f.use_smooth = True
veils = []
for k, (loc, rot, sz) in enumerate([((-.45, .28, -.55), (1.1, .5, .3), .62), ((.55, .30, .15), (1.4, -.6, .9), .5), ((.1, .42, .85), (.7, .2, 1.8), .55), ((-.6, -.1, .7), (1.9, .9, .2), .33)]):
    b = bmesh.new(); bmesh.ops.create_grid(b, x_segments=30, y_segments=30, size=sz)
    for v in b.verts: v.co.z += .16 * noise.noise(v.co * 2.4 + Vector((k * 9, 0, 0)))
    bmesh.ops.delete(b, geom=[v for v in b.verts if v.co.xy.length > sz * (.75 + .25 * noise.noise(v.co * 4))], context='VERTS')
    me = bpy.data.meshes.new('veil'); b.to_mesh(me); o = obj('veil', me, FROST); o.location = loc; o.rotation_euler = rot; veils.append(o)
    for f in me.polygons: f.use_smooth = True

# ניצוצות
SPARK, n, O = mat('spark'); em = n.nodes.new('ShaderNodeEmission'); em.inputs[0].default_value = (1, .26, .03, 1); em.inputs[1].default_value = 26; link(n, em.outputs[0], O.inputs[0])
sm = bpy.data.meshes.new('sp'); b = bmesh.new(); bmesh.ops.create_icosphere(b, subdivisions=1, radius=1); b.to_mesh(sm); sparks = []
for i in range(150):
    o = obj(f'k{i}', sm, SPARK); dr = Vector((random.gauss(0, 1), random.gauss(-.35, .7), random.gauss(.35, .9))).normalized(); sparks.append((o, dr * random.uniform(1.2, 6.5), random.uniform(.006, .017), random.uniform(.5, 1.1)))

# ---------- אולפן: רקע נקי, פנסים גדולים ורכים, ודגלים כהים שמציירים את קווי המתאר
W = bpy.data.worlds.new('w'); sc.world = W; W.use_nodes = True; bg = W.node_tree.nodes['Background']
BACK, n, O = mat('back'); bem = n.nodes.new('ShaderNodeEmission'); link(n, bem.outputs[0], O.inputs[0]); tcb = n.nodes.new('ShaderNodeTexCoord'); gr = n.nodes.new('ShaderNodeTexGradient'); gr.gradient_type = 'SPHERICAL'; mp = n.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (.095, .125, 1); crb = n.nodes.new('ShaderNodeValToRGB')
link(n, tcb.outputs['Object'], mp.inputs[0]); link(n, mp.outputs[0], gr.inputs[0]); link(n, gr.outputs[0], crb.inputs[0]); link(n, crb.outputs[0], bem.inputs[0])
b = bmesh.new(); bmesh.ops.create_grid(b, x_segments=1, y_segments=1, size=30); me = bpy.data.meshes.new('back'); b.to_mesh(me); back = obj('back', me, BACK); back.location = (0, 9, 0); back.rotation_euler = (math.pi / 2, 0, 0)
def area(loc, sx, sy, col, power, aim=(0, 0, 0)):
    l = bpy.data.lights.new('a', 'AREA'); l.shape = 'RECTANGLE'; l.size = sx; l.size_y = sy; l.color = col; l.energy = power; o = bpy.data.objects.new('a', l); sc.collection.objects.link(o); o.location = loc
    o.rotation_euler = (Vector(aim) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); return o
key = area((-5, -3.2, 4.6), 3.2, 5, (.93, .97, 1), 1); rim = area((5.4, 2.6, 2.2), 1.2, 6, (.78, .90, 1), 1); top = area((0, 1.5, 6), 5, 2, (1, 1, 1), 1); low = area((-4.4, 3.2, -2.2), 1, 5, (.62, .82, 1), 1)
core = bpy.data.lights.new('core', 'POINT'); core.color = (1, .30, .05); core.shadow_soft_size = .5; 
FLAG, nn, O2 = mat('flag'); fe = nn.nodes.new('ShaderNodeEmission'); fe.inputs[0].default_value = (.10, .19, .27, 1); link(nn, fe.outputs[0], O2.inputs[0]); flags = []
for x, w, yy in [(-6.4, 1.6, 1.5), (6.6, 1.3, 2.5)]:
    b = bmesh.new(); bmesh.ops.create_grid(b, x_segments=1, y_segments=1, size=1); me = bpy.data.meshes.new('flag'); b.to_mesh(me); o = obj('flag', me, FLAG); o.matrix_world = Matrix.Translation((x, yy, 0)) @ Matrix.Rotation(math.pi / 2, 4, 'X') @ Matrix.Rotation(math.radians(50 if x < 0 else -50), 4, 'Y') @ Matrix.Diagonal((w, 7, 1, 1)); o.visible_camera = False; flags.append(o)
coreo = bpy.data.objects.new('core', core); coreo.location = (.05, -.55, .1); sc.collection.objects.link(coreo); coreo.visible_camera = coreo.visible_transmission = coreo.visible_glossy = False

cam = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', cam); sc.collection.objects.link(co); sc.camera = co; cam.lens = 70; cam.dof.use_dof = True; cam.dof.aperture_fstop = .32; cam.sensor_fit = 'VERTICAL'; cam.sensor_height = 24
r = sc.render; r.engine = 'CYCLES'; r.resolution_x = RW; r.resolution_y = RH; r.image_settings.file_format = 'PNG'; r.image_settings.color_depth = '16'
c = sc.cycles; c.device = 'CPU'; c.samples = SPP; c.use_adaptive_sampling = True; c.adaptive_threshold = .03; c.use_denoising = True; c.denoiser = 'OPENIMAGEDENOISE'; c.max_bounces = 12; c.transmission_bounces = 12; c.transparent_max_bounces = 20; c.glossy_bounces = 6; c.diffuse_bounces = 2; c.volume_bounces = 0; c.caustics_reflective = False; c.caustics_refractive = True; c.sample_clamp_indirect = 6; c.blur_glossy = .5
r.use_persistent_data = True
try: sc.view_settings.view_transform = 'Khronos PBR Neutral'; sc.view_settings.exposure = -.05
except Exception as x: print(x)

BOOM = .60
def setup(f):
    p = f / (TOTAL - 1)
    heatv = ss(.12, .56, p); after = max(0, p - BOOM) / (1 - BOOM); dim = ss(.06, .34, p) ** .62
    heat.outputs[0].default_value = mix(-.30, .30, heatv) + .05 * ss(BOOM - .02, BOOM + .03, p) - .10 * ss(.75, 1, p); est.outputs[0].default_value = mix(0, 1.25, heatv) + .25 * ss(BOOM - .02, BOOM + .01, p) * (1 - ss(BOOM + .02, BOOM + .2, p))
    cc.inputs[0].default_value = heatv; core.energy = 150 * heatv ** 2 + 700 * ss(BOOM - .02, BOOM + .01, p) * (1 - ss(BOOM + .02, BOOM + .16, p)); core.energy *= 1 - .6 * ss(.75, 1, p)
    hi, lo = crb.color_ramp.elements[1], crb.color_ramp.elements[0]
    tint = lambda A, M, B: [mix(mix(x, m, min(1, dim * 2)), mix(m, y, max(0, dim * 2 - 1)), ss(0, 1, dim)) for x, m, y in zip(A, M, B)]; a = tint((.90, .935, .965), (.17, .34, .50), (.010, .017, .030)); z = tint((.80, .855, .905), (.055, .14, .24), (.0009, .0012, .002))
    a = [k * (1 if dim > .02 else 1) for k in a]; hi.color = (*a, 1); lo.color = (*z, 1); bem.inputs[1].default_value = 1; bg.inputs[0].default_value = (.75, .86, 1, 1); bg.inputs[1].default_value = mix(.42, .012, dim)
    key.data.energy = mix(520, 260, dim); rim.data.energy = mix(420, 520, dim); top.data.energy = mix(300, 150, dim); low.data.energy = mix(160, 300, dim)
    turn = mix(-.46, .20, ss(0, 1, p)) ; R = Matrix.Rotation(turn, 4, 'Z') @ Matrix.Rotation(.07, 4, 'Y')
    seven.matrix_world = Matrix.Rotation(turn * .55, 4, 'Z') @ Matrix.Rotation(-.05, 4, 'Y')
    crack = ss(.30, BOOM, p); solid = p < BOOM; rad.outputs[0].default_value = mix(.2, 3.6, ss(.26, BOOM - .01, p) ** 1.3); cracks.hide_render = not solid or p < .24; cracks.matrix_world = R
    whole.hide_render = not solid; whole.matrix_world = R
    for o in veils + [bubbles]: o.hide_render = p >= BOOM + .015
    bubbles.matrix_world = R
    t = after * 1.9; e = 1 - math.exp(-2.6 * t)
    for o, c0, v, ax, w, dist in shards:
        o.hide_render = solid; loc = 1; off = c0 * .02
        pos = c0 + off + v * e * 1.25 + Vector((0, 0, -.55 * t * t)); o.matrix_world = R @ Matrix.Translation(pos) @ Matrix.Rotation(w * e * .9 + .025 * loc * crack * math.sin(w * 9), 4, ax)
    for o, v, s, life in sparks:
        k = after * 2.1 / life; on = 0 < k < 1; o.hide_render = not on
        if on: q = 1 - math.exp(-2.8 * k); vel = v * (1 - q); pos = v * q * .8 + Vector((0, -.2, -.5 * k * k)); st = 1 + 5 * vel.length / 5; o.matrix_world = Matrix.Translation(pos) @ (vel.to_track_quat('Z', 'Y').to_matrix().to_4x4()) @ Matrix.Diagonal((s * (1 - k), s * (1 - k), s * st * (1 - k), 1))
    dist = mix(11.6, 9.6, ss(0, BOOM, p)) + 1.2 * ss(BOOM, BOOM + .12, p) + 1.3 * ss(.72, 1, p)
    cam.dof.focus_distance = dist - .15; co.location = (0, -dist, .35); co.rotation_euler = (Vector((0, 0, 0)) - co.location).to_track_quat('-Z', 'Y').to_euler()

if os.environ.get('PTS'): import json; json.dump(dict(pts=pts), open(os.environ['PTS'], 'w')); sys.exit()
import time
for f in frames:
    path = f'{out}/{f:03d}.png'
    if os.path.exists(path): continue
    setup(f); r.filepath = path; t0 = time.time(); bpy.ops.render.render(write_still=True); print('FRAME', f, round(time.time() - t0, 1), flush=True)
