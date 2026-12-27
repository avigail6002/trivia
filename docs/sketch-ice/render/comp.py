# הרכבה: אש על גבי הרינדור, הילה עדינה, ושמירה. python comp.py <render dir> <fire dir> <out dir> [quality] [scale]
import sys, os, glob, math, numpy as np
from PIL import Image
from scipy.ndimage import map_coordinates, gaussian_filter
import cv2
rd, fd, od = sys.argv[1:4]; q = int(sys.argv[4]) if len(sys.argv) > 4 else 82; os.makedirs(od, exist_ok=True)
TOTAL, BOOM = 120, .60; H = .026; NX, NY, NZ = 120, 48, 176; O3 = np.array([-NX * H / 2, -NY * H / 2, -1.25])
ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(max(0, min(1, (x - a) / (b - a)))); mix = lambda a, b, t: a + (b - a) * t
def fire(T, mask, turn, dist, w, h, sc=1):
    # קרני מצלמה דרך הנפח; מאחורי הספרה לא נצבר אור
    W, Hh = w // sc, h // sc; f = 70 / 24; yy, xx = np.mgrid[0:Hh, 0:W]; cam = np.array([0, -dist, .35]); fw = -cam / np.linalg.norm(cam); rt = np.array([1., 0, 0]); up = np.cross(rt, fw)
    px = (xx + .5 - W / 2) / Hh / f; py = (Hh / 2 - yy - .5) / Hh / f; d = fw + px[..., None] * rt + py[..., None] * up; d = d / d[..., 1:2]
    a = -turn; R = np.array([[math.cos(a), -math.sin(a), 0], [math.sin(a), math.cos(a), 0], [0, 0, 1]]); acc = np.zeros((Hh, W), np.float32); occ = np.zeros((Hh, W), np.float32); hot = acc.copy()
    for y in np.arange(-.62, .62, H * 1.3):
        P = (cam + d * (y + dist)[..., None] if np.ndim(y) else cam + d * (y + dist)) @ R.T; c = ((P - O3) / H - .5).transpose(2, 0, 1); v = map_coordinates(T, c, order=1, mode='constant')
        if y > -.15: occ = np.maximum(occ, np.clip(map_coordinates(mask, c[[2, 0]], order=1, mode='constant') * 2.2 - .3, 0, 1))
        v = v * (1 - occ); acc += v ** 1.6 * .15; hot = np.maximum(hot, v)
    return acc, hot
lin = lambda x: np.where(x <= .04045, x / 12.92, ((x + .055) / 1.055) ** 2.4); srgb = lambda x: np.where(x <= .0031308, x * 12.92, 1.055 * np.clip(x, 0, None) ** (1 / 2.4) - .055)
mask = np.load(fd + '/mask.npy').astype(np.float32)
def grade(L, seed, k):
    h, w = L.shape[:2]; g = np.clip(L - .55, 0, 3) * k * np.array([1, .62, .4])
    if g.max() > 0: L = L + .20 * cv2.GaussianBlur(g, (0, 0), h / 60) + .22 * cv2.GaussianBlur(g, (0, 0), h / 14)
    L = np.where(L > .8, .8 + .2 * (1 - np.exp(-(L - .8) / .2 * .7)), L); o = srgb(L); return ((o + (np.random.default_rng(seed).random((h, w, 1)) - .5) / 255 * 1.6).clip(0, 1) * 255 + .5).astype(np.uint8)
read = lambda p: lin(cv2.cvtColor(cv2.imread(p, cv2.IMREAD_UNCHANGED)[..., :3], cv2.COLOR_BGR2RGB).astype(np.float32) / 65535).astype(np.float32)
def flame(L, T, p):
    h, w = L.shape[:2]; a, _ = fire(T, mask, mix(-.46, .20, ss(0, 1, p)) * .55, mix(11.6, 9.6, ss(0, BOOM, p)) + 1.2 * ss(BOOM, BOOM + .12, p) + 1.3 * ss(.72, 1, p), w, h); a = a.clip(0); return L + np.stack([1.0 * a, .24 * a ** 1.4, .022 * a ** 2.1], -1)
T_ = lambda k: np.load(f'{fd}/{k:03d}.npy').astype(np.float32)
kind = os.environ.get('KIND', 'film'); todo = sorted(glob.glob(rd + '/*.png'))
def one(path):
    n = int(os.path.basename(path)[:3]); dst = f'{od}/{n:03d}.webp'
    if os.path.exists(dst): return
    p = n / (TOTAL - 1); L = read(path)
    if kind == 'film' and p < .5:
        # הספרה הקרה: נחושת חיה במקום חום-זית
        R, G, B = L[..., 0], L[..., 1], L[..., 2]; m = np.clip((R - B * 1.25) / (R + 1e-4) * 2.6, 0, 1) * (1 - ss(.30, .5, p)); m = cv2.GaussianBlur(m, (0, 0), 1.2); lum = R; W3 = np.stack([lum * 1.75, lum * .42 + G * .10, lum * .07 + B * .18], -1); L = L * (1 - m[..., None]) + W3 * m[..., None]
    if kind == 'film' and 46 < n < 72:
        # קרח סדוק: קר ועמוק במקום אפור-חום
        R, G, B = L[..., 0], L[..., 1], L[..., 2]; lum = L @ np.array([.21, .72, .07], np.float32); hot = np.clip((R - B * 1.6) / (R + 1e-3) * 2.2 - .5, 0, 1); m = (1 - hot) * np.clip((lum - .012) / .05, 0, 1) * .75 * ss(47, 57, n); m = cv2.GaussianBlur(m.astype(np.float32), (0, 0), 1.5)[..., None]; C = lum[..., None] * np.array([.68, 1.0, 1.35], np.float32) * (np.clip(lum, 1e-4, None)[..., None] / .2) ** .45; L = L * (1 - m) + C * m
    if kind == 'film' and n >= 70:
        # להט מותך במקום ורוד
        R, G, B = L[..., 0], L[..., 1], L[..., 2]; m = np.clip((R - B * 1.15) / (R + 1e-3) * 3, 0, 1) * np.clip(R * 3, 0, 1) * (1 - ss(92, 107, n)); m = cv2.GaussianBlur(m.astype(np.float32), (0, 0), 1.5)[..., None]; L = L * (1 - m) + L * np.array([1.0, 1.10, .22], np.float32) * m
    if kind == 'bars': L = np.maximum(L, np.median(L[:20, :20].reshape(-1, 3), 0))
    if kind == 'film' and p > BOOM: L = flame(L, T_(int((p - BOOM) / (1 - BOOM) * 70)), p)
    fl = {71: .45, 72: .85, 73: .32, 74: .10}.get(n, 0) if kind == 'film' else 0
    if fl: h, w = L.shape[:2]; yy, xx = np.mgrid[0:h, 0:w]; r2 = ((xx - w * .49) ** 2 + (yy - h * .47) ** 2) / h ** 2; L = L + fl * (np.exp(-r2 / .035) + .20 * np.exp(-r2 / .22))[..., None] * np.array([1, .50, .16], np.float32)
    Image.fromarray(grade(L, n, ss(.18, .5, p) if kind == 'film' else 1)).save(dst, quality=90 if kind == 'film' and n >= 72 else q, method=6)
def burn(i):
    # לולאה חלקה: סוף הלהבה מתמזג עם מה שקדם להתחלה
    N, B = 36, 8; L = read(rd + '/119.png'); a = flame(np.zeros_like(L), T_(70 + i * 2), 1.0)
    if i >= N - B: w = (i - (N - B) + 1) / (B + 1); a = a * (1 - w) + flame(np.zeros_like(L), T_(70 - (N - i) * 2), 1.0) * w
    Image.fromarray(grade(L + a, i, 1)).save(f'{od}/{i:03d}.webp', quality=89, method=6)
if __name__ == '__main__':
    from multiprocessing import Pool; cv2.setNumThreads(1)
    with Pool(4) as P: P.map(burn, range(36)) if kind == 'burn' else P.map(one, todo)
