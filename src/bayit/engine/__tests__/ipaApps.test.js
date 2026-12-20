jest.mock("react-native", () => ({ Platform: { OS: "ios" } }));
jest.mock("expo-modules-core", () => ({ requireOptionalNativeModule: () => null }));
jest.mock("expo-file-system/legacy", () => ({ documentDirectory: "file:///docs/" }));

import { appStatus, nativeApps, plain, toHex, fromHex } from "../ipaApps.js";

const app = (over = {}) => ({ id: "abc123", kind: "native", codeStamp: "s1", encrypted: false, arm64: true, ...over });

describe("ipa apps", () => {
  test("status of each kind of app", () => {
    expect(appStatus(app({ kind: "web", webEntry: "www/index.html" }), {})).toBe("web");
    expect(appStatus(app({ encrypted: true }), {})).toBe("encrypted");
    expect(appStatus(app({ arm64: false }), {})).toBe("not-arm64");
    expect(appStatus(app(), {})).toBe("install");
    expect(appStatus(app(), { abc123: "s1" })).toBe("ready");
    expect(appStatus(app(), { abc123: "old" })).toBe("changed");
  });

  test("only runnable native apps go into the package", () => {
    const list = [app({ id: "a" }), app({ id: "b", kind: "web", webEntry: "public/index.html" }), app({ id: "c", encrypted: true }), app({ id: "d", kind: "flutter" })];
    expect(nativeApps(list).map((a) => a.id)).toEqual(["a", "d"]);
  });

  test("file uris become paths", () => {
    expect(plain("file:///var/mobile/Documents/ipa/My%20App.app")).toBe("/var/mobile/Documents/ipa/My App.app");
  });

  test("hex rows go both ways", () => {
    expect(toHex([0, 15, 255, 72])).toBe("00 0f ff 48");
    expect(fromHex("00 0f FF 48")).toEqual([0, 15, 255, 72]);
    expect(fromHex("zz")).toBeNull();
    expect(fromHex("123")).toBeNull();
  });
});
