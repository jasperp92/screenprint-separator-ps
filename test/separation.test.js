"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  TRANSPARENT,
  hexToRgb,
  buildStates,
  classify,
  buildMasks,
} = require("../plugin/separation.js");

test("hexToRgb liest Hex-Farben mit und ohne #", () => {
  assert.deepEqual(hexToRgb("#ff8000"), [255, 128, 0]);
  assert.deepEqual(hexToRgb("00ff00"), [0, 255, 0]);
  assert.throws(() => hexToRgb("rot"));
});

test("buildStates multipliziert Farben über dem Papier", () => {
  const states = buildStates([255, 255, 255], [[255, 255, 0], [0, 255, 255]]);
  assert.equal(states.length, 4);
  assert.deepEqual(states[0], [255, 255, 255]); // nur Papier
  assert.deepEqual(states[1], [255, 255, 0]); // Farbe 1
  assert.deepEqual(states[2], [0, 255, 255]); // Farbe 2
  assert.deepEqual(states[3], [0, 255, 0]); // Gelb × Cyan = Grün
});

test("classify ordnet Pixel dem nächsten Zustand zu und erkennt Transparenz", () => {
  const states = buildStates([255, 255, 255], [[255, 255, 0], [0, 255, 255]]);
  const pixels = new Uint8Array([
    250, 250, 250, 255, // Papier
    10, 240, 20, 255, // Grün = beide Farben
    0, 0, 0, 0, // transparent
  ]);
  assert.deepEqual([...classify(pixels, 3, 4, states)], [0, 3, TRANSPARENT]);
});

test("buildMasks platziert die Region im Dokument", () => {
  const indices = new Uint8Array([1, 2, 3, TRANSPARENT]);
  const region = { left: 1, top: 1, width: 2, height: 2 };
  const [ink1, ink2] = buildMasks(indices, region, 3, 3, 2);
  assert.deepEqual([...ink1], [0, 0, 0, 0, 255, 0, 0, 255, 0]);
  assert.deepEqual([...ink2], [0, 0, 0, 0, 0, 255, 0, 255, 0]);
});
