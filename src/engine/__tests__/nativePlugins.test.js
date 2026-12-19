/**
 * Compiled plugins (.salaryplugin): reading the file, the GitHub artifact
 * around it, the arm64 check and the signature check.
 */
import { zipSync, strToU8 } from "fflate";
import { readPluginFile, isArm64MachO, signatureCheck, PluginFileError } from "../native/plugins.js";

// The start of an arm64 Mach-O: magic 0xfeedfacf, cputype 0x0100000c (little-endian).
const ARM64 = new Uint8Array([0xcf, 0xfa, 0xed, 0xfe, 0x0c, 0x00, 0x00, 0x01, 0, 0, 0, 0]);
const X86 = new Uint8Array([0xcf, 0xfa, 0xed, 0xfe, 0x07, 0x00, 0x00, 0x01, 0, 0, 0, 0]);
const plugin = (manifest, extra = {}) =>
  zipSync({ "plugin.json": strToU8(JSON.stringify(manifest)), "ios/plugin.dylib": ARM64, "android/plugin.jar": strToU8("dex"), ...extra });

test("a plugin file gives its manifest and the code for each phone", () => {
  const p = readPluginFile(plugin({ name: "Device-Info", version: "1.2.0", description: "battery" }));
  expect(p.manifest).toEqual({ name: "device-info", version: "1.2.0", description: "battery" });
  expect(isArm64MachO(p.ios)).toBe(true);
  expect(p.android).toBeInstanceOf(Uint8Array);
});

test("the zip GitHub gives for an artifact is opened too", () => {
  const outer = zipSync({ "device-info.salaryplugin": plugin({ name: "device-info" }) });
  expect(readPluginFile(outer).manifest.name).toBe("device-info");
});

test("bad files say what is wrong", () => {
  expect(() => readPluginFile(new Uint8Array([1, 2, 3]))).toThrow(PluginFileError);
  expect(() => readPluginFile(zipSync({ "a.txt": strToU8("x") }))).toThrow(/plugin\.json/);
  expect(() => readPluginFile(plugin({ name: "../evil" }))).toThrow(PluginFileError);
  expect(() => readPluginFile(zipSync({ "plugin.json": strToU8('{"name":"x"}') }))).toThrow(PluginFileError);
});

test("only arm64 code runs on an iPhone, and only with SalaryApp's Team ID", () => {
  expect(isArm64MachO(X86)).toBe(false);
  const fat = new Uint8Array(32);
  fat.set([0xca, 0xfe, 0xba, 0xbe, 0, 0, 0, 1, 0x01, 0x00, 0x00, 0x0c]);
  expect(isArm64MachO(fat)).toBe(true);
  expect(signatureCheck("ABCDE12345", { signed: true, teamId: "ABCDE12345" })).toBe("ok");
  expect(signatureCheck("ABCDE12345", { signed: true, teamId: "ZZZ" })).toBe("otherTeam");
  expect(signatureCheck("ABCDE12345", { signed: true, teamId: null })).toBe("unsigned");
  expect(signatureCheck(null, { signed: true, teamId: "ZZZ" })).toBe("unknown");
});
