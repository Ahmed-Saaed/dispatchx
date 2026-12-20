const { getDefaultConfig } = require('expo/metro-config');

/**
 * Why: Expo SDK 52+ automatically detects monorepo workspace roots when using
 * expo/metro-config. Avoid manual watchFolders or extraNodeModules overrides so
 * workspace packages (@dispatchx/domain, @dispatchx/contracts) resolve cleanly (Spec 0001).
 */
const config = getDefaultConfig(__dirname);

module.exports = config;
