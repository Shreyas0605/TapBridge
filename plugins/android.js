const { withAppBuildGradle, withStringsXml, AndroidConfig } = require('expo/config-plugins');

/** Signs release builds with the key from the build secrets when there is one. */
const withSigning = (config) =>
  withAppBuildGradle(config, (c) => {
    let g = c.modResults.contents;
    if (g.includes('TAPBRIDGE_KEYSTORE')) return c;
    const before = g;
    g = g.replace(
      /signingConfigs\s*\{/,
      `signingConfigs {
        if (System.getenv('TAPBRIDGE_KEYSTORE')) {
            tapbridge {
                storeFile file(System.getenv('TAPBRIDGE_KEYSTORE'))
                storePassword System.getenv('TAPBRIDGE_KEYSTORE_PASSWORD')
                keyAlias 'tapbridge'
                keyPassword System.getenv('TAPBRIDGE_KEYSTORE_PASSWORD')
            }
        }`
    );
    g = g.replace(
      /(release\s*\{[^}]*?)signingConfig signingConfigs\.debug/,
      `$1signingConfig System.getenv('TAPBRIDGE_KEYSTORE') ? signingConfigs.tapbridge : signingConfigs.debug`
    );
    if (g === before || !g.includes('? signingConfigs.tapbridge')) {
      throw new Error('The Android template changed: update plugins/android.js');
    }
    c.modResults.contents = g;
    return c;
  });

/** Words on the notification that the screen-sharing library shows. */
const withWords = (config) =>
  withStringsXml(config, (c) => {
    c.modResults = AndroidConfig.Strings.setStringItem(
      [
        { $: { name: 'media_projection_notification_title' }, _: 'TapBridge' },
        { $: { name: 'media_projection_notification_text' }, _: 'Your screen is being shared' },
        { $: { name: 'ongoing_notification_channel_name' }, _: 'Screen sharing' },
      ],
      c.modResults
    );
    return c;
  });

module.exports = (config) => withWords(withSigning(config));
