/**
 * The first-launch welcome running in the sandbox (plan phase 4): the same
 * first config as the old screen, and the steps drawn with the phone's
 * runtime.
 * @jest-environment node
 */
jest.mock("react-native", () => ({ Platform: { OS: "ios" }, Appearance: { setColorScheme() {}, getColorScheme: () => "light" }, StyleSheet: { flatten: (s) => s } }));
import { SANDBOX_HTML, LANG_SOURCES } from "../../../../bayit/engine/scripts/sandboxHtml.js";
import { treeKeeper } from "../../../../bayit/engine/react/treePatch.js";
import { SALARY_SCREENS } from "../screens.generated.js";
import { newOnboardingDraft, applyOnboardingOp, onboardingConfig, onboardingCycleConfig, onboardingScreenData } from "../onboardingForm.js";

const apply = (d, ...ops) => ops.reduce(applyOnboardingOp, d);

describe("first launch answers", () => {
  test("steps go forward and back, never past the ends", () => {
    let d = newOnboardingDraft();
    d = apply(d, { op: "back" });
    expect(d.step).toBe(0);
    d = apply(d, { op: "next" }, { op: "next" });
    expect(d).toMatchObject({ step: 2, dir: 1 });
    d = apply(d, { op: "back" });
    expect(d).toMatchObject({ step: 1, dir: -1 });
    d = apply(d, { op: "back" });
    expect(d.step).toBe(1);
    d = apply(d, { op: "restored" });
    expect(d).toMatchObject({ step: 4, restored: true });
    expect(apply(d, { op: "next" }).step).toBe(4);
  });

  test("the first config, with the old screen's defaults", () => {
    expect(onboardingConfig(newOnboardingDraft(), "he")).toEqual({
      userName: "משתמש",
      employmentType: "hourly",
      hourlyRate: "40",
      travelDaily: "0",
      salaryCycleEndOfMonth: false,
      salaryStartDay: "25",
      salaryEndDay: "24",
      language: "he",
    });
    const d = apply(newOnboardingDraft(), { op: "field", key: "userName", value: " ישראל ישראלי " }, { op: "employment", value: "global" }, { op: "field", key: "monthlySalary", value: "12000" }, { op: "cycle", value: true });
    expect(onboardingConfig(d, "en")).toMatchObject({ userName: "ישראל ישראלי", employmentType: "global", monthlySalary: "12000", salaryCycleEndOfMonth: true, salaryStartDay: "1", salaryEndDay: "31", language: "en" });
    expect(onboardingCycleConfig("10", false)).toEqual({ salaryCycleEndOfMonth: false, salaryStartDay: "10", salaryEndDay: "9" });
    expect(onboardingCycleConfig("1", false).salaryCycleEndOfMonth).toBe(true);
    expect(onboardingCycleConfig("40", false).salaryStartDay).toBe("25");
  });

  test("what the screen shows", () => {
    const d = onboardingScreenData({ draft: apply(newOnboardingDraft(), { op: "field", key: "salaryStartDay", value: "10" }), language: "he" });
    expect(d.values.endDay).toBe("9");
    expect(d.languages.find((l) => l.active).key).toBe("he");
    expect(d.employment.find((o) => o.active).key).toBe("hourly");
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

describe("first launch in the sandbox", () => {
  test("every step draws; buttons and fields ask the main app", async () => {
    const draft = newOnboardingDraft();
    out = [];
    send({ type: "start", code: SALARY_SCREENS.onboarding, data: { screen: onboardingScreenData({ draft, language: "he" }) }, appStore: {}, modules: [] });
    await wait();
    expect(out.find((m) => m.type === "error")).toBeUndefined();
    let tree = lastTree();
    expect(texts(tree)).toEqual(expect.arrayContaining(["ברוכים הבאים לבית", "עברית", "English", "בואו נתחיל"]));
    send({ type: "event", h: `${button(tree, "English").id}:onPress`, args: [] });
    send({ type: "event", h: `${button(tree, "בואו נתחיל").id}:onPress`, args: [] });
    await wait();
    const steps = [
      ["הגדרת פרופיל", "מה שמך?", "שכר שעתי (₪)", "הבא"],
      ["מחזור שכר", "יום התחלה", "יום סיום", "24", "חזור"],
      ["שחזור מגיבוי", "כן, שחזר", "לא, התחל מחדש"],
      ["הכל מוכן! בואו נתחיל", "כניסה לאפליקציה"],
    ];
    let d = draft;
    for (const words of steps) {
      d = applyOnboardingOp(d, { op: "next" });
      send({ type: "data", data: { screen: onboardingScreenData({ draft: d, language: "he" }) } });
      await wait();
      expect(out.find((m) => m.type === "error")).toBeUndefined();
      tree = lastTree();
      expect(texts(tree)).toEqual(expect.arrayContaining(words));
      if (d.step === 1) {
        const name = all(tree, (n) => n.type === "TextInput")[0];
        send({ type: "event", h: `${name.id}:onChangeText`, args: ["ישראל"] });
      }
      if (d.step === 3) send({ type: "event", h: `${button(tree, "כן, שחזר").id}:onPress`, args: [] });
      if (d.step === 4) send({ type: "event", h: `${button(tree, "כניסה לאפליקציה").id}:onPress`, args: [] });
      await wait();
    }
    expect(actions()).toEqual([
      { action: "onboardingLanguage", args: { language: "en" } },
      { action: "onboarding", args: { op: "next" } },
      { action: "onboarding", args: { op: "field", key: "userName", value: "ישראל" } },
      { action: "onboardingRestore", args: {} },
      { action: "onboardingFinish", args: {} },
    ]);
  });
});
