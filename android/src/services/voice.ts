import { requireOptionalNativeModule } from 'expo';

type NativeVoice = {
  listenOnce(): Promise<string>;
  cancelListening(): void;
  setWakePhraseEnabled(enabled: boolean): Promise<void>;
  addListener(event: 'onAnchorCommand', listener: (event: { transcript: string }) => void): { remove(): void };
};

export const anchorVoice = requireOptionalNativeModule<NativeVoice>('AnchorVoice');

export const diaryDictation = requireOptionalNativeModule<{
  listenOnce(): Promise<string>;
  finish(): void;
  cancel(): void;
}>('AnchorDictation');

const pending: Partial<Record<'draft' | 'query', string>> = {};

export function stageCommandText(kind: 'draft' | 'query', text: string) {
  pending[kind] = text;
}

export function takeCommandText(kind: 'draft' | 'query') {
  const text = pending[kind];
  delete pending[kind];
  return text;
}
