// Expo's generated main manifest must fail closed even when a template changes.
// Leave Expo's debug overlays and the existing developer workflow intact.
const { AndroidConfig, withAndroidManifest } = require('expo/config-plugins');

module.exports = config => withAndroidManifest(config, config => {
  const application = AndroidConfig.Manifest.getMainApplicationOrThrow(config.modResults);
  application.$['android:usesCleartextTraffic'] = 'false';
  return config;
});
