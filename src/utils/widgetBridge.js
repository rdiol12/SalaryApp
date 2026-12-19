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
