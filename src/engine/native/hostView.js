/**
 * Shows a native view an app made through the bridge (objc / java), such as a
 * map or a camera preview, inside its screen. Needs a build with bridge
 * version 2; older builds get null, and ReactTree shows a note instead.
 */
import { Platform } from "react-native";
import { requireOptionalNativeModule, requireNativeViewManager } from "expo-modules-core";

let View;
export function nativeHostView() {
  if (View !== undefined) return View;
  View = null;
  if (Platform.OS !== "ios" && Platform.OS !== "android") return View;
  const mod = requireOptionalNativeModule("NativePlugins");
  if (!mod || !(mod.bridgeVersion >= 2)) return View;
  try {
    View = requireNativeViewManager("NativePlugins");
  } catch {
    View = null;
  }
  return View;
}
