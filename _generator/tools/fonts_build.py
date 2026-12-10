# Schriften für den Generator vorbereiten: Untermenge (Latein + Sonderzeichen) und
# Unterschneidungspaare (Kerning) per HarfBuzz aus den OpenType-Tabellen auslesen.
import json, os, sys
import uharfbuzz as hb
from fontTools import subset
from fontTools.ttLib import TTFont

# Quelle der vollständigen Schriften: Ordner "Modelle" des Projekts (Standard: ../../Modelle von _generator aus)
SRC = os.environ.get('FONTS_SRC', os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..', 'Modelle'))
FONTS = [
    ('fira-xb', 'Fira Sans ExtraBold', f'{SRC}/Rostock/_generator/fonts/FiraSans-ExtraBold.ttf'),
    ('fira-b', 'Fira Sans Bold', f'{SRC}/Rostock/_generator/fonts/FiraSans-Bold.ttf'),
    ('archivo', 'Archivo Black', f'{SRC}/Untersetzer/_generator/fonts/ArchivoBlack-Regular.ttf'),
    ('pacifico', 'Pacifico (Schreibschrift)', f'{SRC}/Untersetzer/_generator/fonts/Pacifico-Regular.ttf'),
]
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'src', 'fonts')
RANGES = [(0x20, 0x7E), (0xA0, 0x17F), (0x2013, 0x2014), (0x2018, 0x201E), (0x2022, 0x2022), (0x2026, 0x2026),
          (0x2032, 0x2033), (0x20AC, 0x20AC), (0x2665, 0x2665), (0x2764, 0x2764)]
CODES = [c for a, b in RANGES for c in range(a, b + 1)]
os.makedirs(OUT, exist_ok=True)
kern_all, info = {}, []
for fid, label, path in FONTS:
    tt = TTFont(path)
    cmap = tt.getBestCmap()
    codes = [c for c in CODES if c in cmap]
    # Kerning: jedes Zeichenpaar formen, Abweichung vom Vorschub = Unterschneidung
    blob = hb.Blob.from_file_path(path)
    face = hb.Face(blob)
    font = hb.Font(face)
    upem = face.upem
    font.scale = (upem, upem)
    adv = {c: tt['hmtx'][cmap[c]][0] for c in codes}
    pairs = {}
    letters = [c for c in codes if (c < 0x100 and chr(c).isalnum()) or chr(c) in ".,:;-'\"()/&·°–’‘“”„ŒœŠšŽžŸ"]
    for a in letters:
        for b in letters:
            buf = hb.Buffer()
            buf.add_str(chr(a) + chr(b))
            buf.guess_segment_properties()
            hb.shape(font, buf, {'kern': True, 'liga': False, 'clig': False, 'calt': False})
            pos = buf.glyph_positions
            if len(pos) != 2:
                continue
            k = pos[0].x_advance - adv[a] + pos[1].x_offset
            if abs(k) >= upem * 0.006:  # unter 0,6 % der Schriftgröße unsichtbar
                pairs[chr(a) + chr(b)] = int(k)
    kern_all[fid] = pairs
    # Untermenge schreiben (ohne Layout-Tabellen; Kerning steckt in kern.json)
    opts = subset.Options()
    opts.layout_features = []
    opts.hinting = False
    opts.notdef_outline = True
    opts.name_IDs = ['*']
    opts.name_languages = ['*']
    opts.drop_tables += ['GSUB', 'GPOS', 'GDEF', 'kern', 'DSIG']
    sub = subset.Subsetter(options=opts)
    sub.populate(unicodes=codes)
    f2 = TTFont(path)
    sub.subset(f2)
    out = os.path.join(OUT, fid + '.ttf')
    f2.save(out)
    info.append((fid, label, len(codes), len(pairs), os.path.getsize(path), os.path.getsize(out)))
json.dump(kern_all, open(os.path.join(OUT, 'kern.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
json.dump([{'id': f, 'label': l} for f, l, _ in FONTS], open(os.path.join(OUT, 'fonts.json'), 'w'), ensure_ascii=False)
for i in info:
    print(f'{i[0]:9s} {i[1]:28s} Zeichen {i[2]:4d}  Kernpaare {i[3]:5d}  {i[4]//1024} KB -> {i[5]//1024} KB')
print('kern.json', os.path.getsize(os.path.join(OUT, 'kern.json')) // 1024, 'KB')
