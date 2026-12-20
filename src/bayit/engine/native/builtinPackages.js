/**
 * Native packages every build of SalaryApp has, for apps in "האפליקציות שלי"
 * (besides the ones a build adds through nativePackages.generated.js).
 *
 * Expo UI gives apps real SwiftUI views on the iPhone and Jetpack Compose on
 * Android, the same way Expo's own docs show them:
 *   import { Host, VStack, Text, Toggle } from "@expo/ui/swift-ui";
 *   import { padding, font } from "@expo/ui/swift-ui/modifiers";
 * The modifiers run inside the sandbox (they only make plain objects); the
 * views are drawn here by ReactTree.
 */
import { Platform } from "react-native";

const version = "58.2";
const only = (os, load) => () => {
  if (Platform.OS !== os) throw new Error(os === "ios" ? "SwiftUI is on the iPhone only" : "Jetpack Compose is on Android only");
  return load();
};

export const BUILTIN_PACKAGES = {
  // Works on both: SwiftUI on the iPhone, Jetpack Compose on Android.
  "@expo/ui": { version, load: () => require("@expo/ui") },
  "@expo/ui/swift-ui": { version, load: only("ios", () => require("@expo/ui/swift-ui")) },
  "@expo/ui/jetpack-compose": { version, load: only("android", () => require("@expo/ui/jetpack-compose")) },
};
