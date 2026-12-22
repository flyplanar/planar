const fs = require('node:fs/promises');
const path = require('node:path');
const { withDangerousMod } = require('expo/config-plugins');

const TARGET_NAME = 'ExpoWidgetsTarget';

/** Declare the app's languages in the generated widget appex: without them the system writes its
 * own texts there (the countdown of the Live Activity and of the widget) in English. */
module.exports = function withWidgetLanguages(config) {
  return withDangerousMod(config, [
    'ios',
    async (config) => {
      const languages = Object.keys(config.locales ?? {});
      const file = path.join(config.modRequest.platformProjectRoot, TARGET_NAME, 'Info.plist');
      const plist = await fs.readFile(file, 'utf8');
      if (!languages.length || plist.includes('<key>CFBundleLocalizations</key>')) return config;
      const entries = languages.map((language) => `\t\t<string>${language}</string>\n`).join('');
      await fs.writeFile(file, plist.replace('<dict>\n', `<dict>\n\t<key>CFBundleLocalizations</key>\n\t<array>\n${entries}\t</array>\n`));
      return config;
    },
  ]);
};
