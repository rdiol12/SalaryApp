jest.mock("react-native", () => ({ Platform: { OS: "ios" }, Appearance: { setColorScheme() {} }, StyleSheet: { flatten: (s) => s } }));
jest.mock("expo-modules-core", () => ({ requireOptionalNativeModule: () => null }));
const store = {};
jest.mock("@react-native-async-storage/async-storage", () => ({
  getItem: async (k) => (k in store ? store[k] : null),
  setItem: async (k, v) => {
    store[k] = v;
  },
}));
const sent = [];
jest.mock("../appNotifications.js", () => ({
  scheduleAppNotification: async (app, args) => {
    sent.push({ app: app.id, ...args });
    return "n1";
  },
}));
const bg = [];
jest.mock("../scripts/background.js", () => ({ syncBackgroundTask: (want, who) => bg.push([want, who]) }));

import { cleanWatch, valueAt, stepWatch, isDue, runWatches, watchRequest, hasWatches, removeAppWatches } from "../appWatches.js";
import { pickedShareApp } from "../appSystem.js";

beforeEach(() => {
  for (const k of Object.keys(store)) delete store[k];
  sent.length = 0;
  bg.length = 0;
});

test("cleanWatch checks the address and id and keeps at least 15 minutes", () => {
  expect(() => cleanWatch({ id: "a", url: "ftp://x" })).toThrow();
  expect(() => cleanWatch({ id: "a b", url: "https://x.com" })).toThrow();
  const w = cleanWatch({ id: "price", url: "https://x.com/p.json", every: 1, field: "data.price" });
  expect(w.every).toBe(15);
  expect(w.body).toBe("{{value}}");
});

test("valueAt follows a path into JSON", () => {
  expect(valueAt({ a: { b: [{ c: 7 }] } }, "a.b.0.c")).toBe(7);
  expect(valueAt({ a: 1 }, "x.y")).toBeUndefined();
});

test("the first look only remembers, a change notifies with old and new", () => {
  const w = cleanWatch({ id: "p", url: "https://x.com", field: "price", body: "{{old}} → {{value}}" });
  const one = stepWatch(w, '{"price":5}', 1000);
  expect(one.notify).toBeNull();
  const same = stepWatch(one.next, '{"price":5}', 2000);
  expect(same.notify).toBeNull();
  const two = stepWatch(same.next, '{"price":6}', 3000);
  expect(two.notify.body).toBe("5 → 6");
});

test("isDue waits for the interval", () => {
  const w = { every: 30 };
  expect(isDue(w, 0)).toBe(true);
  expect(isDue({ ...w, lastAt: 0 }, 10 * 60e3)).toBe(false);
  expect(isDue({ ...w, lastAt: 0 }, 30 * 60e3)).toBe(true);
});

const ctx = (ok = true) => ({
  thisApp: () => ({ id: "m1", name: "Prices", emoji: "💲" }),
  allowInternet: async () => ok,
  notifyApp: async () => ({ id: "m1", name: "Prices", emoji: "💲" }),
});

test("an app adds a watch; the background look notifies on a change", async () => {
  await watchRequest({ op: "add", watch: { id: "p", url: "https://x.com/p", field: "v" } }, ctx());
  expect(await hasWatches()).toBe(true);
  expect(bg.pop()).toEqual([true, "watches"]);
  let body = '{"v":1}';
  const fetchImpl = async () => ({ ok: true, text: async () => body });
  expect(await runWatches(0, fetchImpl)).toBe(0);
  body = '{"v":2}';
  expect(await runWatches(10 * 60e3, fetchImpl)).toBe(0); // not due yet
  expect(await runWatches(60 * 60e3, fetchImpl)).toBe(1);
  expect(sent[0]).toMatchObject({ app: "m1", body: "2" });
  const list = await watchRequest({ op: "list" }, ctx());
  expect(list[0].value).toBe("2");
});

test("no internet permission, no watch", async () => {
  await expect(watchRequest({ op: "add", watch: { id: "p", url: "https://x.com" } }, ctx(false))).rejects.toThrow();
  expect(await hasWatches()).toBe(false);
});

test("deleting the app forgets its watches", async () => {
  await watchRequest({ op: "add", watch: { id: "p", url: "https://x.com" } }, ctx());
  await removeAppWatches("m1");
  expect(await hasWatches()).toBe(false);
});

test("pickedShareApp: the app chosen in the share sheet, if it still takes it", () => {
  const takers = [{ id: "a" }, { id: "b" }];
  expect(pickedShareApp([{ app: "b" }], takers)).toBe("b");
  expect(pickedShareApp([{ app: "c" }], takers)).toBeNull();
  expect(pickedShareApp([{ app: "a" }, { app: "b" }], takers)).toBeNull();
  expect(pickedShareApp([{}], takers)).toBeNull();
});
