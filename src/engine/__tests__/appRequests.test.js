jest.mock("react-native", () => ({ Platform: { OS: "ios" }, Appearance: { setColorScheme() {} }, StyleSheet: { flatten: (s) => s } }));
jest.mock("../miniAppFiles.js", () => ({ keepImage: async (id, uri) => uri }));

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
