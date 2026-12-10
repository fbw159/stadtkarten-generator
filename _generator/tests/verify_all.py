# Prüft die erzeugten Varianten mit den Prüfprogrammen aus Modelle/_generator/lib:
#   verify3mf (Importer-Regeln von Bambu Studio), lib3mf (Referenzbibliothek),
#   chk.overlap / chk.layer_scan / chk.swap_estimate (Überschneidung, Überhänge, Wechsel),
#   PrusaSlicer-Testschnitt mit p1s_pruefprofil.ini (Zeit/Material).
import glob, json, os, re, struct, subprocess, sys, tempfile, time
import numpy as np
sys.path.insert(0, os.path.join(os.path.dirname(__file__), 'pylib'))
from lib import verify3mf, chk, lib3mf_check
from manifold3d import Manifold, Mesh

INI = os.path.join(os.path.dirname(__file__), 'pylib', 'lib', 'p1s_pruefprofil.ini')


def read_stl(fn):
    b = open(fn, 'rb').read()
    n = struct.unpack('<I', b[80:84])[0]
    a = np.frombuffer(b, dtype=np.dtype([('n', '<f4', 3), ('v', '<f4', (3, 3)), ('a', '<u2')]), count=n, offset=84)
    V = a['v'].reshape(-1, 3)
    uq, inv = np.unique(V, axis=0, return_inverse=True)
    return uq.astype(np.float32), inv.reshape(-1, 3).astype(np.uint32)


def to_manifold(fn):
    V, F = read_stl(fn)
    m = Manifold(Mesh(V, F))
    return m


def prusa(stl, gcode):
    r = subprocess.run(['prusa-slicer', '--export-gcode', '--load', INI, '--dont-arrange', '--center', '128,128', '--output', gcode, stl], capture_output=True, text=True, timeout=1700)
    info = {'rc': r.returncode}
    if r.returncode == 0 and os.path.exists(gcode):
        tail = open(gcode, errors='ignore').read()[-80000:]
        m = re.search(r'; estimated printing time \(normal mode\) = (.+)', tail)
        if m:
            s = 0
            for val, unit in re.findall(r'(\d+)([dhms])', m.group(1)):
                s += int(val) * {'d': 86400, 'h': 3600, 'm': 60, 's': 1}[unit]
            info['time_s'] = s
        m = re.search(r'; total filament used \[g\] = ([\d.]+)', tail)
        if m:
            info['g'] = float(m.group(1))
    else:
        info['log'] = (r.stdout + r.stderr)[-600:]
    return info


def main(dirs, slice_check=True):
    summary = []
    for d in dirs:
        name = os.path.basename(d.rstrip('/'))
        rep = json.load(open(os.path.join(d, 'pruefbericht.json')))
        mf = glob.glob(os.path.join(d, '*.3mf'))[0]
        print(f'\n===== {name} =====')
        errs, warns, info = verify3mf.verify(mf, verbose=True)
        ok3, w3, items, meshes = lib3mf_check.check(mf, verbose=True)
        res = {'name': name, 'verify_errors': errs, 'verify_warnings': warns, 'lib3mf_ok': bool(ok3), 'plates': []}
        stl_dir = os.path.join(d, 'stl')
        for pl in rep['layout']:
            parts = []
            for o in pl['objects']:
                for pt in o['parts']:
                    pat = os.path.join(stl_dir, f"*__*F{pt['slot']}-*.stl")
                    # Dateiname rekonstruieren wie export.safeName
                    cand = [f for f in glob.glob(os.path.join(stl_dir, '*.stl')) if 'komplett' not in f]
                    parts.append((o, pt))
            # Teile des Plattenobjekts laden und in Plattenposition bringen (Unterkante z=0 ist schon so)
            placed = []
            for o in pl['objects']:
                b = o['bbox']
                dx, dy = o['x'] - (b[0] + b[3]) / 2, o['y'] - (b[1] + b[4]) / 2
                files = sorted(f for f in glob.glob(os.path.join(stl_dir, '*.stl')) if 'komplett' not in f)
                for pt in o['parts']:
                    match = [f for f in files if os.path.basename(f).startswith(safe(o['name']) + '__' + safe(pt['name']) + '__F')]
                    if not match:
                        print('   !! STL fehlt für', o['name'], pt['name'])
                        continue
                    m = to_manifold(match[0])
                    st = m.status()
                    if str(st) != 'Error.NoError' and 'NoError' not in str(st):
                        print('   !! nicht mannigfaltig:', match[0], st)
                    placed.append((m.translate((dx, dy, 0)), pt['slot'], pt['name'], o['name']))
            # Überschneidungen je Objekt
            ov = []
            for i in range(len(placed)):
                for j in range(i + 1, len(placed)):
                    if placed[i][3] != placed[j][3]:
                        continue
                    v = chk.overlap(placed[i][0], placed[j][0])
                    if v > 0.02:
                        ov.append((placed[i][2], placed[j][2], round(v, 3)))
            t0 = time.time()
            scan = chk.layer_scan([(m, f) for m, f, _, _ in placed], check_thin=True)
            sw = chk.swap_estimate(scan['layers'], None, None)
            pres = {'plate': pl['plate'], 'name': pl['name'], 'overlaps': ov, 'unsupported': len(scan['unsupported']),
                    'unsupported_examples': scan['unsupported'][:5], 'thin_layers': len(scan['thin']), 'thin_examples': scan['thin'][:6],
                    'swaps_py': sw['swaps'], 'swaps_js': rep['plates'][pl['plate'] - 1]['swaps'],
                    'max_colors_py': sw['max_colors_in_layer'], 'scan_s': round(time.time() - t0, 1)}
            # Abstände auf der Platte
            boxes = []
            for (m, f, pn, on) in placed:
                pass
            if slice_check:
                with tempfile.TemporaryDirectory() as td:
                    whole = chk.geo.union([m for m, _, _, _ in placed])
                    stl = os.path.join(td, 'platte.stl')
                    chk.geo.write_stl(stl, whole)
                    pres['prusa'] = prusa(stl, os.path.join(td, 'p.gcode'))
                    pres['volume_cm3'] = round(whole.volume() / 1000, 2)
            res['plates'].append(pres)
            print(f"   Platte {pl['plate']} {pl['name']}: Überschneidungen {ov or 'keine'} | Überhänge {pres['unsupported']} | dünne Stellen {pres['thin_layers']} Schichten | Wechsel py {pres['swaps_py']} / js {pres['swaps_js']} | Scan {pres['scan_s']} s | Prusa {pres.get('prusa')}")
            for u in pres['unsupported_examples']:
                print('      Überhang', u)
            for t in pres['thin_examples']:
                print('      dünn', t)
        summary.append(res)
    return summary


def safe(s):
    gross = s.upper() == s
    rep = [('ä', 'ae'), ('ö', 'oe'), ('ü', 'ue'), ('ß', 'SS' if gross else 'ss'), ('Ä', 'AE' if gross else 'Ae'), ('Ö', 'OE' if gross else 'Oe'), ('Ü', 'UE' if gross else 'Ue')]
    for a, b in rep:
        s = s.replace(a, b)
    import unicodedata
    s = unicodedata.normalize('NFKD', s)
    s = ''.join(c for c in s if not unicodedata.combining(c))
    return re.sub(r'[^A-Za-z0-9._-]+', '_', s).strip('_')


if __name__ == '__main__':
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    dirs = args or sorted(glob.glob('out/*/'))
    out = main(dirs, slice_check='--noslice' not in sys.argv)
    json.dump(out, open('out/verify_summary.json', 'w'), indent=1, default=str)
