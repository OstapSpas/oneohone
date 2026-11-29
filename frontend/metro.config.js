const { getDefaultConfig } = require("expo/metro-config");
const { withNativeWind } = require("nativewind/metro");

const config = getDefaultConfig(__dirname);

// NativeWind's resolver hook adds "css" at resolve time, but the production
// export path resolves before that hook fires — declare it up front too.
config.resolver.sourceExts.push("css");

module.exports = withNativeWind(config, { input: "./global.css" });
