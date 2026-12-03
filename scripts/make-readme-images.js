"use strict";

// Generates the README images in docs/images with the plugin's own core.
// Input: docs/images/source.png (8-bit RGB/RGBA PNG, a detail crop) if present,
// otherwise a procedural poster motif.
// Run: node scripts/make-readme-images.js

const fs = require("node:fs");
const path = require("node:path");
const core = require("../plugin/core/model.js");
const { separate } = require("../plugin/core/separate.js");
const { maskToRgb } = require("../plugin/core/view.js");
const { rgbToLab } = require("../plugin/core/color.js");
const zlib = require("node:zlib");
const { crc32 } = require("../plugin/core/png.js");

const OUT = path.join(__dirname, "..", "docs", "images");
fs.mkdirSync(OUT, { recursive: true });

// ---------- motif ----------

function motif(width, height) {
  const px = new Uint8Array(width * height * 3);
  const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * Math.min(1, Math.max(0, t)));
  const ridge = (x, seed, base, amp) =>
    base +
    amp * (0.55 * Math.sin(x * 5.1 + seed) + 0.3 * Math.sin(x * 11.7 + seed * 2.3) + 0.15 * Math.sin(x * 23.9 + seed * 4.1));
  for (let y = 0; y < height; y++) {
    const v = y / height;
    for (let x = 0; x < width; x++) {
      const u = x / width;
      // sky: blue at the top, warm light at the horizon
      let c = mix([70, 140, 210], [255, 236, 150], (v - 0.05) / 0.55);
      // sun with glow
      const d = Math.hypot((u - 0.68) * (width / height), v - 0.36);
      if (d < 0.13) c = [255, 222, 60];
      else c = mix([255, 214, 90], c, (d - 0.13) / 0.18);
      // far mountains, middle hills, foreground
      if (v > ridge(u, 1.3, 0.5, 0.06)) c = mix([120, 170, 200], [90, 140, 180], (v - 0.45) / 0.2);
      if (v > ridge(u, 4.2, 0.64, 0.05)) c = mix([120, 175, 90], [60, 120, 70], (v - 0.6) / 0.25);
      if (v > ridge(u, 7.7, 0.8, 0.04)) c = mix([40, 90, 60], [20, 55, 40], (v - 0.78) / 0.2);
      const i = (y * width + x) * 3;
      px[i] = Math.round(c[0]);
      px[i + 1] = Math.round(c[1]);
      px[i + 2] = Math.round(c[2]);
    }
  }
  return { pixels: px, width, height, components: 3, left: 0, top: 0 };
}

/** Minimal PNG reader: 8-bit RGB or RGBA, not interlaced. */
function readPng(file) {
  const buf = fs.readFileSync(file);
  let pos = 8;
  let width = 0;
  let height = 0;
  let channels = 3;
  const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString("ascii", pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === "IHDR") {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      if (data[8] !== 8 || ![2, 6].includes(data[9]) || data[12] !== 0) throw new Error("PNG must be 8-bit RGB/RGBA, not interlaced");
      channels = data[9] === 6 ? 4 : 3;
    } else if (type === "IDAT") idat.push(data);
    pos += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const out = new Uint8Array(width * height * 3);
  let prev = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const line = Uint8Array.from(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? line[i - channels] : 0;
      const b = prev[i];
      const c = i >= channels ? prev[i - channels] : 0;
      let add = 0;
      if (filter === 1) add = a;
      else if (filter === 2) add = b;
      else if (filter === 3) add = (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        add = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      line[i] = (line[i] + add) & 255;
    }
    for (let x = 0; x < width; x++) out.set(line.subarray(x * channels, x * channels + 3), (y * width + x) * 3);
    prev = line;
  }
  return { pixels: out, width, height, components: 3, left: 0, top: 0 };
}

/** Nearest-neighbour downscale of a source to a given width. */
function resize(src, width) {
  const height = Math.round((src.height * width) / src.width);
  const out = new Uint8Array(width * height * 3);
  for (let y = 0; y < height; y++) {
    const sy = Math.floor((y * src.height) / height);
    for (let x = 0; x < width; x++) {
      const s = (sy * src.width + Math.floor((x * src.width) / width)) * 3;
      out.set(src.pixels.subarray(s, s + 3), (y * width + x) * 3);
    }
  }
  return { pixels: out, width, height, components: 3, left: 0, top: 0 };
}

// ---------- helpers ----------

function canvas(width, height, rgb = [255, 255, 255]) {
  const px = new Uint8Array(width * height * 3);
  for (let i = 0; i < width * height; i++) px.set(rgb, i * 3);
  return { px, width, height };
}

function blit(dst, src, w, h, x0, y0) {
  for (let y = 0; y < h; y++) {
    dst.px.set(src.subarray(y * w * 3, (y + 1) * w * 3), ((y0 + y) * dst.width + x0) * 3);
  }
}

/** Panels side by side with a gap and a thin frame. */
function row(images, w, h, gap = 16) {
  const out = canvas(images.length * w + (images.length + 1) * gap, h + 2 * gap);
  images.forEach((img, i) => {
    const x0 = gap + i * (w + gap);
    const frame = canvas(w + 2, h + 2, [200, 200, 200]);
    blit(out, frame.px, w + 2, h + 2, x0 - 1, gap - 1);
    blit(out, img, w, h, x0, gap);
  });
  return out;
}

function crop(src, width, x0, y0, w, h) {
  const out = new Uint8Array(w * h * 3);
  for (let y = 0; y < h; y++) out.set(src.subarray(((y0 + y) * width + x0) * 3, ((y0 + y) * width + x0 + w) * 3), y * w * 3);
  return out;
}

function zoom(src, w, h, k) {
  const out = new Uint8Array(w * k * h * k * 3);
  for (let y = 0; y < h * k; y++) {
    for (let x = 0; x < w * k; x++) {
      const s = ((Math.floor(y / k) * w + Math.floor(x / k)) * 3);
      out.set(src.subarray(s, s + 3), (y * w * k + x) * 3);
    }
  }
  return out;
}

/** Compressed PNG (the plugin's encoder stores uncompressed, UXP has no zlib). */
function encodePng(rgb, width, height) {
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 3 + 1)] = 0;
    Buffer.from(rgb.buffer, rgb.byteOffset + y * width * 3, width * 3).copy(raw, y * (width * 3 + 1) + 1);
  }
  const chunk = (type, data) => {
    const head = Buffer.alloc(8);
    head.writeUInt32BE(data.length, 0);
    head.write(type, 4, "ascii");
    const crc = Buffer.alloc(4);
    const body = Buffer.concat([head.subarray(4), data]);
    crc.writeUInt32BE(crc32(body, 0, body.length), 0);
    return Buffer.concat([head, data, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function save(name, img) {
  fs.writeFileSync(path.join(OUT, name), encodePng(img.px, img.width, img.height));
  console.log(`${name}: ${img.width}×${img.height}`);
}

// ---------- separations ----------

// Inks picked from the painting, printed light to dark (sRGB → Lab reference),
// with their overprint strength.
const INKS = [
  ["Lemon yellow", [235, 240, 90], 0.85],
  ["Sky blue", [50, 130, 210], 0.7],
  ["Petrol", [0, 130, 115], 0.75],
  ["Dark green", [10, 55, 45], 0.85],
];
const state = core.defaultState();
const library = core.makeLibrary();
state.inks = INKS.map(([name, rgb, opacity], i) => ({
  ...core.newInk(library, i, ""),
  name,
  source: "lab",
  lab: rgbToLab(...rgb),
  opacity,
}));
const model = core.buildModel(state, library);

function run(source, settings, view, dpi) {
  return separate(source, {
    ...model,
    settings: { ...state.settings, ...settings },
    dpi,
    scale: 1,
    halftoneView: view,
  });
}

// The source is a detail crop shown at 1:1, treated as 300 ppi. At 36 lpi a
// halftone cell is about 8 px, so the dots stay visible in the README.
const sourceFile = path.join(OUT, "source.png");
const src = fs.existsSync(sourceFile) ? readPng(sourceFile) : motif(480, 360);
const W = src.width;
const H = src.height;
const DPI = 300;

const solid = run(src, { mode: "solid", smoothSize: 3 }, "dots", DPI);
const dots = run(src, { mode: "halftone", lpi: 36, smoothSize: 1 }, "dots", DPI);

save("overview.png", row([src.pixels, solid.simulation, dots.simulation], W, H));
save("films.png", row(solid.masks.map(maskToRgb), W, H));

// zoomed halftone detail
const cw = 160;
const ch = 100;
const cx = Math.round(W * 0.12);
const cy = Math.round(H * 0.3);
const detail = (rgb) => zoom(crop(rgb, W, cx, cy, cw, ch), cw, ch, 3);
save("halftone-detail.png", row([detail(src.pixels), detail(dots.simulation)], cw * 3, ch * 3));

// ---------- layer diagram ----------
// The group the plugin creates for this example, drawn like Photoshop's
// layers panel, with real mask and simulation thumbnails.

/** Box-filtered thumbnail of an RGB image as a PNG data URI. */
function thumb(rgb, width, height, tw, th) {
  const out = new Uint8Array(tw * th * 3);
  for (let y = 0; y < th; y++) {
    for (let x = 0; x < tw; x++) {
      const x0 = Math.floor((x * width) / tw);
      const x1 = Math.max(x0 + 1, Math.floor(((x + 1) * width) / tw));
      const y0 = Math.floor((y * height) / th);
      const y1 = Math.max(y0 + 1, Math.floor(((y + 1) * height) / th));
      for (let c = 0; c < 3; c++) {
        let sum = 0;
        for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) sum += rgb[(yy * width + xx) * 3 + c];
        out[(y * tw + x) * 3 + c] = Math.round(sum / ((x1 - x0) * (y1 - y0)));
      }
    }
  }
  return `data:image/png;base64,${encodePng(out, tw, th).toString("base64")}`;
}

const hex = (rgb) => `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
const TW = 40;
const TH = Math.round((TW * H) / W);
const eye = '<g fill="none" stroke="#b8b8b8" stroke-width="1.3"><path d="M15 20 q7 -8 14 0 q-7 8 -14 0 z"/><circle cx="22" cy="20" r="2.2" fill="#b8b8b8"/></g>';
const layerRow = (y, { visible = true, color, image, name, right, dim = false }) => {
  const parts = [`<g transform="translate(0,${y})">`, '<rect width="560" height="40" fill="#323232"/>'];
  parts.push(visible ? eye : '<rect x="16" y="14" width="12" height="12" fill="none" stroke="#6a6a6a"/>');
  let x = 46;
  if (color) {
    parts.push(`<rect x="${x}" y="6" width="28" height="28" fill="${color}" stroke="#555"/>`);
    x += 34;
  }
  if (image) {
    parts.push(`<image x="${x}" y="${20 - TH / 2}" width="${TW}" height="${TH}" href="${image}"/>`);
    parts.push(`<rect x="${x}" y="${20 - TH / 2}" width="${TW}" height="${TH}" fill="none" stroke="#555"/>`);
    x += TW + 6;
  }
  parts.push(`<text x="${x + 8}" y="25" fill="${dim ? "#9a9a9a" : "#e1e1e1"}">${name}</text>`);
  parts.push(`<text x="544" y="25" fill="${dim ? "#9a9a9a" : "#e1e1e1"}" text-anchor="end">${right}</text>`);
  parts.push(`<line x1="0" y1="0" x2="560" y2="0" stroke="#262626"/></g>`);
  return parts.join("");
};

const rows = [];
let y = 74;
rows.push(layerRow(y, { visible: false, image: thumb(solid.simulation, W, H, TW, TH), name: "Simulation", right: "hidden", dim: true }));
for (let i = INKS.length - 1; i >= 0; i--) {
  y += 40;
  const mask = solid.masks[i];
  const maskRgb = new Uint8Array(W * H * 3);
  for (let p = 0; p < W * H; p++) maskRgb.fill(mask[p], p * 3, p * 3 + 3); // white = ink, as in Photoshop
  rows.push(
    layerRow(y, {
      color: hex(model.inks[i].rgb),
      image: thumb(maskRgb, W, H, TW, TH),
      name: `Ink ${i + 1} · ${INKS[i][0]}`,
      right: `${Math.round(INKS[i][2] * 100)}%`,
    }),
  );
}
y += 40;
rows.push(layerRow(y, { color: hex(model.paper.rgb), name: "Paper", right: "printed on" }));
const svgHeight = y + 40;
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="560" height="${svgHeight}" viewBox="0 0 560 ${svgHeight}" font-family="Segoe UI, Helvetica, Arial, sans-serif" font-size="13">
<!-- Generated by scripts/make-readme-images.js -->
<rect width="560" height="${svgHeight}" rx="8" fill="#323232"/>
<rect width="560" height="34" rx="8" fill="#3c3c3c"/><rect y="26" width="560" height="8" fill="#3c3c3c"/>
<text x="16" y="22" fill="#e1e1e1" font-weight="600">Layers</text>
<text x="544" y="22" fill="#9a9a9a" text-anchor="end" font-size="12">opacity</text>
<g transform="translate(0,34)"><rect width="560" height="40" fill="#3a3a3a"/><text x="16" y="25" fill="#b8b8b8">▾</text>
<path d="M34 13 h9 l3 3 h12 v13 h-24 z" fill="#c8a24a"/><text x="68" y="25" fill="#e1e1e1" font-weight="600">Separation</text></g>
${rows.join("\n")}
</svg>
`;
fs.writeFileSync(path.join(OUT, "layers.svg"), svg);
console.log(`layers.svg: 560×${svgHeight}`);
