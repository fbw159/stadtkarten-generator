// b3mf.js – Bambu-Studio-Projektdatei (.3mf) für den Bambu Lab P1S.
// JavaScript-Fassung von Modelle/_generator/lib/b3mf.py (gleiche Struktur, gleiche
// Presets, gleiche IDs/UUID-Muster), damit die Dateien so laden wie die übrigen Modelle.
//
//   [Content_Types].xml, _rels/.rels
//   3D/3dmodel.model                 Objekte als <components> + <build>
//   3D/_rels/3dmodel.model.rels
//   3D/Objects/object_N.model        Netze der Teile
//   Metadata/model_settings.config   Teil -> Filament ("extruder"), Platten
//   Metadata/project_settings.config Drucker-, Prozess-, Filament-Presets, Farben
//   Metadata/slice_info.config, Metadata/plate_N.png
import { zipSync, strToU8 } from 'fflate';
import { flushMatrix } from './checks.js';

export const APP_VERSION = '02.00.03.54';
export const PRINTER = 'Bambu Lab P1S 0.4 nozzle';
export const PRINTER_MODEL = 'Bambu Lab P1S';
export const PROCESS = '0.20mm Standard @BBL X1C';
export const BED = 256.0;
export const PLATE_STRIDE = BED * 1.2;

export const FILAMENTS = {
  PLA: ['Bambu PLA Basic @BBL X1C', 'GFA00', 'PLA'],
  'PLA-Matte': ['Bambu PLA Matte @BBL X1C', 'GFA01', 'PLA'],
  'PLA-Translucent': ['Bambu PLA Translucent @BBL X1C', 'GFA17', 'PLA'],
  'PETG-HF': ['Bambu PETG HF @BBL X1C', 'GFG02', 'PETG'],
  PETG: ['Bambu PETG Basic @BBL X1C', 'GFG00', 'PETG'],
};

function fmt(v) {
  let s = (+v).toFixed(5);
  if (s.indexOf('.') >= 0) s = s.replace(/0+$/, '').replace(/\.$/, '');
  return s === '-0' || s === '' ? '0' : s;
}

function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

function hex8(n) {
  return (n >>> 0).toString(16).padStart(8, '0');
}

const MODEL_NS = 'unit="millimeter" xml:lang="en-US" ' +
  'xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" ' +
  'xmlns:BambuStudio="http://schemas.bambulab.com/package/2021" ' +
  'xmlns:p="http://schemas.microsoft.com/3dmanufacturing/production/2015/06" ' +
  'requiredextensions="p"';

export function plateOrigin(index, count) {
  const v = Math.sqrt(count);
  const r = Math.round(v);
  const cols = v > r ? r + 1 : r;
  const row = Math.floor(index / cols), col = index % cols;
  return [col * PLATE_STRIDE, -row * PLATE_STRIDE];
}

function meshXml(out, objId, uuid, P, I, c) {
  out.push(`  <object id="${objId}" p:UUID="${uuid}" type="model">\n   <mesh>\n    <vertices>\n`);
  const nv = P.length / 3;
  let chunk = [];
  for (let i = 0; i < nv; i++) {
    chunk.push(`     <vertex x="${fmt(P[i * 3] - c[0])}" y="${fmt(P[i * 3 + 1] - c[1])}" z="${fmt(P[i * 3 + 2] - c[2])}"/>\n`);
    if (chunk.length >= 20000) { out.push(chunk.join('')); chunk = []; }
  }
  out.push(chunk.join(''));
  out.push('    </vertices>\n    <triangles>\n');
  chunk = [];
  for (let t = 0; t < I.length; t += 3) {
    chunk.push(`     <triangle v1="${I[t]}" v2="${I[t + 1]}" v3="${I[t + 2]}"/>\n`);
    if (chunk.length >= 20000) { out.push(chunk.join('')); chunk = []; }
  }
  out.push(chunk.join(''));
  out.push('    </triangles>\n   </mesh>\n  </object>\n');
}

function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function sortedJson(obj) {
  const keys = Object.keys(obj).sort();
  const o = {};
  for (const k of keys) o[k] = obj[k];
  return JSON.stringify(o, null, 4);
}

/**
 * plates: [{name, objects: [{name, x, y, parts: [{name, slot, positions, indices}]}], tower: [x, y] | null}]
 * filaments: [{color, label, kind}]
 * thumbs: [[png512, png128] | null, ...] je Platte (Uint8Array)
 * Rückgabe: { bytes: Uint8Array, stats }
 */
export function writeProject({ title, plates, filaments, thumbs = null, description = '', process = {}, bedType = 'Textured PEI Plate', designer = '3D-Druckservice Rostock' }) {
  const nFil = filaments.length;
  const files = {};
  let nextId = 1;
  const objects = [];
  plates.forEach((plate, pi) => {
    for (const o of plate.objects) {
      const pids = o.parts.map((_, j) => nextId + j);
      const oid = nextId + o.parts.length;
      nextId = oid + 1;
      let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
      for (const p of o.parts) {
        const P = p.positions;
        for (let i = 0; i < P.length; i += 3) {
          if (P[i] < x0) x0 = P[i]; if (P[i] > x1) x1 = P[i];
          if (P[i + 1] < y0) y0 = P[i + 1]; if (P[i + 1] > y1) y1 = P[i + 1];
          if (P[i + 2] < z0) z0 = P[i + 2]; if (P[i + 2] > z1) z1 = P[i + 2];
        }
      }
      const c = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2];
      objects.push({ pi, o, oid, pids, c, size: [x1 - x0, y1 - y0, z1 - z0], zmin: z0 });
    }
  });

  const stats = { objects: [], triangles: 0 };
  const rels = [], compXml = [], buildXml = [], cfgObjXml = [], assembleXml = [];
  const plateInst = plates.map(() => []);
  objects.forEach(({ pi, o, oid, pids, c, size, zmin }, idx) => {
    const k = idx + 1;
    const sub = `3D/Objects/object_${k}.model`;
    rels.push(sub);
    const buf = ['<?xml version="1.0" encoding="UTF-8"?>\n', `<model ${MODEL_NS}>\n`, ' <metadata name="BambuStudio:3mfVersion">1</metadata>\n <resources>\n'];
    const comps = [], partsCfg = [];
    let facesTotal = 0;
    o.parts.forEach((p, j) => {
      const pid = pids[j];
      const nf = p.indices.length / 3;
      facesTotal += nf;
      const uid = hex8(j + (k << 16));
      meshXml(buf, pid, `${uid}-81cb-4c03-9d28-80fed5dfa1dc`, p.positions, p.indices, c);
      comps.push(`    <component p:path="/${sub}" objectid="${pid}" p:UUID="${uid}-b206-40ff-9872-83e8017abed1" transform="1 0 0 0 1 0 0 0 1 0 0 0"/>\n`);
      partsCfg.push(
        `    <part id="${pid}" subtype="normal_part">\n` +
        `      <metadata key="name" value="${esc(p.name)}"/>\n` +
        '      <metadata key="matrix" value="1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 1"/>\n' +
        `      <metadata key="source_file" value="${esc(title)}.3mf"/>\n` +
        `      <metadata key="source_object_id" value="${k - 1}"/>\n` +
        `      <metadata key="source_volume_id" value="${j}"/>\n` +
        '      <metadata key="source_offset_x" value="0"/>\n' +
        '      <metadata key="source_offset_y" value="0"/>\n' +
        '      <metadata key="source_offset_z" value="0"/>\n' +
        `      <metadata key="extruder" value="${p.slot | 0}"/>\n` +
        `      <mesh_stat face_count="${nf}" edges_fixed="0" degenerate_facets="0" facets_removed="0" facets_reversed="0" backwards_edges="0"/>\n` +
        '    </part>\n');
    });
    buf.push(' </resources>\n <build/>\n</model>\n');
    files[sub] = buf;
    stats.triangles += facesTotal;
    compXml.push(`  <object id="${oid}" p:UUID="${hex8(k)}-61cb-4c03-9d28-80fed5dfa1dc" type="model">\n   <components>\n${comps.join('')}   </components>\n  </object>\n`);
    const [ox, oy] = plateOrigin(pi, plates.length);
    const tx = ox + o.x, ty = oy + o.y, tz = c[2] - zmin;
    const tr = `1 0 0 0 1 0 0 0 1 ${fmt(tx)} ${fmt(ty)} ${fmt(tz)}`;
    buildXml.push(`  <item objectid="${oid}" p:UUID="${hex8(oid)}-b1ec-4553-aec9-835e5b724bb4" transform="${tr}" printable="1"/>\n`);
    assembleXml.push(`   <assemble_item object_id="${oid}" instance_id="0" transform="${tr}" offset="0 0 0" />\n`);
    const extra = Object.entries(o.settings || {}).map(([kk, vv]) => `    <metadata key="${esc(kk)}" value="${esc(vv)}"/>\n`).join('');
    cfgObjXml.push(
      `  <object id="${oid}">\n` +
      `    <metadata key="name" value="${esc(o.name)}"/>\n` +
      `    <metadata key="extruder" value="${o.parts[0].slot | 0}"/>\n` +
      extra +
      `    <metadata face_count="${facesTotal}"/>\n` + partsCfg.join('') + '  </object>\n');
    plateInst[pi].push(oid);
    stats.objects.push({ plate: pi + 1, name: o.name, id: oid, parts: pids, size: size.map((s) => Math.round(s * 100) / 100), pos: [tx, ty] });
  });

  const d = today();
  const meta = {
    Application: `BambuStudio-${APP_VERSION}`, 'BambuStudio:3mfVersion': '1',
    Copyright: '', CreationDate: d, Description: description, Designer: designer, DesignerCover: '', DesignerUserId: '',
    License: '', ModificationDate: d, Origin: '', ProfileCover: '', ProfileDescription: '', ProfileTitle: '', Title: title,
  };
  const root = ['<?xml version="1.0" encoding="UTF-8"?>\n', `<model ${MODEL_NS}>\n`];
  for (const [kk, vv] of Object.entries(meta)) root.push(` <metadata name="${kk}">${esc(vv)}</metadata>\n`);
  root.push(' <resources>\n', compXml.join(''), ' </resources>\n');
  root.push(' <build p:UUID="2c7c17d8-22b5-4d84-8835-1976022ea369">\n', buildXml.join(''), ' </build>\n</model>\n');
  files['3D/3dmodel.model'] = root;

  files['3D/_rels/3dmodel.model.rels'] = ['<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">\n' +
    rels.map((r, i) => ` <Relationship Target="/${r}" Id="rel-${i + 1}" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>\n`).join('') +
    '</Relationships>'];

  const cfg = ['<?xml version="1.0" encoding="UTF-8"?>\n<config>\n', cfgObjXml.join('')];
  let ident = 100;
  plates.forEach((plate, pi) => {
    cfg.push('  <plate>\n' +
      `    <metadata key="plater_id" value="${pi + 1}"/>\n` +
      `    <metadata key="plater_name" value="${esc(plate.name)}"/>\n` +
      '    <metadata key="locked" value="false"/>\n');
    if (thumbs && thumbs[pi]) cfg.push(`    <metadata key="thumbnail_file" value="Metadata/plate_${pi + 1}.png"/>\n`);
    for (const oid of plateInst[pi]) {
      ident++;
      cfg.push('    <model_instance>\n' +
        `      <metadata key="object_id" value="${oid}"/>\n` +
        '      <metadata key="instance_id" value="0"/>\n' +
        `      <metadata key="identify_id" value="${ident}"/>\n` +
        '    </model_instance>\n');
    }
    cfg.push('  </plate>\n');
  });
  cfg.push('  <assemble>\n', assembleXml.join(''), '  </assemble>\n</config>\n');
  files['Metadata/model_settings.config'] = cfg;

  const colors = filaments.map((f) => f.color.toUpperCase());
  const cat = filaments.map((f) => FILAMENTS[f.kind] || FILAMENTS.PLA);
  const proc = { ...process };
  if (proc.enable_prime_tower == null) proc.enable_prime_tower = '1';
  const diffKeys = ['enable_prime_tower', ...Object.keys(proc).filter((k) => k !== 'enable_prime_tower')];
  const towerX = plates.map((p) => fmt(p.tower ? p.tower[0] : 200));
  const towerY = plates.map((p) => fmt(p.tower ? p.tower[1] : 215));
  const proj = {
    from: 'project', name: 'project_settings', version: APP_VERSION, printer_technology: 'FFF',
    printer_settings_id: PRINTER, printer_model: PRINTER_MODEL, printer_variant: '0.4', nozzle_diameter: ['0.4'],
    print_settings_id: PROCESS,
    filament_settings_id: cat.map((c) => c[0]), filament_ids: cat.map((c) => c[1]), filament_type: cat.map((c) => c[2]),
    filament_colour: colors, filament_diameter: Array(nFil).fill('1.75'),
    filament_extruder_variant: Array(nFil).fill('Direct Drive Standard'),
    filament_self_index: colors.map((_, i) => String(i + 1)), filament_map: Array(nFil).fill('1'),
    curr_bed_type: bedType, enable_prime_tower: '1',
    different_settings_to_system: [diffKeys.join(';'), ...Array(nFil + 1).fill('')],
    flush_multiplier: ['1'], flush_volumes_vector: Array(2 * nFil).fill('140'),
    flush_volumes_matrix: flushMatrix(colors).map(String),
    wipe_tower_x: towerX, wipe_tower_y: towerY,
  };
  for (const [kk, vv] of Object.entries(proc)) proj[kk] = Array.isArray(vv) ? vv : String(vv);
  files['Metadata/project_settings.config'] = [sortedJson(proj)];
  files['Metadata/slice_info.config'] = ['<?xml version="1.0" encoding="UTF-8"?>\n<config>\n  <header>\n' +
    '    <header_item key="X-BBL-Client-Type" value="slicer"/>\n' +
    `    <header_item key="X-BBL-Client-Version" value="${APP_VERSION}"/>\n  </header>\n</config>\n`];

  const hasThumb = !!(thumbs && thumbs[0]);
  let relRoot = '<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">\n' +
    ' <Relationship Target="/3D/3dmodel.model" Id="rel-1" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>\n';
  if (hasThumb) {
    relRoot += ' <Relationship Target="/Metadata/plate_1.png" Id="rel-2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/thumbnail"/>\n' +
      ' <Relationship Target="/Metadata/plate_1.png" Id="rel-4" Type="http://schemas.bambulab.com/package/2021/cover-thumbnail-middle"/>\n' +
      ' <Relationship Target="/Metadata/plate_1_small.png" Id="rel-5" Type="http://schemas.bambulab.com/package/2021/cover-thumbnail-small"/>\n';
  }
  relRoot += '</Relationships>';
  const contentTypes = '<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">\n' +
    ' <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>\n' +
    ' <Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>\n' +
    ' <Default Extension="png" ContentType="image/png"/>\n' +
    ' <Default Extension="gcode" ContentType="text/x.gcode"/>\n</Types>';

  const zip = {};
  zip['[Content_Types].xml'] = strToU8(contentTypes);
  zip['_rels/.rels'] = strToU8(relRoot);
  for (const name of Object.keys(files).sort()) zip[name] = strToU8(files[name].join(''));
  if (thumbs) {
    thumbs.forEach((t, pi) => {
      if (!t) return;
      zip[`Metadata/plate_${pi + 1}.png`] = [t[0], { level: 0 }];
      zip[`Metadata/plate_${pi + 1}_small.png`] = [t[1], { level: 0 }];
    });
  }
  const bytes = zipSync(zip, { level: 6 });
  stats.filaments = filaments.map((f, i) => ({ slot: i + 1, color: f.color, label: f.label, preset: cat[i][0] }));
  stats.flushMatrix = flushMatrix(colors);
  return { bytes, stats };
}
