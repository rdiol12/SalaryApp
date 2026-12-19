import { DEFAULT_LAYOUT } from "../layout.js";
import {
  buildLayoutFile,
  buildPageFile,
  parseLayoutFile,
  describeLayoutFile,
  addImportedPages,
  extraPages,
  layoutFileName,
  LayoutFileError,
} from "../share.js";

const KNOWN = new Set([
  "stack", "row", "spacer", "text", "calendar", "shiftList", "monthlyStats", "yearlyStats",
  "monthNavigator", "scroll", "card", "statCard", "progress", "button", "divider", "script",
]);
const isKnown = (t) => KNOWN.has(t);

const myPage = {
  title: "הבית שלי",
  tabLabel: "הבית",
  icon: "home-outline",
  activeIcon: "home",
  root: {
    id: "p1-root",
    type: "scroll",
    children: [
      { id: "b1", type: "statCard", props: { label: "נטו", value: "=month.net" } },
      { id: "b2", type: "card", children: [{ id: "b3", type: "script", props: { mode: "button", code: "return 1" } }] },
      { id: "b4", type: "hologram" },
    ],
  },
};
const layout = { ...DEFAULT_LAYOUT, pages: { ...DEFAULT_LAYOUT.pages, p1: myPage }, tabs: [...DEFAULT_LAYOUT.tabs, "p1"] };
const now = new Date(2026, 11, 19, 10, 0);

describe("layout files", () => {
  test("a whole layout round-trips", () => {
    const file = buildLayoutFile(layout, now);
    const parsed = parseLayoutFile(JSON.stringify(file), isKnown);
    expect(parsed.kind).toBe("layout");
    expect(parsed.layout.tabs).toEqual(layout.tabs);
    expect(parsed.summary.pages).toBe(5);
    expect(parsed.summary.scripts).toBe(1);
    expect(parsed.problems).toEqual(['pages.p1.b4: unknown block type "hologram"']);
    expect(layoutFileName(file, now)).toBe("salary-screens-2026-12-19.json");
  });

  test("one page round-trips, dropping unknown blocks", () => {
    const file = buildPageFile(layout, "p1", now);
    const parsed = parseLayoutFile(JSON.stringify(file), isKnown);
    expect(parsed.kind).toBe("page");
    expect(parsed.page.title).toBe("הבית שלי");
    expect(parsed.page.root.children.map((b) => b.id)).toEqual(["b1", "b2"]);
    expect(parsed.summary).toMatchObject({ pages: 1, blocks: 3, scripts: 1 });
    expect(describeLayoutFile(parsed)).toMatch(/סקריפט אחד/);
    expect(layoutFileName(file, now)).toBe("salary-page-2026-12-19.json");
  });

  test("a bare layout object is accepted", () => {
    expect(parseLayoutFile(JSON.stringify(layout), isKnown).kind).toBe("layout");
  });

  test("bad files give a Hebrew error", () => {
    expect(() => parseLayoutFile("not json", isKnown)).toThrow(LayoutFileError);
    expect(() => parseLayoutFile(JSON.stringify({ hello: 1 }), isKnown)).toThrow(LayoutFileError);
    expect(() => parseLayoutFile(JSON.stringify({ shifts: {}, config: {} }), isKnown)).toThrow("זה לא קובץ מסכים");
    const newer = { ...buildLayoutFile(layout, now), schemaVersion: 99 };
    expect(() => parseLayoutFile(JSON.stringify(newer), isKnown)).toThrow("גרסה חדשה");
    const empty = { ...buildPageFile(layout, "p1", now), page: { title: "x", root: { type: "hologram" } } };
    expect(() => parseLayoutFile(JSON.stringify(empty), isKnown)).toThrow(LayoutFileError);
  });

  test("imported pages get new page and block ids", () => {
    let n = 0;
    const ids = { page: () => `pnew${n++}`, block: () => `bnew${n++}` };
    const { layout: next, pageIds } = addImportedPages(layout, [myPage], ids);
    expect(pageIds).toEqual(["pnew0"]);
    expect(next.tabs.slice(-2)).toEqual(["p1", "pnew0"]);
    const copy = next.pages.pnew0;
    expect(copy.title).toBe("הבית שלי");
    expect(copy.root.id).toBe("bnew1");
    expect(copy.root.children[1].children[0].id).toMatch(/^bnew/);
    expect(layout.pages.p1.root.id).toBe("p1-root"); // original untouched
  });

  test("extraPages lists only pages the app doesn't ship with", () => {
    expect(extraPages(layout, DEFAULT_LAYOUT)).toEqual([myPage]);
  });
});
