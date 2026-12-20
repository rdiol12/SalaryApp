/**
 * The yearly summary running in the sandbox (plan phase 4): the cards as
 * the main app works them out, and the screen drawn from them with the
 * phone's runtime.
 * @jest-environment node
 */
jest.mock("react-native", () => ({ Platform: { OS: "ios" }, Appearance: { setColorScheme() {}, getColorScheme: () => "light" }, StyleSheet: { flatten: (s) => s } }));
import { SANDBOX_HTML, LANG_SOURCES } from "../../../../bayit/engine/scripts/sandboxHtml.js";
import { treeKeeper } from "../../../../bayit/engine/react/treePatch.js";
import { SALARY_SCREENS } from "../screens.generated.js";
import { yearlyScreenData, yearlyMonthSummary } from "../yearlyData.js";
import { computeYearlyStats } from "../../utils/yearlyStats.js";
import { migrateConfig, getJobConfig, MAIN_JOB_ID } from "../../utils/jobs.js";

const IDS = ["year", "total", "taxRefund", "netByMonth", "monthDetails"];
const base = { creditPoints: "2.25", employmentType: "hourly", hourlyRate: "50", travelDaily: "20", salaryStartDay: "1", salaryEndDay: "31", isBreakDeducted: false, pensionRate: "0.06" };
const shift = (hours = 8) => ({ type: "עבודה", totalHours: String(hours), hourlyPercent: "100", bonus: "0", startTime: "08:00", endTime: "16:00" });
const SHIFTS = {
  "2026-03-02": shift(),
  "2026-03-03": shift(10),
  "2026-11-04": shift(),
  "2026-12-01": shift(),
  "2026-12-02": shift(9),
  "2025-06-01": shift(),
};
const earned = (d, s) => Number(s.totalHours) * 50 + 20;

const data = (extra = {}) => {
  const full = migrateConfig(base);
  return yearlyScreenData({
    shifts: SHIFTS,
    config: getJobConfig(full),
    fullConfig: full,
    shiftsByJob: { [MAIN_JOB_ID]: SHIFTS },
    year: 2026,
    calculateEarned: earned,
    sectionIds: IDS,
    now: new Date(2026, 11, 20),
    ...extra,
  });
};

describe("yearly screen data", () => {
  test("the same totals and months as the old screen", () => {
    const d = data();
    const old = computeYearlyStats(SHIFTS, getJobConfig(migrateConfig(base)), 2026, earned);
    expect(d.year.label).toBe("2026");
    expect(d.year.arrows.map((a) => a.offset)).toEqual([1, -1]);
    expect(d.cards.total.net).toBe(`₪${old.yearlyTotals.net.toLocaleString()}`);
    expect(d.cards.total.stats.map((s) => s.value)[2]).toBe("5");
    expect(d.cards.total.best).toMatch(/^החודש הכי טוב: /);
    expect(d.cards.netByMonth.rows).toHaveLength(12);
    expect(d.cards.netByMonth.rows[0]).toMatchObject({ label: "דצמבר", current: true, hasData: true });
    expect(d.cards.netByMonth.rows[1].hasData).toBe(true);
    expect(d.cards.netByMonth.rows[2].amount).toBe("-");
    expect(d.cards.monthDetails.months.map((m) => m.month)).toEqual([11, 10, 2]);
    expect(d.cards.monthDetails.empty).toBeNull();
    expect(d.cards.taxRefund.title).toBe("הערכת החזר מס שנתי");
    expect(d.sections).toEqual(IDS);
  });

  test("a year with no shifts shows the empty note", () => {
    const d = data({ year: 2024 });
    expect(d.cards.monthDetails.months).toEqual([]);
    expect(d.cards.monthDetails.empty).toBe("אין נתונים לשנת 2024");
    expect(d.cards.total.best).toBeNull();
    expect(d.cards.taxRefund).toBeNull();
  });

  test("the share button's month summary", () => {
    const s = yearlyMonthSummary({ shifts: SHIFTS, config: getJobConfig(migrateConfig(base)), year: 2026, month: 2, calculateEarned: earned });
    expect(s.shiftCount).toBe(2);
  });
});

const src = SANDBOX_HTML.slice(SANDBOX_HTML.indexOf("function sessionMain()"), SANDBOX_HTML.indexOf("  var sessionUrls"));
let out = [];
const keeper = treeKeeper();
beforeAll(() => {
  globalThis.self = globalThis;
  globalThis.location = { href: "file:///sandbox" };
  globalThis.__sandboxLangs = {};
  globalThis.__installLang = (lang) => {
    if (globalThis.__sandboxLangs[lang]) return;
    (0, eval)(LANG_SOURCES[lang]);
  };
  globalThis.postMessage = (m) => {
    keeper.take(m);
    out.push(JSON.parse(JSON.stringify(m)));
  };
  // eslint-disable-next-line no-new-func
  new Function(`${src}; sessionMain();`)();
});
afterEach(() => globalThis.onmessage({ data: { type: "stop" } }));

const wait = (ms = 60) => new Promise((r) => setTimeout(r, ms));
const send = (m) => globalThis.onmessage({ data: m });
const lastTree = () => keeper.tree();
const all = (nodes, pred, acc = []) => {
  for (const n of nodes || []) {
    if (n && typeof n === "object") {
      if (pred(n)) acc.push(n);
      all(n.children, pred, acc);
    }
  }
  return acc;
};
const texts = (nodes) => all(nodes, (n) => n.type === "Text").map((n) => (n.children || [n.props?.__text]).join(""));
const start = (screen) => {
  out = [];
  send({ type: "start", code: SALARY_SCREENS.yearly, data: { screen }, appStore: {}, modules: [] });
};
const actions = () => out.filter((m) => m.type === "actions").flatMap((m) => m.actions);

describe("yearly summary in the sandbox", () => {
  test("draws every card; the arrows and share buttons ask the main app", async () => {
    const d = data();
    start(d);
    await wait();
    expect(out.find((m) => m.type === "error")).toBeUndefined();
    const tree = lastTree();
    expect(texts(tree)).toEqual(expect.arrayContaining(["2026", d.cards.total.net, "נטו לפי חודש", "פירוט חודשי", "הערכת החזר מס שנתי", "דצמבר 2026"]));
    const icon = (name) => all(tree, (n) => n.type === "TouchableOpacity" && all(n.children, (c) => c.type === "Icon" && c.props.name === name).length)[0];
    send({ type: "event", h: `${icon("chevron-back").id}:onPress`, args: [] });
    send({ type: "event", h: `${icon("share-social-outline").id}:onPress`, args: [] });
    await wait();
    expect(actions()).toEqual([
      { action: "yearlyYear", args: { offset: 1 } },
      { action: "yearlyShare", args: { month: 11 } },
    ]);
  });

  test("an empty year draws the note", async () => {
    start(data({ year: 2024 }));
    await wait();
    expect(out.find((m) => m.type === "error")).toBeUndefined();
    expect(texts(lastTree())).toContain("אין נתונים לשנת 2024");
  });
});
