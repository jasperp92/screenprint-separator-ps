"use strict";

// Ausschnitte für die Zoomansicht: Bereich der vollen Auflösung mit Rand
// (damit Filter am Rand korrekt sind), danach Rand entfernen und vergrößern.

/**
 * Schneidet aus der Quelle in voller Auflösung einen Bereich mit Rand aus.
 * x0/y0 relativ zur Quelle. Ergebnis ist eine Quelle für separate().
 */
function cropSource(full, x0, y0, width, height, pad) {
  const left = Math.max(0, x0 - pad);
  const top = Math.max(0, y0 - pad);
  const right = Math.min(full.width, x0 + width + pad);
  const bottom = Math.min(full.height, y0 + height + pad);
  const w = Math.max(1, right - left);
  const h = Math.max(1, bottom - top);
  const c = full.components;
  const pixels = new Uint8Array(w * h * c);
  for (let y = 0; y < h; y++) {
    const from = ((top + y) * full.width + left) * c;
    pixels.set(full.pixels.subarray(from, from + w * c), y * w * c);
  }
  return {
    pixels,
    width: w,
    height: h,
    components: c,
    left: full.left + left,
    top: full.top + top,
    inner: { x: x0 - left, y: y0 - top, width, height },
  };
}

/** Schneidet den inneren Bereich aus einem RGB-Puffer und vergrößert ganzzahlig. */
function cutAndZoom(rgb, srcWidth, inner, zoom) {
  const outW = inner.width * zoom;
  const outH = inner.height * zoom;
  const out = new Uint8Array(outW * outH * 3);
  for (let y = 0; y < outH; y++) {
    const sy = inner.y + Math.floor(y / zoom);
    for (let x = 0; x < outW; x++) {
      const sx = inner.x + Math.floor(x / zoom);
      const s = (sy * srcWidth + sx) * 3;
      const d = (y * outW + x) * 3;
      out[d] = rgb[s];
      out[d + 1] = rgb[s + 1];
      out[d + 2] = rgb[s + 2];
    }
  }
  return { rgb: out, width: outW, height: outH };
}

/** Maske (0…255, 255 = Farbe) als Filmansicht in Graustufen-RGB. */
function maskToRgb(mask) {
  const rgb = new Uint8Array(mask.length * 3);
  for (let p = 0; p < mask.length; p++) {
    const v = 255 - mask[p];
    rgb[p * 3] = rgb[p * 3 + 1] = rgb[p * 3 + 2] = v;
  }
  return rgb;
}

/** Halbe Kantenlänge (2×2-Mittel) für die Schnellvorschau; scale/left/top passend. */
function halveSource(src) {
  const width = Math.max(1, src.width >> 1);
  const height = Math.max(1, src.height >> 1);
  const c = src.components;
  const pixels = new Uint8Array(width * height * c);
  for (let y = 0; y < height; y++) {
    const y0 = Math.min(src.height - 1, 2 * y);
    const y1 = Math.min(src.height - 1, 2 * y + 1);
    for (let x = 0; x < width; x++) {
      const x0 = Math.min(src.width - 1, 2 * x);
      const x1 = Math.min(src.width - 1, 2 * x + 1);
      const a = (y0 * src.width + x0) * c;
      const b = (y0 * src.width + x1) * c;
      const d = (y1 * src.width + x0) * c;
      const e = (y1 * src.width + x1) * c;
      const o = (y * width + x) * c;
      for (let k = 0; k < c; k++) {
        pixels[o + k] = (src.pixels[a + k] + src.pixels[b + k] + src.pixels[d + k] + src.pixels[e + k] + 2) >> 2;
      }
    }
  }
  return {
    ...src,
    pixels,
    width,
    height,
    left: Math.round((src.left || 0) / 2),
    top: Math.round((src.top || 0) / 2),
    scale: (src.scale || 1) * (width / src.width),
  };
}

module.exports = { cropSource, cutAndZoom, maskToRgb, halveSource };
