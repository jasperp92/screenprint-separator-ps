"use strict";

const { rgbToLab, labToRgb, cmykToRgb } = require("./color.js");
const { buildPalette } = require("./palette.js");
const { Classifier } = require("./classifier.js");
const defaultLibrary = require("./library-default.js");
const { t } = require("../i18n.js");

const DEFAULT_ANGLES = [15, 75, 45, 0, 30];

function uid() {
  return Math.random().toString(36).slice(2, 10);
}

// Bibliothekseintrag wie in color_library.py: Lab > RGB > CMYK.
function parseEntry(item) {
  const id = String(item.id || "").trim();
  const name = String(item.name || "").trim();
  if (!id || !name) throw new Error(t("Every library color needs 'id' and 'name'."));
  const system = String(item.system || "custom").trim().toLowerCase();
  const cmyk = Array.isArray(item.cmyk) && item.cmyk.length === 4 ? item.cmyk.map(Number) : null;
  const lab = Array.isArray(item.lab) && item.lab.length === 3 ? item.lab.map(Number) : null;
  let rgb = Array.isArray(item.rgb) && item.rgb.length === 3 ? item.rgb.map(Number) : null;
  if (!rgb && lab) rgb = labToRgb(...lab);
  if (!rgb && cmyk) rgb = cmykToRgb(cmyk);
  if (!rgb) throw new Error(t("{name}: 'lab', 'rgb' or 'cmyk' is missing.", { name }));
  return { id, name, system, cmyk, lab: lab || rgbToLab(...rgb), rgb };
}

function parseLibrary(document) {
  const raw = Array.isArray(document) ? document : document && document.colors;
  if (!Array.isArray(raw)) throw new Error(t("The library needs a 'colors' list."));
  return raw.map(parseEntry);
}

function makeLibrary(userEntries = []) {
  // Namen der Standardfarben in der aktuellen Sprache.
  const entries = parseLibrary(defaultLibrary).map((e) => ({ ...e, name: t(e.name) }));
  const byId = new Map(entries.map((e) => [e.id, e]));
  for (const item of userEntries) {
    try {
      const entry = parseEntry(item);
      if (byId.has(entry.id)) entries[entries.indexOf(byId.get(entry.id))] = entry;
      else entries.push(entry);
      byId.set(entry.id, entry);
    } catch (error) {
      // Ungültige gespeicherte Einträge überspringen.
    }
  }
  return {
    entries,
    byId,
    inks: entries.filter((e) => e.system !== "paper"),
    papers: entries.filter((e) => e.system === "paper"),
  };
}

function newInk(library, index, libraryId) {
  const entry = library.byId.get(libraryId);
  return {
    uid: uid(),
    name: entry ? entry.name : t("Ink {n}", { n: index + 1 }),
    source: entry ? "library" : "cmyk",
    libraryId: entry ? entry.id : "",
    cmyk: entry && entry.cmyk ? entry.cmyk.slice() : [0, 0, 0, 100],
    lab: entry ? entry.lab.slice() : [20, 0, 0],
    opacity: 0.72,
    bias: 0,
    angle: DEFAULT_ANGLES[index % DEFAULT_ANGLES.length],
  };
}

function defaultState() {
  const library = makeLibrary();
  return {
    version: 1,
    paper: {
      source: "library",
      libraryId: "paper-bright-white",
      cmyk: [0, 0, 0, 0],
      lab: [100, 0, 0],
      bias: 0,
    },
    inks: [
      newInk(library, 0, "custom-yellow"),
      newInk(library, 1, "custom-blue"),
      newInk(library, 2, "custom-green"),
    ],
    overprints: {},
    settings: {
      mode: "solid", // "solid" = Vollton, "halftone" = AM-Raster
      smoothSize: 3,
      trapMm: 0,
      lpi: 45,
      shape: "circle",
      softness: 4,
      refine: 0.75,
      gamma: 1,
      minDot: 2,
      maxDot: 98,
      halftoneOutput: "dots", // "dots" oder "coverage"
      fitPreview: "auto", // „Einpassen“ im Rastermodus: "auto", "blend" oder "dots"
      ignorePaper: false,
      preserveSolid: false,
      previewSize: 1200,
      autoRefresh: true,
      output: "layers", // "layers" = Ebenengruppe, "spot" = Volltonfarbkanäle
      sourceMode: "composite", // "composite" = alle sichtbaren Ebenen ohne Separation, "layer" = ausgewählte Ebene
      filmMirror: false,
      language: "auto", // "auto" = Sprache von Photoshop
    },
    userLibrary: [],
  };
}

// Ergänzt fehlende Felder gespeicherter Zustände älterer Versionen.
function normalizeState(saved) {
  const base = defaultState();
  if (!saved || typeof saved !== "object") return base;
  const settings = { ...base.settings, ...(saved.settings || {}) };
  if (![800, 1200, 1600].includes(settings.previewSize)) settings.previewSize = 1200;
  if (!["composite", "layer"].includes(settings.sourceMode)) settings.sourceMode = "composite";
  if (!["layers", "spot"].includes(settings.output)) settings.output = "layers";
  if (!["auto", "blend", "dots"].includes(settings.fitPreview)) settings.fitPreview = "auto";
  delete settings.previewView; // ersetzt durch fitPreview
  return {
    ...base,
    ...saved,
    paper: { ...base.paper, ...(saved.paper || {}) },
    inks: Array.isArray(saved.inks) && saved.inks.length ? saved.inks : base.inks,
    overprints: saved.overprints || {},
    settings,
    userLibrary: Array.isArray(saved.userLibrary) ? saved.userLibrary : [],
  };
}

/** Farbe aus Quelle "library" | "cmyk" | "lab" → { rgb, lab, label }. */
function resolveColor(spec, library) {
  if (spec.source === "library") {
    const entry = library.byId.get(spec.libraryId);
    if (entry) return { rgb: entry.rgb.slice(), lab: entry.lab.slice(), label: entry.name };
  }
  if (spec.source === "lab") {
    const lab = spec.lab.map(Number);
    return { rgb: labToRgb(...lab), lab, label: `Lab ${lab.map((v) => v.toFixed(1)).join(" / ")}` };
  }
  const rgb = cmykToRgb(spec.cmyk);
  return { rgb, lab: rgbToLab(...rgb), label: `CMYK ${spec.cmyk.join("/")}` };
}

function overprintKey(inks, mask) {
  return inks
    .filter((_, i) => mask[i])
    .map((ink) => ink.uid)
    .sort()
    .join("+");
}

/**
 * Palette, Zuordnung und Ebenen-Infos aus dem Panel-Zustand.
 * exactStack: true, wenn der Ebenenstapel (Normal + Deckkraft) die Simulation
 * exakt wiedergibt; sonst braucht es die Simulationsebene.
 */
function buildModel(state, library) {
  const paper = resolveColor(state.paper, library);
  const inks = state.inks.map((ink) => {
    const color = resolveColor(ink, library);
    return { name: ink.name, rgb: color.rgb, lab: color.lab, opacity: ink.opacity };
  });
  const s = state.settings;
  const base = buildPalette(inks, paper.rgb, {
    paperLab: state.paper.source === "lab" ? paper.lab : null,
    ignorePaper: s.ignorePaper,
    preserveSolid: s.preserveSolid,
  });
  const measured = new Map();
  const overprintBiases = new Map();
  base.masks.forEach((mask, stateIndex) => {
    if (mask.reduce((a, b) => a + b, 0) < 2) return;
    const op = state.overprints[overprintKey(state.inks, mask)];
    if (!op) return;
    if (op.bias) overprintBiases.set(stateIndex, op.bias);
    if (op.mode === "lab") measured.set(stateIndex, op.lab.map(Number));
    if (op.mode === "library") {
      const entry = library.byId.get(op.libraryId);
      if (entry) measured.set(stateIndex, entry.lab);
    }
  });
  const palette = measured.size
    ? buildPalette(inks, paper.rgb, {
        paperLab: state.paper.source === "lab" ? paper.lab : null,
        ignorePaper: s.ignorePaper,
        preserveSolid: s.preserveSolid,
        measured,
      })
    : base;
  const classifier = new Classifier(palette, {
    inkBiases: state.inks.map((ink) => ink.bias),
    paperBias: state.paper.bias,
    overprintBiases,
  });
  return {
    palette,
    automaticPalette: base,
    classifier,
    paper,
    inks,
    angles: state.inks.map((ink) => ink.angle),
    exactStack: !s.ignorePaper && !s.preserveSolid && measured.size === 0,
  };
}

module.exports = {
  DEFAULT_ANGLES,
  uid,
  parseEntry,
  parseLibrary,
  makeLibrary,
  newInk,
  defaultState,
  normalizeState,
  resolveColor,
  overprintKey,
  buildModel,
};
