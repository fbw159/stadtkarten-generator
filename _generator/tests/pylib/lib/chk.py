# -*- coding: utf-8 -*-
"""
chk.py – automatische Prüfungen für die Druckbarkeit.

  solid_report()    Netz geschlossen? Volumen, Anzahl Einzelkörper, Abmessungen
  overlap()         Überschneidungsvolumen zweier Teile (soll 0 sein)
  layer_scan()      schneidet das Objekt in Druckschichten und liefert je Schicht
                    - welche Filamente vorkommen (-> Anzahl Filamentwechsel)
                    - nicht unterstützte Flächen (> 45° Überhang bzw. Brücken)
                    - zu schmale Details (dünner als eine Druckbahn)
  swap_estimate()   Filamentwechsel, Spülabfall und Mehrzeit abschätzen
"""
from __future__ import annotations

import math
from collections import defaultdict

import numpy as np
from manifold3d import CrossSection, JoinType, Manifold, OpType

from . import geo

DENSITY = {"PLA": 1.26, "PETG": 1.27}


def solid_report(m: Manifold, name: str = "") -> dict:
    x0, y0, z0, x1, y1, z1 = m.bounding_box()
    comps = m.decompose()
    slivers = sum(1 for c in comps if c.volume() < 0.02) if len(comps) > 1 else 0
    return {
        "slivers": slivers,
        "name": name,
        "ok": (not m.is_empty()) and m.volume() > 0,
        "volume_cm3": round(m.volume() / 1000.0, 3),
        "bodies": len(comps),
        "genus": m.genus(),
        "tris": m.num_tri(),
        "size": (round(x1 - x0, 2), round(y1 - y0, 2), round(z1 - z0, 2)),
        "zmin": round(z0, 4),
    }


def overlap(a: Manifold, b: Manifold) -> float:
    return max(0.0, (a ^ b).volume())


def _strip_width(cs: CrossSection, limit: float = 30.0) -> float:
    """Grobe Breite (2 x Inkreisradius) der größten Teilfläche."""
    if cs.is_empty() or cs.area() < 1e-6:
        return 0.0
    lo, hi = 0.0, limit
    for _ in range(12):
        mid = (lo + hi) / 2
        if cs.offset(-mid / 2, JoinType.Round, 2.0, 8).area() > 1e-6:
            lo = mid
        else:
            hi = mid
    return hi


def layer_scan(parts, layer: float = 0.2, max_overhang_deg: float = 45.0,
               thin: float = 0.4, min_area: float = 0.02, check_thin: bool = True) -> dict:
    """
    parts: Liste (Manifold, filament_nr). Alle Teile gehören zu EINER Platte und
    stehen bereits in Druckposition (Z = 0 = Bett).
    """
    whole = geo.union([p for p, _ in parts])
    x0, y0, z0, x1, y1, z1 = whole.bounding_box()
    n = int(math.ceil((z1 - 1e-6) / layer))
    grow = layer * math.tan(math.radians(max_overhang_deg)) + 0.02
    prev = None
    layers = []
    unsupported = []      # (z, area, width, bbox)
    thin_hits = []        # (z, filament, area)
    by_fil = defaultdict(float)
    for i in range(n):
        z = (i + 0.5) * layer
        used = set()
        for m, f in parts:
            b = m.bounding_box()
            if z < b[2] - 1e-9 or z > b[5] + 1e-9:
                continue
            cs = m.slice(z)
            a = cs.area()
            if a > min_area:
                used.add(f)
                by_fil[f] += a * layer
                if check_thin:
                    ta = geo.thin_area(cs, thin)
                    if ta > 0.4:
                        thin_hits.append((round(z, 2), f, round(ta, 3)))
        layers.append(used)
        cur = whole.slice(z)
        if prev is not None and not cur.is_empty():
            u = cur - prev.offset(grow, JoinType.Round, 2.0, 8)
            ua = u.area()
            if ua > 0.05:
                for piece in u.decompose():
                    pa = piece.area()
                    if pa < 0.05:
                        continue
                    w = _strip_width(piece)
                    if w > 0.35:
                        bx = piece.bounds()
                        unsupported.append((round(z, 2), round(pa, 2), round(w, 2),
                                            tuple(round(v, 1) for v in bx)))
        prev = cur
    return {"layers": layers, "unsupported": unsupported, "thin": thin_hits,
            "height": z1, "n_layers": n, "volume_by_filament_mm3": dict(by_fil)}


def swap_estimate(layers, flush=None, n_fil=None, start=None) -> dict:
    """
    Simuliert die Filamentreihenfolge: innerhalb einer Schicht wird mit dem
    gerade geladenen Filament begonnen (falls es vorkommt) und möglichst mit
    einem Filament aufgehört, das auch in der nächsten Schicht gebraucht wird.
    """
    cur = start
    swaps = 0
    purge = 0.0
    pairs = defaultdict(int)
    per_layer_max = 0
    per_layer = []
    for li, used in enumerate(layers):
        per_layer.append(0)
        if not used:
            continue
        nxt = set()
        for u in layers[li + 1:]:
            if u:
                nxt = u
                break
        order = []
        rest = set(used)
        if cur in rest:
            order.append(cur)
            rest.discard(cur)
        last_pref = [f for f in rest if f in nxt]
        mid = sorted(f for f in rest if f not in last_pref[:1])
        tail = last_pref[:1]
        # falls das aktuelle Filament das einzige "Zukunfts-Filament" ist, bleibt es vorne
        order += mid + tail
        per_layer_max = max(per_layer_max, len(order))
        for f in order:
            if cur is None:
                cur = f
                continue
            if f != cur:
                swaps += 1
                per_layer[-1] += 1
                pairs[(cur, f)] += 1
                if flush is not None and n_fil:
                    purge += flush[(cur - 1) * n_fil + (f - 1)]
                cur = f
    last = max([i for i, n in enumerate(per_layer) if n], default=-1)
    return {"swaps": swaps, "purge_mm3": purge, "pairs": dict(pairs), "max_colors_in_layer": per_layer_max,
            "per_layer": per_layer, "last_swap_layer": last}


def tower_estimate(per_layer, layer: float = 0.2, density: float = 1.26) -> dict:
    """
    Richtwert für den Reinigungsturm ("Prime tower") von Bambu Studio 2.x am P1S
    (0,4-mm-Düse, Rippenwand, Standardwerte: Breite 35 mm, 45 mm³ je Wechsel,
    Linienbreite 0,5 mm, Füllabstand 150 %, Stützlinien alle 10 mm, max. 90 mm/s).
    Nachgebildet aus src/libslic3r/GCode/WipeTower.cpp (plan_tower_new, set_toolchange,
    finish_block) und Print::_make_wipe_tower: Der Turm wird von der ersten Schicht bis
    zur LETZTEN Schicht mit einem Filamentwechsel gedruckt – in jeder Schicht dazwischen
    entsteht eine "leere" Turmschicht (Wand + Stützgitter).
    per_layer: Anzahl Wechsel je Schicht (aus swap_estimate).
    """
    last = max([i for i, n in enumerate(per_layer) if n], default=-1)
    if last < 0:
        return {"height": 0.0, "layers": 0, "g": 0.0, "s": 0.0, "width": 0.0, "depth": 0.0}
    k = max(per_layer)
    lw = 0.5
    area = layer * (lw - layer * (1.0 - math.pi / 4.0))          # Querschnitt einer Bahn
    wipe_len = 45.0 / area                                       # Bahnlänge je Wechsel
    d0 = k * math.ceil(wipe_len / (35.0 - 2 * lw)) * lw * 1.5 + lw
    W = math.ceil(math.sqrt(d0 * 35.0 * 1.5) / lw) * lw
    D = k * math.ceil(wipe_len / (W - 2 * lw)) * lw * 1.5 + lw
    wall = 2 * (W + D) + 12.0                                     # Außenwand inkl. Rippenspitzen
    inner = 2 * ((W - 2 * lw) + (D - 2 * lw))
    grid = (1 + int((W - 6 * lw) / 10.0)) * (D - 3 * lw)
    sparse = wall + inner + grid
    total_len, secs = 0.0, 0.0
    for i in range(last + 1):
        n = per_layer[i]
        if i == 0:
            ln = (W + 6.0) * (D + 6.0) / lw                       # erste Schicht: voll + Rand
        elif n:
            ln = wall + n * wipe_len + (k - n) / k * (inner + grid)
        else:
            ln = sparse
        total_len += ln
        secs += ln / 85.0 + 1.5                                   # Fahrt zum Turm und zurück
    return {"height": round((last + 1) * layer, 1), "layers": last + 1, "width": W, "depth": round(D, 1),
            "g": round(total_len * area * density / 1000.0, 1), "s": round(secs)}


def fits_plate(objs, bed: float = 256.0, exclude=(18.0, 28.0), tower=(188.0, 203.0), min_gap: float = 2.0) -> list:
    """objs: Liste (name, (x0,y0,x1,y1), Manifold) in Plattenkoordinaten. Liefert Verstöße."""
    issues = []
    for name, (x0, y0, x1, y1), _ in objs:
        if x0 < 0.5 or y0 < 0.5 or x1 > bed - 0.5 or y1 > bed - 0.5:
            issues.append(f"{name}: ragt über die Platte ({x0:.1f},{y0:.1f})-({x1:.1f},{y1:.1f})")
        if x0 < exclude[0] and y0 < exclude[1]:
            issues.append(f"{name}: liegt in der gesperrten Ecke vorne links")
        if x1 > tower[0] and y1 > tower[1]:
            issues.append(f"{name}: kollidiert mit der Zone des Reinigungsturms")
    for i in range(len(objs)):
        for j in range(i + 1, len(objs)):
            a, b = objs[i][1], objs[j][1]
            if a[0] < b[2] + min_gap and b[0] < a[2] + min_gap and a[1] < b[3] + min_gap and b[1] < a[3] + min_gap:
                # Hüllquader nah beieinander -> echten Abstand der Körper messen
                g = objs[i][2].min_gap(objs[j][2], min_gap + 1.0)
                if g < min_gap:
                    issues.append(f"{objs[i][0]} und {objs[j][0]}: Abstand {g:.2f} mm < {min_gap} mm")
    return issues
