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
    expect(SANDBOX_HTML).not.toMatch(/connect-src/);
  });
});
