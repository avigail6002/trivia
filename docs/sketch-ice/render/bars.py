# ארבעה עמודי קרח צומחים, והנכון מתלהט. python bars.py out w h spp frames(0-29)
from kit import *
out, w, h, spp, fr = args(); I = ice(dens=.25); H = lava(heat=.27, scale=1.4); tall = [.62, 1.35, 2.5, 1.0]; bars = []
flo = solid('floor', (.008, .012, .02), .24, 0, 0); b = bmesh.new(); bmesh.ops.create_grid(b, x_segments=1, y_segments=1, size=30); me = bpy.data.meshes.new('f'); b.to_mesh(me); obj('f', me, flo).location = (0, 0, 0)
for i, t in enumerate(tall):
    me = rough_ice(.86, .74, t, .12, i + 2, 18, .55); o = obj('bar', me, I); o.data.materials.append(H); bars.append((o, t, (i - 1.5) * 1.22))
HB = two('H2', .27); CB = two('C2', .27); cores = [obj('core', rbox(.36, .30, 1, .12, 8), HB if i == 2 else CB) for i in range(4)]; card((0, 3.4, 1.4), 6, 2.6, (.16, .42, .85), .55)
glow = point((.61, -1.0, 1.1), (1, .24, .03), 0, .5); g2 = point((.61, .1, 1.2), (1, .28, .05), 0, .2)
world((.55, .75, 1), .004); area((-5, -2.5, 4.4), 2, 5, (.85, .93, 1), 330); area((5.2, 2.6, 2.4), 1, 6, (.72, .87, 1), 480); area((0, 3.4, 5), 6, 1.4, (.9, .96, 1), 330); area((-3, 4, 1), 1, 4, (.4, .7, 1), 300)
keep_off(sc.objects['f']); cam = camera(60)
def setup(f):
    p = f / 29; hot = ss(.62, .92, p)
    for i, (o, t, x) in enumerate(bars):
        k = max(.03, 1 - math.exp(-5.2 * max(0, p / .72 - i * .06)) * math.cos(6 * max(0, p / .72 - i * .06))) ; k = min(k, 1.06); o.matrix_world = Matrix.Translation((x, 0, t * k / 2 + .03)) @ Matrix.Diagonal((1, 1, k, 1))
        hb = cores[i]; hb.hide_render = t * k < .4; hb.matrix_world = Matrix.Translation((x, 0, t * k / 2)) @ Matrix.Diagonal((1, 1, max(.05, t * k - .36), 1))
    HB.node_tree.nodes['mix'].inputs[0].default_value = ss(0, .5, hot); HB.node_tree.nodes['heat'].inputs[1].default_value = mix(0, .27, hot); glow.data.energy = 60 * hot; g2.data.energy = 90 * hot
    look(cam, (mix(-1.6, .5, ss(0, 1, p)), -10.2, 2.1), (0, 0, 1.12))
render(out, w, h, spp, fr, setup, 12)
