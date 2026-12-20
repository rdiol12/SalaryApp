// The main app's name on Android, for phones in languages without their own
// name in locales/ (Hebrew and English have one). The Expo "name" stays
// SalaryPro: it names the native projects the build finds.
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
