import { requestRecordingPermissionsAsync } from 'expo-audio';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import * as Speech from 'expo-speech';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { EntryContent } from '../components/entry';
import { Action, Body, Card, colors, Screen, styles } from '../components/ui';
import { type Entry, readEntries } from '../services/diary';
import { examples } from '../services/examples';
import { findEntries } from '../services/recall';
import { anchorVoice, diaryDictation, takeCommandText } from '../services/voice';

export default function Find() {
  const db = useSQLiteContext();
  const { sample } = useLocalSearchParams<{ sample?: string }>();
  const example = sample === 'yes';
  const [entries, setEntries] = useState<Entry[]>([]);
  const [query, setQuery] = useState('');
  const [submitted, setSubmitted] = useState('');
  const [showSource, setShowSource] = useState(false);
  const [error, setError] = useState(false);
  const [ready, setReady] = useState(false);
  const [voiceMessage, setVoiceMessage] = useState('');
  useFocusEffect(useCallback(() => {
    let active = true;
    const staged = takeCommandText('query');
    if (staged) { setQuery(staged); setSubmitted(staged); setShowSource(false); }
    void readEntries(db).then(result => { if (active) { setEntries(result); setReady(true); setError(false); } }).catch(() => { if (active) setError(true); });
    return () => { active = false; void Speech.stop(); anchorVoice?.cancelListening(); diaryDictation?.cancel(); };
  }, [db]));
  const matches = findEntries(example ? examples : entries, submitted);
  const entry = matches[0];
  function search(value = query) { setQuery(value); setSubmitted(value.trim()); setShowSource(false); }

  async function askAloud() {
    const voice = diaryDictation ?? anchorVoice;
    if (!voice) return;
    setVoiceMessage('Listening…');
    try {
      if (!(await requestRecordingPermissionsAsync()).granted) { setVoiceMessage('Allow microphone access or type your question.'); return; }
      const transcript = (await voice.listenOnce()).trim();
      if (transcript) search(transcript);
      setVoiceMessage(transcript ? '' : 'I didn’t hear a question. Try again or type it.');
    } catch { setVoiceMessage('Voice input is unavailable. You can type your question.'); }
  }

  return <Screen>
    {example && <Text style={find.kicker}>EXAMPLE DIARY</Text>}
    <TextInput accessibilityLabel="Search your diary" placeholder="Where are my glasses?" placeholderTextColor={colors.muted} value={query} onChangeText={setQuery} onSubmitEditing={() => search()} returnKeyType="search" style={styles.input} />
    <Action primary disabled={!query.trim()} label="Find" onPress={() => search()} />
    {(diaryDictation || anchorVoice) && <Action label="Ask aloud" disabled={voiceMessage === 'Listening…'} onPress={() => void askAloud()} />}
    {voiceMessage ? <Body>{voiceMessage}</Body> : null}
    {error && <Body>Could not load the diary.</Body>}
    {ready && Boolean(submitted) && !entry && <Body>I could not find that in this diary. Try a shorter phrase or browse by date.</Body>}
    {!example && ready && !entries.length && <Card><Body>Your diary is empty. Save a memory, or try a fictional example.</Body><Action label="Try example search" onPress={() => router.push({ pathname: '/find', params: { sample: 'yes' } })} /></Card>}
    {example && <Action label="Try ‘Where did I leave my spectacles?’" onPress={() => search('Where did I leave my spectacles?')} />}
    {entry && <>
      <View style={find.answer}><Text style={styles.fieldLabel}>Answer</Text>
      <Text style={find.quote}>“{entry.text}”</Text>
      </View>
      <Text style={styles.fieldLabel}>Source ({matches.length})</Text>
      <Card>
      <Body>{new Date(entry.recordedAt).toLocaleDateString()} · {example ? 'Fictional diarist' : 'You'}</Body>
      <Action label={showSource ? 'Hide source' : 'View source'} onPress={() => setShowSource(!showSource)} />
      <Action label="Read this aloud" onPress={() => { void Speech.stop().then(() => Speech.speak(entry.text, { onError: () => setVoiceMessage('The phone could not read aloud. Check its text-to-speech settings.') })).catch(() => setVoiceMessage('The phone could not read aloud.')); }} />
      {!example && <Action label="Correct" onPress={() => router.push({ pathname: '/capture', params: { id: entry.id } })} />}
      {showSource && <EntryContent entry={entry} />}
      <Action label="Open diary page" onPress={() => router.push({ pathname: '/diary', params: { id: entry.id, sample } })} />
      </Card>
    </>}
    {matches.slice(1).map(item => <Action key={item.id} label={`Earlier entry · ${new Date(item.recordedAt).toLocaleDateString()}`} onPress={() => router.push({ pathname: '/diary', params: { id: item.id, sample } })} />)}
    <Action label="Browse diary" onPress={() => router.push('/browse')} />
  </Screen>;
}

const find = StyleSheet.create({
  answer: { backgroundColor: colors.mist, padding: 15, borderRadius: 14, gap: 6 },
  kicker: { color: colors.blue, fontWeight: '700', fontSize: 13, letterSpacing: 1.5 },
  quote: { fontSize: 20, lineHeight: 28, color: colors.ink },
});
