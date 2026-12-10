// Erzeugt Ständer (Kreis) und Standfüße in vielen Kombinationen aus Kartengröße, Nutbreite,
// Höhe der vorderen Kante und Neigung und prüft die Netze. Aufruf: node tests/pruefe_staender.mjs
import { setup } from './lib.mjs';
import { cradleSolid, footProfile } from '../src/core/shapes.js';
import { meshArrays } from '../src/core/geo.js';
import * as G from '../src/core/geo.js';
import { meshCheck } from '../src/core/checks.js';
await setup();
let bad = 0, n = 0;
for (const R of [40, 60, 75, 95, 100, 110, 118]) {
  for (const slotW of [5.3, 6.9, 7.5, 8.1, 9.1, 9.7, 11.7, 13.1]) {
    for (const front of [2, 2.21, 2.35, 3, 4.6, 7, 10]) {
      for (const tilt of [8, 12, 15]) {
        const c = cradleSolid({ R, slotW, tilt, front });
        const a = meshArrays(G.track(c.m.scale([1, 1, 1 / G.ZU])));
        const k = meshCheck(a.positions, a.indices);
        n++;
        if (k.bodies !== 1 || k.openEdges || k.dupEdges || k.invertedBodies || k.slivers) { bad++; if (bad < 8) console.log('Ständer', { R, slotW, front, tilt }, JSON.stringify(k)); }
      }
    }
  }
}
for (const slotW of [5.3, 7.5, 9.1, 13.1]) for (const front of [2, 2.3, 5, 10]) for (const tilt of [8, 12, 15]) {
  const fp = footProfile({ slotW, tilt, front });
  const m = G.slab(fp.prof, 0, 16);
  const a = meshArrays(m);
  const k = meshCheck(a.positions, a.indices);
  n++;
  if (k.bodies !== 1 || k.openEdges || k.invertedBodies || k.slivers) { bad++; console.log('Fuß', { slotW, front, tilt }, JSON.stringify(k)); }
}
console.log('geprüft', n, 'fehlerhaft', bad);
