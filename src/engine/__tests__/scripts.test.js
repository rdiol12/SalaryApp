import { buildScriptData, scriptActionsToRun, resultToBlock } from "../scripts/runtime.js";
import { buildDataContext } from "../dataContext.js";
import { SANDBOX_HTML } from "../scripts/sandboxHtml.js";
import { ACTION_NAMES } from "../actions.js";

const known = new Set(["text", "statCard", "stack", "row", "card", "button", "scroll", "script"]);
const isKnown = (t) => known.has(t);

describe("script data", () => {
  test("plain values, month shifts, all shifts, settings and jobs", () => {
    const monthShifts = [{ date: "2026-12-01", totalHours: "8" }];
    const data = buildDataContext({
      config: { monthlyGoal: "1000", jobName: "משרד", userName: "x" },
      shifts: { "2026-12-01": { totalHours: "8" } },
      displayDate: new Date(2026, 11, 5),
      getFilteredShifts: () => monthShifts,
    });
    const out = buildScriptData(data, {
      shifts: { "2026-12-01": { totalHours: "8" } },
      config: { monthlyGoal: "1000" },
      jobs: [{ id: "main", name: "משרד", settings: { secret: 1 } }],
    });
    expect(out.month.hours).toBe(8);
    expect(out.month.key).toBe("2026-12");
    expect(out.month.shifts).toEqual(monthShifts);
    expect(out.goal.target).toBe(1000);
    expect(out.shifts["2026-12-01"].totalHours).toBe("8");
    expect(out.settings.monthlyGoal).toBe("1000");
    expect(out.jobs).toEqual([{ id: "main", name: "משרד" }]);
    expect(() => JSON.stringify(out)).not.toThrow();
  });
});

describe("script actions", () => {
  test("setSetting calls merge into one setSettings, bad entries dropped", () => {
    const run = scriptActionsToRun([
      { action: "saveShift", args: { date: "2026-12-01", shift: {} } },
      { action: "setSetting", args: { key: "monthlyGoal", value: "9000" } },
      { action: "setSetting", args: { key: "userName", value: "רון" } },
      { action: "setSetting", args: { value: "no key" } },
      { nope: true },
      { action: "goToPage", args: { page: "stats" } },
    ]);
    expect(run).toEqual([
      { action: "saveShift", args: { date: "2026-12-01", shift: {} } },
      { action: "goToPage", args: { page: "stats" } },
      { action: "setSettings", args: { values: { monthlyGoal: "9000", userName: "רון" } } },
    ]);
    for (const a of run) expect(ACTION_NAMES).toContain(a.action);
  });
});

describe("script results", () => {
  test("nothing, text, and numbers", () => {
    expect(resultToBlock(null, isKnown)).toBe(null);
    expect(resultToBlock(42, isKnown, "s")).toEqual({ id: "s", type: "text", props: { text: "42" } });
    expect(resultToBlock({ a: 1 }, isKnown, "s").props.text).toBe('{"a":1}');
  });

  test("one block, a list of blocks, unknown and nested scripts dropped", () => {
    const one = resultToBlock({ type: "statCard", props: { value: 5 } }, isKnown, "s");
    expect(one).toMatchObject({ id: "s.0", type: "statCard", props: { value: 5 } });
    const many = resultToBlock(
      [
        { type: "text", props: { text: "a" } },
        { type: "evil" },
        { type: "row", children: [{ type: "script", props: { code: "x" } }, { type: "text" }] },
      ],
      isKnown,
      "s",
    );
    expect(many.type).toBe("stack");
    expect(many.children.map((c) => c.type)).toEqual(["text", "row"]);
    expect(many.children[1].children.map((c) => c.type)).toEqual(["text"]);
    expect(resultToBlock([{ type: "script" }], isKnown)).toBe(null);
  });
});

describe("sandbox page", () => {
  test("blocks all network with its content security policy", () => {
    expect(SANDBOX_HTML).toMatch(/default-src 'none'/);
    // Only data: (Python's bundled WebAssembly), never a network address.
    const csp = SANDBOX_HTML.match(/Content-Security-Policy" content="([^"]+)"/)[1];
    const connect = csp.split(";").map((p) => p.trim()).filter((p) => p.startsWith("connect-src"));
    expect(connect).toEqual(["connect-src data:"]);
    expect(csp).not.toMatch(/https?:|\*/);
  });
});

describe("script safeguards", () => {
  const { reviewScriptActions, BULK_SHIFT_LIMIT } = require("../scripts/runtime.js");
  const shifts = { "2026-12-01": { type: "עבודה" }, "2026-12-02": { type: "עבודה" } };
  const save = (date) => ({ action: "saveShift", args: { date, shift: {} } });

  test("one new shift: no confirm, but it changes data", () => {
    const r = reviewScriptActions([save("2026-12-19")], shifts);
    expect(r).toMatchObject({ added: 1, needsConfirm: false, changesData: true });
    expect(r.lines).toEqual([["להוסיף משמרת אחת"]]);
  });

  test("deleting or replacing a shift asks first", () => {
    expect(reviewScriptActions([{ action: "deleteShift", args: { date: "2026-12-01" } }], shifts).needsConfirm).toBe(true);
    const r = reviewScriptActions([save("2026-12-02")], shifts);
    expect(r.needsConfirm).toBe(true);
    expect(r.lines).toEqual([["לשנות משמרת קיימת אחת"]]);
  });

  test("more than the bulk limit asks first", () => {
    const many = Array.from({ length: BULK_SHIFT_LIMIT + 1 }, (_, i) => save(`2026-11-1${i}`));
    const r = reviewScriptActions(many, shifts);
    expect(r.needsConfirm).toBe(true);
    expect(r.lines).toEqual([["להוסיף {0} משמרות", BULK_SHIFT_LIMIT + 1]]);
  });

  test("settings only: backup but no confirm; navigation changes nothing", () => {
    const r = reviewScriptActions([{ action: "setSettings", args: { values: { monthlyGoal: "1" } } }], shifts);
    expect(r).toMatchObject({ needsConfirm: false, changesData: true, lines: [["לשנות הגדרות: {0}", "monthlyGoal"]] });
    expect(reviewScriptActions([{ action: "goToPage", args: { page: "stats" } }], shifts).changesData).toBe(false);
  });
});
