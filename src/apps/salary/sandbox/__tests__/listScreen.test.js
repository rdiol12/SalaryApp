/**
 * The shift list running in the sandbox (plan phase 4): the rows the main
 * app prepares, and the screen drawn from them with the phone's runtime.
 * @jest-environment node
 */
jest.mock("react-native", () => ({ Platform: { OS: "ios" }, Appearance: { setColorScheme() {}, getColorScheme: () => "light" }, StyleSheet: { flatten: (s) => s } }));
import fs from "fs";
import { treeKeeper } from "../../../../bayit/engine/react/treePatch.js";
import path from "path";
import { SANDBOX_HTML, LANG_SOURCES } from "../../../../bayit/engine/scripts/sandboxHtml.js";
import { SALARY_SCREENS } from "../screens.generated.js";
import { listScreenData } from "../screenData.js";

const SHIFTS = [
  { date: "2026-12-06", startTime: "08:00", endTime: "16:30", totalHours: "8.50", earned: 412.4, type: "עבודה" },
  { date: "2026-12-12", startTime: "09:00", endTime: "14:00", totalHours: "5.00", earned: 360, type: "שבת" },
  { date: "2026-12-15", totalHours: "8.00", earned: 0, type: "מחלה", color: "#AA00FF" },
];

describe("list screen data", () => {
  test("rows carry what ListView shows", () => {
    const d = listScreenData({ shifts: SHIFTS, theme: { accent: "#11F", orange: "#F80", red: "#F00", green: "#0F0", shadows: {} } });
    expect(d.rows.map((r) => [r.dateText, r.start, r.end, r.hours, r.earned])).toEqual([
      ["06.12", "08:00", "16:30", "8.50", "₪412"],
      ["12.12", "09:00", "14:00", "5.00", "₪360"],
      ["15.12", "--:--", "--:--", "8.00", "-"],
    ]);
    expect(d.rows[0].dayName).toBe("ראשון");
    expect(d.rows[0].strip).toBe("#11F");
    expect(d.rows[1].strip).toBe("#F80");
    expect(d.hoursOnly).toBe(false);
    expect(d.hoursSummary).toBeNull();
    expect(d.jobTitle).toBeNull();
  });

  test("a global job shows hours against the standard, with no pay", () => {
    const d = listScreenData({ shifts: SHIFTS, hoursOnly: true, standardHours: 182, jobName: "מוזיאון" });
    expect(d.hoursOnly).toBe(true);
    expect(d.hoursSummary.value).toBe("21.5 / 182");
    expect(d.jobTitle).toBe("משמרות במוזיאון");
  });

  test("the bundled screens match their source files (node scripts/make-salary-screens.js)", () => {
    const dir = path.join(__dirname, "..", "screens");
    const files = fs.readdirSync(dir).filter((f) => f.endsWith(".jsx"));
    expect(Object.keys(SALARY_SCREENS).sort()).toEqual(files.map((f) => f.replace(/\.jsx$/, "").toLowerCase()).sort());
    for (const f of files) expect(SALARY_SCREENS[f.replace(/\.jsx$/, "").toLowerCase()]).toBe(fs.readFileSync(path.join(dir, f), "utf8"));
  });
});

// The sandbox, as in src/bayit/engine/__tests__/reactSession.test.js.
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
  send({ type: "start", code: SALARY_SCREENS.list, data: { screen }, appStore: {}, modules: [] });
};

describe("list screen in the sandbox", () => {
  test("draws a row per shift, and taps and swipes ask the main app", async () => {
    start(listScreenData({ shifts: SHIFTS }));
    await wait();
    expect(out.find((m) => m.type === "error")).toBeUndefined();
    const tree = lastTree();
    const rows = all(tree, (n) => n.type === "SwipeRow");
    expect(rows).toHaveLength(3);
    expect(texts(tree)).toEqual(expect.arrayContaining(["06.12", "ראשון", "16:30", "₪412", "שכר"]));

    const tap = all(rows[1].children, (n) => n.type === "TouchableOpacity")[0];
    send({ type: "event", h: `${tap.id}:onPress`, args: [] });
    send({ type: "event", h: `${rows[2].id}:onAction`, args: ["delete"] });
    await wait();
    const actions = out.filter((m) => m.type === "actions").flatMap((m) => m.actions);
    expect(actions).toEqual([
      { action: "openEditShift", args: { date: "2026-12-12" } },
      { action: "deleteShift", args: { date: "2026-12-15" } },
    ]);
  });

  test("new data redraws; no shifts shows the empty note; a global job hides pay", async () => {
    start(listScreenData({ shifts: SHIFTS }));
    await wait();
    send({ type: "data", data: { screen: listScreenData({ shifts: [] }) } });
    await wait();
    expect(all(lastTree(), (n) => n.type === "SwipeRow")).toHaveLength(0);
    expect(texts(lastTree())).toContain("אין משמרות להצגה");

    send({ type: "data", data: { screen: listScreenData({ shifts: SHIFTS, hoursOnly: true, standardHours: 182 }) } });
    await wait();
    const t = texts(lastTree());
    expect(t).toContain("21.5 / 182");
    expect(t).not.toContain("₪412");
  });
});
