"use strict";

// Reine Rechenlogik ohne Photoshop-Abhängigkeit, damit sie auch unter Node
// getestet werden kann. Vereinfachtes Modell für den Machbarkeitstest:
// Überdruck = Papier × Farbe 1 × Farbe 2 × … (wie Füllmethode "Multiplizieren"),
// Zuordnung per nächster Farbe im sRGB-Raum.

const TRANSPARENT = 255;

function hexToRgb(hex) {
  const match = /^#?([0-9a-f]{6})$/i.exec(String(hex).trim());
  if (!match) {
    throw new Error(`Ungültige Farbe: "${hex}" (erwartet z. B. #e63946)`);
  }
  const value = parseInt(match[1], 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

// Zustand s: Bit i gesetzt = Farbe i wird gedruckt.
function buildStates(paper, inks) {
  const states = [];
  for (let state = 0; state < 1 << inks.length; state++) {
    const color = paper.map((v) => v / 255);
    inks.forEach((ink, i) => {
      if (state & (1 << i)) {
        for (let k = 0; k < 3; k++) color[k] *= ink[k] / 255;
      }
    });
    states.push(color.map((v) => Math.round(v * 255)));
  }
  return states;
}

function nearestState(r, g, b, states) {
  let best = 0;
  let bestDistance = Infinity;
  for (let s = 0; s < states.length; s++) {
    const dr = r - states[s][0];
    const dg = g - states[s][1];
    const db = b - states[s][2];
    const distance = dr * dr + dg * dg + db * db;
    if (distance < bestDistance) {
      bestDistance = distance;
      best = s;
    }
  }
  return best;
}

// Nachschlagetabelle mit 5 Bit pro Kanal (32768 Einträge).
function buildLut(states) {
  const lut = new Uint8Array(32 * 32 * 32);
  for (let r = 0; r < 32; r++) {
    for (let g = 0; g < 32; g++) {
      for (let b = 0; b < 32; b++) {
        lut[(r << 10) | (g << 5) | b] = nearestState(
          r * 8 + 4,
          g * 8 + 4,
          b * 8 + 4,
          states,
        );
      }
    }
  }
  return lut;
}

// pixels: verschachtelte 8-Bit-Werte (RGB oder RGBA), components = 3 oder 4.
// Liefert pro Pixel den Zustandsindex, TRANSPARENT für leere Pixel.
function classify(pixels, pixelCount, components, states) {
  const lut = buildLut(states);
  const indices = new Uint8Array(pixelCount);
  for (let p = 0, o = 0; p < pixelCount; p++, o += components) {
    if (components === 4 && pixels[o + 3] < 128) {
      indices[p] = TRANSPARENT;
      continue;
    }
    indices[p] =
      lut[((pixels[o] >> 3) << 10) | ((pixels[o + 1] >> 3) << 5) | (pixels[o + 2] >> 3)];
  }
  return indices;
}

// Schreibt die Region (Breite × Höhe, Versatz left/top) in dokumentgroße
// Masken: 255 = Farbe wird gedruckt, 0 = nicht. Außerhalb der Region bleibt 0.
function buildMasks(indices, region, docWidth, docHeight, inkCount) {
  const masks = [];
  for (let i = 0; i < inkCount; i++) {
    masks.push(new Uint8Array(docWidth * docHeight));
  }
  const { left, top, width, height } = region;
  for (let y = 0; y < height; y++) {
    const docY = top + y;
    if (docY < 0 || docY >= docHeight) continue;
    for (let x = 0; x < width; x++) {
      const docX = left + x;
      if (docX < 0 || docX >= docWidth) continue;
      const state = indices[y * width + x];
      if (state === TRANSPARENT) continue;
      const target = docY * docWidth + docX;
      for (let i = 0; i < inkCount; i++) {
        if (state & (1 << i)) masks[i][target] = 255;
      }
    }
  }
  return masks;
}

module.exports = {
  TRANSPARENT,
  hexToRgb,
  buildStates,
  nearestState,
  classify,
  buildMasks,
};
