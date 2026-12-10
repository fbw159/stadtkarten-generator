// checks.js – Prüfungen und Richtwerte: Netzprüfung (wie verify3mf.py), Filamente je
// Schicht, Filamentwechsel, Reinigungsturm (wie chk.py), Spülmengen (wie b3mf.py).

export const BED = 256.0;
export const EXCLUDE = [18.0, 28.0]; // P1S: gesperrte Ecke vorne links
export const DENSITY = 1.26; // g/cm³ PLA
export const SWAP_SECONDS = 80;
export const START_SECONDS = 7 * 60;

// ---------------------------------------------------------------------------
// Spülvolumen (klassische Bambu-Formel, FlushVolCalc.cpp; Port aus b3mf.py)
// ---------------------------------------------------------------------------
function hexRgb(c) {
  c = c.replace('#', '');
  return [0, 2, 4].map((i) => parseInt(c.slice(i, i + 2), 16) / 255);
}

function rgbToHsv(r, g, b) {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  let h = 0;
  if (d > 0) {
    if (mx === r) h = ((g - b) / d) % 6;
    else if (mx === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h /= 6;
    if (h < 0) h += 1;
  }
  return [h, mx === 0 ? 0 : d / mx, mx];
}

export function flushVolume(src, dst, extra = 107, vmax = 900) {
  const [sr, sg, sb] = hexRgb(src), [dr, dg, db] = hexRgb(dst);
  const [h1, s1, v1] = rgbToHsv(sr, sg, sb), [h2, s2, v2] = rgbToHsv(dr, dg, db);
  const a1 = 2 * Math.PI * h1, a2 = 2 * Math.PI * h2;
  const dx = Math.cos(a1) * s1 * v1 - Math.cos(a2) * s2 * v2;
  const dy = Math.sin(a1) * s1 * v1 - Math.sin(a2) * s2 * v2;
  let hs = Math.min(1.2, Math.hypot(dx, dy));
  const lum = (r, g, b) => 0.3 * r + 0.59 * g + 0.11 * b;
  const l1 = lum(sr, sg, sb), l2 = lum(dr, dg, db);
  let lumi;
  if (l2 >= l1) lumi = (l2 - l1) ** 0.7 * 560.0;
  else {
    lumi = (l1 - l2) * 80.0;
    hs = Math.min(0.67 * v2 + 0.33 * v1, hs);
  }
  const hsf = 230.0 * hs;
  let vol = Math.sqrt(hsf * hsf + lumi * lumi - 2 * hsf * lumi * Math.cos((120 * Math.PI) / 180));
  vol = Math.max(vol, 60.0) + extra;
  return Math.trunc(Math.min(vol, vmax));
}

export function flushMatrix(colors) {
  const n = colors.length, out = [];
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) out.push(i === j ? 0 : flushVolume(colors[i], colors[j]));
  return out;
}

// ---------------------------------------------------------------------------
// Filamentwechsel und Reinigungsturm (Port aus chk.py)
// ---------------------------------------------------------------------------
export function swapEstimate(layers, flush = null, nFil = 0, start = null) {
  let cur = start, swaps = 0, purge = 0, perLayerMax = 0;
  const perLayer = [];
  for (let li = 0; li < layers.length; li++) {
    perLayer.push(0);
    const used = layers[li];
    if (!used.size) continue;
    let nxt = new Set();
    for (let j = li + 1; j < layers.length; j++) if (layers[j].size) { nxt = layers[j]; break; }
    const order = [];
    const rest = new Set(used);
    if (cur != null && rest.has(cur)) { order.push(cur); rest.delete(cur); }
    const restArr = [...rest].sort((a, b) => a - b); // wie Python: kleine Ganzzahlen aufsteigend
    const lastPref = restArr.filter((f) => nxt.has(f));
    const tail = lastPref.slice(0, 1);
    const mid = restArr.filter((f) => !tail.includes(f));
    order.push(...mid, ...tail);
    perLayerMax = Math.max(perLayerMax, order.length);
    for (const f of order) {
      if (cur == null) { cur = f; continue; }
      if (f !== cur) {
        swaps++;
        perLayer[perLayer.length - 1]++;
        if (flush && nFil) purge += flush[(cur - 1) * nFil + (f - 1)];
        cur = f;
      }
    }
  }
  let last = -1;
  perLayer.forEach((n, i) => { if (n) last = i; });
  return { swaps, purgeMM3: purge, maxColorsInLayer: perLayerMax, perLayer, lastSwapLayer: last };
}

export function towerEstimate(perLayer, layer = 0.2, density = DENSITY) {
  let last = -1;
  perLayer.forEach((n, i) => { if (n) last = i; });
  if (last < 0) return { height: 0, layers: 0, g: 0, s: 0, width: 0, depth: 0 };
  const k = Math.max(...perLayer);
  const lw = 0.5;
  const area = layer * (lw - layer * (1.0 - Math.PI / 4.0));
  const wipeLen = 45.0 / area;
  const d0 = k * Math.ceil(wipeLen / (35.0 - 2 * lw)) * lw * 1.5 + lw;
  const Wt = Math.ceil(Math.sqrt(d0 * 35.0 * 1.5) / lw) * lw;
  const D = k * Math.ceil(wipeLen / (Wt - 2 * lw)) * lw * 1.5 + lw;
  const wall = 2 * (Wt + D) + 12.0;
  const inner = 2 * ((Wt - 2 * lw) + (D - 2 * lw));
  const grid = (1 + Math.trunc((Wt - 6 * lw) / 10.0)) * (D - 3 * lw);
  const sparse = wall + inner + grid;
  let total = 0, secs = 0;
  for (let i = 0; i <= last; i++) {
    const n = perLayer[i];
    let ln;
    if (i === 0) ln = ((Wt + 6.0) * (D + 6.0)) / lw;
    else if (n) ln = wall + n * wipeLen + ((k - n) / k) * (inner + grid);
    else ln = sparse;
    total += ln;
    secs += ln / 85.0 + 1.5;
  }
  return {
    height: Math.round((last + 1) * layer * 10) / 10, layers: last + 1, width: Wt, depth: Math.round(D * 10) / 10,
    g: Math.round(((total * area * density) / 1000.0) * 10) / 10, s: Math.round(secs),
  };
}

/** Filamente je Schicht aus den Höhenbereichen der Teile (exakt, ohne Schneiden). */
export function layerFilaments(parts, layer = 0.2) {
  let top = 0;
  for (const p of parts) for (const [, z1] of p.ranges) top = Math.max(top, z1);
  const n = Math.ceil((top - 1e-6) / layer);
  const layers = [];
  for (let i = 0; i < n; i++) {
    const z = (i + 0.5) * layer;
    const s = new Set();
    for (const p of parts) if (p.ranges.some(([a, b]) => z > a && z < b)) s.add(p.slot);
    layers.push(s);
  }
  return layers;
}

// ---------------------------------------------------------------------------
// Netzprüfung wie verify3mf.py: offene/doppelte Kanten, Volumen, Einzelkörper
// ---------------------------------------------------------------------------
export function meshCheck(positions, indices) {
  const nv = positions.length / 3, nt = indices.length / 3;
  const res = { triangles: nt, vertices: nv, volume: 0, degenerate: 0, openEdges: 0, dupEdges: 0, bodies: 0, invertedBodies: 0, slivers: 0 };
  if (!nt) return res;
  // gerichtete Kanten zählen
  const edges = new Map();
  const ekey = (a, b) => a * nv + b;
  for (let t = 0; t < nt; t++) {
    const a = indices[t * 3], b = indices[t * 3 + 1], c = indices[t * 3 + 2];
    for (const [u, v] of [[a, b], [b, c], [c, a]]) {
      const k = ekey(u, v);
      edges.set(k, (edges.get(k) || 0) + 1);
    }
  }
  for (const [k, cnt] of edges) {
    if (cnt > 1) res.dupEdges++;
    const u = Math.floor(k / nv), v = k - u * nv;
    if (!edges.has(ekey(v, u))) res.openEdges += cnt;
  }
  // Einzelkörper (Union-Find über Punkte)
  const parent = new Int32Array(nv);
  for (let i = 0; i < nv; i++) parent[i] = i;
  const find = (x) => { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; };
  for (let t = 0; t < nt; t++) {
    const a = find(indices[t * 3]), b = find(indices[t * 3 + 1]), c = find(indices[t * 3 + 2]);
    if (a !== b) parent[a] = b;
    const b2 = find(b);
    if (c !== b2) parent[c] = b2;
  }
  const vol = new Map();
  const P = positions;
  for (let t = 0; t < nt; t++) {
    const i0 = indices[t * 3] * 3, i1 = indices[t * 3 + 1] * 3, i2 = indices[t * 3 + 2] * 3;
    const ax = P[i0], ay = P[i0 + 1], az = P[i0 + 2];
    const bx = P[i1], by = P[i1 + 1], bz = P[i1 + 2];
    const cx = P[i2], cy = P[i2 + 1], cz = P[i2 + 2];
    const v6 = ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx);
    const ux = bx - ax, uy = by - ay, uz = bz - az, wx = cx - ax, wy = cy - ay, wz = cz - az;
    const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
    if (Math.hypot(nx, ny, nz) / 2 < 1e-10) res.degenerate++;
    const r = find(indices[t * 3]);
    vol.set(r, (vol.get(r) || 0) + v6 / 6);
    res.volume += v6 / 6;
  }
  res.bodies = vol.size;
  for (const v of vol.values()) {
    if (v < -1e-9) res.invertedBodies++;
    if (Math.abs(v) < 0.02) res.slivers++;
  }
  return res;
}

/**
 * Entartete Dreiecke (Fläche ~ 0, z. B. drei Punkte auf einer Linie) durch Kantenklappen
 * beseitigen. Das Netz bleibt geschlossen und gleich orientiert. Ändert `indices` direkt.
 * Rückgabe: Zahl der geklappten Kanten.
 */
export function fixDegenerates(P, I, eps = 1e-10) {
  const nv = P.length / 3, nt = I.length / 3;
  const area = (a, b, c) => {
    const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2];
    const vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2];
    return Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
  };
  const normal = (a, b, c) => {
    const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2];
    const vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2];
    return [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
  };
  const len2 = (a, b) => (P[a * 3] - P[b * 3]) ** 2 + (P[a * 3 + 1] - P[b * 3 + 1]) ** 2 + (P[a * 3 + 2] - P[b * 3 + 2]) ** 2;
  const emap = new Map();
  const k = (u, v) => u * nv + v;
  for (let t = 0; t < nt; t++) for (let e = 0; e < 3; e++) emap.set(k(I[t * 3 + e], I[t * 3 + (e + 1) % 3]), t);
  let fixed = 0;
  for (let pass = 0; pass < 12; pass++) {
    let changed = 0;
    for (let t = 0; t < nt; t++) {
      const v = [I[t * 3], I[t * 3 + 1], I[t * 3 + 2]];
      if (area(v[0], v[1], v[2]) >= eps) continue;
      let e = 0, bl = -1;
      for (let j = 0; j < 3; j++) { const l = len2(v[j], v[(j + 1) % 3]); if (l > bl) { bl = l; e = j; } }
      const a = v[e], b = v[(e + 1) % 3], c = v[(e + 2) % 3];
      if (a === c || b === c) continue;
      const t2 = emap.get(k(b, a));
      if (t2 === undefined || t2 === t) continue;
      const w = [I[t2 * 3], I[t2 * 3 + 1], I[t2 * 3 + 2]];
      const d = w.find((x) => x !== a && x !== b);
      if (d === undefined || d === c) continue;
      if (emap.has(k(c, d)) || emap.has(k(d, c))) continue;
      if (area(a, d, c) < eps || area(d, b, c) < eps) continue;
      const n0 = normal(w[0], w[1], w[2]), n1 = normal(a, d, c), n2 = normal(d, b, c);
      if (n0[0] * n1[0] + n0[1] * n1[1] + n0[2] * n1[2] <= 0 || n0[0] * n2[0] + n0[1] * n2[1] + n0[2] * n2[2] <= 0) continue;
      for (const [u, x] of [[a, b], [b, c], [c, a]]) emap.delete(k(u, x));
      for (const [u, x] of [[w[0], w[1]], [w[1], w[2]], [w[2], w[0]]]) emap.delete(k(u, x));
      I[t * 3] = a; I[t * 3 + 1] = d; I[t * 3 + 2] = c;
      I[t2 * 3] = d; I[t2 * 3 + 1] = b; I[t2 * 3 + 2] = c;
      for (const [u, x] of [[a, d], [d, c], [c, a]]) emap.set(k(u, x), t);
      for (const [u, x] of [[d, b], [b, c], [c, d]]) emap.set(k(u, x), t2);
      changed++;
    }
    fixed += changed;
    if (!changed) break;
  }
  return fixed;
}
