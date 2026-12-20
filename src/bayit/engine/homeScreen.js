/**
 * Putting a mini app on the phone's home screen. All offline.
 *
 * Android: the app asks the launcher to pin an icon (one tap to accept).
 *   Needs a build that has pinShortcut (modules/salary-widget).
 * iPhone: apps can't add icons themselves. The icon is a shortcut in the
 *   Shortcuts app ("Open URL" with the app's link, added to the home
 *   screen): it opens בית straight into the app. A web clip profile
 *   (.mobileconfig) went through Safari ("Open in בית?") or a web-app
 *   window, which showed as a second card in the app switcher, so the
 *   iPhone no longer uses it.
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
  if (Platform.OS === "ios") return "shortcuts";
  return "download";
};

export const originalIconBase64 = () => APP_ICON_BASE64;

/**
 * Adds the icon. Resolves with { ok, method } — method "pin" (Android
 * prompt shown), "shortcuts" (iPhone: link copied, Shortcuts opened),
 * "profile" (share sheet with the profile file opened),
 * "download" (web) or "needsBuild" (Android build without the feature).
 */
export async function addToHomeScreen(app, iconBase64) {
  const method = homeScreenMethod();
  if (method === "needsBuild") return { ok: false, method };
  if (method === "pin") {
    const ok = pinShortcut({ id: app.id, label: app.name, url: miniAppLink(app.id), iconBase64 });
    return { ok, method };
  }
  if (method === "shortcuts") {
    // The picture first ("Save Image" puts it in Photos, ready for the
    // last step in Shortcuts), then the link, then Shortcuts.
    await shareIconPicture(app, iconBase64).catch(() => false);
    await copyLink(app);
    const ok = await openShortcutsApp();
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

/** Opens a new shortcut in the Shortcuts app; true when it opened. */
export const openShortcutsApp = () =>
  Linking.openURL("shortcuts://create-shortcut").then(
    () => true,
    () => Linking.openURL("shortcuts://").then(() => true, () => false),
  );

/** Copies the app's link, ready to paste into "Open URL". */
export async function copyLink(app) {
  const link = miniAppLink(app.id);
  try {
    const Clipboard = require("expo-clipboard");
    await Clipboard.setStringAsync(link);
  } catch {
    await shareLinkForShortcuts(app);
  }
  return link;
}

/**
 * Shares the icon picture, so it can be saved to Photos ("Save Image") and
 * picked as the shortcut's picture on the home screen.
 */
export async function shareIconPicture(app, iconBase64) {
  if (!iconBase64) return false;
  const name = `${String(app.name || "app").replace(/[\\/:*?"<>|\s]/g, "-") || "app"}.png`;
  const path = `${FileSystem.cacheDirectory}${name}`;
  await FileSystem.writeAsStringAsync(path, String(iconBase64), { encoding: FileSystem.EncodingType.Base64 });
  if (!(await Sharing.isAvailableAsync())) return false;
  await Sharing.shareAsync(path, { mimeType: "image/png", UTI: "public.png", dialogTitle: t("תמונת האייקון") });
  return true;
}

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

/** iPhone: after the button copied the link and opened Shortcuts. */
export const IPHONE_STEPS = [
  "בחלון השיתוף מקישים \"שמירת תמונה\": תמונת האייקון נשמרת בתמונות. אחר כך נפתח קיצור חדש באפליקציית קיצורים, והקישור כבר מועתק.",
  "מקישים \"הוספת פעולה\", מחפשים \"בית\" ובוחרים \"פתיחת אפליקציה בבית\" ואת האפליקציה. (או: \"פתיחת URL\" ומדביקים את הקישור.)",
  "מקישים על השם למעלה ← \"הוספה למסך הבית\". נותנים שם, מקישים על הסמל ← \"בחירת תמונה\" ובוחרים את התמונה ששמרתם.",
  "האייקון פותח ישר את האפליקציה בתוך בית, בלי Safari ובלי חלון נוסף.",
];
