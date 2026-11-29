import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { AppState, TextInput } from 'react-native';
import { Action, Body, Heading, Screen, styles } from '../components/ui';
import { anchorVoice, stageCommandText } from '../services/voice';

export default function Commands() {
  const [text, setText] = useState('');
  const [message, setMessage] = useState('');
  const [listening, setListening] = useState(false);
  const [wake, setWake] = useState(false);
  const wakeEnabled = useRef(false);

  function run(input: string) {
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
      case 'open diary': return router.push('/diary');
      case 'my day': return router.push('/day');
      case 'check-in settings': return router.push('/settings');
      case 'call family': return router.push({ pathname: '/contacts', params: { mode: 'family' } });
      case 'help me': return router.push({ pathname: '/contacts', params: { mode: 'help' } });
      default: setMessage('Try “open diary”, “remember: glasses in the case”, or “find glasses”.');
    }
  }

  useEffect(() => {
    const bridge = anchorVoice;
    if (!bridge) return;
    const commands = bridge.addListener('onAnchorCommand', ({ transcript }) => {
      if (wakeEnabled.current && AppState.currentState === 'active') setText(transcript);
    });
    const state = AppState.addEventListener('change', next => {
      if (next === 'active') return;
      wakeEnabled.current = false;
      setWake(false);
      bridge.cancelListening();
      void bridge.setWakePhraseEnabled(false).catch(() => undefined);
    });
    return () => {
      commands.remove();
      state.remove();
      wakeEnabled.current = false;
      bridge.cancelListening();
      void bridge.setWakePhraseEnabled(false).catch(() => undefined);
    };
  }, []);

  async function listen() {
    if (!anchorVoice || listening) return;
    setListening(true);
    setMessage('Listening…');
    try {
      const transcript = await anchorVoice.listenOnce();
      setText(transcript);
      setMessage(transcript ? 'Review the command, then run it.' : 'No speech was recognized.');
    } catch { setMessage('Could not hear the command. You can still type it.'); }
    finally { setListening(false); }
  }

  async function toggleWake() {
    if (!anchorVoice) return;
    try {
      await anchorVoice.setWakePhraseEnabled(!wake);
      wakeEnabled.current = !wake;
      setWake(!wake);
      setMessage(wake ? 'Wake phrase paused.' : 'Say “Hey Anchor” to start.');
    } catch { setMessage('The wake phrase is unavailable.'); }
  }

  return <Screen>
    <Heading>Anchor commands</Heading>
    <Body>{anchorVoice ? 'Speak or type a command.' : 'Try a typed command. Listening requires the native voice bridge.'}</Body>
    {anchorVoice && <>
      <Action disabled={listening || wake} label="Speak a command" onPress={() => void listen()} />
      <Action disabled={listening} label={wake ? 'Pause Hey Anchor' : 'Enable Hey Anchor'} onPress={() => void toggleWake()} />
    </>}
    <TextInput value={text} onChangeText={setText} onSubmitEditing={() => run(text)} accessibilityLabel="Anchor command" placeholder="Open diary" style={styles.input} />
    <Action primary disabled={!text.trim()} label="Run command" onPress={() => run(text)} />
    {message ? <Body>{message}</Body> : null}
  </Screen>;
}
