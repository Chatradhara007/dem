import { useState } from 'react';
import { Text } from 'react-native';
import { Action, Screen, styles } from '../components/ui';
import { anchorNative, isPreviewNano, nanoFailureMessage, setPreviewNano } from '../services/android-native';
import { nanoPreviewPreference } from '../services/diary';

export default function OfflineAiSettings() {
  const [state, setAiMessage] = useState('');
  const [checkingModel, setCheckingModel] = useState(false);
  const [preview, setPreview] = useState(isPreviewNano);

  async function toggleModel() {
    const next = !preview;
    setCheckingModel(true);
    try {
      await nanoPreviewPreference(next);
      setPreviewNano(next);
      setPreview(next);
      setAiMessage('');
    } catch {
      setAiMessage('Could not save the model preference.');
    } finally { setCheckingModel(false); }
  }

  async function prepareNano() {
    if (!anchorNative) return;
    setCheckingModel(true);
    try {
      let result = await anchorNative.modelStatus(preview);
      if (result.status === 'downloadable') {
        setAiMessage('Downloading the on-device model. Keep Anchor open and connected.');
        await anchorNative.downloadModel(preview);
        result = await anchorNative.modelStatus(preview);
      }
      setAiMessage(result.modelName ? 'Device model: ' + result.modelName : 'Device model: ' + result.status + '.');
    } catch {
      setAiMessage('Could not prepare the model. Check AICore, the selected variant, and connectivity.');
    } finally { setCheckingModel(false); }
  }

  async function testNano() {
    if (!anchorNative) return;
    setCheckingModel(true);
    setAiMessage('Testing Nano 4 on this phone…');
    try {
      const result = await anchorNative.generateLocal('Reply with the single word READY.', preview);
      setAiMessage('Nano test passed · ' + result.modelName + ' · ' + (result.inferenceSource || 'device-only request'));
    } catch (error) {
      setAiMessage('Nano test failed. ' + nanoFailureMessage(error));
    } finally { setCheckingModel(false); }
  }

  return <Screen>
    <Action primary disabled={!anchorNative || checkingModel} label="Prepare offline AI" onPress={() => void prepareNano()} />
    <Action disabled={!anchorNative || checkingModel} label="Test offline AI" onPress={() => void testNano()} />
    <Action disabled={!anchorNative || checkingModel} label={preview ? 'Use stable device model' : 'Try Nano 4 Preview Fast'}
      onPress={() => void toggleModel()} />
    {state ? <Text accessibilityLiveRegion="polite" style={styles.body}>{state}</Text> : null}
  </Screen>;
}
