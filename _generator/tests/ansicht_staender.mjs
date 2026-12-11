// Ansicht von vorn: Karte im Ständer (Kreis) bzw. auf den Standfüßen, um zu prüfen, ob der
// untere Text lesbar bleibt. Aufruf: node tests/ansicht_staender.mjs '<params-json>' bild.png [Testdaten]
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { setup } from './lib.mjs';
import { parseOverpass } from '../src/core/osm.js';
import { buildModel, planGeometry } from '../src/core/model.js';
import { meshArrays } from '../src/core/geo.js';
import { FOOT } from '../src/core/shapes.js';

await setup();
const params = JSON.parse(process.argv[2] || '{}');
const out = process.argv[3] || 'out/ansicht_staender.png';
const osm = parseOverpass(fs.readFileSync(process.argv[4] || 'tests/fixtures/synth_rostock.json', 'utf8'));
const res = buildModel(osm, params, () => {});
const p = res.params;
const m = res.meta;
const tilt = (p.mount.tilt * Math.PI) / 180;

// Karte: alle Teile der Kartenplatte bzw. des einteiligen Modells (ohne Füße)
const mapParts = res.assembled;
const thick = m.heights.footSlot - 0.3;
const R = m.dims.outerW / 2;
// Lage der Nut wie in shapes.js
const xs = FOOT.slotAt, ys = FOOT.floor;
const up = [0, Math.sin(tilt), Math.cos(tilt)]; // Kartenoben im Ständer
const nrm = [0, Math.cos(tilt), -Math.sin(tilt)]; // nach hinten
const isCircle = p.shape === 'circle';
const Hh = isCircle ? R : m.dims.outerH / 2;
const C = [0, xs + up[1] * (Hh + FOOT.clr), ys + up[2] * (Hh + FOOT.clr)];
const footParts = res.plates.flatMap((pl) => pl.objects.flatMap((o) => o.parts)).filter((q) => q.key === 'foot');

const tris = []; // [ax,ay,az,bx,by,bz,cx,cy,cz, r,g,b]
const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const colOf = (slot) => hex(p.filaments[(slot || 1) - 1].color);
function addMesh(mesh, color, tf) {
  const { positions: P, indices: I } = meshArrays(mesh);
  for (let t = 0; t < I.length; t += 3) {
    const v = [];
    for (let k = 0; k < 3; k++) { const i = I[t + k] * 3; v.push(...tf(P[i], P[i + 1], P[i + 2])); }
    tris.push([...v, ...color]);
  }
}
// Karte: x bleibt, y (oben auf der Karte) entlang `up`, z (Dicke) nach vorn (−nrm), Dicke mittig in der Nut
// (NUR_STAENDER=1: nur Ständer bzw. Füße, schräg von vorn links)
const only = !!process.env.NUR_STAENDER;
for (const q of only ? [] : mapParts) {
  const oz = (q.offset && q.offset[2]) || 0;
  addMesh(q.mesh, colOf(q.slot), (x, y, z) => {
    const zz = z + oz - thick / 2;
    return [C[0] + x, C[1] + up[1] * y - nrm[1] * zz, C[2] + up[2] * y - nrm[2] * zz];
  });
}
// Schwerpunkt der Karte (gleiche Dichte) gegenüber der Fußfläche: Reserve nach hinten und vorn
{
  let V = 0, cy = 0, cz = 0;
  for (const t of tris) {
    const v = (t[0] * (t[4] * t[8] - t[5] * t[7]) - t[1] * (t[3] * t[8] - t[5] * t[6]) + t[2] * (t[3] * t[7] - t[4] * t[6])) / 6;
    V += v; cy += v * (t[1] + t[4] + t[7]) / 4; cz += v * (t[2] + t[5] + t[8]) / 4;
  }
  cy /= V; cz /= V;
  console.log(`Schwerpunkt der Karte: ${cy.toFixed(1)} mm hinter der Fußvorderkante, ${cz.toFixed(1)} mm hoch; Fuß reicht bis ${FOOT.length} mm → Reserve nach hinten ${(FOOT.length - 1.6 - cy).toFixed(1)} mm, Kippwinkel ${(Math.atan2(FOOT.length - 1.6 - cy, cz) * 180 / Math.PI).toFixed(1)}°`);
}
// Ständer bzw. zwei Füße (Füße: Profil liegt in x/y, Breite in z → aufstellen, links und rechts)
const standCol = [150, 165, 178];
if (isCircle) addMesh(footParts[0].mesh, standCol, (x, y, z) => [x, y, z]);
else {
  const fw = p.mount.footWidth;
  // Füße ganz außen auf der flachen Unterkante, neben dem Text
  const half = (p.shape === 'hex' ? m.dims.outerW / 4 : m.dims.outerW / 2) - p.corner - fw / 2 - 2;
  const at = [-half, half];
  for (const cx of at) addMesh(footParts[0].mesh, standCol, (x, y, z) => [cx + z - fw / 2, x, y]);
}

// Ansicht: orthografisch von vorn, leicht von oben (Erhebung e)
const e = ((only ? 35 : 12) * Math.PI) / 180;
const az = ((only ? 30 : 0) * Math.PI) / 180;
if (az) for (const t of tris) for (let k = 0; k < 9; k += 3) { const x = t[k], y = t[k + 1]; t[k] = x * Math.cos(az) - y * Math.sin(az); t[k + 1] = x * Math.sin(az) + y * Math.cos(az); }
const S = 4; // Pixel je mm
let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
const proj = (x, y, z) => [x, y * Math.sin(e) + z * Math.cos(e), y * Math.cos(e) - z * Math.sin(e)];
for (const t of tris) for (let k = 0; k < 9; k += 3) { const [sx, sy] = proj(t[k], t[k + 1], t[k + 2]); x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy); }
const W = Math.ceil((x1 - x0) * S) + 20, H = Math.ceil((y1 - y0) * S) + 20;
const zb = new Float32Array(W * H).fill(Infinity);
const img = Buffer.alloc(W * H * 3, 255);
const L = (() => { const v = [-0.35, -0.75, 0.55]; const n = Math.hypot(...v); return v.map((a) => a / n); })();
for (const t of tris) {
  const a = proj(t[0], t[1], t[2]), b = proj(t[3], t[4], t[5]), c = proj(t[6], t[7], t[8]);
  const ux = t[3] - t[0], uy = t[4] - t[1], uz = t[5] - t[2], vx = t[6] - t[0], vy = t[7] - t[1], vz = t[8] - t[2];
  let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
  const sh = 0.38 + 0.62 * Math.max(0, nx * L[0] + ny * L[1] + nz * L[2]);
  const P = [a, b, c].map(([sx, sy, d]) => [(sx - x0) * S + 10, (y1 - sy) * S + 10, d]);
  const d = (P[1][1] - P[2][1]) * (P[0][0] - P[2][0]) + (P[2][0] - P[1][0]) * (P[0][1] - P[2][1]);
  if (Math.abs(d) < 1e-9) continue;
  const i0 = Math.max(0, Math.floor(Math.min(P[0][0], P[1][0], P[2][0]))), i1 = Math.min(W - 1, Math.ceil(Math.max(P[0][0], P[1][0], P[2][0])));
  const j0 = Math.max(0, Math.floor(Math.min(P[0][1], P[1][1], P[2][1]))), j1 = Math.min(H - 1, Math.ceil(Math.max(P[0][1], P[1][1], P[2][1])));
  for (let j = j0; j <= j1; j++) {
    for (let i = i0; i <= i1; i++) {
      const px = i + 0.5, py = j + 0.5;
      const l1 = ((P[1][1] - P[2][1]) * (px - P[2][0]) + (P[2][0] - P[1][0]) * (py - P[2][1])) / d;
      const l2 = ((P[2][1] - P[0][1]) * (px - P[2][0]) + (P[0][0] - P[2][0]) * (py - P[2][1])) / d;
      const l3 = 1 - l1 - l2;
      if (l1 < -1e-6 || l2 < -1e-6 || l3 < -1e-6) continue;
      const z = l1 * P[0][2] + l2 * P[1][2] + l3 * P[2][2];
      const k = j * W + i;
      if (z < zb[k]) { zb[k] = z; for (let q = 0; q < 3; q++) img[k * 3 + q] = Math.min(255, Math.round(t[9 + q] * sh)); }
    }
  }
}
fs.writeFileSync('/tmp/ansicht.rgb', img);
execFileSync('python3', ['-c', `from PIL import Image; Image.frombytes('RGB',(${W},${H}),open('/tmp/ansicht.rgb','rb').read()).save('${out}')`]);
console.log('Ansicht', out, W, 'x', H, '| vordere Kante', m.standFront, 'mm | Nut', m.heights.footSlot, 'mm | Hinweise', JSON.stringify(res.warnings));
