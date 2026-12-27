# קוביית קרח לכל משתתף, גחלת בתוכה. המצלמה מתרחקת: 2, 8, 24, 100. python crowd.py out w h spp frames(0-35)
from kit import *
out, w, h, spp, fr = args(); random.seed(4); I = ice(dens=.35, scale=1.6); hot = lava('hot', 1.5, 2.6, .30); cold = solid('cold', (.05, .35, .85), .3, .2, 0, (.03, .30, 1), .9)
flo = solid('floor', (.008, .012, .02), .24); b = bmesh.new(); bmesh.ops.create_grid(b, x_segments=1, y_segments=1, size=60); me = bpy.data.meshes.new('f'); b.to_mesh(me); obj('f', me, flo)
shapes = [rough_ice(.92, .92, .92, .17, s, 12, .6) for s in range(6)]
for m in shapes: m.materials.append(I)
bs = bmesh.new(); bmesh.ops.create_icosphere(bs, subdivisions=4, radius=.235); ms = [bpy.data.meshes.new('o') for _ in 'ab']; [bs.to_mesh(m) for m in ms]; ms[0].materials.append(hot); ms[1].materials.append(cold)
spots = [(-.66, 0), (.66, 0)]
ring = lambda n, r, sq=1, a0=0: [(r * math.cos(a0 + TAU * i / n), r * sq * math.sin(a0 + TAU * i / n)) for i in range(n)]
TAU = math.tau; spots += [(-2.0, .55), (2.0, .55), (-1.35, 1.75), (0, 2.0), (1.35, 1.75), (0, -1.45)]
cand = sorted(((x * 1.34 + (y % 2) * .67, y * 1.24 + .3) for x in range(-12, 13) for y in range(-3, 14)), key=lambda q: math.hypot(q[0], (q[1] - 1.2) * 1.25)); 
for q in cand:
    if len(spots) >= 100: break
    if all(math.hypot(q[0] - a, q[1] - b2) > 1.12 for a, b2 in spots): spots.append(q)
cubes = []
for i, (x, y) in enumerate(spots):
    o = obj('c', shapes[i % 6], None); rz = random.uniform(-.35, .35); s = obj('s', ms[(i + (i // 5)) % 2], None); cubes.append((o, s, x, y, rz))
    if i < 24: g = point((x, y, .45), (1, .26, .04) if (i + i // 5) % 2 == 0 else (.12, .45, 1), 5, .12)
step = [2, 8, 24, 100]
world((.55, .75, 1), .004); area((-7, -3, 7), 4, 6, (.85, .93, 1), 700); area((9, 6, 4), 2, 9, (.72, .87, 1), 1500); area((0, 14, 9), 16, 3, (.85, .94, 1), 2200)
card((0, 15, 3), 22, 5, (.16, .42, .85), .5); keep_off(sc.objects['f']); cam = camera(58); cam.data.dof.use_dof = True; cam.data.dof.aperture_fstop = 1.2
def setup(f):
    p = f / 35 * 3; k = min(2, int(p)); t = ss(0, 1, p - k); D = [5.4, 9.4, 14.5, 25]; Y = [0, .4, .9, 2.0]; Z = [1.7, 3.4, 5.8, 11]; d, y, z = [mix(a[k], a[k + 1], t) for a in (D, Y, Z)]
    for i, (o, s, x, yy, rz) in enumerate(cubes):
        lev = next(j for j, n in enumerate(step) if i < n); r = 1 if lev == 0 else ss(0, 1, (p - (lev - 1) - .12 - .45 * ((i * 7919) % 97) / 97) / .42); o.hide_render = s.hide_render = r <= .001; zz = .47 + (1 - r) * 3.2; a = rz + (1 - r) * 1.2
        o.matrix_world = Matrix.Translation((x, yy, zz)) @ Matrix.Rotation(a, 4, 'Z') @ Matrix.Rotation((1 - r) * .7, 4, 'X') @ Matrix.Scale(max(.01, min(1, r * 1.6)), 4); s.matrix_world = Matrix.Translation((x, yy, zz)) @ Matrix.Scale(max(.01, min(1, r * 1.6)), 4)
    look(cam, (mix(-1.6, 1.4, p / 3) * (1 + p * .3), y - d, z), (0, y, .42)); cam.data.dof.focus_distance = math.hypot(d, z)
render(out, w, h, spp, fr, setup, 10)
