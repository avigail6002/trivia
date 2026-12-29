#!/bin/bash
# בונה את גופן האייקונים (client/src/assets/fonts). נדרש: pip install nanoemoji (כלי פיתוח בלבד, לא רץ באתר)
set -e
cd "$(dirname "$0")/tmp"
OUT=../../../client/src/assets/fonts; mkdir -p "$OUT"
common=(--family="7boom Icons" --upem=1000 --ascender=960 --descender=-290 --width=1250 --noclip_to_viewbox)
nanoemoji --color_format=glyf_colr_1 --build_dir=b1 --output_file=v1.ttf "${common[@]}" full/*.svg &
nanoemoji --color_format=glyf_colr_0 --build_dir=b0 --output_file=v0.ttf "${common[@]}" flat/*.svg &
wait
python3 - "$OUT" <<'P'
import sys
from fontTools.ttLib import TTFont
from fontTools.ttLib.tables._c_m_a_p import CmapSubtable
from fontTools.ttLib.tables._g_l_y_f import Glyph
for n in ('1', '0'):
    f = TTFont(f'b{n}/v{n}.ttf')
    if 0xFE0F not in f.getBestCmap():   # סימן התצוגה שאחרי אימוג'י – תו ריק
        f.setGlyphOrder(f.getGlyphOrder() + ['vs16'])
        f['glyf']['vs16'] = Glyph(); f['hmtx']['vs16'] = (0, 0)
        for t in f['cmap'].tables:
            if t.format != 14: t.cmap[0xFE0F] = 'vs16'
    u = CmapSubtable.newSubtable(14); u.platformID, u.platEncID, u.language, u.cmap = 0, 5, 0, {}
    u.uvsDict = {0xFE0F: [(c, None) for c in sorted(f.getBestCmap()) if c > 0xFF and c != 0xFE0F]}
    f['cmap'].tables.append(u); f['cmap'].tables.sort()
    f.flavor = 'woff2'; f.save(f'{sys.argv[1]}/7boom-icons-v{n}.woff2')
P
ls -l "$OUT"
