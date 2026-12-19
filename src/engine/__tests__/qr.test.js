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
