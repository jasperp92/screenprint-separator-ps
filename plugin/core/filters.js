"use strict";

// Bildfilter auf 8-Bit-Kanälen: Gauß-Weichzeichner (3 Boxfilter-Durchläufe),
// Mehrheitsfilter für Farbklassen und Trapping.

function boxSizes(sigma, passes = 3) {
  const ideal = Math.sqrt((12 * sigma * sigma) / passes + 1);
  let lower = Math.floor(ideal);
  if (lower % 2 === 0) lower--;
  const upper = lower + 2;
  const m = Math.round(
    (12 * sigma * sigma - passes * lower * lower - 4 * passes * lower - 3 * passes) /
      (-4 * lower - 4),
  );
  const sizes = [];
  for (let i = 0; i < passes; i++) sizes.push(i < m ? lower : upper);
  return sizes;
}

function boxPass(src, dst, width, height, radius, horizontal) {
  const length = horizontal ? width : height;
  const lines = horizontal ? height : width;
  const step = horizontal ? 1 : width;
  const lineStep = horizontal ? width : 1;
  const size = 2 * radius + 1;
  const last = length - 1;
  for (let line = 0; line < lines; line++) {
    const base = line * lineStep;
    let sum = 0;
    for (let j = -radius; j <= radius; j++) {
      sum += src[base + Math.min(last, Math.max(0, j)) * step];
    }
    for (let x = 0; x < length; x++) {
      dst[base + x * step] = Math.round(sum / size);
      const add = Math.min(last, x + radius + 1);
      const remove = Math.max(0, x - radius);
      sum += src[base + add * step] - src[base + remove * step];
    }
  }
}

// Gauß-Weichzeichner mit Standardabweichung sigma (in Pixeln), neues Array.
function gaussianBlur(src, width, height, sigma) {
  if (!(sigma > 0.2)) return src.slice();
  let a = src.slice();
  let b = new Uint8Array(src.length);
  for (const size of boxSizes(sigma)) {
    const radius = (size - 1) >> 1;
    if (radius < 1) continue;
    boxPass(a, b, width, height, radius, true);
    boxPass(b, a, width, height, radius, false);
  }
  return a;
}

// Ungerade Fenstergröße für eine skalierte Darstellung (Vorschau).
function scaledOddSize(size, scale) {
  if (size < 3) return 1;
  return Math.max(1, 2 * Math.round((size * scale - 1) / 2) + 1);
}

/**
 * Mehrheitsfilter wie PIL ModeFilter: häufigster Zustand im Fenster; Zustände,
 * die höchstens zweimal vorkommen, zählen nicht. Bei Gleichstand gewinnt der
 * kleinere Index.
 */
function modeFilter(indices, width, height, size, stateCount) {
  if (size < 3) return indices;
  const r = size >> 1;
  const out = new Uint8Array(indices.length);
  const counts = new Int32Array(stateCount);
  const clampY = (y) => Math.min(height - 1, Math.max(0, y));
  const clampX = (x) => Math.min(width - 1, Math.max(0, x));
  const addColumn = (x, y, delta) => {
    const cx = clampX(x);
    for (let dy = -r; dy <= r; dy++) counts[indices[clampY(y + dy) * width + cx]] += delta;
  };
  for (let y = 0; y < height; y++) {
    counts.fill(0);
    for (let dx = -r; dx <= r; dx++) addColumn(dx, y, 1);
    for (let x = 0; x < width; x++) {
      let best = -1;
      let bestCount = 2;
      for (let s = 0; s < stateCount; s++) {
        if (counts[s] > bestCount) {
          bestCount = counts[s];
          best = s;
        }
      }
      const p = y * width + x;
      out[p] = best >= 0 ? best : indices[p];
      addColumn(x - r, y, -1);
      addColumn(x + r + 1, y, 1);
    }
  }
  return out;
}

// 3×3-Median auf einer Binärmaske = Mehrheit von 9.
function majority3(mask, width, height) {
  const out = new Uint8Array(mask.length);
  for (let y = 0; y < height; y++) {
    const y0 = Math.max(0, y - 1);
    const y1 = Math.min(height - 1, y + 1);
    for (let x = 0; x < width; x++) {
      const x0 = Math.max(0, x - 1);
      const x1 = Math.min(width - 1, x + 1);
      let on = 0;
      let total = 0;
      for (let yy = y0; yy <= y1; yy++) {
        for (let xx = x0; xx <= x1; xx++) {
          total++;
          if (mask[yy * width + xx] >= 128) on++;
        }
      }
      out[y * width + x] = on * 2 > total ? 255 : 0;
    }
  }
  return out;
}

/**
 * Trapping: erweitert eine Binärmaske um ca. radius Pixel mit runden Kanten
 * (wie die App: Ausreißer entfernen, weichzeichnen, niedrige Schwelle).
 */
function trapMask(mask, width, height, radius) {
  if (!(radius > 0)) return mask;
  const cleaned = majority3(mask, width, height);
  const blurred = gaussianBlur(cleaned, width, height, Math.max(0.5, radius / 2));
  for (let i = 0; i < blurred.length; i++) blurred[i] = blurred[i] > 6 ? 255 : 0;
  return blurred;
}

module.exports = { gaussianBlur, scaledOddSize, modeFilter, majority3, trapMask, boxSizes };
