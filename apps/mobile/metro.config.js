// https://docs.expo.dev/guides/customizing-metro/
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// Offline data shipped as assets: vector tiles, label glyphs, SQLite databases.
config.resolver.assetExts.push('pmtiles', 'pbf', 'db');

module.exports = config;
