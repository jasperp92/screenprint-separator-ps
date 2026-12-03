"use strict";

// Packages the committed plugin folder as an installable .ccx (a zip with
// manifest.json at its root). Run: npm run package

const { execFileSync } = require("node:child_process");
const manifest = require("../plugin/manifest.json");

const out = `screenprint-separator-ps-${manifest.version}.ccx`;
execFileSync("git", ["archive", "--format=zip", "-o", out, "HEAD:plugin"], { stdio: "inherit" });
console.log(`${out} created from the last commit (uncommitted changes are not included).`);
