// buildings.js – Gebäude als Säulen je Höhenstufe, mit Dachformen und maßstabsabhängiger
// Vereinfachung.
//
// Jedes Gebäude trägt zu einer oder mehreren Höhenstufen bei (Stufe k = k × 0,2 mm über dem
// Land): ein Flachdach-Gebäude mit seinem Grundriss auf der Traufhöhe, ein Gebäude mit
// Sattel- oder Walmdach zusätzlich mit immer kleineren Dachquerschnitten auf den Stufen
// darüber. Daraus entstehen Säulen, die alle auf dem Land beginnen: Die Säule der Stufe k ist
// der Teil des Grundrisses, über dem nichts Höheres steht. Höhere Säulen gewinnen; zwischen
// Säulen bleibt eine Fuge von 0,01 mm, die der Slicer schließt. So berühren sich keine Körper,
// und es braucht keine teuren Booleschen 3D-Operationen.
import * as G from './geo.js';

export const COL_GAP = 0.01;

const GABLED = new Set(['gabled', 'half-hipped', 'half_hipped', 'gambrel', 'mansard', 'saltbox', 'gabled_height_moved', 'round', 'double_saltbox', 'quadruple_saltbox']);
const HIPPED = new Set(['hipped', 'pyramidal', 'dome', 'onion', 'cone', 'side_hipped', 'hipped-and-gabled', 'crosspitched', 'tented', 'spherical']);
// Gebäudearten, die in Mitteleuropa meist ein geneigtes Dach haben
const PITCHED_KINDS = new Set(['house', 'detached', 'semidetached_house', 'terrace', 'bungalow', 'farm', 'farmhouse', 'villa', 'cabin',
  'chalet', 'residential', 'barn', 'stable', 'cowshed', 'farm_auxiliary', 'boathouse', 'kindergarten', 'civic', 'public', 'school', 'dormitory']);
const SACRAL = new Set(['church', 'chapel', 'cathedral', 'religious']);

// ---------------------------------------------------------------------------
// Kleine Polygonwerkzeuge (reines JavaScript, für die vielen kleinen Grundrisse)
// ---------------------------------------------------------------------------
function signedArea(r) {
  let a = 0;
  for (let i = 0, n = r.length; i < n; i++) {
    const p = r[i], q = r[(i + 1) % n];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a / 2;
}

function orient(r, ccw) {
  return (signedArea(r) > 0) === ccw ? r : r.slice().reverse();
}

function perimeter(polys) {
  let s = 0;
  for (const p of polys) for (let i = 0, n = p.length; i < n; i++) {
    const a = p[i], b = p[(i + 1) % n];
    s += Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  return s;
}

export function csPerimeter(cs) {
  return cs.isEmpty() ? 0 : perimeter(cs.toPolygons());
}

/** Konvexe Hülle (Andrew), gegen den Uhrzeigersinn. */
function hull(pts) {
  const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const q of p) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
  lo.pop(); up.pop();
  return lo.concat(up);
}

/** Kleinstes umschließendes Rechteck: Mitte, Richtung der Längsachse, Länge, Breite. */
export function mabr(pts) {
  const h = hull(pts);
  if (h.length < 3) return null;
  let best = null;
  for (let i = 0; i < h.length; i++) {
    const a = h[i], b = h[(i + 1) % h.length];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 1e-9) continue;
    const ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L;
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const q of h) {
      const u = q[0] * ux + q[1] * uy, v = -q[0] * uy + q[1] * ux;
      if (u < u0) u0 = u; if (u > u1) u1 = u;
      if (v < v0) v0 = v; if (v > v1) v1 = v;
    }
    const area = (u1 - u0) * (v1 - v0);
    if (!best || area < best.area) best = { area, ux, uy, u0, u1, v0, v1 };
  }
  if (!best) return null;
  const { ux, uy, u0, u1, v0, v1 } = best;
  const cu = (u0 + u1) / 2, cv = (v0 + v1) / 2;
  const cx = cu * ux - cv * uy, cy = cu * uy + cv * ux;
  let du = u1 - u0, dv = v1 - v0;
  // Längsachse = längere Seite
  let ax = ux, ay = uy;
  if (dv > du) { ax = -uy; ay = ux; [du, dv] = [dv, du]; }
  return { cx, cy, ax, ay, long: du, short: dv, hullArea: Math.abs(signedArea(h)) };
}

function isConvex(r) {
  let sign = 0;
  for (let i = 0, n = r.length; i < n; i++) {
    const a = r[i], b = r[(i + 1) % n], c = r[(i + 2) % n];
    const cr = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    if (Math.abs(cr) < 1e-12) continue;
    const s = cr > 0 ? 1 : -1;
    if (sign && s !== sign) return false;
    sign = s;
  }
  return true;
}

/** Polygon mit der Halbebene n·p >= d schneiden (Sutherland-Hodgman). */
function clipHalf(poly, nx, ny, d) {
  const out = [];
  const n = poly.length;
  for (let i = 0; i < n; i++) {
    const a = poly[i], b = poly[(i + 1) % n];
    const fa = a[0] * nx + a[1] * ny - d, fb = b[0] * nx + b[1] * ny - d;
    if (fa >= 0) out.push(a);
    if ((fa >= 0) !== (fb >= 0)) {
      const t = fa / (fa - fb);
      out.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
    }
  }
  return out;
}

/** Konvexes Polygon (gegen den Uhrzeigersinn) um d nach innen versetzen. */
function insetConvex(poly, d) {
  let out = poly;
  const n = poly.length;
  for (let i = 0; i < n && out.length >= 3; i++) {
    const a = poly[i], b = poly[(i + 1) % n];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 1e-12) continue;
    const nx = -(b[1] - a[1]) / L, ny = (b[0] - a[0]) / L; // Innennormale (CCW)
    out = clipHalf(out, nx, ny, a[0] * nx + a[1] * ny + d);
  }
  return out.length >= 3 && Math.abs(signedArea(out)) > 1e-6 ? out : null;
}

/** Konvexes Polygon auf einen Streifen |(p - c) · n| <= hw beschneiden. */
function stripConvex(poly, cx, cy, nx, ny, hw) {
  const c = cx * nx + cy * ny;
  let out = clipHalf(poly, nx, ny, c - hw);
  if (out.length >= 3) out = clipHalf(out, -nx, -ny, -(c + hw));
  return out.length >= 3 && Math.abs(signedArea(out)) > 1e-6 ? out : null;
}

// ---------------------------------------------------------------------------
// Dach bestimmen
// ---------------------------------------------------------------------------
/** Dachform eines Gebäudes oder null (Flachdach). mode: 'auto' | 'osm' | 'off'. */
/** Schmalere Häuser (Modell-mm) bekommen kein Dach: der First wäre im Druck nicht zu sehen. */
export const ROOF_MIN_MM = 1.0;

export function roofPlan(b, mode, box) {
  if (mode === 'off' || !box) return null;
  const r = b.roof || {};
  let type = null;
  const sacral = SACRAL.has(b.kind);
  if (r.shape) {
    if (r.shape === 'flat' || r.shape === 'skillion' || r.shape === 'sawtooth') return null;
    if (GABLED.has(r.shape)) type = 'gabled';
    else if (HIPPED.has(r.shape)) type = 'hipped';
    else return null;
  } else {
    if (mode !== 'auto') return null;
    const a = b.areaM2 || 0, lv = b.levels;
    if (a < 30) return null;
    if (sacral) { if (a > 2500) return null; }
    else if (PITCHED_KINDS.has(b.kind)) { if (a > 600 || (lv != null && lv > 4)) return null; }
    else if (b.kind === 'yes') { if (a > 350 || (lv != null && lv > 3)) return null; }
    else return null;
    type = box.long / Math.max(1e-9, box.short) >= 1.3 || sacral ? 'gabled' : 'hipped';
  }
  const pitch = r.angle || (sacral ? 52 : type === 'gabled' ? 40 : 32);
  return { type, pitch, height: r.height || (r.levels ? r.levels * 2.6 : null) };
}

// ---------------------------------------------------------------------------
// Hauptfunktion
// ---------------------------------------------------------------------------
/**
 * bl: Gebäude aus extractFeatures (mm). ctx:
 *   scale (mm je m), layers (bldScale, bldMin, bldMax), MA (Kartenfläche), M (Markierung),
 *   minF, roofs ('auto'|'osm'|'off'), agg ({ enlarge, close } oder null), cutters (CrossSection oder null),
 *   baseLevel(b) -> Geländestufe unter dem Gebäude in Schichten (0 ohne Gelände).
 * Ergebnis: { columns: [{ cs, k }], all: CrossSection, stats }
 */
export function buildBuildings(bl, ctx) {
  const { scale, layers: Lr, MA, M, minF } = ctx;
  const vz = scale * Lr.bldScale; // mm Modellhöhe je m
  const clampTop = (mm) => Math.min(Lr.bldMax, Math.max(Lr.bldMin, mm));
  const stats = { buildings: 0, roofs: 0, roofsStepped: 0, roofsSolid: 0, partsCut: 0 };
  const agg = ctx.agg;
  const hullCands = [];
  const markerBox = M && !M.isEmpty() ? G.bounds2(M) : null;
  const levels = new Map(); // k -> { raw: [contours], cs: [CrossSection] }
  const lev = (k) => {
    if (!levels.has(k)) levels.set(k, { raw: [], cs: [] });
    return levels.get(k);
  };

  // Gebäudeteile (building:part) ersetzen den Umriss, wo sie liegen
  const parts = bl.filter((b) => b.part);
  let P = null;
  const partBoxes = [];
  if (parts.length) {
    const c = [];
    for (const b of parts) {
      for (const r of b.outer) { c.push(orient(r, true)); partBoxes.push(bboxOf(r)); }
      for (const r of b.inner) c.push(orient(r, false));
    }
    P = G.poly2(c, 'NonZero');
  }
  const hitsPart = (bb) => partBoxes.some((q) => bb[0] < q[2] && q[0] < bb[2] && bb[1] < q[3] && q[1] < bb[3]);

  // Dachquerschnitte als Stufen (Stufe j = 1 … n-1; Stufe n wäre nur noch der First).
  // single: konvexer Einzelring oder null; rings: alle Ringe (für den allgemeinen Fall).
  function stepRoof(single, rings, box, kE, kT, type, kb) {
    const n = kT - kE;
    const hw = box.short / 2;
    const convex = single && isConvex(single);
    if (!rings.length) rings = [single];
    // Wände bis zur Traufe
    const L0 = lev(kb + kE);
    for (const r of rings) L0.raw.push(r);
    let F = null;
    const nx = -box.ay, ny = box.ax; // quer zum First
    for (let j = 1; j < n; j++) {
      const f = j / n;
      const k = kb + kE + j;
      if (type === 'hipped') {
        const d = f * hw;
        if (convex) {
          const q = insetConvex(single, d);
          if (!q) break;
          lev(k).raw.push(q);
        } else {
          F = F || G.poly2(rings, 'NonZero');
          const q = G.offset2(F, -d, 'Miter');
          if (q.isEmpty()) break;
          lev(k).cs.push(q);
        }
      } else {
        const w = (1 - f) * hw;
        if (convex) {
          const q = stripConvex(single, box.cx, box.cy, nx, ny, w);
          if (!q) break;
          lev(k).raw.push(q);
        } else {
          F = F || G.poly2(rings, 'NonZero');
          const L = box.long / 2 + 1;
          const strip = G.poly2([[
            [box.cx - box.ax * L - nx * w, box.cy - box.ay * L - ny * w],
            [box.cx + box.ax * L - nx * w, box.cy + box.ay * L - ny * w],
            [box.cx + box.ax * L + nx * w, box.cy + box.ay * L + ny * w],
            [box.cx - box.ax * L + nx * w, box.cy - box.ay * L + ny * w],
          ]]);
          const q = G.inter2(F, strip);
          if (q.isEmpty()) break;
          lev(k).cs.push(q);
        }
      }
    }
  }

  for (const b of bl) {
    const outer = b.outer.map((r) => orient(r, true));
    const inner = b.inner.map((r) => orient(r, false));
    const bb = bboxOf(outer.flat());
    const kb = ctx.baseLevel ? ctx.baseLevel(b, bb) : 0;
    stats.buildings++;
    // Umriss, der von Gebäudeteilen überdeckt wird: nur der Rest, flach
    if (!b.part && P && hitsPart(bb)) {
      const cs = G.diff2(G.poly2(outer.concat(inner), 'NonZero'), P);
      if (!cs.isEmpty()) {
        const kT = Math.max(1, Math.round(clampTop(b.h * vz) / G.LAYER));
        lev(kb + kT).cs.push(cs);
      }
      stats.partsCut++;
      continue;
    }
    const box = outer.length === 1 && !inner.length ? mabr(outer[0]) : mabr(outer.flat());
    // Dächer nur, wo man sie sieht: Haus mindestens 1 mm breit, keine Blockbildung (kleiner Maßstab)
    const plan = !agg && box && box.short >= ROOF_MIN_MM ? roofPlan(b, ctx.roofs || 'auto', box) : null;
    let kT = Math.max(1, Math.round(clampTop(b.h * vz) / G.LAYER));
    let kE = kT, n = 0, hw = 0;
    if (plan && box) {
      hw = box.short / 2; // halbe Breite in mm
      const hwM = hw / scale;
      let roofH = plan.height || hwM * Math.tan((plan.pitch * Math.PI) / 180);
      roofH = Math.min(Math.max(roofH, 1.2), SACRAL.has(b.kind) ? 25 : 9);
      let eave, total;
      if (b.src === 'height') { total = b.h; roofH = Math.min(roofH, total * 0.6); eave = total - roofH; }
      else if (b.src === 'levels') { eave = b.wall || b.h; total = eave + roofH; }
      else { eave = Math.max(2.8, b.h - 0.5 * roofH); total = eave + roofH; }
      const topMM = clampTop(total * vz);
      const eaveMM = Math.min(topMM, Math.max(Lr.bldMin, eave * vz));
      const kT2 = Math.max(1, Math.round(topMM / G.LAYER));
      const kE2 = Math.max(1, Math.round(eaveMM / G.LAYER));
      // Stufenbreite mindestens 0,06 mm, sonst wird das Dach zu fein
      const nMax = Math.floor(hw / 0.06);
      const n2 = Math.min(kT2 - kE2, nMax);
      if (n2 >= 2 && topMM < Lr.bldMax) { kT = kE2 + n2; kE = kE2; n = n2; }
      else kT = kT2;
    }
    if (!n) {
      const L = lev(kb + kT);
      for (const r of outer) L.raw.push(r);
      for (const r of inner) L.raw.push(r);
      continue;
    }
    stats.roofs++;
    // Einfacher Fall (konvexer Grundriss, nicht am Rand, kein Gelände): ein konvexer Körper aus
    // Wänden und First – wenige Dreiecke, glatte Dachflächen.
    // Mit Gelände nur, wenn das Haus mit Abstand ganz auf einer Geländestufe steht.
    const kU = ctx.baseLevel ? (ctx.uniformLevel ? ctx.uniformLevel(bb) : null) : 0;
    if (kU != null && !agg && outer.length === 1 && !inner.length && isConvex(outer[0]) && box.short >= minF * 1.2
      && (!ctx.inside || outer[0].every((q) => ctx.inside(q[0], q[1]))) && !(markerBox && boxHit(bb, markerBox, 0.3))) {
      hullCands.push({ ring: outer[0], box, kE, kT, type: plan.type, bb, kb: kU });
      continue;
    }
    // Sonst: Dach in 0,2-mm-Stufen aus Säulen (Wände bis zur Traufe inklusive)
    stats.roofsStepped++;
    stepRoof(outer.length === 1 && !inner.length ? outer[0] : null, outer.concat(inner), box, kE, kT, plan.type, kb);
  }

  // ---- Häuser mit Dachkörper: Überlappungen ausschließen ----
  const solids = [];
  if (hullCands.length) {
    const cell = 6;
    const grid = new Map();
    const keyOf = (i, j) => i * 100003 + j;
    hullCands.forEach((h, idx) => {
      for (let i = Math.floor(h.bb[0] / cell); i <= Math.floor(h.bb[2] / cell); i++) {
        for (let j = Math.floor(h.bb[1] / cell); j <= Math.floor(h.bb[3] / cell); j++) {
          const k = keyOf(i, j);
          if (!grid.has(k)) grid.set(k, []);
          grid.get(k).push(idx);
        }
      }
    });
    const bad = new Set();
    for (const list of grid.values()) {
      for (let a = 0; a < list.length; a++) {
        for (let b2 = a + 1; b2 < list.length; b2++) {
          const A = hullCands[list[a]], B = hullCands[list[b2]];
          if (!boxHit(A.bb, B.bb, 0)) continue;
          if (convexOverlap(A.ring, B.ring) > 0.01) { bad.add(list[a]); bad.add(list[b2]); }
        }
      }
    }
    hullCands.forEach((h, idx) => {
      if (bad.has(idx)) {
        // Überlappende Grundrisse: als Stufendach rechnen (Säulen vertragen Überlappung)
        stepRoof(h.ring, [], h.box, h.kE, h.kT, h.type, h.kb);
        stats.roofsStepped++;
        return;
      }
      const ring = insetConvex(h.ring, COL_GAP / 2) || h.ring;
      solids.push({ ring, ridge: ridgeOf(ring, h.box, h.type), kE: h.kE, kT: h.kT, kb: h.kb, foot: h.ring });
      stats.roofsSolid++;
    });
  }

  // ---- Stufen aufbereiten ----
  const ks = [...levels.keys()].sort((a, b) => b - a); // von oben nach unten
  const proc = new Map();
  // Bearbeitet eine Fläche; gibt Zwischenstände frei, die Eingabe bleibt erhalten.
  const tidy = (cs) => {
    let c = G.inter2(cs, MA);
    if (M && !M.isEmpty()) c = step(c, G.diff2(c, M), cs);
    if (agg && ctx.cutters && !ctx.cutters.isEmpty()) c = step(c, G.diff2(c, ctx.cutters), cs);
    // Blöcke (kleiner Maßstab): eckige Verbindungen – rechtwinklig wie Häuser und viel schneller
    c = step(c, G.opened(c, minF, 12, agg ? 'Miter' : 'Round'), cs);
    c = step(c, G.clean2(c, 0.3), cs);
    return c;
  };
  const step = (a, b, keep) => { if (a !== b && a !== keep) G.free(a); return b; };
  const levelCS = (L) => {
    const list = [L.raw.length ? G.poly2(L.raw, 'NonZero') : null, ...L.cs].filter((c) => c && !c.isEmpty());
    const u = G.union2(list);
    G.freeExcept([u], ...list);
    return u;
  };
  if (agg) {
    // Kleiner Maßstab: kumulative Flächen (alles mindestens so hoch wie Stufe k) zu Blöcken
    // zusammenfassen – Häuser leicht verbreitern, Lücken schließen, Straßen wieder ausschneiden.
    let cum = null;
    for (const k of ks) {
      const here = levelCS(levels.get(k));
      const nc = cum ? G.union2([cum, here]) : here;
      if (cum) G.freeExcept([nc], cum, here);
      cum = nc;
      // verbreitern und Lücken schließen in einem Zug: +(enlarge + close/2), dann −close/2
      let c = cum;
      if (agg.enlarge + agg.close / 2 > 0) c = G.offset2(cum, agg.enlarge + agg.close / 2, 'Miter');
      if (agg.close > 0) {
        const e = G.offset2(c, -agg.close / 2, 'Miter');
        const sm = G.simplify2(e, 0.005);
        if (e !== sm) G.free(e);
        c = step(c, sm, cum);
      }
      const t = tidy(c);
      if (c !== cum && c !== t) G.free(c);
      proc.set(k, t);
    }
  } else {
    for (const k of ks) {
      const cs = levelCS(levels.get(k));
      const t = tidy(cs);
      if (t !== cs) G.free(cs);
      proc.set(k, t);
    }
  }

  // ---- Säulen: höhere Stufen gewinnen, Fuge 0,01 mm; Häuser mit Dachkörper sind schon belegt ----
  const columns = [];
  const footCS = solids.length ? G.poly2(solids.map((h) => h.foot), 'NonZero') : null;
  let covered = footCS ? G.offset2(footCS, COL_GAP / 2, 'Miter') : null;
  let coveredCols = null; // nur Säulen, für die Oberflächen-Schätzung
  let trueLateral = 0;
  let prevK = null;
  const all = footCS ? [footCS] : [];
  // Bei Blockbildung sind die Stufen ineinander geschachtelt (jede höhere liegt in der tieferen):
  // dann ist das Belegte einfach die zuletzt bearbeitete Stufe, ohne Vereinigungen.
  const nested = !!agg && !footCS;
  for (const k of ks) {
    const Pk = proc.get(k);
    if (nested) {
      if (prevK != null && coveredCols) trueLateral += csPerimeter(coveredCols) * (prevK - k) * G.LAYER;
      if (Pk.isEmpty()) { prevK = k; continue; }
      const D = covered ? G.diff2(Pk, covered) : Pk;
      const D2 = G.clean2(D, 0.04);
      if (D2 !== D && D !== Pk) G.free(D);
      if (!D2.isEmpty()) columns.push({ cs: D2, k });
      const grown = G.offset2(Pk, COL_GAP, 'Miter');
      if (covered) G.free(covered);
      covered = grown;
      coveredCols = grown;
      all.length = 0;
      all.push(Pk);
      prevK = k;
      continue;
    }
    if (prevK != null && coveredCols) trueLateral += csPerimeter(coveredCols) * (prevK - k) * G.LAYER;
    if (Pk.isEmpty()) { prevK = k; continue; }
    const D = covered ? G.diff2(Pk, covered) : Pk;
    const D2 = G.clean2(D, 0.04);
    if (D2 !== D && D !== Pk) G.free(D);
    if (!D2.isEmpty()) columns.push({ cs: D2, k });
    all.push(Pk);
    const grown = G.offset2(Pk, COL_GAP, 'Miter');
    if (covered) {
      const nc = G.union2([covered, grown]);
      G.freeExcept([nc, coveredCols], covered);
      covered = nc;
    } else covered = grown;
    if (coveredCols) {
      const nc = G.union2([coveredCols, grown]);
      G.freeExcept([nc, covered], coveredCols, grown);
      coveredCols = nc;
    } else coveredCols = grown;
    prevK = k;
  }
  if (prevK != null && coveredCols) trueLateral += csPerimeter(coveredCols) * prevK * G.LAYER;
  const allCS = G.union2(all);
  stats.levels = ks.length;
  return { columns, solids, all: allCS, trueLateral, stats };
}

function boxHit(a, b, m = 0) {
  return a[0] < b[2] + m && b[0] < a[2] + m && a[1] < b[3] + m && b[1] < a[3] + m;
}

/** Überlappungsfläche zweier konvexer Polygone (beide gegen den Uhrzeigersinn). */
function convexOverlap(A, B) {
  let out = A;
  for (let i = 0, n = B.length; i < n && out.length >= 3; i++) {
    const a = B[i], b = B[(i + 1) % n];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 1e-12) continue;
    const nx = -(b[1] - a[1]) / L, ny = (b[0] - a[0]) / L;
    out = clipHalf(out, nx, ny, a[0] * nx + a[1] * ny);
  }
  return out.length >= 3 ? Math.abs(signedArea(out)) : 0;
}

/** First (Strecke) bzw. Spitze (ein Punkt) eines Daches über einem konvexen Grundriss. */
function ridgeOf(ring, box, type) {
  const { cx, cy, ax, ay, long, short } = box;
  let t0 = -Infinity, t1 = Infinity;
  for (let i = 0, n = ring.length; i < n; i++) {
    const a = ring[i], b = ring[(i + 1) % n];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 1e-12) continue;
    const nx = -(b[1] - a[1]) / L, ny = (b[0] - a[0]) / L;
    const f0 = (cx - a[0]) * nx + (cy - a[1]) * ny, fd = ax * nx + ay * ny;
    if (Math.abs(fd) < 1e-12) { if (f0 < 0) { t0 = 1; t1 = 0; } continue; }
    const t = -f0 / fd;
    if (fd > 0) t0 = Math.max(t0, t); else t1 = Math.min(t1, t);
  }
  if (!(t0 <= t1)) {
    // Mitte liegt außerhalb (sehr schiefe Form): Spitze im Schwerpunkt
    let sx = 0, sy = 0;
    for (const q of ring) { sx += q[0]; sy += q[1]; }
    return [[sx / ring.length, sy / ring.length]];
  }
  let a0 = t0, a1 = t1;
  if (type === 'hipped') {
    const hl = Math.max(0, long / 2 - short / 2);
    a0 = Math.max(t0, -hl);
    a1 = Math.min(t1, hl);
    if (a0 > a1) a0 = a1 = (t0 + t1) / 2;
  }
  if (a1 - a0 < 1e-6) return [[cx + ax * a0, cy + ay * a0]];
  return [[cx + ax * a0, cy + ay * a0], [cx + ax * a1, cy + ay * a1]];
}

function bboxOf(pts) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of pts) {
    if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0];
    if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1];
  }
  return [x0, y0, x1, y1];
}

/** Maßstabsabhängige Zusammenfassung zu Blöcken (null = keine). mpmm = Meter je Millimeter. */
export function aggregation(mpmm) {
  if (mpmm <= 11) return null;
  return {
    enlarge: Math.min(0.18, Math.max(0, (mpmm - 10) * 0.012)),
    close: Math.min(0.7, Math.max(0.15, (mpmm - 10) * 0.035)),
  };
}
