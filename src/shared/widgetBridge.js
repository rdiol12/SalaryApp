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

/**
 * iPhone: each app's icon picture for the widgets, lock screen and Live
 * Activities ({ appId: "file:///…png" }, the .ipa apps). The phone copies
 * them where the widget can read them and drops the ones not listed.
 * False on builds without it.
 */
export function setAppIcons(icons) {
  if (typeof Native?.setAppIcons !== "function") return false;
  try {
    return !!Native.setAppIcons(JSON.stringify(icons || {}));
  } catch (e) {
    console.warn("widget: could not save app icons", e);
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

// ---- The apps inside בית, in the phone's own places (engine/appSystem.js) ----

const has = (name) => typeof Native?.[name] === "function";
const safe = (fn, fallback) => {
  try {
    return fn();
  } catch (e) {
    console.warn("bayit system:", e?.message || e);
    return fallback;
  }
};

/**
 * Every app (appSystem.appIndex): iPhone search (Spotlight), Siri and
 * Shortcuts read it; the share menu uses it to pick an app. Also the widget
 * slots ({ appId: slot }) so each app's widget is its own entry in the
 * widget list. False on builds without it.
 */
export const setAppIndex = (index, slots = {}) =>
  has("setAppIndex") ? safe(() => !!Native.setAppIndex(JSON.stringify({ apps: index, slots })), false) : false;

/** True when this build can show an app's Live Activity (iOS) / ongoing notification (Android). */
export const canShowAppActivity = () => has("setAppActivity");

/** Shows or updates an app's Live Activity (appSystem.activityPayload), or ends it with null. */
export const setAppActivity = (appId, payload) =>
  has("setAppActivity") ? safe(() => !!Native.setAppActivity(String(appId), payload ? JSON.stringify(payload) : null), false) : false;

/**
 * A link Siri or Shortcuts asked בית to open (salarypro://app?id=..), or
 * null. Read once.
 */
export const takePendingLink = () => (has("takePendingLink") ? safe(() => Native.takePendingLink() || null, null) : null);

/** Calls fn when Siri / Shortcuts asks to open an app while בית runs. */
export function addPendingLinkListener(fn) {
  if (typeof Native?.addListener !== "function" || !has("takePendingLink")) return { remove() {} };
  return safe(() => Native.addListener("onPendingLink", fn), { remove() {} });
}

/**
 * Things shared to בית from the share menu, not yet handed to an app:
 * [{ id, at, items: [{ kind, text?, url?, file?, name?, mime?, size? }] }].
 * Files are already copied into בית's own folder. Read once.
 */
export function takeSharedItems() {
  if (!has("takeSharedItems")) return [];
  const text = safe(() => Native.takeSharedItems(), null);
  if (!text) return [];
  try {
    const list = JSON.parse(text);
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

/** Calls fn when something is shared to בית while it runs (Android). */
export function addSharedListener(fn) {
  if (typeof Native?.addListener !== "function" || !has("takeSharedItems")) return { remove() {} };
  return safe(() => Native.addListener("onShared", fn), { remove() {} });
}

/** Android: asks the launcher to add the "אפליקציות בית" widget already showing this app. */
export const canPinAppWidget = () => Platform.OS === "android" && has("pinAppWidget");
export const pinAppWidget = (appId) => (canPinAppWidget() ? safe(() => !!Native.pinAppWidget(String(appId)), false) : false);

/** What this build's native parts can do, checked on the phone: [{ name, ok, note }]. */
export function nativeSelfTest() {
  if (!has("selfTest")) return null;
  const text = safe(() => Native.selfTest(), null);
  try {
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
}

/**
 * iPhone: reloads every widget and listens `seconds` for the steps the widget
 * extension reports live ("launch +120ms\nsalary.start +300ms…"). Resolves
 * "" when it never started, or null on builds without the probe.
 */
export async function probeWidgets(seconds = 8) {
  if (Platform.OS !== "ios" || !has("probeWidgets")) return null;
  try {
    return String((await Native.probeWidgets(seconds)) ?? "");
  } catch {
    return null;
  }
}

/** iPhone: signing of the widget part, widgets on screens, a test Live Activity; text or null. */
export async function widgetDiagnostics() {
  if (Platform.OS !== "ios" || !has("widgetDiagnostics")) return null;
  try {
    return String((await Native.widgetDiagnostics()) ?? "");
  } catch (e) {
    return `diagnostics failed: ${e?.message || e}`;
  }
}

/** iPhone: this build can serve a file on the phone itself, for Safari (one-tap profiles). */
export const canServeFile = () => Platform.OS === "ios" && has("serveFile");

/** Serves text for a few minutes at http://127.0.0.1:<port>/<name>; resolves with the address or null. */
export async function serveFile(text, mime, name) {
  if (!canServeFile()) return null;
  try {
    return (await Native.serveFile(String(text), String(mime), String(name))) || null;
  } catch {
    return null;
  }
}

/**
 * Android: each pinned app icon's badge, drawn onto the icon's picture
 * (counts: { appId: number }). Returns how many icons changed.
 */
export const setShortcutBadges = (counts) =>
  has("setShortcutBadges") ? safe(() => Number(Native.setShortcutBadges(JSON.stringify(counts || {}))) || 0, 0) : 0;
