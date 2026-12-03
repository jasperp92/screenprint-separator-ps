"use strict";

const { t } = require("../i18n.js");

const { rgbToLab, labToRgb, labToXyz } = require("./color.js");

// Alle Überdruckzustände in der Reihenfolge der Python-App:
// 0 = Papier, dann einzelne Farben, dann Paare, Dreier, … (itertools.combinations).
function stateMasks(inkCount) {
  const masks = [new Array(inkCount).fill(0)];
  const pick = (start, remaining, chosen) => {
    if (remaining === 0) {
      const mask = new Array(inkCount).fill(0);
      chosen.forEach((i) => (mask[i] = 1));
      masks.push(mask);
      return;
    }
    for (let i = start; i <= inkCount - remaining; i++) {
      pick(i + 1, remaining - 1, [...chosen, i]);
    }
  };
  for (let count = 1; count <= inkCount; count++) pick(0, count, []);
  return masks;
}

function maskCode(mask) {
  return mask.reduce((code, active, i) => code | (active ? 1 << i : 0), 0);
}

/**
 * Baut die Überdruckpalette (Port von build_overprint_palette).
 *
 * inks: [{ name, rgb: [r,g,b], lab: [L,a,b], opacity }]
 * options.measured: Map<stateIndex, [L,a,b]> für gemessene oder gewählte Mischfarben
 */
function buildPalette(inks, paperRgb, options = {}) {
  const {
    paperLab = null,
    ignorePaper = false,
    preserveSolid = false,
    measured = new Map(),
  } = options;
  if (inks.length < 1 || inks.length > 5) {
    throw new Error(t("The separation needs one to five inks."));
  }

  const masks = stateMasks(inks.length);
  const rgb = [];
  const names = [];
  for (const mask of masks) {
    let result = ignorePaper ? null : paperRgb.slice();
    const active = ["0"];
    mask.forEach((on, i) => {
      if (!on) return;
      const ink = inks[i].rgb;
      if (result === null) {
        result = ink.slice();
      } else {
        const alpha = Math.min(1, Math.max(0, inks[i].opacity));
        result = result.map((v, k) => v * (1 - alpha) + ink[k] * alpha);
      }
      active.push(String(i + 1));
    });
    if (result === null) result = paperRgb.slice();
    rgb.push(result.map((v) => Math.min(255, Math.max(0, Math.round(v)))));
    names.push(active.join(" + "));
  }

  const lab = rgb.map(([r, g, b]) => rgbToLab(r, g, b));
  if (paperLab) lab[0] = paperLab.slice();
  if (preserveSolid) {
    inks.forEach((ink, i) => {
      lab[i + 1] = ink.lab.slice();
      rgb[i + 1] = ink.rgb.slice();
    });
  }
  for (const [state, values] of measured) {
    if (state >= 0 && state < lab.length) {
      lab[state] = values.slice();
      rgb[state] = labToRgb(values[0], values[1], values[2]);
    }
  }

  const codes = masks.map(maskCode);
  const stateByCode = new Uint8Array(1 << inks.length);
  codes.forEach((code, state) => (stateByCode[code] = state));
  // XYZ der Zustände für die Neugebauer-Mischung im Raster (ohne Abschneiden
  // gemessener Farben, die außerhalb von sRGB liegen).
  const xyz = lab.map(([L, a, b]) => labToXyz(L, a, b));

  return { inkCount: inks.length, masks, codes, stateByCode, rgb, lab, xyz, names };
}

// Zustände mit mindestens zwei Druckfarben (die Mischfarben).
function mixedStates(palette) {
  const result = [];
  palette.masks.forEach((mask, state) => {
    if (mask.reduce((s, v) => s + v, 0) >= 2) result.push(state);
  });
  return result;
}

module.exports = { stateMasks, maskCode, buildPalette, mixedStates };
