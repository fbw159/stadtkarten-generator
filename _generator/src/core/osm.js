// osm.js – Overpass-Abfrage bauen und die Antwort (out geom) in Merkmale zerlegen.
// Ergebnis: Linien (offene Wege) und Flächen (geschlossene Wege, Multipolygone)
// mit Tags, alles noch in Längen-/Breitengrad.

export const OVERPASS_SERVERS = [
  { name: 'overpass-api.de (Standard)', url: 'https://overpass-api.de/api/interpreter' },
  { name: 'private.coffee', url: 'https://overpass.private.coffee/api/interpreter' },
  { name: 'maps.mail.ru', url: 'https://maps.mail.ru/osm/tools/overpass/api/interpreter' },
];

const HW_MAJOR = 'motorway|trunk|primary|secondary|tertiary|motorway_link|trunk_link|primary_link|secondary_link|tertiary_link';
const HW_MINOR = 'residential|unclassified|living_street|road|busway|pedestrian';

/**
 * Overpass-QL für einen Ausschnitt [süd, west, nord, ost]. opts.detail (nach Maßstab):
 * full – alles; medium – ohne Fuß-/Radwege; low – ohne Zufahrten; coarse – nur Hauptstraßen,
 * Siedlungsflächen statt Gebäuden.
 */
export function buildQuery(bbox, opts = {}) {
  const [s, w, n, e] = bbox.map((v) => +v.toFixed(7));
  const timeout = opts.timeout || 180;
  const detail = opts.detail || 'full';
  const hw = detail === 'full' ? 'way["highway"];'
    : detail === 'medium' ? `way["highway"~"^(${HW_MAJOR}|${HW_MINOR}|service)$"];`
      : detail === 'low' ? `way["highway"~"^(${HW_MAJOR}|${HW_MINOR})$"];`
        : `way["highway"~"^(${HW_MAJOR})$"];`;
  const bld = detail === 'coarse'
    ? `way["landuse"~"^(residential|commercial|retail|industrial)$"];
  relation["landuse"~"^(residential|commercial|retail|industrial)$"];`
    : `way["building"];
  relation["building"]["type"="multipolygon"];
  way["building:part"];
  relation["building:part"]["type"="multipolygon"];`;
  return `[out:json][timeout:${timeout}][maxsize:536870912][bbox:${s},${w},${n},${e}];
(
  ${bld}
  ${hw}
  way["railway"~"^(rail|light_rail|narrow_gauge|subway|monorail|funicular|tram)$"];
  way["natural"~"^(water|coastline|wood|scrub|heath|grassland|wetland|beach|sand)$"];
  relation["natural"~"^(water|wood|scrub|heath|grassland|wetland|beach|sand)$"];
  way["waterway"~"^(riverbank|dock|river|canal|stream|tidal_channel|ditch|drain)$"];
  relation["waterway"~"^(riverbank|dock)$"];
  way["landuse"~"^(reservoir|basin|forest|grass|meadow|recreation_ground|village_green|allotments|cemetery|orchard|vineyard|greenfield|flowerbed|plant_nursery)$"];
  relation["landuse"~"^(reservoir|basin|forest|grass|meadow|recreation_ground|village_green|allotments|cemetery)$"];
  way["leisure"~"^(park|garden|playground|pitch|golf_course|dog_park|common)$"];
  relation["leisure"~"^(park|garden|pitch|golf_course|common)$"];
  way["amenity"="grave_yard"];
  way["man_made"~"^(pier|breakwater|groyne)$"];
  relation["man_made"="pier"];
);
out geom;`;
}

function key(p) {
  return p[0].toFixed(7) + ',' + p[1].toFixed(7);
}

/** Geometrie eines Weges: [[lat, lon], ...]; null-Lücken trennen Teilstücke. */
function wayCoords(geom) {
  const parts = [];
  let cur = [];
  for (const g of geom || []) {
    if (!g || g.lat == null || g.lon == null) {
      if (cur.length > 1) parts.push(cur);
      cur = [];
      continue;
    }
    cur.push([g.lat, g.lon]);
  }
  if (cur.length > 1) parts.push(cur);
  return parts;
}

function isClosed(c) {
  return c.length >= 4 && key(c[0]) === key(c[c.length - 1]);
}

/** Teilstücke über gemeinsame Endpunkte zu geschlossenen Ringen verbinden. */
export function assembleRings(segments) {
  const rings = [];
  let open = [];
  for (const s of segments) {
    if (s.length < 2) continue;
    if (isClosed(s)) rings.push(s.slice());
    else open.push(s.slice());
  }
  let changed = true;
  while (open.length && changed) {
    changed = false;
    const byEnd = new Map();
    for (let i = 0; i < open.length; i++) {
      const c = open[i];
      for (const k of [key(c[0]), key(c[c.length - 1])]) {
        if (!byEnd.has(k)) byEnd.set(k, []);
        byEnd.get(k).push(i);
      }
    }
    const used = new Set();
    const next = [];
    for (let i = 0; i < open.length; i++) {
      if (used.has(i)) continue;
      used.add(i);
      let chain = open[i];
      let grown = true;
      while (grown) {
        grown = false;
        if (isClosed(chain)) break;
        const ke = key(chain[chain.length - 1]);
        for (const j of byEnd.get(ke) || []) {
          if (used.has(j)) continue;
          const c = open[j];
          if (key(c[0]) === ke) chain = chain.concat(c.slice(1));
          else if (key(c[c.length - 1]) === ke) chain = chain.concat(c.slice(0, -1).reverse());
          else continue;
          used.add(j);
          grown = true;
          changed = true;
          break;
        }
        if (grown) continue;
        const ks = key(chain[0]);
        for (const j of byEnd.get(ks) || []) {
          if (used.has(j)) continue;
          const c = open[j];
          if (key(c[c.length - 1]) === ks) chain = c.slice(0, -1).concat(chain);
          else if (key(c[0]) === ks) chain = c.slice(1).reverse().concat(chain);
          else continue;
          used.add(j);
          grown = true;
          changed = true;
          break;
        }
      }
      if (isClosed(chain)) rings.push(chain);
      else next.push(chain);
    }
    open = next;
  }
  // Fast geschlossene Ketten (Lücke < ~1 m) schließen, den Rest verwerfen
  let dropped = 0;
  for (const c of open) {
    const a = c[0], b = c[c.length - 1];
    const dLat = (a[0] - b[0]) * 111000, dLon = (a[1] - b[1]) * 111000 * Math.cos(a[0] * Math.PI / 180);
    if (c.length >= 3 && Math.hypot(dLat, dLon) < 1.0) rings.push(c.concat([c[0]]));
    else dropped++;
  }
  return { rings, dropped };
}

const AREA_KEYS = ['building', 'building:part', 'landuse', 'leisure', 'amenity', 'area:highway'];

function closedWayIsArea(tags) {
  if (tags.area === 'no') return false;
  if (tags.area === 'yes') return true;
  if (tags.natural === 'coastline') return false;
  for (const k of AREA_KEYS) if (tags[k] && tags[k] !== 'no') return true;
  if (tags.natural && tags.natural !== 'coastline') return true;
  if (tags.waterway === 'riverbank' || tags.waterway === 'dock' || tags.waterway === 'boatyard') return true;
  if (tags.man_made === 'pier' || tags.man_made === 'breakwater') return true; // geschlossene Mole = Fläche
  if (tags.highway) return false; // Straßenringe (Kreisverkehr) sind Linien
  return false;
}

/**
 * Overpass-JSON (out geom) -> { lines: [{id, tags, coords}], areas: [{id, tags, outer: [ring], inner: [ring]}], coast: [{id, nodes, coords}], stats }
 */
export function parseOverpass(json) {
  const data = typeof json === 'string' ? JSON.parse(json) : json;
  if (data && data.remark && /error|timed out|out of memory/i.test(data.remark) && !(data.elements || []).length) {
    throw new Error('Overpass meldet: ' + data.remark);
  }
  const lines = [], areas = [], coast = [];
  const stats = { ways: 0, relations: 0, droppedRings: 0, partial: !!(data && data.remark) };
  for (const el of (data && data.elements) || []) {
    const tags = el.tags || {};
    if (el.type === 'way') {
      stats.ways++;
      const parts = wayCoords(el.geometry);
      if (!parts.length) continue;
      if (tags.natural === 'coastline') {
        // Küstenwege behalten ihre Knoten-IDs zum exakten Verketten
        if (parts.length === 1 && el.nodes && el.nodes.length === parts[0].length) {
          coast.push({ id: el.id, nodes: el.nodes, coords: parts[0] });
        } else {
          for (const p of parts) coast.push({ id: el.id, nodes: null, coords: p });
        }
        continue;
      }
      const c = parts[0];
      if (parts.length === 1 && isClosed(c) && closedWayIsArea(tags)) {
        areas.push({ id: 'w' + el.id, tags, outer: [c], inner: [] });
      } else {
        for (const p of parts) lines.push({ id: 'w' + el.id, tags, coords: p, closed: isClosed(p) });
      }
    } else if (el.type === 'relation') {
      stats.relations++;
      const outerSegs = [], innerSegs = [];
      for (const m of el.members || []) {
        if (m.type !== 'way') continue;
        for (const p of wayCoords(m.geometry)) (m.role === 'inner' ? innerSegs : outerSegs).push(p);
      }
      const o = assembleRings(outerSegs), i = assembleRings(innerSegs);
      stats.droppedRings += o.dropped + i.dropped;
      if (o.rings.length) areas.push({ id: 'r' + el.id, tags, outer: o.rings, inner: i.rings });
    }
  }
  return { lines, areas, coast, stats, timestamp: data && data.osm3s && data.osm3s.timestamp_osm_base };
}
