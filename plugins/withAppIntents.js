/**
 * Expo config plugin: adds targets/intents/BayitIntents.swift (Siri and
 * Shortcuts for the apps inside בית) to the app target itself. iOS finds App
 * Intents only in the app or an extension, not in a CocoaPods library.
 */
const fs = require("fs");
const path = require("path");
const { withDangerousMod, withXcodeProject, IOSConfig } = require("expo/config-plugins");

const FILE = "BayitIntents.swift";

const withIntentsFile = (config) =>
  withDangerousMod(config, [
    "ios",
    (cfg) => {
      const name = cfg.modRequest.projectName;
      const dest = path.join(cfg.modRequest.platformProjectRoot, name, FILE);
      fs.copyFileSync(path.join(cfg.modRequest.projectRoot, "targets", "intents", FILE), dest);
      return cfg;
    },
  ]);

const withIntentsSource = (config) =>
  withXcodeProject(config, (cfg) => {
    const project = cfg.modResults;
    const name = cfg.modRequest.projectName;
    const filepath = `${name}/${FILE}`;
    if (!project.hasFile(filepath)) {
      const app = IOSConfig.XcodeUtils.getApplicationNativeTarget({ project, projectName: name });
      IOSConfig.XcodeUtils.addBuildSourceFileToGroup({ filepath, groupName: name, project, targetUuid: app.uuid });
    }
    return cfg;
  });

// The file must be in place before the project points at it.
module.exports = (config) => withIntentsSource(withIntentsFile(config));
