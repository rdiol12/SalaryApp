/**
 * Expo config plugin: lets a notification from an app inside Bayit show that
 * app's picture as its main icon on iPhone (a "communication notification",
 * modules/salary-widget/ios/AppNotification.swift).
 *
 * - Entitlement com.apple.developer.usernotifications.communication.
 * - INSendMessageIntent in NSUserActivityTypes.
 * Without them iOS shows the picture beside the notification instead.
 */
const { withEntitlementsPlist, withInfoPlist } = require("expo/config-plugins");

const withAppNotifications = (config) => {
  config = withEntitlementsPlist(config, (cfg) => {
    cfg.modResults["com.apple.developer.usernotifications.communication"] = true;
    return cfg;
  });
  return withInfoPlist(config, (cfg) => {
    const types = new Set(cfg.modResults.NSUserActivityTypes || []);
    types.add("INSendMessageIntent");
    cfg.modResults.NSUserActivityTypes = [...types];
    return cfg;
  });
};

module.exports = withAppNotifications;
