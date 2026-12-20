/**
 * The payslip simulation running in the sandbox (plan phase 4): the same
 * numbers as the old sheet, and the sheet drawn from them with the phone's
 * runtime.
 * @jest-environment node
 */
jest.mock("react-native", () => ({ Platform: { OS: "ios" }, Appearance: { setColorScheme() {}, getColorScheme: () => "light" }, StyleSheet: { flatten: (s) => s } }));
import { SANDBOX_HTML, LANG_SOURCES } from "../../../../bayit/engine/scripts/sandboxHtml.js";
import { treeKeeper } from "../../../../bayit/engine/react/treePatch.js";
import { SALARY_SCREENS } from "../screens.generated.js";
import { payslipScreenData } from "../payslipData.js";
import { payslipFigures, payslipHtml } from "../../utils/payslip.js";
import { migrateConfig, getJobConfig } from "../../utils/jobs.js";
import { calculateNetSalary } from "../../utils/calculations.js";

const config = { ...getJobConfig(migrateConfig({ employmentType: "hourly", hourlyRate: "50", travelDaily: "20", creditPoints: "2.25", salaryStartDay: "1", salaryEndDay: "31" })), userName: "ישראל ישראלי" };
const shift = (date, hours, type = "עבודה") => ({ date, type, totalHours: String(hours), hourlyPercent: "100", startTime: "08:00", endTime: "16:00", earned: hours * 50 + 20 });
const SHIFTS = [shift("2026-12-01", 8), shift("2026-12-02", 11), shift("2026-12-03", 8, "חופש"), shift("2026-12-06", 8, "מחלה")];
const data = (extra = {}) => payslipScreenData({ visible: true, openKey: 1, shifts: SHIFTS, config, displayDate: new Date(2026, 11, 20), pocket: true, today: new Date(2026, 11, 20), ...extra });

describe("payslip numbers", () => {
  test("the same net, rows and totals as the old sheet", () => {
    const d = data();
    const stats = calculateNetSalary(SHIFTS, config, "2026-12");
    expect(d.hero.net).toBe(`₪${Math.round(stats.net).toLocaleString()}`);
    expect(d.hero.month).toBe("תלוש משכורת לחודש 12/2026");
    expect(d.hero.badges.map((b) => b.label)).toEqual(["משמרות", "שעות", "חופשה", "מחלה"]);
    const income = d.sections[0].rows.map((r) => r.label);
    expect(income).toEqual(expect.arrayContaining(["שכר יסוד", "שעות נוספות 125%", "נסיעות", "ימי חופשה", "ימי מחלה"]));
    expect(d.sections[1].rows[0].label).toBe("מס הכנסה");
    expect(d.sections[3].rows[0]).toEqual({ label: "שם העובד", value: "ישראל ישראלי" });
    expect(d.pocket.amount).toBe(String(Math.round(stats.net)));
    expect(data({ pocket: false }).pocket).toBeNull();
  });

  test("the full payslip page", () => {
    const html = payslipHtml(payslipFigures({ shifts: SHIFTS, config, displayDate: new Date(2026, 11, 20) }), config);
    expect(html).toMatch(/תלוש משכורת לחודש 12\/2026/);
    expect(html).toMatch(/ישראל ישראלי/);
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
const button = (tree, label) => all(tree, (n) => n.type === "TouchableOpacity" && texts(n.children).includes(label))[0];
const actions = () => out.filter((m) => m.type === "actions").flatMap((m) => m.actions);

describe("payslip in the sandbox", () => {
  test("summary and sections; a section opens; the buttons ask the main app", async () => {
    const d = data();
    out = [];
    send({ type: "start", code: SALARY_SCREENS.payslip, data: { screen: d }, appStore: {}, modules: [] });
    await wait();
    expect(out.find((m) => m.type === "error")).toBeUndefined();
    let tree = lastTree();
    expect(texts(tree)).toEqual(expect.arrayContaining(["תלוש שכר", d.hero.net, "הכנסות", "ניכויים", "הפרשות מעסיק", "פרטי העובד", "שליחת המשכורת ל־PocketFlow"]));
    expect(texts(tree)).not.toContain("שכר יסוד");
    send({ type: "event", h: `${button(tree, "הכנסות").id}:onPress`, args: [] });
    await wait();
    tree = lastTree();
    expect(texts(tree)).toContain("שכר יסוד");
    send({ type: "event", h: `${button(tree, "תלוש מלא").id}:onPress`, args: [] });
    send({ type: "event", h: `${button(tree, "ייצוא לאקסל").id}:onPress`, args: [] });
    send({ type: "event", h: `${button(tree, "שליחה").id}:onPress`, args: [] });
    await wait();
    expect(actions()).toEqual([
      { action: "payslipOpen", args: {} },
      { action: "payslipExcel", args: {} },
      { action: "payslipPocket", args: { amount: d.pocket.amount } },
    ]);
  });
});
