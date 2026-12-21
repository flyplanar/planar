const fs = require('node:fs/promises');
const path = require('node:path');
const { IOSConfig, withDangerousMod, withXcodeProject } = require('expo/config-plugins');

const TARGET_NAME = 'ExpoWidgetsTarget';
const MANIFEST_SOURCE = path.join(__dirname, 'PrivacyInfo.Widget.xcprivacy');
const MANIFEST_NAME = 'PrivacyInfo.xcprivacy';

/** Give the generated widget appex its own Required Reason API manifest. */
module.exports = function withWidgetPrivacyManifest(config) {
  config = withDangerousMod(config, [
    'ios',
    async (config) => {
      const targetDirectory = path.join(config.modRequest.platformProjectRoot, TARGET_NAME);
      await fs.mkdir(targetDirectory, { recursive: true });
      await fs.copyFile(MANIFEST_SOURCE, path.join(targetDirectory, MANIFEST_NAME));
      return config;
    },
  ]);

  return withXcodeProject(config, (config) => {
    const project = config.modResults;
    const target = project.getTarget('com.apple.product-type.app-extension');
    if (!target || target.target.name !== TARGET_NAME) {
      throw new Error(`Expo Widgets target ${TARGET_NAME} was not generated.`);
    }

    const manifestPath = path.join(config.modRequest.platformProjectRoot, TARGET_NAME, MANIFEST_NAME);
    if (!project.hasFile(manifestPath)) {
      if (!target.target.buildPhases.some((phase) => phase.comment === 'Resources')) {
        project.addBuildPhase([], 'PBXResourcesBuildPhase', 'Resources', target.uuid);
      }
      config.modResults = IOSConfig.XcodeUtils.addResourceFileToGroup({
        filepath: MANIFEST_NAME,
        groupName: TARGET_NAME,
        project,
        isBuildFile: true,
        targetUuid: target.uuid,
      });
    }
    return config;
  });
};
