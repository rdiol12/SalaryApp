import {
  DEFAULT_LAYOUT,
  validateLayout,
  visibleTabPages,
  migrateLayout,
} from "../layout.js";
import { buildDataContext, readPath, resolveProps } from "../dataContext.js";
import { createActionRunner, ACTION_NAMES } from "../actions.js";

const KNOWN = new Set([
  "stack", "row", "spacer", "text",
  "calendar", "shiftList", "monthlyStats", "yearlyStats", "monthNavigator",
]);
const isKnown = (t) => KNOWN.has(t);

describe("default layout", () => {
  test("keeps the app's tab order and pages", () => {
    expect(DEFAULT_LAYOUT.tabs).toEqual(["yearly", "stats", "list", "calendar"]);
    expect(Object.keys(DEFAULT_LAYOUT.pages).sort()).toEqual(["calendar", "list", "stats", "yearly"]);
  });

  test("validates with no problems", () => {
    const { problems, usedDefault } = validateLayout(DEFAULT_LAYOUT, isKnown);
    expect(problems).toEqual([]);
    expect(usedDefault).toBe(false);
  });

  test("month navigator only on list and stats, FAB only on list, all-jobs chip only on stats", () => {
    const types = (b) => [b.type, ...(b.children || []).flatMap(types)];
    const withNav = Object.entries(DEFAULT_LAYOUT.pages)
      .filter(([, p]) => types(p.root).includes("monthNavigator"))
      .map(([id]) => id)
      .sort();
    expect(withNav).toEqual(["list", "stats"]);
    const withFab = Object.entries(DEFAULT_LAYOUT.pages).filter(([, p]) => p.fab).map(([id]) => id);
    expect(withFab).toEqual(["list"]);
    const withChip = Object.entries(DEFAULT_LAYOUT.pages).filter(([, p]) => p.allJobsChip).map(([id]) => id);
    expect(withChip).toEqual(["stats"]);
  });
});

describe("validateLayout", () => {
  test("drops unknown blocks but keeps the rest", () => {
    const raw = {
      schemaVersion: 1,
      tabs: ["home"],
      pages: {
        home: {
          root: {
            type: "stack",
            children: [
              { id: "a", type: "text", props: { text: "hi" } },
              { id: "b", type: "evil" },
              "nope",
            ],
          },
        },
      },
    };
    const { layout, problems } = validateLayout(raw, isKnown);
    expect(layout.pages.home.root.children.map((c) => c.id)).toEqual(["a"]);
    expect(problems).toHaveLength(2);
  });

  test("removes tabs that point at missing pages", () => {
    const raw = { tabs: ["x", "home"], pages: { home: { root: { type: "text" } } } };
    const { layout, problems } = validateLayout(raw, isKnown);
    expect(layout.tabs).toEqual(["home"]);
    expect(problems.join()).toMatch(/no page "x"/);
  });

  test("falls back to the default for garbage, no tabs, or a newer schema", () => {
    expect(validateLayout(null, isKnown).usedDefault).toBe(true);
    expect(validateLayout({ pages: {}, tabs: [] }, isKnown).usedDefault).toBe(true);
    expect(validateLayout({ schemaVersion: 99, tabs: ["a"], pages: { a: { root: { type: "text" } } } }, isKnown).usedDefault).toBe(true);
  });

  test("migrateLayout adds a schema version", () => {
    expect(migrateLayout({ pages: {} }).schemaVersion).toBe(1);
    expect(migrateLayout("x")).toBe(null);
  });
});

describe("visibleTabPages", () => {
  test("hides pages turned off in settings, keeps order", () => {
    const pages = visibleTabPages(DEFAULT_LAYOUT, { list: false });
    expect(pages.map((p) => p.id)).toEqual(["yearly", "stats", "calendar"]);
    expect(pages[1].tabLabel).toBe("חודשי");
  });
});

describe("data context", () => {
  const config = { jobId: "main", jobName: "עבודה", userName: "רון", monthlyGoal: "10000" };
  const monthShifts = [
    { date: "2026-12-01", totalHours: "8" },
    { date: "2026-12-02", totalHours: "6.5" },
  ];

  test("computes values only when read", () => {
    const getFilteredShifts = jest.fn(() => monthShifts);
    const data = buildDataContext({
      config,
      shifts: { "2026-12-19": { totalHours: "4" } },
      displayDate: new Date(2026, 11, 19),
      getFilteredShifts,
      now: new Date(2026, 11, 19, 12),
    });
    expect(getFilteredShifts).not.toHaveBeenCalled();
    expect(data.month.hours).toBe(14.5);
    expect(data.month.shiftCount).toBe(2);
    expect(getFilteredShifts).toHaveBeenCalledTimes(1);
    expect(data.today.hours).toBe(4);
    expect(data.goal.target).toBe(10000);
    expect(data.job.name).toBe("עבודה");
    expect(data.shift.running).toBe(false);
  });

  test("readPath and resolveProps", () => {
    const data = { month: { net: 5000 }, user: { name: "רון" } };
    expect(readPath(data, "month.net")).toBe(5000);
    expect(readPath(data, "month.nope.deeper")).toBeUndefined();
    expect(readPath(data, "constructor")).toBeUndefined();
    expect(resolveProps({ value: "=month.net", label: "נטו", raw: "==x" }, data)).toEqual({
      value: 5000,
      label: "נטו",
      raw: "=x",
    });
  });
});

describe("actions", () => {
  test("runs known actions with merged args", () => {
    const goToPage = jest.fn();
    const run = createActionRunner({ goToPage });
    run({ action: "goToPage", args: { page: "stats" } });
    expect(goToPage).toHaveBeenCalledWith({ page: "stats" });
    run("goToPage", { page: "list" });
    expect(goToPage).toHaveBeenLastCalledWith({ page: "list" });
  });

  test("ignores unknown or unavailable actions", () => {
    const warn = jest.fn();
    const run = createActionRunner({}, { warn });
    expect(run({ action: "deleteEverything" })).toBeUndefined();
    expect(run({ action: "openPayslip" })).toBeUndefined();
    expect(warn).toHaveBeenCalledTimes(2);
    expect(ACTION_NAMES).toContain("openPayslip");
  });
});

import { orderSections, allSectionsInOrder } from "../sections.js";
import {
  moveTab,
  moveBlock,
  setBlockHidden,
  moveSection,
  setSectionHidden,
  resetPage,
  findBlock,
} from "../edit.js";

describe("sections", () => {
  const ids = ["a", "b", "c", "d"];
  test("default order when nothing is set", () => {
    expect(orderSections(ids, undefined)).toEqual(ids);
  });
  test("custom order first, unknown ids ignored, new ids kept at the end", () => {
    expect(orderSections(ids, { order: ["c", "zz", "a"] })).toEqual(["c", "a", "b", "d"]);
  });
  test("hidden ones are left out but keep their place in allSectionsInOrder", () => {
    const s = { order: ["d", "c", "b", "a"], hidden: ["c"] };
    expect(orderSections(ids, s)).toEqual(["d", "b", "a"]);
    expect(allSectionsInOrder(ids, s)).toEqual(["d", "c", "b", "a"]);
  });
});

describe("layout edits", () => {
  const L = JSON.parse(JSON.stringify(DEFAULT_LAYOUT));

  test("moveTab swaps neighbours and stops at the ends", () => {
    expect(moveTab(L, "stats", -1).tabs).toEqual(["stats", "yearly", "list", "calendar"]);
    expect(moveTab(L, "yearly", -1)).toBe(L);
    expect(moveTab(L, "calendar", 1)).toBe(L);
  });

  test("moveBlock reorders a page's blocks without touching the input", () => {
    const next = moveBlock(L, "list", "list-shifts", -1);
    expect(next.pages.list.root.children.map((c) => c.id)).toEqual(["list-shifts", "list-month-nav"]);
    expect(L.pages.list.root.children[0].id).toBe("list-month-nav");
  });

  test("setBlockHidden hides and shows, never the page root", () => {
    const hidden = setBlockHidden(L, "list", "list-month-nav", true);
    expect(findBlock(hidden.pages.list.root, "list-month-nav").hidden).toBe(true);
    const shown = setBlockHidden(hidden, "list", "list-month-nav", false);
    expect(findBlock(shown.pages.list.root, "list-month-nav").hidden).toBeUndefined();
    expect(setBlockHidden(L, "calendar", "calendar-root", true).pages.calendar.root.hidden).toBeUndefined();
  });

  test("moveSection and setSectionHidden write the block's sections prop", () => {
    const ids = ["net", "hours", "goal"];
    let next = moveSection(L, "stats", "stats-monthly", ids, "goal", -1);
    expect(findBlock(next.pages.stats.root, "stats-monthly").props.sections.order).toEqual(["net", "goal", "hours"]);
    next = setSectionHidden(next, "stats", "stats-monthly", "net", true);
    const props = findBlock(next.pages.stats.root, "stats-monthly").props;
    expect(props.sections).toEqual({ order: ["net", "goal", "hours"], hidden: ["net"] });
    expect(orderSections(ids, props.sections)).toEqual(["goal", "hours"]);
  });

  test("edited layouts still validate", () => {
    let next = moveTab(L, "list", 1);
    next = setSectionHidden(next, "calendar", "calendar-root", "legend", true);
    expect(validateLayout(next, isKnown).problems).toEqual([]);
  });

  test("resetPage puts one page back", () => {
    const changed = setSectionHidden(L, "yearly", "yearly-root", "total", true);
    const reset = resetPage(changed, DEFAULT_LAYOUT, "yearly");
    expect(reset.pages.yearly).toEqual(DEFAULT_LAYOUT.pages.yearly);
  });
});
