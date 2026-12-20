// The app mirrors its own screens for Hebrew (src/shared/theme.js), so React
// Native must not mirror them a second time. React Native flips layouts when
// the app's language is right-to-left; since the app has a Hebrew localization
// (locales/he.json, for the name בית) iOS reports Hebrew, so RTL is turned off
// here before React Native starts. Android gets the same through
// I18nManager.allowRTL(false) in App.js.
const { withAppDelegate } = require("expo/config-plugins");

const LINE = "    RCTI18nUtil.sharedInstance().allowRTL(false)\n    RCTI18nUtil.sharedInstance().forceRTL(false)\n";

module.exports = function withNoNativeRTL(config) {
  return withAppDelegate(config, (c) => {
    const src = c.modResults.contents;
    if (src.includes("allowRTL(false)")) return c;
    const anchor = /(didFinishLaunchingWithOptions launchOptions:[^{]*\{\n)/;
    if (!anchor.test(src)) throw new Error("withNoNativeRTL: AppDelegate launch method not found");
    c.modResults.contents = src.replace(anchor, `$1${LINE}`);
    return c;
  });
};
