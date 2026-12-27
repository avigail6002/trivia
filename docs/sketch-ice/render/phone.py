# טלפון מקשים פשוט, מקש 7 לוהט. python phone.py out w h spp frames(0-39) font
from kit import *
out, w, h, spp, fr = args(); font = sys.argv[6]
body = solid('body', (.012, .015, .021), .34, .0, .6); keym = solid('key', (.03, .036, .048), .42, 0, .25); ink = solid('ink', (.75, .82, .9), .5, 0, 0, (.7, .82, 1), .35); glass = solid('scr', (.004, .005, .008), .06, 0, 1); trim = solid('trim', (.55, .60, .66), .22, 1)
root = bpy.data.objects.new('root', None); sc.collection.objects.link(root)
def add(o, loc=(0, 0, 0)): o.parent = root; o.location = loc; return o
add(obj('body', rbox(1.36, .26, 3.0, .115, 10), body)); add(obj('band', rbox(1.385, .10, 3.025, .049, 6), trim)); add(obj('scr', rbox(1.12, .02, .84, .0095, 4), glass), (0, -.128, .90)); add(obj('ear', rbox(.24, .02, .035, .0095, 4), trim), (0, -.128, 1.405))
hotkey = solid('hk', (.10, .035, .02), .38, .2, .2, (1, .13, .004), 0); hotink = solid('hi', (1, .9, .8), .5, 0, 0, (1, .55, .2), 0)
subs = ['', 'אבג', 'דהו', 'זחט', 'יכל', 'מנ', 'סעפ', 'צקר', 'שת', '', '', '']; keys = []
for i, t in enumerate(['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#']):
    x = (i % 3 - 1) * .385; z = .19 - (i // 3) * .335; hot = t == '7'; k = add(obj('k', rbox(.33, .07, .255, .034, 6), hotkey if hot else keym), (x, -.135, z)); n = text(t, .165, .002, hotink if hot else ink, font); n.parent = k; n.location = (0, -.037, .0); n.rotation_euler = (math.pi / 2, 0, 0); keys.append((k, t, x, z))
call = solid('call', (.02, .10, .05), .4, 0, .3, (.05, .9, .3), .25); endm = solid('end', (.12, .015, .012), .4, 0, .3, (1, .06, .03), .2)
add(obj('c', rbox(.33, .06, .13, .029, 6), call), (-.385, -.132, .40)); add(obj('e', rbox(.33, .06, .13, .029, 6), endm), (.385, -.132, .40)); add(obj('nav', rbox(.26, .07, .15, .034, 6), trim), (0, -.135, .40))
glow = point((0, 0, 0), (1, .24, .03), 0, .06); glow.parent = root; glow.location = (-.385, -.34, -.48)
dig = solid('dig', (1, .4, .1), .5, 0, 0, (1, .34, .05), 1.5); digits = []
for i, t in enumerate('4817'): n = text(t, .34, .001, dig, font); n.parent = root; n.location = (-.36 + i * .24, -.141, .90); n.rotation_euler = (math.pi / 2, 0, 0); digits.append(n)
world((.6, .75, 1), .012); area((-4, -2.2, 3), 1.6, 5, (.80, .90, 1), 230); area((4.2, 1.6, 1), .8, 6, (.72, .86, 1), 360); area((0, 2.4, 4), 4, 1.2, (.9, .95, 1), 160); area((1.5, -7, 3.6), 4, 2, (.95, .97, 1), 300)
[setattr(o, 'visible_glossy', False) for o in sc.objects if o.type == 'LIGHT' and o.location.y < -2]  # בלי בוהק לבן על קוד המשחק
cam = camera(80); cam.data.dof.use_dof = True; cam.data.dof.aperture_fstop = .55
order = ['4', '8', '1', '7']; cool = solid('dcool', (.7, .85, 1), .5, 0, 0, (.55, .8, 1), 1.0)
def setup(f):
    p = f / 39; root.rotation_euler = (mix(-.30, -.05, ss(0, 1, p)), mix(.10, -.02, p), mix(-.75, .34, ss(0, 1, p))); pr = [ss(.24 + i * .14, .28 + i * .14, p) * (1 - ss(.30 + i * .14, .35 + i * .14, p)) for i in range(4)]
    hot = ss(.66, .76, p)
    for k, t, x, z in keys: a = pr[order.index(t)] if t in order else 0; k.location = (x, -.135 + .030 * a + (0 if t != '7' else 0), z)
    for i, d in enumerate(digits): d.hide_render = p < .27 + i * .14; d.data.materials[0] = dig if hot > .5 else cool
    P(hotkey).inputs['Emission Strength'].default_value = .95 * hot; P(hotink).inputs['Emission Strength'].default_value = mix(.35, 2.2, hot); glow.data.energy = 9 * hot
    look(cam, (0, -mix(10.8, 12.2, ss(.0, 1, p)), .4), (0, 0, 0)); cam.data.dof.focus_distance = mix(10.6, 12, ss(0, 1, p))
render(out, w, h, spp, fr, setup, 6)
