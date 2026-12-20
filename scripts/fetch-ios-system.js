#!/usr/bin/env node
/**
 * Downloads the ios_system frameworks (the command engine behind a-Shell,
 * BSD-3 licensed) used by the terminal of the code editor on iPhone, checks
 * each file against a fixed SHA-256 and unpacks it into
 * modules/bayit-shell/ios/Frameworks. Runs from the module's podspec during
 * `pod install` (only when the folder is missing), or by hand:
 *   node scripts/fetch-ios-system.js
 * Only offline commands are fetched: no curl, ssh or other network tools.
 */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const https = require("https");
const { execFileSync } = require("child_process");

const VERSION = "v3.0.2";
const BASE = `https://github.com/holzschu/ios_system/releases/download/${VERSION}/`;
const FRAMEWORKS = {
  ios_system: "f8e1364037de546809065ecdf804277fa7b95faffc32604e91ecb4de44d6294e",
  awk: "73abc0d502eab50e6bbdd0e49b0cf592f3a85b3843c43de6d7f42c27cde9b953",
  files: "d0643e2244009fc5279f1f969c6da47ca197b4e7c9dac27dea09ba0a5f1567d7",
  shell: "876b709c1b76cbc1748d434fcbc2cea1aea2e281572e5fadc40244dd8a549757",
  tar: "6ffe4ed265060f971df229dd1d2bff90e7bc78c80c50dcc3a0a633face440bc4",
  text: "697bee697b509d0dc8acc156a7430f453c29878d8af273adfb8902643c70ea0f",
};

const OUT = path.join(__dirname, "..", "modules", "bayit-shell", "ios", "Frameworks");

function get(url, redirects = 5) {
  return new Promise((resolve, reject) => {
    https
      .get(url, { headers: { "User-Agent": "bayit-build" } }, (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && redirects > 0) {
          res.resume();
          resolve(get(new URL(res.headers.location, url).toString(), redirects - 1));
          return;
        }
        if (res.statusCode !== 200) {
          res.resume();
          reject(new Error(`${url}: HTTP ${res.statusCode}`));
          return;
        }
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => resolve(Buffer.concat(chunks)));
        res.on("error", reject);
      })
      .on("error", reject);
  });
}

async function main() {
  const tmp = fs.mkdtempSync(path.join(require("os").tmpdir(), "ios_system-"));
  const staging = path.join(tmp, "out");
  fs.mkdirSync(staging);
  for (const [name, sha] of Object.entries(FRAMEWORKS)) {
    const zip = path.join(tmp, `${name}.zip`);
    let bytes = null;
    for (let attempt = 1; attempt <= 4 && !bytes; attempt++) {
      try {
        bytes = await get(`${BASE}${name}.xcframework.zip`);
      } catch (e) {
        if (attempt === 4) throw e;
        await new Promise((r) => setTimeout(r, attempt * 2000));
      }
    }
    const got = crypto.createHash("sha256").update(bytes).digest("hex");
    if (got !== sha) throw new Error(`${name}.xcframework.zip: checksum ${got} does not match ${sha}`);
    fs.writeFileSync(zip, bytes);
    execFileSync("unzip", ["-q", "-o", zip, "-d", staging]);
    if (!fs.existsSync(path.join(staging, `${name}.xcframework`))) throw new Error(`${name}.xcframework missing in the zip`);
    console.log(`ios_system: ${name}.xcframework ok`);
  }
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.renameSync(staging, OUT);
  fs.rmSync(tmp, { recursive: true, force: true });
}

if (require.main === module) {
  main().catch((e) => {
    console.error(`ios_system: ${e.message}`);
    process.exit(1);
  });
}

module.exports = { FRAMEWORKS, VERSION };
