"use strict";

const { gaussianBlur, scaledOddSize, modeFilter, trapMask } = require("./filters.js");
const { toneLut, applyLut, rasterize, simulateCoverage } = require("./halftone.js");

/**
 * Separation eines Bildausschnitts.
 *
 * src: { pixels, width, height, components, left, top }  (left/top = Lage im Dokument
 *      in Pixeln dieser Auflösung, für ein lückenloses Raster)
 * job: {
 *   palette, classifier, settings, angles,
 *   dpi,    // Pixel pro Zoll in dieser Auflösung
 *   scale,  // Verhältnis zu voller Auflösung (Vorschau < 1); Filter in Pixeln
 *           // werden damit skaliert, damit Vorschau und Ergebnis übereinstimmen
 *   draft,  // Schnellvorschau: grobe Farbtabellen (nur Vorschau)
 *   halftoneView: "blend" | "dots" | "coverage"
 *      blend    = Mischwirkung (Neugebauer), Masken = Deckung
 *      dots     = echte Rasterpunkte, Masken binär
 *      coverage = Graustufen-Deckung als Maske (Rastern übernimmt der RIP)
 * }
 * Ergebnis: { masks: Uint8Array[] (0…255 je Farbe), simulation: Uint8Array (RGB) }
 */
function separate(src, job) {
  const { pixels, width, height, components } = src;
  const { palette, classifier, settings, angles, dpi, scale = 1 } = job;
  const count = width * height;
  const n = palette.inkCount;

  if (settings.mode === "halftone") {
    const masks = classifier.coverages(
      pixels,
      count,
      components,
      settings.softness,
      settings.refine,
      job.draft,
    );
    const sigma = settings.smoothSize >= 3 ? (settings.smoothSize / 2) * scale : 0;
    const lut = toneLut(settings.gamma, settings.minDot / 100, settings.maxDot / 100);
    for (let i = 0; i < n; i++) {
      if (sigma > 0) masks[i] = gaussianBlur(masks[i], width, height, sigma);
      applyLut(masks[i], lut);
    }
    if (job.halftoneView !== "dots") {
      return { masks, simulation: simulateCoverage(masks, count, palette) };
    }
    for (let i = 0; i < n; i++) {
      masks[i] = rasterize(masks[i], width, height, {
        dpi,
        lpi: settings.lpi,
        angle: angles[i],
        shape: settings.shape,
        xOffset: src.left || 0,
        yOffset: src.top || 0,
      });
    }
    return { masks, simulation: simulateMasks(masks, count, palette) };
  }

  let indices = classifier.classify(pixels, count, components, job.draft);
  const size = scaledOddSize(settings.smoothSize, scale);
  if (size >= 3) indices = modeFilter(indices, width, height, size, palette.masks.length);
  const masks = [];
  for (let i = 0; i < n; i++) {
    const mask = new Uint8Array(count);
    for (let p = 0; p < count; p++) if (palette.masks[indices[p]][i]) mask[p] = 255;
    masks.push(mask);
  }
  indices = null;
  const trapRadius = (settings.trapMm / 25.4) * dpi;
  if (trapRadius > 0) {
    for (let i = 0; i < n; i++) masks[i] = trapMask(masks[i], width, height, trapRadius);
  }
  return { masks, simulation: simulateMasks(masks, count, palette) };
}

// Simulation aus Binärmasken: jeder Pixel zeigt die Farbe seines Überdruckzustands.
function simulateMasks(masks, count, palette) {
  const rgb = new Uint8Array(count * 3);
  const n = masks.length;
  for (let p = 0; p < count; p++) {
    let code = 0;
    for (let i = 0; i < n; i++) if (masks[i][p] >= 128) code |= 1 << i;
    const color = palette.rgb[palette.stateByCode[code]];
    rgb[p * 3] = color[0];
    rgb[p * 3 + 1] = color[1];
    rgb[p * 3 + 2] = color[2];
  }
  return rgb;
}

/**
 * Flächenanteil jedes Überdruckzustands. Binärmasken werden gezählt, bei
 * Deckungen (Mischwirkung) gelten die Neugebauer-Gewichte.
 */
function stateShares(masks, count, palette, binary) {
  const shares = new Float64Array(palette.masks.length);
  const n = masks.length;
  if (!count) return Array.from(shares);
  if (binary) {
    for (let p = 0; p < count; p++) {
      let code = 0;
      for (let i = 0; i < n; i++) if (masks[i][p] >= 128) code |= 1 << i;
      shares[palette.stateByCode[code]]++;
    }
  } else {
    const step = Math.max(1, Math.floor(count / 200000));
    let samples = 0;
    for (let p = 0; p < count; p += step, samples++) {
      for (let s = 0; s < palette.masks.length; s++) {
        const mask = palette.masks[s];
        let w = 1;
        for (let i = 0; i < n; i++) {
          const c = masks[i][p] / 255;
          w *= mask[i] ? c : 1 - c;
        }
        shares[s] += w;
      }
    }
    return Array.from(shares, (v) => v / samples);
  }
  return Array.from(shares, (v) => v / count);
}

module.exports = { separate, simulateMasks, stateShares };
