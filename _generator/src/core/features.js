// features.js – OSM-Merkmale einordnen (Gebäude, Straßen, Bahn, Wasser, Grün, Molen)
// und in Millimeter-Koordinaten der Karte umrechnen.

export const R_EARTH = 6371008.8;

/**
 * Lokale Projektion um (lat0, lon0). rot = Himmelsrichtung, die im Modell nach oben zeigt
 * (0 = Norden, 90 = Osten). scale = Millimeter je Meter.
 */
export function makeProjection(lat0, lon0, rotDeg, scale) {
  const kx = (Math.PI / 180) * R_EARTH * Math.cos((lat0 * Math.PI) / 180);
  const ky = (Math.PI / 180) * R_EARTH;
  const a = (rotDeg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return {
    lat0, lon0, rotDeg, scale,
    toMM(lat, lon) {
      const E = (lon - lon0) * kx, N = (lat - lat0) * ky;
      return [scale * (c * E - s * N), scale * (s * E + c * N)];
    },
    toLatLon(u, v) {
      const E = (c * u + s * v) / scale, N = (-s * u + c * v) / scale;
      return [lat0 + N / ky, lon0 + E / kx];
    },
  };
}

// ---------------------------------------------------------------------------
// Hilfen
// ---------------------------------------------------------------------------
/** Längenangabe in Metern: "12", "12 m", "12,5m", "40 ft", "40'", "12;15" (größter Wert). */
export function parseLength(v) {
  if (v == null) return null;
  let best = null;
  for (let part of String(v).split(';')) {
    part = part.trim().replace(',', '.').toLowerCase();
    let val = null, m;
    if ((m = part.match(/^(\d+(?:\.\d+)?)\s*(m|meter|metre|meters|metres)?$/))) val = +m[1];
    else if ((m = part.match(/^(\d+(?:\.\d+)?)\s*(ft|feet|')$/))) val = +m[1] * 0.3048;
    else if ((m = part.match(/^(\d+)'\s*(\d+(?:\.\d+)?)"?$/))) val = (+m[1] + +m[2] / 12) * 0.3048;
    else if ((m = part.match(/^~?\s*(\d+(?:\.\d+)?)/))) val = +m[1];
    if (val != null && Number.isFinite(val) && (best == null || val > best)) best = val;
  }
  return best;
}

function parseNum(v) {
  if (v == null) return null;
  const m = String(v).replace(',', '.').match(/-?\d+(?:\.\d+)?/);
  return m ? +m[0] : null;
}

const LEVEL_M = 3.0;

const DEFAULT_HEIGHT = {
  house: 7, detached: 7, semidetached_house: 7, terrace: 8, bungalow: 4, farm: 7, cabin: 4, hut: 3,
  residential: 12, apartments: 14, dormitory: 12,
  garage: 3, garages: 3, carport: 3, shed: 3, kiosk: 3, toilets: 3, roof: 4, service: 4,
  transformer_tower: 6, container: 3, greenhouse: 4, ruins: 4, construction: 4, bunker: 4,
  commercial: 10, retail: 8, office: 15, supermarket: 7, industrial: 10, warehouse: 10, hangar: 12,
  manufacture: 10, factory: 10, train_station: 12, transportation: 8, parking: 10,
  church: 18, cathedral: 25, chapel: 8, mosque: 15, synagogue: 15, temple: 12,
  school: 12, university: 15, college: 12, kindergarten: 6, hospital: 18, public: 12, civic: 12,
  government: 15, hotel: 18, sports_hall: 10, stadium: 15, grandstand: 8,
};

/**
 * Gebäudehöhe in Metern und woher sie stammt.
 * src: 'height' (Höhe einschließlich Dach), 'levels' (aus Geschossen, h = Wandhöhe + kleiner Dachzuschlag),
 * 'default' (Schätzung nach Gebäudeart).
 */
export function buildingHeight(tags, defaultYes = 10) {
  const lv = parseNum(tags['building:levels']);
  const levels = lv != null && lv >= 0 && lv < 200 ? lv : null;
  const h = parseLength(tags.height || tags['building:height'] || tags.est_height);
  if (h != null && h > 0.5 && h < 900) return { h, est: false, src: 'height', levels };
  const rl = parseNum(tags['roof:levels']) || 0;
  if (levels != null) {
    const roof = rl > 0 ? rl * 2.0 : 1.0;
    return { h: Math.max(2.5, levels * LEVEL_M + roof), est: false, src: 'levels', levels, wall: Math.max(2.5, levels * LEVEL_M) };
  }
  const t = tags.building || tags['building:part'] || 'yes';
  const d = DEFAULT_HEIGHT[t];
  return { h: d != null ? d : defaultYes, est: true, src: 'default', levels: null };
}

/** Dachangaben aus den Tags (Form, Höhe in m, Neigung in Grad, Dachgeschosse). */
export function roofTags(tags) {
  const shape = String(tags['roof:shape'] || '').trim().toLowerCase();
  const height = parseLength(tags['roof:height']);
  const angle = parseNum(tags['roof:angle']);
  const levels = parseNum(tags['roof:levels']);
  return {
    shape: shape || null,
    height: height != null && height > 0.3 && height < 60 ? height : null,
    angle: angle != null && angle >= 5 && angle <= 75 ? angle : null,
    levels: levels != null && levels > 0 && levels < 10 ? levels : null,
    orientation: String(tags['roof:orientation'] || '').toLowerCase() || null,
  };
}

/** Straßenklassen: Breite in m, Mindestbreite in mm, Gruppe. */
export const ROAD_CLASSES = {
  motorway: [26, 1.2, 'major'], trunk: [22, 1.2, 'major'], primary: [18, 1.1, 'major'],
  secondary: [15, 1.0, 'major'], tertiary: [13, 0.9, 'major'],
  motorway_link: [10, 0.8, 'major'], trunk_link: [10, 0.8, 'major'], primary_link: [10, 0.8, 'major'],
  secondary_link: [9, 0.8, 'major'], tertiary_link: [9, 0.8, 'major'],
  residential: [10, 0.8, 'minor'], unclassified: [10, 0.8, 'minor'], living_street: [8, 0.7, 'minor'],
  road: [8, 0.7, 'minor'], busway: [8, 0.7, 'minor'], pedestrian: [8, 0.7, 'minor'],
  service: [5, 0.6, 'service'], track: [4, 0.55, 'path'],
  footway: [3, 0.5, 'path'], path: [3, 0.5, 'path'], cycleway: [3, 0.5, 'path'],
  bridleway: [3, 0.5, 'path'], steps: [3, 0.5, 'path'],
};

/**
 * Darstellung einer Straßenklasse abhängig vom Maßstab (mpmm = Meter je Millimeter).
 * Bis 1:10.000 wie in der Tabelle. Bei kleineren Maßstäben werden die Mindestbreiten
 * schmaler (bis an die Druckgrenze von 0,5 mm), Nebenstraßen und Zufahrten verschwinden
 * schrittweise. Nicht mehr gezeichnete Straßen trennen weiter die Häuserblöcke („cut“).
 * Rückgabe: { draw, cut, w } (w in mm).
 */
export function roadStyle(cls, mpmm, opt = {}) {
  const [wm, minmm, grp] = cls;
  const s = 1 / mpmm;
  const wf = opt.roadFactor || 1;
  const t = Math.min(1, Math.max(0, (mpmm - 10) / 20)); // 0 bei 1:10.000 … 1 bei 1:30.000
  let draw = true, cut = false, min = minmm;
  if (grp === 'major') {
    min = minmm * (1 - 0.35 * t);
    if (mpmm > 45 && /^tertiary/.test(opt.highway || '')) { draw = false; cut = mpmm <= 60; }
  } else if (grp === 'minor') {
    min = Math.max(0.5, minmm - (minmm - 0.5) * Math.min(1, Math.max(0, (mpmm - 10) / 8)));
    if (mpmm > 22) { draw = false; cut = mpmm <= 40; }
  } else if (grp === 'service') {
    min = Math.max(0.5, minmm - (minmm - 0.5) * Math.min(1, Math.max(0, (mpmm - 10) / 4)));
    if (mpmm > 13) { draw = false; cut = mpmm <= 20; }
  } else if (grp === 'path') {
    if (mpmm > 8) draw = false;
  }
  const w = Math.max(wm * s * wf, min);
  // Trennfugen zwischen Blöcken: so breit wie die Straße, aber mindestens druckbar (0,45 mm)
  return { draw, cut, w: draw ? w : Math.max(0.45, Math.min(w, wm * s * wf + 0.2)) };
}

/** Detailstufe der Datenabfrage nach Maßstab: full ≤ 1:8.000 < medium ≤ 1:13.000 < low ≤ 1:40.000 < coarse. */
export function detailForScale(mpmm) {
  if (mpmm <= 8) return 'full';
  if (mpmm <= 13) return 'medium';
  if (mpmm <= 40) return 'low';
  return 'coarse';
}
export const DETAIL_RANK = { coarse: 0, low: 1, medium: 2, full: 3 };

const BUILT_UP = ['residential', 'commercial', 'retail', 'industrial'];

const GREEN = {
  leisure: ['park', 'garden', 'playground', 'pitch', 'golf_course', 'dog_park', 'common'],
  landuse: ['forest', 'grass', 'meadow', 'recreation_ground', 'village_green', 'allotments', 'cemetery',
    'orchard', 'vineyard', 'greenfield', 'flowerbed', 'plant_nursery'],
  natural: ['wood', 'scrub', 'heath', 'grassland', 'wetland'],
  amenity: ['grave_yard'],
};

function isTunnel(t) {
  const tu = t.tunnel;
  return (tu && tu !== 'no') || (t.covered === 'yes' && t.waterway) || (t.location === 'underground');
}

function isGreen(t) {
  for (const k in GREEN) if (t[k] && GREEN[k].includes(t[k])) return true;
  return false;
}

function isWaterArea(t) {
  if (t.natural === 'water') return true;
  if (t.waterway === 'riverbank' || t.waterway === 'dock') return true;
  if (t.landuse === 'reservoir') return true;
  if (t.landuse === 'basin' && (t.water || t.basin === 'retention' || t.basin === 'infiltration' || t.natural === 'water')) return true;
  return false;
}

/** Douglas-Peucker für Linienzüge (mm). */
export function simplifyLine(pts, tol) {
  if (pts.length <= 2) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [i, j] = stack.pop();
    const a = pts[i], b = pts[j];
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const L2 = dx * dx + dy * dy;
    let best = -1, bi = -1;
    for (let k = i + 1; k < j; k++) {
      const p = pts[k];
      let d;
      if (L2 < 1e-18) d = Math.hypot(p[0] - a[0], p[1] - a[1]);
      else {
        let t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2;
        t = Math.max(0, Math.min(1, t));
        d = Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
      }
      if (d > best) { best = d; bi = k; }
    }
    if (best > tol && bi > 0) { keep[bi] = 1; stack.push([i, bi], [bi, j]); }
  }
  return pts.filter((_, k) => keep[k]);
}

function bboxOf(pts) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of pts) {
    if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0];
    if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1];
  }
  return [x0, y0, x1, y1];
}

const hit = (a, b) => a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];

function ringArea(r) {
  let a = 0;
  for (let i = 0, n = r.length; i < n; i++) {
    const p = r[i], q = r[(i + 1) % n];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return Math.abs(a / 2);
}

/**
 * Merkmale einordnen und projizieren.
 * osm = parseOverpass(...), proj = makeProjection(...), box = [x0,y0,x1,y1] in mm (Arbeitsbereich),
 * opt = { footways, service, rail, tram, green, water, streams, ditches, buildings, piers, sea, roadFactor, defaultHeight }
 */
export function extractFeatures(osm, proj, box, opt = {}) {
  const s = proj.scale; // mm je m
  const tolLine = 0.02, tolRing = 0.015;
  const P = (c) => c.map((q) => proj.toMM(q[0], q[1]));
  const out = {
    buildings: [], // {outer:[ring], inner:[ring], h, est, part}
    roads: [], // {pts, w}
    roadAreas: [], // {outer, inner}
    rail: [], // {pts, w}
    waterAreas: [], // {outer, inner}
    waterLines: [], // {pts, w}
    coast: [], // {nodes, coords(mm)}
    green: [], // {outer, inner}
    piers: [], // {outer, inner} | {pts, w}
    pierLines: [],
    roadCuts: [], // {pts, w} – nicht gezeichnete Straßen, die Häuserblöcke trennen
    builtUp: [], // {outer, inner} – Siedlungsflächen (nur bei sehr großen Ausschnitten)
    counts: { buildings: 0, estHeights: 0, roads: 0, rail: 0, water: 0, green: 0, piers: 0, roadsHidden: 0 },
  };
  const wf = opt.roadFactor || 1;
  const mpmm = 1 / s;

  const areaRings = (a) => {
    const outer = a.outer.map((r) => simplifyLine(P(r), tolRing)).filter((r) => r.length >= 4);
    const inner = a.inner.map((r) => simplifyLine(P(r), tolRing)).filter((r) => r.length >= 4);
    if (!outer.length) return null;
    const bb = bboxOf(outer.flat());
    if (!hit(bb, box)) return null;
    return { outer, inner };
  };

  for (const a of osm.areas) {
    const t = a.tags;
    if (t.building || t['building:part']) {
      if (opt.buildings === false) continue;
      const isPart = !!t['building:part'] && !t.building;
      const kind = isPart ? t['building:part'] : t.building;
      if (!kind || kind === 'no') continue;
      if (t.location === 'underground' || t['building'] === 'underground') continue;
      const lay = parseNum(t.layer);
      if (lay != null && lay < 0 && t.location !== 'overground') continue;
      const g = areaRings(a);
      if (!g) continue;
      const bh = buildingHeight(t, opt.defaultHeight || 10);
      let amm = 0;
      for (const r of g.outer) amm += ringArea(r);
      for (const r of g.inner) amm -= ringArea(r);
      out.buildings.push({
        ...g, h: bh.h, est: bh.est, src: bh.src, wall: bh.wall || null, levels: bh.levels, part: isPart,
        kind, roof: roofTags(t), areaM2: Math.max(0, amm) / (s * s),
      });
      out.counts.buildings++;
      if (bh.est) out.counts.estHeights++;
      continue;
    }
    if (t.highway && (t.area === 'yes' || t['area:highway'])) {
      const cls = ROAD_CLASSES[t.highway] || ROAD_CLASSES[t['area:highway']];
      if (!cls) continue;
      if (cls[2] === 'path' && !opt.footways) continue;
      if (isTunnel(t)) continue;
      if (!roadStyle(cls, mpmm, { ...opt, highway: t.highway }).draw) continue;
      const g = areaRings(a);
      if (g) { out.roadAreas.push(g); out.counts.roads++; }
      continue;
    }
    if (opt.builtUp && t.landuse && BUILT_UP.includes(t.landuse)) {
      const g = areaRings(a);
      if (g) out.builtUp.push(g);
      continue;
    }
    if (isWaterArea(t)) {
      if (opt.water === false || isTunnel(t)) continue;
      const g = areaRings(a);
      if (g) { out.waterAreas.push(g); out.counts.water++; }
      continue;
    }
    if ((t.man_made === 'pier' || t.man_made === 'breakwater' || t.man_made === 'groyne') && opt.piers !== false) {
      const g = areaRings(a);
      if (g) { out.piers.push(g); out.counts.piers++; }
      continue;
    }
    if (isGreen(t)) {
      if (opt.green === false) continue;
      const g = areaRings(a);
      if (g) { out.green.push(g); out.counts.green++; }
      continue;
    }
  }

  for (const l of osm.lines) {
    const t = l.tags;
    if (t.highway) {
      const cls = ROAD_CLASSES[t.highway];
      if (!cls) continue;
      const grp = cls[2];
      if (grp === 'path' && !opt.footways) continue;
      if (grp === 'service') {
        if (opt.service === false) continue;
        if (['parking_aisle', 'driveway', 'drive-through'].includes(t.service) && !opt.footways) continue;
      }
      if (isTunnel(t)) continue;
      if (['construction', 'proposed', 'abandoned', 'razed'].includes(t.highway)) continue;
      const st = roadStyle(cls, mpmm, { ...opt, highway: t.highway });
      if (!st.draw && !st.cut) continue;
      const pts = simplifyLine(P(l.coords), tolLine);
      if (pts.length < 2 || !hit(bboxOf(pts), box)) continue;
      if (st.draw) {
        out.roads.push({ pts, w: st.w, grp });
        out.counts.roads++;
      } else {
        out.roadCuts.push({ pts, w: st.w });
        out.counts.roadsHidden++;
      }
      continue;
    }
    if (t.railway) {
      if (opt.rail === false) continue;
      if (t.railway === 'tram' && !opt.tram) continue;
      if (isTunnel(t)) continue;
      const pts = simplifyLine(P(l.coords), tolLine);
      if (pts.length < 2 || !hit(bboxOf(pts), box)) continue;
      const w = Math.max(4 * s * wf, 0.55);
      out.rail.push({ pts, w });
      out.counts.rail++;
      continue;
    }
    if (t.waterway && opt.water !== false) {
      if (isTunnel(t)) continue;
      const def = { river: [20, 0.8], canal: [12, 0.7], tidal_channel: [6, 0.6], stream: [3, 0.55], ditch: [1.5, 0.5], drain: [1.5, 0.5] }[t.waterway];
      if (!def) continue;
      if ((t.waterway === 'stream') && opt.streams === false) continue;
      if ((t.waterway === 'ditch' || t.waterway === 'drain') && !opt.ditches) continue;
      const pts = simplifyLine(P(l.coords), tolLine);
      if (pts.length < 2 || !hit(bboxOf(pts), box)) continue;
      let wm = parseLength(t.width);
      if (!(wm > 0.5 && wm < 500)) wm = def[0];
      out.waterLines.push({ pts, w: Math.max(wm * s, def[1]) });
      out.counts.water++;
      continue;
    }
    if ((t.man_made === 'pier' || t.man_made === 'breakwater' || t.man_made === 'groyne') && opt.piers !== false) {
      const pts = simplifyLine(P(l.coords), tolLine);
      if (pts.length < 2 || !hit(bboxOf(pts), box)) continue;
      let wm = parseLength(t.width);
      if (!(wm > 0.5 && wm < 100)) wm = t.man_made === 'breakwater' ? 8 : t.man_made === 'groyne' ? 3 : 5;
      out.pierLines.push({ pts, w: Math.max(wm * s, 0.6) });
      out.counts.piers++;
      continue;
    }
  }

  for (const c of osm.coast) {
    out.coast.push({ nodes: c.nodes, coords: c.coords.map((q) => proj.toMM(q[0], q[1])) });
  }
  return out;
}
