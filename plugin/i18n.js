"use strict";

// Translations. Source texts are English and serve as keys; each file in
// locales/ maps them to one language. Missing entries fall back to English.
// Add a language: copy locales/de.js, translate the values, register it below.

const LOCALES = {
  de: require("./locales/de.js"),
};

const LANGUAGES = [
  ["en", "English"],
  ["de", "Deutsch"],
];

let current = "en";

function normalize(code) {
  const short = String(code || "").slice(0, 2).toLowerCase();
  return LOCALES[short] ? short : "en";
}

/** Photoshop UI language (uxp.host.uiLocale, e.g. "de_DE"), else English. */
function detectLocale() {
  try {
    const uxp = require("uxp");
    if (uxp && uxp.host && uxp.host.uiLocale) return normalize(uxp.host.uiLocale);
  } catch (error) {
    // Outside Photoshop (tests): fall through.
  }
  return "en";
}

/** "auto" follows Photoshop; otherwise a language code such as "de". */
function setLocale(choice) {
  current = !choice || choice === "auto" ? detectLocale() : normalize(choice);
  return current;
}

function getLocale() {
  return current;
}

/** Translate a source text; {name} placeholders are filled from params. */
function t(text, params) {
  const dict = LOCALES[current];
  let out = (dict && dict[text]) || text;
  if (params) out = out.replace(/\{(\w+)\}/g, (m, key) => (key in params ? String(params[key]) : m));
  return out;
}

/** A source text in every language, e.g. to recognize layer names. */
function allTranslations(text) {
  const out = new Set([text]);
  for (const dict of Object.values(LOCALES)) if (dict[text]) out.add(dict[text]);
  return Array.from(out);
}

function decimalSeparator() {
  return current === "de" ? "," : ".";
}

/** "50 %" in German, "50%" in English. */
function percent(value) {
  return current === "de" ? `${value} %` : `${value}%`;
}

module.exports = { t, setLocale, getLocale, detectLocale, allTranslations, decimalSeparator, percent, LANGUAGES, LOCALES };
