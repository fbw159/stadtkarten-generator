// shapes.js – Umrissformen (Quadrat, Rechteck, Kreis, Sechseck), Markierungen,
// Schlüssellöcher und Standfuß-Profil. Alles zentriert um (0, 0), Maße in mm.
import { poly2, rect2, circle2, union2, diff2, offset2, translate2, rotate2, empty2, wasm, track, clean2 } from './geo.js';

const SQ3 = Math.sqrt(3);

/** Maße ohne WASM: Innenbreite nach Abzug des Rahmens, Gesamthöhe, Punkte für die Kartenanzeige. */
export function shapeDims(shape, w, h, frame = 0) {
  if (shape === 'square') h = w;
  if (shape === 'circle') h = w;
  if (shape === 'hex') {
    const innerW = w - (frame * 4) / SQ3;
    return { outerW: w, outerH: (w * SQ3) / 2, innerW, innerH: (innerW * SQ3) / 2 };
  }
  return { outerW: w, outerH: h, innerW: w - 2 * frame, innerH: h - 2 * frame };
}

/** Umrisspunkte (für Kartenanzeige und Abfragebereich), gegen den Uhrzeigersinn. */
export function shapePoints(shape, w, h, corner = 0, n = 96) {
  if (shape === 'circle') {
    const r = w / 2;
    return Array.from({ length: n }, (_, i) => [r * Math.cos((2 * Math.PI * i) / n), r * Math.sin((2 * Math.PI * i) / n)]);
  }
  if (shape === 'hex') {
    const R = w / 2;
    return Array.from({ length: 6 }, (_, i) => [R * Math.cos((Math.PI / 3) * i), R * Math.sin((Math.PI / 3) * i)]);
  }
  if (shape === 'square') h = w;
  return [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]];
}

/** Umriss als Fläche. corner = Eckenradius (Quadrat/Rechteck/Sechseck). */
export function outline(shape, w, h, corner = 0) {
  if (shape === 'circle') return circle2(w / 2, 360);
  if (shape === 'square') h = w;
  let cs;
  if (shape === 'hex') cs = poly2([shapePoints('hex', w, h)]);
  else cs = rect2(w, h);
  if (corner > 0.05) {
    const r = Math.min(corner, Math.min(w, h) / 4);
    cs = offset2(offset2(cs, -r, 'Miter'), r, 'Round', 64);
  }
  return cs;
}

/** Umriss um d nach innen versetzen (konvexe Formen: Ecken bleiben scharf bzw. Radius - d). */
export function inset(cs, d) {
  if (d <= 0) return cs;
  return offset2(cs, -d, 'Miter');
}

/** Ring zwischen Außenkontur O (um a nach innen) und Innenkontur I (um b nach außen). */
export function ring(O, I, a = 0, b = 0) {
  const o = a > 0 ? offset2(O, -a, 'Round', 48) : O;
  const i = b > 0 ? offset2(I, b, 'Round', 48) : I;
  return diff2(o, i);
}

// ---------------------------------------------------------------------------
// Markierungen
// ---------------------------------------------------------------------------
/** Markierungsform mit Breite `size`, Mittelpunkt (bzw. Spitze beim Pin) im Ursprung. */
export function markerShape(kind, size) {
  if (kind === 'star') {
    const pts = [];
    const ro = size / 2, ri = ro * 0.46;
    for (let i = 0; i < 10; i++) {
      const a = Math.PI / 2 + (i * Math.PI) / 5;
      const r = i % 2 ? ri : ro;
      pts.push([r * Math.cos(a), r * Math.sin(a)]);
    }
    return poly2([pts]);
  }
  if (kind === 'dot') return circle2(size / 2, 64);
  if (kind === 'pin') {
    const r = size / 2;
    const head = circle2(r, 64, 0, r * 1.9);
    const tip = circle2(0.25, 12, 0, 0.25);
    const body = track(wasm().CrossSection.hull([head, tip]));
    return diff2(body, circle2(r * 0.42, 48, 0, r * 1.9));
  }
  // Herz (klassische Parameterkurve), Mittelpunkt = Mitte des Umrechtecks
  const pts = [];
  const n = 96;
  for (let i = 0; i < n; i++) {
    const t = (2 * Math.PI * i) / n;
    const x = 16 * Math.sin(t) ** 3;
    const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
    pts.push([x, y]);
  }
  const k = size / 32;
  const ys = pts.map((p) => p[1]);
  const cy = (Math.max(...ys) + Math.min(...ys)) / 2;
  return poly2([pts.map(([x, y]) => [x * k, (y - cy) * k])]);
}

// ---------------------------------------------------------------------------
// Schlüssellöcher (Rückseite liegt auf dem Druckbett, Schlitz zeigt zur Oberkante)
// ---------------------------------------------------------------------------
export const KEYHOLE = { head: 8.6, slot: 4.4, travel: 9, entry: 1.8, channel: 4.8, ceiling: 1.6 };

function stadium(width, length) {
  // Langloch von (0,0) bis (0,length), Breite width
  const r = width / 2;
  return union2([circle2(r, 48, 0, 0), circle2(r, 48, 0, length), rect2(width, length, 0, length / 2)]);
}

/** Profil der Eintrittsebene (Kopfloch + schmaler Schlitz) bzw. des Kanals dahinter. */
export function keyholeProfile(kind, cx, cy, rotDeg = 0) {
  const K = KEYHOLE;
  let cs = kind === 'entry'
    ? union2([circle2(K.head / 2, 48), stadium(K.slot, K.travel)])
    : stadium(K.head, K.travel);
  if (rotDeg) cs = rotate2(cs, rotDeg);
  return translate2(cs, cx, cy);
}

// ---------------------------------------------------------------------------
// Standfuß: Seitenprofil (x = Tiefe von vorn nach hinten, y = Höhe)
// ---------------------------------------------------------------------------
/**
 * Maße von Standfüßen und Ständer (mm). Die Nut sitzt 26 mm hinter der Vorderkante, der Fuß reicht
 * 50 mm dahinter: Eine 200-mm-Karte hat bei 12° Neigung ihren Schwerpunkt etwa 21 mm hinter der
 * Nut, es bleiben also fast 30 mm Reserve gegen Umkippen nach hinten (Version 1.0/1.1: 30 mm Fuß
 * hinter der Nut, nur 9 mm Reserve – ein quadratisches Modell ist im Probedruck umgefallen).
 * Die Nutwände sind 14 mm hoch (vorher 10 mm). CRADLE_FRONT: vordere Kante des Kreis-Ständers, wenn
 * unten Text steht – der Text sitzt dann kleiner darüber.
 */
export const FOOT = { length: 76, slotAt: 26, floor: 3, base: 4.5, wall: 3.2, depth: 14, clr: 0.3 };
export const CRADLE_FRONT = 6;

export function footProfile({ slotW, tilt = 12, depth = FOOT.depth, front = depth, floor = FOOT.floor, wall = FOOT.wall, length = FOOT.length, base = FOOT.base, slotAt = FOOT.slotAt }) {
  const b = (tilt * Math.PI) / 180;
  const u = [Math.sin(b), Math.cos(b)]; // Schlitzachse (nach hinten geneigt)
  const n = [Math.cos(b), -Math.sin(b)]; // quer zum Schlitz
  const xs = slotAt, ys = floor;
  const P = (s, t) => [xs + n[0] * s + u[0] * t, ys + n[1] * s + u[1] * t];
  const half = slotW / 2 + wall;
  const block = poly2([[P(-half, -floor), P(half, -floor), P(half, depth), P(-half, depth)]]);
  const foot = rect2(length, base, length / 2, base / 2);
  let body = track(wasm().CrossSection.hull([block, foot]));
  // Vordere Nutwand wahlweise niedriger als die hintere (Standard: gleich hoch)
  if (front < depth) body = diff2(body, poly2([[P(-length - 20, front), P(-slotW / 2, front), P(-slotW / 2, depth + 40), P(-length - 20, depth + 40)]]));
  // Ecken runden
  body = offset2(offset2(body, -1.6, 'Round', 32), 1.6, 'Round', 32);
  // Unterseite wieder gerade abschneiden (Rundung darf nicht unter y = 0 reichen)
  body = diff2(body, rect2(length * 3, 10, length / 2, -5));
  const slot = poly2([[P(-slotW / 2, 0), P(slotW / 2, 0), P(slotW / 2, depth + 40), P(-slotW / 2, depth + 40)]]);
  // winzige Reststücke aus den Schnitten entfernen
  const prof = clean2(diff2(body, slot), 0.05);
  return { prof, slotBase: [xs, ys], axis: u, across: n };
}

/**
 * Ständer für runde Karten: ein Fuß mit gebogener Nut, die dem Kreisrand folgt. Die Karte steht
 * um `tilt` nach hinten geneigt und taucht überall `depth` mm tief in die Nut ein.
 * R = Außenradius der Karte (mm), slotW = Nutbreite (Kartendicke + Spiel).
 * Rückgabe: { m: Manifold in Millimetern (Unterseite z = 0, Länge entlang x), length, height }.
 */
export function cradleSolid({ R, slotW, tilt = 12, depth = FOOT.depth, front = depth, floor = FOOT.floor, wall = FOOT.wall, footLen = FOOT.length, base = FOOT.base, clr = FOOT.clr, slotAt = FOOT.slotAt }) {
  const W = wasm();
  const b = (tilt * Math.PI) / 180;
  const u = [Math.sin(b), Math.cos(b)], n = [Math.cos(b), -Math.sin(b)];
  const Ri = R - depth; // bis hierhin reicht der Ständer an die Kartenmitte heran
  const Lb = Math.min(110, Math.max(40, 0.9 * R), 1.8 * Ri);
  const Rc = R + clr; // Mittelpunkt der Nut über dem Nutgrund
  const tTop = Rc - Math.sqrt(Ri * Ri - (Lb / 2) ** 2); // Höhe der Bogenenden über dem Nutgrund
  const tmax = tTop + 1.5;
  // Seitenprofil (x = Tiefe von vorn nach hinten, y = Höhe), wie beim Standfuß, nur höher
  const xs = slotAt, ys = floor;
  const P = (s, t) => [xs + n[0] * s + u[0] * t, ys + n[1] * s + u[1] * t];
  const half = slotW / 2 + wall;
  const block = poly2([[P(-half, -floor), P(half, -floor), P(half, tmax), P(-half, tmax)]]);
  const foot = rect2(footLen, base, footLen / 2, base / 2);
  let body = track(W.CrossSection.hull([block, foot]));
  body = offset2(offset2(body, -1.6, 'Round', 32), 1.6, 'Round', 32);
  body = diff2(body, rect2(footLen * 3, 10, footLen / 2, -5));
  // Profil entlang x extrudieren: (x, y, z) -> (z - Lb/2, x, y)
  let m = track(body.extrude(Lb));
  m = track(m.warp((v) => { const x = v[0], y = v[1], z = v[2]; v[0] = z - Lb / 2; v[1] = x; v[2] = y; }));
  // Achse der Karte (Plattennormale) in Weltkoordinaten: (0, n0, n1); Mitte der Nut
  const C = [0, xs + u[0] * Rc, ys + u[1] * Rc];
  const rotX = -(90 + tilt);
  const longLen = 4 * (half + 40);
  const inner = track(track(W.Manifold.cylinder(longLen, Ri, Ri, 256, true).rotate([rotX, 0, 0])).translate(C));
  const groove = track(track(W.Manifold.cylinder(slotW, Rc, Rc, 512, true).rotate([rotX, 0, 0])).translate(C));
  m = track(m.subtract(inner));
  m = track(m.subtract(groove));
  // Vordere Nutwand niedriger (nur `front` mm über den Rand), der untere Text sitzt darüber:
  // Zylinder mit Radius R − front über alles vor der Nut (auch die schräge Vorderseite bis zum Fuß)
  if (front < depth) {
    // endet 0,5 mm in der Nut statt genau auf ihrer Vorderfläche (gleiche Ebenen ergeben Splitter)
    const s0 = -(footLen + half + 10), s1 = -slotW / 2 + 0.5, sm = (s0 + s1) / 2;
    const Rf = R - front;
    const cut = track(track(W.Manifold.cylinder(s1 - s0, Rf, Rf, 512, true).rotate([rotX, 0, 0])).translate([C[0], C[1] + n[0] * sm, C[2] + n[1] * sm]));
    m = track(m.subtract(cut));
  }
  const bb = m.boundingBox();
  // center/up/normal: Lage der Karte im Ständer (für Ansichten und Tests)
  return { m, length: Lb, height: bb.max[2], depth: bb.max[1] - bb.min[1], center: C, up: [0, u[0], u[1]], normal: [0, n[0], n[1]], front };
}

export { empty2 };
