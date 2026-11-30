const { withGradleProperties } = require('expo/config-plugins');

module.exports = function withAnchorNative(config) {
  return withGradleProperties(config, mod => {
    const key = 'android.minSdkVersion';
    const existing = mod.modResults.find(item => item.type === 'property' && item.key === key);
    if (existing) {
      existing.value = String(Math.max(26, Number(existing.value) || 0));
    } else {
      mod.modResults.push({ type: 'property', key, value: '26' });
    }
    // Firebase AI Logic's on-device dependencies use Kotlin 2.4 metadata.
    const kotlinKey = 'android.kotlinVersion';
    const kotlin = mod.modResults.find(item => item.type === 'property' && item.key === kotlinKey);
    if (kotlin) {
      kotlin.value = '2.4.0';
    } else {
      mod.modResults.push({ type: 'property', key: kotlinKey, value: '2.4.0' });
    }
    const demoKey = 'anchor.demoAppCheck';
    const demoValue = String(process.env.ANCHOR_DEMO_APP_CHECK === '1');
    const demo = mod.modResults.find(item => item.type === 'property' && item.key === demoKey);
    if (demo) {
      demo.value = demoValue;
    } else {
      mod.modResults.push({ type: 'property', key: demoKey, value: demoValue });
    }
    return mod;
  });
};
