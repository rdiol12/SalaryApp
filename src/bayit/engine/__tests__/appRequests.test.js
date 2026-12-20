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

describe("Swift calls that describe themselves, async, and Kotlin by name", () => {
  const { cleanRuntimeRequest } = require("../native/runtime.js");
  const { swiftSignature, swiftAutoCall } = require("../native/swiftNames.js");

  test("a function's readable name says what goes in and out", () => {
    // Names as the phone prints them. Each call below was run against a real Swift runtime.
    const add = swiftSignature("Test.addInts(Swift.Int, Swift.Int) -> Swift.Int");
    expect(add).toMatchObject({ owner: null, params: ["Swift.Int", "Swift.Int"], returns: "Swift.Int", async: false, throws: false });
    expect(swiftAutoCall(add, [20, 22])).toEqual({ args: [{ k: "int", v: 20 }, { k: "int", v: 22 }], returns: "Int" });
    const mix = swiftSignature("Test.flag(Swift.Bool, Swift.Float) -> Swift.Float");
    expect(swiftAutoCall(mix, [true, 2.5])).toEqual({ args: [{ k: "bool", v: true }, { k: "float", v: 2.5 }], returns: "Float" });
    // A method on a value: self goes last.
    const shout = swiftSignature("(extension in Test):Swift.String.shout(Swift.Int) -> Swift.String");
    expect(swiftAutoCall(shout, [3], "abc")).toEqual({ args: [{ k: "int", v: 3 }, { k: "string", v: "abc" }], returns: "String" });
    expect(() => swiftAutoCall(shout, [3])).toThrow("self");
    expect(swiftAutoCall(swiftSignature("Swift.String.count.getter : Swift.Int"), [], "abc")).toEqual({ args: [{ k: "string", v: "abc" }], returns: "Int" });
    // A class: made through its type, and its methods get the object as self.
    const make = swiftSignature("Test.Counter.__allocating_init(start: Swift.Int) -> Test.Counter");
    expect(swiftAutoCall(make, [5], null, { isClass: true })).toEqual({ args: [{ k: "int", v: 5 }], returns: { type: "Test.Counter" }, self: { k: "type", type: "Test.Counter" } });
    const bump = swiftSignature("Test.Counter.bump(by: Swift.Int) -> Swift.Int");
    expect(swiftAutoCall(bump, [1], { __ref: "o1" }, { isClass: true }).self).toEqual({ k: "object", v: { __ref: "o1" } });
    expect(swiftSignature("Test.slowGreet(Swift.String) async throws -> Swift.String")).toMatchObject({ async: true, throws: true });
    expect(swiftSignature("static Swift.Int.random(in: Swift.Range<Swift.Int>) -> Swift.Int")).toBe(null);
    expect(swiftAutoCall(swiftSignature("Test.sum([Swift.Int], Swift.String?) -> ()"), [[1], null])).toEqual({
      args: [{ k: "value", type: "[Swift.Int]", v: [1] }, { k: "value", type: "Swift.String?", v: null }],
      returns: null,
    });
    // What can't be guessed safely is refused: generics, tuples, closures, another library's structs.
    expect(swiftSignature("Test.describe<A where A: Swift.CustomStringConvertible>(A) -> Swift.String")).toBe(null);
    expect(swiftSignature("Test.pair(Swift.Int) -> (Swift.Int, Swift.String)")).toBe(null);
    expect(swiftSignature("Test.each((Swift.Int) -> ()) -> ()")).toBe(null);
    expect(() => swiftAutoCall(swiftSignature("Test.scale(Test.Pt, Swift.Double) -> Test.Pt"), [1, 2])).toThrow("Test.Pt");
    expect(() => swiftAutoCall(swiftSignature("Test.Counter.init(start: Swift.Int) -> Test.Counter"), [1], null, { isClass: true })).toThrow("__allocating_init");
    expect(() => swiftAutoCall(add, [1])).toThrow();
  });

  test("swift.auto asks the phone for the name, then builds the call", async () => {
    const { describeSwiftCall } = require("../native/runtime.js");
    const asked = [];
    const phone = async (r) => {
      asked.push(r.op);
      if (r.op === "swiftName") return { name: "Test.Counter.bump(by: Swift.Int) -> Swift.Int", async: false };
      return { isClass: true, registers: true };
    };
    const req = cleanRuntimeRequest({ lang: "objc", op: "swiftAuto", symbol: "$s4Test7CounterC4bump2byS2i_tF", args: [5], self: { __ref: "o2" }, callback: "cb_1_abc" }, "objc");
    expect(req).toEqual({ op: "swiftAuto", symbol: "$s4Test7CounterC4bump2byS2i_tF", args: [5], self: { __ref: "o2" }, callback: "cb_1_abc" });
    expect(await describeSwiftCall(req, phone)).toEqual({
      op: "swiftCall",
      symbol: "$s4Test7CounterC4bump2byS2i_tF",
      args: [{ k: "int", v: 5 }],
      returns: { k: "int" },
      self: { k: "object", v: { __ref: "o2" } },
      callback: "cb_1_abc",
    });
    expect(asked).toEqual(["swiftName", "swiftType"]);
    await expect(describeSwiftCall(req, async () => null)).rejects.toThrow();
    await expect(describeSwiftCall(req, async () => ({ name: "Test.identity<A>(A) -> A" }))).rejects.toThrow("swift.fn");
  });

  test("Kotlin functions by name are an Android request", () => {
    expect(cleanRuntimeRequest({ lang: "java", op: "find", query: "repeat", package: "kotlin.text", limit: 0, x: 1 }, "java")).toEqual({ op: "find", query: "repeat", package: "kotlin.text", limit: 60 });
    expect(() => cleanRuntimeRequest({ lang: "objc", op: "find", query: "x" }, "objc")).toThrow();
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
    await expect(handleAppRequest("swift", { name: "crypto.sha256", args: { data: "hi" } }, {})).rejects.toThrow("גרסה חדשה של בית");
  });
});

describe("more for apps: reminders, tones, files, other apps, salary", () => {
  const { reminderTrigger, toneWav, cleanFileName, cleanKey, takeLaunch } = require("../appExtras.js");
  test("when a reminder fires", () => {
    const now = new Date(2026, 11, 19, 12).getTime();
    expect(reminderTrigger({ inSeconds: 90 }, now)).toEqual({ type: "timeInterval", seconds: 90, repeats: false });
    expect(reminderTrigger({ at: now + 5000 }, now)).toEqual({ type: "date", date: now + 5000 });
    expect(reminderTrigger({ repeat: "daily", hour: 8, minute: 30 }, now)).toEqual({ type: "daily", hour: 8, minute: 30 });
    expect(reminderTrigger({ repeat: "weekly", weekday: 1, hour: 7 }, now)).toEqual({ type: "weekly", weekday: 1, hour: 7, minute: 0 });
    expect(() => reminderTrigger({ at: now - 1 }, now)).toThrow();
    expect(() => reminderTrigger({ repeat: "hourly", hour: 1 }, now)).toThrow();
    expect(() => reminderTrigger({ repeat: "daily", hour: 25 }, now)).toThrow();
    expect(() => reminderTrigger({}, now)).toThrow();
  });
  test("a tone is a real WAV file", () => {
    const bytes = Buffer.from(toneWav(440, 100), "base64");
    expect(bytes.subarray(0, 4).toString()).toBe("RIFF");
    expect(bytes.subarray(8, 12).toString()).toBe("WAVE");
    expect(bytes.length).toBe(44 + Math.round(0.1 * 22050) * 2);
    expect(bytes.readUInt32LE(40)).toBe(bytes.length - 44);
  });
  test("names stay inside the app's folder", () => {
    expect(cleanFileName("notes.txt")).toBe("notes.txt");
    for (const bad of ["../x", "a/b", ".hidden", "", "x".repeat(90)]) expect(() => cleanFileName(bad)).toThrow();
    expect(cleanKey("daily-8")).toBe("daily-8");
    expect(() => cleanKey("a b")).toThrow();
  });
  test("apps: the list, opening with values, and salary values", async () => {
    const opened = [];
    const ctx = {
      appId: "a1",
      apps: () => [{ id: "a1", name: "One" }, { id: "a2", name: "Two", emoji: "🎯" }],
      openApp: (id) => opened.push(id),
      salary: { month: (y, m) => ({ key: `${y}-${m}`, stats: { net: 5114 } }), jobs: () => [{ id: "main", name: "Main", active: true }] },
    };
    expect(await handleAppRequest("apps", { op: "list" }, ctx)).toEqual([{ id: "a2", name: "Two", emoji: "🎯", color: "" }]);
    await handleAppRequest("apps", { op: "open", app: "Two", params: { day: "2026-12-19" } }, ctx);
    expect(opened).toEqual(["a2"]);
    expect(await handleAppRequest("apps", { op: "launch" }, { ...ctx, appId: "a2" })).toEqual({ from: { id: "a1", name: "One" }, params: { day: "2026-12-19" } });
    expect(takeLaunch("a2")).toBeNull();
    await expect(handleAppRequest("apps", { op: "open", app: "Nope" }, ctx)).rejects.toThrow();
    expect(await handleAppRequest("salary", { op: "month", year: 2026, month: 12 }, ctx)).toEqual({ key: "2026-12", stats: { net: 5114 } });
    expect(await handleAppRequest("salary", { op: "jobs" }, ctx)).toEqual([{ id: "main", name: "Main", active: true }]);
    await expect(handleAppRequest("salary", { op: "month", year: 2026, month: 13 }, ctx)).rejects.toThrow();
    await expect(handleAppRequest("remind", { op: "list" }, ctx)).rejects.toThrow();
  });
});
