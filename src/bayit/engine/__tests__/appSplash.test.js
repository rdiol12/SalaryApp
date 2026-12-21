import { cleanSplash, splashImageUri } from "../appSplash.js";
import { buildMiniAppFile, parseMiniAppFile, createMiniApp } from "../miniApps.js";

describe("app splash", () => {
  test("keeps a file in the app's folder, a color and a resize mode", () => {
    expect(cleanSplash({ image: "./splash.png", backgroundColor: "#101820", resizeMode: "cover" })).toEqual({
      image: "splash.png",
      backgroundColor: "#101820",
      resizeMode: "cover",
    });
  });
  test("keeps a data URI picture", () => {
    expect(cleanSplash({ image: "data:image/png;base64,QUJD" })).toEqual({ image: "data:image/png;base64,QUJD" });
  });
  test("drops paths outside the folder, links and bad values", () => {
    expect(cleanSplash({ image: "../x.png" })).toBeNull();
    expect(cleanSplash({ image: "/etc/x.png" })).toBeNull();
    expect(cleanSplash({ image: "https://x.com/a.png" })).toBeNull();
    expect(cleanSplash({ backgroundColor: "red", resizeMode: "zoom" })).toBeNull();
    expect(cleanSplash("splash.png")).toBeNull();
  });
  test("image URI: data as is, files under the app's folder", () => {
    expect(splashImageUri("data:image/png;base64,QQ==", "/d/")).toBe("data:image/png;base64,QQ==");
    expect(splashImageUri("img/s.png", "/d/apps/a/")).toBe("/d/apps/a/img/s.png");
    expect(splashImageUri("s.png", null)).toBeNull();
  });
  test("travels with the app file", () => {
    const app = { ...createMiniApp({ name: "x", now: 1 }), splash: { image: "splash.png", backgroundColor: "#000" } };
    const text = JSON.stringify(buildMiniAppFile(app));
    expect(parseMiniAppFile(text, () => true, 2).app.splash).toEqual({ image: "splash.png", backgroundColor: "#000" });
  });
});
