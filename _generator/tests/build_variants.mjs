// Baut Testvarianten aus Testdaten und schreibt 3MF, STL-Einzelteile und Prüfbericht.
// Aufruf: node tests/build_variants.mjs [Filter]
import fs from 'node:fs';
import path from 'node:path';
import { setup } from './lib.mjs';
import { parseOverpass } from '../src/core/osm.js';
import { buildModel, planGeometry } from '../src/core/model.js';
import { synthDem } from './synth_dem.mjs';
import { makeReport, makeStlFiles, make3mf } from '../src/core/export.js';
import { freeAll } from '../src/core/geo.js';

await setup();
const FIX = process.env.FIXTURE || 'tests/fixtures/synth_rostock.json';
const osm = parseOverpass(fs.readFileSync(FIX, 'utf8'));
const KX = (Math.PI / 180) * 6371008.8 * Math.cos((54.0887 * Math.PI) / 180), KY = (Math.PI / 180) * 6371008.8;
const at = (x, y) => ({ lat: 54.0887 + y / KY, lon: 12.1405 + x / KX });

export const VARIANTS = {
  A_quadrat: { text: { top: 'ROSTOCK', bottom: '54°05\'19"N 12°08\'26"O' }, marker: { enabled: true, kind: 'heart', ...at(-300, -150) }, mount: { keyholes: true, feet: true } },
  A_kreis: { shape: 'circle', width: 190, text: { top: 'WARNEMÜNDE', bottom: 'Seit 2026 · Hier wohnen wir', font: 'archivo' }, marker: { enabled: true, kind: 'star' }, mount: { feet: true } },
  A_sechseck: { shape: 'hex', width: 210, frame: { width: 15 }, text: { top: 'Stadthafen', bottom: 'Rostock', font: 'pacifico' }, rotation: 30 },
  B_rechteck: { shape: 'rect', width: 220, height: 160, frame: { mode: 'separate' }, text: { top: 'ROSTOCK – STADTHAFEN', bottom: '' }, mount: { feet: true }, groundWidth: 2200 },
  C_ohne: { frame: { mode: 'none' }, width: 120, groundWidth: 900, center: at(150, 350), marker: { enabled: true, kind: 'pin', ...at(150, 300) } },
  A_meer: { center: at(0, 900), groundWidth: 1500, text: { top: 'OSTSEE' } },
  A_inland: { center: at(-600, -900), groundWidth: 1000, text: { top: 'INLAND' }, layers: { roadMode: 'engraved' } },
  D_gelaende: { terrain: { enabled: true }, text: { top: 'ROSTOCK', bottom: 'mit Gelände' }, marker: { enabled: true }, mount: { feet: true }, _dem: 'synth' },
  D_gelaende_kreis: { shape: 'circle', width: 190, frame: { mode: 'separate' }, terrain: { enabled: true, exaggeration: 3, step: 0.6, maxRelief: 8 }, text: { top: 'HÜGEL' }, mount: { feet: true }, _dem: 'synth' },
  E_gross: { groundWidth: 4500, text: { top: 'ROSTOCK', bottom: '4,5 km' } },
  E_sehrgross: { groundWidth: 9000, width: 160, text: { top: 'UMLAND' } },
  F_flachdach: { roofs: 'off', text: { top: 'FLACHDÄCHER' } },
  G_sechseck_fuesse: { shape: 'hex', width: 200, text: { top: 'ROSTOCK', bottom: 'Stadthafen' }, mount: { feet: true } },
  G_kreis_koordinaten: { shape: 'circle', width: 200, frame: { mode: 'separate' }, text: { top: 'ZUHAUSE', bottom: '54°05\'19"N 12°08\'26"O' }, mount: { feet: true }, marker: { enabled: true } },
  A_einfarbig: { slots: { base: 1, land: 1, water: 1, roads: 1, rail: 1, green: 1, buildings: 1, marker: 1, markerCap: 1, frame: 1, text: 1, feet: 1 }, filaments: [{ color: '#F2F2F2', label: 'Weiß' }], text: { top: 'ROSTOCK' } },
};

const filter = process.argv[2] || '';
const OUT = process.env.OUT || 'out';
for (const [name, params] of Object.entries(VARIANTS)) {
  if (filter && !name.includes(filter)) continue;
  const t0 = Date.now();
  const { _dem, ...pp } = params;
  const full = { name: name.split('_')[1], ...pp };
  const res = buildModel(osm, full, () => {}, _dem ? { dem: synthDem(planGeometry(full).bbox) } : {});
  const rep = makeReport(res);
  const stl = makeStlFiles(res);
  const mf = make3mf(res);
  const dir = path.join(OUT, name);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(path.join(dir, 'stl'), { recursive: true });
  for (const [fn, b] of Object.entries(stl)) fs.writeFileSync(path.join(dir, 'stl', fn), b);
  fs.writeFileSync(path.join(dir, `${name}.3mf`), mf.bytes);
  // Teile je Platte mit Position für die Python-Prüfung
  const layout = res.plates.map((pl, i) => ({ plate: i + 1, name: pl.name, primeTower: pl.primeTower, towerPos: pl.towerPos, objects: pl.objects.map((o) => ({ name: o.name, x: o.x, y: o.y, bbox: o.bbox, parts: o.parts.map((q) => ({ name: q.name, slot: q.slot })) })) }));
  fs.writeFileSync(path.join(dir, 'pruefbericht.json'), JSON.stringify({ ...rep, layout }, null, 1));
  const ms = Date.now() - t0;
  const pl0 = rep.plates[0];
  console.log(`${name.padEnd(12)} ${ms} ms | 1:${res.meta.ratio} | ${rep.plates.map((p) => `${p.name}: ${p.objects.map((o) => o.size.join('x')).join(' + ')} mm, ${p.swaps} Wechsel, ~${p.material_g} g`).join(' | ')} | issues ${rep.issues.length} warn ${rep.warnings.length}`);
  for (const w of rep.warnings) console.log('    W:', w);
  for (const s of rep.issues) console.log('    !!', s);
  freeAll();
}
