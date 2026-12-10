// build.mjs – baut die fertige Einzeldatei index.html (Programm, Rechenkern, Schriften, alles eingebettet).
// Aufruf (im Ordner _generator): npm install && node build.mjs   -> schreibt ../index.html
import * as esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';

const root = path.dirname(new URL(import.meta.url).pathname);
const r = (p) => path.join(root, p);

const common = {
  bundle: true, format: 'iife', platform: 'browser', target: ['es2020'], minify: true, write: false, legalComments: 'none',
  define: { 'import.meta.url': '"https://localhost/manifold.js"' },
  external: ['node:*'],
  logLevel: 'warning',
};

const worker = await esbuild.build({ ...common, entryPoints: [r('src/worker/worker.js')] });
const main = await esbuild.build({ ...common, entryPoints: [r('src/ui/main.js')] });
const js = (res) => res.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');

// Leaflet-CSS mit eingebetteten Bildern
let leafletCss = fs.readFileSync(r('node_modules/leaflet/dist/leaflet.css'), 'utf8');
leafletCss = leafletCss.replace(/url\((images\/[^)]+)\)/g, (m, p) => {
  const f = r('node_modules/leaflet/dist/' + p);
  if (!fs.existsSync(f)) return m;
  return `url(data:image/png;base64,${fs.readFileSync(f).toString('base64')})`;
});
const appCss = fs.readFileSync(r('src/ui/style.css'), 'utf8');

const wasm = fs.readFileSync(r('node_modules/manifold-3d/manifold.wasm')).toString('base64');
const fontsMeta = JSON.parse(fs.readFileSync(r('src/fonts/fonts.json'), 'utf8'));
const kern = JSON.parse(fs.readFileSync(r('src/fonts/kern.json'), 'utf8'));
const fonts = {
  fonts: fontsMeta.map((f) => ({ id: f.id, label: f.label, b64: fs.readFileSync(r(`src/fonts/${f.id}.ttf`)).toString('base64') })),
  kern,
};

let html = fs.readFileSync(r('src/ui/index.html'), 'utf8');
const put = (marker, content) => {
  const i = html.indexOf(marker);
  if (i < 0) throw new Error('Platzhalter fehlt: ' + marker);
  html = html.slice(0, i) + content + html.slice(i + marker.length);
};
put('/*LEAFLET_CSS*/', leafletCss);
put('/*APP_CSS*/', appCss);
put('/*WASM_B64*/', wasm);
put('/*FONTS_JSON*/', JSON.stringify(fonts).replace(/<\//g, '<\\/'));
put('/*WORKER_JS*/', js(worker));
put('/*MAIN_JS*/', js(main));

const out = process.argv[2] || path.join(root, '..', 'index.html');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, html);
console.log('geschrieben:', out, (html.length / 1024 / 1024).toFixed(2), 'MB',
  '| Worker', (worker.outputFiles[0].text.length / 1024).toFixed(0), 'KB',
  '| Oberfläche', (main.outputFiles[0].text.length / 1024).toFixed(0), 'KB',
  '| WASM', (wasm.length / 1024).toFixed(0), 'KB');
