jest.mock("react-native", () => ({ Platform: { OS: "ios" }, Appearance: { setColorScheme() {} }, StyleSheet: { flatten: (s) => s } }));
jest.mock("expo-modules-core", () => ({ requireOptionalNativeModule: () => null }));
jest.mock("@react-native-async-storage/async-storage", () => ({ getItem: async () => null, setItem: async () => {} }));

import {
  cleanActions,
  cleanReceives,
  cleanBadge,
  cleanActivity,
  activityPayload,
  appIndex,
  badgeTotal,
  noteOpened,
  appQuickActions,
  appIdOfQuickAction,
  appsForShare,
  cleanSharedItems,
  shareIdFromUrl,
  assignSlots,
  SYSTEM_KINDS,
} from "../appSystem.js";
import { regionView, cleanMarkers } from "../react/regionMath.js";
import { buildMiniAppFile, parseMiniAppFile } from "../miniApps.js";

describe("actions, share kinds, badges", () => {
  test("actions: bad ids and repeats dropped, at most 10", () => {
    const list = cleanActions([
      { id: "add", title: "הוספת כוס" },
      { id: "add", title: "again" },
      { id: "bad id!", title: "x" },
      { id: "empty", title: "  " },
      null,
      ...Array.from({ length: 20 }, (_, i) => ({ id: `a${i}`, title: `A ${i}` })),
    ]);
    expect(list[0]).toEqual({ id: "add", title: "הוספת כוס" });
    expect(list.filter((a) => a.id === "add")).toHaveLength(1);
    expect(list.some((a) => a.id === "bad id!")).toBe(false);
    expect(list).toHaveLength(10);
  });

  test("share kinds: known ones only; true means all", () => {
    expect(cleanReceives(["image", "nope", "text"])).toEqual(["text", "image"]);
    expect(cleanReceives(true)).toEqual(["text", "url", "image", "file"]);
    expect(cleanReceives("text")).toEqual([]);
  });

  test("badge: whole numbers 0..9999", () => {
    expect(cleanBadge(3.7)).toBe(3);
    expect(cleanBadge(-2)).toBe(0);
    expect(cleanBadge("x")).toBe(0);
    expect(cleanBadge(1e9)).toBe(9999);
  });
});

describe("Live Activity", () => {
  test("keeps what it shows, checked", () => {
    const a = cleanActivity({
      title: "  ריצה  ",
      value: "5.2 ק״מ",
      progress: 1.4,
      timer: { start: "2026-12-20T10:00:00Z" },
      button: { label: "עצירה", action: "stop" },
      color: "#34C759",
      extra: "ignored",
    });
    expect(a).toEqual({
      title: "ריצה",
      value: "5.2 ק״מ",
      progress: 1,
      timerStart: "2026-12-20T10:00:00.000Z",
      button: { label: "עצירה", action: "stop" },
      color: "#34C759",
    });
  });

  test("a countdown wins over a start time; empty throws", () => {
    const a = cleanActivity({ title: "x", timer: { start: Date.now(), end: "2026-12-20T11:00:00Z" } });
    expect(a.timerEnd).toBe("2026-12-20T11:00:00.000Z");
    expect(a.timerStart).toBeUndefined();
    expect(() => cleanActivity({})).toThrow();
    expect(() => cleanActivity(null)).toThrow();
  });

  test("payload: app details and the button as a link", () => {
    const p = activityPayload({ id: "run 1", name: "ריצה", emoji: "🏃", color: "#FF9500" }, cleanActivity({ title: "t", button: { label: "b", action: "stop" } }));
    expect(p.appId).toBe("run 1");
    expect(p.color).toBe("#FF9500");
    expect(p.iconColor).toBe("#FF9500");
    expect(p.link).toBe("salarypro://app?id=run%201");
    expect(p.buttonLink).toBe("salarypro://app?id=run%201&action=stop");
    expect(p.timerStart).toBeNull();
  });
});

describe("app index, quick actions, share", () => {
  const apps = [
    { id: "water", name: "מים", emoji: "💧", color: "#3E8ED0", actions: [{ id: "add", title: "כוס מים" }], badge: 2, receives: ["text"] },
    { id: "notes", name: "פתקים", emoji: "📝", receives: ["image", "file"] },
    { id: "water", name: "dup" },
  ];
  const index = appIndex(apps, [{ id: "salary", name: "שכר", emoji: "💰" }]);

  test("index: built-ins first, no repeats, action links", () => {
    expect(index.map((a) => a.id)).toEqual(["salary", "water", "notes"]);
    expect(index[1].actions[0].link).toBe("salarypro://app?id=water&action=add");
    expect(index[2].color).toBe("#3E8ED0");
    expect(badgeTotal(index)).toBe(2);
  });

  test("recent apps first on the long-press menu, after the shift's items", () => {
    let recent = noteOpened([], "notes");
    recent = noteOpened(recent, "water");
    recent = noteOpened(recent, "notes");
    expect(recent).toEqual(["notes", "water"]);
    const items = appQuickActions(index, recent, 1);
    expect(items.map((i) => i.params.appId)).toEqual(["notes", "water", "salary"]);
    expect(items[1].subtitle).toBeTruthy();
    expect(appIdOfQuickAction(items[0])).toBe("notes");
    expect(appIdOfQuickAction({ id: "shift-start", params: { action: "x" } })).toBeNull();
  });

  test("share: only apps that take every kind; links go to text apps", () => {
    expect(appsForShare(index, [{ kind: "url", url: "https://x" }]).map((a) => a.id)).toEqual(["water"]);
    expect(appsForShare(index, [{ file: "f", mime: "image/png" }]).map((a) => a.id)).toEqual(["notes"]);
    expect(appsForShare(index, [{ text: "hi" }, { file: "f", mime: "image/png" }])).toEqual([]);
  });

  test("shared items as an app reads them", () => {
    const [a, b] = cleanSharedItems([{ kind: "image", file: "file:///x/0-a.png", name: "a.png", mime: "image/png", size: 10 }, { text: "hello" }]);
    expect(a).toEqual({ kind: "image", uri: "file:///x/0-a.png", name: "a.png", mime: "image/png", size: 10 });
    expect(b).toEqual({ kind: "text", text: "hello" });
  });

  test("share links", () => {
    expect(shareIdFromUrl("salarypro://share?id=123-ab")).toBe("123-ab");
    expect(shareIdFromUrl("salarypro://share")).toBe("latest");
    expect(shareIdFromUrl("salarypro://app?id=x")).toBeNull();
  });
});

describe("widget slots", () => {
  test("an app keeps its place; new apps take free ones; at most 16", () => {
    const first = assignSlots({}, ["a", "b", "c"]);
    expect(first).toEqual({ a: 1, b: 2, c: 3 });
    const next = assignSlots(first, ["c", "d"]);
    expect(next).toEqual({ c: 3, d: 1 });
    const many = assignSlots({}, Array.from({ length: 20 }, (_, i) => `x${i}`));
    expect(Object.keys(many)).toHaveLength(16);
  });
});

describe("requests", () => {
  const app = { id: "water", name: "מים", badge: 1, actions: [] };
  const ctx = (extra = {}) => {
    const updates = [];
    return { updates, thisApp: () => app, updateApp: (p) => updates.push(p), ...extra };
  };

  test("badge and actions are saved with the app", async () => {
    const c = ctx();
    expect(await SYSTEM_KINDS.badge({ op: "set", value: 4 }, c)).toBe(4);
    expect(await SYSTEM_KINDS.badge({ op: "get" }, c)).toBe(1);
    await SYSTEM_KINDS.actions({ op: "set", list: [{ id: "add", title: "כוס" }] }, c);
    await SYSTEM_KINDS.share({ op: "accept", kinds: ["url"] }, c);
    expect(c.updates).toEqual([{ badge: 4 }, { actions: [{ id: "add", title: "כוס" }] }, { receives: ["url"] }]);
  });

  test("an unsaved app can't", async () => {
    await expect(SYSTEM_KINDS.badge({ op: "set", value: 1 }, {})).rejects.toThrow();
  });

  test("map asks for the internet through the app's permission", async () => {
    expect(await SYSTEM_KINDS.map({ op: "allow" }, { allowInternet: async () => true })).toBe(true);
    expect(await SYSTEM_KINDS.map({ op: "allow" }, { allowInternet: async () => false })).toBe(false);
  });
});

describe("app files keep actions and share kinds", () => {
  test("round trip", () => {
    const file = buildMiniAppFile({
      id: "w",
      name: "מים",
      emoji: "💧",
      color: "#3E8ED0",
      layout: { tabs: [], pages: {} },
      actions: [{ id: "add", title: "כוס" }, { id: "bad id", title: "x" }],
      receives: ["text", "zzz"],
    });
    expect(file.miniApp.actions).toEqual([{ id: "add", title: "כוס" }]);
    expect(file.miniApp.receives).toEqual(["text"]);
    const parsed = parseMiniAppFile(JSON.stringify(file), () => true);
    expect(parsed.app.actions).toEqual([{ id: "add", title: "כוס" }]);
    expect(parsed.app.receives).toEqual(["text"]);
  });
});

describe("map", () => {
  test("region: zoom, or latitudeDelta like react-native-maps", () => {
    expect(regionView({ latitude: 32.08, longitude: 34.78, zoom: 14 })).toEqual({ lat: 32.08, lng: 34.78, zoom: 14 });
    expect(regionView({ latitude: 32, longitude: 34, latitudeDelta: 0.0439 }).zoom).toBe(13);
    expect(regionView(null)).toEqual({ lat: 31.778, lng: 35.235, zoom: 13 });
  });

  test("markers: real places only", () => {
    expect(cleanMarkers([{ latitude: 1, longitude: 2, title: "a" }, { latitude: "x" }, { coordinate: { latitude: 3, longitude: 4 }, pinColor: "#FF0000" }])).toEqual([
      { i: 0, lat: 1, lng: 2, title: "a", color: "#3E8ED0" },
      { i: 2, lat: 3, lng: 4, title: "", color: "#FF0000" },
    ]);
  });
});
