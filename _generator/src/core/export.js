// export.js – Prüfbericht, STL-Einzelteile und Bambu-Projekt aus dem Bauergebnis.
import { zipSync, strToU8 } from 'fflate';
import * as G from './geo.js';
import { meshCheck, flushMatrix, fixDegenerates, DENSITY, SWAP_SECONDS, START_SECONDS } from './checks.js';
import { writeSTL } from './stl.js';
import { writeProject } from './b3mf.js';

export function safeName(s) {
  const gross = s.toUpperCase() === s;
  s = s.replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, gross ? 'SS' : 'ss')
    .replace(/Ä/g, gross ? 'AE' : 'Ae').replace(/Ö/g, gross ? 'OE' : 'Oe').replace(/Ü/g, gross ? 'UE' : 'Ue');
  return s.normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^_+|_+$/g, '');
}

export function cleanArrays(m) {
  const a = G.meshArrays(m);
  a.flipped = fixDegenerates(a.positions, a.indices);
  return a;
}

/** Netze aller Teile berechnen (einmal je Bauergebnis). */
export function meshesOf(result) {
  if (result._meshes) return result._meshes;
  const cache = new Map();
  for (const pl of result.plates) {
    for (const o of pl.objects) {
      for (const p of o.parts) {
        if (!cache.has(p.mesh)) cache.set(p.mesh, cleanArrays(p.mesh));
        p.arrays = cache.get(p.mesh);
      }
    }
  }
  for (const a of result.assembled || []) {
    if (!cache.has(a.mesh)) cache.set(a.mesh, cleanArrays(a.mesh));
    a.arrays = cache.get(a.mesh);
  }
  result._meshes = cache;
  return cache;
}

/** Prüfbericht: Netze, Überschneidungen, Filamente, Platten, Richtwerte. */
export function makeReport(result) {
  meshesOf(result);
  const p = result.params;
  const fils = p.filaments;
  const issues = [];
  const plates = [];
  for (const [pi, pl] of result.plates.entries()) {
    const pr = { index: pi + 1, name: pl.name, objects: [], primeTower: pl.primeTower, tower: pl.tower, towerPos: pl.towerPos, swaps: pl.swaps.swaps, maxColorsInLayer: pl.swaps.maxColorsInLayer };
    const volByFil = {};
    let height = 0;
    for (const o of pl.objects) {
      const orep = { name: o.name, size: [o.bbox[3] - o.bbox[0], o.bbox[4] - o.bbox[1], o.bbox[5] - o.bbox[2]].map((v) => Math.round(v * 10) / 10), pos: [Math.round(o.x * 10) / 10, Math.round(o.y * 10) / 10], parts: [] };
      height = Math.max(height, o.bbox[5]);
      let sum = 0;
      for (const part of o.parts) {
        const c = meshCheck(part.arrays.positions, part.arrays.indices);
        const vol = G.vol3(part.mesh);
        sum += vol;
        volByFil[part.slot] = (volByFil[part.slot] || 0) + vol;
        const r = { name: part.name, filament: part.slot, volume_cm3: Math.round(vol / 10) / 100, triangles: c.triangles, bodies: c.bodies, openEdges: c.openEdges, dupEdges: c.dupEdges, invertedBodies: c.invertedBodies, slivers: c.slivers, degenerate: c.degenerate };
        orep.parts.push(r);
        if (c.openEdges || c.dupEdges) issues.push(`${o.name}/${part.name}: Netz nicht geschlossen`);
        if (c.invertedBodies) issues.push(`${o.name}/${part.name}: Körper mit nach innen zeigenden Flächen`);
        if (c.slivers) issues.push(`${o.name}/${part.name}: ${c.slivers} Splitterkörper`);
        if (vol <= 0) issues.push(`${o.name}/${part.name}: Volumen <= 0`);
        if (part.slot < 1 || part.slot > fils.length) issues.push(`${o.name}/${part.name}: Filament ${part.slot} existiert nicht`);
      }
      if (o.parts.length > 1) {
        const u = G.union3(o.parts.map((q) => q.mesh));
        const uv = G.vol3(u);
        o.union = u;
        orep.volume_cm3 = Math.round(uv / 10) / 100;
        orep.overlap_mm3 = Math.round((sum - uv) * 1000) / 1000;
        if (Math.abs(uv - sum) > 0.5) issues.push(`${o.name}: Teile überschneiden sich (${((sum - uv) / 1000).toFixed(3)} cm³)`);
      } else {
        orep.volume_cm3 = Math.round(sum / 10) / 100;
      }
      pr.objects.push(orep);
    }
    pr.height = Math.round(height * 10) / 10;
    pr.layers = Math.ceil(height / 0.2 - 1e-6);
    pr.volumeByFilament_cm3 = Object.fromEntries(Object.entries(volByFil).map(([k, v]) => [k, Math.round(v / 10) / 100]));
    const flush = flushMatrix(fils.map((f) => f.color));
    pr.purge_g = Math.round(pl.swaps.purgeMM3 * DENSITY * 1e-3 * 10) / 10;
    // Richtwerte, kalibriert am PrusaSlicer-Testschnitt (p1s_pruefprofil.ini, 15 % Füllung):
    // Material = Dichte × (0,236 × Volumen + 0,554 mm × Oberfläche), Zeit aus Volumen, Oberfläche, Schichten
    let V = 0, SA = 0;
    for (const o of pl.objects) {
      const arr = o.union ? (o.unionArrays || (o.unionArrays = cleanArrays(o.union))) : o.parts[0].arrays;
      V += o.parts.reduce((s2, q) => s2 + G.vol3(q.mesh), 0);
      // Säulenfugen (Gebäude, Geländestufen) schließt der Slicer – ihre Wände zählen nicht
      const sa = surfaceArea(arr);
      SA += Math.max(sa * 0.5, sa + o.parts.reduce((s2, q) => s2 + (q.saCorr || 0), 0));
    }
    pr.surface_mm2 = Math.round(SA);
    pr.model_g = Math.round(DENSITY * 1e-3 * (0.2362 * V + 0.5535 * SA));
    pr.tower_g = pl.primeTower && pl.tower ? pl.tower.g : 0;
    pr.material_g = Math.round(pr.model_g + pr.purge_g + pr.tower_g);
    const printS = Math.max(0, -0.01443 * V + 0.1434 * SA + 5.27 * pr.layers);
    pr.time_s = Math.round(START_SECONDS + printS + pl.swaps.swaps * SWAP_SECONDS + (pl.primeTower && pl.tower ? pl.tower.s : 0));
    pr.flushMatrix = flush;
    plates.push(pr);
  }
  return {
    generator: 'Stadtkarten-Generator', version: result.meta.version, created: new Date().toISOString(),
    title: p.name, scale: `1:${result.meta.ratio}`, meta: result.meta,
    filaments: fils.map((f, i) => ({ slot: i + 1, color: f.color, label: f.label, kind: f.kind || 'PLA' })),
    plates, warnings: result.warnings, issues,
  };
}

function surfaceArea(a) {
  const P = a.positions, I = a.indices;
  let s = 0;
  for (let t = 0; t < I.length; t += 3) {
    const i0 = I[t] * 3, i1 = I[t + 1] * 3, i2 = I[t + 2] * 3;
    const ux = P[i1] - P[i0], uy = P[i1 + 1] - P[i0 + 1], uz = P[i1 + 2] - P[i0 + 2];
    const vx = P[i2] - P[i0], vy = P[i2 + 1] - P[i0 + 1], vz = P[i2 + 2] - P[i0 + 2];
    s += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
  }
  return s;
}

/** STL-Einzelteile (Objektkoordinaten, Unterkante z = 0) und einfarbige Komplettdateien. */
export function makeStlFiles(result) {
  meshesOf(result);
  const out = {};
  const fils = result.params.filaments;
  for (const pl of result.plates) {
    for (const o of pl.objects) {
      const z0 = o.bbox[2];
      for (const part of o.parts) {
        const lab = fils[part.slot - 1] ? fils[part.slot - 1].label : 'F' + part.slot;
        const name = `${safeName(o.name)}__${safeName(part.name)}__F${part.slot}-${safeName(lab)}.stl`;
        out[name] = writeSTL([{ ...part.arrays, offset: [0, 0, -z0] }]);
      }
      if (o.parts.length > 1) {
        const u = o.union || (o.union = G.union3(o.parts.map((q) => q.mesh)));
        const a = o.unionArrays || (o.unionArrays = cleanArrays(u));
        out[`${safeName(o.name)}__komplett_einfarbig.stl`] = writeSTL([{ ...a, offset: [0, 0, -z0] }]);
      }
    }
  }
  return out;
}

export function zipFiles(files, level = 6) {
  const z = {};
  for (const [k, v] of Object.entries(files)) z[k] = typeof v === 'string' ? strToU8(v) : v;
  return zipSync(z, { level });
}

/** Bambu-Studio-Projekt. thumbs: [[png512, png128]] je Platte oder null. */
export function make3mf(result, thumbs = null) {
  meshesOf(result);
  const p = result.params;
  const plates = result.plates.map((pl) => ({
    name: pl.name,
    tower: pl.towerPos ? [pl.towerPos[0], pl.towerPos[1]] : null,
    objects: pl.objects.map((o) => ({
      name: o.name, x: o.x, y: o.y,
      parts: o.parts.map((q) => ({ name: q.name, slot: q.slot, positions: q.arrays.positions, indices: q.arrays.indices })),
    })),
  }));
  const anyTower = result.plates.some((pl) => pl.primeTower);
  const title = `Stadtkarte ${p.name || ''}`.trim();
  const desc = `3D-Stadtkarte ${p.name || ''} – Maßstab 1:${result.meta.ratio}, Kartendaten © OpenStreetMap-Mitwirkende (ODbL)`;
  return writeProject({
    title, plates, thumbs, description: desc,
    filaments: p.filaments.map((f) => ({ color: f.color, label: f.label, kind: f.kind || 'PLA' })),
    process: { enable_prime_tower: anyTower ? '1' : '0' },
  });
}
