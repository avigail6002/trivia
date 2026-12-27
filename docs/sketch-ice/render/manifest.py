# רשימת התמונות וצבע השוליים של כל אחת. python manifest.py <f dir> <frames.js>
import sys, os, glob, json, numpy as np
from PIL import Image
out = {}
for d in sorted(glob.glob(sys.argv[1] + '/*/')):
    fs = sorted(glob.glob(d + '*.webp')); n, e = [], []
    for f in fs:
        a = np.asarray(Image.open(f).convert('RGB')).astype(float); h, w = a.shape[:2]; k = 6
        rim = np.concatenate([a[:k].reshape(-1, 3), a[-k:].reshape(-1, 3), a[:, :k].reshape(-1, 3), a[:, -k:].reshape(-1, 3)]); n.append(int(os.path.basename(f)[:3])); e.append([round(x) for x in np.median(rim, 0)])
    if fs: out[os.path.basename(d[:-1])] = dict(w=w, h=h, n=n, edge=e)
open(sys.argv[2], 'w').write('const FRAMES = ' + json.dumps(out, separators=(',', ':')) + ';\n'); print({k: len(v['n']) for k, v in out.items()})
