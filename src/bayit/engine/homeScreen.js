/**
 * Putting a mini app on the phone's home screen. All offline.
 *
 * Android: the app asks the launcher to pin an icon (one tap to accept).
 *   Needs a build that has pinShortcut (modules/salary-widget).
 * iPhone: apps can't add icons themselves, so the app makes a small
 *   settings profile (.mobileconfig) with one home screen icon that opens
 *   the mini app's link. The user saves it to Files, opens it, and installs
 *   it in Settings. The Shortcuts app is the other way (see the guide).
 * Web: downloads the profile file.
 */
import { Platform, Linking, Share } from "react-native";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import { buildHomeScreenProfile, profileFileName, miniAppLink } from "./miniApps.js";
import { canPinShortcut, pinShortcut, canServeFile, serveFile } from "../../shared/widgetBridge.js";
import { APP_ICON_BASE64 } from "./appIconBase64.js";
import { t } from "../../shared/i18n";

export const homeScreenMethod = () => {
  if (Platform.OS === "android") return canPinShortcut() ? "pin" : "needsBuild";
  if (Platform.OS === "ios") return "profile";
  return "download";
};

export const originalIconBase64 = () => APP_ICON_BASE64;

/**
 * Adds the icon. Resolves with { ok, method } — method "pin" (Android
 * prompt shown), "profile" (share sheet with the profile file opened),
 * "download" (web) or "needsBuild" (Android build without the feature).
 */
export async function addToHomeScreen(app, iconBase64) {
  const method = homeScreenMethod();
  if (method === "needsBuild") return { ok: false, method };
  if (method === "pin") {
    const ok = pinShortcut({ id: app.id, label: app.name, url: miniAppLink(app.id), iconBase64 });
    return { ok, method };
  }
  const profile = buildHomeScreenProfile(app, { iconBase64 });
  const name = profileFileName(app);
  if (method === "download") {
    const url = URL.createObjectURL(new Blob([profile], { type: "application/x-apple-aspen-config" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return { ok: true, method };
  }
  // One tap: the profile comes from a tiny server on the phone itself, and
  // Safari hands it straight to Settings (no saving to Files).
  if (canServeFile()) {
    const url = await serveFile(profile, "application/x-apple-aspen-config", name);
    if (url && (await Linking.openURL(url).then(() => true, () => false))) return { ok: true, method: "safari" };
  }
  const path = `${FileSystem.cacheDirectory}${name}`;
  await FileSystem.writeAsStringAsync(path, profile);
  if (!(await Sharing.isAvailableAsync())) throw new Error(t("אין אפשרות לשתף במכשיר הזה"));
  await Sharing.shareAsync(path, {
    mimeType: "application/x-apple-aspen-config",
    UTI: "com.apple.mobileconfig",
    dialogTitle: t("אייקון למסך הבית"),
  });
  return { ok: true, method };
}

/** The Shortcuts way (iPhone): shares the link, then opens Shortcuts. */
export async function shareLinkForShortcuts(app) {
  const link = miniAppLink(app.id);
  try {
    await Share.share({ message: link });
  } catch {}
  return link;
}

export const openShortcutsApp = () => Linking.openURL("shortcuts://create-shortcut").catch(() => Linking.openURL("shortcuts://").catch(() => {}));

/** Steps shown on iPhone, for the profile and for Shortcuts. */
export const PROFILE_STEPS = [
  "בחלון השיתוף בוחרים \"שמירה בקבצים\" ושומרים.",
  "פותחים את אפליקציית הקבצים ומקישים על הקובץ ששמרתם.",
  "פותחים את ההגדרות ← \"פרופיל הורד\" ← התקנה. iOS יכתוב \"לא מאומת\", זה תקין כי הקובץ נוצר בטלפון.",
  "האייקון מופיע במסך הבית ופותח ישר את האפליקציה.",
];

/** Steps on iPhone builds that open the profile in Safari (one tap). */
export const SAFARI_STEPS = [
  "Safari שואל אם להוריד פרופיל תצורה: מקישים \"אישור\".",
  "בהגדרות, למעלה: \"פרופיל הורד\" ← התקנה. iOS יכתוב \"לא מאומת\", זה תקין כי הקובץ נוצר בטלפון.",
  "האייקון מופיע במסך הבית ופותח ישר את האפליקציה.",
];

/** The steps for this build. */
export const profileSteps = () => (canServeFile() ? SAFARI_STEPS : PROFILE_STEPS);

/** Opens the Settings app (its top shows "Profile Downloaded"). */
export const openSettingsApp = () => Linking.openURL("App-prefs:").catch(() => Linking.openURL("app-settings:").catch(() => {}));

export const SHORTCUTS_STEPS = [
  "מעתיקים את הקישור (חלון השיתוף ← העתקה).",
  "באפליקציית קיצורים: קיצור חדש ← הוספת פעולה ← \"פתיחת URL\" ← מדביקים את הקישור.",
  "מקישים על שם הקיצור ← \"הוספה למסך הבית\", בוחרים שם ותמונה.",
];
