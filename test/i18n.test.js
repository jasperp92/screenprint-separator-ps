"use strict";

// Every t("…") text in the plugin needs a translation in each locale, with the
// same {placeholders}, and no locale may keep entries the code no longer uses.

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const i18n = require("../plugin/i18n.js");
const defaultLibrary = require("../plugin/core/library-default.js");

const pluginDir = path.join(__dirname, "..", "plugin");

function sourceFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "locales" ? [] : sourceFiles(full);
    return entry.name.endsWith(".js") && entry.name !== "i18n.js" ? [full] : [];
  });
}

function usedKeys() {
  const keys = new Set(defaultLibrary.colors.map((c) => c.name));
  const pattern = /\bt\(\s*"((?:[^"\\]|\\.)*)"/g;
  for (const file of sourceFiles(pluginDir)) {
    const text = fs.readFileSync(file, "utf8");
    for (const match of text.matchAll(pattern)) keys.add(JSON.parse(`"${match[1]}"`));
  }
  return keys;
}

const placeholders = (s) => Array.from(s.matchAll(/\{(\w+)\}/g), (m) => m[1]).sort().join(",");

for (const [code, dict] of Object.entries(i18n.LOCALES)) {
  test(`Sprache ${code}: alle Texte übersetzt, Platzhalter gleich`, () => {
    const keys = usedKeys();
    assert.ok(keys.size > 100, `nur ${keys.size} Texte gefunden`);
    const missing = [...keys].filter((k) => !(k in dict));
    assert.deepStrictEqual(missing, [], "fehlende Übersetzungen");
    const unused = Object.keys(dict).filter((k) => !keys.has(k));
    assert.deepStrictEqual(unused, [], "ungenutzte Einträge");
    for (const key of keys) assert.strictEqual(placeholders(dict[key]), placeholders(key), key);
  });
}

test("t(): Platzhalter, Rückfall auf Englisch, Sprachwahl", () => {
  assert.strictEqual(i18n.setLocale("de_DE"), "de");
  assert.strictEqual(i18n.t("Ink {n}", { n: 2 }), "Farbe 2");
  assert.strictEqual(i18n.percent(50), "50 %");
  assert.strictEqual(i18n.t("not translated"), "not translated");
  assert.deepStrictEqual(i18n.allTranslations("Paper"), ["Paper", "Papier"]);
  assert.strictEqual(i18n.setLocale("fr"), "en");
  assert.strictEqual(i18n.t("Ink {n}", { n: 2 }), "Ink 2");
  assert.strictEqual(i18n.percent(50), "50%");
  assert.strictEqual(i18n.setLocale("auto"), "en"); // außerhalb von Photoshop
});
