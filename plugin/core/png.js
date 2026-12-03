"use strict";

// Minimaler PNG-Encoder (unkomprimierte Deflate-Blöcke) für verlustfreie
// Vorschaubilder (Rasterpunkte) und als Ausweichweg, falls Photoshops
// JPEG-Encoder nicht verfügbar ist.

const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  CRC_TABLE[n] = c >>> 0;
}

function crc32(bytes, start, end) {
  let c = 0xffffffff;
  for (let i = start; i < end; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function encodePng(rgb, width, height) {
  const rowLength = width * 3 + 1;
  const raw = rowLength * height;
  const blocks = Math.ceil(raw / 65535) || 1;
  const zlibLength = 2 + raw + blocks * 5 + 4;
  const total = 8 + 25 + 12 + zlibLength + 12;
  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);
  out.set([137, 80, 78, 71, 13, 10, 26, 10], 0);
  let at = 8;

  const chunk = (type, length, write) => {
    view.setUint32(at, length);
    const start = at + 4;
    for (let i = 0; i < 4; i++) out[start + i] = type.charCodeAt(i);
    write(start + 4);
    view.setUint32(start + 4 + length, crc32(out, start, start + 4 + length));
    at = start + 4 + length + 4;
  };

  chunk("IHDR", 13, (p) => {
    view.setUint32(p, width);
    view.setUint32(p + 4, height);
    out[p + 8] = 8; // Bit-Tiefe
    out[p + 9] = 2; // RGB
  });

  chunk("IDAT", zlibLength, (p) => {
    out[p] = 0x78;
    out[p + 1] = 0x01;
    // Rohdaten (je Zeile Filterbyte 0 + RGB) erst zusammenstellen …
    const data = new Uint8Array(raw);
    for (let row = 0; row < height; row++) {
      data.set(rgb.subarray(row * width * 3, (row + 1) * width * 3), row * rowLength + 1);
    }
    // … dann in Blöcke zu höchstens 65535 Byte kopieren.
    let q = p + 2;
    for (let offset = 0; offset < raw; offset += 65535) {
      const size = Math.min(65535, raw - offset);
      out[q] = offset + size >= raw ? 1 : 0;
      view.setUint16(q + 1, size, true);
      view.setUint16(q + 3, ~size & 0xffff, true);
      out.set(data.subarray(offset, offset + size), q + 5);
      q += 5 + size;
    }
    // Adler-32, Modulo nur alle 5552 Byte (wie zlib).
    let a = 1;
    let b = 0;
    for (let i = 0; i < raw; ) {
      const end = Math.min(raw, i + 5552);
      for (; i < end; i++) {
        a += data[i];
        b += a;
      }
      a %= 65521;
      b %= 65521;
    }
    view.setUint32(q, ((b << 16) | a) >>> 0);
  });

  chunk("IEND", 0, () => {});
  return out;
}

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

const CODES = Uint8Array.from(ALPHABET, (c) => c.charCodeAt(0));

function base64(bytes) {
  const length = bytes.length;
  const out = new Uint8Array(Math.ceil(length / 3) * 4);
  let o = 0;
  let i = 0;
  for (; i + 2 < length; i += 3) {
    const n = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
    out[o++] = CODES[(n >> 18) & 63];
    out[o++] = CODES[(n >> 12) & 63];
    out[o++] = CODES[(n >> 6) & 63];
    out[o++] = CODES[n & 63];
  }
  if (i < length) {
    const n = (bytes[i] << 16) | ((i + 1 < length ? bytes[i + 1] : 0) << 8);
    out[o++] = CODES[(n >> 18) & 63];
    out[o++] = CODES[(n >> 12) & 63];
    out[o++] = i + 1 < length ? CODES[(n >> 6) & 63] : 61; // "="
    out[o++] = 61;
  }
  // In Stücken in einen String wandeln (große apply-Aufrufe sprengen den Stack).
  const parts = [];
  for (let k = 0; k < out.length; k += 32768) {
    parts.push(String.fromCharCode.apply(null, out.subarray(k, k + 32768)));
  }
  return parts.join("");
}

function pngDataUrl(rgb, width, height) {
  return "data:image/png;base64," + base64(encodePng(rgb, width, height));
}

module.exports = { encodePng, base64, pngDataUrl, crc32 };
