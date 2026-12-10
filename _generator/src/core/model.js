// model.js – baut aus OSM-Daten und Einstellungen die druckfertigen Teile.
//
// Aufbau (Z nach oben, Rückseite liegt auf dem Druckbett):
//   0 … base                 Sockelplatte (Rückseite mit eingeprägtem Quellenhinweis)
//   base … base+water        Wasser (liegt tiefer als das Land)
//   base … base+land = S0    Land (überall, wo kein sichtbares Wasser ist, auch unter Brücken)
//   S0 … S0+x                Straßen, Bahn, Grün, Gebäude, Markierung – nebeneinander, ohne Überschneidung
//   0 … Zf                   Rahmen (einteilig) mit Schrift obenauf
// Alle Höhen sind Vielfache von 0,2 mm; Farben wechseln nur an Schichtgrenzen.

import * as G from './geo.js';
import { makeProjection, extractFeatures } from './features.js';
import { coastWater } from './coast.js';
import { textStraight, textArc, hasFont } from './text.js';
import { shapeDims, shapePoints, outline, inset, ring, markerShape, keyholeProfile, KEYHOLE, footProfile } from './shapes.js';
import { layerFilaments, swapEstimate, towerEstimate, flushMatrix, BED, EXCLUDE } from './checks.js';

export const VERSION = '1.0';

export const DEFAULTS = {
  name: 'Rostock',
  center: { lat: 54.0887, lon: 12.1405 },
  rotation: 0,
  shape: 'square',
  width: 200,
  height: 160,
  corner: 2,
  groundWidth: 1500,
  frame: { mode: 'integrated', width: 14, above: 3.4, clearance: 0.3, ledge: 4, ledgeT: 1.6, ribs: true, interference: 0.15 },
  mount: { keyholes: true, feet: false, tilt: 12, footWidth: 16 },
  text: { top: 'ROSTOCK', bottom: '', font: 'fira-xb', cap: 0, spacing: 0.3 },
  marker: { enabled: false, kind: 'heart', lat: null, lon: null, size: 7, height: 4.0 },
  back: { enabled: true, custom: '' },
  layers: {
    base: 2.4, water: 0.4, land: 0.8, road: 0.4, roadMode: 'raised', rail: 0.4, green: 0.4,
    bldScale: 2.0, bldMin: 0.6, bldMax: 14, defaultHeight: 10, textRaise: 0.6, capT: 0.6,
  },
  include: {
    buildings: true, roads: true, footways: false, service: true, rail: true, tram: false,
    water: true, sea: 'auto', streams: true, ditches: false, green: true, piers: true,
  },
  roadFactor: 1.0,
  minFeature: 0.5,
  slots: { base: 1, land: 1, water: 2, roads: 3, rail: 3, green: 4, buildings: 1, marker: 1, markerCap: 3, frame: 1, text: 3, feet: 1 },
  filaments: [
    { color: '#FFFFFF', label: 'Weiß' },
    { color: '#0086D6', label: 'Cyan' },
    { color: '#545454', label: 'Dunkelgrau' },
    { color: '#3F8E43', label: 'Grün' },
  ],
};

// Höhen exakt auf 0,2 mm (Division statt Multiplikation: 3 * 0.2 wäre 0.6000000000000001)
const q2 = (v) => Math.max(0, Math.round(v * 5) / 5);
const r2 = (v) => Math.round(v * 100) / 100;

function deepMerge(base, over) {
  const out = Array.isArray(base) ? base.slice() : { ...base };
  if (!over) return out;
  for (const k of Object.keys(over)) {
    const v = over[k];
    if (v && typeof v === 'object' && !Array.isArray(v) && base && typeof base[k] === 'object' && !Array.isArray(base[k])) out[k] = deepMerge(base[k], v);
    else if (v !== undefined) out[k] = v;
  }
  return out;
}

export function withDefaults(p) {
  return deepMerge(DEFAULTS, p || {});
}

// ---------------------------------------------------------------------------
// Planung ohne WASM (für die Kartenanzeige und den Datenabruf)
// ---------------------------------------------------------------------------
export function planGeometry(pIn) {
  const p = withDefaults(pIn);
  const fw = p.frame.mode === 'none' ? 0 : p.frame.width;
  const d = shapeDims(p.shape, p.width, p.height, fw);
  const scale = d.innerW / p.groundWidth; // mm je m
  const proj = makeProjection(p.center.lat, p.center.lon, p.rotation, scale);
  const toLL = (pts) => pts.map(([x, y]) => proj.toLatLon(x, y));
  const innerPts = shapePoints(p.shape, d.innerW, d.innerH);
  const outerPts = shapePoints(p.shape, d.outerW, d.outerH);
  const m = Math.max(6, 0.05 * d.innerW);
  const hw = d.innerW / 2 + m, hh = d.innerH / 2 + m;
  const corners = toLL([[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]]);
  const lats = corners.map((c) => c[0]), lons = corners.map((c) => c[1]);
  const bbox = [Math.min(...lats), Math.min(...lons), Math.max(...lats), Math.max(...lons)];
  const groundH = d.innerH / scale;
  return {
    params: p, dims: d, scale, ratio: Math.round(1000 / scale), proj,
    groundW: p.groundWidth, groundH,
    inner: toLL(innerPts), outer: toLL(outerPts), bbox,
    upArrow: toLL([[0, d.innerH / 2 * 0.82], [0, d.innerH / 2 * 1.0]]),
  };
}

/** Prüft, ob gespeicherte Daten den nötigen Bereich abdecken. */
export function bboxCovers(have, need) {
  return have && have[0] <= need[0] && have[1] <= need[1] && have[2] >= need[2] && have[3] >= need[3];
}

// ---------------------------------------------------------------------------
// Konturen sammeln (Außenringe gegen, Innenringe im Uhrzeigersinn) -> eine Vereinigung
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
  const a = signedArea(r);
  return (a > 0) === ccw ? r : r.slice().reverse();
}

function addAreas(list, out) {
  for (const a of list) {
    for (const r of a.outer) out.push(orient(r, true));
    for (const r of a.inner) out.push(orient(r, false));
  }
  return out;
}

function discPts(x, y, r) {
  const n = r < 0.6 ? 8 : r < 1.5 ? 12 : 16;
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = (2 * Math.PI * i) / n;
    pts.push([x + r * Math.cos(a), y + r * Math.sin(a)]);
  }
  return pts;
}

function addStrokes(lines, out) {
  for (const { pts, w } of lines) {
    const r = w / 2;
    const n = pts.length;
    for (let i = 0; i + 1 < n; i++) {
      const [ax, ay] = pts[i], [bx, by] = pts[i + 1];
      const dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy);
      if (L < 1e-9) continue;
      const nx = (-dy / L) * r, ny = (dx / L) * r;
      out.push([[ax - nx, ay - ny], [bx - nx, by - ny], [bx + nx, by + ny], [ax + nx, ay + ny]]);
    }
    // Rundungen an Enden und Knicken > 8°
    for (let i = 0; i < n; i++) {
      let need = i === 0 || i === n - 1;
      if (!need) {
        const a = pts[i - 1], b = pts[i], c = pts[i + 1];
        const u1 = [b[0] - a[0], b[1] - a[1]], u2 = [c[0] - b[0], c[1] - b[1]];
        const l1 = Math.hypot(...u1), l2 = Math.hypot(...u2);
        if (l1 > 1e-9 && l2 > 1e-9) {
          const cos = (u1[0] * u2[0] + u1[1] * u2[1]) / (l1 * l2);
          need = cos < Math.cos((8 * Math.PI) / 180);
        }
      }
      if (need) out.push(discPts(pts[i][0], pts[i][1], r));
    }
  }
  return out;
}

function containedIn(cs, region, tol = 1e-3) {
  if (cs.isEmpty()) return true;
  return G.diff2(cs, region).area() <= tol * Math.max(1, cs.area());
}

// ---------------------------------------------------------------------------
// Rahmen (Scheibenstapel mit 45°-Fasen in 0,2-mm-Stufen) und Schlüssellöcher
// ---------------------------------------------------------------------------
function frameStack(O, I, Zf, opt) {
  const { chamferBottom = 0.4, chamferTop = 0.6, keyholes = [], ribs = null, ribZ = [0, 0], ledge = null } = opt;
  const cuts = new Set([0, Zf]);
  const nb = Math.round(chamferBottom / G.LAYER), nt = Math.round(chamferTop / G.LAYER);
  for (let i = 0; i <= nb; i++) cuts.add(r2(i * G.LAYER));
  for (let i = 0; i <= nt; i++) cuts.add(r2(Zf - i * G.LAYER));
  if (keyholes.length) { cuts.add(KEYHOLE.entry); cuts.add(KEYHOLE.channel); }
  if (ribs) { cuts.add(r2(ribZ[0])); cuts.add(r2(ribZ[1])); }
  if (ledge) cuts.add(r2(ledge.t));
  const zs = [...cuts].filter((z) => z >= 0 && z <= Zf).sort((a, b) => a - b);
  const entry = keyholes.length ? G.union2(keyholes.map((k) => keyholeProfile('entry', k.x, k.y))) : null;
  const chan = keyholes.length ? G.union2(keyholes.map((k) => keyholeProfile('channel', k.x, k.y))) : null;
  const stack = [];
  for (let i = 0; i + 1 < zs.length; i++) {
    const z0 = zs[i], z1 = zs[i + 1], zm = (z0 + z1) / 2;
    let a = 0, b = 0;
    if (zm < chamberEnd(chamferBottom)) a = chamferBottom - zm; // Fase unten außen
    if (zm > Zf - chamferTop) { a = Math.max(a, zm - (Zf - chamferTop)); b = zm - (Zf - chamferTop); }
    let cs = ring(O, I, a, b);
    if (ribs && zm > ribZ[0] && zm < ribZ[1]) cs = G.union2([cs, ribs]);
    if (ledge && zm < ledge.t) cs = G.union2([cs, ledge.cs]);
    if (entry && zm < KEYHOLE.entry) cs = G.diff2(cs, entry);
    else if (chan && zm < KEYHOLE.channel) cs = G.diff2(cs, chan);
    stack.push([z0, z1, cs]);
  }
  return G.stack3(stack);
}

function chamberEnd(c) {
  return c;
}

/** Zwei Schlüssellöcher im Rahmenband suchen (links und rechts, möglichst weit oben). */
function findKeyholes(O, I, shape, dims, fw) {
  const band = G.offset2(ring(O, I), -1.6, 'Round', 24); // mindestens 1,6 mm Wand ringsum
  const res = [];
  const H = dims.outerH, Wd = dims.outerW;
  for (const side of [-1, 1]) {
    let found = null;
    // von oben nach unten, von außen nach innen suchen
    const xs = [];
    for (let dx = fw * 0.5; dx <= fw * 2.5; dx += 0.5) xs.push(side * (Wd / 2 - dx));
    const yTop = H / 2 - 4, yMin = shape === 'circle' || shape === 'hex' ? -2 : H * 0.05;
    for (let y = yTop; y >= yMin && !found; y -= 1) {
      for (const x of xs) {
        const ch = keyholeProfile('channel', x, y - KEYHOLE.travel);
        if (containedIn(ch, band, 1e-4)) { found = { x, y: y - KEYHOLE.travel }; break; }
      }
    }
    if (found) res.push(found);
  }
  return res.length === 2 ? res : [];
}

/** Rippen (Klemmnasen) auf der Innenkante der Rahmenöffnung. */
function ribShapes(shape, dims, I, prot) {
  const rb = 1.0;
  const pts = [];
  const a = dims.innerW / 2, b = dims.innerH / 2;
  if (shape === 'circle') {
    for (let k = 0; k < 8; k++) {
      const t = ((22.5 + 45 * k) * Math.PI) / 180;
      pts.push([a * Math.cos(t), a * Math.sin(t), Math.cos(t), Math.sin(t)]);
    }
  } else if (shape === 'hex') {
    const ap = b; // Innenhöhe/2 = Apothem
    for (let k = 0; k < 6; k++) {
      const t = ((30 + 60 * k) * Math.PI) / 180;
      pts.push([ap * Math.cos(t), ap * Math.sin(t), Math.cos(t), Math.sin(t)]);
    }
  } else {
    for (const s of [-0.5, 0.5]) {
      pts.push([s * a, b, 0, 1], [s * a, -b, 0, -1], [a, s * b, 1, 0], [-a, s * b, -1, 0]);
    }
  }
  return G.union2(pts.map(([x, y, nx, ny]) => G.circle2(rb, 24, x + nx * (rb - prot), y + ny * (rb - prot))));
}

// ---------------------------------------------------------------------------
// Schrift auf dem Rahmen
// ---------------------------------------------------------------------------
function frameText(txt, where, p, O, I, dims, fw, warnings) {
  if (!txt || !txt.trim()) return null;
  txt = txt.trim();
  const font = p.text.font;
  if (!hasFont(font)) { warnings.push('Schrift nicht geladen – Text entfällt'); return null; }
  const ct = p.layers.capT;
  const marg = ct + 0.5;
  const flat = ring(O, I, marg, marg);
  const bandW = fw - 2 * marg;
  if (bandW < 3) { warnings.push('Rahmen zu schmal für Text'); return null; }
  let cap = Math.min(p.text.cap > 0 ? p.text.cap : 99, bandW * 0.62);
  const top = where === 'top';
  let cs = null, missing = [];
  for (let iter = 0; iter < 14; iter++) {
    if (p.shape === 'circle') {
      const rMid = (dims.outerW / 2 + dims.innerW / 2) / 2;
      const maxAng = 150;
      const t = textArc(txt, font, cap, rMid, top ? 90 : 270, !top, p.text.spacing);
      missing = t.missing;
      if (t.angle > maxAng) { cap *= Math.max(0.5, maxAng / t.angle) * 0.98; continue; }
      cs = t.cs;
    } else {
      let maxLen, cy;
      if (p.shape === 'hex') {
        const sideIn = dims.innerW / 2;
        maxLen = sideIn + fw * 0.35;
        cy = (dims.outerH / 2 + dims.innerH / 2) / 2;
      } else {
        maxLen = dims.innerW * 0.94;
        cy = (dims.outerH / 2 + dims.innerH / 2) / 2;
      }
      const t = textStraight(txt, font, cap, 0, 0, p.text.spacing);
      missing = t.missing;
      if (t.cs.isEmpty()) return null;
      const b = G.bounds2(t.cs);
      const w = b[2] - b[0];
      if (w > maxLen) { cap *= Math.max(0.5, maxLen / w) * 0.98; continue; }
      // senkrecht nach Umriss (inkl. Unterlängen) mittig ins Band setzen
      const mid = (b[1] + b[3]) / 2;
      cs = G.translate2(t.cs, 0, (top ? cy : -cy) - mid);
    }
    if (!cs || cs.isEmpty()) return null;
    if (containedIn(cs, flat, 0.002)) break;
    cap *= 0.92;
    cs = null;
  }
  if (missing.length) warnings.push(`Zeichen fehlen in der Schrift und werden weggelassen: ${missing.join(' ')}`);
  if (!cs) { warnings.push(`Text „${txt}“ passt nicht auf den Rahmen`); return null; }
  if (cap < 3.5) warnings.push(`Text „${txt}“ ist sehr klein (Versalhöhe ${cap.toFixed(1)} mm) – kürzer fassen oder Rahmen breiter machen`);
  cs = G.inter2(cs, flat);
  const thin = G.thinArea(cs, 0.42);
  if (thin > Math.max(1.5, 0.03 * cs.area())) warnings.push(`Text „${txt}“ hat feine Stellen unter 0,42 mm (${thin.toFixed(1)} mm²) – fettere Schrift oder größer wählen`);
  return { cs, cap };
}

// ---------------------------------------------------------------------------
// Rückseite: Quellenhinweis spiegelverkehrt eingeprägt
// ---------------------------------------------------------------------------
function backText(lines, region, warnings) {
  const L = lines.filter((s) => s && s.trim());
  if (!L.length || !hasFont('fira-b')) return null;
  const b = G.bounds2(region);
  const maxW = (b[2] - b[0]) * 0.8;
  let cap = 3.2;
  for (let iter = 0; iter < 10; iter++) {
    const parts = [];
    let widest = 0;
    const lh = cap * 1.75;
    L.forEach((s, i) => {
      const t = textStraight(s, 'fira-b', cap, 0, ((L.length - 1) / 2 - i) * lh, 0.15);
      if (!t.cs.isEmpty()) { parts.push(t.cs); widest = Math.max(widest, t.width); }
    });
    if (widest > maxW && cap > 1.6) { cap *= Math.max(0.6, maxW / widest) * 0.97; continue; }
    let cs = G.union2(parts);
    const cb = G.bounds2(cs);
    cs = G.translate2(cs, (b[0] + b[2]) / 2 - (cb[0] + cb[2]) / 2, (b[1] + b[3]) / 2 - (cb[1] + cb[3]) / 2);
    cs = G.mirrorX2(cs);
    const cb2 = G.bounds2(cs);
    cs = G.translate2(cs, (b[0] + b[2]) / 2 - (cb2[0] + cb2[2]) / 2, 0);
    if (!containedIn(cs, region, 0.001)) { cap *= 0.85; continue; }
    return cs;
  }
  warnings.push('Rückseitentext passt nicht und entfällt');
  return null;
}

// ---------------------------------------------------------------------------
// Plattenbelegung (P1S: 256 × 256 mm, gesperrte Ecke vorne links, Reinigungsturm)
// ---------------------------------------------------------------------------
function rectsHit(a, b, gap = 0) {
  return a[0] < b[2] + gap && b[0] < a[2] + gap && a[1] < b[3] + gap && b[1] < a[3] + gap;
}

function inExclude(r) {
  return r[0] < EXCLUDE[0] && r[1] < EXCLUDE[1];
}

function placeOne(bw, bh, tower) {
  const cands = [];
  for (let x0 = 2; x0 + bw <= BED - 2; x0 += 2) {
    for (let y0 = 2; y0 + bh <= BED - 2; y0 += 2) cands.push([x0, y0]);
  }
  const cx = BED / 2, cy = BED / 2;
  cands.sort((a, b) => Math.hypot(a[0] + bw / 2 - cx, a[1] + bh / 2 - cy) - Math.hypot(b[0] + bw / 2 - cx, b[1] + bh / 2 - cy));
  for (const [x0, y0] of cands) {
    const r = [x0, y0, x0 + bw, y0 + bh];
    if (inExclude(r)) continue;
    if (!tower) return { obj: r, tower: null };
    // inkl. Rand (Brim) und Reserve, falls Bambu Studio den Turm tiefer rechnet
    const tw = tower.width + 4, td = Math.ceil(tower.depth * 1.4) + 6;
    let best = null;
    for (let tx = 2; tx + tw <= BED - 2; tx += 2) {
      for (let ty = 2; ty + td <= BED - 2; ty += 2) {
        const t = [tx, ty, tx + tw, ty + td];
        if (inExclude(t) || rectsHit(t, r, 3)) continue;
        const d = Math.hypot(tx + tw / 2 - (r[0] + r[2]) / 2, ty + td / 2 - (r[1] + r[3]) / 2);
        if (!best || d < best.d) best = { t, d };
      }
    }
    if (best) return { obj: r, tower: [best.t[0] + 2, best.t[1] + 2, best.t[0] + 2 + tower.width, best.t[1] + 2 + tower.depth] };
  }
  return null;
}

// ---------------------------------------------------------------------------
// Hauptfunktion
// ---------------------------------------------------------------------------
export function buildModel(osm, pIn, progress = () => {}) {
  const t0 = Date.now();
  const p = withDefaults(pIn);
  const warnings = [];
  const Lr = p.layers;
  const plan = planGeometry(p);
  const { proj, scale, dims } = plan;
  const mode = p.frame.mode;
  const fw = mode === 'none' ? 0 : p.frame.width;
  const minF = p.minFeature;

  // Höhen
  const base = q2(Lr.base), S0 = q2(Lr.base + Lr.land), Wt = q2(Lr.base + Lr.water);
  const raise = q2(Lr.textRaise) || 0.6;
  if (Wt > S0) warnings.push('Wasser ist höher als das Land eingestellt');

  progress('Umrisse', 0.02);
  const O = outline(p.shape, p.width, p.height, p.corner);
  const I = mode === 'none' ? O : inset(O, fw);
  const T = mode === 'separate' ? inset(I, p.frame.clearance) : null;
  const MA = mode === 'separate' ? T : I;
  const maB = G.bounds2(MA);

  // ---- Merkmale ----
  progress('Daten einordnen', 0.05);
  const workBox = [maB[0] - 2, maB[1] - 2, maB[2] + 2, maB[3] + 2];
  const F = osm ? extractFeatures(osm, proj, workBox, { ...p.include, roadFactor: p.roadFactor, defaultHeight: Lr.defaultHeight }) : null;
  const counts = F ? F.counts : {};

  // ---- Gebäude ----
  progress('Gebäude', 0.12);
  const groups = new Map();
  let B_all = G.empty2();
  if (F && p.include.buildings !== false && F.buildings.length) {
    const parts = F.buildings.filter((b) => b.part);
    const P = parts.length ? G.poly2(addAreas(parts, []), 'NonZero') : null;
    const hq = (hm) => Math.max(G.LAYER, q2(Math.min(Lr.bldMax, Math.max(Lr.bldMin, hm * scale * Lr.bldScale))));
    for (const b of F.buildings) {
      const k = hq(b.h).toFixed(1);
      if (!groups.has(k)) groups.set(k, { h: +k, outl: [], part: [] });
      (b.part ? groups.get(k).part : groups.get(k).outl).push(b);
    }
    const all = [];
    for (const g of groups.values()) {
      let cs = g.outl.length ? G.poly2(addAreas(g.outl, []), 'NonZero') : G.empty2();
      if (P) cs = G.diff2(cs, P);
      if (g.part.length) cs = G.union2([cs, G.poly2(addAreas(g.part, []), 'NonZero')]);
      g.cs = G.inter2(cs, MA);
      if (!g.cs.isEmpty()) all.push(g.cs);
    }
    B_all = G.union2(all);
  }

  // ---- Markierung ----
  let M = G.empty2();
  let markerPos = null;
  if (p.marker.enabled) {
    const lat = p.marker.lat != null ? p.marker.lat : p.center.lat;
    const lon = p.marker.lon != null ? p.marker.lon : p.center.lon;
    markerPos = proj.toMM(lat, lon);
    let m = G.translate2(markerShape(p.marker.kind, p.marker.size), markerPos[0], markerPos[1]);
    if (!containedIn(m, G.offset2(MA, -0.8), 1e-3)) {
      warnings.push('Markierung liegt am oder außerhalb des Kartenrands – sie wird abgeschnitten');
      m = G.inter2(m, G.offset2(MA, -0.8));
    }
    M = m;
  }
  // Gebäude druckgerecht: Markierung aussparen, alles unter minFeature entfernen und
  // Höhenstufen ohne Berührung staffeln (höhere gewinnen, 0,01 mm Fuge). So entstehen
  // keine Punktkontakte zwischen Körpern, die das Netz mit Nullflächen-Dreiecken belasten.
  if (groups.size) {
    const all = [];
    const sorted = [...groups.values()].filter((g) => g.cs).sort((a, b) => b.h - a.h);
    let covered = null;
    for (const g of sorted) {
      if (!M.isEmpty()) g.cs = G.swap(g.cs, G.diff2(g.cs, M));
      let o = G.opened(g.cs, minF);
      g.cs = G.swap(g.cs, o);
      g.cs = G.swap(g.cs, G.clean2(g.cs, 0.3));
      if (covered && !g.cs.isEmpty()) {
        const a0 = g.cs.area();
        g.cs = G.swap(g.cs, G.diff2(g.cs, covered));
        if (g.cs.area() < a0 - 1e-3) {
          g.cs = G.swap(g.cs, G.opened(g.cs, minF * 0.8));
          g.cs = G.swap(g.cs, G.clean2(g.cs, 0.3));
        }
      }
      if (g.cs.isEmpty()) continue;
      all.push(g.cs);
      const grown = G.offset2(g.cs, 0.01, 'Miter');
      if (covered) {
        const nc = G.union2([covered, grown]);
        G.freeExcept([nc], covered, grown);
        covered = nc;
      } else covered = grown;
    }
    G.freeExcept(all, covered);
    const nb = G.union2(all);
    G.freeExcept([nb, ...all], B_all);
    B_all = nb;
  }

  // ---- Straßen und Bahn ----
  progress('Straßen', 0.25);
  let roads = G.empty2(), rail = G.empty2();
  if (F && p.include.roads !== false && (F.roads.length || F.roadAreas.length)) {
    const c = addStrokes(F.roads, []);
    addAreas(F.roadAreas, c);
    const raw = G.poly2(c, 'NonZero');
    roads = G.inter2(raw, MA);
    G.free(raw);
    roads = G.swap(roads, G.diff2(roads, B_all));
    roads = G.swap(roads, G.diff2(roads, M));
    roads = G.swap(roads, G.opened(roads, Math.min(0.45, minF * 0.9)));
    roads = G.swap(roads, G.clean2(roads, 0.15));
    // Glätten kann Kanten um wenige µm verschieben: Gebäude und Markierung nochmals abziehen
    roads = G.swap(roads, G.diff2(roads, B_all));
    roads = G.swap(roads, G.diff2(roads, M));
  }
  if (F && F.rail.length) {
    rail = G.inter2(G.poly2(addStrokes(F.rail, []), 'NonZero'), MA);
    const higher = G.union2([B_all, roads, M]);
    rail = G.diff2(rail, higher);
    rail = G.clean2(G.opened(rail, 0.4), 0.15);
    rail = G.diff2(rail, higher);
  }
  const surface = G.union2([B_all, roads, rail, M]);

  // ---- Wasser ----
  progress('Wasser und Küste', 0.4);
  let water = G.empty2();
  let seaInfo = null;
  if (F && p.include.water !== false) {
    const c = addAreas(F.waterAreas, []);
    addStrokes(F.waterLines, c);
    water = c.length ? G.poly2(c, 'NonZero') : G.empty2();
    if (p.include.sea !== 'off' && F.coast.length) {
      const box = [maB[0] - 3, maB[1] - 3, maB[2] + 3, maB[3] + 3];
      const cw = coastWater(F.coast, box);
      for (const pr of new Set(cw.problems)) warnings.push(pr);
      let sea = cw.fullBox ? G.rect2(box[2] - box[0], box[3] - box[1], (box[0] + box[2]) / 2, (box[1] + box[3]) / 2) : G.poly2(cw.water, 'NonZero');
      if (cw.islands.length) sea = G.diff2(sea, G.poly2(cw.islands, 'NonZero'));
      if (p.include.sea === 'invert') sea = G.diff2(G.rect2(box[2] - box[0], box[3] - box[1], (box[0] + box[2]) / 2, (box[1] + box[3]) / 2), sea);
      seaInfo = { pieces: cw.water.length, islands: cw.islands.length };
      water = G.union2([water, sea]);
    }
    water = G.inter2(water, MA);
    if (F.piers.length || F.pierLines.length) {
      const pc = addAreas(F.piers, []);
      addStrokes(F.pierLines, pc);
      water = G.diff2(water, G.poly2(pc, 'NonZero'));
    }
  }
  let waterVis = G.diff2(water, surface);
  waterVis = G.inter2(G.diff2(G.printable(waterVis, minF, 0.2), surface), MA);
  // winzige Landreste zwischen Wasserflächen dem Wasser zuschlagen (Fläche bleibt lückenlos geteilt)
  const land = G.clean2(G.diff2(MA, waterVis), 0.12);
  waterVis = G.diff2(MA, land);

  // ---- Grün ----
  progress('Grünflächen', 0.5);
  let green = G.empty2();
  if (F && p.include.green !== false && F.green.length) {
    green = G.inter2(G.poly2(addAreas(F.green, []), 'NonZero'), MA);
    green = G.diff2(G.diff2(green, waterVis), surface);
    green = G.clean2(G.opened(green, Math.max(0.6, minF)), 0.8);
    green = G.diff2(G.diff2(green, waterVis), surface);
  }

  // ---- Rückseitentext ----
  let backCS = null;
  if (p.back.enabled) {
    const c = proj.toLatLon(0, 0);
    const lines = ['Kartendaten © OpenStreetMap-Mitwirkende (ODbL)', `${fmtCoord(c[0], c[1])}  ·  Maßstab 1:${fmtInt(plan.ratio)}`];
    if (p.back.custom && p.back.custom.trim()) lines.push(p.back.custom.trim());
    let region = G.offset2(MA, -4, 'Round');
    if (mode === 'separate') region = G.inter2(region, G.offset2(I, -(p.frame.ledge + 3), 'Round'));
    backCS = backText(lines, region, warnings);
  }

  // ---- 3D-Teile der Karte ----
  progress('Körper erzeugen', 0.6);
  const parts = [];
  const add = (key, name, slot, mesh, ranges) => {
    if (!mesh || mesh.isEmpty()) return;
    parts.push({ key, name, slot, mesh: G.tidy3(mesh), ranges });
  };
  const engraveDepth = 0.6;
  {
    const st = [];
    const chamfer = mode === 'integrated' ? 0 : 0.4;
    const cuts = [0, 0.2, 0.4, engraveDepth, base].filter((z, i, a) => a.indexOf(z) === i && z <= base).sort((a, b) => a - b);
    for (let i = 0; i + 1 < cuts.length; i++) {
      const z0 = cuts[i], z1 = cuts[i + 1], zm = (z0 + z1) / 2;
      let cs = zm < chamfer ? G.offset2(MA, -(chamfer - zm), 'Round', 48) : MA;
      if (backCS && zm < engraveDepth) cs = G.diff2(cs, backCS);
      st.push([z0, z1, cs]);
    }
    add('base', 'Sockel', p.slots.base, G.stack3(st), [[0, base]]);
  }
  if (p.layers.roadMode === 'engraved' && !roads.isEmpty()) {
    const zg = q2(S0 - Lr.road);
    add('land', 'Land', p.slots.land, G.stack3([[base, zg, land], [zg, S0, G.diff2(land, roads)]]), [[base, S0]]);
  } else {
    add('land', 'Land', p.slots.land, G.slab(land, base, S0), [[base, S0]]);
  }
  add('water', 'Wasser', p.slots.water, G.slab(waterVis, base, Wt), [[base, Wt]]);
  if (p.layers.roadMode !== 'engraved') add('roads', 'Straßen', p.slots.roads, G.slab(roads, S0, q2(S0 + Lr.road)), [[S0, q2(S0 + Lr.road)]]);
  add('rail', 'Bahn', p.slots.rail, G.slab(rail, S0, q2(S0 + Lr.rail)), [[S0, q2(S0 + Lr.rail)]]);
  add('green', 'Grün', p.slots.green, G.slab(green, S0, q2(S0 + Lr.green)), [[S0, q2(S0 + Lr.green)]]);
  {
    const ms = [], rg = [];
    for (const g of groups.values()) {
      if (!g.cs || g.cs.isEmpty()) continue;
      ms.push(G.slab(g.cs, S0, r2(S0 + g.h)));
      rg.push([S0, r2(S0 + g.h)]);
    }
    progress('Gebäude zusammensetzen', 0.7);
    add('buildings', 'Gebäude', p.slots.buildings, G.compose3(ms), rg);
  }
  let markerTop = null;
  if (!M.isEmpty()) {
    markerTop = q2(S0 + p.marker.height);
    const capT = q2(Lr.capT);
    if (p.slots.markerCap !== p.slots.marker && markerTop - capT > S0 + 0.2) {
      add('marker', 'Markierung', p.slots.marker, G.slab(M, S0, markerTop - capT), [[S0, markerTop - capT]]);
      add('markerCap', 'Markierung oben', p.slots.markerCap, G.slab(M, markerTop - capT, markerTop), [[markerTop - capT, markerTop]]);
    } else {
      add('marker', 'Markierung', p.slots.markerCap, G.slab(M, S0, markerTop), [[S0, markerTop]]);
    }
  }

  // ---- Rahmen, Schrift, Halterung ----
  progress('Rahmen', 0.8);
  const frameParts = [];
  let Zf = 0, keyholes = [];
  let textInfo = {};
  if (mode !== 'none') {
    const ledgeT = mode === 'separate' ? q2(p.frame.ledgeT) : 0;
    Zf = q2(ledgeT + S0 + p.frame.above);
    if (p.mount.keyholes) {
      if (Zf < KEYHOLE.channel + KEYHOLE.ceiling) warnings.push('Rahmen zu flach für Schlüssellöcher (mind. 6,4 mm) – Schlüssellöcher entfallen');
      else {
        keyholes = findKeyholes(O, I, p.shape, dims, fw);
        if (!keyholes.length) warnings.push('Rahmen zu schmal für Schlüssellöcher (Rahmenbreite ab etwa 13 mm) – Schlüssellöcher entfallen');
      }
    }
    let ribs = null, ribZ = [0, 0], ledge = null;
    if (mode === 'separate') {
      ledge = { t: ledgeT, cs: G.diff2(I, G.offset2(I, -p.frame.ledge, 'Miter')) };
      if (p.frame.ribs) {
        ribs = ribShapes(p.shape, dims, I, p.frame.clearance + p.frame.interference);
        ribZ = [ledgeT, q2(Zf - 1.2)];
      }
    }
    const frame = frameStack(O, I, Zf, { chamferBottom: 0.4, chamferTop: Lr.capT, keyholes, ribs, ribZ, ledge });
    frameParts.push({ key: 'frame', name: 'Rahmen', slot: p.slots.frame, mesh: G.tidy3(frame), ranges: [[0, Zf]] });
    const tt = [];
    for (const where of ['top', 'bottom']) {
      const r = frameText(p.text[where], where, p, O, I, dims, fw, warnings);
      if (r) { tt.push(r.cs); textInfo[where] = r.cap; }
    }
    if (tt.length) {
      frameParts.push({ key: 'text', name: 'Schrift', slot: p.slots.text, mesh: G.tidy3(G.slab(G.union2(tt), Zf, q2(Zf + raise))), ranges: [[Zf, q2(Zf + raise)]] });
    }
  }

  // Standfüße
  const feet = [];
  let footSlot = null;
  if (mode !== 'none' && p.mount.feet) {
    const thick = Zf + (p.text.bottom && p.text.bottom.trim() ? raise : 0);
    footSlot = r2(thick + 0.3);
    const fp = footProfile({ slotW: footSlot, tilt: p.mount.tilt });
    const m = G.tidy3(G.slab(fp.prof, 0, q2(p.mount.footWidth)));
    for (const nm of ['Standfuß 1', 'Standfuß 2']) feet.push({ key: 'foot', name: nm, slot: p.slots.feet, mesh: m, ranges: [[0, q2(p.mount.footWidth)]] });
  }

  // ---- Objekte und Platten ----
  progress('Platten belegen', 0.88);
  const title = (p.name || 'Stadtkarte').trim() || 'Stadtkarte';
  const plates = [];
  if (mode === 'integrated') {
    plates.push({ name: 'Stadtkarte', objects: [{ name: `Stadtkarte ${title}`, parts: parts.concat(frameParts) }] });
    if (feet.length) plates.push({ name: 'Standfüße', objects: feet.map((f) => ({ name: f.name, parts: [f] })) });
  } else if (mode === 'separate') {
    plates.push({ name: 'Kartenplatte', objects: [{ name: `Kartenplatte ${title}`, parts }] });
    plates.push({ name: 'Rahmen', objects: [{ name: `Rahmen ${title}`, parts: frameParts }] });
    if (feet.length) plates.push({ name: 'Standfüße', objects: feet.map((f) => ({ name: f.name, parts: [f] })) });
  } else {
    plates.push({ name: 'Kartenplatte', objects: [{ name: `Kartenplatte ${title}`, parts }] });
  }

  const colors = p.filaments.map((f) => f.color);
  const flush = flushMatrix(colors);
  for (const pl of plates) {
    const ps = pl.objects.flatMap((o) => o.parts);
    for (const o of pl.objects) o.bbox = G.bbox3(G.union3(o.parts.map((q) => q.mesh)));
    const lf = layerFilaments(ps);
    const sw = swapEstimate(lf, flush, colors.length);
    const multi = sw.maxColorsInLayer > 1;
    const tw = multi ? towerEstimate(sw.perLayer) : null;
    pl.layers = lf.map((s) => [...s]);
    pl.swaps = sw;
    pl.tower = tw;
    pl.primeTower = multi;
    layoutPlate(pl, warnings);
  }

  // Vorschau-Zusammenbau (Produkt): Kartenplatte im Rahmen
  const assembled = [];
  if (mode === 'separate') {
    for (const q of parts) assembled.push({ ...q, offset: [0, 0, q2(p.frame.ledgeT)] });
    for (const q of frameParts) assembled.push({ ...q, offset: [0, 0, 0] });
  } else {
    for (const q of parts.concat(frameParts)) assembled.push({ ...q, offset: [0, 0, 0] });
  }

  const ms = Date.now() - t0;
  const meta = {
    version: VERSION,
    scale, ratio: plan.ratio, groundW: plan.groundW, groundH: r2(plan.groundH),
    dims: { outerW: r2(dims.outerW), outerH: r2(dims.outerH), innerW: r2(dims.innerW), innerH: r2(dims.innerH) },
    heights: { base, water: Wt, land: S0, frame: Zf, markerTop, footSlot },
    keyholes: keyholes.length, text: textInfo, counts, sea: seaInfo,
    marker: markerPos, ms,
  };
  return { plates, assembled, meta, warnings, params: p, plan: { bbox: plan.bbox } };
}

function layoutPlate(pl, warnings) {
  const main = pl.objects.find((o) => o.main) || pl.objects[0];
  const bw = main.bbox[3] - main.bbox[0], bh = main.bbox[4] - main.bbox[1];
  const tower = pl.primeTower ? pl.tower : null;
  let pos = placeOne(bw, bh, tower);
  if (!pos && tower) {
    warnings.push(`Platte „${pl.name}“: Kein Platz für den Reinigungsturm (${tower.width} × ${tower.depth} mm) neben dem Objekt – Karte kleiner wählen oder weniger Farben je Schicht. Der Turm ist in der Projektdatei ausgeschaltet.`);
    pl.primeTower = false;
    pl.towerBlocked = true;
    pos = placeOne(bw, bh, null);
  }
  if (!pos) {
    warnings.push(`Platte „${pl.name}“: Objekt (${bw.toFixed(0)} × ${bh.toFixed(0)} mm) passt nicht auf die Platte – der P1S hat 256 × 256 mm mit gesperrter Ecke vorne links (18 × 28 mm), also höchstens etwa 236 mm Kantenlänge.`);
    pos = { obj: [(BED - bw) / 2, (BED - bh) / 2, (BED + bw) / 2, (BED + bh) / 2], tower: null };
  }
  main.x = (pos.obj[0] + pos.obj[2]) / 2;
  main.y = (pos.obj[1] + pos.obj[3]) / 2;
  pl.towerPos = pos.tower;
  // weitere Objekte: innerhalb der Rahmenöffnung oder daneben
  const others = pl.objects.filter((o) => o !== main);
  if (!others.length) return;
  if (others.every((o) => o.inside)) {
    // Füße liegend in der Öffnung des Rahmens, übereinander
    let y = main.y - ((others.length - 1) * ((others[0].bbox[4] - others[0].bbox[1]) + 6)) / 2;
    for (const o of others) {
      o.x = main.x;
      o.y = y;
      y += (o.bbox[4] - o.bbox[1]) + 6;
    }
    return;
  }
  // Füße-Platte: nebeneinander mittig
  const tot = others.reduce((s, o) => s + (o.bbox[3] - o.bbox[0]), 0) + 8 * (others.length - 1);
  let x = BED / 2 - tot / 2;
  if (main === pl.objects[0] && others.length === pl.objects.length - 1) {
    // alle Objekte gleichrangig (Füße): main ist der erste Fuß
    const all = pl.objects;
    const tot2 = all.reduce((s, o) => s + (o.bbox[3] - o.bbox[0]), 0) + 8 * (all.length - 1);
    x = BED / 2 - tot2 / 2;
    for (const o of all) {
      const w = o.bbox[3] - o.bbox[0];
      o.x = x + w / 2;
      o.y = BED / 2;
      x += w + 8;
    }
  }
}

export function fmtCoord(lat, lon) {
  const f = (v, pos, neg) => {
    const a = Math.abs(v);
    let d = Math.floor(a), m = Math.floor((a - d) * 60), s = Math.round(((a - d) * 60 - m) * 60);
    if (s === 60) { s = 0; m += 1; }
    if (m === 60) { m = 0; d += 1; }
    return `${d}°${String(m).padStart(2, '0')}'${String(s).padStart(2, '0')}"${v >= 0 ? pos : neg}`;
  };
  return `${f(lat, 'N', 'S')} ${f(lon, 'O', 'W')}`;
}

function fmtInt(n) {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}
