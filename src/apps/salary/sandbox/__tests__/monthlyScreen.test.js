/**
 * The monthly summary running in the sandbox (plan phase 4): the cards as
 * the main app works them out, and the screen drawn from them with the
 * phone's runtime.
 * @jest-environment node
 */
jest.mock("react-native", () => ({ Platform: { OS: "ios" }, Appearance: { setColorScheme() {}, getColorScheme: () => "light" }, StyleSheet: { flatten: (s) => s } }));
import { SANDBOX_HTML, LANG_SOURCES } from "../../../../bayit/engine/scripts/sandboxHtml.js";
import { treeKeeper } from "../../../../bayit/engine/react/treePatch.js";
import { SALARY_SCREENS } from "../screens.generated.js";
import { monthlyScreenData } from "../monthlyData.js";
import { migrateConfig, getJobConfig, createJob, MAIN_JOB_ID } from "../../utils/jobs.js";
import { calculateNetSalary } from "../../utils/calculations.js";

const IDS = ["net", "hours", "allJobs", "predictor", "comparison", "goal", "charts", "payslip", "employer"];
const base = { creditPoints: "2.25", employmentType: "hourly", hourlyRate: "50", travelDaily: "20", salaryStartDay: "1", salaryEndDay: "31", isBreakDeducted: false, pensionRate: "0.06", monthlyGoal: "8000" };
const shift = (date, hours = 8, extra = {}) => ({ date, type: "עבודה", totalHours: String(hours), hourlyPercent: "100", bonus: "0", startTime: "08:00", endTime: "16:00", ...extra });
const withEarned = (list) => list.map((s) => ({ ...s, earned: Number(s.totalHours) * 50 + 20 }));

const DEC = withEarned([shift("2026-12-01"), shift("2026-12-02", 10), shift("2026-12-06"), shift("2026-12-09", 9), shift("2026-12-12", 6, { type: "שבת" })]);
const NOV = withEarned([shift("2026-11-03"), shift("2026-11-04")]);
const byDate = (list) => Object.fromEntries(list.map((s) => [s.date, s]));

const single = (extra = {}) => {
  const full = migrateConfig(base);
  const config = getJobConfig(full);
  return monthlyScreenData({
    monthlyShifts: DEC,
    shifts: byDate([...DEC, ...NOV]),
    config,
    fullConfig: full,
    shiftsByJob: { [MAIN_JOB_ID]: byDate([...DEC, ...NOV]) },
    displayDate: new Date(2026, 11, 20),
    calculateEarned: (d, s) => Number(s.totalHours) * 50 + 20,
    sectionIds: IDS,
    now: new Date(2026, 11, 20),
    ...extra,
  });
};

describe("monthly screen data", () => {
  test("one job: the same net, payslip and employer numbers as the old screen", () => {
    const d = single();
    const stats = calculateNetSalary(DEC, getJobConfig(migrateConfig(base)), "2026-12");
    expect(d.mode).toBe("month");
    expect(d.cards.net.value).toBe(`₪${Math.round(stats.net).toLocaleString()}`);
    expect(d.cards.net.quick.map((q) => q.value)).toEqual(["5", String(stats.totalHours)]);
    expect(d.cards.hours).toBeNull();
    expect(d.cards.allJobs).toBeNull();
    expect(d.cards.payslip.rows[0]).toEqual({ label: "שכר ברוטו", value: `₪${Math.round(stats.gross).toLocaleString()}` });
    expect(d.cards.payslip.tax.title).toMatch(/מדרגת מס נוכחית/);
    expect(d.cards.comparison.items[0].icon).toBe("trending-up");
    expect(d.cards.goal.meta[0]).toBe("ימים נותרו: 12");
    expect(d.cards.charts.line.labels).toEqual(["11/29", "12/06"]);
    expect(d.cards.charts.pie.map((p) => p.count)).toEqual([4, 1]);
    expect(d.sections).toEqual(IDS);
  });

  test("a global job gets the hours card", () => {
    const full = migrateConfig({ ...base, employmentType: "global", monthlySalary: "12000", standardMonthlyHours: "182" });
    const d = single({ config: getJobConfig(full), fullConfig: full });
    expect(d.cards.hours.bars[0].label).toBe("שעות (כולל חופשה ומחלה) מתוך שעות התקן");
  });

  test("no shifts: the empty note", () => {
    const d = single({ monthlyShifts: [] });
    expect(d.mode).toBe("empty");
    expect(d.empty.title).toBe("אין נתונים למחזור זה");
  });

  test("all jobs together", () => {
    const full = migrateConfig(base);
    const second = createJob({ name: "ערב", settings: { hourlyRate: "40", salaryStartDay: "1", salaryEndDay: "31" } });
    full.jobs.push(second);
    const d = single({
      fullConfig: full,
      shiftsByJob: { [MAIN_JOB_ID]: byDate(DEC), [second.id]: byDate([shift("2026-12-03", 4)]) },
      allJobs: true,
    });
    expect(d.mode).toBe("all");
    expect(d.cards.allJobs.jobs[1].name).toBe("ערב");
    expect(d.cards.allJobs.jobs).toHaveLength(2);
    expect(d.cards.employer.rows).toHaveLength(2);
    expect(d.cards.payslip).toBeUndefined();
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
  send({ type: "start", code: SALARY_SCREENS.monthly, data: { screen }, appStore: {}, modules: [] });
};

describe("monthly summary in the sandbox", () => {
  test("draws every card and the payslip button opens the full payslip", async () => {
    const d = single();
    start(d);
    await wait();
    expect(out.find((m) => m.type === "error")).toBeUndefined();
    const tree = lastTree();
    const t = texts(tree);
    expect(t).toEqual(expect.arrayContaining(["סיכום שכר חודשי", d.cards.net.value, "יעד חודשי", "פירוט תלוש (משוער)", "הפרשות מעסיק", "שכר שבועי"]));
    expect(all(tree, (n) => n.type === "Svg").length).toBeGreaterThanOrEqual(3);
    const btn = all(tree, (n) => n.type === "TouchableOpacity" && texts(n.children).includes("צפה בסימולציית תלוש מלאה"))[0];
    send({ type: "event", h: `${btn.id}:onPress`, args: [] });
    await wait();
    expect(out.filter((m) => m.type === "actions").flatMap((m) => m.actions)).toEqual([{ action: "openPayslip", args: {} }]);
  });

  test("all jobs: a job's rows open with a tap", async () => {
    const full = migrateConfig(base);
    const second = createJob({ name: "ערב", settings: { hourlyRate: "40", salaryStartDay: "1", salaryEndDay: "31" } });
    full.jobs.push(second);
    start(single({ fullConfig: full, shiftsByJob: { [MAIN_JOB_ID]: byDate(DEC), [second.id]: byDate([shift("2026-12-03", 4)]) }, allJobs: true }));
    await wait();
    expect(out.find((m) => m.type === "error")).toBeUndefined();
    expect(texts(lastTree())).not.toContain("מתוכם נסיעות");
    const toggle = all(lastTree(), (n) => n.type === "TouchableOpacity" && texts(n.children).includes("הצג פירוט"))[0];
    send({ type: "event", h: `${toggle.id}:onPress`, args: [] });
    await wait();
    expect(texts(lastTree())).toContain("מתוכם נסיעות");
  });

  test("an empty month draws the note", async () => {
    start(single({ monthlyShifts: [] }));
    await wait();
    expect(out.find((m) => m.type === "error")).toBeUndefined();
    expect(texts(lastTree())).toContain("אין נתונים למחזור זה");
  });
});
