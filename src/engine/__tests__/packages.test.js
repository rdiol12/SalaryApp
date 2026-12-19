/**
 * npm packages for apps: versions, .tgz files, keeping only what is used,
 * dependencies, native packages, package.json and patch files.
 */
import { gzipSync, strToU8 } from "fflate";
import {
  satisfies, pickVersion, parseSpec, untgz, trimPackage, installPackage, removePackage,
  manifestOf, parsePatches, applyPatch, installManifest, missingFrom, PackageError, NeedsBuildError, buildListText,
} from "../packages.js";

// A .tgz like npm's: every file under package/.
function tgz(files) {
  const blocks = [];
  const enc = (s) => strToU8(s);
  for (const [path, body] of Object.entries(files)) {
    const data = enc(body);
    const head = new Uint8Array(512);
    head.set(enc(`package/${path}`).slice(0, 100), 0);
    head.set(enc("0000644\0"), 100);
    head.set(enc(data.length.toString(8).padStart(11, "0") + "\0"), 124);
    head[156] = 48;
    head.set(enc("ustar\0"), 257);
    blocks.push(head, data, new Uint8Array((512 - (data.length % 512)) % 512));
  }
  blocks.push(new Uint8Array(1024));
  const all = new Uint8Array(blocks.reduce((n, b) => n + b.length, 0));
  let off = 0;
  for (const b of blocks) { all.set(b, off); off += b.length; }
  return gzipSync(all);
}

const REG = {
  "big-kit": {
    "1.0.0": { "package.json": JSON.stringify({ name: "big-kit", version: "1.0.0", main: "lib/index.js", dependencies: { "tiny-dep": "^2.0.0" } }),
      "lib/index.js": 'const d = require("tiny-dep/sub");\nmodule.exports = require("./used") + d;',
      "lib/used.js": "module.exports = 1;", "lib/unused.js": "module.exports = 2;", "README.md": "# hi", "lib/index.d.ts": "x" },
  },
  "tiny-dep": {
    "1.9.0": { "package.json": JSON.stringify({ name: "tiny-dep", version: "1.9.0", main: "i.js" }), "i.js": "", "sub.js": "" },
    "2.3.1": { "package.json": JSON.stringify({ name: "tiny-dep", version: "2.3.1", main: "i.js" }), "i.js": "module.exports = 'main';", "sub.js": "module.exports = 10;" },
  },
  "native-thing": {
    "1.0.0": { "package.json": JSON.stringify({ name: "native-thing", version: "1.0.0", main: "index.js" }), "index.js": "", "ios/Thing.swift": "" },
  },
};
const get = jest.fn(async (name, range) => {
  const versions = REG[name];
  if (!versions) throw new PackageError("no " + name);
  const version = pickVersion({ "dist-tags": {}, versions }, range);
  return { version, bytes: tgz(versions[version]) };
});

test("versions match ranges like npm's", () => {
  expect(satisfies("1.4.2", "^1.2.0")).toBe(true);
  expect(satisfies("2.0.0", "^1.2.0")).toBe(false);
  expect(satisfies("0.2.5", "^0.2.1")).toBe(true);
  expect(satisfies("0.3.0", "^0.2.1")).toBe(false);
  expect(satisfies("1.2.9", "~1.2.3")).toBe(true);
  expect(satisfies("1.3.0", "~1.2.3")).toBe(false);
  expect(satisfies("3.1.0", "1.x || >=3 <4")).toBe(true);
  expect(satisfies("2.0.0-beta.1", "^2.0.0")).toBe(false);
  expect(pickVersion({ "dist-tags": { latest: "2.3.1" }, versions: { "1.0.0": {}, "2.3.1": {}, "3.0.0-rc": {} } }, "latest")).toBe("2.3.1");
  expect(pickVersion({ "dist-tags": {}, versions: { "1.0.0": {}, "1.5.0": {}, "2.0.0": {} } }, "^1")).toBe("1.5.0");
  expect(parseSpec("@scope/Name@^2")).toEqual({ name: "@scope/name", range: "^2" });
  expect(parseSpec("dayjs-plugin")).toEqual({ name: "dayjs-plugin", range: "latest" });
  expect(() => parseSpec("../etc")).toThrow(PackageError);
});

test("a package and its dependency come in, with only the files that are used", async () => {
  const r = await installPackage("big-kit", {}, get);
  expect(r.added).toEqual(["big-kit", "tiny-dep"]);
  expect(Object.keys(r.packages["big-kit"].files).sort()).toEqual(["lib/index.js", "lib/used.js", "package.json"]);
  expect(r.packages["big-kit"].user).toBe(true);
  // Only the part of the dependency that is imported (tiny-dep/sub), at a version that fits ^2.
  expect(r.packages["tiny-dep"].version).toBe("2.3.1");
  expect(Object.keys(r.packages["tiny-dep"].files).sort()).toEqual(["package.json", "sub.js"]);
  expect(r.packages["tiny-dep"].user).toBe(false);
  // Removing the package takes the dependency nothing else uses.
  expect(removePackage(r.packages, "big-kit")).toEqual({});
});

test("packages with native code go to the build list; ones in this build need nothing", async () => {
  const e = await installPackage("native-thing@^1", {}, get).catch((x) => x);
  expect(e).toBeInstanceOf(NeedsBuildError);
  expect([e.pkg, e.range]).toEqual(["native-thing", "^1"]);
  const r = await installPackage("native-thing", {}, get, null, { native: { "native-thing": "1.0.0" } });
  expect(r).toMatchObject({ name: "native-thing", added: [], native: "1.0.0" });
  const m = await installManifest({ "native-thing": "^1", "big-kit": "^1.0.0" }, {}, get);
  expect(m.needsBuild).toEqual({ "native-thing": "^1" });
  expect(Object.keys(m.packages).sort()).toEqual(["big-kit", "tiny-dep"]);
  expect(missingFrom({ "native-thing": "^1" }, {}, { "native-thing": "1.0.0" })).toEqual([]);
  expect(buildListText({ "react-native-maps": "latest", "expo-sensors": "^58" })).toBe("react-native-maps, expo-sensors@^58");
});

test("packages SalaryApp has are refused", async () => {
  await expect(installPackage("react", {}, get)).rejects.toThrow(/SalaryApp/);
  expect(untgz(tgz({ "a.js": "x" }))["a.js"]).toBeInstanceOf(Uint8Array);
  expect(() => untgz(new Uint8Array([1, 2, 3]))).toThrow(PackageError);
});

test("a .tgz file opened from the phone installs by its own name", async () => {
  const r = await installPackage(null, {}, get, { bytes: tgz(REG["tiny-dep"]["2.3.1"]) });
  expect(r.name).toBe("tiny-dep");
  expect(r.packages["tiny-dep"].main).toBe("i.js");
});

test("the app's package.json installs what it lists, and says what failed", async () => {
  const manifest = manifestOf(JSON.stringify({ dependencies: { "big-kit": "^1.0.0", react: "19", "no-such": "1", local: "file:../x" } }));
  expect(manifest).toEqual({ "big-kit": "^1.0.0", "no-such": "1" });
  expect(missingFrom(manifest, {})).toEqual(["big-kit", "no-such"]);
  const r = await installManifest(manifest, {}, get);
  expect(Object.keys(r.packages).sort()).toEqual(["big-kit", "tiny-dep"]);
  expect(r.failed.map((f) => f.name)).toEqual(["no-such"]);
  expect(missingFrom({ "big-kit": "^1.0.0" }, r.packages)).toEqual([]);
});

test("patch files change a package before it is used", async () => {
  const patch = `diff --git a/node_modules/big-kit/lib/used.js b/node_modules/big-kit/lib/used.js
index 1..2 100644
--- a/node_modules/big-kit/lib/used.js
+++ b/node_modules/big-kit/lib/used.js
@@ -1 +1 @@
-module.exports = 1;
+module.exports = 41;
diff --git a/node_modules/big-kit/lib/extra.js b/node_modules/big-kit/lib/extra.js
new file mode 100644
--- /dev/null
+++ b/node_modules/big-kit/lib/extra.js
@@ -0,0 +1 @@
+module.exports = "new";
`;
  const patches = parsePatches([patch]);
  expect(Object.keys(patches)).toEqual(["big-kit"]);
  const r = await installPackage("big-kit", {}, get, null, { patches });
  expect(r.patched).toEqual(["big-kit"]);
  expect(r.packages["big-kit"].files["lib/used.js"]).toBe("module.exports = 41;");
  // A patch that doesn't fit the file says where.
  const bad = parsePatches([patch.replace("-module.exports = 1;", "-module.exports = 7;")]);
  expect(() => applyPatch({ "lib/used.js": "module.exports = 1;" }, bad["big-kit"], "big-kit")).toThrow(/used\.js/);
});
