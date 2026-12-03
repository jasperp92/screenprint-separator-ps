"use strict";

const { xyzToRgb } = require("./color.js");
const { t } = require("../i18n.js");

// Anzeigenamen stehen in main.js (übersetzt).
const SHAPES = { circle: "Circle", ellipse: "Ellipse", cross: "Cross" };
const CELL = 256;
const thresholdCache = new Map();

/**
 * Rangierte Schwellwertzelle für einen AM-Rasterpunkt (Port von threshold_map):
 * Pixel mit kleinem Formwert werden zuerst schwarz, der Punkt wächst aus der
 * Zellmitte. Werte 0…255 als Float.
 */
function thresholdMap(shape) {
  if (thresholdCache.has(shape)) return thresholdCache.get(shape);
  if (!SHAPES[shape]) throw new Error(t("Unknown dot shape: {shape}", { shape }));
  const score = new Float64Array(CELL * CELL);
  for (let row = 0; row < CELL; row++) {
    const y = (row + 0.5) / CELL - 0.5;
    for (let col = 0; col < CELL; col++) {
      const x = (col + 0.5) / CELL - 0.5;
      let s;
      if (shape === "circle") s = x * x + y * y;
      else if (shape === "ellipse") s = (x / 1.45) ** 2 + (y / 0.69) ** 2;
      else {
        const ax = Math.abs(x);
        const ay = Math.abs(y);
        s = Math.min(Math.max(ax, ay / 0.3), Math.max(ax / 0.3, ay));
      }
      score[row * CELL + col] = s;
    }
  }
  const order = Array.from({ length: CELL * CELL }, (_, i) => i);
  order.sort((a, b) => score[a] - score[b] || a - b);
  const ranked = new Float32Array(CELL * CELL);
  order.forEach((index, rank) => {
    ranked[index] = ((rank + 0.5) / (CELL * CELL)) * 255;
  });
  thresholdCache.set(shape, ranked);
  return ranked;
}

/** Tonwertkurve (Punktzuwachs) und druckbare Punktgrenzen als 256er-Tabelle. */
function toneLut(gamma, minDot, maxDot) {
  const g = Math.max(0.1, gamma);
  const lo = Math.min(1, Math.max(0, minDot));
  const hi = Math.min(1, Math.max(lo, maxDot));
  const lut = new Uint8Array(256);
  for (let v = 0; v < 256; v++) {
    let c = (v / 255) ** (1 / g);
    if (c < lo) c = 0;
    else if (c > hi) c = 1;
    lut[v] = Math.round(c * 255);
  }
  return lut;
}

function applyLut(channel, lut) {
  for (let i = 0; i < channel.length; i++) channel[i] = lut[channel[i]];
  return channel;
}

/**
 * Rastert eine Deckung (0…255) zu einer Binärmaske (0/255). Koordinaten sind
 * global (xOffset/yOffset), damit Kacheln und Ausschnitte nahtlos passen.
 */
function rasterize(coverage, width, height, { dpi, lpi, angle, shape, xOffset = 0, yOffset = 0 }) {
  const cell = thresholdMap(shape);
  const period = Math.max(1, dpi / Math.max(1, lpi));
  const rad = (angle * Math.PI) / 180;
  const cos = Math.cos(rad) / period;
  const sin = Math.sin(rad) / period;
  const out = new Uint8Array(coverage.length);
  for (let y = 0; y < height; y++) {
    const gy = y + yOffset;
    let u = xOffset * cos + gy * sin + 0.5;
    let v = -xOffset * sin + gy * cos + 0.5;
    for (let x = 0; x < width; x++, u += cos, v -= sin) {
      const p = y * width + x;
      const c = coverage[p];
      if (c === 0) continue;
      if (c === 255) {
        out[p] = 255;
        continue;
      }
      const cx = Math.floor((u - Math.floor(u)) * CELL);
      const cy = Math.floor((v - Math.floor(v)) * CELL);
      if (c >= cell[cy * CELL + cx]) out[p] = 255;
    }
  }
  return out;
}

/**
 * Erwartete Druckfarbe aus Deckungen (Neugebauer/Demichel), ohne Rasterpunkte:
 * zeigt die Mischwirkung aus Betrachtungsabstand, frei von Moiré.
 */
function simulateCoverage(coverages, count, palette) {
  const n = palette.inkCount;
  const states = palette.masks.length;
  const rgb = new Uint8Array(count * 3);
  const c = new Float64Array(n);
  const cache = new Map();
  for (let p = 0; p < count; p++) {
    let key = 0;
    for (let i = 0; i < n; i++) key = key * 256 + coverages[i][p];
    let color = cache.get(key);
    if (!color) {
      for (let i = 0; i < n; i++) c[i] = coverages[i][p] / 255;
      let x = 0;
      let y = 0;
      let z = 0;
      for (let s = 0; s < states; s++) {
        const mask = palette.masks[s];
        let w = 1;
        for (let i = 0; i < n; i++) w *= mask[i] ? c[i] : 1 - c[i];
        if (w === 0) continue;
        const xyz = palette.xyz[s];
        x += w * xyz[0];
        y += w * xyz[1];
        z += w * xyz[2];
      }
      color = xyzToRgb(x, y, z);
      if (cache.size < 200000) cache.set(key, color);
    }
    rgb[p * 3] = color[0];
    rgb[p * 3 + 1] = color[1];
    rgb[p * 3 + 2] = color[2];
  }
  return rgb;
}

module.exports = { SHAPES, thresholdMap, toneLut, applyLut, rasterize, simulateCoverage };
