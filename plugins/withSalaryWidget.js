/**
 * Expo config plugin: adds the iOS home screen widget (WidgetKit extension)
 * to the Xcode project that `expo prebuild` generates.
 *
 * - The widget's sources live in /targets/widget and are copied to
 *   ios/SalaryWidget on every prebuild, together with SharedGroup.swift and
 *   ShiftActivityAttributes.swift and ShiftStopIntent.swift from the app-side module
 *   (modules/salary-widget), so both sides find the same App Group the same
 *   way and share the running shift's Live Activity type.
 * - The app's Info.plist gets NSSupportsLiveActivities.
 * - The app and the widget both get the App Group entitlement.
 */
const fs = require("fs");
const path = require("path");
const {
  withDangerousMod,
  withEntitlementsPlist,
  withInfoPlist,
  withXcodeProject,
} = require("expo/config-plugins");

const TARGET = "SalaryWidget";
const APP_GROUP = "group.com.salarypro.app";
const SOURCES_DIR = path.join("targets", "widget");
// Shared with the app-side module: the App Group lookup and the running
// shift's Live Activity type (ActivityKit needs the same type on both sides).
const SHARED_SWIFT = ["SharedGroup.swift", "ShiftActivityAttributes.swift", "ShiftStopIntent.swift", "AppActivityAttributes.swift"].map((name) =>
  path.join("modules", "salary-widget", "ios", name),
);
// The app's own minimum (app.json); the Live Activity needs 16.1.
const DEPLOYMENT_TARGET = "16.4";

const withAppGroup = (config) =>
  withEntitlementsPlist(config, (cfg) => {
    const key = "com.apple.security.application-groups";
    const groups = new Set(cfg.modResults[key] || []);
    groups.add(APP_GROUP);
    cfg.modResults[key] = [...groups];
    return cfg;
  });

const withLiveActivities = (config) =>
  withInfoPlist(config, (cfg) => {
    cfg.modResults.NSSupportsLiveActivities = true;
    return cfg;
  });

/** Files copied into ios/SalaryWidget: [source, name in the target]. */
const widgetFiles = (projectRoot) => {
  const dir = path.join(projectRoot, SOURCES_DIR);
  const files = fs
    .readdirSync(dir)
    .filter((f) => !f.startsWith("."))
    .map((f) => [path.join(dir, f), f]);
  SHARED_SWIFT.forEach((file) => files.push([path.join(projectRoot, file), path.basename(file)]));
  return files;
};

const withWidgetFiles = (config) =>
  withDangerousMod(config, [
    "ios",
    (cfg) => {
      const dest = path.join(cfg.modRequest.platformProjectRoot, TARGET);
      fs.mkdirSync(dest, { recursive: true });
      widgetFiles(cfg.modRequest.projectRoot).forEach(([src, name]) =>
        fs.copyFileSync(src, path.join(dest, name)),
      );
      return cfg;
    },
  ]);

const quoted = (v) => `"${v}"`;

const withWidgetTarget = (config) =>
  withXcodeProject(config, (cfg) => {
    const project = cfg.modResults;
    if (project.pbxTargetByName(TARGET) || project.pbxTargetByName(quoted(TARGET))) {
      return cfg;
    }

    const names = widgetFiles(cfg.modRequest.projectRoot).map(([, name]) => name);
    const swiftFiles = names.filter((n) => n.endsWith(".swift"));
    const bundleId = `${cfg.ios.bundleIdentifier}.widget`;

    // addTarget only links the app to the widget when these sections exist.
    const objects = project.hash.project.objects;
    objects.PBXTargetDependency = objects.PBXTargetDependency || {};
    objects.PBXContainerItemProxy = objects.PBXContainerItemProxy || {};

    // Target, its product, the "Copy Files" (PlugIns) phase in the app and
    // the app's dependency on it.
    const target = project.addTarget(TARGET, "app_extension", TARGET, bundleId);

    // The embed phase must copy into PlugIns and strip nothing.
    const copyPhases = project.hash.project.objects.PBXCopyFilesBuildPhase || {};
    const appTarget = project.getFirstTarget().firstTarget;
    Object.entries(copyPhases).forEach(([key, phase]) => {
      if (typeof phase !== "object" || !phase.files) return;
      const embedsWidget = phase.files.some((f) =>
        String(f.comment || "").includes(`${TARGET}.appex`),
      );
      if (!embedsWidget) return;
      const name = "Embed Foundation Extensions";
      phase.name = quoted(name);
      copyPhases[`${key}_comment`] = name;
      // Embed right after Resources, before the app's script phases, so
      // Xcode does not report a dependency cycle.
      const phases = appTarget.buildPhases;
      const from = phases.findIndex((p) => p.value === key);
      const [entry] = phases.splice(from, 1);
      entry.comment = name;
      const resources = phases.findIndex((p) => p.comment === "Resources");
      phases.splice(resources >= 0 ? resources + 1 : phases.length, 0, entry);
    });

    // Group with the target's files, under the project's main group.
    const group = project.addPbxGroup(names, TARGET, TARGET);
    const mainGroupId = project.getFirstProject().firstProject.mainGroup;
    project.addToPbxGroup(group.uuid, mainGroupId);

    project.addBuildPhase(swiftFiles, "PBXSourcesBuildPhase", "Sources", target.uuid);
    project.addBuildPhase([], "PBXResourcesBuildPhase", "Resources", target.uuid);
    // SwiftUI and WidgetKit are linked automatically from the Swift imports.
    project.addBuildPhase([], "PBXFrameworksBuildPhase", "Frameworks", target.uuid);

    const settings = {
      APPLICATION_EXTENSION_API_ONLY: "YES",
      ASSETCATALOG_COMPILER_GLOBAL_ACCENT_COLOR_NAME: "AccentColor",
      CLANG_ENABLE_MODULES: "YES",
      CODE_SIGN_ENTITLEMENTS: quoted(`${TARGET}/${TARGET}.entitlements`),
      CODE_SIGN_STYLE: "Automatic",
      CURRENT_PROJECT_VERSION: quoted(cfg.ios.buildNumber || "1"),
      GENERATE_INFOPLIST_FILE: "NO",
      INFOPLIST_FILE: quoted(`${TARGET}/Info.plist`),
      IPHONEOS_DEPLOYMENT_TARGET: DEPLOYMENT_TARGET,
      LD_RUNPATH_SEARCH_PATHS: quoted(
        "$(inherited) @executable_path/Frameworks @executable_path/../../Frameworks",
      ),
      MARKETING_VERSION: quoted(cfg.version || "1.0.0"),
      // The page button (iOS 17) uses App Intents; older iOS runs without it.
      OTHER_LDFLAGS: quoted("$(inherited) -weak_framework AppIntents"),
      PRODUCT_BUNDLE_IDENTIFIER: quoted(bundleId),
      PRODUCT_NAME: quoted("$(TARGET_NAME)"),
      SDKROOT: "iphoneos",
      SKIP_INSTALL: "YES",
      SWIFT_EMIT_LOC_STRINGS: "YES",
      SWIFT_VERSION: "5.0",
      TARGETED_DEVICE_FAMILY: quoted("1,2"),
    };
    const listId = target.pbxNativeTarget.buildConfigurationList;
    const list = project.pbxXCConfigurationList()[listId];
    const configs = project.pbxXCBuildConfigurationSection();
    list.buildConfigurations.forEach(({ value }) => {
      const buildSettings = configs[value].buildSettings;
      Object.assign(buildSettings, settings);
      if (configs[value].name === "Debug") {
        buildSettings.SWIFT_ACTIVE_COMPILATION_CONDITIONS = "DEBUG";
        buildSettings.SWIFT_OPTIMIZATION_LEVEL = quoted("-Onone");
      } else {
        delete buildSettings.GCC_PREPROCESSOR_DEFINITIONS;
        buildSettings.SWIFT_OPTIMIZATION_LEVEL = quoted("-O");
      }
    });

    return cfg;
  });

module.exports = (config) => withWidgetTarget(withWidgetFiles(withLiveActivities(withAppGroup(config))));
