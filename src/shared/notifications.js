/**
 * Local notifications (expo-notifications), shared by the app's features.
 * Each feature uses its own identifiers, e.g. "work-alert-0".
 */
import { Platform, Linking } from "react-native";
import * as Notifications from "expo-notifications";
import { t } from "./i18n";

let handlerSet = false;
let filter = null;
/**
 * Decides whether a notification shows while בית is open (an app's
 * notifications only while they're on for it). null shows everything.
 */
export function setNotificationFilter(fn) {
  filter = typeof fn === "function" ? fn : null;
  setHandler();
}
const setHandler = () => {
  if (handlerSet) return;
  handlerSet = true;
  // Show alerts even while the app is open.
  Notifications.setNotificationHandler({
    handleNotification: async (notification) => {
      let show = true;
      try {
        show = filter ? filter(notification) !== false : true;
      } catch {}
      return {
        shouldShowBanner: show,
        shouldShowList: show,
        shouldPlaySound: show,
        shouldSetBadge: false,
      };
    },
  });
};

/** Asks for permission once; returns true when notifications are allowed. */
export async function ensureNotificationPermission() {
  try {
    setHandler();
    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync("default", {
        name: t("התראות"),
        importance: Notifications.AndroidImportance.HIGH,
      });
    }
    const current = await Notifications.getPermissionsAsync();
    if (current.granted) return true;
    const asked = await Notifications.requestPermissionsAsync();
    return !!asked.granted;
  } catch (e) {
    console.warn("Notification permission failed", e);
    return false;
  }
}

/**
 * The current permission, without asking:
 * "granted", "denied", "undetermined" (never asked) or "unavailable".
 */
export async function getNotificationStatus() {
  try {
    const p = await Notifications.getPermissionsAsync();
    if (p.granted) return "granted";
    // iOS "provisional" (3) and "ephemeral" (4) also deliver notifications.
    const ios = p.ios?.status;
    if (ios === 3 || ios === 4) return "granted";
    return p.status === "undetermined" ? "undetermined" : "denied";
  } catch (e) {
    return "unavailable";
  }
}

/**
 * Asks for permission while the system can still show its prompt. Once the
 * person said no, iOS will not ask again, so this opens the app's page in
 * Settings instead. Returns the status after asking.
 */
export async function requestNotificationPermission() {
  const before = await getNotificationStatus();
  if (before === "granted" || before === "unavailable") return before;
  let canAsk = before === "undetermined";
  if (!canAsk) {
    try {
      canAsk = !!(await Notifications.getPermissionsAsync()).canAskAgain;
    } catch {}
  }
  if (canAsk) {
    await ensureNotificationPermission();
    return getNotificationStatus();
  }
  Linking.openSettings().catch(() => {});
  return before;
}

/** Schedules a notification at `date`, replacing any earlier one with this id. */
export async function scheduleAt(id, date, title, body) {
  await cancelScheduled(id);
  if (!(date instanceof Date) || date.getTime() <= Date.now()) return;
  try {
    await Notifications.scheduleNotificationAsync({
      identifier: id,
      content: { title, body, sound: true },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date,
        channelId: "default",
      },
    });
  } catch (e) {
    console.warn("Scheduling notification failed", e);
  }
}

export async function cancelScheduled(id) {
  try {
    await Notifications.cancelScheduledNotificationAsync(id);
  } catch {}
}
