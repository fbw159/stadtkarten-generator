// Künstliche Höhendaten (Terrarium-Raster) für Tests: Hügel, Hang und Senke um Rostock.
import { chooseZoom, tileRange } from '../src/core/terrain.js';

export function synthDem(bbox, { amp = 30 } = {}) {
  const z = chooseZoom(bbox);
  const r = tileRange(bbox, z);
  const nx = r.tx1 - r.tx0 + 1, ny = r.ty1 - r.ty0 + 1;
  const w = nx * 256, h = ny * 256;
  const data = new Float32Array(w * h);
  const n = 2 ** z;
  const lat0 = 54.0887, lon0 = 12.1405;
  for (let y = 0; y < h; y++) {
    const py = r.ty0 * 256 + y + 0.5;
    const lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * py) / (256 * n)))) * 180) / Math.PI;
    for (let x = 0; x < w; x++) {
      const px = r.tx0 * 256 + x + 0.5;
      const lon = (px / (256 * n)) * 360 - 180;
      const E = (lon - lon0) * 65500, N = (lat - lat0) * 111200; // Meter (ungefähr)
      const hill = amp * Math.exp(-((E + 200) ** 2 + (N - 150) ** 2) / (2 * 350 ** 2));
      const slope = 8 * (N / 1000);
      const pit = -6 * Math.exp(-((E - 450) ** 2 + (N + 400) ** 2) / (2 * 150 ** 2));
      data[y * w + x] = 5 + hill + slope + pit;
    }
  }
  return { bbox, z, tx0: r.tx0, ty0: r.ty0, w, h, data };
}
