/**
 * The settings sheet running in the sandbox (plan phase 4): the main app
 * keeps the draft with the old sheet's rules, and the screen is drawn from
 * it with the phone's runtime.
 * @jest-environment node
 */
jest.mock("react-native", () => ({ Platform: { OS: "ios" }, Appearance: { setColorScheme() {}, getColorScheme: () => "light" }, StyleSheet: { flatten: (s) => s } }));
import { SANDBOX_HTML, LANG_SOURCES } from "../../../../bayit/engine/scripts/sandboxHtml.js";
import { treeKeeper } from "../../../../bayit/engine/react/treePatch.js";
import { SALARY_SCREENS } from "../screens.generated.js";
import { newSettingsDraft, applySettingsOp, settingsChecks, settingsScreenData, jobErrorsOf } from "../settingsForm.js";
import { migrateConfig, getJobConfig, getJobs } from "../../utils/jobs.js";

const FULL = migrateConfig({ userName: "ישראל ישראלי", employmentType: "hourly", hourlyRate: "50", travelDaily: "20", creditPoints: "2.25", salaryStartDay: "1", salaryEndDay: "31", salaryCycleEndOfMonth: true });
const DATE = new Date(2026, 11, 20);
const apply = (draft, ...ops) => ops.reduce((d, op) => applySettingsOp(d, op, { displayDate: DATE }), draft);
const cfg = (draft) => settingsChecks(draft).config;
const part = (d, key) => d.parts.find((p) => p.key === key);

describe("settings draft", () => {
  test("fields, the salary cycle days and the pension percent", () => {
    let d = apply(newSettingsDraft(FULL), { op: "field", key: "hourlyRate", value: "55" }, { op: "cycle", mode: "dates" });
    expect(cfg(d).hourlyRate).toBe("55");
    expect([cfg(d).salaryStartDay, cfg(d).salaryEndDay]).toEqual(["25", "24"]);
    d = apply(d, { op: "cycleDay", key: "salaryStartDay", value: "10" });
    expect([cfg(d).salaryStartDay, cfg(d).salaryEndDay]).toEqual(["10", "9"]);
    d = apply(d, { op: "cycleDay", key: "salaryEndDay", value: "31" });
    expect([cfg(d).salaryStartDay, cfg(d).salaryEndDay]).toEqual(["1", "31"]);
    d = apply(d, { op: "field", key: "pensionRate", value: "7" });
    expect(cfg(d).pensionRate).toBeCloseTo(0.07);
    // The saved config is not touched.
    expect(getJobConfig(FULL).hourlyRate).toBe("50");
  });

  test("overtime ranges, bonuses, funds and presets", () => {
    let d = newSettingsDraft(FULL);
    const before = cfg(d).overtimeTiers.length;
    d = apply(d, { op: "tierAdd" });
    expect(cfg(d).overtimeTiers).toHaveLength(before + 1);
    expect(cfg(d).overtimeTiers.at(-1).to).toBeNull();
    d = apply(d, { op: "tier", index: 0, field: "multiplier", value: "110" });
    expect(cfg(d).overtimeTiers[0].multiplier).toBeCloseTo(1.1);
    d = apply(d, { op: "tierRemove", index: before });
    expect(cfg(d).overtimeTiers).toHaveLength(before);
    d = apply(d, { op: "bonusAdd" });
    const bonus = cfg(d).bonuses.at(-1);
    expect(bonus.month).toBe("2026-12");
    d = apply(d, { op: "bonus", id: bonus.id, field: "amount", value: "300" }, { op: "bonus", id: bonus.id, field: "month", value: null });
    expect(cfg(d).bonuses.at(-1)).toMatchObject({ amount: "300", month: null });
    d = apply(d, { op: "fundAdd", preset: "קרן השתלמות" });
    expect(cfg(d).extraFunds.at(-1)).toMatchObject({ name: "קרן השתלמות", employeePct: "2.5" });
    d = apply(d, { op: "presetAdd" });
    const presets = cfg(d).presets.length;
    d = apply(d, { op: "presetRemove", index: presets - 1 });
    expect(cfg(d).presets).toHaveLength(presets - 1);
  });

  test("at least one module stays on; the default view moves off a hidden one", () => {
    let d = apply(newSettingsDraft(FULL), { op: "field", key: "enabledModules", value: { calendar: true, list: true, stats: false, yearly: false } }, { op: "field", key: "defaultView", value: "calendar" });
    d = apply(d, { op: "module", key: "calendar" });
    expect(cfg(d).enabledModules.calendar).toBe(false);
    expect(cfg(d).defaultView).toBe("list");
    const same = apply(d, { op: "module", key: "list" });
    expect(same).toBe(d);
  });

  test("jobs: add, check, choose, delete", () => {
    let d = apply(newSettingsDraft(FULL), { op: "jobAdd" });
    const jobs = getJobs(d.full);
    expect(jobs).toHaveLength(2);
    expect(d.editingJobId).toBe(jobs[1].id);
    d = apply(d, { op: "job", id: jobs[1].id, field: "name", value: " " });
    expect(jobErrorsOf(d.full)[jobs[1].id]).toBe("חסר שם לעבודה");
    expect(settingsChecks(d).canSave).toBe(false);
    d = apply(d, { op: "job", id: jobs[1].id, field: "name", value: "משרד" }, { op: "job", id: jobs[1].id, field: "taxCoordination", value: true }, { op: "job", id: jobs[1].id, field: "coordinatedTaxRate", value: "10" }, { op: "job", id: jobs[1].id, field: "coordinationThreshold", value: "24" });
    expect(jobErrorsOf(d.full)[jobs[1].id]).toMatch(/24000/);
    d = apply(d, { op: "jobPrimary", id: jobs[1].id, value: true });
    expect(getJobs(d.full).map((j) => j.isPrimary)).toEqual([false, true]);
    d = apply(d, { op: "jobRemove", id: jobs[1].id });
    expect(getJobs(d.full)).toHaveLength(1);
    expect(getJobs(d.full)[0].isPrimary).toBe(true);
    expect(d.editingJobId).toBe(jobs[0].id);
  });

  test("the lock screen timer switch: iPhone only, on by default, kept for the person", () => {
    const draft = newSettingsDraft(FULL);
    expect(part(settingsScreenData({ visible: true, draft, displayDate: DATE }), "liveActivity")).toBeUndefined();
    const on = part(settingsScreenData({ visible: true, draft, displayDate: DATE, liveActivity: true }), "liveActivity");
    expect(on.rows[0].value).toBe(true);
    const d = apply(draft, { ...on.rows[0].op, value: false });
    expect(d.full.liveActivity).toBe(false);
    expect(part(settingsScreenData({ visible: true, draft: d, displayDate: DATE, liveActivity: true }), "liveActivity").rows[0].value).toBe(false);
  });

  test("a side menu shortcut shows only its part", () => {
    const draft = newSettingsDraft(FULL);
    const all = settingsScreenData({ visible: true, draft, displayDate: DATE });
    expect(all.words.title).toBe("הגדרות");
    expect(all.parts.map((p) => p.key)).toEqual(expect.arrayContaining(["profile", "jobs", "cycle", "salary", "overtime", "workAlert", "theme", "sandboxScreens", "data"]));
    const salary = settingsScreenData({ visible: true, draft, section: "salary", displayDate: DATE });
    expect(salary.words.title).toBe("שכר ושעות נוספות");
    expect(part(salary, "profile")).toBeUndefined();
    expect(part(salary, "salary")).toBeDefined();
    expect(part(all, "sandboxScreens").options.map((o) => o.key)).toContain("settings");
  });

  test("errors show on the field and block saving", () => {
    const d = apply(newSettingsDraft(FULL), { op: "field", key: "hourlyRate", value: "" });
    const s = settingsScreenData({ visible: true, draft: d, displayDate: DATE });
    expect(s.canSave).toBe(false);
    expect(part(s, "salary").rows.find((r) => r.key === "hourlyRate").error).toBe("חובה למלא שכר שעתי");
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

describe("settings in the sandbox", () => {
  test("draws every part; typing, switches and buttons ask the main app", async () => {
    const d = settingsScreenData({ visible: true, openKey: 1, draft: newSettingsDraft(FULL), displayDate: DATE });
    out = [];
    send({ type: "start", code: SALARY_SCREENS.settings, data: { screen: d }, appStore: {}, modules: [] });
    await wait();
    expect(out.find((m) => m.type === "error")).toBeUndefined();
    const tree = lastTree();
    expect(texts(tree)).toEqual(expect.arrayContaining(["הגדרות", "ביטול", "שמור", "ישראל ישראלי", "העבודות שלי", "מחזור שכר", "שכר שעתי", "שעות נוספות", "בונוסים", "התראת שעות עבודה", "ערכת צבעים", "מסכים חדשים (ניסיון)", "גיבוי נתונים"]));
    const inputs = all(tree, (n) => n.type === "TextInput");
    const rate = inputs.find((n) => n.props.value === "50");
    send({ type: "event", h: `${rate.id}:onChangeText`, args: ["55"] });
    send({ type: "event", h: `${button(tree, "כהה").id}:onPress`, args: [] });
    send({ type: "event", h: `${button(tree, "גיבוי נתונים").id}:onPress`, args: [] });
    send({ type: "event", h: `${button(tree, "שמור").id}:onPress`, args: [] });
    await wait();
    expect(actions()).toEqual([
      { action: "settings", args: { op: "field", key: "hourlyRate", value: "55" } },
      { action: "settings", args: { op: "field", key: "themeMode", value: "dark" } },
      { action: "settingsNative", args: { what: "backup" } },
      { action: "settingsSave", args: {} },
    ]);
  });
});
