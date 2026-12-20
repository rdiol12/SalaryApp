// Builds the example apps shown in "האפליקציות שלי" ← "דוגמאות" from
// docs/examples/<id>/ (App.jsx + other files) and docs/examples/examples.json,
// into src/bayit/engine/examples.generated.js, and zips each one to
// docs/examples/<id>.zip (to try "Open with SalaryPro"). Run after editing them:
//   node scripts/make-examples.js
const fs = require("fs");
const path = require("path");
const { zipSync, strToU8 } = require("fflate");

const dir = path.join(__dirname, "..", "docs", "examples");
const meta = JSON.parse(fs.readFileSync(path.join(dir, "examples.json"), "utf8"));
const out = meta.map((m) => {
  const files = fs
    .readdirSync(path.join(dir, m.id))
    .filter((f) => /\.(jsx|tsx|js|ts|py|lua)$/.test(f))
    .sort((a, b) => (a === "App.jsx" ? -1 : b === "App.jsx" ? 1 : a.localeCompare(b)))
    .map((f) => ({ name: f, text: fs.readFileSync(path.join(dir, m.id, f), "utf8") }));
  const zip = zipSync(Object.fromEntries(files.map((f) => [`${m.id}/${f.name}`, strToU8(f.text)])), { mtime: new Date(2026, 0, 1) });
  fs.writeFileSync(path.join(dir, `${m.id}.zip`), zip);
  return { ...m, files };
});
fs.writeFileSync(
  path.join(__dirname, "..", "src", "bayit", "engine", "examples.generated.js"),
  `// Made by scripts/make-examples.js from docs/examples. Do not edit.\nexport const EXAMPLE_APPS = ${JSON.stringify(out, null, 1)};\n`,
);
console.log(out.map((m) => `${m.id}: ${m.files.map((f) => f.name).join(", ")}`).join("\n"));
