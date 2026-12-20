// Writes src/apps/salary/salaryIcon.js from src/apps/salary/assets/icon.png:
// the salary app's own icon (the ₪ one the app had before it became בית),
// bundled in the salary app. Used for its tile on the בית home screen and
// for its phone home screen icon.
// Run again after changing that picture: node scripts/make-salary-icon-module.js
const fs = require("fs");
const path = require("path");
const root = path.join(__dirname, "..");
const b64 = fs.readFileSync(path.join(root, "src/apps/salary/assets/icon.png")).toString("base64");
fs.writeFileSync(
  path.join(root, "src/apps/salary/salaryIcon.js"),
  `// Made by scripts/make-salary-icon-module.js from src/apps/salary/assets/icon.png. Do not edit.\nexport const SALARY_ICON_BASE64 = "${b64}";\nexport const SALARY_ICON_URI = \`data:image/png;base64,\${SALARY_ICON_BASE64}\`;\n`,
);
