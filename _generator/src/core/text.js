// text.js – Schrift als 2D-Kontur (opentype.js), gerade oder auf einem Kreisbogen.
import opentype from 'opentype.js';
import { poly2, union2, translate2, rotate2, empty2, bounds2 } from './geo.js';

const FONTS = {};

/** Schrift registrieren. kern: { "AV": -55, ... } in Schrifteinheiten (Zeichenpaare). */
export function registerFont(id, label, arrayBuffer, kern = null) {
  const font = opentype.parse(arrayBuffer);
  let cap = font.tables.os2 && font.tables.os2.sCapHeight;
  if (!cap || cap <= 0) {
    const bb = font.charToGlyph('H').getBoundingBox();
    cap = bb.y2 - bb.y1;
  }
  FONTS[id] = { id, label, font, cap, kern: kern || null };
  return FONTS[id];
}

export function fontList() {
  return Object.values(FONTS).map((f) => ({ id: f.id, label: f.label }));
}

export function hasFont(id) {
  return !!FONTS[id];
}

function getFont(id) {
  const f = FONTS[id] || Object.values(FONTS)[0];
  if (!f) throw new Error('Keine Schrift geladen');
  return f;
}

function flatten(commands, k, ox, oy) {
  // Pfadbefehle (Schrifteinheiten, y nach oben) -> Konturen in mm
  const contours = [];
  let cur = null, px = 0, py = 0;
  const seg = (lenUnits) => Math.max(2, Math.min(14, Math.ceil((lenUnits * k) / 0.22)));
  const P = (x, y) => [ox + x * k, oy + y * k];
  for (const c of commands) {
    if (c.type === 'M') {
      if (cur && cur.length > 2) contours.push(cur);
      cur = [P(c.x, c.y)];
      px = c.x; py = c.y;
    } else if (c.type === 'L') {
      cur.push(P(c.x, c.y));
      px = c.x; py = c.y;
    } else if (c.type === 'Q') {
      const n = seg(Math.hypot(c.x1 - px, c.y1 - py) + Math.hypot(c.x - c.x1, c.y - c.y1));
      for (let i = 1; i <= n; i++) {
        const t = i / n, u = 1 - t;
        cur.push(P(u * u * px + 2 * u * t * c.x1 + t * t * c.x, u * u * py + 2 * u * t * c.y1 + t * t * c.y));
      }
      px = c.x; py = c.y;
    } else if (c.type === 'C') {
      const n = seg(Math.hypot(c.x1 - px, c.y1 - py) + Math.hypot(c.x2 - c.x1, c.y2 - c.y1) + Math.hypot(c.x - c.x2, c.y - c.y2));
      for (let i = 1; i <= n; i++) {
        const t = i / n, u = 1 - t;
        cur.push(P(
          u * u * u * px + 3 * u * u * t * c.x1 + 3 * u * t * t * c.x2 + t * t * t * c.x,
          u * u * u * py + 3 * u * u * t * c.y1 + 3 * u * t * t * c.y2 + t * t * t * c.y,
        ));
      }
      px = c.x; py = c.y;
    } else if (c.type === 'Z') {
      if (cur && cur.length > 2) contours.push(cur);
      cur = null;
    }
  }
  if (cur && cur.length > 2) contours.push(cur);
  return contours;
}

/**
 * Zeichen einzeln setzen. Liefert {glyphs: [{contours, x, adv, ch}], width, missing}
 * Grundlinie y = 0, Textanfang x = 0, Versalhöhe cap (mm).
 */
export function layoutText(text, fontId, cap, spacing = 0) {
  const F = getFont(fontId);
  const k = cap / F.cap;
  const chars = Array.from(text);
  const glyphs = [];
  const missing = [];
  let x = 0;
  let prev = null, prevCh = null;
  for (const ch of chars) {
    const g = F.font.charToGlyph(ch);
    const isSpace = /\s/.test(ch);
    if ((!g || g.index === 0) && !isSpace) {
      if (!missing.includes(ch)) missing.push(ch);
      prev = null; prevCh = null;
      continue;
    }
    if (prev && prevCh) {
      let kv = 0;
      if (F.kern) kv = F.kern[prevCh + ch] || 0;
      else kv = F.font.getKerningValue(prev, g) || 0;
      x += kv * k;
    }
    const adv = (g.advanceWidth || F.cap * 0.3) * k;
    const contours = isSpace ? [] : flatten(g.path.commands, k, 0, 0);
    glyphs.push({ ch, x, adv, contours });
    x += adv + spacing;
    prev = g; prevCh = ch;
  }
  const width = glyphs.length ? x - spacing : 0;
  return { glyphs, width, missing };
}

/** Gerader Text, horizontal und auf Versalhöhe zentriert um (cx, cy). */
export function textStraight(text, fontId, cap, cx = 0, cy = 0, spacing = 0) {
  const L = layoutText(text, fontId, cap, spacing);
  const contours = [];
  for (const g of L.glyphs) for (const c of g.contours) contours.push(c.map((p) => [p[0] + g.x, p[1]]));
  let cs = contours.length ? poly2(contours, 'NonZero') : empty2();
  if (!cs.isEmpty()) {
    const b = bounds2(cs);
    cs = translate2(cs, cx - (b[0] + b[2]) / 2, cy - cap / 2);
  }
  return { cs, width: L.width, missing: L.missing };
}

/**
 * Text auf einem Kreisbogen um (0,0). r = Radius der Textmitte (halbe Versalhöhe),
 * mid = Winkel der Textmitte (Grad). inner=false: Füße zur Mitte (Bogen oben),
 * inner=true: Köpfe zur Mitte (Bogen unten, liest sich von links nach rechts).
 */
export function textArc(text, fontId, cap, r, mid = 90, inner = false, spacing = 0) {
  const L = layoutText(text, fontId, cap, spacing);
  const parts = [];
  const total = L.width;
  for (const g of L.glyphs) {
    if (!g.contours.length) continue;
    const s = g.x + g.adv / 2 - total / 2; // Bogenlänge der Zeichenmitte relativ zur Textmitte
    let cs = poly2(g.contours, 'NonZero');
    if (cs.isEmpty()) continue;
    // Zeichen so verschieben, dass seine Mitte auf x = 0 und die Versalhöhenmitte auf y = 0 liegt
    cs = translate2(cs, -g.adv / 2, -cap / 2);
    if (!inner) {
      const th = mid - (s / r) * (180 / Math.PI);
      cs = translate2(cs, 0, r);
      cs = rotate2(cs, th - 90);
    } else {
      const th = mid + (s / r) * (180 / Math.PI);
      cs = translate2(cs, 0, -r);
      cs = rotate2(cs, th + 90);
    }
    parts.push(cs);
  }
  return { cs: union2(parts), width: total, missing: L.missing, angle: (total / r) * (180 / Math.PI) };
}
