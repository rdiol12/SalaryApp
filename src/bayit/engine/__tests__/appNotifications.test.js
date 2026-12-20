/**
 * Notifications from apps inside בית: each with the app's own name and
 * picture, only when the user turned them on for that app.
 */
jest.mock("react-native", () => ({ Platform: { OS: "ios" }, Appearance: { setColorScheme() {} }, StyleSheet: { flatten: (s) => s } }));
jest.mock("expo-modules-core", () => ({ requireOptionalNativeModule: () => null }));
jest.mock("expo-sharing", () => ({}));
jest.mock("expo-document-picker", () => ({}));

const files = {};
jest.mock("expo-file-system/legacy", () => ({
  documentDirectory: "file:///docs/",
  cacheDirectory: "file:///cache/",
  getInfoAsync: async (p) => ({ exists: p in files || Object.keys(files).some((f) => f.startsWith(p)) }),
  makeDirectoryAsync: async () => {},
  writeAsStringAsync: async (p, v) => {
    files[p] = v;
  },
  readAsStringAsync: async (p) => files[p],
  deleteAsync: async (p) => {
    delete files[p];
  },
}));

const scheduled = [];
jest.mock("expo-notifications", () => ({
  AndroidImportance: { HIGH: 4 },
  setNotificationChannelAsync: async () => {},
  getAllScheduledNotificationsAsync: async () => scheduled.map((s, i) => ({ identifier: String(i), content: s.content })),
  cancelScheduledNotificationAsync: async () => {},
  scheduleNotificationAsync: async (req) => {
    scheduled.push(req);
    return String(scheduled.length);
  },
}));
jest.mock("../../../shared/notifications.js", () => ({ ensureNotificationPermission: async () => true }));

const {
  appNotificationContent,
  mayShowNotification,
  appIdOfResponse,
  cleanNotificationData,
  notificationsAllowed,
  scheduleAppNotification,
  readNotifyIconKey,
  writeNotifyIconKey,
  saveAppNotificationIcon,
} = require("../appNotifications.js");
const { handleAppRequest } = require("../appRequests.js");

const app = { id: "m1", name: "משימות", emoji: "✅", color: "#34C759", permissions: { notifications: true } };

beforeEach(() => {
  scheduled.length = 0;
  for (const k of Object.keys(files)) delete files[k];
});

describe("what a notification shows", () => {
  test("iPhone: the app's name, its title under it, its picture, grouped by app", () => {
    const c = appNotificationContent(app, { title: "לקנות חלב", body: "עד 18:00" }, { os: "ios", image: "file:///p.png" });
    expect(c.title).toBe("משימות");
    expect(c.subtitle).toBe("לקנות חלב");
    expect(c.body).toBe("עד 18:00");
    expect(c.image).toBe("file:///p.png");
    expect(c.threadIdentifier).toBe("app-m1");
    expect(c.data).toMatchObject({ appId: "m1", title: "לקנות חלב" });
  });
  test("Android: name and title in one line, the app's color", () => {
    const c = appNotificationContent(app, { title: "לקנות חלב" }, { os: "android" });
    expect(c.title).toBe("משימות · לקנות חלב");
    expect(c.color).toBe("#34C759");
    expect(c.subtitle).toBeUndefined();
  });
  test("no title: just the app's name", () => {
    expect(appNotificationContent(app, { body: "x" }, { os: "android" }).title).toBe("משימות");
    expect(appNotificationContent(app, { body: "x" }, { os: "ios" }).subtitle).toBeUndefined();
  });
  test("the app's own data stays plain and small", () => {
    expect(cleanNotificationData({ a: 1 })).toEqual({ a: 1 });
    expect(cleanNotificationData(undefined)).toBeUndefined();
    expect(() => cleanNotificationData({ big: "x".repeat(5000) })).toThrow();
  });
});

describe("on per app", () => {
  test("only when turned on", () => {
    expect(notificationsAllowed(app)).toBe(true);
    expect(notificationsAllowed({ ...app, permissions: {} })).toBe(false);
    expect(notificationsAllowed(null)).toBe(false);
  });
  test("an app's notification shows only while its notifications are on", () => {
    const n = (data) => ({ request: { content: { data } } });
    expect(mayShowNotification(n({}), [])).toBe(true); // בית's own
    expect(mayShowNotification(n({ appId: "m1" }), [app])).toBe(true);
    expect(mayShowNotification(n({ appId: "m1" }), [{ ...app, permissions: { notifications: false } }])).toBe(false);
    expect(mayShowNotification(n({ appId: "gone" }), [app])).toBe(false);
    expect(mayShowNotification(n({ appId: "m1", test: true }), [])).toBe(true);
  });
  test("a tap opens the app it came from", () => {
    expect(appIdOfResponse({ notification: { request: { content: { data: { appId: "m1" } } } } })).toBe("m1");
    expect(appIdOfResponse({ notification: { request: { content: { data: {} } } } })).toBeNull();
    expect(appIdOfResponse(null)).toBeNull();
  });
  test("refuses an app whose notifications are off", async () => {
    await expect(scheduleAppNotification({ ...app, permissions: {} }, { title: "x" }, null)).rejects.toThrow();
    expect(scheduled).toHaveLength(0);
  });
});

describe("sending", () => {
  test("now, with a picture made from the app's color when it has none", async () => {
    await scheduleAppNotification(app, { title: "שלום", body: "עולם" }, null);
    expect(scheduled).toHaveLength(1);
    const { content, trigger } = scheduled[0];
    expect(trigger).toBeNull();
    expect(content.image).toBe("file:///docs/apps/m1/notify-icon.png");
    expect(files["file:///docs/apps/m1/notify-icon.png"]).toBeTruthy();
  });
  test("a saved picture is kept, and a new one forgets what it was drawn from", async () => {
    await saveAppNotificationIcon("m1", "data:image/png;base64,QUJD");
    expect(files["file:///docs/apps/m1/notify-icon.png"]).toBe("QUJD");
    await writeNotifyIconKey("m1", "✅|#34C759");
    expect(await readNotifyIconKey("m1")).toBe("✅|#34C759");
    await saveAppNotificationIcon("m1", "REVG");
    expect(await readNotifyIconKey("m1")).toBeNull();
  });
  test("api.notifications.send asks the app's screen first", async () => {
    let asked = 0;
    const ctx = { appId: "m1", notifyApp: async () => (asked++, app) };
    await handleAppRequest("remind", { op: "send", title: "היי" }, ctx);
    expect(asked).toBe(1);
    expect(scheduled[0].content.subtitle).toBe("היי");
  });
  test("refused: nothing is sent", async () => {
    const ctx = { appId: "m1", notifyApp: async () => { throw new Error("off"); } };
    await expect(handleAppRequest("remind", { op: "send", title: "x" }, ctx)).rejects.toThrow("off");
    await expect(handleAppRequest("remind", { op: "add", title: "x", inSeconds: 60 }, ctx)).rejects.toThrow("off");
    expect(scheduled).toHaveLength(0);
  });
  test("a reminder keeps its id and the app's own title", async () => {
    const ctx = { appId: "m1", notifyApp: async () => app };
    await handleAppRequest("remind", { op: "add", id: "milk", title: "חלב", body: "b", inSeconds: 60 }, ctx);
    expect(scheduled[0].trigger).toMatchObject({ type: "timeInterval", seconds: 60 });
    const list = await handleAppRequest("remind", { op: "list" }, ctx);
    expect(list).toEqual([expect.objectContaining({ id: "milk", title: "חלב", body: "b" })]);
  });
  test("status says whether they're on, without asking", async () => {
    expect(await handleAppRequest("remind", { op: "status" }, { appId: "m1", notificationsOn: () => true })).toBe(true);
    expect(await handleAppRequest("remind", { op: "status" }, { appId: "m1" })).toBe(false);
  });
});

describe("iPhone communication notifications", () => {
  const { nativeRequest, withoutNulls } = require("../appNotifications.js");
  test("the request for the phone: app name, picture, data without nulls", () => {
    const content = appNotificationContent(app, { title: "שלום", body: "b" }, { os: "ios", image: "file:///p.png", key: "k" });
    const r = nativeRequest(app, content, { type: "date", date: new Date(5000) }, 1000);
    expect(r).toMatchObject({ name: "משימות", appId: "m1", subtitle: "שלום", body: "b", imagePath: "file:///p.png", threadId: "app-m1", trigger: { type: "date", date: 5000 } });
    expect(r.data).toEqual({ appId: "m1", key: "k", title: "שלום" });
    expect(r.id).toMatch(/^app-m1-/);
    expect(nativeRequest(app, content, null).trigger).toBeNull();
    expect(nativeRequest(app, content, { type: "daily", hour: 8, minute: 0 }).trigger).toEqual({ type: "daily", hour: 8, minute: 0 });
  });
  test("nulls are dropped all the way down", () => {
    expect(withoutNulls({ a: null, b: { c: null, d: 1 }, e: [1, null] })).toEqual({ b: { d: 1 }, e: [1] });
  });
});
