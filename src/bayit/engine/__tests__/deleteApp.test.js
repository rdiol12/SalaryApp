/**
 * Deleting an app removes its folder, database, reminders and profile file,
 * and a late database save can't bring it back.
 */
jest.mock("react-native", () => ({ Platform: { OS: "ios" }, Appearance: { setColorScheme() {} }, StyleSheet: { flatten: (s) => s }, Share: {} }));
const files = {};
jest.mock("expo-file-system/legacy", () => ({
  documentDirectory: "file:///docs/",
  cacheDirectory: "file:///cache/",
  EncodingType: { Base64: "base64" },
  getInfoAsync: jest.fn(async (p) => ({ exists: Object.keys(files).some((f) => f === p || f.startsWith(p.replace(/\/?$/, "/"))) })),
  readAsStringAsync: jest.fn(async (p) => files[p]),
  writeAsStringAsync: jest.fn(async (p, v) => { files[p] = v; }),
  makeDirectoryAsync: jest.fn(async () => {}),
  deleteAsync: jest.fn(async (p) => {
    Object.keys(files).forEach((f) => { if (f === p || f.startsWith(p.replace(/\/?$/, "/"))) delete files[f]; });
  }),
}));
jest.mock("expo-sharing", () => ({}));
jest.mock("expo-document-picker", () => ({}));
jest.mock("expo-haptics", () => ({}));
jest.mock("expo-print", () => ({}));
jest.mock("expo-image-picker", () => ({}));
jest.mock("../../../shared/notifications.js", () => ({ ensureNotificationPermission: async () => true }));
const scheduled = [
  { identifier: "a", content: { data: { appId: "mabc" } } },
  { identifier: "b", content: { data: { appId: "mother" } } },
  { identifier: "c", content: { data: {} } },
];
jest.mock("expo-notifications", () => ({
  getAllScheduledNotificationsAsync: jest.fn(async () => scheduled),
  cancelScheduledNotificationAsync: jest.fn(async () => {}),
}));

const Notifications = require("expo-notifications");
const { deleteAppFiles } = require("../deleteApp.js");
const { saveAppDb, loadAppDb, allAppDbs } = require("../appDb.js");

test("removes the folder, database, its own reminders and the profile file", async () => {
  files["file:///docs/miniapps/mabc/app.json"] = "{}";
  files["file:///docs/miniapps/mabc/modules/App.jsx"] = "x";
  files["file:///docs/miniapps/mabc/images/p.jpg"] = "x";
  files["file:///docs/miniapps/mother/app.json"] = "{}";
  files["file:///cache/Notes.mobileconfig"] = "x";
  await saveAppDb("mabc", "AAAA");
  await saveAppDb("mother", "BBBB");
  expect(files["file:///docs/miniapps/mabc/data.sqlite"]).toBe("AAAA");

  const r = await deleteAppFiles({ id: "mabc", name: "Notes" });
  expect(r.reminders).toBe(1);
  expect(Notifications.cancelScheduledNotificationAsync).toHaveBeenCalledWith("a");
  expect(Notifications.cancelScheduledNotificationAsync).toHaveBeenCalledTimes(1);
  expect(Object.keys(files).filter((f) => f.includes("/mabc/"))).toEqual([]);
  expect(files["file:///cache/Notes.mobileconfig"]).toBeUndefined();
  expect(files["file:///docs/miniapps/mother/app.json"]).toBe("{}");
  expect(allAppDbs()).toEqual({ mother: "BBBB" });

  // A closing app's last save arrives after the delete: it is ignored.
  await saveAppDb("mabc", "CCCC");
  expect(files["file:///docs/miniapps/mabc/data.sqlite"]).toBeUndefined();
  expect(await loadAppDb("mabc")).toBeNull();
});
