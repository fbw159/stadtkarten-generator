// geo.js – 2D/3D-Grundlagen auf Basis von manifold-3d (WASM).
// Alle Maße in Millimetern, Z = 0 ist das Druckbett, Y zeigt auf der Karte nach oben.
// Manifold-Objekte leben im WASM-Speicher. Jede Hilfsfunktion meldet ihr Ergebnis
// bei einem Sammler an; nach einem Bauvorgang gibt freeAll() alles frei, was nicht
// ausdrücklich behalten werden soll.

export const LAYER = 0.2; // Schichthöhe, auf die alle Höhen ausgelegt sind
export const LINE = 0.42; // Linienbreite 0,4-mm-Düse
// Intern rechnet Manifold in Z in Schichteinheiten (1 = 0,2 mm). So liegen alle Höhen
// exakt auf ganzen Zahlen, aufeinanderliegende Scheiben berühren sich ohne Rundungsfehler
// und verschmelzen sauber. Erst beim Export wird Z wieder in Millimeter umgerechnet.
export const ZU = LAYER;
export const zUnits = (zmm) => Math.round(zmm / ZU);

let W = null;
const tracked = new Set();

export async function initGeo(ModuleFactory, wasmBinary) {
  if (W) return W;
  // locateFile verhindert, dass das Modul selbst nach manifold.wasm sucht (Blob-Worker, file://)
  W = await ModuleFactory(wasmBinary ? { wasmBinary, locateFile: (f) => f } : {});
  W.setup();
  return W;
}

export function wasm() {
  if (!W) throw new Error('Geometriekern nicht initialisiert');
  return W;
}

export function track(o) {
  if (o && typeof o.delete === 'function') tracked.add(o);
  return o;
}

/** Zwischenergebnisse sofort freigeben (nur Objekte, die nirgends mehr gebraucht werden). */
export function free(...objs) {
  for (const o of objs) {
    if (o && tracked.has(o)) {
      tracked.delete(o);
      try { o.delete(); } catch (e) { /* schon frei */ }
    }
  }
}

/** Gibt objs frei, außer sie stehen in keep (Ergebnisse dürfen Eingaben sein). */
export function freeExcept(keep, ...objs) {
  const k = new Set(keep);
  for (const o of new Set(objs)) if (o && !k.has(o)) free(o);
}

/** a durch b ersetzen und a freigeben (wenn verschieden). */
export function swap(a, b) {
  if (a !== b) free(a);
  return b;
}

export function wasmHeapMB() {
  return W && W.HEAPU8 ? W.HEAPU8.length / 1048576 : 0;
}

/** Gibt alle angemeldeten WASM-Objekte frei, außer denen in `keep`. */
export function freeAll(keep = []) {
  const k = new Set(keep);
  for (const o of tracked) {
    if (!k.has(o)) {
      try { o.delete(); } catch (e) { /* schon frei */ }
    }
  }
  tracked.clear();
  for (const o of k) if (o) tracked.add(o);
}

// ---------------------------------------------------------------------------
// 2D
// ---------------------------------------------------------------------------
export function empty2() {
  return track(wasm().CrossSection.compose([]));
}

function cleanContour(c) {
  // doppelte Punkte und Schlusspunkt entfernen, nur endliche Werte
  const out = [];
  for (const p of c) {
    const x = p[0], y = p[1];
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    const q = out[out.length - 1];
    if (q && Math.abs(q[0] - x) < 1e-9 && Math.abs(q[1] - y) < 1e-9) continue;
    out.push([x, y]);
  }
  if (out.length > 1) {
    const a = out[0], b = out[out.length - 1];
    if (Math.abs(a[0] - b[0]) < 1e-9 && Math.abs(a[1] - b[1]) < 1e-9) out.pop();
  }
  return out;
}

/** Fläche aus Konturen. fill: 'NonZero' (Standard, Umlaufsinn egal), 'Positive', 'EvenOdd'. */
export function poly2(contours, fill = 'NonZero') {
  const cs = [];
  for (const c of contours) {
    const cc = cleanContour(c);
    if (cc.length >= 3) cs.push(cc);
  }
  if (!cs.length) return empty2();
  return track(new (wasm().CrossSection)(cs, fill));
}

export function rect2(w, h, cx = 0, cy = 0) {
  return poly2([[[cx - w / 2, cy - h / 2], [cx + w / 2, cy - h / 2], [cx + w / 2, cy + h / 2], [cx - w / 2, cy + h / 2]]]);
}

export function circle2(r, seg = 64, cx = 0, cy = 0) {
  const c = track(wasm().CrossSection.circle(r, seg));
  return cx || cy ? track(c.translate([cx, cy])) : c;
}

export function union2(list) {
  const l = list.filter((c) => c && !c.isEmpty());
  if (!l.length) return empty2();
  if (l.length === 1) return l[0];
  return track(wasm().CrossSection.union(l));
}

export function diff2(a, b) {
  if (a.isEmpty() || !b || b.isEmpty()) return a;
  return track(a.subtract(b));
}

export function inter2(a, b) {
  if (a.isEmpty() || b.isEmpty()) return empty2();
  return track(a.intersect(b));
}

export function offset2(a, d, join = 'Round', seg = 16) {
  if (a.isEmpty() || d === 0) return a;
  return track(a.offset(d, join, 2, seg));
}

export function translate2(a, x, y) {
  return track(a.translate([x, y]));
}

export function rotate2(a, deg) {
  return track(a.rotate(deg));
}

export function scale2(a, sx, sy = sx) {
  return track(a.scale([sx, sy]));
}

export function mirrorX2(a) {
  // Spiegelung an der Y-Achse (x -> -x)
  return track(a.mirror([1, 0]));
}

export function simplify2(a, eps = 0.01) {
  if (a.isEmpty()) return a;
  return track(a.simplify(eps));
}

/** Morphologisches Öffnen: entfernt alles, was schmaler als w ist. */
export function opened(cs, w, seg = 12, join = 'Round') {
  if (cs.isEmpty() || w <= 0) return cs;
  const a = offset2(cs, -w / 2, join, seg);
  const b = offset2(a, w / 2, join, seg);
  const c = simplify2(b, 0.005);
  freeExcept([cs, c], a, b);
  return c;
}

/** Morphologisches Schließen: füllt Spalten und Kerben, die schmaler als w sind. */
export function closed(cs, w, seg = 12, join = 'Round') {
  if (cs.isEmpty() || w <= 0) return cs;
  const a = offset2(cs, w / 2, join, seg);
  const b = offset2(a, -w / 2, join, seg);
  const c = simplify2(b, 0.005);
  freeExcept([cs, c], a, b);
  return c;
}

/**
 * Teilflächen unter minArea entfernen. Arbeitet über die Konturen statt über
 * decompose(): decompose() läuft bei sehr vielen Teilflächen (> ~10.000) in einen
 * Stapelüberlauf des WASM-Moduls.
 */
export function clean2(cs, minArea = 0.08) {
  if (cs.isEmpty()) return cs;
  const polys = cs.toPolygons();
  const keep = [];
  for (const p of polys) {
    let a = 0;
    for (let i = 0, n = p.length; i < n; i++) {
      const q = p[i], r = p[(i + 1) % n];
      a += q[0] * r[1] - r[0] * q[1];
    }
    // nur kleine Außenkonturen entfernen; Löcher bleiben (dort liegt ein anderes Teil).
    // Löcher eines entfernten Teils sind danach verwaist und werden mit 'Positive' ignoriert.
    if (a < 0 || a / 2 >= minArea) keep.push(p);
  }
  if (keep.length === polys.length) return cs;
  if (!keep.length) return empty2();
  return track(new (wasm().CrossSection)(keep, 'Positive'));
}

/** Druckgerecht glätten: Stege und Spitzen < w verschwinden, Kerben < w werden gefüllt. */
export function printable(cs, w = 0.5, minArea = 0.08) {
  const o = opened(cs, w);
  const c = closed(o, w);
  const r = clean2(c, minArea);
  freeExcept([cs, r], o, c);
  return r;
}

/** Fläche der Bereiche, die schmaler als w sind. */
export function thinArea(cs, w) {
  if (cs.isEmpty()) return 0;
  const o = opened(cs, w * 0.98);
  const d = diff2(cs, o);
  const a = d.area();
  freeExcept([cs], o, d);
  return Math.max(0, a);
}

export function bounds2(cs) {
  const b = cs.bounds();
  return [b.min[0], b.min[1], b.max[0], b.max[1]];
}

// ---------------------------------------------------------------------------
// 3D
// ---------------------------------------------------------------------------
export function empty3() {
  return track(wasm().Manifold.compose([]));
}

/** Prisma aus der Fläche cs von z0 bis z1 (mm, auf 0,2 mm gerundet). */
export function slab(cs, z0, z1) {
  const k0 = zUnits(z0), k1 = zUnits(z1);
  if (!cs || cs.isEmpty() || k1 <= k0) return empty3();
  const m = track(cs.extrude(k1 - k0));
  return k0 ? track(m.translate([0, 0, k0])) : m;
}

/** Netz aufräumen: entartete Dreiecke (Nullfläche, doppelte Punkte) zusammenfallen lassen. */
export function tidy3(m) {
  if (!m || m.isEmpty()) return m;
  return track(m.simplify(1e-5));
}

/** Volumen in mm³. */
export function vol3(m) {
  return m.isEmpty() ? 0 : m.volume() * ZU;
}

export function union3(list) {
  const l = list.filter((m) => m && !m.isEmpty());
  if (!l.length) return empty3();
  if (l.length === 1) return l[0];
  return track(wasm().Manifold.union(l));
}

/** Körper zusammenfassen, die sich weder schneiden noch berühren (schnell, ohne Boolesche Operation). */
export function compose3(list) {
  const l = list.filter((m) => m && !m.isEmpty());
  if (!l.length) return empty3();
  if (l.length === 1) return l[0];
  return track(wasm().Manifold.compose(l));
}

export function diff3(a, b) {
  if (a.isEmpty() || !b || b.isEmpty()) return a;
  return track(a.subtract(b));
}

export function inter3(a, b) {
  if (a.isEmpty() || b.isEmpty()) return empty3();
  return track(a.intersect(b));
}

export function translate3(m, x, y, zmm) {
  return track(m.translate([x, y, zmm / ZU]));
}

export function rotate3(m, rx, ry, rz) {
  return track(m.rotate([rx, ry, rz]));
}

export function transform3(m, mat4) {
  return track(m.transform(mat4));
}

export function bbox3(m) {
  const b = m.boundingBox();
  return [b.min[0], b.min[1], b.min[2] * ZU, b.max[0], b.max[1], b.max[2] * ZU];
}

/** Splitterkörper (Volumen ~ 0) entfernen. */
export function clean3(m, minVol = 0.02) {
  if (m.isEmpty()) return m;
  const comps = m.decompose();
  const keep = comps.filter((c) => c.volume() * ZU >= minVol);
  let out = m;
  if (comps.length > 1 && keep.length !== comps.length) out = keep.length ? track(wasm().Manifold.compose(keep)) : empty3();
  for (const c of comps) c.delete();
  return out;
}

/**
 * Körper aus übereinandergestapelten Scheiben: stack = [[z0, z1, CrossSection], ...].
 * Benachbarte Scheiben teilen sich Flächen; die Vereinigung ergibt einen Körper.
 */
export function stack3(stack) {
  return union3(stack.map(([z0, z1, cs]) => slab(cs, z0, z1)));
}

/** Netz als typisierte Arrays (für Vorschau und Export). */
export function meshArrays(m) {
  const mesh = m.getMesh();
  const np = mesh.numProp;
  const vp = mesh.vertProperties;
  const nv = vp.length / np;
  const pos = new Float32Array(nv * 3);
  for (let i = 0; i < nv; i++) {
    // auf 0,01 µm runden wie in der Projektdatei (5 Nachkommastellen), damit Prüfung und Export gleich sind
    pos[i * 3] = Math.round(vp[i * np] * 1e5) / 1e5;
    pos[i * 3 + 1] = Math.round(vp[i * np + 1] * 1e5) / 1e5;
    pos[i * 3 + 2] = Math.round(vp[i * np + 2] * ZU * 1e5) / 1e5; // Schichteinheiten -> mm
  }
  return { positions: pos, indices: new Uint32Array(mesh.triVerts) };
}
