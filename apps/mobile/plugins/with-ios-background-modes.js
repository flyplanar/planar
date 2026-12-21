const { withInfoPlist } = require('expo/config-plugins');

/** Keep only the iOS background modes this app uses. expo-task-manager adds
 * legacy `fetch`; Planar uses BGProcessingTask for pack preparation instead. */
module.exports = function withIosBackgroundModes(config) {
  return withInfoPlist(config, (config) => {
    const modes = config.modResults.UIBackgroundModes;
    if (!Array.isArray(modes)) return config;

    const requiredModes = modes.filter((mode) => mode !== 'fetch');
    if (requiredModes.length === 0) {
      delete config.modResults.UIBackgroundModes;
    } else {
      config.modResults.UIBackgroundModes = requiredModes;
    }
    return config;
  });
};
