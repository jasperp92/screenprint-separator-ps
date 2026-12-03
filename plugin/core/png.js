"use strict";

// Minimaler PNG-Encoder (unkomprimierte Deflate-Blöcke) als Ausweichweg für
// Vorschaubilder, falls Photoshops JPEG-Encoder nicht verfügbar ist.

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
    let q = p + 2;
    let a = 1;
    let b = 0;
    let remaining = raw;
    let row = 0;
    let col = 0; // Position innerhalb der Zeile (0 = Filterbyte)
    while (remaining > 0) {
      const size = Math.min(65535, remaining);
      remaining -= size;
      out[q] = remaining === 0 ? 1 : 0;
      view.setUint16(q + 1, size, true);
      view.setUint16(q + 3, ~size & 0xffff, true);
      q += 5;
      for (let i = 0; i < size; i++) {
        const value = col === 0 ? 0 : rgb[row * width * 3 + col - 1];
        out[q++] = value;
        a = (a + value) % 65521;
        b = (b + a) % 65521;
        if (++col === rowLength) {
          col = 0;
          row++;
        }
      }
    }
    view.setUint32(q, ((b << 16) | a) >>> 0);
  });

  chunk("IEND", 0, () => {});
  return out;
}

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

function base64(bytes) {
  const parts = [];
  let chunk = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | ((bytes[i + 1] || 0) << 8) | (bytes[i + 2] || 0);
    chunk +=
      ALPHABET[(n >> 18) & 63] +
      ALPHABET[(n >> 12) & 63] +
      (i + 1 < bytes.length ? ALPHABET[(n >> 6) & 63] : "=") +
      (i + 2 < bytes.length ? ALPHABET[n & 63] : "=");
    if (chunk.length > 65536) {
      parts.push(chunk);
      chunk = "";
    }
  }
  parts.push(chunk);
  return parts.join("");
}

function pngDataUrl(rgb, width, height) {
  return "data:image/png;base64," + base64(encodePng(rgb, width, height));
}

module.exports = { encodePng, base64, pngDataUrl, crc32 };
