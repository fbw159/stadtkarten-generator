# Dichte Teststadt: 3 x 3 km, Straßenraster alle 80 m, Blöcke voller Reihenhäuser (~25.000 Gebäude)
import json, math, random, sys
LAT0, LON0 = 54.0887, 12.1405
R = 6371008.8
KX = math.pi / 180 * R * math.cos(math.radians(LAT0)); KY = math.pi / 180 * R
random.seed(3)
els = []; wid = [1]
def ll(x, y): return {"lat": round(LAT0 + y / KY, 7), "lon": round(LON0 + x / KX, 7)}
def way(pts, tags):
    wid[0] += 1
    els.append({"type": "way", "id": wid[0], "nodes": list(range(len(pts))), "geometry": [ll(*p) for p in pts], "tags": tags})
H = 1500
for k in range(-H // 80, H // 80 + 1):
    v = k * 80
    pts = [(-H, v + 3 * math.sin(i)) for i in range(1)] + [(-H + i * 60, v + 2 * math.sin(i / 2)) for i in range(1, 51)]
    way(pts, {"highway": random.choice(["residential", "residential", "tertiary", "service"])})
    way([(v + 2 * math.sin(i / 2), -H + i * 60) for i in range(0, 51)], {"highway": random.choice(["residential", "residential", "secondary", "footway"])})
n = 0
for bx in range(-H // 80, H // 80):
    for by in range(-H // 80, H // 80):
        x0, y0 = bx * 80 + 9, by * 80 + 9
        for side in (0, 1):
            for i in range(6):
                w = 10
                cx = x0 + 5 + i * 10.3; cy = y0 + (5 if side == 0 else 57)
                a = random.uniform(-0.03, 0.03)
                pts = [(cx + dx * math.cos(a) - dy * math.sin(a), cy + dx * math.sin(a) + dy * math.cos(a)) for dx, dy in ((-5, -5), (5, -5), (5, 5), (-5, 5))]
                pts.append(pts[0])
                t = {"building": "yes"}
                if random.random() < 0.5: t["building:levels"] = str(random.randint(2, 6))
                way(pts, t); n += 1
        # Hinterhofgebäude
        for i in range(3):
            cx, cy = x0 + 12 + i * 20, y0 + 31
            pts = [(cx - 4, cy - 4), (cx + 4, cy - 4), (cx + 4, cy + 4), (cx - 4, cy + 4), (cx - 4, cy - 4)]
            way(pts, {"building": "garage"}); n += 1
        if random.random() < 0.08:
            pts = [(x0, y0 + 15), (x0 + 60, y0 + 15), (x0 + 60, y0 + 45), (x0, y0 + 45), (x0, y0 + 15)]
            way(pts, {"leisure": "park"})
json.dump({"elements": els, "osm3s": {"timestamp_osm_base": "dense"}}, open(sys.argv[1], "w"))
print(n, "Gebäude", len(els), "Elemente")
