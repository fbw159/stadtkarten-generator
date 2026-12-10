// worker.js – rechnet im Hintergrund (Web Worker), damit die Oberfläche flüssig bleibt.
// Nachrichten: init, build, export3mf, exportStl. Für jede neue Berechnung wird ein neuer
// Worker gestartet; so wird der WASM-Speicher vollständig freigegeben.
import Module from 'manifold-3d';
import { initGeo } from '../core/geo.js';
import { registerFont } from '../core/text.js';
import { parseOverpass } from '../core/osm.js';
import { buildModel } from '../core/model.js';
import { makeReport, makeStlFiles, make3mf, meshesOf, zipFiles } from '../core/export.js';

let result = null;
let report = null;

function post(msg, transfer) {
  self.postMessage(msg, transfer || []);
}

async function init(msg) {
  await initGeo(Module, msg.wasm);
  for (const f of msg.fonts) registerFont(f.id, f.label, f.data, (msg.kern || {})[f.id] || null);
}

function build(msg) {
  const osm = msg.osmText ? parseOverpass(msg.osmText) : null;
  result = buildModel(osm, msg.params, (step, frac) => post({ type: 'progress', step, frac }), { dem: msg.dem || null });
  post({ type: 'progress', step: 'Netze prüfen', frac: 0.92 });
  meshesOf(result);
  report = makeReport(result);
  // Netze für die Vorschau (Kopien; die Originale bleiben für den Export im Worker)
  const meshes = [];
  const transfer = [];
  result.plates.forEach((pl, pi) => {
    pl.objects.forEach((o, oi) => {
      o.parts.forEach((q, qi) => {
        const positions = q.arrays.positions.slice(), indices = q.arrays.indices.slice();
        transfer.push(positions.buffer, indices.buffer);
        meshes.push({ view: 'plate', plate: pi, object: oi, part: qi, key: q.key, name: q.name, slot: q.slot, positions, indices, offset: [o.x - (o.bbox[0] + o.bbox[3]) / 2, o.y - (o.bbox[1] + o.bbox[4]) / 2, -o.bbox[2]] });
      });
    });
  });
  for (const a of result.assembled) {
    const positions = a.arrays.positions.slice(), indices = a.arrays.indices.slice();
    transfer.push(positions.buffer, indices.buffer);
    meshes.push({ view: 'product', key: a.key, name: a.name, slot: a.slot, positions, indices, offset: a.offset });
  }
  const plates = result.plates.map((pl) => ({
    name: pl.name, primeTower: pl.primeTower, tower: pl.tower, towerPos: pl.towerPos, towerBlocked: !!pl.towerBlocked,
    objects: pl.objects.map((o) => ({ name: o.name, x: o.x, y: o.y, bbox: o.bbox, parts: o.parts.map((q) => ({ name: q.name, slot: q.slot, key: q.key })) })),
  }));
  post({ type: 'built', meshes, plates, meta: result.meta, report, warnings: result.warnings }, transfer);
}

self.onmessage = async (ev) => {
  const msg = ev.data;
  try {
    if (msg.type === 'init') {
      await init(msg);
      post({ type: 'ready' });
    } else if (msg.type === 'build') {
      build(msg);
    } else if (msg.type === 'export3mf') {
      const r = make3mf(result, msg.thumbs || null);
      post({ type: 'file', id: msg.id, bytes: r.bytes, stats: r.stats }, [r.bytes.buffer]);
    } else if (msg.type === 'exportStl') {
      const files = makeStlFiles(result);
      const bytes = zipFiles(files, 6);
      post({ type: 'file', id: msg.id, bytes, names: Object.keys(files) }, [bytes.buffer]);
    }
  } catch (e) {
    post({ type: 'error', id: msg.id, message: (e && e.message) || String(e), stack: e && e.stack });
  }
};
