# -*- coding: utf-8 -*-
"""
geo.py – kleine Konstruktions-Hilfsbibliothek auf Basis von manifold3d.

Alle Maße in Millimetern. Jede Funktion liefert garantiert geschlossene
(wasserdichte) Körper, weil manifold3d intern nur mit gültigen 2-Mannigfaltig-
keiten rechnet. Konvention: Z zeigt nach oben, Z = 0 ist das Druckbett.
"""
from __future__ import annotations

import math
import os
import struct
from typing import Iterable, Sequence

import numpy as np
import manifold3d as m3d
from manifold3d import CrossSection, JoinType, Manifold, Mesh, OpType

SEG = 128          # Segmente für volle Kreise (Standard)
LAYER = 0.2        # Schichthöhe, auf die die Modelle ausgelegt sind
LINE = 0.42        # Linienbreite 0,4-mm-Düse (Bambu-Standardprofil)

FONT_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "fonts")
FONT_BOLD = os.path.join(FONT_DIR, "FiraSans-Bold.ttf")
FONT_XBOLD = os.path.join(FONT_DIR, "FiraSans-ExtraBold.ttf")
FONT_BLACK = os.path.join(FONT_DIR, "ArchivoBlack-Regular.ttf")
FONT_SCRIPT = os.path.join(FONT_DIR, "Pacifico-Regular.ttf")      # Schreibschrift (SIL OFL)


# --------------------------------------------------------------------------
# 2D
# --------------------------------------------------------------------------
def circle(r: float, seg: int = SEG) -> CrossSection:
    return CrossSection.circle(r, seg)


def rect(w: float, h: float, center: bool = True) -> CrossSection:
    return CrossSection.square((w, h), center)


def rrect(w: float, h: float, r: float, seg: int = SEG) -> CrossSection:
    """Rechteck w x h (zentriert) mit Eckenradius r."""
    r = min(r, w / 2 - 1e-6, h / 2 - 1e-6)
    if r <= 1e-6:
        return rect(w, h)
    core = CrossSection.square((w - 2 * r, h - 2 * r), True)
    return core.offset(r, JoinType.Round, 2.0, seg)


def poly(points: Sequence[Sequence[float]]) -> CrossSection:
    """Einfaches Polygon (Umlaufsinn egal)."""
    p = np.asarray(points, dtype=np.float64)
    area2 = np.sum(p[:, 0] * np.roll(p[:, 1], -1) - np.roll(p[:, 0], -1) * p[:, 1])
    if area2 < 0:
        p = p[::-1]
    return CrossSection([p])


def ngon(n: int, r: float, rot_deg: float = 0.0) -> CrossSection:
    a = np.radians(rot_deg) + np.arange(n) * 2 * np.pi / n
    return poly(np.c_[r * np.cos(a), r * np.sin(a)])


def star(n: int, r_out: float, r_in: float, rot_deg: float = 90.0) -> CrossSection:
    a = np.radians(rot_deg) + np.arange(2 * n) * np.pi / n
    r = np.where(np.arange(2 * n) % 2 == 0, r_out, r_in)
    return poly(np.c_[r * np.cos(a), r * np.sin(a)])


def ring(r_out: float, r_in: float, seg: int = SEG) -> CrossSection:
    return circle(r_out, seg) - circle(r_in, seg)


def sector(r: float, a0: float, a1: float, seg: int = SEG) -> CrossSection:
    """Kreissektor von Winkel a0 bis a1 (Grad)."""
    n = max(2, int(abs(a1 - a0) / 360 * seg) + 1)
    a = np.radians(np.linspace(a0, a1, n))
    pts = np.vstack([[0, 0], np.c_[r * np.cos(a), r * np.sin(a)]])
    return poly(pts)


def stroke(points: Sequence[Sequence[float]], width: float, closed: bool = False,
           seg: int = 32) -> CrossSection:
    """Linienzug mit runder Feder der Breite `width` nachzeichnen."""
    p = np.asarray(points, dtype=np.float64)
    out = CrossSection()
    n = len(p)
    rng = range(n if closed else n - 1)
    parts = []
    for i in rng:
        a, b = p[i], p[(i + 1) % n]
        d = b - a
        L = float(np.hypot(*d))
        if L < 1e-9:
            continue
        nrm = np.array([-d[1], d[0]]) / L * (width / 2)
        parts.append(poly([a + nrm, a - nrm, b - nrm, b + nrm]))
    for q in p:
        parts.append(circle(width / 2, seg).translate((float(q[0]), float(q[1]))))
    if parts:
        out = CrossSection.batch_boolean(parts, OpType.Add)
    return out


def union2(items: Iterable[CrossSection]) -> CrossSection:
    items = [i for i in items if not i.is_empty()]
    if not items:
        return CrossSection()
    return CrossSection.batch_boolean(items, OpType.Add)


def opened(cs: CrossSection, w: float) -> CrossSection:
    """Morphologisches Öffnen: entfernt alles, was schmaler als w ist."""
    return cs.offset(-w / 2, JoinType.Round, 2.0, 16).offset(w / 2, JoinType.Round, 2.0, 16)


def clean2(cs: CrossSection, min_area: float = 0.08) -> CrossSection:
    """Entartete Splitterflächen (Rechenreste boolescher Operationen) entfernen."""
    if cs.is_empty():
        return cs
    keep = [c for c in cs.decompose() if c.area() >= min_area]
    if not keep:
        return CrossSection()
    return keep[0] if len(keep) == 1 else CrossSection.batch_boolean(keep, OpType.Add)


def clean3(m: Manifold, min_vol: float = 0.02) -> Manifold:
    """Splitterkörper (Volumen ~ 0) entfernen."""
    if m.is_empty():
        return m
    comps = m.decompose()
    if len(comps) <= 1:
        return m
    keep = [c for c in comps if c.volume() >= min_vol]
    if not keep:
        return Manifold()
    return keep[0] if len(keep) == 1 else Manifold.batch_boolean(keep, OpType.Add)


def closed(cs: CrossSection, w: float) -> CrossSection:
    """Morphologisches Schließen: füllt Spalten/Kerben, die schmaler als w sind."""
    return cs.offset(w / 2, JoinType.Round, 2.0, 16).offset(-w / 2, JoinType.Round, 2.0, 16)


def printable(cs: CrossSection, w: float = 0.5) -> CrossSection:
    """
    Motiv druckgerecht glätten: Spitzen und Stege < w verschwinden, Kerben und
    Spalten < w werden gefüllt. So entstehen in KEINER der beiden Farben Details,
    die schmaler als eine Druckbahn sind.
    """
    return clean2(closed(opened(cs, w), w))


def thin_area(cs: CrossSection, w: float) -> float:
    """Fläche der Bereiche, die schmaler als w sind (druckkritisch)."""
    return max(0.0, (cs - opened(cs, w * 0.98)).area())


def text(txt: str, cap: float, font: str = FONT_XBOLD, spacing: float = 0.0,
         halign: str = "center", valign: str = "center") -> CrossSection:
    """
    Text als 2D-Kontur. `cap` = Versalhöhe (Höhe eines 'H') in mm.
    halign: left|center|right, valign: base|center|top (bezogen auf Versalhöhe).
    """
    from matplotlib.font_manager import FontProperties
    from matplotlib.textpath import TextPath

    fp = FontProperties(fname=font)
    S = 2000.0
    ref = TextPath((0, 0), "H", size=S, prop=fp)
    cap_units = ref.get_extents().height
    k = cap / cap_units

    def glyph_run(s: str):
        tp = TextPath((0, 0), s, size=S, prop=fp)
        polys = [np.asarray(q)[:-1] for q in tp.to_polygons(closed_only=True) if len(q) > 3]
        return polys, tp

    if spacing == 0.0 and txt.strip() == txt and "  " not in txt:
        polys, tp = glyph_run(txt)
        cs = CrossSection.non_zero(polys) if polys else CrossSection()
    else:
        # Zeichenweise setzen (erlaubt zusätzlichen Buchstabenabstand)
        from fontTools.ttLib import TTFont
        tt = TTFont(font, lazy=True)
        cmap, hmtx = tt.getBestCmap(), tt["hmtx"]
        adv_h = hmtx[cmap[ord("H")]][0]
        unit = (TextPath((0, 0), "HH", size=S, prop=fp).get_extents().x1 - ref.get_extents().x1) / adv_h
        parts, x = [], 0.0
        for ch in txt:
            gname = cmap.get(ord(ch))
            adv = hmtx[gname][0] * unit if gname else S * 0.3
            if not ch.isspace() and gname:
                polys, _ = glyph_run(ch)
                if polys:
                    parts.append(CrossSection.non_zero(polys).translate((x, 0)))
            x += adv + spacing / k
        cs = union2(parts)
    cs = cs.scale((k, k))
    if cs.is_empty():
        return cs
    x0, y0, x1, y1 = cs.bounds()
    dx = {"left": -x0, "center": -(x0 + x1) / 2, "right": -x1}[halign]
    dy = {"base": 0.0, "center": -cap / 2, "top": -cap}[valign]
    return cs.translate((dx, dy))


# --------------------------------------------------------------------------
# 3D
# --------------------------------------------------------------------------
def extrude(cs: CrossSection, h: float, z0: float = 0.0, twist: float = 0.0,
            scale: float | tuple = 1.0, div: int = 0) -> Manifold:
    if isinstance(scale, (int, float)):
        scale = (float(scale), float(scale))
    m = Manifold.extrude(cs, h, div, twist, scale)
    return m.translate((0, 0, z0)) if z0 else m


def cyl(h: float, r: float, r2: float | None = None, seg: int = SEG, z0: float = 0.0) -> Manifold:
    m = Manifold.cylinder(h, r, r if r2 is None else r2, seg, False)
    return m.translate((0, 0, z0)) if z0 else m


def box(x: float, y: float, z: float, z0: float = 0.0) -> Manifold:
    """Quader, in X/Y zentriert, von z0 bis z0+z."""
    return Manifold.cube((x, y, z), False).translate((-x / 2, -y / 2, z0))


def sphere(r: float, seg: int = SEG) -> Manifold:
    return Manifold.sphere(r, seg)


def revolve(profile_rz: Sequence[Sequence[float]], seg: int = SEG) -> Manifold:
    """Rotationskörper aus einem geschlossenen Profil in (r, z)."""
    return Manifold.revolve(poly(profile_rz), seg, 360.0)


def union(items: Iterable[Manifold]) -> Manifold:
    items = [i for i in items if not i.is_empty()]
    if not items:
        return Manifold()
    if len(items) == 1:
        return items[0]
    return Manifold.batch_boolean(items, OpType.Add)


def stack_extrude(cs: CrossSection, h: float, z0: float = 0.0,
                  bottom: float = 0.0, top: float = 0.0, top_round: float = 0.0,
                  dz: float = LAYER, seg: int = 48) -> Manifold:
    """
    Prisma mit 45°-Fase unten (`bottom`) und oben (`top`) bzw. Verrundung oben
    (`top_round`). Die Schrägen werden als Stufen in Schichthöhe (dz = 0,2 mm)
    aufgebaut; jede Stufe trägt den Versatz der Schichtmitte. Das ist bei jedem
    Umriss robust und druckt bei 0,2 mm Schichthöhe exakt wie eine echte 45°-Fase
    (die Schnittebene des Slicers liegt immer mitten in einer Stufe).
    Fasenmaße deshalb als Vielfache von 0,2 mm wählen.
    """
    parts = []
    z = 0.0
    nb = int(round(bottom / dz)) if bottom > 0 else 0
    for i in range(nb):
        off = -(bottom - (i + 0.5) * dz)
        parts.append(extrude(cs.offset(off, JoinType.Round, 2.0, seg), dz, z0 + z))
        z += dz
    t = top_round if top_round > 0 else top
    nt = int(round(t / dz)) if t > 0 else 0
    mid = h - z - nt * dz
    if mid > 1e-9:
        parts.append(extrude(cs, mid, z0 + z))
        z += mid
    for i in range(nt):
        u = (i + 0.5) * dz
        if top_round > 0:
            off = -(top_round - math.sqrt(max(0.0, top_round ** 2 - u ** 2)))
        else:
            off = -u
        parts.append(extrude(cs.offset(off, JoinType.Round, 2.0, seg), dz, z0 + z))
        z += dz
    return union(parts)


def thread(r_minor: float, depth: float, pitch: float, starts: int, height: float,
           flat: float | None = None, seg: int = 360, z0: float = 0.0) -> Manifold:
    """
    Gewindekörper (Rechtsgewinde) durch Verdrehen eines gelappten Querschnitts.
    Profil je Steigung `pitch`: Grund – 45°-Flanke – Kopf – 45°-Flanke, d. h. die
    Flankenbreite entspricht der Gewindetiefe (stützenfrei druckbar).
    r_minor = Kernradius, r_minor + depth = Außenradius.
    """
    flank = depth
    if flat is None:
        flat = (pitch - 2 * flank) / 2
    assert flat >= 0 and abs(2 * flat + 2 * flank - pitch) < 1e-6, "Profil passt nicht zur Steigung"
    lead = pitch * starts
    th = np.linspace(0, 2 * np.pi, seg, endpoint=False)
    u = (th * starts / (2 * np.pi)) % 1.0 * pitch          # Position innerhalb einer Steigung
    f = np.where(u < flat, 0.0,
        np.where(u < flat + flank, (u - flat) / flank,
        np.where(u < 2 * flat + flank, 1.0, (pitch - u) / flank)))
    r = r_minor + depth * f
    cs = poly(np.c_[r * np.cos(th), r * np.sin(th)])
    div = max(8, int(math.ceil(height / 0.25)))
    m = Manifold.extrude(cs, height, div, 360.0 * height / lead, (1.0, 1.0))
    return m.translate((0, 0, z0)) if z0 else m


def place(m: Manifold, x: float = 0, y: float = 0, z: float = 0,
          rx: float = 0, ry: float = 0, rz: float = 0) -> Manifold:
    if rx or ry or rz:
        m = m.rotate((rx, ry, rz))
    if x or y or z:
        m = m.translate((x, y, z))
    return m


def on_bed(m: Manifold) -> Manifold:
    """Körper so verschieben, dass er auf Z = 0 steht und in X/Y zentriert ist."""
    x0, y0, z0, x1, y1, z1 = m.bounding_box()
    return m.translate((-(x0 + x1) / 2, -(y0 + y1) / 2, -z0))


def drop(m: Manifold) -> Manifold:
    """Nur auf Z = 0 absenken (X/Y bleiben)."""
    return m.translate((0, 0, -m.bounding_box()[2]))


def inlay(base: Manifold, motif: CrossSection, depth: float, z_top: float,
          from_top: bool = True) -> tuple[Manifold, Manifold]:
    """
    Schneidet `motif` als `depth` tiefe Intarsie in `base`.
    from_top=True : Intarsie liegt unter der Fläche z_top (Sichtseite oben).
    from_top=False: Intarsie liegt über der Fläche z_top (Sichtseite auf dem Bett).
    Rückgabe: (Grundkörper mit Tasche, Intarsien-Körper) – exakt komplementär.
    """
    z0 = z_top - depth if from_top else z_top
    motif = clean2(motif)
    if motif.is_empty():
        return base, Manifold()
    tool = extrude(motif, depth, z0)
    piece = clean3(tool ^ base)   # nur dort, wo wirklich Material ist
    return clean3(base - piece), piece


def mesh_arrays(m: Manifold) -> tuple[np.ndarray, np.ndarray]:
    me = m.to_mesh()
    V = np.asarray(me.vert_properties, dtype=np.float64)[:, :3]
    F = np.asarray(me.tri_verts, dtype=np.int64)
    return V, F


def from_arrays(V: np.ndarray, F: np.ndarray) -> Manifold:
    return Manifold(Mesh(np.ascontiguousarray(V, dtype=np.float32),
                         np.ascontiguousarray(F, dtype=np.uint32)))


def grid_surface_solid(X: np.ndarray, Y: np.ndarray, Z: np.ndarray, closed_u: bool = True) -> Manifold:
    """
    Geschlossener Körper aus einem Punktgitter P[i, j] (i = Höhe/Ring, j = Umfang).
    Die Ringe werden in j geschlossen; unten und oben wird mit einem Fächer
    gedeckelt (setzt sternförmige Ringe voraus).
    """
    n_i, n_j = X.shape
    V = np.c_[X.ravel(), Y.ravel(), Z.ravel()]
    idx = np.arange(n_i * n_j).reshape(n_i, n_j)
    F = []
    for i in range(n_i - 1):
        a = idx[i]
        b = idx[i + 1]
        a2 = np.roll(a, -1)
        b2 = np.roll(b, -1)
        F.append(np.c_[a, a2, b2])
        F.append(np.c_[a, b2, b])
    F = np.vstack(F)
    cb = len(V)
    ct = len(V) + 1
    V = np.vstack([V, [X[0].mean(), Y[0].mean(), Z[0].mean()], [X[-1].mean(), Y[-1].mean(), Z[-1].mean()]])
    a = idx[0]
    F = np.vstack([F, np.c_[np.roll(a, -1), a, np.full(n_j, cb)]])
    b = idx[-1]
    F = np.vstack([F, np.c_[b, np.roll(b, -1), np.full(n_j, ct)]])
    m = from_arrays(V, F)
    if m.volume() < 0:
        m = from_arrays(V, F[:, ::-1])
    return m


# --------------------------------------------------------------------------
# Export
# --------------------------------------------------------------------------
def write_stl(path: str, m: Manifold) -> None:
    V, F = mesh_arrays(m)
    tri = V[F].astype(np.float32)
    n = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
    ln = np.linalg.norm(n, axis=1, keepdims=True)
    n = np.divide(n, ln, out=np.zeros_like(n), where=ln > 0).astype(np.float32)
    rec = np.zeros(len(tri), dtype=[("n", "<f4", 3), ("v", "<f4", (3, 3)), ("a", "<u2")])
    rec["n"] = n
    rec["v"] = tri
    with open(path, "wb") as f:
        f.write(b"Binary STL - 3D-Druckservice Rostock".ljust(80, b" "))
        f.write(struct.pack("<I", len(tri)))
        f.write(rec.tobytes())


# ---------------------------------------------------------------------------
# Ergänzungen für die Modelle 11–20
def fit(cs: CrossSection, max_w: float, max_h: float | None = None, grow: bool = False) -> CrossSection:
    """Kontur proportional in max_w x max_h einpassen (ohne `grow` nur verkleinern) und auf 0/0 zentrieren."""
    x0, y0, x1, y1 = cs.bounds()
    s = max_w / (x1 - x0)
    if max_h:
        s = min(s, max_h / (y1 - y0))
    if not grow:
        s = min(s, 1.0)
    cs = cs.scale((s, s))
    x0, y0, x1, y1 = cs.bounds()
    return cs.translate((-(x0 + x1) / 2, -(y0 + y1) / 2))


def split_z(m: Manifold, cuts: Sequence[float]) -> list:
    """Körper an den Höhen `cuts` in Scheiben teilen – für Farbwechsel an Schichtgrenzen."""
    x0, y0, z0, x1, y1, z1 = m.bounding_box()
    zs = [z0 - 1.0] + list(cuts) + [z1 + 1.0]
    out = []
    for a, b in zip(zs[:-1], zs[1:]):
        slab = box(x1 - x0 + 10, y1 - y0 + 10, b - a, z0=a).translate(((x0 + x1) / 2, (y0 + y1) / 2, 0))
        out.append(clean3(m ^ slab))
    return out


def wall_text_cutter(text_cs: CrossSection, y_face: float, depth: float = 0.6, steps: int = 3) -> Manifold:
    """
    Schneidkörper für vertieften Text in einer senkrechten Wand. Die Wandfläche liegt bei
    y = y_face und zeigt nach -y, das Material liegt bei y > y_face; der Text steht in x/z.
    Die Vertiefung wird nach innen stufenweise niedriger (0,2 mm je Stufe): Ihre Decke steigt
    also unter 45° nach außen an und druckt ohne Brücke, der Boden bleibt waagerecht.
    """
    parts = []
    for i in range(steps):
        d0, d1 = depth * i / steps, depth * (i + 1) / steps
        cs = text_cs if i == 0 else clean2(text_cs ^ text_cs.translate((0, -d0)))
        if cs.is_empty():
            continue
        a = -0.1 if i == 0 else d0
        M = np.array([[1.0, 0, 0, 0], [0, 0, 1.0, y_face + a], [0, 1.0, 0, 0]])
        parts.append(extrude(cs, d1 - a).transform(M))
    return union(parts)


def across_x(profile_yz: CrossSection, x0: float, x1: float) -> Manifold:
    """Profil in (y, z) über x0…x1 ziehen."""
    M = np.array([[0, 0, 1.0, x0], [1.0, 0, 0, 0], [0, 1.0, 0, 0]])      # (u, v, t) -> (t + x0, u, v)
    return extrude(profile_yz, x1 - x0).transform(M)


def across_y(profile_xz: CrossSection, y0: float, y1: float) -> Manifold:
    """Profil in (x, z) über y0…y1 ziehen."""
    M = np.array([[1.0, 0, 0, 0], [0, 0, 1.0, y0], [0, 1.0, 0, 0]])      # (u, v, t) -> (u, t + y0, v)
    return extrude(profile_xz, y1 - y0).transform(M)


# ---------------------------------------------------------------------------
# Ergänzungen für die Untersetzer-Sets
def glyphs(txt: str, cap: float, font: str = FONT_XBOLD):
    """Zeichen einzeln: Liste (Kontur mit linker Kante bei x = 0 und Grundlinie y = 0, Vorschub in mm)."""
    from fontTools.ttLib import TTFont
    from matplotlib.font_manager import FontProperties
    from matplotlib.textpath import TextPath
    fp = FontProperties(fname=font)
    S = 2000.0
    ref = TextPath((0, 0), "H", size=S, prop=fp)
    k = cap / ref.get_extents().height
    tt = TTFont(font, lazy=True)
    cmap, hmtx = tt.getBestCmap(), tt["hmtx"]
    unit = (TextPath((0, 0), "HH", size=S, prop=fp).get_extents().x1 - ref.get_extents().x1) / hmtx[cmap[ord("H")]][0]
    out = []
    for ch in txt:
        g = cmap.get(ord(ch))
        adv = (hmtx[g][0] * unit if g else S * 0.3) * k
        cs = CrossSection()
        if g and not ch.isspace():
            polys = [np.asarray(q)[:-1] for q in TextPath((0, 0), ch, size=S, prop=fp).to_polygons(closed_only=True) if len(q) > 3]
            if polys:
                cs = CrossSection.non_zero(polys).scale((k, k))
        out.append((cs, adv))
    return out


def arc_text(txt: str, cap: float, r: float, mitte: float = 90.0, font: str = FONT_XBOLD,
             spacing: float = 0.0, innen: bool = False) -> CrossSection:
    """
    Text auf einem Kreisbogen um 0/0. r = Radius der Grundlinie, mitte = Winkel der Textmitte in Grad.
    innen=False: Füße zur Mitte – so liest man einen Bogen oben (Text läuft im Uhrzeigersinn).
    innen=True : Köpfe zur Mitte – so liest man einen Bogen unten (Text läuft gegen den Uhrzeigersinn).
    """
    gl = glyphs(txt, cap, font)
    total = sum(a for _, a in gl) + spacing * (len(gl) - 1)
    rm = r + cap / 2 if not innen else r - cap / 2
    parts, s = [], -total / 2
    for cs, adv in gl:
        mid = s + adv / 2
        if not cs.is_empty():
            if not innen:
                th = mitte - math.degrees(mid / rm)
                parts.append(cs.translate((-adv / 2, r)).rotate(th - 90.0))
            else:
                th = mitte + math.degrees(mid / rm)
                parts.append(cs.translate((-adv / 2, -r)).rotate(th + 90.0))
        s += adv + spacing
    return union2(parts)


def arc(r: float, a0: float, a1: float, width: float, n: int | None = None) -> CrossSection:
    """Kreisbogen (Grad, Mittelpunkt 0/0) als Linie der Breite `width`."""
    n = n or max(6, int(abs(a1 - a0) / 3) + 2)
    a = np.radians(np.linspace(a0, a1, n))
    return stroke(np.c_[r * np.cos(a), r * np.sin(a)], width)


def dashed(p0, p1, width: float, muster=(4.0, 2.0)) -> CrossSection:
    """Gerade Strichlinie von p0 nach p1; muster = (Strich, Lücke, Strich, Lücke, …) in mm."""
    p0, p1 = np.asarray(p0, float), np.asarray(p1, float)
    L = float(np.hypot(*(p1 - p0)))
    d = (p1 - p0) / L
    parts, s, i = [], 0.0, 0
    while s < L - 1e-6:
        seg = muster[i % len(muster)]
        if i % 2 == 0:
            e = min(L, s + seg)
            if e - s > width * 0.5:
                parts.append(stroke([p0 + d * s, p0 + d * e], width))
        s += seg
        i += 1
    return union2(parts)


def arrow(p0, p1, width: float, kopf: float = 3.4, beide: bool = False) -> CrossSection:
    """Maßpfeil von p0 nach p1 mit gefüllter Spitze bei p1 (und bei p0, wenn beide=True)."""
    p0, p1 = np.asarray(p0, float), np.asarray(p1, float)
    d = (p1 - p0) / float(np.hypot(*(p1 - p0)))
    nrm = np.array([-d[1], d[0]])

    def spitze(tip, direction):
        b = tip - direction * kopf
        return poly([tip, b + nrm * kopf * 0.36, b - nrm * kopf * 0.36])
    parts = [stroke([p0 + (d * kopf * 0.7 if beide else 0), p1 - d * kopf * 0.7], width), spitze(p1, d)]
    if beide:
        parts.append(spitze(p0, -d))
    return union2(parts)


def raster(cs: CrossSection, colors=None, px: float = 8.0, size=None, bg=(255, 255, 255)):
    """Hilfsbild: Kontur als Maske (PIL 'L') rastern. size = (x0, y0, x1, y1) in mm."""
    from PIL import Image, ImageDraw
    x0, y0, x1, y1 = size if size else cs.bounds()
    W, H = int(round((x1 - x0) * px)), int(round((y1 - y0) * px))
    img = Image.new("L", (W, H), 0)
    d = ImageDraw.Draw(img)

    def area(p):
        return 0.5 * float(np.sum(p[:, 0] * np.roll(p[:, 1], -1) - np.roll(p[:, 0], -1) * p[:, 1]))
    for p in sorted(cs.to_polygons(), key=lambda q: -abs(area(q))):
        d.polygon([((x - x0) * px, (y1 - y) * px) for x, y in p], fill=255 if area(p) > 0 else 0)
    return img
