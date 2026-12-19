jest.mock("react-native", () => ({ Platform: { OS: "ios" }, Appearance: { setColorScheme() {} }, StyleSheet: { flatten: (s) => s } }));
jest.mock("../miniAppFiles.js", () => ({ keepImage: async (id, uri) => uri }));
jest.mock("expo-modules-core", () => ({ requireOptionalNativeModule: () => null }));

const { cleanFetchRequest, handleAppRequest } = require("../appRequests.js");

describe("internet requests", () => {
  test("only http(s) addresses and known methods", () => {
    expect(cleanFetchRequest({ url: "https://a.com/x?y=1", method: "post", body: { a: 1 } })).toEqual({
      url: "https://a.com/x?y=1",
      method: "POST",
      headers: {},
      body: "[object Object]",
    });
    expect(() => cleanFetchRequest({ url: "file:///etc/passwd" })).toThrow();
    expect(() => cleanFetchRequest({ url: "salarypro://app?id=1" })).toThrow();
    expect(() => cleanFetchRequest({ url: "https://a.com", method: "CONNECT" })).toThrow();
    expect(cleanFetchRequest({ url: "https://a.com", body: "x" }).body).toBeUndefined();
  });

  test("an app that isn't allowed never reaches the network", async () => {
    global.fetch = jest.fn();
    await expect(handleAppRequest("fetch", { url: "https://a.com" }, { allowInternet: async () => false })).rejects.toThrow();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  test("an allowed app gets status, headers and text", async () => {
    global.fetch = jest.fn(async () => ({
      status: 201,
      url: "https://a.com/",
      text: async () => "hello",
      headers: { forEach: (f) => f("text/plain", "content-type") },
    }));
    const r = await handleAppRequest("fetch", { url: "https://a.com/" }, { allowInternet: async () => true });
    expect(r).toEqual({ status: 201, url: "https://a.com/", headers: { "content-type": "text/plain" }, text: "hello" });
  });

  test("unknown requests are refused", async () => {
    await expect(handleAppRequest("launchMissiles", {}, {})).rejects.toThrow();
  });
});

describe("the phone's own classes (objc / java)", () => {
  const { cleanRuntimeRequest } = require("../native/runtime.js");

  test("requests are checked and cleaned", () => {
    expect(cleanRuntimeRequest({ lang: "objc", op: "call", target: { class: "UIDevice", extra: 1 }, name: "currentDevice" }, "objc")).toEqual({
      op: "call",
      target: { class: "UIDevice" },
      selector: "currentDevice",
      args: [],
    });
    expect(cleanRuntimeRequest({ lang: "java", op: "call", target: { ref: "o2" }, name: "setTorchMode", args: ["0", true], main: true }, "java")).toEqual({
      op: "call",
      target: { ref: "o2" },
      method: "setTorchMode",
      args: ["0", true],
      main: true,
    });
    expect(cleanRuntimeRequest({ lang: "objc", op: "new", class: "UIImpactFeedbackGenerator", init: "initWithStyle:", args: [2] }, "objc")).toEqual({
      op: "new",
      class: "UIImpactFeedbackGenerator",
      init: "initWithStyle:",
      args: [2],
    });
    // The wrong phone, unknown ops, missing targets.
    expect(() => cleanRuntimeRequest({ lang: "java", op: "call", target: { class: "x" }, name: "y" }, "objc")).toThrow();
    expect(() => cleanRuntimeRequest({ lang: "objc", op: "eval" }, "objc")).toThrow();
    expect(() => cleanRuntimeRequest({ lang: "objc", op: "call", name: "x" }, "objc")).toThrow();
    expect(() => cleanRuntimeRequest({ lang: "objc", op: "context" }, "objc")).toThrow();
    expect(() => cleanRuntimeRequest({ lang: "objc", op: "call", target: { file: "/etc" }, name: "x" }, "objc")).toThrow();
  });

  test("callbacks, frameworks and their checks", () => {
    expect(cleanRuntimeRequest({ lang: "objc", op: "block", callback: "cb_1_abc", shape: "B@", extra: 1 }, "objc")).toEqual({ op: "block", callback: "cb_1_abc", shape: "B@" });
    expect(
      cleanRuntimeRequest({ lang: "objc", op: "delegate", callback: "cb_2", protocols: ["CLLocationManagerDelegate"], selectors: ["a:b:"], returns: { "a:b:": true }, types: { x: 1 } }, "objc"),
    ).toEqual({ op: "delegate", callback: "cb_2", protocols: ["CLLocationManagerDelegate"], selectors: ["a:b:"], returns: { "a:b:": true }, types: { x: "1" } });
    expect(cleanRuntimeRequest({ lang: "java", op: "proxy", callback: "cb_3", interfaces: ["android.hardware.SensorEventListener"] }, "java")).toEqual({
      op: "proxy",
      callback: "cb_3",
      interfaces: ["android.hardware.SensorEventListener"],
    });
    expect(cleanRuntimeRequest({ lang: "objc", op: "loadFramework", name: "MapKit" }, "objc")).toEqual({ op: "loadFramework", name: "MapKit" });
    // A callback id that could reach another app's callbacks, the wrong phone, the crash guard.
    expect(() => cleanRuntimeRequest({ lang: "objc", op: "block", callback: "../x", shape: "@" }, "objc")).toThrow();
    expect(() => cleanRuntimeRequest({ lang: "java", op: "block", callback: "cb_1" }, "java")).toThrow();
    expect(() => cleanRuntimeRequest({ lang: "objc", op: "proxy", callback: "cb_1" }, "objc")).toThrow();
    expect(() => cleanRuntimeRequest({ lang: "objc", op: "lastCrash" }, "objc")).toThrow();
  });

  test("an app that isn't allowed never reaches the native side", async () => {
    let asked = 0;
    await expect(
      handleAppRequest("runtime", { lang: "objc", op: "call", target: { class: "UIDevice" }, name: "currentDevice" }, { allowNative: async () => { asked++; return false; } }),
    ).rejects.toThrow();
    expect(asked).toBe(1);
    // A bad request fails before asking the user.
    await expect(handleAppRequest("runtime", { lang: "objc", op: "nope" }, { allowNative: async () => { asked++; return true; } })).rejects.toThrow();
    expect(asked).toBe(1);
  });

  test("an older build says it needs a new version", async () => {
    await expect(
      handleAppRequest("runtime", { lang: "objc", op: "call", target: { class: "UIDevice" }, name: "currentDevice" }, { allowNative: async () => true }),
    ).rejects.toThrow(/גרסה חדשה|new version/);
  });
});

describe("any Swift function by name", () => {
  const { cleanRuntimeRequest } = require("../native/runtime.js");
  const { swiftTypeNames, swiftProtocolSymbols } = require("../native/swiftNames.js");

  test("type names become the spellings the Swift runtime knows", () => {
    // Each of these was checked against a real Swift runtime.
    expect(swiftTypeNames("String")).toEqual(["SS"]);
    expect(swiftTypeNames("[String]")).toEqual(["SaySSG"]);
    expect(swiftTypeNames("[String: Int]")).toEqual(["SDySSSiG"]);
    expect(swiftTypeNames("[[Int]?]")).toEqual(["SaySaySiGSgG"]);
    expect(swiftTypeNames("Int?")).toEqual(["SiSg"]);
    expect(swiftTypeNames("Swift.Int32")).toEqual(["s5Int32V"]);
    expect(swiftTypeNames("Data")).toEqual(["10Foundation4DataV"]);
    expect(swiftTypeNames("CryptoKit.SHA256")).toEqual(["9CryptoKit6SHA256V", "9CryptoKit6SHA256C", "9CryptoKit6SHA256O"]);
    expect(swiftTypeNames("Swift.Unicode.Scalar")).toContain("s7UnicodeO6ScalarV");
    expect(swiftTypeNames("objc:NSString")).toEqual(["So8NSStringC"]);
    expect(swiftTypeNames("$s10Foundation3URLV")).toEqual(["10Foundation3URLV"]);
    expect(swiftTypeNames("a b; c")).toEqual([]);
    expect(swiftProtocolSymbols("Hashable")).toEqual(["$sSHMp"]);
    expect(swiftProtocolSymbols("CustomStringConvertible")).toEqual(["$ss23CustomStringConvertibleMp"]);
    expect(swiftProtocolSymbols("Foundation.DataProtocol")).toEqual(["$s10Foundation12DataProtocolMp"]);
    expect(swiftProtocolSymbols("no way")).toEqual([]);
  });

  test("a call is checked and cleaned", () => {
    expect(
      cleanRuntimeRequest({
        lang: "objc",
        op: "swiftCall",
        symbol: "$ss3maxyxx_xtSLRzlF",
        args: [5, 1.5, "hi", true, { __ref: "o3", class: "X" }, { k: "value", type: "Int", v: 3, pass: "indirect", junk: 1 }, { k: "type", type: "Int" }, { k: "witness", type: "Int", protocol: "Comparable" }],
        returns: { type: "Int", pass: "indirect" },
        self: { k: "type", type: "Foo.Bar" },
        evil: 1,
      }, "objc"),
    ).toEqual({
      op: "swiftCall",
      symbol: "$ss3maxyxx_xtSLRzlF",
      args: [
        { k: "int", v: 5 }, { k: "double", v: 1.5 }, { k: "string", v: "hi" }, { k: "bool", v: true }, { k: "object", v: { __ref: "o3" } },
        { k: "value", type: ["Si"], v: 3, pass: "indirect" }, { k: "type", type: ["Si"] }, { k: "witness", type: ["Si"], protocol: ["$sSLMp"] },
      ],
      returns: { k: "value", type: ["Si"], pass: "indirect" },
      self: { k: "type", type: ["3Foo3BarV", "3Foo3BarC", "3Foo3BarO"] },
    });
    expect(cleanRuntimeRequest({ lang: "objc", op: "swiftCall", symbol: "$sSS5countSivg", args: ["x"], returns: "Int" }, "objc").returns).toEqual({ k: "int" });
    expect(cleanRuntimeRequest({ lang: "objc", op: "swiftCall", symbol: "$sSS5countSivg" }, "objc").returns).toEqual({ k: "void" });
    expect(cleanRuntimeRequest({ lang: "objc", op: "swiftFind", query: "SHA256", image: "CryptoKit", limit: 9999 }, "objc")).toEqual({ op: "swiftFind", query: "SHA256", image: "CryptoKit", limit: 500 });
    expect(cleanRuntimeRequest({ lang: "objc", op: "swiftType", type: "[Int]" }, "objc")).toEqual({ op: "swiftType", type: ["SaySiG"] });
    // Not a Swift symbol, an unknown kind, a bad type, the wrong phone.
    expect(() => cleanRuntimeRequest({ lang: "objc", op: "swiftCall", symbol: "system" }, "objc")).toThrow("swift.find");
    expect(() => cleanRuntimeRequest({ lang: "objc", op: "swiftCall", symbol: "$sSS5countSivg", args: [{ k: "pointer", v: 1 }] }, "objc")).toThrow();
    expect(() => cleanRuntimeRequest({ lang: "objc", op: "swiftType", type: "rm -rf" }, "objc")).toThrow("Swift");
    expect(() => cleanRuntimeRequest({ lang: "java", op: "swiftCall", symbol: "$sSS5countSivg" }, "java")).toThrow();
  });
});

describe("Swift calls (CryptoKit, Apple Intelligence)", () => {
  const { cleanSwiftRequest } = require("../native/swiftKit.js");
  test("only known names and plain values", () => {
    expect(cleanSwiftRequest({ name: "crypto.sha256", args: { data: "hi", "bad key": 1, fn: undefined } })).toEqual({ name: "crypto.sha256", args: { data: "hi" } });
    expect(cleanSwiftRequest({ name: "crypto.seal", args: { data: { base64: "AQI=", extra: 1 }, key: null } })).toEqual({ name: "crypto.seal", args: { data: { base64: "AQI=" } } });
    expect(() => cleanSwiftRequest({ name: "crypto.eval" })).toThrow("Swift");
    expect(() => cleanSwiftRequest({ name: "crypto.sha256", args: { data: { nope: 1 } } })).toThrow("base64");
    expect(() => cleanSwiftRequest({ name: "crypto.sha256", args: { data: "x".repeat(6 * 1024 * 1024) } })).toThrow();
  });
  test("an older build says it needs a new version", async () => {
    await expect(handleAppRequest("swift", { name: "crypto.sha256", args: { data: "hi" } }, {})).rejects.toThrow("SalaryApp");
  });
});
