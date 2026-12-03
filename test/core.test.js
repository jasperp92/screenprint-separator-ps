"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const golden = require("./fixtures/python-golden.json");
const { rgbToLab, labToRgb, deltaE2000, cmykToRgb } = require("../plugin/core/color.js");
const { buildPalette, stateMasks } = require("../plugin/core/palette.js");
const { Classifier, neugebauerLab } = require("../plugin/core/classifier.js");
const { modeFilter, trapMask } = require("../plugin/core/filters.js");
const { rasterize, toneLut } = require("../plugin/core/halftone.js");
const { separate } = require("../plugin/core/separate.js");
const { encodeFilmTiff } = require("../plugin/core/tiff.js");
const { defaultState, makeLibrary, buildModel } = require("../plugin/core/model.js");

const close = (a, b, tol) => assert.ok(Math.abs(a - b) <= tol, `${a} ≉ ${b} (±${tol})`);

test("CIEDE2000 stimmt mit Referenzpaaren (Sharma et al.) überein", () => {
  const pairs = [
    [[50, 2.6772, -79.7751], [50, 0, -82.7485], 2.0425],
    [[50, 3.1571, -77.2803], [50, 0, -82.7485], 2.8615],
    [[50, -1.3802, -84.2814], [50, 0, -82.7485], 1.0],
    [[50, 2.5, 0], [56, -27, -3], 31.903],
    [[60.2574, -34.0099, 36.2677], [60.4626, -34.1751, 39.4387], 1.2644],
  ];
  for (const [a, b, expected] of pairs) close(deltaE2000(...a, ...b), expected, 1e-3);
});

test("sRGB ↔ Lab D50", () => {
  const white = rgbToLab(255, 255, 255);
  close(white[0], 100, 0.01);
  close(white[1], 0, 0.05);
  close(white[2], 0, 0.05);
  for (const rgb of [[12, 200, 90], [250, 30, 30], [128, 128, 128]]) {
    assert.deepEqual(labToRgb(...rgbToLab(...rgb)), rgb);
  }
});

test("Zustandsreihenfolge wie itertools.combinations", () => {
  assert.deepEqual(stateMasks(3), [
    [0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1], [1, 1, 0], [1, 0, 1], [0, 1, 1], [1, 1, 1],
  ]);
});

for (const c of golden.cases) {
  test(`Palette und Zuordnung wie Python-App: ${c.name}`, () => {
    const inks = c.inks.map((ink) => {
      const rgb = cmykToRgb(ink.cmyk);
      return { rgb, lab: rgbToLab(...rgb), opacity: ink.opacity };
    });
    const measured = new Map(Object.entries(c.measured).map(([k, v]) => [Number(k), v]));
    const palette = buildPalette(inks, c.paper, { ignorePaper: c.ignorePaper, measured });
    palette.rgb.forEach((rgb, s) => rgb.forEach((v, k) => close(v, c.paletteRgb[s][k], 1)));
    palette.lab.forEach((lab, s) => lab.forEach((v, k) => close(v, c.paletteLab[s][k], 0.6)));

    const classifier = new Classifier(palette, {
      inkBiases: c.inks.map((ink) => ink.bias),
      paperBias: c.paperBias,
    });
    const pixels = Uint8Array.from(golden.colors.flat());
    const labels = classifier.classify(pixels, golden.colors.length, 3);
    const same = c.labels.filter((label, i) => label === labels[i]).length;
    assert.ok(same >= golden.colors.length * 0.98, `${same}/${golden.colors.length} gleich`);
  });
}

function cmyModel(refine) {
  const inks = [[0, 255, 255], [255, 0, 255], [255, 255, 0]].map((rgb) => ({
    rgb, lab: rgbToLab(...rgb), opacity: 1,
  }));
  // Multiplikative Überdrucke, damit Neugebauer-Primärfarben realistisch sind.
  const palette = buildPalette(inks, [255, 255, 255]);
  palette.masks.forEach((mask, s) => {
    const rgb = [255, 255, 255].map((v, k) =>
      mask.reduce((acc, on, i) => (on ? (acc * inks[i].rgb[k]) / 255 : acc), v));
    palette.lab[s] = rgbToLab(...rgb.map(Math.round));
  });
  const { labToXyz } = require("../plugin/core/color.js");
  palette.xyz = palette.lab.map((lab) => labToXyz(...lab));
  return { palette, classifier: new Classifier(palette, { inkBiases: [0, 0, 0] }), refine };
}

test("Rasterdeckung: Papier = 0, Vollton = 100 %", () => {
  const { classifier } = cmyModel(0.75);
  const pixels = Uint8Array.from([255, 255, 255, 0, 255, 255]);
  const cov = classifier.coverages(pixels, 2, 3, 4, 0.75);
  assert.deepEqual([cov[0][0], cov[1][0], cov[2][0]], [0, 0, 0]);
  assert.ok(cov[0][1] > 240 && cov[1][1] < 15 && cov[2][1] < 15, `${cov.map((c) => c[1])}`);
});

test("Neugebauer-Optimierung trifft Mischtöne genauer", () => {
  const { classifier, palette } = cmyModel(1);
  const targets = [[200, 120, 80], [90, 160, 200], [128, 128, 128], [230, 210, 120]];
  for (const rgb of targets) {
    const target = rgbToLab(...rgb);
    const pixels = Uint8Array.from(rgb);
    const error = (refine) => {
      const cov = classifier.coverages(pixels, 1, 3, 4, refine).map((c) => c[0] / 255);
      const lab = neugebauerLab(cov, palette, [0, 0, 0]);
      return deltaE2000(...lab, ...target);
    };
    assert.ok(error(1) <= error(0) + 0.5, `${rgb}: ${error(1)} > ${error(0)}`);
  }
});

test("Rastern: Deckung entspricht dem Punktanteil", () => {
  const size = 400;
  for (const value of [0, 64, 128, 191, 255]) {
    const coverage = new Uint8Array(size * size).fill(value);
    const dots = rasterize(coverage, size, size, { dpi: 600, lpi: 45, angle: 15, shape: "circle" });
    const share = dots.reduce((s, v) => s + (v ? 1 : 0), 0) / dots.length;
    close(share, value / 255, 0.02);
  }
  const lut = toneLut(1, 0.02, 0.98);
  assert.equal(lut[3], 0);
  assert.equal(lut[252], 255);
});

test("Mehrheitsfilter entfernt Einzelpixel", () => {
  const indices = new Uint8Array(25);
  indices[12] = 1;
  assert.equal(modeFilter(indices, 5, 5, 3, 2)[12], 0);
});

test("Trapping erweitert eine Fläche um etwa den Radius", () => {
  const w = 60;
  const mask = new Uint8Array(w * w);
  for (let y = 20; y < 40; y++) for (let x = 20; x < 40; x++) mask[y * w + x] = 255;
  const trapped = trapMask(mask, w, w, 4);
  const row = Array.from(trapped.slice(30 * w, 31 * w)).map((v) => (v ? 1 : 0));
  const first = row.indexOf(1);
  assert.ok(first >= 14 && first <= 18, `Beginn bei ${first}`);
});

test("Film-TIFF: Kopf und Bits", () => {
  const mask = Uint8Array.from([255, 0, 0, 0, 0, 0, 0, 0, 255, 0]);
  const tiff = new Uint8Array(encodeFilmTiff(mask, 10, 1, 600));
  assert.equal(String.fromCharCode(tiff[0], tiff[1]), "II");
  const data = tiff.slice(tiff.length - 2);
  assert.deepEqual([...data], [0b10000000, 0b10000000]);
  const mirrored = new Uint8Array(encodeFilmTiff(mask, 10, 1, 600, { mirror: true }));
  assert.deepEqual([...mirrored.slice(mirrored.length - 2)], [0b01000000, 0b01000000]);
});

test("Gesamtablauf mit Standardzustand: Vollton und Raster", () => {
  const state = defaultState();
  const library = makeLibrary();
  const model = buildModel(state, library);
  const w = 40;
  const pixels = new Uint8Array(w * w * 3);
  for (let p = 0; p < w * w; p++) {
    pixels[p * 3] = (p % w) * 6;
    pixels[p * 3 + 1] = Math.floor(p / w) * 6;
    pixels[p * 3 + 2] = 128;
  }
  const src = { pixels, width: w, height: w, components: 3, left: 0, top: 0 };
  for (const mode of ["solid", "halftone"]) {
    const settings = { ...state.settings, mode };
    const result = separate(src, { ...model, settings, dpi: 300, scale: 1, halftoneView: "dots" });
    assert.equal(result.masks.length, 3);
    assert.equal(result.simulation.length, w * w * 3);
  }
});

test("PNG-Ausweichweg: gültige Struktur", () => {
  const { encodePng, base64, crc32 } = require("../plugin/core/png.js");
  const png = encodePng(Uint8Array.from([255, 0, 0, 0, 255, 0]), 2, 1);
  assert.deepEqual([...png.slice(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  const iend = png.slice(png.length - 12);
  assert.equal(String.fromCharCode(...iend.slice(4, 8)), "IEND");
  assert.equal(crc32(iend, 4, 8), 0xae426082);
  assert.equal(base64(Uint8Array.from([77, 97, 110])), "TWFu");
  assert.equal(base64(Uint8Array.from([77])), "TQ==");
  const zlib = require("node:zlib");
  const idat = png.slice(33 + 8, png.length - 12 - 4);
  assert.deepEqual([...zlib.inflateSync(Buffer.from(idat))], [0, 255, 0, 0, 0, 255, 0]);
});

test("Zoomausschnitt: Rand, Lage und Vergrößerung", () => {
  const { cropSource, cutAndZoom } = require("../plugin/core/view.js");
  const w = 10;
  const pixels = new Uint8Array(w * w * 3);
  for (let p = 0; p < w * w; p++) pixels[p * 3] = p;
  const full = { pixels, width: w, height: w, components: 3, left: 100, top: 50 };
  const crop = cropSource(full, 4, 4, 2, 2, 3);
  assert.deepEqual([crop.left, crop.top, crop.width, crop.height], [101, 51, 8, 8]);
  assert.deepEqual(crop.inner, { x: 3, y: 3, width: 2, height: 2 });
  const zoomed = cutAndZoom(crop.pixels, crop.width, crop.inner, 2);
  assert.equal(zoomed.width, 4);
  assert.equal(zoomed.rgb[0], 44);
  assert.equal(zoomed.rgb[3 * 3], 45);
});
