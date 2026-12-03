"use strict";

const { rgbToLab, deltaE2000, xyzToLab, linearRgbToXyz } = require("./color.js");

const UNKNOWN = 255;
const GRID = 33; // Stützstellen pro Kanal für die Raster-Deckungstabelle
const DRAFT_GRID = 17; // gröbere Tabelle für die Schnellvorschau
const DRAFT_BITS = 5; // Schnellvorschau Vollton: 32 Stufen je Kanal

function srgbToLinear(v) {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function rgbFloatToLab(r, g, b) {
  const [x, y, z] = linearRgbToXyz(srgbToLinear(r), srgbToLinear(g), srgbToLinear(b));
  return xyzToLab(x, y, z);
}

/**
 * Zustandsgewichte wie in der Python-App: Summe der Farb-Biases, Papier-Bias für
 * Zustand 0, zusätzlicher Bias je Mischfarbe.
 */
function stateBiases(palette, inkBiases, paperBias, overprintBiases) {
  const biases = palette.masks.map((mask) =>
    mask.reduce((sum, on, i) => sum + (on ? inkBiases[i] : 0), 0),
  );
  biases[0] = paperBias;
  for (const [state, bias] of overprintBiases || []) {
    if (state > 0 && state < biases.length) biases[state] += bias;
  }
  return biases;
}

// Neugebauer/Demichel: erwartete Farbe gerasterter, sich überlagernder Punkte.
// Mischung in XYZ (linearer Reflexionsgrad), nicht in sRGB.
function neugebauerXyz(coverage, palette, out = [0, 0, 0]) {
  out[0] = out[1] = out[2] = 0;
  const n = palette.inkCount;
  for (let s = 0; s < palette.masks.length; s++) {
    const mask = palette.masks[s];
    let w = 1;
    for (let i = 0; i < n; i++) w *= mask[i] ? coverage[i] : 1 - coverage[i];
    if (w === 0) continue;
    const xyz = palette.xyz[s];
    out[0] += w * xyz[0];
    out[1] += w * xyz[1];
    out[2] += w * xyz[2];
  }
  return out;
}

function neugebauerLab(coverage, palette, out) {
  const xyz = neugebauerXyz(coverage, palette);
  return xyzToLab(xyz[0], xyz[1], xyz[2], out);
}

// Kleines lineares Gleichungssystem (n ≤ 5) per Gauß-Elimination.
function solve(A, b) {
  const n = b.length;
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(A[r][col]) > Math.abs(A[pivot][col])) pivot = r;
    }
    [A[col], A[pivot]] = [A[pivot], A[col]];
    [b[col], b[pivot]] = [b[pivot], b[col]];
    const d = A[col][col] || 1e-12;
    for (let r = col + 1; r < n; r++) {
      const f = A[r][col] / d;
      for (let c = col; c < n; c++) A[r][c] -= f * A[col][c];
      b[r] -= f * b[col];
    }
  }
  const x = new Array(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let s = b[r];
    for (let c = r + 1; c < n; c++) s -= A[r][c] * x[c];
    x[r] = s / (A[r][r] || 1e-12);
  }
  return x;
}

/**
 * Passt die Deckungen so an, dass die Neugebauer-Mischung die Zielfarbe trifft
 * (gedämpftes Gauß-Newton-Verfahren). Eine leichte Bindung an die Startwerte
 * hält die Lösung nahe an der Zuordnung samt Biases, wenn mehrere
 * Kombinationen dieselbe Farbe ergeben.
 */
function refineCoverage(target, start, palette) {
  const n = start.length;
  const W = 4; // Gewicht der Bindung an die Startwerte (ΔE² je Deckung²)
  const sqrtW = Math.sqrt(W);
  const c = start.slice();
  const lab = [0, 0, 0];
  const probe = [0, 0, 0];
  for (let iter = 0; iter < 8; iter++) {
    neugebauerLab(c, palette, lab);
    const r = [lab[0] - target[0], lab[1] - target[1], lab[2] - target[2]];
    const J = [];
    for (let i = 0; i < n; i++) {
      const h = c[i] > 0.5 ? -1e-3 : 1e-3;
      const old = c[i];
      c[i] = old + h;
      neugebauerLab(c, palette, probe);
      c[i] = old;
      J.push([(probe[0] - lab[0]) / h, (probe[1] - lab[1]) / h, (probe[2] - lab[2]) / h]);
    }
    const A = [];
    const g = [];
    for (let i = 0; i < n; i++) {
      A.push([]);
      for (let j = 0; j < n; j++) {
        A[i].push(
          J[i][0] * J[j][0] + J[i][1] * J[j][1] + J[i][2] * J[j][2] + (i === j ? W + 1e-3 : 0),
        );
      }
      g.push(-(J[i][0] * r[0] + J[i][1] * r[1] + J[i][2] * r[2] + sqrtW * sqrtW * (c[i] - start[i])));
    }
    const delta = solve(A, g);
    let change = 0;
    for (let i = 0; i < n; i++) {
      const next = Math.min(1, Math.max(0, c[i] + delta[i]));
      change = Math.max(change, Math.abs(next - c[i]));
      c[i] = next;
    }
    if (change < 1e-3) break;
  }
  return c;
}

class Classifier {
  constructor(palette, { inkBiases, paperBias = 0, overprintBiases = new Map() }) {
    this.palette = palette;
    this.biases = stateBiases(palette, inkBiases, paperBias, overprintBiases);
    this.cache = null; // exakte Zuordnung je 24-Bit-Farbe, lazy
    this.draftCache = null; // grobe Zuordnung je 15-Bit-Farbe (Schnellvorschau), lazy
    this.coverageTables = new Map();
    this.neutralRamp = this.findNeutralRamp();
  }

  classifyColor(r, g, b) {
    const lab = rgbToLab(r, g, b);
    const palette = this.palette;
    let best = 0;
    let bestDistance = Infinity;
    for (let s = 0; s < palette.lab.length; s++) {
      const t = palette.lab[s];
      const d = deltaE2000(lab[0], lab[1], lab[2], t[0], t[1], t[2]) - this.biases[s];
      if (d < bestDistance) {
        bestDistance = d;
        best = s;
      }
    }
    return best;
  }

  /**
   * Vollton: jeder Pixel bekommt den nächstgelegenen Zustand (ΔE00 − Bias).
   * Exakt je Farbe statt über eine grobe Tabelle; Ergebnisse werden je
   * 24-Bit-Farbe zwischengespeichert. Transparente Pixel = Papier.
   * draft: Schnellvorschau über eine grobe Tabelle (32 Stufen je Kanal, wie
   * die Python-App), solange Regler bewegt werden.
   */
  classify(pixels, count, components, draft = false) {
    if (draft) return this.classifyDraft(pixels, count, components);
    if (!this.cache) this.cache = new Uint8Array(1 << 24).fill(UNKNOWN);
    const cache = this.cache;
    const out = new Uint8Array(count);
    for (let p = 0, o = 0; p < count; p++, o += components) {
      if (components === 4 && pixels[o + 3] < 128) continue;
      const key = (pixels[o] << 16) | (pixels[o + 1] << 8) | pixels[o + 2];
      let state = cache[key];
      if (state === UNKNOWN) {
        state = this.classifyColor(pixels[o], pixels[o + 1], pixels[o + 2]);
        cache[key] = state;
      }
      out[p] = state;
    }
    return out;
  }

  classifyDraft(pixels, count, components) {
    const shift = 8 - DRAFT_BITS;
    const half = 1 << (shift - 1);
    if (!this.draftCache) this.draftCache = new Uint8Array(1 << (3 * DRAFT_BITS)).fill(UNKNOWN);
    const cache = this.draftCache;
    const out = new Uint8Array(count);
    for (let p = 0, o = 0; p < count; p++, o += components) {
      if (components === 4 && pixels[o + 3] < 128) continue;
      const r = pixels[o] >> shift;
      const g = pixels[o + 1] >> shift;
      const b = pixels[o + 2] >> shift;
      const key = (r << (2 * DRAFT_BITS)) | (g << DRAFT_BITS) | b;
      let state = cache[key];
      if (state === UNKNOWN) {
        state = this.classifyColor((r << shift) + half, (g << shift) + half, (b << shift) + half);
        cache[key] = state;
      }
      out[p] = state;
    }
    return out;
  }

  findNeutralRamp() {
    const { lab, masks } = this.palette;
    const neutral = [];
    lab.forEach((v, s) => {
      if (Math.hypot(v[1], v[2]) <= 2) neutral.push(s);
    });
    let best = null;
    let bestScore = [0, 0];
    for (let i = 0; i < neutral.length; i++) {
      for (let j = i + 1; j < neutral.length; j++) {
        const a = masks[neutral[i]];
        const b = masks[neutral[j]];
        if (a.filter((v, k) => v !== b[k]).length !== 1) continue;
        const span = Math.abs(lab[neutral[i]][0] - lab[neutral[j]][0]);
        const plates = a.reduce((s, v) => s + v, 0) + b.reduce((s, v) => s + v, 0);
        const better =
          span > bestScore[0] || (span === bestScore[0] && -plates > bestScore[1]);
        if (span > 1 && better) {
          best = [neutral[i], neutral[j]];
          bestScore = [span, -plates];
        }
      }
    }
    return best;
  }

  // Neutrale Töne über eine einzige neutrale Farbachse wiedergeben
  // (Port von _preserve_neutral_tones), hier je Tabellenpunkt.
  preserveNeutral(rgb, lab, coverage) {
    if (!this.neutralRamp) return;
    const ptp = Math.max(...rgb) - Math.min(...rgb);
    if (ptp > 48) return;
    const chroma = Math.hypot(lab[1], lab[2]);
    if (chroma >= 12) return;
    const [first, second] = this.neutralRamp;
    const { rgb: prgb, lab: plab, masks } = this.palette;
    const start = prgb[first];
    const dir = [0, 1, 2].map((k) => prgb[second][k] - start[k]);
    const len2 = dir[0] ** 2 + dir[1] ** 2 + dir[2] ** 2;
    if (len2 < 1e-6) return;
    let fraction =
      ((rgb[0] - start[0]) * dir[0] + (rgb[1] - start[1]) * dir[1] + (rgb[2] - start[2]) * dir[2]) /
      len2;
    fraction = Math.min(1, Math.max(0, fraction));
    const span = Math.max(1, deltaE2000(...plab[first], ...plab[second]));
    const biasDiff = this.biases[second] - this.biases[first];
    const odds = Math.exp(Math.min(20, Math.max(-20, (2 * biasDiff) / span)));
    fraction = (fraction * odds) / (1 - fraction + fraction * odds);
    const transition = Math.min(1, Math.max(0, (chroma - 4) / 8));
    const strength = 1 - transition * transition * (3 - 2 * transition);
    for (let i = 0; i < coverage.length; i++) {
      const ramp = (1 - fraction) * masks[first][i] + fraction * masks[second][i];
      coverage[i] = ramp * strength + coverage[i] * (1 - strength);
    }
  }

  /**
   * Tabelle der Rasterdeckungen je Farbe (GRID³ Stützstellen):
   * 1. Startwerte wie in der App: inverse ΔE-Gewichte der nächsten Zustände.
   * 2. Optional (refine 0…1): Annäherung an die farbmetrisch passende
   *    Neugebauer-Lösung, damit Mischtöne im Druck stimmen.
   * 3. Neutrale Töne über die neutrale Achse.
   */
  coverageTable(softness, refine, grid = GRID) {
    const key = `${softness}|${refine}|${grid}`;
    if (this.coverageTables.has(key)) return this.coverageTables.get(key);
    const palette = this.palette;
    const n = palette.inkCount;
    const states = palette.lab.length;
    const neighbors = Math.min(4, states);
    const power = 1 + 2 / Math.max(0.1, softness);
    const table = new Float32Array(grid * grid * grid * n);
    const distances = new Float64Array(states);
    const sorted = new Float64Array(states);
    const coverage = new Array(n);
    let offset = 0;
    for (let ri = 0; ri < grid; ri++) {
      for (let gi = 0; gi < grid; gi++) {
        for (let bi = 0; bi < grid; bi++, offset += n) {
          const rgb = [(ri * 255) / (grid - 1), (gi * 255) / (grid - 1), (bi * 255) / (grid - 1)];
          const lab = rgbFloatToLab(rgb[0], rgb[1], rgb[2]);
          for (let s = 0; s < states; s++) {
            const t = palette.lab[s];
            distances[s] = deltaE2000(lab[0], lab[1], lab[2], t[0], t[1], t[2]) - this.biases[s];
            sorted[s] = distances[s];
          }
          sorted.sort();
          const cutoff = sorted[neighbors - 1];
          coverage.fill(0);
          let total = 0;
          for (let s = 0; s < states; s++) {
            if (distances[s] > cutoff) continue;
            const w = Math.max(distances[s], 1e-3) ** -power;
            total += w;
            const mask = palette.masks[s];
            for (let i = 0; i < n; i++) if (mask[i]) coverage[i] += w;
          }
          for (let i = 0; i < n; i++) coverage[i] /= total;
          if (refine > 0) {
            const fitted = refineCoverage(lab, coverage, palette);
            for (let i = 0; i < n; i++) coverage[i] += refine * (fitted[i] - coverage[i]);
          }
          this.preserveNeutral(rgb, lab, coverage);
          for (let i = 0; i < n; i++) table[offset + i] = coverage[i];
        }
      }
    }
    this.coverageTables.set(key, table);
    return table;
  }

  /**
   * Deckung je Druckfarbe (0…255) für jeden Pixel, trilinear aus der Tabelle
   * interpoliert (vermeidet Stufen in Verläufen). Liefert ein Array von n
   * Uint8Arrays.
   */
  coverages(pixels, count, components, softness, refine, draft = false) {
    const grid = draft ? DRAFT_GRID : GRID;
    const table = this.coverageTable(softness, refine, grid);
    const n = this.palette.inkCount;
    const out = [];
    for (let i = 0; i < n; i++) out.push(new Uint8Array(count));
    const index = new Int32Array(256);
    const frac = new Float32Array(256);
    for (let v = 0; v < 256; v++) {
      const f = (v * (grid - 1)) / 255;
      const i0 = Math.min(grid - 2, Math.floor(f));
      index[v] = i0;
      frac[v] = f - i0;
    }
    const sR = grid * grid * n;
    const sG = grid * n;
    const acc = new Float32Array(n);
    for (let p = 0, o = 0; p < count; p++, o += components) {
      if (components === 4 && pixels[o + 3] < 128) continue;
      const r = pixels[o];
      const g = pixels[o + 1];
      const b = pixels[o + 2];
      const base = index[r] * sR + index[g] * sG + index[b] * n;
      const fr = frac[r];
      const fg = frac[g];
      const fb = frac[b];
      acc.fill(0);
      for (let corner = 0; corner < 8; corner++) {
        const dr = corner & 4 ? 1 : 0;
        const dg = corner & 2 ? 1 : 0;
        const db = corner & 1 ? 1 : 0;
        const w = (dr ? fr : 1 - fr) * (dg ? fg : 1 - fg) * (db ? fb : 1 - fb);
        if (w === 0) continue;
        const at = base + dr * sR + dg * sG + db * n;
        for (let i = 0; i < n; i++) acc[i] += w * table[at + i];
      }
      for (let i = 0; i < n; i++) out[i][p] = Math.round(Math.min(1, Math.max(0, acc[i])) * 255);
    }
    return out;
  }
}

module.exports = {
  Classifier,
  stateBiases,
  neugebauerXyz,
  neugebauerLab,
  refineCoverage,
};
