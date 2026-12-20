/**
 * Bundles Leaflet (node_modules/leaflet/dist) into
 * src/bayit/engine/react/leaflet.generated.js, for the <Map> that apps
 * inside בית can draw (engine/react/MapPart.js). Run: node scripts/build-leaflet.js
 */
const fs = require("fs");
const path = require("path");

const dist = path.join(__dirname, "..", "node_modules", "leaflet", "dist");
const js = fs.readFileSync(path.join(dist, "leaflet.js"), "utf8");
const css = fs.readFileSync(path.join(dist, "leaflet.css"), "utf8");
const license = fs.readFileSync(path.join(dist, "..", "LICENSE"), "utf8").trim();
const version = require("leaflet/package.json").version;

const out = `// Leaflet ${version} (https://leafletjs.com), bundled so a map in an app needs
// no code from the internet: only the map pictures come from there.
// Made by scripts/build-leaflet.js. Do not edit.
/*
${license}
*/
/* eslint-disable */
export const LEAFLET_JS = ${JSON.stringify(js)};
export const LEAFLET_CSS = ${JSON.stringify(css)};
`;
fs.writeFileSync(path.join(__dirname, "..", "src", "bayit", "engine", "react", "leaflet.generated.js"), out);
console.log(`leaflet ${version}: ${Math.round(out.length / 1024)} KB`);
