import { requestRecordingPermissionsAsync } from 'expo-audio';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useRef, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { EntryContent } from '../components/entry';
import { Action, Body, Card, colors, Screen, styles } from '../components/ui';
import { type Entry, readEntries, writePreference } from '../services/diary';
import { examples } from '../services/examples';
import { anchorNative, isPreviewNano, setPreviewNano } from '../services/android-native';
import { findEntries, localRecallPrompt, readMatchedEvidence, selectLocalEvidence } from '../services/recall';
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
  const [aiMessage, setAiMessage] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [checkingModel, setCheckingModel] = useState(false);
  const [preview, setPreview] = useState(isPreviewNano);
  const [aiMatches, setAiMatches] = useState<Entry[] | null>(null);
  const searchId = useRef(0);
  const records = example ? examples : entries;
  const matches = aiMatches ?? findEntries(records, submitted);
  const entry = matches[0];

  const search = useCallback((value: string) => {
    searchId.current++;
    setQuery(value);
    setSubmitted(value.trim());
    setShowSource(false);
    setAiMatches(null);
    setAiMessage('');
    setAiBusy(false);
  }, []);

  const findWithNano = useCallback(async (value: string, availableRecords: Entry[]) => {
    search(value);
    const question = value.trim();
    if (!anchorNative || !question) return;
    const candidates = selectLocalEvidence(availableRecords, question);
    if (!candidates.length) return;
    const request = searchId.current;
    setAiBusy(true);
    try {
      const result = await anchorNative.generateLocal(localRecallPrompt(question, candidates), preview);
      const evidence = readMatchedEvidence(result.text, candidates)
        .sort((a, b) => Date.parse(b.recordedAt) - Date.parse(a.recordedAt));
      if (request !== searchId.current) return;
      setAiMatches(evidence);
      setAiMessage(result.modelName + ' · ' +
        (result.inferenceSource || 'device-only request'));
    } catch {
      if (request === searchId.current) setAiMessage('Nano 4 is unavailable or could not read this query. Showing local keyword search.');
    } finally {
      if (request === searchId.current) setAiBusy(false);
    }
  }, [preview, search]);

  useFocusEffect(useCallback(() => {
    let active = true;
    setAiBusy(false);
    const staged = takeCommandText('query');
    void readEntries(db).then(result => {
      if (!active) return;
      setEntries(result);
      setReady(true);
      setError(false);
      if (staged) void findWithNano(staged, example ? examples : result);
    }).catch(() => { if (active) setError(true); });
    return () => {
      active = false;
      searchId.current++;
      anchorNative?.stopSpeaking();
      anchorVoice?.cancelListening();
      diaryDictation?.cancel();
    };
  }, [db, example, findWithNano]));

  async function toggleModel() {
    const next = !preview;
    setCheckingModel(true);
    try {
      await writePreference(db, 'nanoPreviewFast', next);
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

  async function readAloud(text: string) {
    try {
      if (!anchorNative) {
        setVoiceMessage('Offline read-aloud is available in the Android APK.');
        return;
      }
      await anchorNative.speakOffline(text);
    } catch { setVoiceMessage('The phone could not read aloud. Check its offline voice settings.'); }
  }

  async function askAloud() {
    const voice = diaryDictation ?? anchorVoice;
    if (!voice) return;
    setVoiceMessage('Listening…');
    try {
      if (!(await requestRecordingPermissionsAsync()).granted) { setVoiceMessage('Allow microphone access or type your question.'); return; }
      const transcript = (await voice.listenOnce()).trim();
      if (transcript) void findWithNano(transcript, records);
      setVoiceMessage(transcript ? '' : 'I didn’t hear a question. Try again or type it.');
    } catch { setVoiceMessage('Voice input is unavailable. You can type your question.'); }
  }

  return <Screen>
    {example && <Text style={find.kicker}>EXAMPLE DIARY</Text>}
    <TextInput accessibilityLabel="Search your diary" placeholder="Where are my glasses?" placeholderTextColor={colors.muted} value={query} onChangeText={setQuery} onSubmitEditing={() => void findWithNano(query, records)} returnKeyType="search" style={styles.input} />
    <Action primary disabled={!query.trim() || aiBusy || checkingModel} label={aiBusy ? 'Finding…' : 'Find'} onPress={() => void findWithNano(query, records)} />
    {anchorNative && <Action disabled={aiBusy || checkingModel} label="Prepare offline AI" onPress={() => void prepareNano()} />}
    {anchorNative && <Action disabled={aiBusy || checkingModel} label={preview ? 'Use stable device model' : 'Try Nano 4 Preview Fast'} onPress={() => void toggleModel()} />}
    {aiMessage ? <Body>{aiMessage}</Body> : null}
    {(diaryDictation || anchorVoice) && <Action label="Ask aloud" disabled={voiceMessage === 'Listening…'} onPress={() => void askAloud()} />}
    {voiceMessage ? <Body>{voiceMessage}</Body> : null}
    {error && <Body>Could not load the diary.</Body>}
    {ready && !aiBusy && Boolean(submitted) && !entry && <Body>I could not find that in this diary. Try a shorter phrase or browse by date.</Body>}
    {!example && ready && !entries.length && <Card><Body>Your diary is empty. Save a memory, or try a fictional example.</Body><Action label="Try example search" onPress={() => router.push({ pathname: '/find', params: { sample: 'yes' } })} /></Card>}
    {example && <Action label="Try ‘Where did I leave my spectacles?’" onPress={() => void findWithNano('Where did I leave my spectacles?', records)} />}
    {entry && <>
      <View style={find.answer}><Text style={styles.fieldLabel}>Answer</Text>
      <Text style={find.quote}>“{entry.text}”</Text>
      </View>
      <Text style={styles.fieldLabel}>Source ({matches.length})</Text>
      <Card>
      <Body>{new Date(entry.recordedAt).toLocaleDateString()} · {example ? 'Fictional diarist' : 'You'}</Body>
      <Action label={showSource ? 'Hide source' : 'View source'} onPress={() => setShowSource(!showSource)} />
      <Action label="Read this aloud" onPress={() => void readAloud(entry.text)} />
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
