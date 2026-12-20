jest.mock("react-native", () => ({ Appearance: { setColorScheme() {} }, StyleSheet: { flatten: (s) => s } }));
import {
  createMiniApp,
  saveMiniApp,
  removeMiniApp,
  getMiniApps,
  setMiniAppStore,
  getMiniAppStore,
  miniAppLink,
  miniAppIdFromUrl,
  buildMiniAppFile,
  parseMiniAppFile,
  MiniAppFileError,
  buildHomeScreenProfile,
  uuidFrom,
  setModule,
  removeModule,
  cleanModuleName,
  langFromFileName,
  mergeFromFiles,
  appFileOf,
  miniAppTabs,
  MINI_APP_STORE_LIMIT,
} from "../miniApps.js";
import { cleanTheme, themeOverrideOf, isPlainTheme, fontFamilyFor } from "../miniAppTheme.js";
import { plainIconBase64 } from "../iconPng.js";
import { htmlBlockPage, htmlMessageToAction } from "../htmlPage.js";
import { setThemeOverride, setThemeName, darkTheme as T, getTextOverride } from "../../../shared/theme.js";

const known = (type) => ["scroll", "text", "card", "statCard"].includes(type);

describe("mini apps", () => {
  test("a new app has one page and a link", () => {
    const app = createMiniApp({ name: "  טיפים  ", emoji: "💰", color: "#FF9500", now: 1000 });
    expect(app).toMatchObject({ id: "mrs", name: "טיפים", emoji: "💰", color: "#FF9500", modules: [] });
    expect(app.layout.tabs).toEqual(["home"]);
    expect(miniAppLink(app.id)).toBe("salarypro://app?id=mrs");
  });

  test("save, list, store and remove", () => {
    const a = createMiniApp({ name: "A", now: 1 });
    const b = createMiniApp({ name: "B", now: 2 });
    let c = saveMiniApp(saveMiniApp({}, a), b);
    expect(getMiniApps(c).map((x) => x.name)).toEqual(["A", "B"]);
    c = saveMiniApp(c, { ...a, name: "A2" });
    expect(getMiniApps(c).map((x) => x.name)).toEqual(["A2", "B"]);
    c = setMiniAppStore(c, a.id, { n: 1 });
    expect(getMiniAppStore(c, a.id)).toEqual({ n: 1 });
    expect(setMiniAppStore(c, a.id, { n: 1 })).toBeNull(); // unchanged
    expect(setMiniAppStore(c, a.id, { big: "x".repeat(MINI_APP_STORE_LIMIT) })).toBeNull(); // too big
    c = removeMiniApp(c, a.id);
    expect(getMiniApps(c).map((x) => x.id)).toEqual([b.id]);
    expect(getMiniAppStore(c, a.id)).toEqual({});
  });

  test("links: only salarypro://app?id=… opens an app", () => {
    expect(miniAppIdFromUrl("salarypro://app?id=m1x")).toBe("m1x");
    expect(miniAppIdFromUrl("salarypro:///app/?x=1&id=m%20b")).toBe("m b");
    expect(miniAppIdFromUrl("salarypro://open?view=stats")).toBeNull();
    expect(miniAppIdFromUrl("salarypro://shift?action=shift-start")).toBeNull();
    expect(miniAppIdFromUrl(null)).toBeNull();
  });

  test("hidden tabs are left out", () => {
    const app = createMiniApp({ now: 5 });
    const layout = { ...app.layout, tabs: ["home", "b"], pages: { ...app.layout.pages, b: { title: "B", root: { type: "scroll" } } } };
    expect(miniAppTabs(layout, { b: false }).map((p) => p.id)).toEqual(["home"]);
  });

  test("a shared file round-trips with modules and theme, under a new id", () => {
    let app = createMiniApp({ name: "X", now: 10 });
    app = setModule(app, { name: "utils.js", lang: "js", code: "module.exports = 1" });
    app = { ...app, theme: { accent: "#FF3B30" } };
    const file = JSON.stringify(buildMiniAppFile(app));
    const { app: back } = parseMiniAppFile(file, known, 99);
    expect(back.id).not.toBe(app.id);
    expect(back.modules).toEqual([{ name: "utils", lang: "js", code: "module.exports = 1" }]);
    expect(back.theme).toEqual({ accent: "#FF3B30" });
    expect(() => parseMiniAppFile("{}", known)).toThrow(MiniAppFileError);
    expect(() => parseMiniAppFile("not json", known)).toThrow(MiniAppFileError);
  });

  test("modules: names, languages, replace and remove", () => {
    expect(cleanModuleName(" my lib.py ")).toBe("my_lib");
    expect(langFromFileName("a.ts")).toBe("ts");
    expect(langFromFileName("a.py")).toBe("python");
    expect(langFromFileName("a.lua")).toBe("lua");
    expect(langFromFileName("a.txt")).toBeNull();
    let app = setModule({ modules: [] }, { name: "a", lang: "lua", code: "1" });
    app = setModule(app, { name: "a", lang: "lua", code: "2" });
    expect(app.modules).toEqual([{ name: "a", lang: "lua", code: "2" }]);
    expect(removeModule(app, "a").modules).toEqual([]);
  });

  test("files: new folders are added, newer ones replace, older ones don't", () => {
    const a = { ...createMiniApp({ name: "A", now: 1 }), savedAt: 5000 };
    const fileOf = (app) => JSON.parse(JSON.stringify(appFileOf(app)));
    const b = createMiniApp({ name: "B", now: 2 });
    const added = mergeFromFiles([a], [{ id: b.id, file: fileOf(b), modules: [{ name: "m", lang: "js", code: "" }] }], known);
    expect(added.map((x) => x.name)).toEqual(["A", "B"]);
    expect(added[1].modules).toHaveLength(1);
    const newer = { ...a, name: "A new", savedAt: 9000 };
    expect(mergeFromFiles([a], [{ id: a.id, file: fileOf(newer), modules: [] }], known)[0].name).toBe("A new");
    const older = { ...a, name: "A old", savedAt: 1000 };
    expect(mergeFromFiles([a], [{ id: a.id, file: fileOf(older), modules: [] }], known)).toBeNull();
  });
});

describe("home screen profile (iPhone)", () => {
  test("a web clip that opens the app's link, with the icon and an escaped name", () => {
    const app = { ...createMiniApp({ name: "Tips & <Co>", now: 7 }) };
    const xml = buildHomeScreenProfile(app, { iconBase64: "QUJD" });
    expect(xml).toContain("<string>salarypro://app?id=m7</string>");
    expect(xml).toContain("<string>com.apple.webClip.managed</string>");
    expect(xml).toContain("<data>QUJD</data>");
    expect(xml).toContain("Tips &amp; &lt;Co&gt;");
    expect(xml).not.toContain("<Co>");
    // Not a full-screen web app: that showed a second card in the app switcher.
    expect(xml).toMatch(/<key>FullScreen<\/key>\s*<false\/>/);
  });
  test("UUIDs are stable and well formed", () => {
    expect(uuidFrom("a")).toBe(uuidFrom("a"));
    expect(uuidFrom("a")).not.toBe(uuidFrom("b"));
    expect(uuidFrom("x")).toMatch(/^[0-9A-F]{8}-[0-9A-F]{4}-4[0-9A-F]{3}-A[0-9A-F]{3}-[0-9A-F]{12}$/);
  });
  test("the plain icon is a real PNG", () => {
    const bytes = Buffer.from(plainIconBase64("#FF3B30", 32), "base64");
    expect([...bytes.slice(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    expect(bytes.readUInt32BE(16)).toBe(32);
  });
});

describe("mini app design", () => {
  test("clean values only", () => {
    expect(cleanTheme({ accent: "red", textScale: 9, font: "comic", corners: "x", mode: "dark" })).toMatchObject({
      accent: "",
      textScale: 1.4,
      font: "system",
      corners: "normal",
      mode: "dark",
    });
    expect(isPlainTheme({})).toBe(true);
    expect(themeOverrideOf({})).toBeNull();
  });
  test("the override recolors the palette, and goes away again", () => {
    setThemeName("light");
    const before = T.accent;
    const ov = themeOverrideOf({ accent: "#FF3B30", bg: "#1C1C1E", corners: "round", font: "serif", textScale: 1.15 }, "m1");
    expect(ov.colors.accent).toBe("#FF3B30");
    expect(ov.colors.radiusMd).toBe(20);
    setThemeOverride({ ...ov, fontFamily: fontFamilyFor(ov.font, "ios") });
    expect(T.accent).toBe("#FF3B30");
    expect(T.bg).toBe("#1C1C1E");
    expect(getTextOverride()).toEqual({ fontFamily: "Georgia", textScale: 1.15 });
    setThemeOverride(null);
    expect(T.accent).toBe(before);
    expect(getTextOverride()).toBeNull();
  });
  test("a forced dark mode wins over the app's light mode", () => {
    setThemeName("light");
    const lightBg = T.bg;
    setThemeOverride(themeOverrideOf({ mode: "dark" }, "m2"));
    setThemeName("light");
    expect(T.isDark).toBe(true);
    setThemeOverride(null);
    setThemeName("light");
    expect(T.bg).toBe(lightBg);
  });
});

describe("html block", () => {
  test("the page has no network and gets the data", () => {
    const page = htmlBlockPage("<b>hi</b>", { data: { month: { net: 5 } }, store: { a: "</script>" } });
    expect(page).toContain("default-src 'none'");
    expect(page).toContain('"net":5');
    expect(page).not.toContain('"</script>"');
    expect(page).toContain("<b>hi</b>");
  });
  test("only safe actions come back from the page", () => {
    expect(htmlMessageToAction('{"action":"haptic","args":{"style":"success"}}')).toEqual({ action: "haptic", args: { style: "success" } });
    expect(htmlMessageToAction('{"action":"deleteShift","args":{}}')).toBeNull();
    expect(htmlMessageToAction("nope")).toBeNull();
  });
});

describe("files from outside", () => {
  const { appsFromFiles, createMiniApp: create, buildMiniAppFile: build } = require("../miniApps.js");
  const known = () => true;

  test("App.jsx with other code files becomes a React app with modules", () => {
    const files = [
      { name: "my-app/App.jsx", text: "export default () => null;" },
      { name: "my-app/Card.tsx", text: "export default () => null;" },
      { name: "my-app/math.ts", text: "export const a = 1;" },
      { name: "my-app/README.md", text: "hi" },
    ];
    const { apps, modules, problems } = appsFromFiles(files, { name: "Tips", isKnownType: known, now: 1000 });
    expect(problems).toEqual([]);
    expect(modules).toEqual([]);
    expect(apps).toHaveLength(1);
    const app = apps[0];
    expect(app.name).toBe("Tips");
    expect(app.behavior).toEqual({ header: false });
    const block = app.layout.pages.home.root.children[0];
    expect(block).toMatchObject({ type: "react", props: { code: "export default () => null;", height: 0, lang: "jsx" } });
    expect(app.modules.map((m) => [m.name, m.lang])).toEqual([
      ["Card", "jsx"],
      ["math", "ts"],
    ]);
  });

  test("an app file with code next to it gets the code as modules", () => {
    const app = { ...create({ name: "A", now: 5 }), modules: [] };
    const files = [
      { name: "a/app.json", text: JSON.stringify(build(app)) },
      { name: "a/modules/tips.py", text: "result = 1" },
    ];
    const r = appsFromFiles(files, { isKnownType: known, now: 9 });
    expect(r.apps).toHaveLength(1);
    expect(r.apps[0].name).toBe("A");
    expect(r.apps[0].modules).toEqual([{ name: "tips", lang: "python", code: "result = 1" }]);
  });

  test("code with no main file is left as modules; bad app files are reported", () => {
    const r = appsFromFiles(
      [
        { name: "x.js", text: "1" },
        { name: "y.jsx", text: "2" },
        { name: "z.jsx", text: "3" },
        { name: "bad.json", text: "{" },
      ],
      { isKnownType: known },
    );
    expect(r.apps).toEqual([]);
    expect(r.modules.map((m) => m.name)).toEqual(["x", "y", "z"]);
    expect(r.problems).toEqual([{ file: "bad.json", message: "הקובץ לא נקרא" }]);
  });

  test(".tsx files are React", () => {
    const { langFromFileName } = require("../miniApps.js");
    expect(langFromFileName("App.tsx")).toBe("jsx");
    expect(langFromFileName("Card.jsx")).toBe("jsx");
  });
});

test("a .zip with package.json and patch files: the app gets its packages list and patches", () => {
  const { appsFromFiles } = require("../miniApps.js");
  const r = appsFromFiles([
    { name: "app/App.jsx", text: "export default function App() { return null; }" },
    { name: "app/package.json", text: JSON.stringify({ name: "my-app", dependencies: { "date-fns": "^4.1.0", react: "19.0.0", "Bad Name": "1" } }) },
    { name: "app/patches/date-fns+4.1.0.patch", text: "--- a/node_modules/date-fns/x.js\n+++ b/node_modules/date-fns/x.js\n" },
  ], { name: "app" });
  expect(r.apps).toHaveLength(1);
  expect(r.apps[0].packages).toEqual({ "date-fns": "^4.1.0" });
  expect(r.apps[0].patches.map((p) => p.name)).toEqual(["date-fns+4.1.0.patch"]);
  expect(r.problems).toEqual([]);
});
