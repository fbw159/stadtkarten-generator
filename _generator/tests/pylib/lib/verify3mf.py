# -*- coding: utf-8 -*-
"""
verify3mf.py – liest ein erzeugtes Bambu-Studio-Projekt wieder ein und prüft es
nach denselben Regeln, die der Importer von Bambu Studio anwendet
(src/libslic3r/Format/bbs_3mf.cpp, PresetBundle.cpp, PrintConfig.cpp).

Aufruf:  python -m lib.verify3mf datei.3mf [Pfad zu resources/profiles/BBL]
"""
from __future__ import annotations

import io
import json
import math
import os
import sys
import zipfile
import xml.etree.ElementTree as ET

import numpy as np

NS = {"m": "http://schemas.microsoft.com/3dmanufacturing/core/2015/02",
      "p": "http://schemas.microsoft.com/3dmanufacturing/production/2015/06"}
P_PATH = "{%s}path" % NS["p"]
BED = 256.0
STRIDE = BED * 1.2


def _plate_origin(index, count):
    v = math.sqrt(count)
    r = round(v)
    cols = int(r + 1) if v > r else int(r)
    row, col = divmod(index, cols)
    return col * STRIDE, -row * STRIDE


def _mesh_check(V, F):
    """Orientierung, Volumen und Mannigfaltigkeit eines Dreiecksnetzes."""
    res = {}
    if F.min() < 0 or F.max() >= len(V):
        return {"error": "Dreieck verweist auf ungültigen Punkt"}
    a, b, c = V[F[:, 0]], V[F[:, 1]], V[F[:, 2]]
    vol = float(np.einsum("ij,ij->i", a, np.cross(b, c)).sum() / 6.0)
    res["volume"] = vol
    area = np.linalg.norm(np.cross(b - a, c - a), axis=1) / 2
    res["degenerate"] = int((area < 1e-10).sum())
    # jede gerichtete Kante muss genau einmal vorkommen und ihr Gegenstück genau einmal
    e = np.vstack([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]])
    key = e[:, 0].astype(np.int64) * (len(V) + 1) + e[:, 1]
    rkey = e[:, 1].astype(np.int64) * (len(V) + 1) + e[:, 0]
    uniq, cnt = np.unique(key, return_counts=True)
    res["dup_edges"] = int((cnt > 1).sum())
    res["open_edges"] = int((~np.isin(rkey, uniq)).sum())
    # Einzelkörper mit nach innen zeigenden Flächen (Bambu Studio prüft das seit 2.x
    # per Strahltest: MeshDiagnostics.cpp, "reversed faces")
    try:
        from scipy.sparse import coo_matrix
        from scipy.sparse.csgraph import connected_components
        n = len(V)
        g = coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), shape=(n, n))
        _, lab = connected_components(g, directed=False)
        fl = lab[F[:, 0]]
        vols = np.bincount(fl, weights=np.einsum("ij,ij->i", a, np.cross(b, c)) / 6.0)
        used = np.unique(fl)
        res["bodies"] = int(len(used))
        res["inverted_bodies"] = int((vols[used] < -1e-9).sum())
    except Exception:                                   # scipy fehlt -> Prüfung auslassen
        res["bodies"], res["inverted_bodies"] = None, 0
    return res


def _profiles(profile_dir):
    """Namen und Kompatibilität der System-Presets aus dem Bambu-Studio-Repo."""
    if not profile_dir or not os.path.isdir(profile_dir):
        return None

    def load(kind, name):
        with open(os.path.join(profile_dir, kind, name + ".json"), encoding="utf-8") as f:
            return json.load(f)

    def flat(kind, name):
        d = load(kind, name)
        out = {}
        if d.get("inherits"):
            out.update(flat(kind, d["inherits"]))
        for inc in d.get("include", []):
            try:
                out.update(flat(kind, inc))
            except FileNotFoundError:
                pass
        out.update({k: v for k, v in d.items() if k not in ("inherits", "include")})
        return out

    name_map = {}
    try:
        with open(os.path.join(profile_dir, "filament", "filament_name_map.json"), encoding="utf-8") as f:
            name_map = json.load(f)
    except FileNotFoundError:
        pass
    return {"load": load, "flat": flat, "name_map": name_map}


def verify(path, profile_dir=None, verbose=True):
    errs, warns, info = [], [], {}
    z = zipfile.ZipFile(path)
    names = set(z.namelist())
    bad = z.testzip()
    if bad:
        errs.append(f"ZIP beschädigt: {bad}")
    for need in ("[Content_Types].xml", "_rels/.rels", "3D/3dmodel.model",
                 "Metadata/model_settings.config", "Metadata/project_settings.config"):
        if need not in names:
            errs.append(f"fehlt: {need}")
    if errs:
        return errs, warns, info

    # --- Beziehungen ---
    rel = ET.fromstring(z.read("_rels/.rels"))
    start = [r.get("Target") for r in rel if r.get("Type", "").endswith("/3dmodel")]
    if start != ["/3D/3dmodel.model"]:
        errs.append(f"Startteil unerwartet: {start}")
    for r in rel:
        t = r.get("Target", "").lstrip("/")
        if t not in names:
            errs.append(f"Beziehung zeigt auf fehlende Datei: {t}")
    subs = []
    if "3D/_rels/3dmodel.model.rels" in names:
        for r in ET.fromstring(z.read("3D/_rels/3dmodel.model.rels")):
            t = r.get("Target", "")
            if t.lstrip("/") not in names:
                errs.append(f"Teilmodell fehlt: {t}")
            subs.append(t)

    # --- Teilmodelle (Netze) ---
    meshes = {}                               # (pfad, id) -> (V, F)
    for sp in subs:
        root = ET.fromstring(z.read(sp.lstrip("/")))
        for o in root.find("m:resources", NS).findall("m:object", NS):
            oid = int(o.get("id"))
            me = o.find("m:mesh", NS)
            V = np.array([[float(v.get("x")), float(v.get("y")), float(v.get("z"))]
                          for v in me.find("m:vertices", NS)], dtype=np.float64)
            F = np.array([[int(t.get("v1")), int(t.get("v2")), int(t.get("v3"))]
                          for t in me.find("m:triangles", NS)], dtype=np.int64)
            if (sp, oid) in meshes:
                errs.append(f"doppelte Objekt-ID {oid} in {sp}")
            meshes[(sp, oid)] = (V, F)
            mc = _mesh_check(V, F)
            if "error" in mc:
                errs.append(f"{sp}#{oid}: {mc['error']}")
                continue
            if mc["volume"] <= 0:
                errs.append(f"{sp}#{oid}: Volumen <= 0 (Dreiecke falsch herum)")
            if mc["open_edges"] or mc["dup_edges"]:
                errs.append(f"{sp}#{oid}: Netz nicht geschlossen (offen {mc['open_edges']}, mehrfach {mc['dup_edges']})")
            if mc.get("inverted_bodies"):
                errs.append(f"{sp}#{oid}: {mc['inverted_bodies']} Einzelkörper mit nach innen zeigenden Flächen")
            if mc["degenerate"]:
                warns.append(f"{sp}#{oid}: {mc['degenerate']} entartete Dreiecke")
    all_ids = [k[1] for k in meshes]
    if len(set(all_ids)) != len(all_ids):
        errs.append("Teil-IDs sind nicht dateiübergreifend eindeutig")

    # --- Hauptmodell ---
    root = ET.fromstring(z.read("3D/3dmodel.model"))
    md = {m.get("name"): (m.text or "") for m in root.findall("m:metadata", NS)}
    app = md.get("Application", "")
    if not app.startswith("BambuStudio-"):
        errs.append("Application-Metadatum fehlt -> Bambu Studio würde nur Geometrie laden")
    else:
        ver = [int(x) for x in app[12:].split(".")]
        info["version"] = ver
        if ver[0] < 2:
            warns.append("Dateiversion < 2.0: Bambu Studio wendet Alt-Konvertierungen an")
    if md.get("BambuStudio:3mfVersion") != "1":
        warns.append("BambuStudio:3mfVersion != 1")
    objects = {}                              # id -> [(path, pid, T)]
    for o in root.find("m:resources", NS).findall("m:object", NS):
        oid = int(o.get("id"))
        comps = []
        for c in o.find("m:components", NS):
            key = (c.get(P_PATH), int(c.get("objectid")))
            if key not in meshes:
                errs.append(f"Objekt {oid}: Komponente {key} nicht gefunden")
            t = [float(x) for x in c.get("transform").split()]
            if len(t) != 12:
                errs.append(f"Objekt {oid}: Transform hat {len(t)} statt 12 Werte")
            comps.append((key, t))
        if oid in all_ids or oid in objects:
            errs.append(f"Objekt-ID {oid} kollidiert")
        objects[oid] = comps
    items = {}
    for it in root.find("m:build", NS):
        oid = int(it.get("objectid"))
        t = [float(x) for x in it.get("transform").split()]
        if oid not in objects or len(t) != 12:
            errs.append(f"build-item {oid} ungültig")
        if it.get("printable") != "1":
            warns.append(f"build-item {oid} nicht druckbar markiert")
        items[oid] = t
    if set(items) != set(objects):
        errs.append("nicht jedes Objekt hat genau ein build-item")

    # --- project_settings.config ---
    proj = json.loads(z.read("Metadata/project_settings.config"))
    for k, v in proj.items():
        ok = isinstance(v, str) or (isinstance(v, list) and all(isinstance(x, str) for x in v))
        if not ok:
            errs.append(f"project_settings: '{k}' ist weder String noch Liste von Strings")
    n = len(proj.get("filament_colour", []))
    info["filaments"] = n
    if n == 0:
        errs.append("filament_colour leer -> 'Invalid configuration file'")
    for k in ("filament_settings_id", "filament_ids", "filament_type", "filament_diameter"):
        if len(proj.get(k, [])) != n:
            errs.append(f"{k}: {len(proj.get(k, []))} Einträge, erwartet {n}")
    fv, fs = proj.get("filament_extruder_variant", []), proj.get("filament_self_index", [])
    if not (len(fv) == len(fs) and len(fv) >= n):
        errs.append("filament_variant_lengths_valid() würde fehlschlagen -> 'invalid config, load geometry data only'")
    if sorted(set(int(x) for x in fs)) != list(range(1, n + 1)):
        errs.append("filament_self_index deckt nicht alle Filamente ab")
    if len(proj.get("different_settings_to_system", [])) != n + 2:
        errs.append("different_settings_to_system braucht Prozess + je Filament + Drucker Einträge")
    else:
        d = proj["different_settings_to_system"]
        if any(d[1:]):
            warns.append("Filament-/Druckerabweichungen gesetzt (können Rückfragen in Bambu Studio auslösen)")
        for key in [k for k in d[0].split(";") if k]:
            if key not in proj:
                errs.append(f"Prozessabweichung '{key}' ohne Wert")
    if len(proj.get("flush_volumes_matrix", [])) != n * n:
        errs.append("flush_volumes_matrix hat nicht n x n Einträge")
    if len(proj.get("nozzle_diameter", [])) != 1:
        errs.append("nozzle_diameter: genau ein Extruder erwartet (P1S)")
    for c in proj.get("filament_colour", []):
        if not (c.startswith("#") and len(c) in (7, 9)):
            errs.append(f"Farbe ungültig: {c}")

    prof = _profiles(profile_dir)
    if prof:
        printer = proj["printer_settings_id"]
        try:
            pm = prof["load"]("machine", printer)
            if pm.get("instantiation") != "true":
                errs.append("Drucker-Preset ist kein auswählbares System-Preset")
            ps = prof["flat"]("process", proj["print_settings_id"])
            if printer not in ps.get("compatible_printers", []):
                errs.append("Prozess ist nicht kompatibel zum Drucker")
            for key in [k for k in proj["different_settings_to_system"][0].split(";") if k]:
                if key not in ps:
                    warns.append(f"Prozess-Schlüssel '{key}' kommt im Systemprozess nicht vor")
                elif isinstance(ps[key], list):
                    errs.append(f"Prozess-Schlüssel '{key}' ist ein Vektor – nur Skalare abweichend setzen")
            conv = prof["name_map"].get(printer, {})
            for i, fn in enumerate(proj["filament_settings_id"]):
                fn2 = conv.get(fn, fn)
                ff = prof["flat"]("filament", fn2)
                if printer not in ff.get("compatible_printers", []):
                    errs.append(f"Filament '{fn2}' ist nicht kompatibel zu {printer}")
                if ff.get("filament_id") != proj["filament_ids"][i]:
                    errs.append(f"filament_ids[{i}] passt nicht zu '{fn2}' ({ff.get('filament_id')})")
                if ff.get("filament_type", [None])[0] != proj["filament_type"][i]:
                    errs.append(f"filament_type[{i}] passt nicht zu '{fn2}'")
            info["presets_checked"] = True
        except FileNotFoundError as e:
            errs.append(f"System-Preset nicht gefunden: {e}")

    # --- model_settings.config ---
    cfg = ET.fromstring(z.read("Metadata/model_settings.config"))
    cfg_objs = {}
    used_fil = set()
    for o in cfg.findall("object"):
        oid = int(o.get("id"))
        if oid not in objects:
            errs.append(f"model_settings: Objekt {oid} unbekannt")
            continue
        if oid in cfg_objs:
            errs.append(f"model_settings: Objekt {oid} doppelt")
        parts = {}
        for p in o.findall("part"):
            pid = int(p.get("id"))
            kv = {m.get("key"): m.get("value") for m in p.findall("metadata")}
            ex = int(kv.get("extruder", "0"))
            if not (1 <= ex <= n):
                errs.append(f"Teil {pid}: Filament {ex} außerhalb 1..{n} (würde auf 1 zurückgesetzt)")
            used_fil.add(ex)
            if p.get("subtype") != "normal_part":
                errs.append(f"Teil {pid}: subtype != normal_part")
            ms = p.find("mesh_stat")
            key = [k for k, _ in objects[oid] if k[1] == pid]
            if not key:
                errs.append(f"model_settings: Teil {pid} gehört nicht zu Objekt {oid}")
            elif ms is not None and int(ms.get("face_count")) != len(meshes[key[0]][1]):
                errs.append(f"Teil {pid}: face_count stimmt nicht")
            parts[pid] = kv
        if set(parts) != {k[1] for k, _ in objects[oid]}:
            errs.append(f"Objekt {oid}: Teileliste in model_settings passt nicht zu den Komponenten")
        cfg_objs[oid] = parts
    if set(cfg_objs) != set(objects):
        errs.append("model_settings deckt nicht alle Objekte ab")
    info["filaments_used"] = sorted(used_fil)
    unused = set(range(1, n + 1)) - used_fil
    if unused:
        warns.append(f"Filament-Slots ohne Verwendung: {sorted(unused)}")

    plates = cfg.findall("plate")
    seen = set()
    count = len(plates)
    info["plates"] = count
    for idx, pl in enumerate(plates):
        kv = {m.get("key"): m.get("value") for m in pl.findall("metadata")}
        if int(kv.get("plater_id", "0")) != idx + 1:
            errs.append("plater_id nicht fortlaufend ab 1")
        tf = kv.get("thumbnail_file")
        if tf and tf not in names:
            errs.append(f"Vorschaubild fehlt: {tf}")
        ox, oy = _plate_origin(idx, count)
        for inst in pl.findall("model_instance"):
            ikv = {m.get("key"): m.get("value") for m in inst.findall("metadata")}
            oid = int(ikv["object_id"])
            if oid not in objects:
                errs.append(f"Platte {idx + 1}: Objekt {oid} unbekannt")
                continue
            if oid in seen:
                errs.append(f"Objekt {oid} liegt auf mehreren Platten")
            seen.add(oid)
            t = items[oid]
            lo, hi = np.full(3, 1e9), np.full(3, -1e9)
            for key, ct in objects[oid]:
                V = meshes[key][0] + np.array(ct[9:12]) + np.array(t[9:12])
                lo, hi = np.minimum(lo, V.min(0)), np.maximum(hi, V.max(0))
            if abs(lo[2]) > 0.01:
                errs.append(f"Objekt {oid}: Unterkante bei z = {lo[2]:.3f} statt 0")
            if lo[0] < ox or lo[1] < oy or hi[0] > ox + BED or hi[1] > oy + BED:
                errs.append(f"Objekt {oid}: liegt nicht innerhalb von Platte {idx + 1}")
            if hi[2] > 250:
                errs.append(f"Objekt {oid}: höher als 250 mm")
            if lo[0] - ox < 18 and lo[1] - oy < 28:
                errs.append(f"Objekt {oid}: in der gesperrten Ecke des P1S")
    if seen != set(objects):
        errs.append("nicht alle Objekte sind einer Platte zugeordnet")
    for key in ("wipe_tower_x", "wipe_tower_y"):
        if len(proj.get(key, [])) != count:
            errs.append(f"{key}: je Platte ein Wert erwartet")

    # --- Vorschaubilder ---
    for nm in names:
        if nm.endswith(".png"):
            if z.read(nm)[:8] != b"\x89PNG\r\n\x1a\n":
                errs.append(f"{nm} ist kein PNG")
    info["objects"] = len(objects)
    info["parts"] = len(meshes)
    info["triangles"] = int(sum(len(f) for _, f in meshes.values()))
    if verbose:
        tag = "OK " if not errs else "FEHLER"
        print(f"[{tag}] {os.path.basename(path)}: {info}")
        for e in errs:
            print("   FEHLER:", e)
        for w in warns:
            print("   Hinweis:", w)
    return errs, warns, info


if __name__ == "__main__":
    pd = sys.argv[2] if len(sys.argv) > 2 else None
    e, w, i = verify(sys.argv[1], pd)
    sys.exit(1 if e else 0)
