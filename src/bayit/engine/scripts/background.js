/**
 * Scripts that run in the background ("background" event): the phone wakes
 * the app now and then (iOS decides when: at least 15 minutes apart, often
 * less often, and not after the app was swiped away), and every script
 * block set to "ברקע" runs, like other event scripts.
 *
 * The task has to be defined when the app's code loads, so this file is
 * imported from App.js. On builds without the packages it does nothing.
 */
import { Platform } from "react-native";

export const BACKGROUND_TASK = "salaryapp-background-scripts";
export const BACKGROUND_MINUTES = 15;

let TaskManager = null;
let BackgroundTask = null;
if (Platform.OS === "ios" || Platform.OS === "android") {
  try {
    TaskManager = require("expo-task-manager");
    BackgroundTask = require("expo-background-task");
  } catch {
    TaskManager = null;
    BackgroundTask = null;
  }
}

let handler = null;
/** What runs when the phone wakes the app (fire("background")). */
export const setBackgroundHandler = (fn) => {
  handler = fn;
};

if (TaskManager && BackgroundTask) {
  try {
    TaskManager.defineTask(BACKGROUND_TASK, async () => {
      try {
        if (handler) await handler();
        // Apps' watched addresses ("push" with no server, engine/appWatches.js):
        // needs nothing from the screen, so it also runs when בית wasn't open.
        await require("../appWatches.js").runWatches();
        return BackgroundTask.BackgroundTaskResult.Success;
      } catch {
        return BackgroundTask.BackgroundTaskResult.Failed;
      }
    });
  } catch {
    // Older build: no background scripts.
  }
}

// Who wants the task: "scripts" (background script blocks), "watches" (apps' watched addresses).
const wants = { scripts: false, watches: false };

/** Registers the task while scripts or watches want it, and removes it otherwise. */
export async function syncBackgroundTask(want, who = "scripts") {
  wants[who] = !!want;
  const wanted = Object.values(wants).some(Boolean);
  if (!TaskManager || !BackgroundTask) return false;
  try {
    const registered = await TaskManager.isTaskRegisteredAsync(BACKGROUND_TASK);
    if (wanted && !registered) {
      await BackgroundTask.registerTaskAsync(BACKGROUND_TASK, { minimumInterval: BACKGROUND_MINUTES });
    } else if (!wanted && registered) {
      await BackgroundTask.unregisterTaskAsync(BACKGROUND_TASK);
    }
    return true;
  } catch (e) {
    console.warn("[engine] background task:", e?.message || e);
    return false;
  }
}
