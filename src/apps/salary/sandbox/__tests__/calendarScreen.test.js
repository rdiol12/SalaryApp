/**
 * The calendar running in the sandbox (plan phase 4): the month grid, the
 * chosen day and its week as the main app prepares them, and the screen
 * drawn from them with the phone's runtime.
 * @jest-environment node
 */
jest.mock("react-native", () => ({ Platform: { OS: "ios" }, Appearance: { setColorScheme() {}, getColorScheme: () => "light" }, StyleSheet: { flatten: (s) => s } }));
import { SANDBOX_HTML, LANG_SOURCES } from "../../../../bayit/engine/scripts/sandboxHtml.js";
import { treeKeeper } from "../../../../bayit/engine/react/treePatch.js";
import { SALARY_SCREENS } from "../screens.generated.js";
import { calendarScreenData, monthGrid } from "../screenData.js";

const SHIFTS = {
  "2026-12-01": { startTime: "08:00", endTime: "17:00", totalHours: "9.00", type: "עבודה" },
  "2026-12-04": { startTime: "08:00", endTime: "16:30", totalHours: "8.50", type: "עבודה", color: "#AF52DE" },
  "2026-12-12": { startTime: "09:00", endTime: "15:00", totalHours: "6.00", type: "שבת", notes: "כיסוי" },
  "2026-12-16": { totalHours: "8.00", type: "מחלה" },
};
const CONFIG = { hourlyRate: "50", employmentType: "hourly" };
const earned = (date, s) => Number(s.totalHours) * 50;
const data = (extra = {}) =>
  calendarScreenData({
    shifts: SHIFTS,
    config: CONFIG,
    selectedDate: "2026-12-01",
    displayDate: new Date(2026, 11, 20),
    calculateEarned: earned,
    today: new Date(2026, 11, 20),
    ...extra,
  });

describe("calendar screen data", () => {
  test("the grid starts on Sunday and has whole weeks", () => {
    const weeks = monthGrid(2026, 11);
    expect(weeks).toHaveLength(5);
    expect(weeks[0][0]).toEqual({ date: "2026-11-29", day: 29, outside: true });
    expect(weeks[0][2]).toEqual({ date: "2026-12-01", day: 1, outside: false });
    expect(weeks[4][6]).toEqual({ date: "2027-01-02", day: 2, outside: true });
    expect(weeks.every((w) => w.length === 7)).toBe(true);
    // A month that starts on Sunday and fills four weeks.
    expect(monthGrid(2026, 1)).toHaveLength(4);
  });

  test("days carry today, the chosen day, colors, dots and hours", () => {
    const d = data();
    const cell = (date) => d.weeks.flat().find((c) => c.date === date);
    expect(cell("2026-12-20")).toMatchObject({ today: true, selected: false, hours: null, dot: null });
    expect(cell("2026-12-01")).toMatchObject({ selected: true, hours: "9.0" });
    expect(cell("2026-12-04")).toMatchObject({ custom: "#AF52DE", dot: null, hours: "8.5" });
    expect(cell("2026-12-12").dot).toBe(d.colors.purple);
    expect(cell("2026-12-16").dot).toBe(d.colors.red);
    expect(d.month.title).toBe("דצמבר 2026");
    expect(d.sections).toEqual(["calendar", "legend", "shiftDetail", "week"]);
  });

  test("the chosen shift and its week", () => {
    const d = data({ selectedDate: "2026-12-12" });
    expect(d.detail).toMatchObject({ date: "2026-12-12", start: "09:00", end: "15:00", totalHours: "6.00", type: "שבת", notes: "כיסוי" });
    expect(d.detail.third).toMatchObject({ value: "₪300" });
    expect(d.week.range).toBe("06.12 - 12.12");
    expect(d.week.main.map((m) => m.value)).toEqual(["₪300", "1", "6.0"]);
    expect(d.week.days).toHaveLength(1);
    expect(data({ selectedDate: "2026-12-20" }).detail).toBeNull();
  });

  test("sections can be reordered and hidden, like the old screen", () => {
    expect(data({ sections: { order: ["week"], hidden: ["legend"] } }).sections).toEqual(["week", "calendar", "shiftDetail"]);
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
const actions = () => out.filter((m) => m.type === "actions").flatMap((m) => m.actions).filter((a) => a.action !== "haptic");

describe("calendar in the sandbox", () => {
  test("draws the month, the chosen shift and its week", async () => {
    out = [];
    send({ type: "start", code: SALARY_SCREENS.calendar, data: { screen: data({ selectedDate: "2026-12-12" }) }, appStore: {}, modules: [] });
    await wait();
    expect(out.find((m) => m.type === "error")).toBeUndefined();
    const tree = lastTree();
    const t = texts(tree);
    expect(t).toEqual(expect.arrayContaining(["דצמבר 2026", "31", "6.0", "פרטי משמרת", "09:00", "כיסוי", "סיכום שבועי", "06.12 - 12.12"]));
    expect(all(tree, (n) => n.type === "SwipeArea")[0].props.gesture).toBe("month");
  });

  test("a day tap, a month swipe, the arrows and the month title ask the main app", async () => {
    out = [];
    send({ type: "start", code: SALARY_SCREENS.calendar, data: { screen: data() }, appStore: {}, modules: [] });
    await wait();
    const tree = lastTree();
    const day15 = all(tree, (n) => n.type === "TouchableOpacity" && texts(n.children).includes("15"))[0];
    send({ type: "event", h: `${day15.id}:onPress`, args: [] });
    const swipe = all(tree, (n) => n.type === "SwipeArea")[0];
    send({ type: "event", h: `${swipe.id}:onSwipe`, args: ["left"] });
    send({ type: "event", h: `${swipe.id}:onSwipe`, args: ["right"] });
    const title = all(tree, (n) => n.type === "TouchableOpacity" && texts(n.children).includes("דצמבר 2026"))[0];
    send({ type: "event", h: `${title.id}:onPress`, args: [] });
    await wait();
    expect(actions()).toEqual([
      { action: "calendarDay", args: { date: "2026-12-15" } },
      { action: "calendarMonth", args: { offset: 1 } },
      { action: "calendarMonth", args: { offset: -1 } },
      { action: "calendarPickMonth", args: {} },
    ]);
  });

  test("the shift card's buttons and swipes edit and delete", async () => {
    out = [];
    send({ type: "start", code: SALARY_SCREENS.calendar, data: { screen: data() }, appStore: {}, modules: [] });
    await wait();
    const row = all(lastTree(), (n) => n.type === "SwipeRow")[0];
    send({ type: "event", h: `${row.id}:onAction`, args: ["edit"] });
    send({ type: "event", h: `${row.id}:onAction`, args: ["delete"] });
    await wait();
    expect(actions()).toEqual([
      { action: "openEditShift", args: { date: "2026-12-01" } },
      { action: "deleteShift", args: { date: "2026-12-01" } },
    ]);
  });
});
