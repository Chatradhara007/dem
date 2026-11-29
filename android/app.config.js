module.exports = {
  name: 'Anchor',
  slug: 'anchor',
  scheme: 'anchor',
  version: '1.0.0',
  orientation: 'portrait',
  userInterfaceStyle: 'light',
  android: {
    package: process.env.ANCHOR_ANDROID_PACKAGE,
    googleServicesFile: process.env.GOOGLE_SERVICES_JSON,
    allowBackup: false,
  },
  plugins: [
    'expo-router',
    './plugins/with-anchor-native',
    'expo-font',
    'expo-sqlite',
    ['expo-audio', { microphonePermission: 'Allow Anchor to record a voice memory.' }],
    ['expo-image-picker', {
      photosPermission: 'Allow Anchor to attach a photo to your private diary.',
      cameraPermission: 'Allow Anchor to take a photo for your private diary.',
      microphonePermission: 'Allow Anchor to record a voice memory.',
    }],
  ],
};
