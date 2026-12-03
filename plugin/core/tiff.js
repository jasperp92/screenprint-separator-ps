"use strict";

/**
 * 1-Bit-TIFF (unkomprimiert) für einen Filmauszug: Farbe = schwarz.
 * mask: Uint8Array (0…255), Werte ≥ threshold gelten als Farbe.
 */
function encodeFilmTiff(mask, width, height, dpi, { mirror = false, threshold = 128 } = {}) {
  const rowBytes = Math.ceil(width / 8);
  const dataSize = rowBytes * height;
  const entries = 12;
  const ifdOffset = 8;
  const ifdSize = 2 + entries * 12 + 4;
  const resOffset = ifdOffset + ifdSize;
  const dataOffset = resOffset + 16;
  const buffer = new ArrayBuffer(dataOffset + dataSize);
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);

  bytes[0] = 0x49; // "II" = little endian
  bytes[1] = 0x49;
  view.setUint16(2, 42, true);
  view.setUint32(4, ifdOffset, true);

  let at = ifdOffset;
  view.setUint16(at, entries, true);
  at += 2;
  const entry = (tag, type, value) => {
    view.setUint16(at, tag, true);
    view.setUint16(at + 2, type, true);
    view.setUint32(at + 4, 1, true);
    if (type === 3) view.setUint16(at + 8, value, true);
    else view.setUint32(at + 8, value, true);
    at += 12;
  };
  const SHORT = 3;
  const LONG = 4;
  const RATIONAL = 5;
  entry(256, LONG, width);
  entry(257, LONG, height);
  entry(258, SHORT, 1); // 1 Bit
  entry(259, SHORT, 1); // keine Kompression
  entry(262, SHORT, 0); // WhiteIsZero: 1 = schwarz
  entry(273, LONG, dataOffset);
  entry(277, SHORT, 1);
  entry(278, LONG, height);
  entry(279, LONG, dataSize);
  entry(282, RATIONAL, resOffset);
  entry(283, RATIONAL, resOffset + 8);
  entry(296, SHORT, 2); // Zoll
  view.setUint32(at, 0, true);

  const resolution = Math.round(dpi * 1000);
  for (const offset of [resOffset, resOffset + 8]) {
    view.setUint32(offset, resolution, true);
    view.setUint32(offset + 4, 1000, true);
  }

  for (let y = 0; y < height; y++) {
    const row = dataOffset + y * rowBytes;
    for (let x = 0; x < width; x++) {
      const sx = mirror ? width - 1 - x : x;
      if (mask[y * width + sx] >= threshold) bytes[row + (x >> 3)] |= 0x80 >> (x & 7);
    }
  }
  return buffer;
}

module.exports = { encodeFilmTiff };
