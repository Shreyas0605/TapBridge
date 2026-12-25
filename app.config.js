const base = require('./app.json').expo;

// Each GitHub build gets a higher number, so a newer app installs over an older one.
const build = Number(process.env.GITHUB_RUN_NUMBER || 1);

module.exports = {
  ...base,
  version: `1.0.${build}`,
  ios: { ...base.ios, buildNumber: String(build) },
  android: { ...base.android, versionCode: build },
  plugins: [
    ...base.plugins,
    './plugins/android',
    // Only the automatic emulator test talks to an unencrypted relay, on its own machine.
    ...(process.env.TAPBRIDGE_TEST ? [['expo-build-properties', { android: { usesCleartextTraffic: true } }]] : []),
  ],
};
