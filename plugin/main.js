"use strict";

const { app, core, imaging, action, constants } = require("photoshop");
const {
  hexToRgb,
  buildStates,
  classify,
  buildMasks,
} = require("./separation.js");

function setStatus(text, isError = false) {
  const status = document.getElementById("status");
  status.textContent = text;
  status.className = isError ? "error" : "";
}

function readColors() {
  const paper = hexToRgb(document.getElementById("paper").value);
  const inks = [];
  for (const id of ["ink1", "ink2", "ink3"]) {
    const value = document.getElementById(id).value.trim();
    if (value) inks.push({ name: `Farbe ${inks.length + 1}`, rgb: hexToRgb(value) });
  }
  if (inks.length === 0) throw new Error("Mindestens eine Druckfarbe angeben.");
  return { paper, inks };
}

async function makeFillLayer(name, [red, green, blue]) {
  await action.batchPlay(
    [
      {
        _obj: "make",
        _target: [{ _ref: "contentLayer" }],
        using: {
          _obj: "contentLayer",
          type: {
            _obj: "solidColorLayer",
            color: { _obj: "RGBColor", red, grain: green, blue },
          },
        },
      },
    ],
    {},
  );
  const layer = app.activeDocument.activeLayers[0];
  layer.name = name;
  return layer;
}

async function writeMask(doc, layer, mask, width, height) {
  const imageData = await imaging.createImageDataFromBuffer(mask, {
    width,
    height,
    components: 1,
    chunky: false,
    colorProfile: "Gray Gamma 2.2",
    colorSpace: "Grayscale",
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

async function readLayerPixels(doc, layer) {
  const result = await imaging.getPixels({
    documentID: doc.id,
    layerID: layer.id,
    colorSpace: "RGB",
    colorProfile: "sRGB IEC61966-2.1",
    componentSize: 8,
  });
  const image = result.imageData;
  try {
    const pixels = await image.getData({ chunky: true });
    return {
      pixels,
      width: image.width,
      height: image.height,
      components: image.components,
      left: result.sourceBounds.left,
      top: result.sourceBounds.top,
    };
  } finally {
    image.dispose();
  }
}

async function separate(executionContext) {
  const doc = app.activeDocument;
  if (!doc) throw new Error("Kein Dokument geöffnet.");
  const source = doc.activeLayers[0];
  if (!source) throw new Error("Keine Ebene ausgewählt.");

  const { paper, inks } = readColors();
  const docWidth = Math.round(doc.width);
  const docHeight = Math.round(doc.height);

  const suspension = await executionContext.hostControl.suspendHistory({
    documentID: doc.id,
    name: "Siebdruck-Separation",
  });
  try {
    setStatus("Lese Pixel …");
    const region = await readLayerPixels(doc, source);

    setStatus("Ordne Farben zu …");
    const states = buildStates(paper, inks.map((ink) => ink.rgb));
    const indices = classify(
      region.pixels,
      region.width * region.height,
      region.components,
      states,
    );
    const masks = buildMasks(indices, region, docWidth, docHeight, inks.length);

    setStatus("Lege Ebenen an …");
    const group = await doc.createLayerGroup({ name: "Separation" });

    // Papier unten, Normal, ohne Maskeninhalt (zeigt überall).
    const paperLayer = await makeFillLayer("Papier", paper);
    paperLayer.move(group, constants.ElementPlacement.PLACEINSIDE);

    // Druckreihenfolge: Farbe 1 zuerst gedruckt = direkt über dem Papier.
    let below = paperLayer;
    for (let i = 0; i < inks.length; i++) {
      const layer = await makeFillLayer(inks[i].name, inks[i].rgb);
      layer.move(below, constants.ElementPlacement.PLACEBEFORE);
      layer.blendMode = constants.BlendMode.MULTIPLY;
      layer.opacity = 100;
      await writeMask(doc, layer, masks[i], docWidth, docHeight);
      below = layer;
    }
  } finally {
    await executionContext.hostControl.resumeHistory(suspension);
  }
}

document.getElementById("run").addEventListener("click", async () => {
  try {
    await core.executeAsModal(separate, { commandName: "Siebdruck-Separation" });
    setStatus("Fertig.");
  } catch (error) {
    console.error(error);
    setStatus(`Fehler: ${error.message || error}`, true);
  }
});
