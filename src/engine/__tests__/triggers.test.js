jest.mock("@react-native-async-storage/async-storage", () => ({ getItem: jest.fn(), setItem: jest.fn() }));
jest.mock("react-native", () => ({ Alert: { alert: jest.fn() }, Platform: { OS: "ios" } }));
import { findEventScripts, isNewMonth } from "../scripts/triggers.js";

const layout = {
  tabs: ["a", "b"],
  pages: {
    a: { root: { id: "ra", type: "scroll", children: [
      { id: "s1", type: "script", props: { mode: "event", on: "shiftEnd", code: "return 1" } },
      { id: "s2", type: "script", props: { mode: "event", code: "return 2" } }, // no event chosen: shiftEnd
      { id: "s3", type: "script", props: { mode: "button", code: "return 3" } },
      { id: "c", type: "card", children: [{ id: "s4", type: "script", props: { mode: "event", on: "appOpen", code: "x" } }] },
    ] } },
    b: { root: { id: "rb", type: "scroll", children: [
      { id: "s5", type: "script", hidden: true, props: { mode: "event", on: "shiftEnd", code: "x" } },
    ] } },
    off: { root: { id: "ro", type: "scroll", children: [{ id: "s6", type: "script", props: { mode: "event", on: "shiftEnd", code: "x" } }] } },
  },
};

test("finds event scripts in every tab, skipping hidden ones", () => {
  expect(findEventScripts(layout, "shiftEnd").map((s) => s.block.id)).toEqual(["s1", "s2"]);
  expect(findEventScripts(layout, "appOpen").map((s) => s.block.id)).toEqual(["s4"]);
  expect(findEventScripts(layout, "monthStart")).toEqual([]);
});

test("a new month needs an earlier launch to compare with", () => {
  expect(isNewMonth(null, "2026-12")).toBe(false);
  expect(isNewMonth("2026-12", "2026-12")).toBe(false);
  expect(isNewMonth("2026-11", "2026-12")).toBe(true);
});
