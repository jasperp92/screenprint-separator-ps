"use strict";

// sRGB <-> CIELAB (D50, 2° observer), wie in der Python-App
// (color_converter.py), sowie CIEDE2000 und einfache CMYK-Umrechnung.

const RGB_TO_XYZ_D65 = [
  [0.4124564, 0.3575761, 0.1804375],
  [0.2126729, 0.7151522, 0.072175],
  [0.0193339, 0.119192, 0.9503041],
];
const D65_TO_D50 = [
  [1.0479298, 0.0229468, -0.0501922],
  [0.0296278, 0.9904345, -0.0170738],
  [-0.009243, 0.0150552, 0.7518743],
];
const WHITE_D50 = [0.96422, 1.0, 0.82521];

function matMul(a, b) {
  return a.map((row) =>
    [0, 1, 2].map((j) => row[0] * b[0][j] + row[1] * b[1][j] + row[2] * b[2][j]),
  );
}

function matInv(m) {
  const [a, b, c] = m[0];
  const [d, e, f] = m[1];
  const [g, h, i] = m[2];
  const A = e * i - f * h;
  const B = -(d * i - f * g);
  const C = d * h - e * g;
  const det = a * A + b * B + c * C;
  return [
    [A / det, -(b * i - c * h) / det, (b * f - c * e) / det],
    [B / det, (a * i - c * g) / det, -(a * f - c * d) / det],
    [C / det, -(a * h - b * g) / det, (a * e - b * d) / det],
  ];
}

// Linear sRGB -> XYZ (D50) und zurück.
const RGB_TO_XYZ = matMul(D65_TO_D50, RGB_TO_XYZ_D65);
const XYZ_TO_RGB = matInv(RGB_TO_XYZ);

const LINEAR = new Float64Array(256);
for (let v = 0; v < 256; v++) {
  const c = v / 255;
  LINEAR[v] = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

const DELTA = 6 / 29;
const DELTA3 = DELTA ** 3;

function fLab(t) {
  return t > DELTA3 ? Math.cbrt(t) : t / (3 * DELTA * DELTA) + 4 / 29;
}

function fLabInv(t) {
  return t > DELTA ? t * t * t : 3 * DELTA * DELTA * (t - 4 / 29);
}

// XYZ (D50, Y=1 für Weiß) -> Lab, schreibt in out[offset..offset+2].
function xyzToLab(x, y, z, out = [0, 0, 0], offset = 0) {
  const fx = fLab(x / WHITE_D50[0]);
  const fy = fLab(y / WHITE_D50[1]);
  const fz = fLab(z / WHITE_D50[2]);
  out[offset] = 116 * fy - 16;
  out[offset + 1] = 500 * (fx - fy);
  out[offset + 2] = 200 * (fy - fz);
  return out;
}

function labToXyz(L, a, b) {
  const fy = (L + 16) / 116;
  const fx = fy + a / 500;
  const fz = fy - b / 200;
  return [
    fLabInv(fx) * WHITE_D50[0],
    fLabInv(fy) * WHITE_D50[1],
    fLabInv(fz) * WHITE_D50[2],
  ];
}

function linearRgbToXyz(r, g, b) {
  const m = RGB_TO_XYZ;
  return [
    m[0][0] * r + m[0][1] * g + m[0][2] * b,
    m[1][0] * r + m[1][1] * g + m[1][2] * b,
    m[2][0] * r + m[2][1] * g + m[2][2] * b,
  ];
}

// 8-Bit-sRGB -> Lab.
function rgbToLab(r, g, b, out = [0, 0, 0], offset = 0) {
  const [x, y, z] = linearRgbToXyz(LINEAR[r], LINEAR[g], LINEAR[b]);
  return xyzToLab(x, y, z, out, offset);
}

function encodeChannel(linear) {
  const c = Math.min(1, Math.max(0, linear));
  const v = c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055;
  return Math.min(255, Math.max(0, Math.round(v * 255)));
}

function xyzToRgb(x, y, z) {
  const m = XYZ_TO_RGB;
  return [
    encodeChannel(m[0][0] * x + m[0][1] * y + m[0][2] * z),
    encodeChannel(m[1][0] * x + m[1][1] * y + m[1][2] * z),
    encodeChannel(m[2][0] * x + m[2][1] * y + m[2][2] * z),
  ];
}

// Lab -> 8-Bit-sRGB, außerhalb des Farbraums abgeschnitten.
function labToRgb(L, a, b) {
  const [x, y, z] = labToXyz(L, a, b);
  return xyzToRgb(x, y, z);
}

const RAD = Math.PI / 180;

function hueDeg(b, a) {
  const h = Math.atan2(b, a) / RAD;
  return h < 0 ? h + 360 : h;
}

const POW25_7 = 25 ** 7;

// CIEDE2000, Port von delta_e_2000 der Python-App.
function deltaE2000(l1, a1, b1, l2, a2, b2) {
  const c1 = Math.hypot(a1, b1);
  const c2 = Math.hypot(a2, b2);
  const cBar7 = ((c1 + c2) / 2) ** 7;
  const g = 0.5 * (1 - Math.sqrt(cBar7 / (cBar7 + POW25_7)));
  const a1p = (1 + g) * a1;
  const a2p = (1 + g) * a2;
  const c1p = Math.hypot(a1p, b1);
  const c2p = Math.hypot(a2p, b2);
  const h1p = hueDeg(b1, a1p);
  const h2p = hueDeg(b2, a2p);

  const dL = l2 - l1;
  const dC = c2p - c1p;
  const chromaProduct = c1p * c2p;
  let dh = h2p - h1p;
  if (dh > 180) dh -= 360;
  else if (dh < -180) dh += 360;
  if (chromaProduct === 0) dh = 0;
  const dH = 2 * Math.sqrt(chromaProduct) * Math.sin((dh * RAD) / 2);

  const lBar = (l1 + l2) / 2;
  const cBarP = (c1p + c2p) / 2;
  const hueSum = h1p + h2p;
  let hBar;
  if (chromaProduct === 0) hBar = hueSum;
  else if (Math.abs(h1p - h2p) <= 180) hBar = hueSum / 2;
  else hBar = hueSum < 360 ? (hueSum + 360) / 2 : (hueSum - 360) / 2;

  const t =
    1 -
    0.17 * Math.cos((hBar - 30) * RAD) +
    0.24 * Math.cos(2 * hBar * RAD) +
    0.32 * Math.cos((3 * hBar + 6) * RAD) -
    0.2 * Math.cos((4 * hBar - 63) * RAD);
  const dTheta = 30 * Math.exp(-(((hBar - 275) / 25) ** 2));
  const cBarP7 = cBarP ** 7;
  const rC = 2 * Math.sqrt(cBarP7 / (cBarP7 + POW25_7));
  const lOff = (lBar - 50) ** 2;
  const sL = 1 + (0.015 * lOff) / Math.sqrt(20 + lOff);
  const sC = 1 + 0.045 * cBarP;
  const sH = 1 + 0.015 * cBarP * t;
  const rT = -Math.sin(2 * dTheta * RAD) * rC;

  const lt = dL / sL;
  const ct = dC / sC;
  const ht = dH / sH;
  return Math.sqrt(Math.max(0, lt * lt + ct * ct + ht * ht + rT * ct * ht));
}

// Einfache Geräte-CMYK-Umrechnung wie in color_library.py.
function cmykToRgb(cmyk) {
  const [c, m, y, k] = cmyk.map((v) => Math.min(1, Math.max(0, v / 100)));
  return [
    Math.round(255 * (1 - c) * (1 - k)),
    Math.round(255 * (1 - m) * (1 - k)),
    Math.round(255 * (1 - y) * (1 - k)),
  ];
}

function rgbToHex([r, g, b]) {
  return "#" + [r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("");
}

module.exports = {
  LINEAR,
  rgbToLab,
  labToRgb,
  labToXyz,
  xyzToLab,
  xyzToRgb,
  linearRgbToXyz,
  deltaE2000,
  cmykToRgb,
  rgbToHex,
};
