jest.mock("react-native", () => ({ Platform: { OS: "ios" }, Appearance: { setColorScheme() {} }, StyleSheet: { flatten: (s) => s } }));
jest.mock("../miniAppFiles.js", () => ({ keepImage: async (id, uri) => uri }));
jest.mock("expo-modules-core", () => ({ requireOptionalNativeModule: () => null }));

const { cleanWidget, fillSlots, progressOf, widgetEntry, widgetFeed, widgetActionFromUrl } = require("../appWidgets.js");
const { parseMiniAppFile, buildMiniAppFile, createMiniApp, mergeFromFiles, appFileOf } = require("../miniApps.js");
const { handleAppRequest } = require("../appRequests.js");
const { salaryWidgetEntry } = require("../../../apps/salary/utils/widgetData.js");

const water = {
  id: "m1",
  name: "מים",
  emoji: "💧",
  color: "#34C759",
  widget: {
    items: [
      { type: "title", text: "מים היום" },
      { type: "value", text: "{{cups}} כוסות" },
      { type: "progress", value: "{{cups}}/{{goal}}", label: "יעד {{goal}}" },
      { type: "button", text: "+ כוס", action: "add" },
    ],
    lock: { label: "מים", value: "{{cups}}/{{goal}}", progress: "{{cups}}/{{goal}}" },
  },
};

describe("app widgets", () => {
  test("cleanWidget keeps known items and drops the rest", () => {
    const w = cleanWidget({
      color: "red",
      items: [{ type: "value", text: "x".repeat(200) }, { type: "script", text: "no" }, { type: "button", text: "", action: "a" }, null],
      small: [{ type: "stats", items: [{ label: "a", value: 1 }, {}, {}, {}] }],
      lock: { label: "", value: "" },
    });
    expect(w.color).toBeUndefined();
    expect(w.items).toEqual([{ type: "value", text: "x".repeat(60) }]);
    expect(w.small[0].items).toHaveLength(3);
    expect(w.lock).toBeUndefined();
    expect(cleanWidget({ items: [] })).toBeNull();
    expect(cleanWidget("hi")).toBeNull();
  });

  test("a button can't carry its own link", () => {
    const w = cleanWidget({ items: [{ type: "button", text: "go", action: "bad action!", url: "https://evil" }] });
    expect(w.items[0]).toEqual({ type: "button", text: "go", action: "" });
  });

  test("slots are filled from the app's store", () => {
    expect(fillSlots("{{a}} / {{b.c}} / {{none}}", { a: 1234, b: { c: "x" } })).toBe("1,234 / x / ");
    expect(fillSlots("{{list}}", { list: [1, 2, 3] })).toBe("3");
    expect(progressOf("{{a}}/{{b}}", { a: 3, b: 4 })).toBe(0.75);
    expect(progressOf(2, {})).toBe(1);
    expect(progressOf("{{x}}", {})).toBe(0);
  });

  test("an entry has every size filled, with button links", () => {
    const e = widgetEntry(water, { cups: 5, goal: 8 });
    expect(e.color).toBe("#34C759");
    expect(e.iconColor).toBe("#34C759");
    expect(e.link).toBe("salarypro://app?id=m1");
    expect(e.sizes.small[1]).toEqual({ type: "value", text: "5 כוסות" });
    expect(e.sizes.medium[2]).toEqual({ type: "progress", value: 0.625, label: "יעד 8" });
    expect(e.sizes.large[3]).toEqual({ type: "button", text: "+ כוס", url: "salarypro://app?id=m1&action=add" });
    expect(e.lock).toEqual({ label: "מים", value: "5/8", progress: 0.625 });
    expect(widgetEntry({ id: "x", name: "x" }, {})).toBeNull();
  });

  test("an app's widget can show its icon, and the icon keeps the app's color", () => {
    const e = widgetEntry({ id: "i1", name: "i", emoji: "⭐", color: "#FF9500", widget: { color: "#000000", items: [{ type: "icon", text: "x" }] } });
    expect(e.sizes.small[0]).toEqual({ type: "icon" });
    expect(e.color).toBe("#000000");
    expect(e.iconColor).toBe("#FF9500");
  });

  test("the feed lists every app: built-in first, own widgets, then basic ones", () => {
    const feed = widgetFeed({
      apps: [{ id: "m2", name: "בלי", emoji: "📦", layout: {} }, water],
      stores: { m1: { cups: 2, goal: 8 } },
      extra: [{ id: "salary", name: "שכר", sizes: {} }],
    });
    expect(feed.v).toBe(1);
    expect(feed.apps.map((a) => a.id)).toEqual(["salary", "m1", "m2"]);
    expect(feed.apps[1].sizes.medium[1].text).toBe("2 כוסות");
    // An app without a widget still gets one: its icon and name, tap opens it.
    const basic = feed.apps[2];
    expect(basic.link).toBe("salarypro://app?id=m2");
    expect(basic.basic).toBe(true);
    expect(basic.sizes.small[0]).toEqual({ type: "icon" });
    expect(basic.emoji).toBe("📦");
    expect(basic.iconColor).toBe("#3E8ED0");
    expect(basic.sizes.large[1]).toEqual({ type: "text", text: "בלי" });
  });

  test("a widget button's action is read from its link", () => {
    expect(widgetActionFromUrl("salarypro://app?id=m1&action=add")).toBe("add");
    expect(widgetActionFromUrl("salarypro://app?id=m1")).toBeNull();
    expect(widgetActionFromUrl("salarypro://shift?action=shift-start")).toBeNull();
  });

  test("the widget travels with the app file and app folders", () => {
    const app = { ...createMiniApp({ name: "מים", now: 1 }), widget: cleanWidget(water.widget) };
    const file = buildMiniAppFile(app);
    expect(file.miniApp.widget).toEqual(app.widget);
    const back = parseMiniAppFile(JSON.stringify(file), () => true, 2).app;
    expect(back.widget).toEqual(app.widget);
    // A folder's app.json edited outside: the widget is checked there too.
    const read = [{ id: "m9", file: { ...appFileOf({ ...app, id: "m9", savedAt: 5, widget: { items: [{ type: "evil" }, { type: "text", text: "hi" }] } }) }, modules: [], mtime: 0 }];
    const merged = mergeFromFiles([], read, () => true);
    expect(merged[0].widget).toEqual({ items: [{ type: "text", text: "hi" }] });
  });

  test("api.widget set / get / clear go through the app", async () => {
    let saved = null;
    const ctx = { widget: { get: () => saved, set: (w) => (saved = w) } };
    await expect(handleAppRequest("widget", { op: "set", widget: { items: [] } }, ctx)).rejects.toThrow();
    const spec = await handleAppRequest("widget", { op: "set", widget: { items: [{ type: "value", text: "{{n}}" }] } }, ctx);
    expect(spec).toEqual({ items: [{ type: "value", text: "{{n}}" }] });
    expect(await handleAppRequest("widget", { op: "get" }, ctx)).toEqual(spec);
    await handleAppRequest("widget", { op: "clear" }, ctx);
    expect(saved).toBeNull();
    await expect(handleAppRequest("widget", { op: "get" }, {})).rejects.toThrow();
  });

  test("salary is one of the apps, from its widget snapshot", () => {
    const e = salaryWidgetEntry({
      todayHours: 6.5,
      monthLabel: "דצמבר",
      monthNet: 8240.4,
      weekHours: 32,
      jobs: [{ name: "א", net: 5000 }, { name: "ב", net: 3240 }],
      actions: [{ title: "התחל משמרת", url: "salarypro://shift?action=shift-start" }],
    });
    expect(e.id).toBe("salary");
    // Its own picture, drawn by the widget (targets/widget/BayitIconPictures.swift).
    expect(e.icon).toBe("salary");
    expect(e.sizes.small[1]).toEqual({ type: "value", text: "6:30" });
    expect(e.sizes.medium[1].text).toBe("₪8,240");
    expect(e.sizes.medium.at(-1)).toEqual({ type: "button", text: "התחל משמרת", url: "salarypro://shift?action=shift-start" });
    expect(e.sizes.large.find((i) => i.type === "list").items).toHaveLength(2);
    expect(salaryWidgetEntry(null)).toBeNull();
  });
});

describe("ipa apps in the widget feed", () => {
  const { ipaWidgetEntry, widgetFeed: feedOf } = require("../appWidgets.js");

  test("an .ipa app shows its own icon picture and opens from the widget", () => {
    const e = ipaWidgetEntry({ id: "abc", name: "Notes", icon: "ipa/abc/icon.png" });
    expect(e.id).toBe("ipa-abc");
    expect(e.icon).toBe("ipa-abc");
    expect(e.link).toBe("salarypro://app?id=ipa-abc");
    expect(e.sizes.small[0]).toEqual({ type: "icon" });
    expect(ipaWidgetEntry({ id: "n", name: "x" }).icon).toBeUndefined();
    expect(ipaWidgetEntry({})).toBeNull();
  });

  test("the feed lists .ipa apps after the apps built in בית", () => {
    const feed = feedOf({ apps: [{ id: "m2", name: "b", emoji: "📦" }], ipa: [{ id: "abc", name: "Notes" }] });
    expect(feed.apps.map((a) => a.id)).toEqual(["m2", "ipa-abc"]);
  });
});
