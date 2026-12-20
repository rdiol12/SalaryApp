// Builds src/apps/salary/sandbox/screens.generated.js from the salary
// screens that run in the sandbox (src/apps/salary/sandbox/screens/*.jsx).
// Run after editing them:
//   node scripts/make-salary-screens.js
const fs = require("fs");
const path = require("path");

const dir = path.join(__dirname, "..", "src", "apps", "salary", "sandbox");
const files = fs.readdirSync(path.join(dir, "screens")).filter((f) => f.endsWith(".jsx")).sort();
const out = {};
for (const f of files) out[f.replace(/\.jsx$/, "").toLowerCase()] = fs.readFileSync(path.join(dir, "screens", f), "utf8");
fs.writeFileSync(
  path.join(dir, "screens.generated.js"),
  `// Made by scripts/make-salary-screens.js from src/apps/salary/sandbox/screens. Do not edit.\nexport const SALARY_SCREENS = ${JSON.stringify(out, null, 1)};\n`,
);
console.log(Object.keys(out).join(", "));
