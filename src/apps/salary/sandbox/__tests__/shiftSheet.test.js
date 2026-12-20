/**
 * The add shift and shift details sheets running in the sandbox (plan
 * phase 4): the main app's draft follows the old sheets' rules, and the
 * sheet is drawn from it with the phone's runtime.
 * @jest-environment node
 */
jest.mock("react-native", () => ({ Platform: { OS: "ios" }, Appearance: { setColorScheme() {}, getColorScheme: () => "light" }, StyleSheet: { flatten: (s) => s } }));
import { SANDBOX_HTML, LANG_SOURCES } from "../../../../bayit/engine/scripts/sandboxHtml.js";
import { treeKeeper } from "../../../../bayit/engine/react/treePatch.js";
import { SALARY_SCREENS } from "../screens.generated.js";
import { initialShiftDraft, applyShiftAction, shiftToSave, shiftScreenData } from "../shiftForm.js";
import { migrateConfig, getJobConfig } from "../../utils/jobs.js";

const config = { ...getJobConfig(migrateConfig({ employmentType: "hourly", hourlyRate: "50" })), shiftColors: [{ color: "#E5484D", label: "לילה" }], customFields: [{ key: "tips", label: "טיפים", kind: "currency" }] };
const templates = [{ id: "t1", name: "ערב", startTime: "16:00", endTime: "23:00" }];

describe("the draft follows the old sheets", () => {
  test("details: an existing shift, a new type and new times", () => {
    let d = initialShiftDraft({ mode: "details", date: "2026-12-20", config, existingData: { type: "עבודה", startTime: "09:00", endTime: "18:30", totalHours: "9.50", bonus: "20", color: "#E5484D" } });
    expect(d.shift.totalHours).toBe("9.50");
    expect(d.colorLabel).toBe("לילה");
    const opts = { mode: "details", config, templates };
    d = applyShiftAction(d, "shiftTime", { field: "endTime", time: "20:00" }, opts);
    expect(d.shift.totalHours).toBe("11.00");
    d = applyShiftAction(d, "shiftTemplate", { id: "t1" }, opts);
    expect([d.shift.startTime, d.shift.endTime, d.shift.totalHours]).toEqual(["16:00", "23:00", "7.00"]);
    d = applyShiftAction(d, "shiftText", { field: "custom.tips", value: "12a" }, opts);
    expect(d.shift.custom.tips).toBe("12");
    d = applyShiftAction(d, "shiftType", { type: "חופש" }, opts);
    expect([d.shift.type, d.shift.startTime, d.shift.totalHours]).toEqual(["חופש", "08:00", "8.00"]);
    d = applyShiftAction(d, "shiftDate", { date: "2026-12-21" }, opts);
    const [date, saved] = shiftToSave(d, "details");
    expect(date).toBe("2026-12-21");
    expect(saved).toMatchObject({ type: "חופש", totalHours: "8.00", bonus: "20", colorLabel: "לילה" });
  });

  test("add: the quick sheet's defaults, presets and save", () => {
    let d = initialShiftDraft({ mode: "add", date: "2026-12-20", config });
    const opts = { mode: "add", config, presets: [{ label: "בוקר", start: "07:00", end: "15:30" }] };
    d = applyShiftAction(d, "shiftPreset", { index: 0 }, opts);
    d = applyShiftAction(d, "shiftType", { type: "מחלה" }, opts);
    expect(d.shift.startTime).toBe("07:00");
    d = applyShiftAction(d, "shiftColor", { color: "#30a46c", label: "אירוע" }, opts);
    d = applyShiftAction(d, "shiftText", { field: "notes", value: "שלום" }, opts);
    const [, saved] = shiftToSave(d, "add");
    expect(saved).toMatchObject({ type: "מחלה", totalHours: "8.00", notes: "שלום", color: "#30A46C", colorLabel: "אירוע", receiptImage: null });
  });

  test("bad values change nothing", () => {
    const d = initialShiftDraft({ mode: "details", date: "2026-12-20", config });
    const opts = { mode: "details", config };
    expect(applyShiftAction(d, "shiftTime", { field: "startTime", time: "late" }, opts)).toBe(d);
    expect(applyShiftAction(d, "shiftType", { type: "x" }, opts)).toBe(d);
    expect(applyShiftAction(d, "shiftColor", { color: "red" }, opts)).toBe(d);
    expect(applyShiftAction(d, "shiftText", { field: "custom.nope", value: "1" }, opts)).toBe(d);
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
const button = (tree, label) => all(tree, (n) => (n.type === "TouchableOpacity" || n.type === "Pressable") && texts(n.children).includes(label))[0];
const actions = () => out.filter((m) => m.type === "actions").flatMap((m) => m.actions).filter((a) => a.action !== "haptic");
const screenFor = (mode, extra = {}) => {
  const draft = initialShiftDraft({ mode, date: "2026-12-20", config, existingData: mode === "details" ? { type: "עבודה", startTime: "08:00", endTime: "17:00", totalHours: "9.00" } : undefined });
  return { ...shiftScreenData({ mode, visible: true, openKey: 1, draft, config, templates }), width: 390, ...extra };
};
const start = (screen) => {
  out = [];
  send({ type: "start", code: SALARY_SCREENS.shiftsheet, data: { screen }, appStore: {}, modules: [] });
};

describe("the sheets in the sandbox", () => {
  test("details: header, cards and pay breakdown; buttons ask the main app", async () => {
    start(screenFor("details"));
    await wait();
    expect(out.find((m) => m.type === "error")).toBeUndefined();
    const tree = lastTree();
    const sheet = all(tree, (n) => n.type === "BottomSheet")[0];
    expect(sheet.props.visible).toBe(true);
    expect(all(sheet.children, (n) => n.type === "SheetHeader")).toHaveLength(1);
    expect(texts(tree)).toEqual(expect.arrayContaining(["פרטי משמרת", "2026-12-20", "08:00", "17:00", "לילה", "שעות נוספות", "טיפים (₪)", "שכפל משמרת לתאריך אחר"]));
    send({ type: "event", h: `${button(tree, "שמור").id}:onPress`, args: [] });
    send({ type: "event", h: `${button(tree, "בוקר").id}:onPress`, args: [] });
    send({ type: "event", h: `${button(tree, "לילה").id}:onPress`, args: [] });
    send({ type: "event", h: `${button(tree, "צרף צילום קבלה").id}:onPress`, args: [] });
    await wait();
    expect(actions()).toEqual([
      { action: "shiftSave", args: {} },
      { action: "shiftPreset", args: { index: 0 } },
      { action: "shiftColor", args: { color: "#E5484D", label: "לילה" } },
      { action: "shiftPickImage", args: {} },
    ]);
  });

  test("details: the type picker and a new color tag", async () => {
    start(screenFor("details"));
    await wait();
    send({ type: "event", h: `${button(lastTree(), "סוג").id}:onPress`, args: [] });
    await wait();
    send({ type: "event", h: `${button(lastTree(), "שבת").id}:onPress`, args: [] });
    send({ type: "event", h: `${button(lastTree(), "חדש").id}:onPress`, args: [] });
    await wait();
    expect(texts(lastTree())).toContain("החזק צבע 4 שניות לאפשרויות נוספות");
    send({ type: "event", h: `${button(lastTree(), "הוסף").id}:onPress`, args: [] });
    await wait();
    const acts = actions();
    expect(acts[0]).toEqual({ action: "shiftType", args: { type: "שבת" } });
    expect(acts[1].action).toBe("shiftColor");
    expect(acts[1].args.color).toMatch(/^#[0-9A-F]{6}$/);
  });

  test("add: the quick sheet and its notes", async () => {
    start(screenFor("add"));
    await wait();
    expect(out.find((m) => m.type === "error")).toBeUndefined();
    const tree = lastTree();
    expect(texts(tree)).toEqual(expect.arrayContaining(["הוספת משמרת", "תאריך המשמרת", "בונוס / טיפים (₪)", "צרף קובץ PDF"]));
    expect(texts(tree)).not.toContain("שעות נוספות");
    const notes = all(tree, (n) => n.type === "TextInput" && n.props.multiline)[0];
    send({ type: "event", h: `${notes.id}:onChangeText`, args: ["יום ארוך"] });
    await wait();
    expect(actions()).toEqual([{ action: "shiftText", args: { field: "notes", value: "יום ארוך" } }]);
  });

  test("closed: nothing shows", async () => {
    start(screenFor("add", { visible: false }));
    await wait();
    expect(all(lastTree(), (n) => n.type === "BottomSheet")[0].props.visible).toBe(false);
  });
});
