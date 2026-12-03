"use strict";

const ps = require("./ps.js");
const core = require("./core/model.js");
const { separate, stateShares } = require("./core/separate.js");
const { mixedStates } = require("./core/palette.js");
const { rgbToHex, rgbToLab } = require("./core/color.js");
const { cutAndZoom, maskToRgb, halveSource } = require("./core/view.js");
const i18n = require("./i18n.js");

const { t } = i18n;

const STORAGE_KEY = "screenprint-separator-state";
const MAX_INKS = 5;
const THUMB_SIZE = 360;
const DIALOG_SIZE = { width: 1280, height: 820 };
const SIDE_WIDTH = 360;
const PLUGIN_ID = "screenprint-separator-ps";
const MAIN_PANEL = "separatorPanel";
const SETTINGS_PANEL = "separationSettings";

let state = loadState();
i18n.setLocale(state.settings.language);
let library = core.makeLibrary(state.userLibrary);
let libraryVersion = 0;
let source = null; // { kind: "composite" | "layer", docId, layerId?, layerName, docName }
let thumbSource = null; // kleine Quelle für das Panel
let busy = false;
let ignoreEventsUntil = 0;
let modelCache = { key: null, value: null };
const timers = {};

// Zustand des Einstellungs-Panels (eigenes, nicht modales Panel)
const dlg = {
  active: false, // Panel wurde angelegt
  fit: null, // verkleinerte Quelle für „Einpassen“
  fitHalf: null, // halbe Größe für die Schnellvorschau
  crop: null, // { key, src } zuletzt gelesener Ausschnitt in voller Auflösung (Zoom)
  version: 0, // zählt bei jedem Neulesen der Quelle hoch
  view: "sim",
  zoom: "fit",
  center: null,
  display: null,
  size: { ...DIALOG_SIZE },
  tab: "colors",
  shares: null, // Flächenanteile der Zustände aus der letzten Vorschau
};

const $ = (id) => document.getElementById(id);

// ---------- Zustand ----------

function loadState() {
  try {
    return core.normalizeState(JSON.parse(localStorage.getItem(STORAGE_KEY)));
  } catch (error) {
    return core.defaultState();
  }
}

function saveState() {
  clearTimeout(timers.save);
  timers.save = setTimeout(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (error) {
      // Speichern ist optional.
    }
  }, 300);
}

function getModel() {
  const s = state.settings;
  const key = JSON.stringify([
    state.paper,
    state.inks.map((ink) => ({ ...ink, name: "", angle: 0 })),
    state.overprints,
    s.ignorePaper,
    s.preserveSolid,
    libraryVersion,
  ]);
  if (modelCache.key !== key) modelCache = { key, value: core.buildModel(state, library) };
  return modelCache.value;
}

/** Zustand ändern, speichern, Oberfläche neu aufbauen, Vorschau neu rechnen. */
function change(fn, { rebuild = true } = {}) {
  fn();
  saveState();
  if (rebuild) render();
  else renderStates();
  schedulePreview(60, { draft: true });
}

/** Meldung im Panel und, falls offen, im Einstellungs-Panel. */
function setStatus(text, isError = false) {
  for (const id of dlg.active ? ["status", "dlg-status"] : ["status"]) {
    $(id).textContent = text;
    $(id).className = isError ? "small error" : "small muted";
  }
}

/** Zeile unter der Vorschau (Zoom, Rechenzeit). */
function setPreviewStatus(text) {
  $("dlg-status").textContent = text;
  $("dlg-status").className = "small muted";
}

function errorText(error) {
  return (error && error.message) || String(error);
}

// ---------- Erklärungen (Texte aus der Standalone-App, übersetzt über i18n) ----------

const INFO = {
  get sourceMode() {
    return t("“All visible layers” separates what you see: masks, filters and adjustment layers are included, the “Separation” group is left out. “Selected layer” uses only the pixels of one layer, without its mask.");
  },
  get opacity() {
    return t("Mixes this ink with the color underneath, starting from the background. 50% gives equal parts. The value only applies in automatic mode; library and Lab measurements stay unchanged. In Photoshop it becomes the opacity of the color layer.");
  },
  get inkBias() {
    return t("Shifts the color assignment toward or away from this ink. Positive values favor states containing this ink; negative values make it more reluctant.");
  },
  get paperBias() {
    return t("Positive values favor unprinted background areas; negative values reduce their share. Also applies in halftone mode.");
  },
  get mixBias() {
    return t("Positive values favor exactly this mix; negative values reduce its share. Adds to the bias of the inks involved, also in halftone mode. Other combinations keep their weighting.");
  },
  get ignorePaper() {
    return t("The background color stays visible in the simulation but is not included in the automatically calculated ink and overprint colors. The first active ink forms the base instead.");
  },
  get preserveSolid() {
    return t("Single inks keep their defined RGB and Lab values when the overprint strength changes. The strength still affects the calculation of new overprint colors.");
  },
  get mode() {
    return t("Solid: every area gets exactly one overprint state. AM halftone: continuous coverage is converted into regularly arranged halftone dots; gradients and new mixed tones come from the dot size.");
  },
  get softness() {
    return t("Controls the distance-weighted interpolation between the nearest solid and overprint states. Small values stay closer to the hard color assignment. Neutral tones are reproduced directly through the coverage of a neutral color axis, if one is available.");
  },
  get refine() {
    return t("Adjusts the halftone coverages so that the printed mix of overlapping dots (Neugebauer model) matches the image color as closely as possible. 0% calculates like the standalone app.");
  },
  get gamma() {
    return t("Values above 1 enlarge the dots in the midtones. Minimum and maximum dot limit dots that cannot be printed reliably and open areas respectively.");
  },
  get output() {
    return t("Halftone dots: the masks contain finished dots at document resolution. Grayscale: the masks contain the coverage; screening happens later in the RIP or during film output.");
  },
  get angle() {
    return t("Rotates this ink's halftone screen. Different angles reduce visible interference patterns; check the result for the specific mesh and motif.");
  },
  get smoothing() {
    return t("Smooths the assigned color classes with a majority filter. Without smoothing all pixels stay unchanged; larger filters remove small isolated specks but may lose detail. In halftone mode the coverages are blurred.");
  },
  get trapping() {
    return t("Expands each separation by the chosen physical amount, so neighboring colors overlap slightly and small registration errors leave no white gaps. 0 mm disables trapping. 0.05 to 0.3 mm is usually enough. Disabled in halftone mode.");
  },
  get shares() {
    return t("Area share: what percentage of the image area this overprint state covers (for halftones, the average share of overlapping dots).");
  },
};

// ---------- DOM-Helfer ----------

function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === "class") el.className = value;
    else if (key.startsWith("on")) el.addEventListener(key.slice(2), value);
    else if (key === "value") {
      el.setAttribute("value", String(value));
      el.value = String(value);
    } else if (key === "checked") el.checked = true;
    else el.setAttribute(key, value === true ? "" : String(value));
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue;
    el.appendChild(typeof child === "string" ? document.createTextNode(child) : child);
  }
  return el;
}

function clear(el) {
  while (el.firstChild) el.removeChild(el.firstChild);
}

function parseNumber(text) {
  const value = parseFloat(String(text).replace(",", "."));
  return Number.isFinite(value) ? value : null;
}

function fmt(value, digits = 1) {
  return String(Math.round(value * 10 ** digits) / 10 ** digits).replace(".", i18n.decimalSeparator());
}

/** Anteil 0…1 als Prozent in der Schreibweise der Sprache. */
function pct(fraction, digits = 0) {
  return i18n.percent(fmt(fraction * 100, digits));
}

function swatch(rgb, title) {
  return h("div", { class: "swatch", style: `background-color: ${rgbToHex(rgb)}`, title });
}

/**
 * Beschriftung mit optionalem ⓘ. Die Erklärung erscheint als Photoshop-
 * Standard-Tooltip (title-Attribut) beim Verweilen über Beschriftung oder ⓘ.
 */
function labelEl(label, info) {
  if (!info) return h("span", { class: "label" }, label);
  return h("span", { class: "label", title: info }, label, " ", h("span", { class: "info", title: info }, "ⓘ"));
}

function row(label, ...controls) {
  const el = h("div", { class: "row" });
  const info = typeof label === "object" && label !== null ? label.info : null;
  const text = typeof label === "object" && label !== null ? label.text : label;
  if (text) el.appendChild(labelEl(text, info));
  controls.forEach((c) => c && el.appendChild(c));
  if (!info) return el;
  const wrap = h("div", {}, el);
  attachInfo(el, wrap, info);
  return wrap;
}

/**
 * Ausweichweg, falls der Tooltip nicht erscheint: Klick auf ⓘ blendet die
 * Erklärung unter der Zeile ein und wieder aus.
 */
function attachInfo(trigger, wrap, info) {
  const icon = trigger.querySelector(".info");
  if (!icon) return;
  const box = h("div", { class: "info-box" }, info);
  icon.addEventListener("click", (event) => {
    event.stopPropagation();
    if (box.parentNode) wrap.removeChild(box);
    else wrap.appendChild(box);
  });
}

function hint(text) {
  return h("div", { class: "hint" }, text);
}

/** Auswahlliste im Photoshop-Stil (Spectrum-Picker statt nativem <select>). */
function select(options, current, onChange) {
  const menu = h("sp-menu", { slot: "options" });
  options.forEach(([value, label]) => {
    menu.appendChild(h("sp-menu-item", { value, selected: String(value) === String(current) }, label));
  });
  const picker = h("sp-picker", { size: "s", class: "picker" }, menu);
  let selected = current;
  picker.addEventListener("change", (event) => {
    const picked = options[event.target.selectedIndex];
    if (!picked || String(picked[0]) === String(selected)) return;
    selected = picked[0];
    onChange(picked[0]);
  });
  return picker;
}

function numberField(value, onCommit, { min = -Infinity, max = Infinity } = {}) {
  return h("input", {
    type: "text",
    class: "num",
    value: fmt(value, 2),
    onchange: (event) => {
      const parsed = parseNumber(event.target.value);
      if (parsed === null) return render();
      onCommit(Math.min(max, Math.max(min, parsed)));
    },
  });
}

function textField(value, onCommit) {
  return h("input", {
    type: "text",
    class: "grow",
    value,
    onchange: (event) => onCommit(event.target.value.trim()),
  });
}

/** Schieberegler: Vorschau live beim Ziehen, Neuaufbau beim Loslassen. */
function slider(label, value, { min, max, step, format = (v) => fmt(v, 2), info }, onValue) {
  const display = h("span", { class: "value" }, format(value));
  const input = h("input", { type: "range", class: "grow", min, max, step, value });
  const read = () => Number(input.value);
  input.addEventListener("input", () => {
    display.textContent = format(read());
    change(() => onValue(read()), { rebuild: false });
  });
  input.addEventListener("change", () => change(() => onValue(read())));
  return row(info ? { text: label, info } : label, input, display);
}

function checkbox(label, checked, onValue, info) {
  const box = h("sp-checkbox", { checked, title: info }, label);
  box.addEventListener("change", (event) => change(() => onValue(!!event.target.checked)));
  const line = h("div", { class: "row" }, box, info ? h("span", { class: "info", title: info }, "ⓘ") : null);
  if (!info) return line;
  const wrap = h("div", {}, line);
  attachInfo(line, wrap, info);
  return wrap;
}

/** Kompakter Button; quiet = ohne Rahmen (für ▲ ▼ ✕). */
function button(label, onClick, { quiet = false, title } = {}) {
  return h("sp-action-button", { size: "s", quiet, title, onclick: onClick }, label);
}

// ---------- Farbeingabe ----------

/** Photoshops Farbwähler öffnen und das Ergebnis als Lab übernehmen. */
async function chooseColor(spec, currentRgb, title) {
  try {
    const picked = await ps.pickColor(currentRgb, title);
    if (!picked) return;
    const lab = picked.lab || rgbToLab(...picked.rgb);
    change(() => {
      if ("source" in spec) spec.source = "lab";
      if ("mode" in spec) spec.mode = "lab";
      spec.lab = lab.map((v) => Math.round(v * 100) / 100);
    });
  } catch (error) {
    setStatus(t("Color picker: {error}", { error: errorText(error) }), true);
  }
}

function saveToLibrary(name, lab, system) {
  const id = `user-${core.uid()}`;
  state.userLibrary.push({ id, name, system, lab: lab.map((v) => Math.round(v * 100) / 100) });
  library = core.makeLibrary(state.userLibrary);
  libraryVersion++;
  return id;
}

const LAB_LIMITS = [
  [0, 100],
  [-128, 127],
  [-128, 127],
];

function labFields(lab) {
  return lab.map((v, i) =>
    numberField(v, (value) => change(() => (lab[i] = value)), {
      min: LAB_LIMITS[i][0],
      max: LAB_LIMITS[i][1],
    }),
  );
}

/** Quelle Bibliothek / CMYK / Lab für Papier und Druckfarben. */
function colorEditor(spec, entries, system, name) {
  const wrap = h("div", {});
  wrap.appendChild(
    row(
      t("Source"),
      select(
        [
          ["library", t("Library")],
          ["cmyk", "CMYK"],
          ["lab", t("Lab reference")],
        ],
        spec.source,
        (value) =>
          change(() => {
            const current = core.resolveColor(spec, library);
            spec.source = value;
            if (value === "lab") spec.lab = current.lab.map((v) => Math.round(v * 100) / 100);
            if (value === "library" && !library.byId.has(spec.libraryId) && entries[0]) {
              spec.libraryId = entries[0].id;
            }
          }),
      ),
    ),
  );
  if (spec.source === "library") {
    const options = entries.map((e) => [e.id, e.name]);
    if (!library.byId.has(spec.libraryId)) options.unshift(["", t("– choose –")]);
    wrap.appendChild(
      row(t("Color"), select(options, spec.libraryId, (value) => change(() => (spec.libraryId = value)))),
    );
  } else if (spec.source === "cmyk") {
    wrap.appendChild(
      row(
        "C M Y K %",
        ...spec.cmyk.map((v, i) =>
          numberField(v, (value) => change(() => (spec.cmyk[i] = value)), { min: 0, max: 100 }),
        ),
      ),
    );
  } else {
    wrap.appendChild(row("L* a* b*", ...labFields(spec.lab)));
  }
  wrap.appendChild(
    h(
      "div",
      { class: "row wrap" },
      button(t("Color picker …"), () => chooseColor(spec, core.resolveColor(spec, library).rgb, name()), {
        title: t("Open the Photoshop color picker (including color libraries); the result is taken as a Lab value"),
      }),
      button(t("Add to library"), () =>
        change(() => {
          const color = core.resolveColor(spec, library);
          spec.libraryId = saveToLibrary(name(), color.lab, system);
          spec.source = "library";
          setStatus(t("“{name}” saved to the library.", { name: name() }));
        }),
      ),
    ),
  );
  return wrap;
}

// ---------- Abschnitte der Einstellungen ----------

const expanded = new Set(); // aufgeklappte Karten: "paper" oder ink.uid

function toggleExpanded(id) {
  if (expanded.has(id)) expanded.delete(id);
  else expanded.add(id);
  render();
}

function layerHeader(id, parts, { clickToggles = true } = {}) {
  const header = h("div", { class: "layer-head" }, ...parts, h("span", { class: "fold muted" }, expanded.has(id) ? "▾" : "▸"));
  if (clickToggles) {
    header.addEventListener("click", (event) => {
      if (event.target && event.target.getAttribute && event.target.getAttribute("data-nofold") !== null) return;
      toggleExpanded(id);
    });
  }
  return header;
}

function buildPaperCard(list) {
  const paper = state.paper;
  const color = core.resolveColor(paper, library);
  const card = h("div", { class: expanded.has("paper") ? "layer-card paper-card selected" : "layer-card paper-card" });
  card.appendChild(
    layerHeader("paper", [
      h("span", { class: "handle muted" }, " "),
      h("div", { class: "layer-thumb", style: `background-color: ${rgbToHex(color.rgb)}` }),
      h("span", { class: "layer-num" }, "0"),
      h("span", { class: "grow layer-name" }, t("Paper / background")),
      h("span", { class: "muted small" }, color.label),
    ]),
  );
  if (expanded.has("paper")) {
    const body = h("div", { class: "layer-body" });
    body.appendChild(colorEditor(paper, library.papers, "paper", () => t("Paper")));
    body.appendChild(
      slider("Bias (ΔE)", paper.bias, { min: -10, max: 20, step: 0.5, format: (v) => fmt(v, 1), info: INFO.paperBias }, (v) => (paper.bias = v)),
    );
    card.appendChild(body);
  }
  list.appendChild(card);
}

/**
 * Ziehen wie im Photoshop-Ebenenpanel: Die ganze Zeile ist anfassbar, eine
 * blaue Linie zeigt die Einfügestelle. Ohne Bewegung zählt es als Klick und
 * klappt die Zeile auf oder zu.
 */
function startDrag(event, index, list, uid) {
  if (event.button !== undefined && event.button !== 0) return;
  if (event.target && event.target.getAttribute && event.target.getAttribute("data-nofold") !== null) return;
  event.preventDefault();
  const cards = Array.from(list.querySelectorAll(".ink-card"));
  const startY = event.clientY;
  const line = h("div", { class: "drop-line" });
  let dragging = false;
  let target = index;

  const place = () => {
    if (line.parentNode) line.parentNode.removeChild(line);
    if (target === index || target === index + 1) return; // keine Änderung
    const before = target < cards.length ? cards[target] : cards[cards.length - 1].nextSibling;
    list.insertBefore(line, before);
  };
  const move = (e) => {
    if (!dragging) {
      if (Math.abs(e.clientY - startY) < 4) return;
      dragging = true;
      cards[index].className += " dragging";
    }
    target = cards.length;
    for (let i = 0; i < cards.length; i++) {
      const r = cards[i].getBoundingClientRect();
      if (e.clientY < r.top + r.height / 2) {
        target = i;
        break;
      }
    }
    place();
  };
  const up = () => {
    document.removeEventListener("mousemove", move);
    document.removeEventListener("mouseup", up);
    if (line.parentNode) line.parentNode.removeChild(line);
    cards[index].className = cards[index].className.replace(" dragging", "");
    if (!dragging) return toggleExpanded(uid);
    const to = target > index ? target - 1 : target;
    if (to === index) return;
    change(() => {
      const [ink] = state.inks.splice(index, 1);
      state.inks.splice(to, 0, ink);
      dlg.view = "sim";
    });
  };
  document.addEventListener("mousemove", move);
  document.addEventListener("mouseup", up);
}

function buildInkCard(list, ink, index) {
  const color = core.resolveColor(ink, library);
  const card = h("div", { class: expanded.has(ink.uid) ? "layer-card ink-card selected" : "layer-card ink-card" });
  const remove =
    state.inks.length > 1
      ? h("span", { class: "remove", title: t("Remove ink"), "data-nofold": "" }, "✕")
      : null;
  if (remove) {
    remove.addEventListener("click", () =>
      change(() => {
        state.inks.splice(index, 1);
        dlg.view = "sim";
      }),
    );
  }
  const header = layerHeader(
    ink.uid,
    [
      h("span", { class: "handle muted" }, "⋮⋮"),
      h("div", { class: "layer-thumb", style: `background-color: ${rgbToHex(color.rgb)}` }),
      h("span", { class: "layer-num" }, String(index + 1)),
      h("span", { class: "grow layer-name" }, ink.name),
      h("span", { class: "muted small" }, pct(ink.opacity)),
      remove,
    ],
    { clickToggles: false },
  );
  header.addEventListener("mousedown", (event) => startDrag(event, index, list, ink.uid));
  card.appendChild(header);
  if (expanded.has(ink.uid)) {
    const body = h("div", { class: "layer-body" });
    body.appendChild(row(t("Name"), textField(ink.name, (value) => change(() => (ink.name = value || t("Ink {n}", { n: index + 1 }))))));
    body.appendChild(colorEditor(ink, library.inks, "custom", () => ink.name));
    body.appendChild(
      slider(
        t("Overprint strength"),
        ink.opacity,
        { min: 0, max: 1, step: 0.01, format: (v) => pct(v), info: INFO.opacity },
        (v) => (ink.opacity = v),
      ),
    );
    body.appendChild(
      slider("Bias (ΔE)", ink.bias, { min: -10, max: 20, step: 0.5, format: (v) => fmt(v, 1), info: INFO.inkBias }, (v) => (ink.bias = v)),
    );
    card.appendChild(body);
  }
  list.appendChild(card);
}

function buildColorLayers(wrap) {
  wrap.appendChild(
    hint(t("Printed top to bottom. Drag a row to change the print order (blue line = insertion point), click to expand its settings.")),
  );
  const list = h("div", { class: "layer-list" });
  buildPaperCard(list);
  state.inks.forEach((ink, index) => buildInkCard(list, ink, index));
  wrap.appendChild(list);
  if (state.inks.length < MAX_INKS) {
    wrap.appendChild(
      button(t("+ Ink"), () =>
        change(() => {
          const used = new Set(state.inks.map((ink) => ink.libraryId));
          const next = library.inks.find((e) => !used.has(e.id)) || library.inks[0];
          const ink = core.newInk(library, state.inks.length, next && next.id);
          state.inks.push(ink);
          expanded.add(ink.uid);
        }),
      ),
    );
  }
}

function labText(lab) {
  return lab.map((v) => fmt(v, 1)).join(" / ");
}

function mixLabel(mask) {
  return state.inks.filter((_, i) => mask[i]).map((ink) => ink.name).join(" + ");
}

/** Rechenweg der automatischen Mischfarbe in Druckreihenfolge. */
function mixFormula(mask) {
  const steps = state.settings.ignorePaper ? [] : [t("Paper")];
  state.inks.forEach((ink, i) => {
    if (!mask[i]) return;
    steps.push(steps.length ? `${ink.name} ${pct(ink.opacity)}` : t("{name} (base)", { name: ink.name }));
  });
  return t("{steps}. Each step: below × (1 − strength) + ink × strength.", { steps: steps.join(" → ") });
}

function buildOverprints(wrap) {
  const model = getModel();
  const auto = model.automaticPalette;
  const states = mixedStates(auto);
  if (!states.length) {
    wrap.appendChild(hint(t("Needs at least two inks.")));
    return;
  }
  wrap.appendChild(
    hint(t("Calculated automatically from overprint strength and order, or set as a Lab measurement / library color.")),
  );
  let level = 0;
  for (const stateIndex of states) {
    const mask = auto.masks[stateIndex];
    const plates = mask.reduce((a, b) => a + b, 0);
    if (plates !== level) {
      level = plates;
      wrap.appendChild(h("div", { class: "level-title" }, t("Level {level} · {n} inks", { level: plates + 1, n: plates })));
    }
    const key = core.overprintKey(state.inks, mask);
    const op = state.overprints[key] || { mode: "auto", libraryId: "", lab: null, bias: 0 };
    const ensure = () => {
      state.overprints[key] = op;
      if (!op.lab) op.lab = auto.lab[stateIndex].map((v) => Math.round(v * 100) / 100);
    };
    const names = ["0", ...mask.map((on, i) => (on ? String(i + 1) : null)).filter(Boolean)].join(" + ");
    const share = dlg.shares ? dlg.shares[stateIndex] : null;
    const card = h("div", { class: "card" });
    card.appendChild(
      h(
        "div",
        { class: "row" },
        h("b", { class: "grow" }, `${names}  ·  ${mixLabel(mask)}`),
      ),
    );
    if (share !== null) card.appendChild(hint(t("Share of image area: {share}", { share: pct(share, 1) })));
    card.appendChild(
      h(
        "div",
        { class: "row" },
        swatch(auto.rgb[stateIndex], t("calculated automatically")),
        h("span", { class: "small muted", style: "width: 150px" }, `auto: Lab ${labText(auto.lab[stateIndex])}`),
        swatch(model.palette.rgb[stateIndex], t("used")),
        h("span", { class: "small muted" }, op.mode === "auto" ? t("used") : t("specified")),
      ),
    );
    card.appendChild(hint(t("Calculation: {formula}", { formula: mixFormula(mask) })));
    card.appendChild(
      h(
        "div",
        { class: "row" },
        h("span", { class: "label" }, t("Source")),
        select(
          [
            ["auto", t("Automatic")],
            ["library", t("Library")],
            ["lab", t("Lab measurement")],
          ],
          op.mode,
          (value) =>
            change(() => {
              ensure();
              op.mode = value;
              if (value === "library" && !op.libraryId && library.inks[0]) op.libraryId = library.inks[0].id;
            }),
        ),
        button(t("Color picker …"), () => {
          ensure();
          chooseColor(op, model.palette.rgb[stateIndex], t("Overprint {names}", { names }));
        }),
      ),
    );
    if (op.mode === "library") {
      card.appendChild(
        row(
          t("Color"),
          select(library.inks.map((e) => [e.id, e.name]), op.libraryId, (value) =>
            change(() => {
              ensure();
              op.libraryId = value;
            }),
          ),
        ),
      );
    }
    if (op.mode === "lab") {
      ensure();
      card.appendChild(
        row(
          "L* a* b*",
          ...labFields(op.lab),
        ),
      );
    }
    card.appendChild(
      slider("Bias (ΔE)", op.bias || 0, { min: -20, max: 20, step: 0.5, format: (v) => fmt(v, 1), info: INFO.mixBias }, (v) => {
        ensure();
        op.bias = v;
      }),
    );
    wrap.appendChild(card);
  }
}

function buildHalftone(wrap) {
  const s = state.settings;
  wrap.appendChild(
    row(
      { text: t("Mode"), info: INFO.mode },
      select(
        [
          ["solid", t("Solid")],
          ["halftone", t("AM halftone")],
        ],
        s.mode,
        (value) => change(() => (s.mode = value)),
      ),
    ),
  );
  wrap.appendChild(
    hint(
      s.mode === "halftone"
        ? t("AM halftone: gradients and mixed tones are created by halftone dots.")
        : t("Solid: every area gets exactly one overprint state. The halftone settings below only apply in AM halftone mode."),
    ),
  );
  wrap.appendChild(
    row(
      t("Screen ruling lpi"),
      numberField(s.lpi, (v) => change(() => (s.lpi = v)), { min: 5, max: 150 }),
      select(Object.entries(shapeLabels()), s.shape, (value) => change(() => (s.shape = value))),
    ),
  );
  const resolution = (dlg.fit || thumbSource || {}).resolution;
  if (resolution) {
    const cell = resolution / s.lpi;
    wrap.appendChild(
      h(
        "div",
        { class: cell < 8 ? "small error" : "hint" },
        t("Document {ppi} ppi → halftone cell {cell} px", { ppi: fmt(resolution, 0), cell: fmt(cell, 1) }) +
          (cell < 8 ? ` ${t("(too small: increase resolution or lower lpi)")}` : ""),
      ),
    );
  }
  wrap.appendChild(
    slider(t("Gradient softness"), s.softness, { min: 0.5, max: 15, step: 0.5, format: (v) => fmt(v, 1), info: INFO.softness }, (v) => (s.softness = v)),
  );
  wrap.appendChild(
    slider(
      t("Tone optimization"),
      s.refine,
      { min: 0, max: 1, step: 0.05, format: (v) => pct(v), info: INFO.refine },
      (v) => (s.refine = v),
    ),
  );
  wrap.appendChild(
    slider(t("Dot gain γ"), s.gamma, { min: 0.5, max: 2, step: 0.05, format: (v) => fmt(v, 2), info: INFO.gamma }, (v) => (s.gamma = v)),
  );
  wrap.appendChild(
    row(
      "Min / Max %",
      numberField(s.minDot, (v) => change(() => (s.minDot = v)), { min: 0, max: 49 }),
      numberField(s.maxDot, (v) => change(() => (s.maxDot = v)), { min: 51, max: 100 }),
    ),
  );
  wrap.appendChild(
    row(
      { text: t("Output"), info: INFO.output },
      select(
        [
          ["dots", t("Halftone dots (binary)")],
          ["coverage", t("Grayscale (RIP screens)")],
        ],
        s.halftoneOutput,
        (value) => change(() => (s.halftoneOutput = value)),
      ),
    ),
  );
  wrap.appendChild(
    row(
      t("Fit preview"),
      select(
        [
          ["blend", t("Blended look")],
          ["dots", t("Halftone dots")],
        ],
        s.previewView,
        (value) => change(() => (s.previewView = value)),
      ),
    ),
  );
  wrap.appendChild(hint(t("Zoomed views (100% and more) always show the real halftone dots.")));
  wrap.appendChild(row({ text: t("Screen angles"), info: INFO.angle }));
  state.inks.forEach((ink, i) => {
    wrap.appendChild(
      row(
        `${i + 1} · ${ink.name}`,
        numberField(ink.angle, (v) => change(() => (ink.angle = v)), { min: -360, max: 360 }),
        h("span", { class: "muted" }, "°"),
      ),
    );
  });
  wrap.appendChild(hint(t("Different angles avoid moiré; check on the actual mesh.")));
}

function buildCleanup(wrap) {
  const s = state.settings;
  wrap.appendChild(
    row(
      { text: t("Smoothing"), info: INFO.smoothing },
      select(
        [
          [1, t("None")],
          [3, t("{n} × {n} px", { n: 3 })],
          [5, t("{n} × {n} px", { n: 5 })],
          [7, t("{n} × {n} px", { n: 7 })],
        ],
        s.smoothSize,
        (value) => change(() => (s.smoothSize = Number(value))),
      ),
    ),
  );
  if (s.mode !== "halftone") {
    wrap.appendChild(
      row({ text: "Trapping mm", info: INFO.trapping }, numberField(s.trapMm, (v) => change(() => (s.trapMm = v)), { min: 0, max: 3 })),
    );
  }
}

function buildOptions(wrap) {
  const s = state.settings;
  wrap.appendChild(
    row(
      t("Language"),
      select([["auto", t("Automatic (Photoshop language)")], ...i18n.LANGUAGES], s.language, (value) =>
        change(() => {
          s.language = value;
          i18n.setLocale(value);
          library = core.makeLibrary(state.userLibrary);
          libraryVersion++;
          applyStaticTexts();
        }),
      ),
    ),
  );
  wrap.appendChild(checkbox(t("Don't include paper in overprint colors"), s.ignorePaper, (v) => (s.ignorePaper = v), INFO.ignorePaper));
  wrap.appendChild(
    checkbox(t("Ignore overprint strength for color simulation"), s.preserveSolid, (v) => (s.preserveSolid = v), INFO.preserveSolid),
  );
  wrap.appendChild(checkbox(t("Export films mirrored"), s.filmMirror, (v) => (s.filmMirror = v)));
  wrap.appendChild(
    checkbox(t("Update panel preview when the document changes"), s.autoRefresh, (v) => (s.autoRefresh = v)),
  );
  wrap.appendChild(
    row(
      t("Preview resolution"),
      select(
        [
          [800, "800 px"],
          [1200, "1200 px"],
          [1600, "1600 px"],
        ],
        s.previewSize,
        (value) => {
          change(() => (s.previewSize = Number(value)));
          loadPreviewSources();
        },
      ),
    ),
  );
  wrap.appendChild(hint(t("Resolution of the “Fit” view.")));
}

function buildLibrary(wrap) {
  const own = state.userLibrary.length;
  wrap.appendChild(hint(t("{total} colors, {own} of them your own.", { total: library.entries.length, own })));
  wrap.appendChild(
    hint(
      t("Import reference colors (e.g. RAL, HKS) as JSON with Lab values:") +
        ' {"colors": [{"id": "ral-3020", "name": "RAL 3020", "lab": [L, a, b]}]}. ' +
        t("Or open “Color picker …” on a color and choose from “Color Libraries” there."),
    ),
  );
  wrap.appendChild(
    h(
      "div",
      { class: "row wrap" },
      button(t("Import JSON"), importLibrary),
      own
        ? button(t("Remove own colors"), () =>
            change(() => {
              state.userLibrary = [];
              library = core.makeLibrary([]);
              libraryVersion++;
            }),
          )
        : null,
    ),
  );
}

async function importLibrary() {
  try {
    const text = await ps.pickJsonFile();
    if (!text) return;
    const entries = core.parseLibrary(JSON.parse(text));
    change(() => {
      const byId = new Map(state.userLibrary.map((e) => [e.id, e]));
      for (const entry of entries) {
        byId.set(entry.id, { id: entry.id, name: entry.name, system: entry.system, lab: entry.lab, cmyk: entry.cmyk });
      }
      state.userLibrary = Array.from(byId.values());
      library = core.makeLibrary(state.userLibrary);
      libraryVersion++;
    });
    setStatus(t("{n} colors imported.", { n: entries.length }));
  } catch (error) {
    setStatus(t("Import failed: {error}", { error: errorText(error) }), true);
  }
}

// ---------- Aufbau ----------

function stateLabel(palette, index) {
  return ["0", ...palette.masks[index].map((on, i) => (on ? String(i + 1) : null)).filter(Boolean)].join(" + ");
}

function renderStates() {
  const panelEl = $("states");
  clear(panelEl);
  try {
    const palette = getModel().palette;
    palette.rgb.forEach((rgb, i) => panelEl.appendChild(swatch(rgb, palette.names[i])));
    if (!dlg.active) return;
    const el = $("dlg-states");
    clear(el);
    let previous = null;
    palette.rgb.forEach((rgb, i) => {
      const plates = palette.masks[i].reduce((a, b) => a + b, 0);
      if (previous !== null && plates !== previous) el.appendChild(h("div", { class: "level-sep" }));
      previous = plates;
      const share = dlg.shares ? dlg.shares[i] : null;
      const chip = h(
        "div",
        { class: "chip", title: `${palette.names[i]}${share !== null ? ` · ${t("{share} of the area", { share: pct(share, 1) })}` : ""}` },
        h("div", { class: "chip-label" }, stateLabel(palette, i)),
        h("div", { class: "chip-swatch", style: `background-color: ${rgbToHex(rgb)}` }),
        h("div", { class: "chip-share" }, share !== null ? pct(share, 1) : " "),
      );
      if (plates >= 2) {
        chip.addEventListener("click", () => {
          dlg.tab = "mix";
          renderDialog();
        });
      }
      el.appendChild(chip);
    });
    el.appendChild(h("div", { class: "chip" }, h("span", { class: "info", title: INFO.shares }, "ⓘ")));
  } catch (error) {
    setStatus(errorText(error), true);
  }
}

function fillSelect(el, options, current, onPick) {
  clear(el);
  el.appendChild(select(options, current, onPick));
}

function tabs() {
  return [
    ["colors", t("Colors")],
    ["mix", t("Overprints")],
    ["raster", t("Halftone")],
    ["options", t("Options")],
  ];
}

function shapeLabels() {
  return { circle: t("Circle"), ellipse: t("Ellipse"), cross: t("Cross") };
}

function heading(text) {
  return h("div", { class: "section-title" }, text);
}

function renderTabs() {
  const bar = $("dlg-tabs");
  clear(bar);
  for (const [id, label] of tabs()) {
    const tab = h("sp-action-button", { size: "s", quiet: id !== dlg.tab, selected: id === dlg.tab }, label);
    tab.addEventListener("click", () => {
      dlg.tab = id;
      $("dlg-settings").scrollTop = 0;
      renderDialog();
    });
    bar.appendChild(tab);
  }
}

function renderDialog() {
  const el = $("dlg-settings");
  const scroll = el.scrollTop;
  clear(el);
  renderTabs();
  if (dlg.tab === "colors") {
    el.appendChild(heading(t("Paper and inks ({n})", { n: state.inks.length })));
    buildColorLayers(el);
  } else if (dlg.tab === "mix") {
    el.appendChild(heading(t("Overprint and mixed colors")));
    buildOverprints(el);
  } else if (dlg.tab === "raster") {
    el.appendChild(heading(t("Halftone screening")));
    buildHalftone(el);
    const cleanup = h("div", { class: "section" }, heading(t("Smoothing and trapping")));
    buildCleanup(cleanup);
    el.appendChild(cleanup);
  } else {
    el.appendChild(heading(t("Options")));
    buildOptions(el);
    const lib = h("div", { class: "section" }, heading(t("Color library")));
    buildLibrary(lib);
    el.appendChild(lib);
  }
  el.scrollTop = scroll;

  if (dlg.view !== "sim" && Number(dlg.view) >= state.inks.length) dlg.view = "sim";
  fillSelect(
    $("dlg-view"),
    [["sim", "Simulation"], ...state.inks.map((ink, i) => [String(i), `Film ${i + 1} · ${ink.name}`])],
    dlg.view,
    (value) => {
      dlg.view = value;
      schedulePreview(0);
    },
  );
  fillSelect(
    $("dlg-zoom"),
    [
      ["fit", t("Fit")],
      ["1", "100 %"],
      ["2", "200 %"],
      ["4", "400 %"],
    ],
    dlg.zoom,
    (value) => {
      dlg.zoom = value;
      schedulePreview(0);
    },
  );
  renderStates();
}

function renderPanel() {
  const composite = state.settings.sourceMode === "composite";
  const modeRow = $("source-mode");
  clear(modeRow);
  modeRow.appendChild(
    row(
      { text: t("Source"), info: INFO.sourceMode },
      select(
        [
          ["composite", t("All visible layers (without separation)")],
          ["layer", t("Selected layer")],
        ],
        state.settings.sourceMode,
        (value) => {
          state.settings.sourceMode = value;
          saveState();
          source = null;
          thumbSource = null;
          pickSource();
        },
      ),
    ),
  );
  // Gesamtbild folgt dem aktiven Dokument von selbst; der Button ist nur für
  // die Einzelebene nötig, ↻ nur ohne automatische Aktualisierung.
  $("pick-source").textContent = t("Active layer");
  $("pick-source").style.display = composite ? "none" : "";
  $("refresh").style.display = state.settings.autoRefresh ? "none" : "";
  if (!source) {
    $("source").textContent = composite
      ? t("No document open.")
      : t("No source: select an image layer and click “Active layer”.");
  } else if (source.kind === "composite") {
    $("source").textContent = t("Document: {doc}", { doc: source.docName });
  } else {
    $("source").textContent = t("Source: {name}", { name: source.layerName });
  }
  const list = $("inks-summary");
  clear(list);
  let model = null;
  try {
    model = getModel();
  } catch (error) {
    setStatus(errorText(error), true);
  }
  if (model) {
    list.appendChild(
      h("div", { class: "row" }, swatch(model.paper.rgb), h("span", { class: "grow" }, `0 · ${t("Paper")}`), h("span", { class: "muted" }, model.paper.label)),
    );
  }
  state.inks.forEach((ink, i) => {
    list.appendChild(
      h(
        "div",
        { class: "row" },
        model ? swatch(model.inks[i].rgb) : null,
        h("span", { class: "grow" }, `${i + 1} · ${ink.name}`),
        h("span", { class: "muted" }, pct(ink.opacity)),
      ),
    );
  });
  const s = state.settings;
  list.appendChild(
    hint(
      s.mode === "halftone"
        ? `${t("AM halftone")} ${fmt(s.lpi, 0)} lpi, ${shapeLabels()[s.shape]}`
        : `${t("Solid")}${s.trapMm > 0 ? `, Trapping ${fmt(s.trapMm, 2)} mm` : ""}`,
    ),
  );
  renderStates();
}

function render() {
  renderPanel();
  if (dlg.active) renderDialog();
}

// ---------- Vorschau ----------

/**
 * Vorschau neu rechnen. draft: zuerst eine Schnellvorschau (halbe Größe, grobe
 * Farbtabelle), damit Regler sofort reagieren; kurz nach der letzten Änderung
 * folgt die genaue Vorschau.
 */
const EXACT_AFTER_MS = 500;

function schedulePreview(delay = 120, { draft = false } = {}) {
  clearTimeout(timers.preview);
  clearTimeout(timers.exact);
  const useDraft = draft && dlg.active;
  timers.preview = setTimeout(() => runPreview(useDraft), delay);
  if (useDraft) timers.exact = setTimeout(() => runPreview(false), delay + EXACT_AFTER_MS);
}

let previewRunning = false;
let previewAgain = null; // null = nichts offen, sonst: nächster Lauf als Schnellvorschau?

async function runPreview(draft = false) {
  if (previewRunning) {
    previewAgain = previewAgain === null ? draft : previewAgain && draft;
    return;
  }
  previewRunning = true;
  try {
    if (!draft) await runThumbPreview();
    if (dlg.active && settingsVisible()) await runDialogPreview(draft);
  } catch (error) {
    setStatus(t("Preview: {error}", { error: errorText(error) }), true);
  } finally {
    previewRunning = false;
    if (previewAgain !== null) {
      const again = previewAgain;
      previewAgain = null;
      clearTimeout(timers.preview);
      timers.preview = setTimeout(() => runPreview(again), 0);
    }
  }
}

function previewJob(src, { scale, dots, draft = false }) {
  const s = state.settings;
  return {
    ...getModel(),
    settings: s,
    dpi: src.resolution * scale,
    scale,
    draft,
    halftoneView: s.mode === "halftone" && !dots ? "blend" : "dots",
  };
}

async function runThumbPreview() {
  if (!thumbSource) return;
  const s = state.settings;
  const result = separate(
    thumbSource,
    previewJob(thumbSource, { scale: thumbSource.scale, dots: s.previewView === "dots" }),
  );
  const url = await ps.toDataUrl(result.simulation, thumbSource.width, thumbSource.height);
  const container = $("thumb");
  let img = container.querySelector("img");
  if (!img) {
    img = document.createElement("img");
    container.appendChild(img);
  }
  img.src = url;
}

function layoutDialog() {
  const pane = $("dlg-pane").getBoundingClientRect();
  if (pane.width > 150 && pane.height > 150) {
    return { paneWidth: Math.floor(pane.width) - 4, paneHeight: Math.floor(pane.height) - 4 };
  }
  // Ausweichweg, falls das Panel keine Flex-Höhen liefert: feste Maße.
  const rect = $("dlg-root").getBoundingClientRect();
  const width = rect.width > 300 ? rect.width : dlg.size.width;
  const height = rect.height > 300 ? rect.height : dlg.size.height;
  const root = $("dlg-root");
  root.style.width = `${width}px`;
  root.style.height = `${height}px`;
  $("dlg-settings").style.height = `${Math.max(200, height - 110)}px`;
  const paneWidth = Math.max(200, width - SIDE_WIDTH - 32);
  const paneHeight = Math.max(200, height - 150);
  $("dlg-pane").style.height = `${paneHeight}px`;
  return { paneWidth, paneHeight };
}

/** Einstellungs-Panel sichtbar? (verborgene Panels haben keine Fläche) */
function settingsVisible() {
  const rect = $("dlg-root").getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

/** Größe der Quelle in voller Auflösung (aus den Grenzen der Vorschauquelle). */
function fullSize() {
  const b = dlg.fit.bounds;
  return { width: Math.round(b.right - b.left), height: Math.round(b.bottom - b.top) };
}

/**
 * Ausschnitt in voller Auflösung für den Zoom, direkt aus Photoshop gelesen
 * (nur der sichtbare Bereich plus Rand). Bleibt gespeichert, bis sich Quelle
 * oder Ausschnitt ändern.
 */
async function readCrop(x0, y0, width, height, pad) {
  const b = dlg.fit.bounds;
  const full = fullSize();
  const left = Math.max(0, x0 - pad);
  const top = Math.max(0, y0 - pad);
  const right = Math.min(full.width, x0 + width + pad);
  const bottom = Math.min(full.height, y0 + height + pad);
  const key = [dlg.version, left, top, right, bottom].join("|");
  if (!dlg.crop || dlg.crop.key !== key) {
    const composite = source.kind === "composite";
    if (composite) ignoreEventsUntil = Date.now() + 5000;
    const src = await ps.readSource(source, 0, {
      left: b.left + left,
      top: b.top + top,
      right: b.left + right,
      bottom: b.top + bottom,
    });
    if (composite) ignoreEventsUntil = Date.now() + 1000;
    dlg.crop = { key, src };
  }
  const src = dlg.crop.src;
  const offsetX = src.left - Math.round(b.left);
  const offsetY = src.top - Math.round(b.top);
  return { ...src, inner: { x: x0 - offsetX, y: y0 - offsetY, width, height } };
}

async function runDialogPreview(draft = false) {
  const fit = draft ? dlg.fitHalf : dlg.fit;
  if (!fit) return;
  const started = Date.now();
  const { paneWidth, paneHeight } = layoutDialog();
  const s = state.settings;
  const film = dlg.view === "sim" ? null : Number(dlg.view);
  const img = $("dlg-img");
  let rgb;
  let width;
  let height;
  let displayWidth;
  let displayHeight;

  if (dlg.zoom === "fit") {
    const result = separate(fit, previewJob(fit, { scale: fit.scale, dots: s.previewView === "dots", draft }));
    const binary = !(s.mode === "halftone" && s.previewView !== "dots");
    dlg.shares = stateShares(result.masks, fit.width * fit.height, getModel().palette, binary);
    rgb = film === null ? result.simulation : maskToRgb(result.masks[film]);
    width = fit.width;
    height = fit.height;
    const k = Math.min(paneWidth / width, paneHeight / height);
    displayWidth = Math.round(width * k);
    displayHeight = Math.round(height * k);
    dlg.display = { mode: "fit" };
  } else {
    const zoom = Number(dlg.zoom);
    const full = fullSize();
    const regionWidth = Math.min(full.width, Math.floor(paneWidth / zoom));
    const regionHeight = Math.min(full.height, Math.floor(paneHeight / zoom));
    const center = dlg.center || { x: full.width / 2, y: full.height / 2 };
    const x0 = Math.round(Math.min(full.width - regionWidth, Math.max(0, center.x - regionWidth / 2)));
    const y0 = Math.round(Math.min(full.height - regionHeight, Math.max(0, center.y - regionHeight / 2)));
    const trapPx = (s.trapMm / 25.4) * dlg.fit.resolution;
    const pad = Math.ceil(Math.max(16, s.smoothSize * 2, trapPx * 1.5 + 4));
    const crop = await readCrop(x0, y0, regionWidth, regionHeight, pad);
    const dots = s.mode !== "halftone" || s.halftoneOutput === "dots";
    const result = separate(crop, previewJob(crop, { scale: 1, dots, draft }));
    const raw = film === null ? result.simulation : maskToRgb(result.masks[film]);
    const zoomed = cutAndZoom(raw, crop.width, crop.inner, zoom);
    rgb = zoomed.rgb;
    width = displayWidth = zoomed.width;
    height = displayHeight = zoomed.height;
    dlg.display = { mode: "zoom", x0, y0, regionWidth, regionHeight };
  }

  img.src = await ps.toDataUrl(rgb, width, height);
  img.style.width = `${displayWidth}px`;
  img.style.height = `${displayHeight}px`;
  renderStates();
  setPreviewStatus(
    [
      dlg.zoom === "fit" ? t("Fit") : i18n.percent(Number(dlg.zoom) * 100),
      draft ? t("Quick preview") : `${Date.now() - started} ms`,
      dlg.zoom === "fit" ? t("Click the image to zoom to 100%") : t("Click to move the view"),
    ].join(" · "),
  );
}

function onPreviewClick(event) {
  const { fit, display } = dlg;
  if (!fit || !display) return;
  const full = fullSize();
  const rect = $("dlg-img").getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const rx = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
  const ry = Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height));
  if (display.mode === "fit") {
    dlg.center = { x: rx * full.width, y: ry * full.height };
    dlg.zoom = "1";
    renderDialog();
  } else {
    dlg.center = {
      x: display.x0 + rx * display.regionWidth,
      y: display.y0 + ry * display.regionHeight,
    };
  }
  schedulePreview(0);
}

// ---------- Quelle ----------

async function pickSource() {
  try {
    if (state.settings.sourceMode === "composite" && ps.activeDocumentId() === null) {
      // Kein Dokument offen: kein Fehler, das Panel zeigt es an.
      source = null;
      thumbSource = null;
      clear($("thumb"));
      dlg.fit = dlg.fitHalf = dlg.crop = null;
      $("dlg-img").src = "";
    } else {
      source = ps.currentSourceCandidate(state.settings.sourceMode);
      await reloadThumb();
    }
  } catch (error) {
    setStatus(errorText(error), true);
  }
  renderPanel();
}

/** Nach Änderungen im Dokument: dem aktiven Dokument folgen, Vorschau neu lesen. */
async function onDocumentChanged() {
  if (busy) return;
  if (state.settings.sourceMode === "composite") {
    const id = ps.activeDocumentId();
    if (!source || source.docId !== id) {
      await pickSource();
      return;
    }
  }
  if (state.settings.autoRefresh && source) await reloadThumb();
}

async function reloadThumb() {
  if (!source) return;
  try {
    // Aus- und Einblenden der Gruppe löst Ereignisse aus: nicht gleich erneut lesen.
    const composite = source.kind === "composite";
    if (composite) ignoreEventsUntil = Date.now() + 5000;
    thumbSource = await ps.readSource(source, THUMB_SIZE);
    if (composite) ignoreEventsUntil = Date.now() + 1000;
  } catch (error) {
    thumbSource = null;
    setStatus(errorText(error), true);
  }
  await loadPreviewSources();
}

/** Quelle für das Einstellungs-Panel neu lesen (Größe „Einpassen“). */
async function loadPreviewSources() {
  if (dlg.active && source) {
    try {
      const composite = source.kind === "composite";
      if (composite) ignoreEventsUntil = Date.now() + 5000;
      dlg.fit = await ps.readSource(source, state.settings.previewSize);
      dlg.fitHalf = halveSource(dlg.fit);
      if (composite) ignoreEventsUntil = Date.now() + 1000;
    } catch (error) {
      dlg.fit = dlg.fitHalf = null;
      setStatus(errorText(error), true);
    }
    dlg.version++;
    dlg.crop = null;
    if (dlg.view !== "sim" && Number(dlg.view) >= state.inks.length) dlg.view = "sim";
  } else if (!source) {
    dlg.fit = dlg.fitHalf = dlg.crop = null;
  }
  schedulePreview(0);
}

// ---------- Aktionen ----------

/** „Separationseinstellungen …“: das Einstellungs-Panel zeigen. */
async function openDialog() {
  if (!source) await pickSource();
  try {
    const { pluginManager } = require("uxp");
    const self = Array.from(pluginManager.plugins).find((p) => p.id === PLUGIN_ID);
    if (self && typeof self.showPanel === "function") {
      await self.showPanel(SETTINGS_PANEL);
      return;
    }
  } catch (error) {
    // Ausweichweg unten; Grund für die Fehlersuche in der UXP-Konsole.
    console.error("showPanel:", error);
  }
  setStatus(t("Open the settings via Plugins → Screenprint Separator → Separation settings."));
}

/** Das Einstellungs-Panel wurde angelegt oder wieder gezeigt. */
async function activateSettings() {
  if (!dlg.active) {
    dlg.active = true;
    let lastSize = "";
    timers.layout = setInterval(() => {
      const rect = $("dlg-pane").getBoundingClientRect();
      const size = `${Math.round(rect.width)}x${Math.round(rect.height)}`;
      if (size !== lastSize) {
        lastSize = size;
        schedulePreview(50);
      }
    }, 500);
  }
  renderDialog();
  if (!source) await pickSource();
  else await loadPreviewSources();
}

/** Separation in voller Auflösung rechnen und Ebenen anlegen. */
async function createLayers(fullSource) {
  if (busy) return;
  if (!source) await pickSource();
  if (!source) return;
  busy = true;
  setStatus(t("Calculating separation at full resolution …"));
  const started = Date.now();
  try {
    const src = fullSource || (await ps.readSource(source, 0));
    const s = state.settings;
    const model = getModel();
    const result = separate(src, {
      ...model,
      settings: s,
      dpi: src.resolution,
      scale: 1,
      halftoneView: s.mode === "halftone" ? s.halftoneOutput : "dots",
    });
    setStatus(t("Creating layers …"));
    await ps.modal(t("Screen print separation"), (context) =>
      ps.createLayers(context, {
        source,
        src,
        result,
        model,
        inkNames: state.inks.map((ink) => ink.name),
        opacities: state.inks.map((ink) => ink.opacity),
      }),
    );
    setStatus(
      t("Layers created ({w}×{h} px, {s} s).", { w: src.width, h: src.height, s: fmt((Date.now() - started) / 1000, 1) }) +
        (model.exactStack ? "" : ` ${t("The simulation layer is visible (measured overprint colors or special options).")}`),
    );
  } catch (error) {
    setStatus(t("Error: {error}", { error: errorText(error) }), true);
  } finally {
    busy = false;
    ignoreEventsUntil = Date.now() + 2000;
  }
}

async function exportFilms() {
  if (busy) return;
  busy = true;
  try {
    setStatus(t("Exporting films …"));
    const result = await ps.exportFilms({ mirror: state.settings.filmMirror });
    if (result) setStatus(t("{n} films saved to {folder}: {files}", { n: result.files.length, folder: result.folder, files: result.files.join(", ") }));
    else setStatus(t("Export cancelled."));
  } catch (error) {
    setStatus(t("Export failed: {error}", { error: errorText(error) }), true);
  } finally {
    busy = false;
  }
}

// ---------- Start ----------

/** Texte, die fest in index.html stehen, in der aktuellen Sprache setzen. */
function applyStaticTexts() {
  $("refresh").setAttribute("title", t("Reload"));
  $("open-dialog").textContent = t("Separation settings …");
  $("create").textContent = t("Update layers");
  $("export").textContent = t("Export films");
  $("panel-hint").textContent = t(
    "“Separation settings …” opens a separate panel with preview and all settings; Photoshop stays usable meanwhile. “Update layers” recalculates the group with the current settings.",
  );
  $("lbl-view").textContent = t("View");
  $("lbl-zoom").textContent = t("Zoom");
  $("dlg-ok").textContent = t("Create layers");
}

applyStaticTexts();

$("pick-source").addEventListener("click", pickSource);
$("refresh").addEventListener("click", reloadThumb);
$("open-dialog").addEventListener("click", openDialog);
$("create").addEventListener("click", () => createLayers(null));
$("export").addEventListener("click", exportFilms);
$("dlg-ok").addEventListener("click", () => createLayers(null));
$("dlg-img").addEventListener("click", onPreviewClick);

ps.onDocumentChange(() => {
  if (busy || Date.now() < ignoreEventsUntil) return;
  clearTimeout(timers.refresh);
  timers.refresh = setTimeout(onDocumentChanged, 800);
});

renderPanel();
pickSource();

// Zwei Panels: das kleine Panel und das Einstellungs-Panel mit Vorschau.
// Photoshop übergibt je nach Version den Knoten direkt oder als event.node.
function attach(id, arg) {
  const node = arg && arg.node ? arg.node : arg;
  const el = $(id);
  if (node && typeof node.appendChild === "function" && el.parentNode !== node) node.appendChild(el);
  if (node) el.style.display = ""; // erst im eigenen Panel sichtbar
}

try {
  require("uxp").entrypoints.setup({
    panels: {
      [MAIN_PANEL]: {
        create(arg) {
          attach("panel", arg);
        },
        show(arg) {
          attach("panel", arg);
        },
      },
      [SETTINGS_PANEL]: {
        create(arg) {
          attach("dlg-root", arg);
        },
        show(arg) {
          attach("dlg-root", arg);
          activateSettings();
        },
      },
    },
  });
} catch (error) {
  // Ohne entrypoints (ältere Hosts) bleibt alles im ersten Panel.
}
