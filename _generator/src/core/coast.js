// coast.js – Meeresflächen aus OSM-Küstenlinien (natural=coastline) im Ausschnitt.
// OSM-Konvention: Land liegt links, Wasser rechts der Wegrichtung. Inseln sind
// geschlossene Ringe gegen den Uhrzeigersinn.
//
// Vorgehen: Wege zu Ketten verbinden (exakt über Knoten-IDs), Ketten am Rechteck
// `box` abschneiden, die Stücke im Uhrzeigersinn über den Rechteckrand zu
// Wasserpolygonen schließen.

function signedArea(r) {
  let a = 0;
  for (let i = 0, n = r.length; i < n; i++) {
    const p = r[i], q = r[(i + 1) % n];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a / 2;
}

/** Küstenwege zu Ketten verbinden. ways: [{nodes|null, coords: [[x,y],...]}] in mm. */
export function chainCoast(ways) {
  const items = ways.map((w) => {
    const pts = w.coords;
    const a = w.nodes ? 'n' + w.nodes[0] : 'p' + pts[0][0].toFixed(6) + ',' + pts[0][1].toFixed(6);
    const b = w.nodes ? 'n' + w.nodes[w.nodes.length - 1] : 'p' + pts[pts.length - 1][0].toFixed(6) + ',' + pts[pts.length - 1][1].toFixed(6);
    return { a, b, pts };
  });
  const byStart = new Map();
  items.forEach((it, i) => {
    if (!byStart.has(it.a)) byStart.set(it.a, []);
    byStart.get(it.a).push(i);
  });
  const hasPred = new Set();
  items.forEach((it) => { if (byStart.has(it.b)) for (const j of byStart.get(it.b)) hasPred.add(j); });
  const used = new Set();
  const chains = [];
  const follow = (i) => {
    let pts = items[i].pts.slice();
    used.add(i);
    let end = items[i].b;
    const start = items[i].a;
    for (;;) {
      if (end === start) return { pts, closed: true };
      const nx = (byStart.get(end) || []).find((j) => !used.has(j));
      if (nx === undefined) return { pts, closed: false };
      used.add(nx);
      pts = pts.concat(items[nx].pts.slice(1));
      end = items[nx].b;
    }
  };
  // zuerst Ketten ohne Vorgänger (offene Anfänge), dann den Rest (Ringe)
  items.forEach((_, i) => { if (!used.has(i) && !hasPred.has(i)) chains.push(follow(i)); });
  items.forEach((_, i) => { if (!used.has(i)) chains.push(follow(i)); });
  return chains;
}

function inside(p, b) {
  return p[0] > b[0] && p[0] < b[2] && p[1] > b[1] && p[1] < b[3];
}

/** Liang-Barsky: Parameter [t0, t1] des Segments p->q im Rechteck, oder null. */
function clipT(p, q, b) {
  let t0 = 0, t1 = 1;
  const dx = q[0] - p[0], dy = q[1] - p[1];
  const P = [-dx, dx, -dy, dy];
  const Q = [p[0] - b[0], b[2] - p[0], p[1] - b[1], b[3] - p[1]];
  for (let i = 0; i < 4; i++) {
    if (Math.abs(P[i]) < 1e-15) {
      if (Q[i] < 0) return null;
    } else {
      const t = Q[i] / P[i];
      if (P[i] < 0) { if (t > t1) return null; if (t > t0) t0 = t; }
      else { if (t < t0) return null; if (t < t1) t1 = t; }
    }
  }
  return [t0, t1];
}

const lerp = (p, q, t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];

/** Kette am Rechteck schneiden -> Stücke {pts, entry: bool, exit: bool}. */
function clipChain(pts, b) {
  const pieces = [];
  let cur = null;
  if (inside(pts[0], b)) cur = { pts: [pts[0]], entry: false };
  for (let i = 0; i + 1 < pts.length; i++) {
    const p = pts[i], q = pts[i + 1];
    const pin = inside(p, b), qin = inside(q, b);
    if (pin && qin) { cur.pts.push(q); continue; }
    const t = clipT(p, q, b);
    if (pin && !qin) {
      cur.pts.push(lerp(p, q, t ? t[1] : 1));
      cur.exit = true;
      pieces.push(cur);
      cur = null;
    } else if (!pin && qin) {
      cur = { pts: [lerp(p, q, t ? t[0] : 0), q], entry: true };
    } else if (t && t[1] - t[0] > 1e-12) {
      pieces.push({ pts: [lerp(p, q, t[0]), lerp(p, q, t[1])], entry: true, exit: true });
    }
  }
  if (cur) { cur.exit = false; pieces.push(cur); }
  return pieces;
}

/** Position eines Randpunkts auf dem Rechteckumfang, im Uhrzeigersinn ab oben links. */
function perim(p, b) {
  const w = b[2] - b[0], h = b[3] - b[1];
  const d = [Math.abs(p[1] - b[3]), Math.abs(p[0] - b[2]), Math.abs(p[1] - b[1]), Math.abs(p[0] - b[0])];
  const e = d.indexOf(Math.min(...d));
  if (e === 0) return p[0] - b[0];
  if (e === 1) return w + (b[3] - p[1]);
  if (e === 2) return w + h + (b[2] - p[0]);
  return 2 * w + h + (p[1] - b[1]);
}

/**
 * Wasserpolygone im Rechteck b = [x0, y0, x1, y1].
 * Rückgabe { water: [ring], islands: [ring], fullBox: bool, problems: [text] }
 * Ringe gegen den Uhrzeigersinn (gefüllt).
 */
export function coastWater(ways, b) {
  const problems = [];
  const chains = chainCoast(ways);
  const pieces = [], islands = [], lakes = [];
  for (const ch of chains) {
    if (ch.pts.length < 2) continue;
    if (ch.closed) {
      // geschlossenen Ring so drehen, dass er außerhalb beginnt (falls er den Rand schneidet)
      let pts = ch.pts.slice(0, -1);
      const k = pts.findIndex((p) => !inside(p, b));
      if (k < 0) {
        const ring = pts;
        if (signedArea(ring) > 0) islands.push(ring); // gegen Uhrzeigersinn = Land
        else lakes.push(ring.slice().reverse()); // im Uhrzeigersinn = Wasser
        continue;
      }
      pts = pts.slice(k).concat(pts.slice(0, k + 1));
      for (const pc of clipChain(pts, b)) pieces.push(pc);
    } else {
      for (const pc of clipChain(ch.pts, b)) pieces.push(pc);
    }
  }
  const good = [];
  for (const pc of pieces) {
    if (pc.entry && pc.exit) good.push(pc);
    else problems.push('Küstenlinie endet im Ausschnitt (Datenlücke) – Stück ignoriert');
  }
  const water = [];
  let fullBox = false;
  if (good.length) {
    const P = 2 * ((b[2] - b[0]) + (b[3] - b[1]));
    const corners = [
      [0, [b[0], b[3]]],
      [b[2] - b[0], [b[2], b[3]]],
      [(b[2] - b[0]) + (b[3] - b[1]), [b[2], b[1]]],
      [2 * (b[2] - b[0]) + (b[3] - b[1]), [b[0], b[1]]],
    ];
    for (const pc of good) {
      pc.tIn = perim(pc.pts[0], b);
      pc.tOut = perim(pc.pts[pc.pts.length - 1], b);
    }
    const unused = new Set(good);
    let guard = 0;
    while (unused.size && guard++ < 10000) {
      const start = unused.values().next().value;
      unused.delete(start);
      const ring = start.pts.slice();
      let cur = start;
      let ok = true;
      for (let steps = 0; ; steps++) {
        if (steps > good.length + 2) { ok = false; break; }
        const t = cur.tOut;
        let best = null, bestD = Infinity;
        for (const q of good) {
          let d = ((q.tIn - t) % P + P) % P;
          if (d < 1e-9 && q === cur) d = P; // nicht sofort wieder ins eigene Stück
          if (d < bestD) { bestD = d; best = q; }
        }
        const cs = corners
          .map(([tc, pt]) => [((tc - t) % P + P) % P, pt])
          .filter(([d]) => d > 1e-9 && d < bestD - 1e-9)
          .sort((x, y) => x[0] - y[0]);
        for (const [, pt] of cs) ring.push(pt);
        if (best === start) break;
        if (!unused.has(best)) { ok = false; break; }
        unused.delete(best);
        for (const p of best.pts) ring.push(p);
        cur = best;
      }
      if (!ok) {
        problems.push('Küstenlinie widersprüchlich – Meeresfläche unvollständig');
        continue;
      }
      // Ring ist im Uhrzeigersinn (Wasser rechts) -> umdrehen
      water.push(ring.slice().reverse());
    }
  } else if (islands.length) {
    fullBox = true; // nur Inseln im Ausschnitt: ringsum Meer
  }
  for (const l of lakes) water.push(l);
  return { water, islands, fullBox, problems };
}
