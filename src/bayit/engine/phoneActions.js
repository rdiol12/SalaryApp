/**
 * Phone features user scripts and blocks can use, from the packages the
 * app already ships (no network): haptics, local notifications, the share
 * sheet, printing / PDF, saving a file, and picking a photo.
 *
 * runPhoneAction(name, args, { appId }) runs one; App.js wires these into
 * the engine's action runner.
 */
import { Platform, Share } from "react-native";
import * as Haptics from "expo-haptics";
import * as Notifications from "expo-notifications";
import * as Print from "expo-print";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import * as ImagePicker from "expo-image-picker";
import { ensureNotificationPermission } from "../../shared/notifications.js";
import { keepImage } from "./miniAppFiles.js";

const IMPACT = { light: "Light", medium: "Medium", heavy: "Heavy" };
const NOTICE = { success: "Success", warning: "Warning", error: "Error" };

/** A file name with nothing that would break a path. */
export const safeFileName = (name) =>
  String(name || "file.txt").replace(/[\\/:*?"<>|]/g, "_").replace(/^\.+/, "").slice(0, 80) || "file.txt";

const mimeOf = (name) => {
  const ext = name.split(".").pop().toLowerCase();
  return { csv: "text/csv", json: "application/json", html: "text/html", md: "text/markdown" }[ext] || "text/plain";
};

/** Cancels the reminders an app scheduled and hasn't shown yet. */
export async function cancelAppNotifications(appId) {
  if (Platform.OS === "web" || !appId) return 0;
  const all = await Notifications.getAllScheduledNotificationsAsync();
  const mine = all.filter((n) => n?.content?.data?.appId === appId);
  await Promise.all(mine.map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)));
  return mine.length;
}

export const PHONE_ACTIONS = ["haptic", "notify", "share", "print", "saveFile", "pickImage"];

export async function runPhoneAction(name, args = {}, { appId } = {}) {
  switch (name) {
    case "haptic": {
      const style = String(args.style || "light");
      if (style === "selection") return Haptics.selectionAsync();
      if (NOTICE[style]) return Haptics.notificationAsync(Haptics.NotificationFeedbackType[NOTICE[style]]);
      return Haptics.impactAsync(Haptics.ImpactFeedbackStyle[IMPACT[style] || "Light"]);
    }
    case "notify": {
      if (Platform.OS === "web") return undefined;
      if (!(await ensureNotificationPermission())) return undefined;
      const seconds = Math.max(0, Math.min(Number(args.inSeconds) || 0, 60 * 60 * 24 * 365));
      return Notifications.scheduleNotificationAsync({
        content: { title: String(args.title || ""), body: String(args.body || ""), data: appId ? { appId } : {} },
        trigger: seconds >= 1 ? { type: "timeInterval", seconds: Math.round(seconds), repeats: false } : null,
      });
    }
    case "share":
      return Share.share({ message: String(args.text ?? "") });
    case "print": {
      const html = String(args.html || "");
      if (Platform.OS === "web") return Print.printAsync({ html });
      const { uri } = await Print.printToFileAsync({ html });
      if (await Sharing.isAvailableAsync()) return Sharing.shareAsync(uri, { mimeType: "application/pdf", UTI: "com.adobe.pdf" });
      return Print.printAsync({ uri });
    }
    case "saveFile": {
      const file = safeFileName(args.name);
      const text = String(args.text ?? "");
      if (Platform.OS === "web") {
        const url = URL.createObjectURL(new Blob([text], { type: mimeOf(file) }));
        const a = document.createElement("a");
        a.href = url;
        a.download = file;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        return undefined;
      }
      const path = `${FileSystem.cacheDirectory}${file}`;
      await FileSystem.writeAsStringAsync(path, text);
      return Sharing.shareAsync(path, { mimeType: mimeOf(file) });
    }
    case "pickImage": {
      const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.7 });
      if (r.canceled || !r.assets?.[0]?.uri) return undefined;
      const uri = appId ? await keepImage(appId, r.assets[0].uri) : r.assets[0].uri;
      if (typeof args.onPicked === "function" && args.key) args.onPicked(String(args.key), uri);
      return uri;
    }
    default:
      return undefined;
  }
}
