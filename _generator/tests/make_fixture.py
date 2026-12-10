# Erzeugt eine künstliche Stadt im Overpass-JSON-Format ("out geom") als Testdaten.
# Enthält alle Sonderfälle: Küstenlinie mit Mündung (aus mehreren Wegen), Insel,
# Fluss als Multipolygon aus geteilten Wegen, See, Kanal, Bach, Brücken, Tunnel,
# Reihenhäuser, Innenhof, Kirche mit Gebäudeteilen, Winzschuppen, Schmetterlings-
# Polygon, offener Gebäudeweg, Bahn, Straßenbahn, Park mit Teich, Wald mit Lichtung,
# Friedhof, Sportplatz, Molen und eine unvollständige Relation.
import json, math, random, sys

LAT0, LON0 = 54.0887, 12.1405
R = 6371008.8
KX = math.pi / 180 * R * math.cos(math.radians(LAT0))
KY = math.pi / 180 * R
random.seed(7)

elements = []
nid = [1000]
wid = [5000]
rid = [90000]


def ll(x, y):
    return {"lat": round(LAT0 + y / KY, 7), "lon": round(LON0 + x / KX, 7)}


def node_ids(n):
    ids = list(range(nid[0], nid[0] + n))
    nid[0] += n
    return ids


def way(pts, tags, closed=False, ids=None):
    if closed and (pts[0] != pts[-1]):
        pts = pts + [pts[0]]
    if ids is None:
        ids = node_ids(len(pts))
        if closed:
            ids[-1] = ids[0]
    wid[0] += 1
    el = {"type": "way", "id": wid[0], "nodes": ids, "geometry": [ll(*p) for p in pts], "tags": tags}
    elements.append(el)
    return el


def relation(members, tags):
    rid[0] += 1
    el = {"type": "relation", "id": rid[0], "members": members, "tags": dict(tags, type="multipolygon")}
    elements.append(el)
    return el


def member(pts, role):
    wid[0] += 1
    return {"type": "way", "ref": wid[0], "role": role, "geometry": [ll(*p) for p in pts]}


def circle(cx, cy, r, n=24, ccw=True):
    pts = [(cx + r * math.cos(2 * math.pi * i / n), cy + r * math.sin(2 * math.pi * i / n)) for i in range(n)]
    return pts if ccw else pts[::-1]


def rect(cx, cy, w, h, a=0.0):
    c, s = math.cos(a), math.sin(a)
    out = []
    for dx, dy in ((-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, h / 2), (-w / 2, h / 2)):
        out.append((cx + dx * c - dy * s, cy + dx * s + dy * c))
    return out


# ---------------- Küste: Meer im Norden, Mündung bei x = 0 ----------------
# Richtung: Wasser rechts. Ostküste von Ost nach West, dann in die Mündung nach Süden
# (Ostufer), am Kopf nach Westen, am Westufer nach Norden, weiter nach Westen.
east = [(3200 - i * 100, 520 + 25 * math.sin(i / 3)) for i in range(0, 31)]  # bis x=200
east_bank = [(180 + 8 * math.sin(i), 500 - i * 50) for i in range(1, 15)]  # bis y=-200
head = [(100, -230), (20, -235)]
west_bank = [(-60 + 8 * math.sin(i), -200 + i * 50) for i in range(0, 15)]  # bis y=500
west = [(-80 - i * 100, 520 + 25 * math.cos(i / 3)) for i in range(0, 33)]  # bis x=-3280
coast = east + east_bank + head + west_bank + west
ids = node_ids(len(coast))
# auf vier Wege verteilen (gemeinsame Endknoten), einer in umgekehrter Datei-Reihenfolge
cuts = [0, 25, 47, 70, len(coast) - 1]
ways = []
for a, b in zip(cuts[:-1], cuts[1:]):
    ways.append((coast[a:b + 1], ids[a:b + 1]))
for pts, i in [ways[2], ways[0], ways[3], ways[1]]:
    way(pts, {"natural": "coastline"}, ids=i)
# Insel (gegen den Uhrzeigersinn = Land links)
isl = circle(-420, 680, 60, 20, ccw=True)
iids = node_ids(len(isl))
way(isl + [isl[0]], {"natural": "coastline"}, ids=iids + [iids[0]])

# ---------------- Fluss südlich der Mündung (Multipolygon aus geteilten Wegen) ----------------
riv_e = [(110 + 10 * math.sin(i / 2), -230 - i * 60) for i in range(0, 25)]
riv_w = [(30 + 10 * math.sin(i / 2), -230 - i * 60) for i in range(0, 25)]
ring = riv_e + riv_w[::-1] + [riv_e[0]]
half = len(ring) // 2
relation([member(ring[:half + 1], "outer"), member(ring[half:][::-1], "outer")],
         {"natural": "water", "water": "river", "name": "Testwarnow"})
way([(70, -230 - i * 60) for i in range(0, 25)], {"waterway": "river", "name": "Testwarnow"})
# See
way(circle(520, -520, 80, 28), {"natural": "water", "water": "lake"}, closed=True)
# Kanal und Bach, Graben (standardmäßig aus), Tunnel-Bach (aus)
way([(-1100, -320), (-700, -330), (-300, -310)], {"waterway": "canal"})
way([(700, -900), (650, -700), (560, -600)], {"waterway": "stream"})
way([(-900, -800), (-700, -820)], {"waterway": "ditch"})
way([(-300, -310), (-80, -300)], {"waterway": "canal", "tunnel": "culvert"})

# ---------------- Straßen ----------------
def road(pts, hw, **kw):
    return way(pts, dict({"highway": hw}, **kw))

for k in range(-9, 3):
    y = k * 120
    road([(-1200, y), (-80, y)], "residential")
    road([(200, y), (1200, y)], "residential")
for k in range(-10, 11):
    x = k * 120
    if -100 < x < 220:
        continue
    road([(x, -1150), (x, 420)], "residential")
road([(-1200, -600), (1200, -600)], "primary", name="Hauptstraße", bridge="no")
road([(-200, -600), (300, -600)], "primary", bridge="yes", layer="1")
road([(-1200, 100), (-60, 100), (20, 110), (190, 110), (1200, 100)], "secondary", bridge="yes")
road([(-1000, -1100), (1000, 300)], "tertiary")
road([(800 * math.cos(t / 40 * 2 * math.pi) - 300, 450 * math.sin(t / 40 * 2 * math.pi) - 500) for t in range(41)], "tertiary", junction="roundabout")
road([(-1200, -1180), (1200, -1180)], "motorway")
road([(-50, -400), (150, -400)], "primary", tunnel="yes", layer="-1")
road([(-500, -150), (-420, -150), (-420, -90)], "service")
road([(-500, -160), (-460, -170)], "service", service="parking_aisle")
road([(-700, -50), (-600, 0), (-500, -50)], "footway")
way(rect(-260, -60, 80, 60), {"highway": "pedestrian", "area": "yes"}, closed=True)
road([(-1200, 300), (1200, 300)], "construction")

# ---------------- Bahn ----------------
way([(-1200, -980), (1200, -760)], {"railway": "rail"})
way([(-1200, -985), (1200, -765)], {"railway": "rail", "service": "siding"})
way([(-1200, -240), (-80, -240)], {"railway": "tram"})
way([(-1200, -700), (1200, -650)], {"railway": "rail", "tunnel": "yes"})

# ---------------- Gebäude ----------------
cnt = 0
for bx in range(-9, 9):
    for by in range(-9, 2):
        x0, y0 = bx * 120 + 12, by * 120 + 12
        if -230 < x0 < 230 or random.random() < 0.15:
            continue
        # Reihenhäuser entlang des Blockrands, sich berührend
        for i in range(8):
            w = 12
            for side, (cx, cy) in enumerate([(x0 + 6 + i * 12, y0 + 6), (x0 + 6 + i * 12, y0 + 90)]):
                lv = random.choice([2, 3, 3, 4, 5])
                tags = {"building": random.choice(["yes", "residential", "apartments", "house"])}
                r = random.random()
                if r < 0.45:
                    tags["building:levels"] = str(lv)
                elif r < 0.6:
                    tags["height"] = f"{lv * 3.2:.1f} m"
                way(rect(cx, cy, w, 11), tags, closed=True)
                cnt += 1
cnt_courtyard = 0
for (cx, cy) in [(-660, -420), (780, -300)]:
    outer = rect(cx, cy, 60, 50)
    inner = rect(cx, cy, 30, 22)[::-1]
    relation([member(outer + [outer[0]], "outer"), member(inner + [inner[0]], "inner")], {"building": "apartments", "building:levels": "6"})
    cnt_courtyard += 1
# Kirche mit Gesamthöhe am Umriss und Teilen
church = rect(330, -180, 50, 22)
way(church, {"building": "church", "height": "62"}, closed=True)
way(rect(320, -180, 30, 20), {"building:part": "yes", "height": "18", "roof:shape": "gabled"}, closed=True)
way(rect(345, -180, 10, 10), {"building:part": "yes", "height": "62"}, closed=True)
# Winzschuppen
for i in range(30):
    way(rect(-1100 + i * 7, -1060, 2, 2), {"building": "shed"}, closed=True)
# Schmetterling (selbstschneidend) und offener Weg mit building-Tag
way([(600, -100), (640, -60), (640, -100), (600, -60), (600, -100)], {"building": "yes"})
way([(650, -150), (690, -150), (690, -120)], {"building": "yes"})
# Gebäude auf einer Mole in der Mündung, unterirdisches Gebäude (aus)
way(rect(60, 300, 14, 10), {"building": "yes", "building:levels": "2"}, closed=True)
way(rect(-800, -250, 30, 30), {"building": "yes", "location": "underground"}, closed=True)
# Fußgängerzone-Gebäude mit Höhenangaben in Fuß
way(rect(-160, -20, 18, 14), {"building": "retail", "height": "40 ft"}, closed=True)

# ---------------- Grün ----------------
park = rect(-360, 300, 220, 160)
way(park, {"leisure": "park", "name": "Testpark"}, closed=True)
way(circle(-360, 300, 25, 16), {"natural": "water"}, closed=True)
road([(-470, 260), (-250, 340)], "footway")
forest_outer = [(400, -1000), (1100, -1000), (1100, -700), (400, -700)]
forest_inner = circle(750, -850, 60, 16, ccw=False)
o1, o2 = forest_outer[:3], forest_outer[2:] + [forest_outer[0]]
relation([member(o1, "outer"), member(o2[::-1], "outer"), member(forest_inner + [forest_inner[0]], "inner")], {"landuse": "forest"})
way(rect(-850, -450, 140, 100), {"landuse": "cemetery"}, closed=True)
way(rect(900, 150, 100, 60), {"leisure": "pitch", "sport": "soccer"}, closed=True)
way(rect(-950, 200, 60, 40), {"leisure": "garden"}, closed=True)
# Unvollständige Relation (Lücke im Außenring)
relation([member([(1000, 380), (1100, 380), (1100, 440)], "outer"), member([(1050, 460), (1000, 380)], "outer")], {"landuse": "grass"})

# ---------------- Molen ----------------
way([(240, 520), (300, 700), (310, 760)], {"man_made": "pier"})
way([(-140, 520), (-220, 700)], {"man_made": "breakwater"})
way(rect(60, 300, 40, 30), {"man_made": "pier", "area": "yes"}, closed=True)

data = {"version": 0.6, "generator": "Testdaten 3D-Druckservice", "osm3s": {"timestamp_osm_base": "2026-12-10T00:00:00Z"}, "elements": elements}
out = sys.argv[1] if len(sys.argv) > 1 else "tests/fixtures/synth_rostock.json"
json.dump(data, open(out, "w"))
print(out, len(elements), "Elemente,", cnt, "Reihenhäuser")
