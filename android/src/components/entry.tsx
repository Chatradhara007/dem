import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { useState } from 'react';
import { Image, Text, View } from 'react-native';
import type { Entry } from '../services/diary';
import { Action, Body, colors, styles } from './ui';

export function PlayAudio({ uri, disabled }: { uri: string; disabled?: boolean }) {
  const player = useAudioPlayer(uri);
  const status = useAudioPlayerStatus(player);
  const [error, setError] = useState(false);
  const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
  async function toggle() {
    setError(false);
    if (status.playing) { player.pause(); return; }
    try {
      await setAudioModeAsync({ playsInSilentMode: true, shouldRouteThroughEarpiece: false });
      if (status.didJustFinish || (status.duration > 0 && status.currentTime >= status.duration)) await player.seekTo(0);
      player.play();
    } catch { setError(true); }
  }
  return <View style={{ gap: 6 }}>
    <Action disabled={disabled} label={status.playing ? 'Pause voice note' : 'Play voice note'} onPress={() => void toggle()} />
    <Text style={{ color: colors.muted, textAlign: 'center' }}>{clock(status.currentTime)} / {clock(status.duration)}</Text>
    {error && <Body>This recording could not be played.</Body>}
  </View>;
}

export function EntryContent({ entry, page = false }: { entry: Entry; page?: boolean }) {
  return <>
    {!page && <Body>{new Date(entry.recordedAt).toLocaleString()}</Body>}
    {entry.text ? page ? <Text style={{ fontFamily: 'serif', fontSize: 22, lineHeight: 34, color: colors.ink }}>{entry.text}</Text> : <Body>{entry.text}</Body> : null}
    {entry.attachments.map((item, index) => item.kind === 'photo'
      ? <Image key={item.uri} accessibilityLabel={`Diary photo ${index + 1}`} source={{ uri: item.uri }} style={styles.photo} />
      : <PlayAudio key={item.uri} uri={item.uri} />)}
  </>;
}
