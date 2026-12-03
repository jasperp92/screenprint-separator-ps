"use strict";

// Anbindung an Photoshop: Pixel lesen, Ebenen anlegen, Filmpositive exportieren.

const { app, core, imaging, action, constants } = require("photoshop");
const { storage } = require("uxp");
const { encodeFilmTiff } = require("./core/tiff.js");
const { pngDataUrl } = require("./core/png.js");
const { t, allTranslations } = require("./i18n.js");

const GROUP_NAME = "Separation";
// Farbebenen und Volltonfarbkanäle heißen "<Farbe> <n> · <Name>" (in jeder Sprache).
const INK_PREFIX = /^[^·]*\d+ · /;
const SIMULATION_NAME = "Simulation";
const SRGB = "sRGB IEC61966-2.1";

function modal(commandName, fn) {
  return core.executeAsModal(fn, { commandName });
}

function activeDocument() {
  const doc = app.activeDocument;
  if (!doc) throw new Error(t("No document open."));
  return doc;
}

function activeDocumentId() {
  try {
    const doc = app.activeDocument;
    return doc ? doc.id : null;
  } catch (error) {
    return null;
  }
}

function findDocument(id) {
  return Array.from(app.documents).find((doc) => doc.id === id) || null;
}

function findLayer(layers, id) {
  for (const layer of Array.from(layers || [])) {
    if (layer.id === id) return layer;
    const inner = findLayer(layer.layers, id);
    if (inner) return inner;
  }
  return null;
}

function isInsideSeparation(layer) {
  for (let l = layer; l; l = l.parent) if (l.name === GROUP_NAME && l.layers) return true;
  return false;
}

/**
 * Quelle aus dem aktiven Dokument.
 * mode "composite": alle sichtbaren Ebenen ohne die Separationsgruppe
 * (Masken, Filter und Einstellungsebenen wirken mit).
 * mode "layer": nur die Pixel der aktiven Ebene (nicht die Separationsgruppe).
 */
function currentSourceCandidate(mode = "composite") {
  const doc = activeDocument();
  if (mode === "composite") {
    return { kind: "composite", docId: doc.id, layerName: t("All visible layers"), docName: doc.title };
  }
  const layer = doc.activeLayers[0];
  if (!layer) throw new Error(t("Please select an image layer."));
  if (isInsideSeparation(layer)) {
    throw new Error(t("Please select the image layer, not the separation group."));
  }
  return { kind: "layer", docId: doc.id, layerId: layer.id, layerName: layer.name, docName: doc.title };
}

/**
 * Liest die Quelle als 8-Bit-sRGB. maxSize verkleinert für die Vorschau
 * (lange Seite); region liest nur einen Ausschnitt (Dokumentkoordinaten).
 * Ergebnis enthält Lage im Dokument und Auflösung.
 */
async function readSource(source, maxSize = 0, region = null) {
  return modal(t("Read source"), async () => {
    const doc = findDocument(source.docId);
    if (!doc) throw new Error(t("The source document is no longer open."));
    const composite = source.kind === "composite";
    let layer = null;
    let fullWidth = Math.round(doc.width);
    let fullHeight = Math.round(doc.height);
    if (!composite) {
      layer = findLayer(doc.layers, source.layerId);
      if (!layer) throw new Error(t("The source layer no longer exists."));
      const b = layer.bounds;
      fullWidth = Math.round(b.right - b.left);
      fullHeight = Math.round(b.bottom - b.top);
      if (fullWidth <= 0 || fullHeight <= 0) throw new Error(t("The source layer is empty."));
    }
    const options = {
      documentID: doc.id,
      colorSpace: "RGB",
      colorProfile: SRGB,
      componentSize: 8,
    };
    if (layer) options.layerID = layer.id; // ohne layerID: Gesamtbild des Dokuments
    if (region) {
      options.sourceBounds = region; // Ausschnitt in Dokumentkoordinaten, volle Auflösung
      fullWidth = region.right - region.left;
      fullHeight = region.bottom - region.top;
    }
    if (maxSize && Math.max(fullWidth, fullHeight) > maxSize) {
      options.targetSize = fullWidth >= fullHeight ? { width: maxSize } : { height: maxSize };
    }
    // Gesamtbild: die Separationsgruppe zum Lesen kurz ausblenden.
    const hidden = composite ? topLevelGroups(doc).filter((group) => group.visible) : [];
    let result;
    try {
      for (const group of hidden) group.visible = false;
      result = await imaging.getPixels(options);
    } finally {
      for (const group of hidden) group.visible = true;
    }
    const image = result.imageData;
    try {
      const pixels = await image.getData({ chunky: true });
      const bounds = result.sourceBounds;
      const scale = image.width / Math.max(1, bounds.right - bounds.left);
      const resolution = Number(doc.resolution) || 300;
      return {
        pixels,
        width: image.width,
        height: image.height,
        components: image.components,
        left: Math.round(bounds.left * scale),
        top: Math.round(bounds.top * scale),
        bounds,
        scale,
        dpi: resolution * scale,
        resolution,
        docWidth: Math.round(doc.width),
        docHeight: Math.round(doc.height),
        layerName: layer ? layer.name : source.layerName,
      };
    } finally {
      image.dispose();
    }
  });
}

/**
 * RGB-Puffer als Data-URL für ein <img>. Bevorzugt Photoshops JPEG-Encoder;
 * falls der (z. B. während eines modalen Fensters) nicht verfügbar ist, ein
 * eigener PNG-Encoder. lossless: immer PNG, damit feine Rasterpunkte nicht
 * durch die JPEG-Kompression verschwimmen.
 */
async function toDataUrl(rgb, width, height, { lossless = false } = {}) {
  if (lossless) return pngDataUrl(rgb, width, height);
  try {
    const imageData = await imaging.createImageDataFromBuffer(rgb, {
      width,
      height,
      components: 3,
      colorSpace: "RGB",
      colorProfile: SRGB,
    });
    try {
      const jpeg = await imaging.encodeImageData({ imageData, base64: true });
      return "data:image/jpeg;base64," + jpeg;
    } finally {
      imageData.dispose();
    }
  } catch (error) {
    return pngDataUrl(rgb, width, height);
  }
}

function isError(result) {
  return result && result[0] && result[0]._obj === "error";
}

async function makeFillLayer(name, color) {
  const command = (colorDescriptor) => [
    {
      _obj: "make",
      _target: [{ _ref: "contentLayer" }],
      using: { _obj: "contentLayer", type: { _obj: "solidColorLayer", color: colorDescriptor } },
    },
  ];
  // Lab ist geräteunabhängig und passt auch in Nicht-sRGB-Dokumenten.
  let result = await action.batchPlay(
    command({ _obj: "labColor", luminance: color.lab[0], a: color.lab[1], b: color.lab[2] }),
    {},
  );
  if (isError(result)) {
    const [red, grain, blue] = color.rgb;
    result = await action.batchPlay(command({ _obj: "RGBColor", red, grain, blue }), {});
    if (isError(result)) throw new Error(t("Could not create fill layer “{name}”.", { name }));
  }
  const layer = app.activeDocument.activeLayers[0];
  layer.name = name;
  return layer;
}

async function selectLayer(layerId) {
  await action.batchPlay(
    [{ _obj: "select", _target: [{ _ref: "layer", _id: layerId }], makeVisible: false }],
    {},
  );
}

function toDocumentSize(mask, src) {
  if (src.left === 0 && src.top === 0 && src.width === src.docWidth && src.height === src.docHeight) {
    return mask;
  }
  const out = new Uint8Array(src.docWidth * src.docHeight);
  for (let y = 0; y < src.height; y++) {
    const dy = src.top + y;
    if (dy < 0 || dy >= src.docHeight) continue;
    for (let x = 0; x < src.width; x++) {
      const dx = src.left + x;
      if (dx < 0 || dx >= src.docWidth) continue;
      out[dy * src.docWidth + dx] = mask[y * src.width + x];
    }
  }
  return out;
}

async function writeMask(doc, layer, mask, width, height) {
  const imageData = await imaging.createImageDataFromBuffer(mask, {
    width,
    height,
    components: 1,
    chunky: false,
    colorSpace: "Grayscale",
    colorProfile: "Gray Gamma 2.2",
  });
  try {
    await imaging.putLayerMask({
      documentID: doc.id,
      layerID: layer.id,
      imageData,
      replace: true,
      targetBounds: { left: 0, top: 0 },
    });
  } finally {
    imageData.dispose();
  }
}

async function createPixelLayer(doc, name) {
  if (typeof doc.createPixelLayer === "function") return doc.createPixelLayer({ name });
  return doc.createLayer({ name });
}

function topLevelGroups(doc) {
  return Array.from(doc.layers).filter((l) => l.name === GROUP_NAME && l.layers);
}

/**
 * Legt die Gruppe "Separation" an (ersetzt eine vorhandene):
 * Papier unten, darüber je Druckfarbe eine Farbfläche mit Maske = Film in
 * Druckreihenfolge (Füllmethode Normal, Deckkraft = Überdruckstärke), oben
 * die exakte Simulation.
 */
async function createLayers(executionContext, { source, src, result, model, inkNames, opacities }) {
  const doc = findDocument(source.docId);
  if (!doc) throw new Error(t("The source document is no longer open."));
  const suspension = await executionContext.hostControl.suspendHistory({
    documentID: doc.id,
    name: t("Screen print separation"),
  });
  try {
    for (const group of topLevelGroups(doc)) group.delete();
    // Gesamtbild: Gruppe ganz oben; Einzelebene: direkt über der Quelle.
    await selectLayer(source.kind === "composite" ? doc.layers[0].id : source.layerId);
    const group = await doc.createLayerGroup({ name: GROUP_NAME });

    const paper = await makeFillLayer(t("Paper"), model.paper);
    paper.move(group, constants.ElementPlacement.PLACEINSIDE);

    let below = paper;
    for (let i = 0; i < model.inks.length; i++) {
      const layer = await makeFillLayer(t("Ink {n} · {name}", { n: i + 1, name: inkNames[i] }), model.inks[i]);
      layer.move(below, constants.ElementPlacement.PLACEBEFORE);
      layer.blendMode = constants.BlendMode.NORMAL;
      layer.opacity = Math.round(Math.min(1, Math.max(0, opacities[i])) * 100);
      await writeMask(doc, layer, toDocumentSize(result.masks[i], src), src.docWidth, src.docHeight);
      result.masks[i] = null;
      below = layer;
      executionContext.reportProgress({ value: (i + 1) / (model.inks.length + 1) });
    }

    const simulation = await createPixelLayer(doc, SIMULATION_NAME);
    simulation.move(below, constants.ElementPlacement.PLACEBEFORE);
    const imageData = await imaging.createImageDataFromBuffer(result.simulation, {
      width: src.width,
      height: src.height,
      components: 3,
      colorSpace: "RGB",
      colorProfile: SRGB,
    });
    try {
      await imaging.putPixels({
        documentID: doc.id,
        layerID: simulation.id,
        imageData,
        replace: true,
        targetBounds: { left: src.left, top: src.top },
      });
    } finally {
      imageData.dispose();
    }
    // Der Ebenenstapel zeigt die Mischung selbst, wenn er exakt ist; sonst
    // (gemessene Mischfarben, Sonderoptionen) gilt die Simulationsebene.
    simulation.visible = !model.exactStack;
  } finally {
    await executionContext.hostControl.resumeHistory(suspension);
  }
}

// ---------- Volltonfarbkanäle ----------

/** Volltonfarbkanäle der Separation (am Namen erkannt), in Druckreihenfolge. */
function spotChannels(doc) {
  return Array.from(doc.channels || []).filter(
    (channel) => /spot/i.test(String(channel.kind)) && INK_PREFIX.test(channel.name),
  );
}

async function setSelectionFromMask(doc, mask, width, height) {
  const imageData = await imaging.createImageDataFromBuffer(mask, {
    width,
    height,
    components: 1,
    chunky: false,
    colorSpace: "Grayscale",
    colorProfile: "Gray Gamma 2.2",
  });
  try {
    await imaging.putSelection({ documentID: doc.id, imageData, targetBounds: { left: 0, top: 0 } });
  } finally {
    imageData.dispose();
  }
}

async function deselect() {
  await action.batchPlay(
    [{ _obj: "set", _target: [{ _ref: "channel", _property: "selection" }], to: { _enum: "ordinal", _value: "none" } }],
    {},
  );
}

/**
 * Neuer Volltonfarbkanal; Photoshop füllt ihn mit der aktiven Auswahl
 * (Auswahl = Deckung der Farbe). solidity 0…100.
 */
async function makeSpotChannel(name, color, solidity) {
  const command = (colorDescriptor) => [
    { _obj: "make", new: { _obj: "spotColorChannel", name, color: colorDescriptor, opacity: solidity } },
  ];
  let result = await action.batchPlay(
    command({ _obj: "labColor", luminance: color.lab[0], a: color.lab[1], b: color.lab[2] }),
    {},
  );
  if (isError(result)) {
    const [red, grain, blue] = color.rgb;
    result = await action.batchPlay(command({ _obj: "RGBColor", red, grain, blue }), {});
    if (isError(result)) throw new Error(t("Could not create spot channel “{name}”.", { name }));
  }
}

/**
 * Je Druckfarbe ein Volltonfarbkanal (Farbe, Solidität = Überdruckstärke),
 * in Druckreihenfolge. Ersetzt vorhandene Kanäle der Separation. Ein
 * Protokollschritt.
 */
async function createSpotChannels(executionContext, { source, src, result, model, inkNames, opacities }) {
  const doc = findDocument(source.docId);
  if (!doc) throw new Error(t("The source document is no longer open."));
  const suspension = await executionContext.hostControl.suspendHistory({
    documentID: doc.id,
    name: t("Screen print separation"),
  });
  try {
    for (const channel of spotChannels(doc)) channel.remove();
    for (let i = 0; i < model.inks.length; i++) {
      await setSelectionFromMask(doc, toDocumentSize(result.masks[i], src), src.docWidth, src.docHeight);
      const solidity = Math.round(Math.min(1, Math.max(0, opacities[i])) * 100);
      await makeSpotChannel(t("Ink {n} · {name}", { n: i + 1, name: inkNames[i] }), model.inks[i], solidity);
      result.masks[i] = null;
      executionContext.reportProgress({ value: (i + 1) / model.inks.length });
    }
    await deselect();
  } finally {
    await executionContext.hostControl.resumeHistory(suspension);
  }
}

/** Kanal als Auswahl laden und lesen (255 = Farbe). */
async function readSpotChannel(doc, channel, width, height) {
  await action.batchPlay(
    [{ _obj: "set", _target: [{ _ref: "channel", _property: "selection" }], to: { _ref: "channel", _name: channel.name } }],
    {},
  );
  let result;
  try {
    result = await imaging.getSelection({
      documentID: doc.id,
      sourceBounds: { left: 0, top: 0, right: width, bottom: height },
    });
  } catch (error) {
    return new Uint8Array(width * height); // leerer Kanal: keine Auswahl
  }
  const image = result.imageData;
  try {
    const data = await image.getData({ chunky: true });
    return toDocumentSize(data, {
      left: Math.round(result.sourceBounds.left),
      top: Math.round(result.sourceBounds.top),
      width: image.width,
      height: image.height,
      docWidth: width,
      docHeight: height,
    });
  } finally {
    image.dispose();
  }
}

function safeName(value) {
  return value.replace(/[^\w\-äöüÄÖÜß ]+/g, "").trim().replace(/\s+/g, "-") || "ink";
}

/**
 * Exportiert die Masken der Farbebenen in der Gruppe "Separation" als
 * 1-Bit-TIFF-Filme. Liest die Masken aus Photoshop, damit Retuschen an den
 * Masken mit exportiert werden.
 */
async function exportFilms({ mirror, from = "layers" }) {
  const folder = await storage.localFileSystem.getFolder();
  if (!folder) return null;
  return modal(t("Export film positives"), async () => {
    const doc = activeDocument();
    if (from === "spot") return exportSpotChannels(doc, folder, mirror);
    const group = topLevelGroups(doc)[0];
    if (!group) throw new Error(t("No “Separation” group in the active document."));
    // Papierebene in jeder Sprache erkennen (Dokumente aus anderer Sprache).
    const paperNames = allTranslations("Paper");
    const inkLayers = Array.from(group.layers)
      .filter((l) => !paperNames.includes(l.name) && l.name !== SIMULATION_NAME)
      .reverse(); // unten = zuerst gedruckt
    const width = Math.round(doc.width);
    const height = Math.round(doc.height);
    const dpi = Number(doc.resolution) || 300;
    const written = [];
    for (let i = 0; i < inkLayers.length; i++) {
      const layer = inkLayers[i];
      const result = await imaging.getLayerMask({
        documentID: doc.id,
        layerID: layer.id,
        kind: "user",
        sourceBounds: { left: 0, top: 0, right: width, bottom: height },
      });
      const image = result.imageData;
      let mask;
      try {
        const data = await image.getData({ chunky: true });
        mask = toDocumentSize(data, {
          left: Math.round(result.sourceBounds.left),
          top: Math.round(result.sourceBounds.top),
          width: image.width,
          height: image.height,
          docWidth: width,
          docHeight: height,
        });
      } finally {
        image.dispose();
      }
      const tiff = encodeFilmTiff(mask, width, height, dpi, { mirror });
      const name = `${String(i + 1).padStart(2, "0")}_${safeName(layer.name.replace(INK_PREFIX, ""))}.tif`;
      const file = await folder.createFile(name, { overwrite: true });
      await file.write(tiff, { format: storage.formats.binary });
      written.push(name);
    }
    return { folder: folder.nativePath || folder.name, files: written };
  });
}

/** Filmpositive aus den Volltonfarbkanälen (Retuschen inklusive). */
async function exportSpotChannels(doc, folder, mirror) {
  const channels = spotChannels(doc);
  if (!channels.length) throw new Error(t("No spot channels of the separation in the active document."));
  const width = Math.round(doc.width);
  const height = Math.round(doc.height);
  const dpi = Number(doc.resolution) || 300;
  const written = [];
  try {
    for (let i = 0; i < channels.length; i++) {
      const mask = await readSpotChannel(doc, channels[i], width, height);
      const tiff = encodeFilmTiff(mask, width, height, dpi, { mirror });
      const name = `${String(i + 1).padStart(2, "0")}_${safeName(channels[i].name.replace(INK_PREFIX, ""))}.tif`;
      const file = await folder.createFile(name, { overwrite: true });
      await file.write(tiff, { format: storage.formats.binary });
      written.push(name);
    }
  } finally {
    await deselect();
  }
  return { folder: folder.nativePath || folder.name, files: written };
}

/**
 * Öffnet Photoshops Farbwähler (mit Farbbibliotheken). Liefert { lab } oder
 * { rgb } (RGB als 0…255) oder null bei Abbruch.
 */
async function pickColor(rgb, title = t("Choose color")) {
  const result = await modal(t("Color picker"), () =>
    action.batchPlay(
      [
        {
          _obj: "showColorPicker",
          _target: [{ _ref: "application" }],
          context: title,
          color: { _obj: "RGBColor", red: rgb[0], grain: rgb[1], blue: rgb[2] },
        },
      ],
      {},
    ),
  );
  const r = result && result[0];
  if (!r || r._obj === "error" || r.value === false) return null;
  const color = r.color;
  if (color && /lab/i.test(color._obj || "") && typeof color.luminance === "number") {
    return { lab: [color.luminance, color.a, color.b] };
  }
  const f = r.RGBFloatColor || color;
  if (f && typeof f.red === "number") {
    const green = typeof f.grain === "number" ? f.grain : f.green;
    return { rgb: [f.red, green, f.blue].map((v) => Math.min(255, Math.max(0, Math.round(v)))) };
  }
  return null;
}

async function pickJsonFile() {
  const file = await storage.localFileSystem.getFileForOpening({ types: ["json"] });
  if (!file) return null;
  return file.read();
}

function onDocumentChange(callback) {
  const events = ["historyStateChanged", "set", "make", "delete", "select", "open", "close", "paste", "transform"];
  try {
    action.addNotificationListener(events, callback);
  } catch (error) {
    // Ohne Benachrichtigungen bleibt die manuelle Aktualisierung.
  }
}

module.exports = {
  modal,
  activeDocumentId,
  currentSourceCandidate,
  readSource,
  toDataUrl,
  createLayers,
  createSpotChannels,
  exportFilms,
  pickColor,
  pickJsonFile,
  onDocumentChange,
};
