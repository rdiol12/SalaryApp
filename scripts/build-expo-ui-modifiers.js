// Bundles Expo UI's modifier functions (padding(), font(), background()...)
// for the script sandbox, into src/bayit/engine/scripts/langs/expoUiModifiers.generated.js.
// They only build plain objects ({ $type: "padding", all: 8 }), so apps can
// call them right away in the sandbox; the app passes the objects to the real
// SwiftUI / Jetpack Compose views. Run after upgrading @expo/ui:
//   node scripts/build-expo-ui-modifiers.js
const fs = require("fs");
const path = require("path");
const esbuild = require("esbuild");

const root = path.join(__dirname, "..");
const ui = path.join(root, "node_modules/@expo/ui");

// What the modifiers import besides themselves: nothing they need in the sandbox.
const stubs = {
  expo: "export const requireNativeModule = () => ({});",
  "react-native": "export const Platform = { OS: 'sandbox' }; export const processColor = (c) => c;",
  state: "export const getStateId = (s) => (s ? s.__expo_shared_object_id__ : undefined); export const useWorkletProp = () => undefined; export const worklets = null;",
};
const stubPlugin = {
  name: "stubs",
  setup(build) {
    build.onResolve({ filter: /^(expo|react-native)$/ }, (a) => ({ path: a.path, namespace: "stub" }));
    build.onResolve({ filter: /\/State$/ }, () => ({ path: "state", namespace: "stub" }));
    build.onLoad({ filter: /.*/, namespace: "stub" }, (a) => ({ contents: stubs[a.path], loader: "js" }));
  },
};

(async () => {
  const out = await esbuild.build({
    stdin: {
      contents:
        'import * as swiftUi from "./build/swift-ui/modifiers/index.js"; import * as compose from "./build/jetpack-compose/modifiers/index.js";' +
        " self.__expoUiModifiers = { swiftUi: swiftUi, compose: compose };",
      resolveDir: ui,
      loader: "js",
    },
    bundle: true,
    minify: true,
    format: "iife",
    platform: "browser",
    target: ["safari15", "chrome90"],
    write: false,
    plugins: [stubPlugin],
    define: { "process.env.NODE_ENV": '"production"', __DEV__: "false" },
    logLevel: "warning",
  });
  const code = out.outputFiles[0].text;
  const version = require(path.join(ui, "package.json")).version;
  fs.writeFileSync(
    path.join(root, "src/bayit/engine/scripts/langs/expoUiModifiers.generated.js"),
    `// Made by scripts/build-expo-ui-modifiers.js (@expo/ui ${version}). Do not edit.\nexport const EXPO_UI_MODIFIERS = ${JSON.stringify(code)};\n`,
  );
  console.log(`expo ui modifiers: ${code.length} bytes`);
})();
