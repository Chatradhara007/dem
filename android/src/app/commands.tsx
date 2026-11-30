import { requestRecordingPermissionsAsync } from 'expo-audio';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, TextInput } from 'react-native';
import { Action, Body, Heading, Screen, styles } from '../components/ui';
import { anchorNative } from '../services/android-native';
import { diaryDictation, stageCommandText } from '../services/voice';

export default function Commands() {
  const [text, setText] = useState('');
  const [message, setMessage] = useState('');
  const [listening, setListening] = useState(false);
  const [wake, setWake] = useState(false);
  const wakeEnabled = useRef(false);

  const run = useCallback((input: string) => {
    const command = input.trim().replace(/^hey anchor[\s,.!]*/i, '').trim();
    const draft = command.match(/^(?:save a memory|remember)(?:\s*[:,-]\s*|\s+)(.+)$/i)?.[1];
    if (draft) {
      stageCommandText('draft', draft);
      return router.push('/capture');
    }
    const query = command.match(/^(?:find|recall|search for)\s+(.+)$/i)?.[1];
    if (query && query.toLowerCase() !== 'a memory') {
      stageCommandText('query', query);
      return router.push('/find');
    }
    switch (command.toLowerCase().replace(/[.!?]$/, '')) {
      case 'save a memory': return router.push('/capture');
      case 'find a memory': return router.push('/find');
      case 'cancel':
      case 'go back': return router.canGoBack() ? router.back() : router.replace('/');
      case 'open diary': return router.push('/diary');
      case 'my plans':
      case 'my day': return router.push('/day');
      case 'reminder settings':
      case 'check-in settings': return router.push('/settings');
      case 'call family': return router.push({ pathname: '/contacts', params: { mode: 'family' } });
      case 'help me': return router.push({ pathname: '/contacts', params: { mode: 'help' } });
      default: setMessage('Try “open diary”, “remember: glasses in the case”, or “find glasses”.');
    }
  }, []);

  const listen = useCallback(async (wakeTriggered = false) => {
    if (!diaryDictation) return;
    setListening(true);
    setMessage('Getting the microphone ready…');
    try {
      if (!(await requestRecordingPermissionsAsync()).granted) {
        setMessage('Allow microphone access or type a command.');
        return;
      }
      const transcript = await diaryDictation.listenOnce(() => setMessage('Speak now.'));
      if (AppState.currentState !== 'active') return;
      setText(transcript);
      if (transcript && wakeTriggered) {
        setMessage('');
        run(transcript);
      } else {
        setMessage(transcript ? 'Review the command, then run it.' : 'No speech was recognized.');
      }
    } catch { setMessage('Could not hear the command. You can still type it.'); }
    finally { setListening(false); }
  }, [run]);

  useEffect(() => {
    const bridge = anchorNative;
    if (!bridge?.startWakePhrase) return;
    const listener = bridge.addListener('onWakePhrase', ({ status }) => {
      if (!wakeEnabled.current || AppState.currentState !== 'active') return;
      if (status === 'listening') {
        setMessage('Say “Hey Anchor”, then wait for the command prompt.');
        return;
      }
      wakeEnabled.current = false;
      setWake(false);
      if (status === 'detected') void listen(true);
      if (status === 'timeout') setMessage('Wake listening timed out. Enable it again when ready.');
      if (status === 'error') setMessage('Wake listening could not start. Use the microphone button.');
    });
    const app = AppState.addEventListener('change', next => {
      if (next === 'active') return;
      wakeEnabled.current = false;
      setWake(false);
      bridge.stopWakePhrase();
      diaryDictation?.cancel();
    });
    return () => { listener.remove(); app.remove(); };
  }, [listen]);

  useFocusEffect(useCallback(() => () => {
    wakeEnabled.current = false;
    setWake(false);
    anchorNative?.stopWakePhrase?.();
    diaryDictation?.cancel();
  }, []));

  async function toggleWake() {
    const bridge = anchorNative;
    if (!bridge?.startWakePhrase) return;
    if (wakeEnabled.current) {
      wakeEnabled.current = false;
      setWake(false);
      bridge.stopWakePhrase();
      setMessage('Wake listening paused.');
      return;
    }
    try {
      if (!(await requestRecordingPermissionsAsync()).granted || AppState.currentState !== 'active') {
        setMessage('Allow microphone access to use “Hey Anchor”.');
        return;
      }
      wakeEnabled.current = true;
      setWake(true);
      setMessage('Starting offline wake detection…');
      await bridge.startWakePhrase();
    } catch {
      wakeEnabled.current = false;
      setWake(false);
      setMessage('The wake phrase is unavailable.');
    }
  }

  return <Screen>
    <Heading>Anchor commands</Heading>
    <Body>{diaryDictation ? 'Speak or type a command.' : 'Try a typed command. Listening requires the native Android build.'}</Body>
    {(diaryDictation) && <Action disabled={listening || wake} label="Speak a command" onPress={() => void listen()} />}
    {listening && <Action label="Cancel listening" onPress={() => { diaryDictation?.cancel(); }} />}
    {anchorNative?.startWakePhrase && diaryDictation && <Action disabled={listening} label={wake ? 'Pause Hey Anchor' : 'Enable Hey Anchor'} onPress={() => void toggleWake()} />}
    <TextInput value={text} onChangeText={setText} onSubmitEditing={() => run(text)} accessibilityLabel="Anchor command" placeholder="Open diary" style={styles.input} />
    <Action primary disabled={!text.trim()} label="Run command" onPress={() => run(text)} />
    {message ? <Body>{message}</Body> : null}
  </Screen>;
}
