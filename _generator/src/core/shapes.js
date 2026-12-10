// shapes.js – Umrissformen (Quadrat, Rechteck, Kreis, Sechseck), Markierungen,
// Schlüssellöcher und Standfuß-Profil. Alles zentriert um (0, 0), Maße in mm.
import { poly2, rect2, circle2, union2, diff2, offset2, translate2, rotate2, empty2, wasm, track } from './geo.js';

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
export function footProfile({ slotW, tilt = 12, depth = 10, floor = 3, wall = 3.2, length = 56, base = 4.5 }) {
  const b = (tilt * Math.PI) / 180;
  const u = [Math.sin(b), Math.cos(b)]; // Schlitzachse (nach hinten geneigt)
  const n = [Math.cos(b), -Math.sin(b)]; // quer zum Schlitz
  const xs = length * 0.46, ys = floor;
  const P = (s, t) => [xs + n[0] * s + u[0] * t, ys + n[1] * s + u[1] * t];
  const half = slotW / 2 + wall;
  const block = poly2([[P(-half, -floor), P(half, -floor), P(half, depth), P(-half, depth)]]);
  const foot = rect2(length, base, length / 2, base / 2);
  let body = track(wasm().CrossSection.hull([block, foot]));
  // Ecken runden
  body = offset2(offset2(body, -1.6, 'Round', 32), 1.6, 'Round', 32);
  // Unterseite wieder gerade abschneiden (Rundung darf nicht unter y = 0 reichen)
  body = diff2(body, rect2(length * 3, 10, length / 2, -5));
  const slot = poly2([[P(-slotW / 2, 0), P(slotW / 2, 0), P(slotW / 2, depth + 40), P(-slotW / 2, depth + 40)]]);
  const prof = diff2(body, slot);
  return { prof, slotBase: [xs, ys], axis: u, across: n };
}

export { empty2 };
