/**
 * Notifications from the apps inside בית. Each app's notifications carry its
 * own name and its own picture, are on only when the user turned them on for
 * that app (app.permissions.notifications), and open that app when tapped.
 *
 * Everything is local (expo-notifications): בית has no server, so nothing is
 * pushed from the internet. An app sends now, at a time, or on repeat.
 *
 * What the phone shows:
 *  - iPhone: a "communication notification": the app's picture is the big
 *    icon (בית's icon becomes a small badge on it), the app's name is the
 *    title, its own title under it. Builds without the native part, or a
 *    signing without that entitlement, show the picture on the side instead.
 *  - Android: "<app name> · <title>", the app's picture as the large icon,
 *    the app's color, and a notification category of its own per app, so it
 *    can also be silenced in Android's settings.
 */
import { Platform } from "react-native";
import { t } from "../../shared/i18n";

const native = Platform.OS === "ios" || Platform.OS === "android";

/** The app's notifications channel on Android (one per app). */
export const appChannelId = (appId) => `app-${appId}`;

/** True when the user turned notifications on for this app. */
export const notificationsAllowed = (app) => app?.permissions?.notifications === true;

/** Plain JSON the app attaches to a notification (small, no functions). Pure. */
export function cleanNotificationData(v) {
  if (v == null) return undefined;
  let json;
  try {
    json = JSON.stringify(v);
  } catch {
    throw new Error(t("הנתונים של ההתראה לא תקינים"));
  }
  if (json === undefined) return undefined;
  if (json.length > 4000) throw new Error(t("הנתונים של ההתראה גדולים מדי"));
  return JSON.parse(json);
}

/**
 * The notification's content, with the app's name and picture. Pure.
 * args: { title, body, data, sound }. extra: { key, when } kept in data.
 */
export function appNotificationContent(app, args = {}, { os = Platform.OS, image = null, key = null, when = null, test = false } = {}) {
  const name = String(app?.name || t("אפליקציה"));
  const title = String(args.title ?? "").slice(0, 200);
  const body = String(args.body ?? "").slice(0, 2000);
  const content = {
    title: name,
    body,
    sound: args.sound === false ? false : true,
    data: { appId: app?.id || null, key, when, title, user: cleanNotificationData(args.data) ?? null, ...(test ? { test: true } : {}) },
  };
  if (os === "ios") {
    if (title) content.subtitle = title;
    content.threadIdentifier = appChannelId(app?.id);
  } else {
    if (title) content.title = `${name} · ${title}`;
    if (/^#[0-9a-f]{6}$/i.test(String(app?.color || ""))) content.color = app.color;
  }
  if (image) content.image = image;
  return content;
}

// ---- the app's picture ----

const iconPath = (appId) => {
  const { MINI_APPS_DIR } = require("./miniAppFiles.js");
  return MINI_APPS_DIR && appId ? `${MINI_APPS_DIR}${appId}/notify-icon.png` : null;
};

/** Saves the picture shown on this app's notifications (PNG as base64). */
export async function saveAppNotificationIcon(appId, base64) {
  const path = iconPath(appId);
  if (!path || !base64) return null;
  const FileSystem = require("expo-file-system/legacy");
  const dir = path.slice(0, path.lastIndexOf("/") + 1);
  if (!(await FileSystem.getInfoAsync(dir)).exists) await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
  await FileSystem.writeAsStringAsync(path, String(base64).replace(/^data:image\/\w+;base64,/, ""), { encoding: "base64" });
  // A new picture: whatever it was drawn from before no longer applies.
  await FileSystem.deleteAsync(path.replace(/\.png$/, ".key"), { idempotent: true });
  return path;
}

/** The emoji and color the saved picture was drawn from (see AppIconMaker.js). */
export async function readNotifyIconKey(appId) {
  const path = iconPath(appId);
  if (!path) return null;
  try {
    const FileSystem = require("expo-file-system/legacy");
    const keyFile = path.replace(/\.png$/, ".key");
    if (!(await FileSystem.getInfoAsync(keyFile)).exists || !(await FileSystem.getInfoAsync(path)).exists) return null;
    return await FileSystem.readAsStringAsync(keyFile);
  } catch {
    return null;
  }
}

export async function writeNotifyIconKey(appId, key) {
  const path = iconPath(appId);
  if (!path) return;
  const FileSystem = require("expo-file-system/legacy");
  await FileSystem.writeAsStringAsync(path.replace(/\.png$/, ".key"), String(key));
}

/** The app's picture as a file, made from its color when it has none yet. */
export async function appNotificationIcon(app) {
  const path = iconPath(app?.id);
  if (!path) return null;
  try {
    const FileSystem = require("expo-file-system/legacy");
    if ((await FileSystem.getInfoAsync(path)).exists) return path;
    const { plainIconBase64 } = require("./iconPng.js");
    return await saveAppNotificationIcon(app.id, plainIconBase64(app.color));
  } catch (e) {
    console.warn("[apps] notification picture", e?.message || e);
    return null;
  }
}

// ---- sending ----

const androidChannel = async (Notifications, app) => {
  if (Platform.OS !== "android") return;
  await Notifications.setNotificationChannelAsync(appChannelId(app.id), {
    name: String(app.name || t("אפליקציה")),
    importance: Notifications.AndroidImportance.HIGH,
    lightColor: /^#[0-9a-f]{6}$/i.test(String(app.color || "")) ? app.color : undefined,
  });
};

/** The phone's permission for בית itself (asked once). */
const phoneAllows = async () => {
  const { ensureNotificationPermission } = require("../../shared/notifications.js");
  if (!(await ensureNotificationPermission())) throw new Error(t("ההתראות של בית כבויות בהגדרות הטלפון"));
};

/**
 * Shows or schedules one notification for an app. trigger is an
 * expo-notifications trigger without the channel, or null for now.
 * Returns the system's id.
 */
export async function scheduleAppNotification(app, args, trigger, extra = {}) {
  if (!native) throw new Error(t("זה עובד רק בטלפון"));
  if (!notificationsAllowed(app)) throw new Error(t("ההתראות של {0} כבויות", app?.name || ""));
  await phoneAllows();
  const Notifications = require("expo-notifications");
  await androidChannel(Notifications, app);
  const image = await appNotificationIcon(app);
  const content = appNotificationContent(app, args, { image, ...extra });
  // iPhone: the app's picture as the notification's main icon, when this
  // build has it (modules/salary-widget, AppNotification.swift).
  const ios = Platform.OS === "ios" ? iosNative() : null;
  if (ios) return (await ios.scheduleAppNotification(JSON.stringify(nativeRequest(app, content, trigger)))).id;
  const channel = Platform.OS === "android" ? { channelId: appChannelId(app.id) } : {};
  return Notifications.scheduleNotificationAsync({
    content,
    trigger: trigger ? { ...trigger, ...channel } : Platform.OS === "android" ? channel : null,
  });
}

const iosNative = () => {
  try {
    const m = require("expo-modules-core").requireOptionalNativeModule("SalaryWidgetBridge");
    return typeof m?.scheduleAppNotification === "function" ? m : null;
  } catch {
    return null;
  }
};

/** JSON values without nulls (iOS can't keep null in a notification). Pure. */
export const withoutNulls = (v) => {
  if (Array.isArray(v)) return v.filter((x) => x != null).map(withoutNulls);
  if (v && typeof v === "object") {
    const out = {};
    for (const [k, x] of Object.entries(v)) if (x != null) out[k] = withoutNulls(x);
    return out;
  }
  return v;
};

/** What AppNotification.swift takes (iPhone communication notification). Pure. */
export function nativeRequest(app, content, trigger, now = Date.now()) {
  let t = null;
  if (trigger?.type === "date") t = { type: "date", date: new Date(trigger.date).getTime() };
  else if (trigger) t = withoutNulls({ ...trigger, channelId: undefined });
  return {
    id: `app-${app.id}-${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    name: content.title,
    appId: app.id,
    subtitle: content.subtitle || "",
    body: content.body || "",
    sound: content.sound !== false,
    threadId: content.threadIdentifier || appChannelId(app.id),
    data: withoutNulls(content.data || {}),
    imagePath: content.image || null,
    trigger: t,
  };
}

/** Shows a notification for an app right now. */
export const sendAppNotification = (app, args, extra) => scheduleAppNotification(app, args, null, extra);

/** Removes an app's channel on Android (when it is deleted). */
export async function forgetAppChannel(appId) {
  if (Platform.OS !== "android" || !appId) return;
  try {
    await require("expo-notifications").deleteNotificationChannelAsync(appChannelId(appId));
  } catch {}
}

/**
 * Whether a notification may show now: one from an app shows only while
 * that app still exists and its notifications are on. Pure.
 */
export function mayShowNotification(notification, apps = []) {
  const data = notification?.request?.content?.data || {};
  const appId = data.appId;
  // No app, or the test the user sent from the app's settings.
  if (!appId || data.test === true) return true;
  const app = apps.find((a) => a.id === appId);
  return notificationsAllowed(app);
}

/** The app a tapped notification belongs to, or null. Pure. */
export const appIdOfResponse = (response) => {
  const id = response?.notification?.request?.content?.data?.appId;
  return typeof id === "string" && id ? id : null;
};

/** The question asked the first time an app wants to notify. */
export const askNotificationsText = (name) => ({
  title: t("התראות"),
  body: t("לאפשר ל-{0} לשלוח התראות? הן יופיעו עם השם והתמונה של {0}. אפשר לכבות בכל רגע ב\"האפליקציות שלי\".", name),
});
