import { DEFAULT_LAYOUT } from "../layout.js";
import { buildLayoutFile, buildPageFile, parseLayoutFile } from "../share.js";
import { encodeLayoutQr, decodeLayoutQr, isLayoutQr, qrMatrix, toBase64, fromBase64 } from "../qr.js";

const KNOWN = new Set(["stack", "row", "spacer", "text", "calendar", "shiftList", "monthlyStats",
  "yearlyStats", "monthNavigator", "scroll", "card", "statCard", "progress", "button", "divider", "script"]);
const isKnown = (t) => KNOWN.has(t);
const page = { title: "הבית שלי", tabLabel: "הבית", icon: "home-outline", root: { id: "r", type: "scroll", children: [
  { id: "b1", type: "statCard", props: { label: "נטו החודש", value: "=month.net", format: "currency" } },
  { id: "b2", type: "script", props: { mode: "show", code: 'return api.block("text", { text: "שעות: " + api.data.month.hours })' } },
] } };
const layout = { ...DEFAULT_LAYOUT, pages: { ...DEFAULT_LAYOUT.pages, p1: page }, tabs: [...DEFAULT_LAYOUT.tabs, "p1"] };

describe("QR codes for screens", () => {
  test("base64 round-trips every length", () => {
    for (const n of [0, 1, 2, 3, 4, 5, 100]) {
      const bytes = Uint8Array.from({ length: n }, (_, i) => (i * 37) % 256);
      expect(Array.from(fromBase64(toBase64(bytes)))).toEqual(Array.from(bytes));
    }
  });

  test("a page and the whole layout fit and come back the same", () => {
    for (const file of [buildPageFile(layout, "p1"), buildLayoutFile(layout)]) {
      const text = encodeLayoutQr(file);
      expect(text).not.toBeNull();
      expect(isLayoutQr(text)).toBe(true);
      expect(JSON.parse(decodeLayoutQr(text))).toEqual(file);
      expect(parseLayoutFile(decodeLayoutQr(text), isKnown).kind).toBe(file.kind);
      const m = qrMatrix(text);
      expect(m.length).toBe(m[0].length);
    }
  });

  test("too big returns null; other codes are refused", () => {
    const huge = buildPageFile({ ...layout, pages: { ...layout.pages, p1: { ...page, root: { ...page.root,
      children: Array.from({ length: 400 }, (_, i) => ({ id: `x${i}${Math.random()}`, type: "text", props: { text: `${Math.random()}` } })) } } } }, "p1");
    expect(encodeLayoutQr(huge)).toBeNull();
    expect(isLayoutQr("https://example.com")).toBe(false);
    expect(() => decodeLayoutQr("hello")).toThrow();
  });
});

describe("QR codes for apps", () => {
  const { encodeAppQr, createAppQrCollector, parseAppQrPart, isAppQr, APP_QR_MAX_PARTS } = require("../qr.js");
  const { buildMiniAppFile, createMiniApp, parseMiniAppFile } = require("../miniApps.js");
  const { EXAMPLE_APPS } = require("../examples.generated.js");
  const { appsFromFiles } = require("../miniApps.js");

  const bigApp = () => {
    const app = createMiniApp({ name: "בדיקה", now: 1 });
    // Random-ish code so it doesn't compress to nothing: several parts.
    let code = "";
    for (let i = 0; i < 400; i++) code += `export const v${i} = ${(i * 7919) % 104729};\n`;
    return { ...app, modules: [{ name: "big", lang: "js", code }] };
  };

  test("an app splits into parts that come back in any order", () => {
    const file = buildMiniAppFile(bigApp());
    const codes = encodeAppQr(file, { id: "abc" });
    expect(codes.length).toBeGreaterThan(1);
    codes.forEach((c, i) => {
      expect(isAppQr(c)).toBe(true);
      expect(parseAppQrPart(c)).toMatchObject({ id: "abc", part: i + 1, count: codes.length });
      expect(qrMatrix(c).length).toBeGreaterThan(20);
    });
    const col = createAppQrCollector();
    const order = codes.map((_, i) => i).reverse();
    let r;
    for (const i of order) {
      r = col.add(codes[i]);
      r = col.add(codes[i]); // seen twice
    }
    expect(r.done).toBe(true);
    expect(JSON.parse(r.text)).toEqual(file);
    expect(parseMiniAppFile(r.text, isKnown).app.modules[0].name).toBe("big");
  });

  test("progress, wrong codes, and a new app starting over", () => {
    const a = encodeAppQr(buildMiniAppFile(bigApp()), { id: "aaa" });
    const b = encodeAppQr(buildMiniAppFile(bigApp()), { id: "bbb" });
    const col = createAppQrCollector();
    expect(col.add("hello")).toEqual({ wrong: true });
    expect(col.add(encodeLayoutQr(buildPageFile(layout, "p1")))).toEqual({ wrong: true });
    expect(col.add(a[0])).toEqual({ got: 1, count: a.length });
    expect(col.add(b[1])).toEqual({ got: 1, count: b.length });
    let r;
    for (const c of b) r = col.add(c);
    expect(r.done).toBe(true);
  });

  test("bad parts are refused", () => {
    expect(parseAppQrPart("BAYIT-APP:1:abc:0/3:AAAA")).toBeNull();
    expect(parseAppQrPart("BAYIT-APP:1:abc:4/3:AAAA")).toBeNull();
    expect(parseAppQrPart(`BAYIT-APP:1:abc:1/${APP_QR_MAX_PARTS + 1}:AAAA`)).toBeNull();
    expect(parseAppQrPart("BAYIT-APP:1:abc:1/2:not base64!")).toBeNull();
  });

  test("every example app fits and loads back as an app", () => {
    for (const ex of EXAMPLE_APPS) {
      const { apps } = appsFromFiles(ex.files, { name: ex.name, isKnownType: () => true });
      const codes = encodeAppQr(buildMiniAppFile(apps[0]));
      expect(codes).not.toBeNull();
      const col = createAppQrCollector();
      let r;
      for (const c of codes) r = col.add(c);
      expect(r.done).toBe(true);
      const back = appsFromFiles([{ name: "app.json", text: r.text }], { isKnownType: () => true }).apps[0];
      expect(back.name).toBe(apps[0].name);
      expect(back.modules.length).toBe(apps[0].modules.length);
    }
  });

  test("too big for codes gives null", () => {
    const app = createMiniApp({ name: "x", now: 1 });
    let code = "";
    for (let i = 0; i < 30000; i++) code += Math.random().toString(36);
    expect(encodeAppQr(buildMiniAppFile({ ...app, modules: [{ name: "r", lang: "js", code }] }))).toBeNull();
  });
});
