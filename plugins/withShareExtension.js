/**
 * Expo config plugin: adds בית to the phone's share menu (iOS Share
 * Extension "BayitShare"). Its sources live in /targets/share and are copied
 * to ios/BayitShare on every prebuild, with SharedGroup.swift from the
 * app-side module, so it finds the same App Group as the app. It leaves
 * what was shared in the group's Inbox folder for the app
 * (modules/salary-widget/ios/BayitSystem.swift).
 *
 * Built like the widget target (withSalaryWidget.js); CI signs every
 * extension in PlugIns with the App Group entitlement.
 */
const fs = require("fs");
const path = require("path");
const { withDangerousMod, withXcodeProject } = require("expo/config-plugins");

const TARGET = "BayitShare";
const SOURCES_DIR = path.join("targets", "share");
// App-side Swift shared into this target. It is copied in under a
// target-unique basename on purpose: the widget target (withSalaryWidget.js)
// already adds its own SharedGroup.swift, and node-xcode keys file references
// by basename across the whole Pods project. A duplicate basename makes the
// two targets share one file reference and one build file, so the same build
// file lands in both targets' Sources phases and CocoaPods' post_install hook
// aborts with "[Xcodeproj] Consistency issue: no parent for object
// SharedGroup.swift". The class (SalarySharedGroup) stays the same; only the
// file name differs, and each extension compiles it in its own module.
const SHARED_SWIFT = [
  { src: path.join("modules", "salary-widget", "ios", "SharedGroup.swift"), name: "BayitShareGroup.swift" },
];
const DEPLOYMENT_TARGET = "16.4";
const quoted = (v) => `"${v}"`;

const shareFiles = (projectRoot) => {
  const dir = path.join(projectRoot, SOURCES_DIR);
  const files = fs
    .readdirSync(dir)
    .filter((f) => !f.startsWith("."))
    .map((f) => [path.join(dir, f), f]);
  SHARED_SWIFT.forEach(({ src, name }) => files.push([path.join(projectRoot, src), name]));
  return files;
};

const withShareFiles = (config) =>
  withDangerousMod(config, [
    "ios",
    (cfg) => {
      const dest = path.join(cfg.modRequest.platformProjectRoot, TARGET);
      fs.mkdirSync(dest, { recursive: true });
      shareFiles(cfg.modRequest.projectRoot).forEach(([src, name]) => fs.copyFileSync(src, path.join(dest, name)));
      return cfg;
    },
  ]);

const withShareTarget = (config) =>
  withXcodeProject(config, (cfg) => {
    const project = cfg.modResults;
    if (project.pbxTargetByName(TARGET) || project.pbxTargetByName(quoted(TARGET))) return cfg;

    const names = shareFiles(cfg.modRequest.projectRoot).map(([, name]) => name);
    const swiftFiles = names.filter((n) => n.endsWith(".swift"));
    // Info.plist is wired through the INFOPLIST_FILE build setting, not as a
    // group member. The widget target already adds its own Info.plist, and a
    // shared basename would give the file reference two parent groups (another
    // xcodeproj consistency error), so keep it out of this target's group.
    const groupNames = names.filter((n) => n !== "Info.plist");
    const bundleId = `${cfg.ios.bundleIdentifier}.share`;

    const objects = project.hash.project.objects;
    objects.PBXTargetDependency = objects.PBXTargetDependency || {};
    objects.PBXContainerItemProxy = objects.PBXContainerItemProxy || {};

    const target = project.addTarget(TARGET, "app_extension", TARGET, bundleId);

    // Embed into PlugIns right after Resources, like the widget (no dependency cycle).
    const copyPhases = objects.PBXCopyFilesBuildPhase || {};
    const appTarget = project.getFirstTarget().firstTarget;
    Object.entries(copyPhases).forEach(([key, phase]) => {
      if (typeof phase !== "object" || !phase.files) return;
      if (!phase.files.some((f) => String(f.comment || "").includes(`${TARGET}.appex`))) return;
      const name = "Embed Share Extension";
      phase.name = quoted(name);
      copyPhases[`${key}_comment`] = name;
      const phases = appTarget.buildPhases;
      const from = phases.findIndex((p) => p.value === key);
      if (from < 0) return;
      const [entry] = phases.splice(from, 1);
      entry.comment = name;
      const resources = phases.findIndex((p) => p.comment === "Resources");
      phases.splice(resources >= 0 ? resources + 1 : phases.length, 0, entry);
    });

    const group = project.addPbxGroup(groupNames, TARGET, TARGET);
    const mainGroupId = project.getFirstProject().firstProject.mainGroup;
    project.addToPbxGroup(group.uuid, mainGroupId);

    project.addBuildPhase(swiftFiles, "PBXSourcesBuildPhase", "Sources", target.uuid);
    project.addBuildPhase([], "PBXResourcesBuildPhase", "Resources", target.uuid);
    project.addBuildPhase([], "PBXFrameworksBuildPhase", "Frameworks", target.uuid);

    const settings = {
      APPLICATION_EXTENSION_API_ONLY: "YES",
      CLANG_ENABLE_MODULES: "YES",
      CODE_SIGN_ENTITLEMENTS: quoted(`${TARGET}/${TARGET}.entitlements`),
      CODE_SIGN_STYLE: "Automatic",
      CURRENT_PROJECT_VERSION: quoted(cfg.ios.buildNumber || "1"),
      GENERATE_INFOPLIST_FILE: "NO",
      INFOPLIST_FILE: quoted(`${TARGET}/Info.plist`),
      IPHONEOS_DEPLOYMENT_TARGET: DEPLOYMENT_TARGET,
      LD_RUNPATH_SEARCH_PATHS: quoted("$(inherited) @executable_path/Frameworks @executable_path/../../Frameworks"),
      MARKETING_VERSION: quoted(cfg.version || "1.0.0"),
      PRODUCT_BUNDLE_IDENTIFIER: quoted(bundleId),
      PRODUCT_NAME: quoted("$(TARGET_NAME)"),
      SDKROOT: "iphoneos",
      SKIP_INSTALL: "YES",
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

module.exports = (config) => withShareTarget(withShareFiles(config));
