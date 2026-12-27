# סימולציית אש קטנה: זרימה, ציפה, ערבולים והתקררות. python fire.py <out> <seven-mask.npy>
import sys, os, numpy as np
from scipy.ndimage import map_coordinates, gaussian_filter
out = sys.argv[1]; os.makedirs(out, exist_ok=True)
NX, NY, NZ, H = 120, 48, 176, .026          # תא = H יחידות; המרכז ב-x,y ובסיס ב-z
ox, oy, oz = -NX * H / 2, -NY * H / 2, -1.25
m = np.load(sys.argv[2])                      # מסכה דו ממדית של הספרה (z,x), באותה רשת
src = np.zeros((NX, NY, NZ), np.float32); y = (np.arange(NY) + .5) * H + oy
for j in range(NY): src[:, j, :] = m.T * np.exp(-(max(0, abs(y[j]) - .15) / .05) ** 2)
rng = np.random.default_rng(3); I = np.stack(np.meshgrid(np.arange(NX), np.arange(NY), np.arange(NZ), indexing='ij')).astype(np.float32)
u = np.zeros((3, NX, NY, NZ), np.float32); T = np.zeros((NX, NY, NZ), np.float32)
kx, ky, kz = np.fft.fftfreq(NX), np.fft.fftfreq(NY), np.fft.rfftfreq(NZ); K = np.stack(np.meshgrid(kx, ky, kz, indexing='ij')); k2 = (K ** 2).sum(0); k2[0, 0, 0] = 1
def project(u):
    F = np.stack([np.fft.rfftn(c) for c in u]); d = (K * F).sum(0) / k2; return np.stack([np.fft.irfftn(F[i] - K[i] * d, s=(NX, NY, NZ), axes=(0, 1, 2)) for i in range(3)]).astype(np.float32)
def adv(f, u, dt): return map_coordinates(f, I - dt * u, order=1, mode='constant', cval=0, prefilter=False)
FR = 150; SUB = 2; dt = .5
tn = [gaussian_filter(rng.standard_normal((NX, NY, NZ)).astype(np.float32), 5) for _ in range(6)]; tn = [x / x.std() for x in tn]
for f in range(FR):
    for s in range(SUB):
        t = f + s / SUB; w = np.clip(.75 + .55 * np.roll(tn[int(t / 5) % 6], int(t * 2.5), 2), .1, 1.7)
        T = np.maximum(T, src * w * min(1, .35 + t / 5)); u[2] += dt * 1.05 * T
        c = [np.gradient(u[i]) for i in range(3)]; w3 = np.stack([c[2][1] - c[1][2], c[0][2] - c[2][0], c[1][0] - c[0][1]]); mag = np.sqrt((w3 ** 2).sum(0)); g = np.stack(np.gradient(mag)); g /= np.sqrt((g ** 2).sum(0)) + 1e-4
        u += dt * .55 * np.stack([g[1] * w3[2] - g[2] * w3[1], g[2] * w3[0] - g[0] * w3[2], g[0] * w3[1] - g[1] * w3[0]]); u *= .985
        u = project(u); u = np.stack([adv(c, u, dt) for c in u]); T = adv(T, u, dt); T = np.maximum(0, T * (1 - .045 * dt) - .052 * dt)
        edge = np.ones(NZ, np.float32); edge[-14:] = np.linspace(1, 0, 14); T *= edge; T[:3] = T[-3:] = 0; T[:, :2] = T[:, -2:] = 0
    np.save(f'{out}/{f:03d}.npy', T.astype(np.float16))
print('done', T.max(), np.abs(u).max())
