"""התמונות הרחבות של "חפצים קלאסיים" לגלריה: השורה השקופה (season/<שם>-row.webp) על שולחן כהה עם אורות רכים, כמו בתמונה הגבוהה של הפרסומת.
python evening.py <תיקיית assets> [--tones: רק הגוונים]  →  covers/t-<שם>.webp, ו-covers/tones.json: גוון כהה לכל תמונה, לרקע של כרטיס הפרסום"""
import sys, json, glob, os, colorsys
import numpy as np
from PIL import Image, ImageFilter, ImageDraw
A = sys.argv[1]; W, H = 1080, 528
NAMES = ['chess', 'books', 'clocks', 'science', 'mystery', 'voyage', 'table', 'party', 'toys', 'harvest']

def backdrop(seed):
    rng = np.random.default_rng(seed)
    x = np.linspace(0, 1, W)[None, :, None]; y = np.linspace(0, 1, H)[:, None, None]
    wall = (1 - x) * np.array([[[12, 38, 66]]]) + x * np.array([[[66, 34, 24]]])
    wall = wall * (0.62 + 0.5 * np.exp(-((x - .5) ** 2) / .12))
    im = Image.fromarray(wall.repeat(H, 0).clip(0, 255).astype('uint8') if wall.shape[0] == 1 else wall.clip(0, 255).astype('uint8'))
    dots = Image.new('RGB', (W, H))
    d = ImageDraw.Draw(dots)
    for _ in range(46):
        cx, cy, r = rng.uniform(0, W), rng.uniform(0, H * .62), rng.uniform(5, 13)
        c = (255, 176, 96) if rng.random() < .35 + .4 * cx / W else (110, 180, 235)
        k = rng.uniform(.2, .62); d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=tuple(int(v * k) for v in c))
    dots = np.asarray(dots.filter(ImageFilter.GaussianBlur(2.2))).astype(float)
    a = np.asarray(im).astype(float)
    a = 255 - (255 - a) * (255 - dots) / 255
    top = int(H * .66)                                     # קו השולחן
    t = np.linspace(0, 1, H - top)[:, None, None]
    grain = rng.normal(0, 1, (H - top, 90, 1)); g = np.asarray(Image.fromarray((grain[..., 0] * 22 + 128).clip(0, 255).astype('uint8')).resize((W, H - top), Image.BICUBIC)).astype(float)[..., None] - 128
    wood = np.array([[[58, 34, 25]]]) * (1.12 - .62 * t) * (.75 + .5 * np.exp(-((x - .5) ** 2) / .1)) + g * .09
    a[top:] = wood
    im = Image.fromarray(a.clip(0, 255).astype('uint8'))
    edge = im.crop((0, top - 14, W, top + 14)).filter(ImageFilter.GaussianBlur(5)); im.paste(edge, (0, top - 14))
    return im

for n, name in enumerate([] if '--tones' in sys.argv else NAMES):
    row = Image.open(f'{A}/season/{name}-row.webp').convert('RGBA'); row = row.crop(row.getbbox())
    k = min(W * .8 / row.width, H * .7 / row.height); row = row.resize((round(row.width * k), round(row.height * k)), Image.LANCZOS)
    im = backdrop(n + 3).convert('RGBA'); x, base = (W - row.width) // 2, int(H * .87); y = base - row.height
    flip = row.transpose(Image.FLIP_TOP_BOTTOM).filter(ImageFilter.GaussianBlur(3))
    fade = np.asarray(flip).astype(float); fade[..., 3] *= np.linspace(.3, 0, flip.height)[:, None] ** 1.2; flip = Image.fromarray(fade.astype('uint8'))
    im.alpha_composite(flip.crop((0, 0, flip.width, min(flip.height, H - base + 4))), (x, base - 4))
    a = row.getchannel('A'); sh = Image.new('L', (W, H)); small = a.resize((row.width, 26)); sh.paste(small, (x, base - 15)); sh = sh.filter(ImageFilter.GaussianBlur(9))
    im.alpha_composite(Image.merge('RGBA', [Image.new('L', (W, H), 0)] * 3 + [sh.point(lambda v: int(v * .7))]))
    im.alpha_composite(row, (x, y)); im.convert('RGB').save(f'{A}/covers/t-{name}.webp', quality=84, method=6)

tones = {}
for f in sorted(glob.glob(f'{A}/covers/*.webp')):
    p = np.asarray(Image.open(f).convert('RGB').resize((64, 32))).reshape(-1, 3) / 255.
    s = p.max(1) - p.min(1); c = (p * (s[:, None] + .02)).sum(0) / (s + .02).sum()
    h, l, sat = colorsys.rgb_to_hls(*c); r, g, b = colorsys.hls_to_rgb(h, .115, min(.5, max(.2, sat * .8)))
    r, g, b = [v * .5 + n * .5 for v, n in zip((r, g, b), (.065, .105, .215))]   # מתקרב לכחול הלילה של האתר
    tones[os.path.basename(f)[:-5]] = '#%02x%02x%02x' % tuple(round(v * 255) for v in (r, g, b))
json.dump(tones, open(f'{A}/covers/tones.json', 'w'), indent=1)
