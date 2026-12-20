/**
 * Hands the home screen widget its data (iOS and Android).
 * The native side lives in modules/salary-widget: an App Group on iOS,
 * SharedPreferences on Android. In Expo Go and on the web the module is
 * missing and these calls do nothing.
 */
import { Platform } from "react-native";
import { requireOptionalNativeModule } from "expo-modules-core";

const Native = Platform.OS === "ios" || Platform.OS === "android" ? requireOptionalNativeModule("SalaryWidgetBridge") : null;

export const isWidgetSupported = () => !!Native;

/** Saves the snapshot for the widget; false when it could not be shared. */
export function setWidgetSnapshot(snapshot) {
  if (!Native) return false;
  try {
    return !!Native.setSnapshot(JSON.stringify(snapshot));
  } catch (e) {
    console.warn("widget: could not save snapshot", e);
    return false;
  }
}

/**
 * Every app's widget as one feed (src/bayit/engine/appWidgets.js), for the
 * "אפליקציות בית" widget. False on builds without it.
 */
export function setAppWidgets(feed) {
  if (typeof Native?.setAppWidgets !== "function") return false;
  try {
    return !!Native.setAppWidgets(JSON.stringify(feed));
  } catch (e) {
    console.warn("widget: could not save app widgets", e);
    return false;
  }
}

/** The App Group the widget reads from, or null when signing gave none. */
export function getWidgetAppGroup() {
  if (!Native) return null;
  try {
    return Native.getAppGroup() || null;
  } catch {
    return null;
  }
}

/**
 * Shows the running shift as a Live Activity (iOS lock screen and Dynamic
 * Island), or ends it when `activity` is null. Returns false where Live
 * Activities are unavailable or turned off.
 */
export function setShiftActivity(activity) {
  if (Platform.OS !== "ios" || !Native?.setShiftActivity) return false;
  try {
    return !!Native.setShiftActivity(activity ? JSON.stringify(activity) : null);
  } catch (e) {
    console.warn("widget: could not update the shift Live Activity", e);
    return false;
  }
}

/** True when this build can pin home screen icons (Android 8+, new builds). */
export const canPinShortcut = () => Platform.OS === "android" && typeof Native?.pinShortcut === "function";

/**
 * Android: asks the launcher to add a home screen icon that opens `url`.
 * Returns false where that isn't possible (iOS, older builds, launchers
 * that can't pin).
 */
export function pinShortcut({ id, label, url, iconBase64 }) {
  if (!canPinShortcut()) return false;
  try {
    return !!Native.pinShortcut(String(id), String(label), String(url), iconBase64 || null);
  } catch (e) {
    console.warn("shortcut: could not pin", e);
    return false;
  }
}

/**
 * iPhone: a file opened with "Open with SalaryPro" from the Files app may
 * need security-scoped access: copy it to the app's caches and return the
 * copy's uri. Elsewhere (or on older builds), the uri as it is.
 */
export function copyOpenedFile(uri) {
  if (Platform.OS !== "ios" || typeof Native?.copyOpenedFile !== "function") return uri;
  try {
    return Native.copyOpenedFile(String(uri)) || uri;
  } catch (e) {
    console.warn("open file: could not copy", e);
    return uri;
  }
}

/**
 * iOS: the time "סיים משמרת" was tapped on the Live Activity (lock screen or
 * Dynamic Island), or null. Read once: it is cleared, so a tap ends one shift.
 */
export function takePendingShiftEnd() {
  if (Platform.OS !== "ios" || typeof Native?.takePendingShiftEnd !== "function") return null;
  try {
    const text = Native.takePendingShiftEnd();
    const at = text ? new Date(text) : null;
    return at && !isNaN(at.getTime()) ? at : null;
  } catch {
    return null;
  }
}

/** Calls `fn` when the Live Activity's stop button is tapped while the app runs. */
export function addShiftStopListener(fn) {
  if (Platform.OS !== "ios" || typeof Native?.addListener !== "function") return { remove() {} };
  try {
    return Native.addListener("onShiftStopRequested", fn);
  } catch {
    return { remove() {} };
  }
}
