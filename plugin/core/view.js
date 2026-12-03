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

module.exports = { cropSource, cutAndZoom, maskToRgb };
