import { I18nManager } from "react-native";

// The app mirrors its own screens for Hebrew, so React Native must never
// flip them too (see plugins/withNoNativeRTL.js for iOS). Stored by the
// system, so on Android it holds from the next launch on.
try {
  I18nManager.allowRTL(false);
  I18nManager.forceRTL(false);
} catch (e) {
  // web
}

export { default } from "./src/bayit/Bayit.js";
