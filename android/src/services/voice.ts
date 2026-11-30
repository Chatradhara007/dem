import { requireOptionalNativeModule } from 'expo';
import { anchorNative } from './android-native';

const platformDictation = requireOptionalNativeModule<{
  listenOnce(): Promise<string>;
  finish(): void;
  cancel(): void;
  addListener(event: 'onDictationReady', listener: () => void): { remove(): void };
}>('AnchorDictation');

let current: { offline: boolean; cancelled: boolean; finished: boolean } | null = null;

export const diaryDictation = (platformDictation || anchorNative?.listenOfflineSpeech) ? {
  async listenOnce(onReady?: () => void) {
    if (current) return '';
    const session = { offline: false, cancelled: false, finished: false };
    current = session;
    const notifyReady = () => { if (current === session && !session.finished) onReady?.(); };
    try {
      anchorNative?.stopSpeaking();
      if (platformDictation) {
        const ready = platformDictation.addListener?.('onDictationReady', notifyReady);
        try {
          const text = await platformDictation.listenOnce();
          return session.cancelled ? '' : text;
        } catch (err) {
          if (!anchorNative?.listenOfflineSpeech) throw err;
        } finally {
          ready?.remove();
        }
      }
      if (session.cancelled || session.finished || !anchorNative?.listenOfflineSpeech) return '';
      session.offline = true;
      const ready = anchorNative.addListener?.('onOfflineSpeechReady', notifyReady);
      try {
        const text = await anchorNative.listenOfflineSpeech();
        return session.cancelled ? '' : text;
      } finally {
        ready?.remove();
      }
    } finally {
      if (current === session) current = null;
    }
  },
  finish() {
    if (!current) return;
    current.finished = true;
    if (current.offline) anchorNative?.finishOfflineSpeech?.();
    else platformDictation?.finish();
  },
  cancel() {
    if (!current) return;
    current.cancelled = true;
    if (current.offline) anchorNative?.cancelOfflineSpeech?.();
    else platformDictation?.cancel();
    current = null;
  },
} : null;

const pending: Partial<Record<'draft' | 'query', string>> = {};

export function stageCommandText(kind: 'draft' | 'query', text: string) {
  pending[kind] = text;
}

export function takeCommandText(kind: 'draft' | 'query') {
  const text = pending[kind];
  delete pending[kind];
  return text;
}
