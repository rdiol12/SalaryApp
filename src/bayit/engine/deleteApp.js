/**
 * Deleting a user-built app removes everything it left on the phone:
 * its folder (app.json, code modules, SQLite database, pictures it kept),
 * its database copy in memory and on the web, reminders it scheduled,
 * and the home screen profile file made for it.
 * The config side (the app and its saved values) is removeMiniApp in miniApps.js.
 *
 * Each step runs even when another fails; the result says what was removed.
 */
import * as FileSystem from "expo-file-system/legacy";
import { Platform } from "react-native";
import { deleteMiniAppFolder } from "./miniAppFiles.js";
import { forgetAppDb } from "./appDb.js";
import { forgetAppPackages } from "./appPackages.js";
import { cancelAppNotifications } from "./phoneActions.js";
import { profileFileName } from "./miniApps.js";
import { forgetAppChannel } from "./appNotifications.js";

export async function deleteAppFiles(app) {
  const id = app?.id;
  const out = { folder: false, database: false, reminders: 0, profile: false };
  if (!id) return out;
  const step = async (key, fn) => {
    try {
      const r = await fn();
      out[key] = r === undefined ? true : r;
    } catch (e) {
      console.warn("[apps] delete step failed", key, e?.message || e);
    }
  };
  // The database first, so a late save from a closing app is ignored.
  await step("database", () => forgetAppDb(id));
  forgetAppPackages(id);
  await step("folder", () => deleteMiniAppFolder(id));
  await step("reminders", () => cancelAppNotifications(id));
  await forgetAppChannel(id);
  // Its watched addresses ("push" with no server), and the app's Live Activity.
  await step("watches", () => require("./appWatches.js").removeAppWatches(id));
  try {
    require("../../shared/widgetBridge.js").setAppActivity(id, null);
  } catch {}
  if (Platform.OS !== "web" && FileSystem.cacheDirectory) {
    await step("profile", () => FileSystem.deleteAsync(`${FileSystem.cacheDirectory}${profileFileName(app)}`, { idempotent: true }));
  }
  return out;
}
