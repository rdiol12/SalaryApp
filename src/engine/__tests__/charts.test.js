import { netByWeek, buildDataContext } from "../dataContext.js";
import { TEMPLATES } from "../templates.js";
import { cleanBlock } from "../layout.js";
import { runFormula } from "../formula.js";

const KNOWN = new Set(["scroll", "card", "statCard", "progress", "button", "divider", "text", "script", "chart"]);

describe("chart series", () => {
  test("net by week splits the month's net by each week's pay", () => {
    const shifts = [
      { date: "2026-12-01", earned: 100, totalHours: 2 }, // Tue, week of Nov 29
      { date: "2026-12-03", earned: 100, totalHours: 2 },
      { date: "2026-12-07", earned: 200, totalHours: 4 }, // Mon, week of Dec 6
    ];
    expect(netByWeek(shifts, 1000)).toEqual([
      { label: "1-3", value: 500, hours: 4 },
      { label: "7", value: 500, hours: 4 },
    ]);
    expect(netByWeek([], 1000)).toEqual([]);
  });

  test("year.byMonth has 12 months ending with the month on screen", () => {
    const data = buildDataContext({ displayDate: new Date(2026, 11, 15), getFilteredShifts: () => [] });
    expect(data.year.byMonth.map((m) => m.label)).toEqual(["1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12"]);
    expect(data.year.net).toBe(0);
  });
});

describe("templates", () => {
  test("every template builds valid blocks", () => {
    for (const tp of TEMPLATES) {
      const built = tp.build();
      const root = tp.kind === "page" ? built.root : { ...built, id: "x" };
      const problems = [];
      expect(cleanBlock(root, (t) => KNOWN.has(t), problems)).toBeTruthy();
      expect(problems).toEqual([]);
    }
  });

  test("conditional colors in templates are valid formulas", () => {
    const data = { goal: { target: 100, remaining: 0, progress: 100 }, month: { net: 4000 } };
    const colors = [];
    const walk = (b) => {
      for (const k of ["color", "bg"]) if (String(b.props?.[k] || "").startsWith("=")) colors.push(b.props[k]);
      (b.children || []).forEach(walk);
    };
    TEMPLATES.forEach((tp) => walk(tp.kind === "page" ? tp.build().root : tp.build()));
    expect(colors.length).toBeGreaterThan(3);
    for (const c of colors) {
      const r = runFormula(c.slice(1), data);
      expect(r.error).toBeFalsy();
      expect(["green", "red", "orange", "accent"]).toContain(r.value);
    }
  });
});

test("template scripts are valid JavaScript", () => {
  for (const tp of TEMPLATES) {
    const b = tp.kind === "block" ? tp.build() : null;
    if (b?.type === "script") expect(() => new Function("api", b.props.code)).not.toThrow();
  }
});
