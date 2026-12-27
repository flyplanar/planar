const { withInfoPlist } = require('expo/config-plugins');

/** Same identifier as modules/background-refresh. */
const REFRESH_TASK = 'fr.metrixmedia.planar.refresh';

/**
 * `fetch` (added by expo-task-manager) is the background mode of the short refresh that keeps the
 * flights of the day up to date; its identifier has to be declared next to the one of
 * expo-background-task, which only covers the long "processing" runs.
 */
module.exports = function withIosBackgroundModes(config) {
  return withInfoPlist(config, (config) => {
    const modes = new Set(config.modResults.UIBackgroundModes ?? []);
    modes.add('fetch');
    config.modResults.UIBackgroundModes = [...modes];
    const tasks = new Set(config.modResults.BGTaskSchedulerPermittedIdentifiers ?? []);
    tasks.add(REFRESH_TASK);
    config.modResults.BGTaskSchedulerPermittedIdentifiers = [...tasks];
    return config;
  });
};
