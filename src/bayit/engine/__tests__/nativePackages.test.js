/**
 * Native packages compiled into a build: what the sandbox is told about
 * them, calling their functions, and the build script's list.
 */
jest.mock("react-native", () => ({ Platform: { OS: "ios" } }));
import { describeModule, describeNative, callNative, nativeComponent, toPlain } from "../native/nativeBridge.js";

const MapView = function MapView() { return null; };
const fake = {
  "fake-maps": {
    version: "1.2.3",
    load: () => ({
      __esModule: true,
      default: MapView,
      Marker: function Marker() { return null; },
      PROVIDER_DEFAULT: null,
      animate: async (x) => ({ to: x, at: new Date(0), fn: () => 1 }),
      Sensors: { isAvailableAsync: async () => true, interval: 100 },
      MAX: 5,
    }),
  },
  broken: { version: "0.1.0", load: () => { throw new Error("no native module"); } },
};

test("the sandbox learns functions, components, constants and objects", () => {
  const d = describeNative(fake);
  expect(d["fake-maps"].components.sort()).toEqual(["Marker", "default"]);
  expect(d["fake-maps"].functions).toEqual(["animate"]);
  expect(d["fake-maps"].values).toEqual({ PROVIDER_DEFAULT: null, MAX: 5 });
  expect(d["fake-maps"].objects).toEqual({ Sensors: { functions: ["isAvailableAsync"], values: { interval: 100 } } });
  expect(d.broken.error).toMatch(/no native module/);
  expect(describeModule({ CONSTANT_FN: () => 1 }).functions).toEqual(["CONSTANT_FN"]);
});

test("functions run here and answer with plain values only", async () => {
  expect(await callNative("fake-maps", "animate", [{ x: 1 }], fake)).toEqual({ to: { x: 1 }, at: "1970-01-01T00:00:00.000Z" });
  expect(await callNative("fake-maps", "Sensors.isAvailableAsync", [], fake)).toBe(true);
  await expect(callNative("fake-maps", "constructor", [], fake)).rejects.toThrow();
  await expect(callNative("fake-maps", "Sensors.__proto__", [], fake)).rejects.toThrow();
  await expect(callNative("missing", "x", [], fake)).rejects.toThrow(/missing/);
  expect(nativeComponent("fake-maps", "default", fake)).toBe(MapView);
  expect(nativeComponent("fake-maps", "MAX", fake)).toBeNull();
  const cyc = { a: 1 };
  cyc.self = cyc;
  expect(toPlain(cyc)).toEqual({ a: 1 });
});

test("the build script reads the list and writes the loader", () => {
  const { parseList, generated } = require("../../../../scripts/native-packages.js");
  expect(parseList("react-native-maps@1.20, expo-sensors @scope/x@^2")).toEqual({ "react-native-maps": "1.20", "expo-sensors": "latest", "@scope/x": "^2" });
  const js = generated({ "react-native-maps": "1.20.1" });
  expect(js).toContain('"react-native-maps": { version: "1.20.1", load: () => require("react-native-maps") }');
  expect(generated({})).toContain("export const NATIVE_PACKAGES = {};");
});
