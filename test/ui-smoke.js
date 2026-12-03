"use strict";

// Rauchtest für das Panel ohne Photoshop: minimale DOM-Attrappe und
// nachgebaute photoshop/uxp-Module. Klickt "Separationseinstellungen …",
// schaltet alle Reiter durch und meldet Laufzeitfehler.
// Aufruf: node test/ui-smoke.js [de_DE|en_US] (Photoshop-Sprache)

const Module = require("node:module");
const path = require("node:path");

class Element {
  constructor(tag) {
    this.tagName = tag;
    this.children = [];
    this.parentNode = null;
    this.attributes = {};
    this.listeners = {};
    this.style = {};
    this.className = "";
    this.textContent = "";
    this.scrollTop = 0;
    this.value = "";
  }
  get firstChild() {
    return this.children[0] || null;
  }
  get nextSibling() {
    if (!this.parentNode) return null;
    const siblings = this.parentNode.children;
    return siblings[siblings.indexOf(this) + 1] || null;
  }
  appendChild(child) {
    if (child.parentNode) child.parentNode.removeChild(child);
    child.parentNode = this;
    this.children.push(child);
    return child;
  }
  insertBefore(child, before) {
    if (!before) return this.appendChild(child);
    if (child.parentNode) child.parentNode.removeChild(child);
    child.parentNode = this;
    this.children.splice(this.children.indexOf(before), 0, child);
    return child;
  }
  removeChild(child) {
    this.children.splice(this.children.indexOf(child), 1);
    child.parentNode = null;
    return child;
  }
  setAttribute(k, v) {
    this.attributes[k] = String(v);
  }
  getAttribute(k) {
    return k in this.attributes ? this.attributes[k] : null;
  }
  addEventListener(type, fn) {
    (this.listeners[type] = this.listeners[type] || []).push(fn);
  }
  removeEventListener() {}
  dispatch(type, event = {}) {
    for (const fn of this.listeners[type] || []) fn({ target: this, preventDefault() {}, stopPropagation() {}, ...event });
  }
  getBoundingClientRect() {
    return { left: 0, top: 0, width: 900, height: 700, right: 900, bottom: 700 };
  }
  querySelector(sel) {
    return this.querySelectorAll(sel)[0] || null;
  }
  querySelectorAll(sel) {
    const out = [];
    const cls = sel.startsWith(".") ? sel.slice(1) : null;
    const walk = (el) => {
      for (const c of el.children) {
        if (cls ? (" " + c.className + " ").includes(" " + cls + " ") : c.tagName === sel) out.push(c);
        walk(c);
      }
    };
    walk(this);
    return out;
  }
  appendText(t) {
    this.textContent += t;
  }
}

const uiLocale = process.argv[2] || "en_US";
const byId = {};
const documentListeners = { mouseup: [], mousemove: [] };
const ids = [
  "source-mode", "source", "pick-source", "refresh", "thumb", "states", "inks-summary", "open-dialog", "create",
  "export", "status", "panel-hint", "lbl-view", "lbl-zoom", "dlg", "dlg-root", "dlg-view", "dlg-zoom", "dlg-pane", "dlg-img",
  "dlg-states", "dlg-status", "dlg-tabs", "dlg-settings", "dlg-cancel", "dlg-save", "dlg-ok",
];
for (const id of ids) byId[id] = new Element("div");
let dialogResolve;
byId.dlg.uxpShowModal = () => new Promise((resolve) => (dialogResolve = resolve));
byId.dlg.close = (value) => dialogResolve && dialogResolve(value);

global.document = {
  getElementById: (id) => byId[id],
  createElement: (tag) => new Element(tag),
  createTextNode: (t) => Object.assign(new Element("#text"), { textContent: t }),
  documentElement: new Element("html"),
  body: new Element("body"),
  addEventListener(type, fn) {
    (documentListeners[type] = documentListeners[type] || []).push(fn);
  },
  removeEventListener(type, fn) {
    documentListeners[type] = (documentListeners[type] || []).filter((f) => f !== fn);
  },
};
const store = {};
global.localStorage = { getItem: (k) => store[k] || null, setItem: (k, v) => (store[k] = v) };

const errors = [];
process.on("unhandledRejection", (e) => errors.push(e));

const w = 120;
const h = 90;
const pixels = new Uint8Array(w * h * 3);
for (let p = 0; p < w * h; p++) {
  pixels[p * 3] = (p % w) * 2;
  pixels[p * 3 + 1] = Math.floor(p / w) * 2;
  pixels[p * 3 + 2] = 100;
}
const fakeSource = () => ({
  pixels, width: w, height: h, components: 3, left: 0, top: 0,
  bounds: { left: 0, top: 0, right: w, bottom: h }, scale: 1, dpi: 300, resolution: 300,
  docWidth: w, docHeight: h, layerName: "Hintergrund",
});
const psStub = {
  app: { activeDocument: { id: 1, title: "Test", activeLayers: [{ id: 2, name: "Hintergrund", parent: null }] }, documents: [] },
  core: { executeAsModal: (fn) => fn({ hostControl: {}, reportProgress() {} }) },
  imaging: {
    createImageDataFromBuffer: async () => ({ dispose() {} }),
    encodeImageData: async () => "AAAA",
  },
  action: { batchPlay: async () => [{}], addNotificationListener() {} },
  constants: {},
};
const origLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === "photoshop") return psStub;
  if (request === "uxp") return { host: { uiLocale }, storage: { localFileSystem: {}, formats: {} } };
  if (request === "./ps.js") {
    const real = origLoad.call(this, request, parent, isMain);
    return { ...real, readSource: async () => fakeSource(), currentSourceCandidate: () => ({ docId: 1, layerId: 2, layerName: "Hintergrund" }) };
  }
  return origLoad.apply(this, arguments);
};

require(path.join(__dirname, "..", "plugin", "main.js"));

function textOf(el) {
  const own = el.tagName === "#text" ? el.textContent : "";
  return [own, el.attributes.title || "", ...el.children.map(textOf)].join(" ").replace(/\s+/g, " ").trim();
}

const tick = () => new Promise((r) => setTimeout(r, 400));
(async () => {
  await tick();
  byId["open-dialog"].dispatch("click");
  await tick();
  if (!dialogResolve) errors.push(new Error("Fenster wurde nicht geöffnet"));
  const expected = uiLocale.startsWith("de") ? ["Farben", "Mischfarben", "Raster", "Optionen"] : ["Colors", "Overprints", "Halftone", "Options"];
  const tabLabels = byId["dlg-tabs"].children.map(textOf);
  if (tabLabels.join() !== expected.join()) errors.push(new Error(`Reiter: ${tabLabels.join(", ")}`));
  const seen = [];
  for (const index of [1, 2, 3, 0]) {
    byId["dlg-tabs"].children[index].dispatch("click");
    await tick();
    seen.push(textOf(byId["dlg-settings"]));
  }
  // Englische Oberfläche: keine deutschen Reste
  if (!uiLocale.startsWith("de")) {
    const german = seen.join(" ").match(/[^ ]*[äöüÄÖÜß][^ ]*|(Farbe|Druckfarbe|Papier|Quelle)/g);
    if (german) errors.push(new Error(`Deutsche Texte in englischer Oberfläche: ${[...new Set(german)].slice(0, 10).join(", ")}`));
  }
  // Papierzeile und erste Farbzeile aufklappen, Zoom wechseln
  const heads = byId["dlg-settings"].querySelectorAll(".layer-head");
  if (heads.length < 2) errors.push(new Error("Farbzeilen fehlen"));
  else {
    heads[0].dispatch("click");
    await tick();
    const inkHead = byId["dlg-settings"].querySelectorAll(".layer-head")[1];
    inkHead.dispatch("mousedown", { clientY: 10, button: 0 });
    documentListeners.mouseup.forEach((fn) => fn({ clientY: 10 }));
    await tick();
    if (!byId["dlg-settings"].querySelectorAll(".layer-body").length) errors.push(new Error("Aufklappen fehlgeschlagen"));
  }
  const zoom = byId["dlg-zoom"].querySelector("sp-picker");
  zoom.dispatch("change", { target: { selectedIndex: 1 } });
  await tick();
  const status = byId["dlg-status"].textContent || byId.status.textContent;
  // Abbrechen verwirft eine Änderung, Speichern behält sie ohne Ebenen.
  byId["dlg-cancel"].dispatch("click");
  await tick();
  const saved = JSON.stringify(store);
  const changeSlider = () => {
    const input = byId["dlg-settings"].querySelector("input");
    input.value = String(Number(input.value || 0) + Number(input.attributes.step || 1));
    input.dispatch("change");
  };
  byId["open-dialog"].dispatch("click");
  await tick();
  changeSlider();
  byId["dlg-cancel"].dispatch("click");
  await tick();
  if (JSON.stringify(store) !== saved) errors.push(new Error("Abbrechen hat Einstellungen behalten"));
  byId["open-dialog"].dispatch("click");
  await tick();
  changeSlider();
  let layersCreated = false;
  psStub.core.executeAsModal = () => (layersCreated = true);
  byId["dlg-save"].dispatch("click");
  await tick();
  if (JSON.stringify(store) === saved) errors.push(new Error("Speichern hat Einstellungen nicht behalten"));
  if (layersCreated) errors.push(new Error("Speichern hat Ebenen erzeugt"));
  console.log("Status:", status, "|", byId.status.textContent);
  if (errors.length) {
    for (const e of errors) console.error("FEHLER:", e && e.stack ? e.stack : e);
    process.exit(1);
  }
  console.log(`Rauchtest ok (${uiLocale}): Fenster geöffnet, alle Reiter aufgebaut.`);
  process.exit(0);
})();
