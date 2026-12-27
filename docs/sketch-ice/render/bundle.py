# אורז כל רצף לשני קבצים: שלד דליל שנטען ראשון, וכל השאר. python bundle.py <f dir> <out dir>
import sys, os, glob, base64
src, out = sys.argv[1:3]; os.makedirs(out, exist_ok=True)
for d in sorted(glob.glob(src + '/*/')):
    k = os.path.basename(d[:-1]); fs = sorted(glob.glob(d + '*.webp')); first = set(range(0, len(fs), 6)) | {0, len(fs) - 1}
    for part, idx in (('a', sorted(first)), ('b', [i for i in range(len(fs)) if i not in first])):
        body = ','.join(f'[{i},"{base64.b64encode(open(fs[i], "rb").read()).decode()}"]' for i in idx); p = f'{out}/{k}-{part}.js'; open(p, 'w').write(f'GOT("{k}",[{body}]);\n'); print(p, os.path.getsize(p) // 1024, 'KB')
