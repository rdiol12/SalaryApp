/**
 * Local notifications (expo-notifications), shared by the app's features.
 * Each feature uses its own identifiers, e.g. "work-alert-0".
 */
import { Platform } from "react-native";
import * as Notifications from "expo-notifications";

let handlerSet = false;
const setHandler = () => {
  if (handlerSet) return;
  handlerSet = true;
  // Show alerts even while the app is open.
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowAlert: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
};

/** Asks for permission once; returns true when notifications are allowed. */
export async function ensureNotificationPermission() {
  try {
    setHandler();
    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync("default", {
        name: "התראות",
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

/** Schedules a notification at `date`, replacing any earlier one with this id. */
export async function scheduleAt(id, date, title, body) {
  await cancelScheduled(id);
  if (!(date instanceof Date) || date.getTime() <= Date.now()) return;
  try {
    await Notifications.scheduleNotificationAsync({
      identifier: id,
      content: { title, body, sound: true },
      trigger: { date, channelId: "default" },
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
