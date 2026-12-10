// terrain.js – Geländerelief aus freien Höhendaten (Terrain Tiles, Terrarium-Kodierung).
//
// Hauptprozess: Kacheln laden und dekodieren (fetchDem). Rechenprozess: Höhen im Kartenraster
// abtasten, glätten, in Druckstufen einteilen und als Höhenlinien-Flächen ausgeben
// (terrainLevels). Jede Stufe ist ein Vielfaches von 0,2 mm, damit Farbwechsel und
// Schichtgrenzen zusammenpassen.

export const TERRAIN_URL = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';
// Quellenangabe nach https://github.com/tilezen/joerd/blob/master/docs/attribution.md
// (für Deutschland: EU-DEM über Copernicus, SRTM über USGS)
export const TERRAIN_CREDIT = 'Höhendaten: Terrain Tiles (Mapzen, AWS Open Data); EU-DEM: produced using Copernicus data and information funded by the European Union; SRTM courtesy of the U.S. Geological Survey.';
export const TERRAIN_BACK = 'Höhen: EU-DEM (Copernicus), SRTM (USGS), Terrain Tiles';

const TS = 256;

export function lon2px(lon, z) {
  return ((lon + 180) / 360) * TS * 2 ** z;
}
export function lat2px(lat, z) {
  const r = (lat * Math.PI) / 180;
  return ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * TS * 2 ** z;
}

/** Zoomstufe: Ausschnitt etwa 300–600 Pixel breit (Kachelauflösung 10–40 m bei uns). */
export function chooseZoom(bbox) {
  const [s, w, n, e] = bbox;
  for (let z = 15; z >= 6; z--) {
    const px = lon2px(e, z) - lon2px(w, z);
    const py = lat2px(s, z) - lat2px(n, z);
    if (Math.max(px, py) <= 700) return z;
  }
  return 6;
}

export function tileRange(bbox, z) {
  const [s, w, n, e] = bbox;
  return {
    z,
    tx0: Math.floor(lon2px(w, z) / TS), tx1: Math.floor(lon2px(e, z) / TS),
    ty0: Math.floor(lat2px(n, z) / TS), ty1: Math.floor(lat2px(s, z) / TS),
  };
}

/** Terrarium: Höhe = R·256 + G + B/256 − 32768 (Meter). */
export function decodeTerrarium(rgba, out, ox, oy, stride) {
  for (let y = 0; y < TS; y++) {
    for (let x = 0; x < TS; x++) {
      const i = (y * TS + x) * 4;
      out[(oy + y) * stride + ox + x] = rgba[i] * 256 + rgba[i + 1] + rgba[i + 2] / 256 - 32768;
    }
  }
}

/**
 * Höhendaten für einen Ausschnitt laden (Browser). Rückgabe:
 * { bbox, z, tx0, ty0, w, h, data: Float32Array } – Raster in Kachelpixeln.
 */
export async function fetchDem(bbox, { signal, onProgress } = {}) {
  const z = chooseZoom(bbox);
  const r = tileRange(bbox, z);
  const nx = r.tx1 - r.tx0 + 1, ny = r.ty1 - r.ty0 + 1;
  if (nx * ny > 36) throw new Error('Ausschnitt für das Gelände zu groß');
  const w = nx * TS, h = ny * TS;
  const data = new Float32Array(w * h);
  let done = 0;
  const jobs = [];
  for (let ty = r.ty0; ty <= r.ty1; ty++) {
    for (let tx = r.tx0; tx <= r.tx1; tx++) {
      jobs.push((async () => {
        const url = TERRAIN_URL.replace('{z}', z).replace('{x}', tx).replace('{y}', ty);
        const res = await fetch(url, { signal, mode: 'cors' });
        if (!res.ok) throw new Error(`Höhendaten: Server antwortet mit ${res.status}`);
        // ohne Farbraumumrechnung: die Höhe steckt in den genauen RGB-Werten
        const bmp = await createImageBitmap(await res.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
        const cv = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(TS, TS) : Object.assign(document.createElement('canvas'), { width: TS, height: TS });
        const ctx = cv.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(bmp, 0, 0);
        const px = ctx.getImageData(0, 0, TS, TS).data;
        decodeTerrarium(px, data, (tx - r.tx0) * TS, (ty - r.ty0) * TS, w);
        done++;
        if (onProgress) onProgress(done / jobs.length);
      })());
    }
  }
  await Promise.all(jobs);
  return { bbox, z, tx0: r.tx0, ty0: r.ty0, w, h, data };
}

/** Höhe (m) an lat/lon, bilinear im Kachelraster. */
export function makeSampler(dem) {
  const { z, tx0, ty0, w, h, data } = dem;
  const ox = tx0 * TS, oy = ty0 * TS;
  return (lat, lon) => {
    let x = lon2px(lon, z) - ox - 0.5, y = lat2px(lat, z) - oy - 0.5;
    x = Math.min(w - 1.001, Math.max(0, x));
    y = Math.min(h - 1.001, Math.max(0, y));
    const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
    const i = y0 * w + x0;
    const a = data[i], b = data[i + 1], c = data[i + w], d = data[i + w + 1];
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
  };
}

function gaussBlur(v, nx, ny, sigma) {
  if (sigma <= 0.2) return v;
  const r = Math.ceil(sigma * 2.5);
  const k = [];
  let ks = 0;
  for (let i = -r; i <= r; i++) { const e = Math.exp(-(i * i) / (2 * sigma * sigma)); k.push(e); ks += e; }
  for (let i = 0; i < k.length; i++) k[i] /= ks;
  const tmp = new Float64Array(nx * ny), out = new Float64Array(nx * ny);
  for (let y = 0; y < ny; y++) {
    for (let x = 0; x < nx; x++) {
      let s = 0;
      for (let i = -r; i <= r; i++) s += k[i + r] * v[y * nx + Math.min(nx - 1, Math.max(0, x + i))];
      tmp[y * nx + x] = s;
    }
  }
  for (let y = 0; y < ny; y++) {
    for (let x = 0; x < nx; x++) {
      let s = 0;
      for (let i = -r; i <= r; i++) s += k[i + r] * tmp[Math.min(ny - 1, Math.max(0, y + i)) * nx + x];
      out[y * nx + x] = s;
    }
  }
  return out;
}

/**
 * Höhenlinien-Flächen {v >= c} eines Rasters (Marching Squares). Das Raster wird gedanklich
 * mit sehr tiefen Werten umrandet, damit alle Linien geschlossen sind. Innenseite links:
 * Außenränder gegen, Löcher im Uhrzeigersinn. Rückgabe: Ringe in Rasterkoordinaten.
 */
export function isoRings(v, nx, ny, c) {
  const W = nx + 2, H = ny + 2;
  const val = (i, j) => (i <= 0 || j <= 0 || i >= W - 1 || j >= H - 1 ? -1e30 : v[(j - 1) * nx + (i - 1)]);
  const segs = new Map(); // Startpunkt-Schlüssel -> [Endschlüssel, Startpunkt]
  const pt = (key, i0, j0, i1, j1) => {
    const a = val(i0, j0), b = val(i1, j1);
    const t = Math.min(1, Math.max(0, (c - a) / (b - a)));
    return { key, p: [i0 - 1 + t * (i1 - i0), j0 - 1 + t * (j1 - j0)] };
  };
  for (let j = 0; j < H - 1; j++) {
    for (let i = 0; i < W - 1; i++) {
      const bl = val(i, j) >= c, br = val(i + 1, j) >= c, tr = val(i + 1, j + 1) >= c, tl = val(i, j + 1) >= c;
      if (bl === br && br === tr && tr === tl) continue;
      // Umlauf gegen den Uhrzeigersinn: unten, rechts, oben, links
      const ed = [];
      if (bl !== br) ed.push({ e: pt(`h${i},${j}`, i, j, i + 1, j), entry: br });
      if (br !== tr) ed.push({ e: pt(`v${i + 1},${j}`, i + 1, j, i + 1, j + 1), entry: tr });
      if (tr !== tl) ed.push({ e: pt(`h${i},${j + 1}`, i + 1, j + 1, i, j + 1), entry: tl });
      if (tl !== bl) ed.push({ e: pt(`v${i},${j}`, i, j + 1, i, j), entry: bl });
      // Ausgänge mit Eingängen verbinden (Sattel: nach Mittelwert)
      const saddle = ed.length === 4;
      const center = (val(i, j) + val(i + 1, j) + val(i + 1, j + 1) + val(i, j + 1)) / 4 >= c;
      for (let q = 0; q < ed.length; q++) {
        if (ed[q].entry) continue; // Eingang
        // Ausgang q: Ziel ist der nächste (verbunden) bzw. vorige (getrennt) Eingang im Umlauf
        let tgt;
        if (!saddle || center) tgt = ed[(q + 1) % ed.length];
        else tgt = ed[(q + ed.length - 1) % ed.length];
        segs.set(ed[q].e.key, [tgt.e.key, ed[q].e.p, tgt.e.p]);
      }
    }
  }
  const rings = [];
  const used = new Set();
  for (const [k0] of segs) {
    if (used.has(k0)) continue;
    const ring = [];
    let k = k0;
    let guard = 0;
    while (!used.has(k) && segs.has(k) && guard++ < 1e7) {
      used.add(k);
      const [nk, p] = segs.get(k);
      ring.push(p);
      k = nk;
    }
    if (ring.length >= 3) rings.push(ring);
  }
  return rings;
}

/** Rasterpunkte (i, j) im Inneren der Ringe (gerade/ungerade Regel), als Indizes j·nx + i. */
export function rasterCells(rings, x0, y0, cell, nx, ny) {
  const rows = new Map();
  for (const r of rings) {
    for (let a = 0, n = r.length; a < n; a++) {
      const p = r[a], q = r[(a + 1) % n];
      if (p[1] === q[1]) continue;
      const ylo = Math.min(p[1], q[1]), yhi = Math.max(p[1], q[1]);
      const j0 = Math.max(0, Math.ceil((ylo - y0) / cell)), j1 = Math.min(ny - 1, Math.ceil((yhi - y0) / cell) - 1);
      for (let j = j0; j <= j1; j++) {
        const y = y0 + j * cell;
        const x = p[0] + ((y - p[1]) * (q[0] - p[0])) / (q[1] - p[1]);
        let l = rows.get(j);
        if (!l) rows.set(j, (l = []));
        l.push(x);
      }
    }
  }
  const out = [];
  for (const [j, xs] of rows) {
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const i0 = Math.max(0, Math.ceil((xs[k] - x0) / cell)), i1 = Math.min(nx - 1, Math.floor((xs[k + 1] - x0) / cell));
      for (let i = i0; i <= i1; i++) out.push(j * nx + i);
    }
  }
  return out;
}

/**
 * Gelände im Kartenraster. proj: Kartenprojektion, bounds: [x0,y0,x1,y1] (mm),
 * opt: { exaggeration, step (mm), maxRelief (mm), cell (mm), scale (mm je m),
 *        water: [{ rings }] – Wasserflächen (mm), die eben liegen sollen }.
 * Höhen unter dem Meeresspiegel zählen als 0 m (die Daten enthalten vor der Küste die
 * Wassertiefe). Seen, Meer und flache Flüsse werden auf ihren Wasserspiegel eingeebnet.
 * Rückgabe: { levelAt(x,y), levels: [{ j, rings(mm) }], nLevels, step, exagEff, range, lo, hi,
 *            water: je Wasserfläche Stufe oder null (nicht eingeebnet) }
 */
export function terrainLevels(dem, proj, bounds, opt) {
  const sample = makeSampler(dem);
  const cell = opt.cell;
  const x0 = bounds[0] - 2 * cell, y0 = bounds[1] - 2 * cell;
  const nx = Math.ceil((bounds[2] - bounds[0]) / cell) + 5, ny = Math.ceil((bounds[3] - bounds[1]) / cell) + 5;
  const raw = new Float64Array(nx * ny);
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const [lat, lon] = proj.toLatLon(x0 + i * cell, y0 + j * cell);
      raw[j * nx + i] = Math.max(0, sample(lat, lon));
    }
  }
  // Glätten: ca. 1,2 mm im Modell (entfernt Rauschen und Einzelpixel)
  let v = gaussBlur(raw, nx, ny, Math.max(0.6, 1.2 / cell));
  if (v === raw) v = Float64Array.from(raw);
  // Wasser eben: Spiegel = unteres Zehntel der Höhen im Wasser. Gefälle über 2 Stufen
  // (Bach am Hang) bleibt erhalten, sonst entstünde eine Schlucht.
  const wl = [];
  const tolM = (2 * opt.step) / Math.max(1e-9, opt.scale * opt.exaggeration);
  const rawAt = (x, y) => {
    const gx = Math.min(nx - 1.001, Math.max(0, (x - x0) / cell)), gy = Math.min(ny - 1.001, Math.max(0, (y - y0) / cell));
    const i = Math.floor(gx), j = Math.floor(gy), fx = gx - i, fy = gy - j, q = j * nx + i;
    return (raw[q] * (1 - fx) + raw[q + 1] * fx) * (1 - fy) + (raw[q + nx] * (1 - fx) + raw[q + nx + 1] * fx) * fy;
  };
  for (const w of opt.water || []) {
    const cells = rasterCells(w.rings, x0, y0, cell, nx, ny);
    let smp;
    if (cells.length >= 6) smp = cells.map((i) => raw[i]);
    else {
      smp = [];
      for (const q of w.rings[0]) if (q[0] >= bounds[0] && q[0] <= bounds[2] && q[1] >= bounds[1] && q[1] <= bounds[3]) smp.push(rawAt(q[0], q[1]));
    }
    if (smp.length < 2) { wl.push(null); continue; }
    smp.sort((a, b) => a - b);
    const P10 = smp[Math.floor(0.1 * (smp.length - 1))], P80 = smp[Math.floor(0.8 * (smp.length - 1))];
    if (P80 - P10 > tolM || !cells.length) { wl.push(null); continue; }
    for (const i of cells) v[i] = P10;
    wl.push(P10);
  }
  // Bezugshöhe: Minimum innerhalb des Ausschnitts
  let lo = Infinity, hi = -Infinity;
  const inside = (i, j) => {
    const x = x0 + i * cell, y = y0 + j * cell;
    return x >= bounds[0] && x <= bounds[2] && y >= bounds[1] && y <= bounds[3];
  };
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    if (!inside(i, j)) continue;
    const e = v[j * nx + i];
    if (e < lo) lo = e;
    if (e > hi) hi = e;
  }
  if (!Number.isFinite(lo)) { lo = 0; hi = 0; }
  const range = hi - lo;
  let exag = opt.exaggeration;
  let relief = range * opt.scale * exag;
  if (relief > opt.maxRelief && relief > 0) { exag *= opt.maxRelief / relief; relief = opt.maxRelief; }
  const k = opt.scale * exag; // mm je m
  const dz = new Float64Array(nx * ny);
  for (let i = 0; i < dz.length; i++) dz[i] = Math.max(0, (v[i] - lo) * k);
  const step = opt.step;
  const levels = Math.max(0, Math.floor(relief / step + 0.5));
  const out = [];
  for (let jl = 1; jl <= levels; jl++) {
    const rings = isoRings(dz, nx, ny, (jl - 0.5) * step + 1e-9).map((r) => r.map(([gx, gy]) => [x0 + gx * cell, y0 + gy * cell]));
    if (rings.length) out.push({ j: jl, rings });
  }
  const levelAt = (x, y) => {
    const gx = (x - x0) / cell, gy = (y - y0) / cell;
    const i0 = Math.min(nx - 2, Math.max(0, Math.floor(gx))), j0 = Math.min(ny - 2, Math.max(0, Math.floor(gy)));
    const fx = Math.min(1, Math.max(0, gx - i0)), fy = Math.min(1, Math.max(0, gy - j0));
    const a = dz[j0 * nx + i0], b = dz[j0 * nx + i0 + 1], c = dz[(j0 + 1) * nx + i0], d = dz[(j0 + 1) * nx + i0 + 1];
    const h = (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
    return Math.min(levels, Math.max(0, Math.floor(h / step + 0.5)));
  };
  const water = wl.map((L) => (L == null ? null : Math.min(levels, Math.max(0, Math.floor(((L - lo) * k) / step + 0.5)))));
  return { levelAt, levels: out, nLevels: levels, step, exagEff: exag, range, lo, hi, water };
}
