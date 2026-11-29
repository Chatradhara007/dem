import { requireOptionalNativeModule } from 'expo';
import { PermissionsAndroid, Platform } from 'react-native';

type ModelStatus = {
  status: 'available' | 'downloadable' | 'downloading' | 'unavailable';
  modelName: string | null;
};

type DeviceResult = {
  text: string;
  modelName: string;
  inferenceSource: string | null;
};

export const anchorNative = Platform.OS === 'android'
  ? requireOptionalNativeModule<{
    modelStatus(preview: boolean): Promise<ModelStatus>;
    downloadModel(preview: boolean): Promise<void>;
    generateLocal(prompt: string, preview: boolean): Promise<DeviceResult>;
    applyCheckIns(settings: string): Promise<number | null>;
    scheduleTestCheckIn(): Promise<number>;
    speakOffline(text: string): Promise<boolean>;
    stopSpeaking(): void;
  }>('AnchorNative')
  : null;

let previewModel = false;

export function setPreviewNano(preview: boolean) {
  previewModel = preview;
}

export function isPreviewNano() {
  return previewModel;
}

export async function ensureNotificationPermission() {
  if (Platform.OS !== 'android' || Number(Platform.Version) < 33) return true;
  const permission = PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS;
  return await PermissionsAndroid.check(permission) ||
    (await PermissionsAndroid.request(permission)) === PermissionsAndroid.RESULTS.GRANTED;
}
