// Writes src/bayit/engine/appIconBase64.js from assets/icon.png, so a mini app's
// home screen icon can be the app's own icon with no file access.
// Run again after changing the app icon: node scripts/make-app-icon-module.js
const fs = require("fs");
const path = require("path");
const root = path.join(__dirname, "..");
const b64 = fs.readFileSync(path.join(root, "assets/icon.png")).toString("base64");
fs.writeFileSync(
  path.join(root, "src/bayit/engine/appIconBase64.js"),
  `// Made by scripts/make-app-icon-module.js from assets/icon.png. Do not edit.\nexport const APP_ICON_BASE64 = "${b64}";\n`,
);
