// Builds the language runtimes the script sandbox can load (TypeScript,
// Lua, Python) into src/bayit/engine/scripts/langs/runtimes.generated.js, as
// plain text. Everything is bundled, so scripts in these languages run
// with no network. Run after upgrading any of these devDependencies:
//   node scripts/build-sandbox-langs.js
const fs = require("fs");
const path = require("path");
const esbuild = require("esbuild");

const root = path.join(__dirname, "..");
const mod = (p) => path.join(root, "node_modules", p);

async function bundle(contents, resolveDir) {
  const out = await esbuild.build({
    stdin: { contents, resolveDir, loader: "js" },
    bundle: true,
    minify: true,
    format: "iife",
    platform: "browser",
    target: ["safari15", "chrome90"],
    write: false,
    define: { "import.meta.url": "self.location.href", "process.env.NODE_ENV": '"production"' },
    logLevel: "silent",
  });
  return out.outputFiles[0].text;
}

(async () => {
  const ts = await bundle('import { transform } from "sucrase"; self.__sucrase = { transform };', root);
  // fengari-web looks for `window`; workers have only `self`.
  const lua = `var window = self;\n${fs.readFileSync(mod("fengari-web/dist/fengari-web.js"), "utf8")}\n;self.fengari = self.fengari || window.fengari;`;
  const mpDir = mod("@micropython/micropython-webassembly-pyscript");
  // micropython.mjs is an ES module with a Node-only command line part at
  // the end (top-level await): cut that, drop the exports, and wrap it.
  let mp = fs.readFileSync(path.join(mpDir, "micropython.mjs"), "utf8");
  const cli = ',"object"==typeof process&&"object"==typeof process.versions&&"string"==typeof process.versions.node&&process.argv.length>1){';
  const at = mp.indexOf(cli);
  if (at < 0) throw new Error("micropython.mjs changed: update build-sandbox-langs.js");
  // The end of that if-block: match braces, skipping strings.
  let depth = 1;
  let i = at + cli.length;
  for (let quote = null; i < mp.length && depth > 0; i++) {
    const c = mp[i];
    if (quote) {
      if (c === "\\") i++;
      else if (c === quote) quote = null;
    } else if (c === '"' || c === "'" || c === "`") quote = c;
    else if (c === "{") depth++;
    else if (c === "}") depth--;
  }
  mp = `${mp.slice(0, at)}){}${mp.slice(i)}`;
  mp = mp
    .replace("export default _createMicroPythonModule;", "")
    .replace("export async function loadMicroPython", "async function loadMicroPython")
    .replace(/import\.meta\.url/g, "self.location.href");
  if (/\bexport (default|async|function|const)/.test(mp)) throw new Error("micropython.mjs still has exports");
  const py = `(function(){${mp}\n;self.__loadMicroPython = loadMicroPython;})();`;
  const wasm = fs.readFileSync(path.join(mpDir, "micropython.wasm")).toString("base64");
  const python = `${py}\n;self.__mpWasmUrl = "data:application/wasm;base64,${wasm}";`;
  // React and its reconciler, for React mini apps (JSX): the tree they
  // build is sent to the app, which draws it with real native components.
  const jsx = await bundle(
    'import * as React from "react"; import Reconciler from "react-reconciler"; import * as C from "react-reconciler/constants";' +
      ' import lodash from "lodash"; import dayjs from "dayjs"; import * as zustand from "zustand";' +
      " self.__React = React; self.__Reconciler = Reconciler; self.__ReconcilerConstants = C;" +
      // Packages apps can import, bundled (no network): import _ from "lodash".
      " self.__sandboxPackages = { lodash: lodash, dayjs: dayjs, zustand: zustand };",
    root,
  );
  // SQLite (sql.js) for apps that keep a database: compiled to wasm, so it
  // runs offline inside the sandbox.
  const sqlDir = mod("sql.js");
  const sqlSrc = fs.readFileSync(path.join(sqlDir, "dist/sql-wasm-browser.js"), "utf8");
  const sqlWasm = fs.readFileSync(path.join(sqlDir, "dist/sql-wasm-browser.wasm")).toString("base64");
  const sql = `(function(){var module, exports, define;\n${sqlSrc}\n;self.__initSqlJs = initSqlJs;})();\nself.__sqlWasm = "${sqlWasm}";`;
  // Prettier, for the code editor's "format" button (JavaScript, TypeScript, JSX).
  const prettier = await bundle(
    'import * as prettier from "prettier/standalone"; import * as babel from "prettier/plugins/babel"; import * as estree from "prettier/plugins/estree";' +
      " self.__prettier = { format: prettier.format, plugins: [babel, estree] };",
    root,
  );
  const versions = ["prettier", "sql.js", "sucrase", "fengari-web", "@micropython/micropython-webassembly-pyscript", "react", "react-reconciler", "lodash", "dayjs", "zustand"]
    .map((p) => `${p} ${require(mod(`${p}/package.json`)).version}`)
    .join(", ");
  const file =
    `// Made by scripts/build-sandbox-langs.js (${versions}). Do not edit.\n` +
    `export const LANG_RUNTIMES = ${JSON.stringify({ ts, lua, python, jsx, sql, prettier })};\n`;
  fs.writeFileSync(path.join(root, "src/bayit/engine/scripts/langs/runtimes.generated.js"), file);
  console.log(`runtimes: ts ${ts.length}, lua ${lua.length}, python ${python.length}, jsx ${jsx.length}, sql ${sql.length}, prettier ${prettier.length} bytes`);
})();
