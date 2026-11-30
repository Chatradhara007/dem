import { requireOptionalNativeModule } from 'expo';
import { PermissionsAndroid, Platform } from 'react-native';

export type FirebaseAccount = { uid: string; displayName: string };
export type SharedSnapshot = {
  uid: string;
  collection: 'sharedMemories' | 'proposals' | 'tasks' | 'occurrences';
  records?: Record<string, unknown>[];
  error?: string;
};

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
    firebaseSetup(): Promise<{ demo: boolean; configured: boolean }>;
    firebaseConfigureDemo(token: string): Promise<void>;
    firebaseAccount(): Promise<FirebaseAccount | null>;
    firebaseSignIn(email: string, password: string): Promise<FirebaseAccount | null>;
    firebaseSignOut(): Promise<void>;
    firebaseCredentials(uid: string): Promise<{ uid: string; idToken: string; appCheckToken: string } | null>;
    firebaseWatchShared(circle: string): Promise<void>;
    listenOfflineSpeech(): Promise<string>;
    finishOfflineSpeech(): void;
    cancelOfflineSpeech(): void;
    startWakePhrase(): Promise<void>;
    stopWakePhrase(): void;
    addListener(event: 'onOfflineSpeechReady', callback: () => void): { remove(): void };
    addListener(event: 'onWakePhrase', callback: (event: { status: 'listening' | 'detected' | 'stopped' | 'timeout' | 'error' }) => void): { remove(): void };
    addListener(event: 'onSharedSnapshot', callback: (snapshot: SharedSnapshot) => void): { remove(): void };
    modelStatus(preview: boolean): Promise<ModelStatus>;
    downloadModel(preview: boolean): Promise<void>;
    generateLocal(prompt: string, preview: boolean): Promise<DeviceResult>;
    applyCheckIns(settings: string): Promise<number | null>;
    /** JSON array of active, server-confirmed { occurrenceId, scheduledAt } records. */
    replaceConfirmedVisitReminders(snapshot: string): Promise<void>;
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

export function nanoFailureMessage(error: unknown) {
  const message = error instanceof Error ? error.message : '';
  if (message.includes('ANCHOR_NANO_VERSION')) return 'The selected device model is an older Nano version.';
  if (message.includes('ANCHOR_NANO_STATUS')) return 'Android could not load the selected Nano model.';
  if (message.includes('ANCHOR_NANO_TIMEOUT')) return 'Nano did not respond in time. Wait a moment and try again.';
  const reason = /ANCHOR_NANO_INFERENCE: ([A-Za-z0-9_]+)/.exec(message)?.[1];
  return reason ? 'Nano inference failed (' + reason + ').' : 'Nano inference could not complete.';
}
