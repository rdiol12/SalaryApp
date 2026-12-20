#!/usr/bin/env node
/**
 * Native packages for apps in "האפליקציות שלי", compiled into the build.
 *
 * Reads native-packages.json ({ packages: { name: range } }) and the
 * NATIVE_PACKAGES env var (what was typed in the build's box, like
 * "react-native-maps@1.20, expo-sensors"), then:
 *   1. installs them (npm install --no-save), so autolinking compiles their
 *      Swift / Kotlin in the iOS and Android builds;
 *   2. adds their Expo config plugin (app.plugin.js) to app.json, which
 *      adds what they need (permissions, Info.plist keys);
 *   3. writes src/bayit/engine/native/nativePackages.generated.js, so the app can
 *      load them (Metro only bundles packages named in the code).
 *
 *   node scripts/native-packages.js            # install and write
 *   node scripts/native-packages.js --dry-run  # only print the list
 */
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const ROOT = path.join(__dirname, "..");
const NAME = /^(@[a-z0-9][\w.-]*\/)?[a-z0-9][\w.-]*$/;
const RANGE = /^[\w.^~<>=*| -]{1,60}$/;
// Already part of SalaryApp: never installed again (a second copy breaks the build).
const OWN = Object.keys(require(path.join(ROOT, "package.json")).dependencies || {});

function parseList(text) {
  const out = {};
  for (const part of String(text || "").split(/[\s,]+/).filter(Boolean)) {
    const at = part.indexOf("@", part.startsWith("@") ? 1 : 0);
    const name = (at > 0 ? part.slice(0, at) : part).toLowerCase();
    out[name] = at > 0 ? part.slice(at + 1) : "latest";
  }
  return out;
}

function wanted() {
  let file = {};
  try {
    file = JSON.parse(fs.readFileSync(path.join(ROOT, "native-packages.json"), "utf8")).packages || {};
  } catch (e) {}
  const all = { ...file, ...parseList(process.env.NATIVE_PACKAGES) };
  const ok = {};
  for (const [name, range] of Object.entries(all)) {
    if (!NAME.test(name) || !RANGE.test(String(range))) throw new Error(`Not a package: ${name}@${range}`);
    ok[name] = String(range).trim();
  }
  return ok;
}

function generated(list) {
  const rows = Object.entries(list).map(
    ([name, version]) => `  ${JSON.stringify(name)}: { version: ${JSON.stringify(version)}, load: () => require(${JSON.stringify(name)}) },`,
  );
  return [
    "// Made by scripts/native-packages.js during a build, from native-packages.json",
    '// and the build\'s "native_packages" box. Do not edit: the build rewrites it.',
    "// Each package loads only when an app first uses it.",
    `export const NATIVE_PACKAGES = {${rows.length ? `\n${rows.join("\n")}\n` : ""}};`,
    "",
  ].join("\n");
}

function main() {
  const list = wanted();
  const names = Object.keys(list);
  console.log(names.length ? `Native packages: ${names.map((n) => `${n}@${list[n]}`).join(", ")}` : "No native packages.");
  if (process.argv.includes("--dry-run")) return;
  const toInstall = names.filter((n) => !OWN.includes(n));
  // No version given: Expo picks the one that fits this SDK (react-native-maps,
  // expo-sensors...). A version given is used as it is.
  const auto = toInstall.filter((n) => list[n] === "latest");
  const exact = toInstall.filter((n) => list[n] !== "latest");
  if (auto.length) execFileSync("npx", ["expo", "install", ...auto, "--", "--no-audit", "--no-fund", "--legacy-peer-deps"], { cwd: ROOT, stdio: "inherit" });
  if (exact.length) {
    execFileSync("npm", ["install", "--no-save", "--no-audit", "--no-fund", "--legacy-peer-deps", ...exact.map((n) => `${n}@${list[n]}`)], {
      cwd: ROOT,
      stdio: "inherit",
    });
  }
  const versions = {};
  const appJsonPath = path.join(ROOT, "app.json");
  const appJson = JSON.parse(fs.readFileSync(appJsonPath, "utf8"));
  const plugins = appJson.expo.plugins || (appJson.expo.plugins = []);
  for (const n of names) {
    const dir = path.join(ROOT, "node_modules", n);
    versions[n] = JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8")).version;
    const has = plugins.some((p) => (Array.isArray(p) ? p[0] : p) === n);
    if (!has && fs.existsSync(path.join(dir, "app.plugin.js"))) {
      plugins.push(n);
      console.log(`  + config plugin ${n}`);
    }
  }
  fs.writeFileSync(appJsonPath, `${JSON.stringify(appJson, null, 2)}\n`);
  fs.writeFileSync(path.join(ROOT, "src/bayit/engine/native/nativePackages.generated.js"), generated(versions));
  console.log(`Wrote nativePackages.generated.js (${names.length} packages).`);
}

if (require.main === module) {
  try {
    main();
  } catch (e) {
    console.error(`::error::${e.message}`);
    process.exit(1);
  }
}
module.exports = { parseList, generated };
