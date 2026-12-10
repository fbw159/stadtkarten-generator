// stl.js – binäre STL-Datei aus Netz-Arrays (mm).

export function writeSTL(meshes, header = 'Binary STL - 3D-Druckservice Rostock') {
  // meshes: [{positions: Float32Array, indices: Uint32Array, offset: [x,y,z]}]
  let nt = 0;
  for (const m of meshes) nt += m.indices.length / 3;
  const buf = new ArrayBuffer(84 + nt * 50);
  const dv = new DataView(buf);
  const hb = new TextEncoder().encode(header.padEnd(80, ' ').slice(0, 80));
  new Uint8Array(buf, 0, 80).set(hb.slice(0, 80));
  dv.setUint32(80, nt, true);
  let o = 84;
  for (const m of meshes) {
    const P = m.positions, I = m.indices;
    const [ox, oy, oz] = m.offset || [0, 0, 0];
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
      const ax = P[a] + ox, ay = P[a + 1] + oy, az = P[a + 2] + oz;
      const bx = P[b] + ox, by = P[b + 1] + oy, bz = P[b + 2] + oz;
      const cx = P[c] + ox, cy = P[c + 1] + oy, cz = P[c + 2] + oz;
      const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az;
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const l = Math.hypot(nx, ny, nz) || 1;
      nx /= l; ny /= l; nz /= l;
      const vals = [nx, ny, nz, ax, ay, az, bx, by, bz, cx, cy, cz];
      for (let k = 0; k < 12; k++) dv.setFloat32(o + k * 4, vals[k], true);
      dv.setUint16(o + 48, 0, true);
      o += 50;
    }
  }
  return new Uint8Array(buf);
}
