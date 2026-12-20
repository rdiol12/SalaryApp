// The main app's name on Android, for phones in languages without their own
// name in locales/ (Hebrew and English have one). The Expo "name" in app.json
// is Bayit: it names the native projects (Bayit.xcodeproj, Bayit.app), which
// the build finds by searching, so no path in CI depends on it.
const { withStringsXml, AndroidConfig } = require("expo/config-plugins");

module.exports = function withAppName(config, name = "בית") {
  return withStringsXml(config, (c) => {
    c.modResults = AndroidConfig.Strings.setStringItem(
      [AndroidConfig.Resources.buildResourceItem({ name: "app_name", value: name })],
      c.modResults,
    );
    return c;
  });
};
