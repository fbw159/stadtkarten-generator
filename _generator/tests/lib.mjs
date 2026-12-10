// Gemeinsame Test-Hilfen (Node): Geometriekern starten, Schriften laden
import Module from 'manifold-3d';
import fs from 'node:fs';
import path from 'node:path';
import { initGeo } from '../src/core/geo.js';
import { registerFont } from '../src/core/text.js';

export async function setup() {
  const wasm = fs.readFileSync(path.resolve('node_modules/manifold-3d/manifold.wasm'));
  await initGeo(Module, wasm);
  const kern = JSON.parse(fs.readFileSync('src/fonts/kern.json', 'utf8'));
  for (const f of JSON.parse(fs.readFileSync('src/fonts/fonts.json', 'utf8'))) {
    const b = fs.readFileSync(`src/fonts/${f.id}.ttf`);
    registerFont(f.id, f.label, b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), kern[f.id]);
  }
}
