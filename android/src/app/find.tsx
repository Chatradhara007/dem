import { createRole2Diary } from '../storage/role2Diary';
import { useShared } from '../services/shared-session';
import { requestRecordingPermissionsAsync } from 'expo-audio';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useRef, useState } from 'react';
import { StyleSheet, Text, TextInput } from 'react-native';
import { Action, Body, Card, colors, Heading, Screen, styles } from '../components/ui';
import { type Entry, readEntries } from '../services/diary';
import { examples } from '../services/examples';
import { anchorNative, isPreviewNano, nanoFailureMessage } from '../services/android-native';
import { findEntries, localRecallPrompt, readMatchedEvidence, selectLocalEvidence } from '../services/recall';
import { diaryDictation, takeCommandText } from '../services/voice';

export default function Find() {
  const db = useSQLiteContext();
  const { account } = useShared();
  const { sample } = useLocalSearchParams<{ sample?: string }>();
  const example = sample === 'yes';
  const [entries, setEntries] = useState<Entry[]>([]);
  const [query, setQuery] = useState('');
  const [submitted, setSubmitted] = useState('');
  const [showDetails, setShowDetails] = useState(false);
  const [error, setError] = useState(false);
  const [ready, setReady] = useState(false);
  const [voiceMessage, setVoiceMessage] = useState('');
  const [aiMessage, setAiMessage] = useState('');
  const [clarification, setClarification] = useState('');
  const [diaryMessage, setDiaryMessage] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [preview, setPreview] = useState(isPreviewNano);
  const [aiMatches, setAiMatches] = useState<Entry[] | null>(null);
  const searchId = useRef(0);
  const voiceRequest = useRef(0);
  const records = example ? examples : entries;
  const matches = aiMatches ?? (account && !example ? [] : findEntries(records, submitted));
  const entry = matches[0];

  const search = useCallback((value: string) => {
    searchId.current++;
    setQuery(value);
    setSubmitted(value.trim());
    setShowDetails(false);
    setAiMatches(null);
    setAiMessage('');
    setClarification('');
    setDiaryMessage('');
    setAiBusy(false);
  }, []);

  const findWithNano = useCallback(async (value: string, availableRecords: Entry[]) => {
    search(value);
    const question = value.trim();
    if (!question) return;
    const request = searchId.current;
    setAiBusy(true);
    try {
      if (account && !example) {
        try {
          const fallback = await createRole2Diary(db, account).recall(question);
          if (request !== searchId.current) return;
          if (fallback.status === 'clarification') {
            setClarification(fallback.question);
            return;
          }
          setAiMatches(fallback.status === 'match'
            ? availableRecords.filter(item => item.id === fallback.source.sourceEntryId) : []);
        } catch {
          if (request !== searchId.current) return;
          setDiaryMessage('The diary index could not be read. Searching the saved notes directly.');
          setAiMatches(findEntries(availableRecords, question));
        }
      }
      if (!anchorNative) return;
      const candidates = selectLocalEvidence(availableRecords, question);
      if (!candidates.length) return;
      const result = await anchorNative.generateLocal(localRecallPrompt(question, candidates), preview);
      if (request !== searchId.current) return;
      setAiMessage(result.modelName + ' · ' + (result.inferenceSource || 'device-only request'));
      let matched: Entry[];
      try {
        matched = readMatchedEvidence(result.text, candidates);
      } catch {
        setAiMessage(result.modelName + ' ran on this phone, but its answer could not be read. Showing local search.');
        return;
      }
      const evidence = matched.sort((a, b) => {
        const eventA = a.eventTime ? Date.parse(a.eventTime) : -Infinity;
        const eventB = b.eventTime ? Date.parse(b.eventTime) : -Infinity;
        return (eventB - eventA) || (Date.parse(b.recordedAt) - Date.parse(a.recordedAt));
      });
      if (request !== searchId.current) return;
      setAiMatches(current => current?.length && !evidence.length ? current : evidence);
    } catch (error) {
      if (request === searchId.current) setAiMessage(nanoFailureMessage(error) + ' Showing local search.');
    } finally {
      if (request === searchId.current) setAiBusy(false);
    }
  }, [account, db, example, preview, search]);

  useFocusEffect(useCallback(() => {
    let active = true;
    setAiBusy(false);
    setListening(false);
    setPreview(isPreviewNano());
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
      voiceRequest.current++;
      diaryDictation?.cancel();
    };
  }, [db, example, findWithNano]));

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
    const voice = diaryDictation;
    if (!voice) return;
    const request = ++voiceRequest.current;
    setListening(true);
    setVoiceMessage('Getting the microphone ready…');
    try {
      if (!(await requestRecordingPermissionsAsync()).granted) { setVoiceMessage('Allow microphone access or type your question.'); return; }
      if (request !== voiceRequest.current) return;
      const transcript = (await voice.listenOnce(() => setVoiceMessage('Speak now.'))).trim();
      if (request !== voiceRequest.current) return;
      if (transcript) void findWithNano(transcript, records);
      setVoiceMessage(transcript ? '' : 'I didn’t hear a question. Try again or type it.');
    } catch { if (request === voiceRequest.current) setVoiceMessage('Voice input is unavailable. You can type your question.'); }
    finally { if (request === voiceRequest.current) setListening(false); }
  }

  const hasNoNotes = !example && ready && !error && !records.length;
  return <Screen>
    {example && <Body>Example diary</Body>}
    <>
      <Heading>What are you looking for?</Heading>
      {diaryDictation && <Action primary disabled={listening || aiBusy || !ready}
        label={listening ? 'Listening…' : 'Say your question'} onPress={() => void askAloud()} />}
      <TextInput accessibilityLabel="Type your question" placeholder="Type your question" placeholderTextColor={colors.muted}
        value={query} onChangeText={setQuery}
        onSubmitEditing={() => { if (!aiBusy && !listening && ready) void findWithNano(query, records); }}
        returnKeyType="search" style={styles.input} />
      <Action primary={!diaryDictation} disabled={!query.trim() || aiBusy || listening || !ready}
        label="Search" onPress={() => void findWithNano(query, records)} />
      {listening && <Action label="Finish speaking" onPress={() => diaryDictation?.finish()} />}
      {listening && <Action label="Cancel listening" onPress={() => diaryDictation?.cancel()} />}
    </>
    {voiceMessage || aiBusy ? <Text accessibilityLiveRegion="polite" style={styles.body}>
      {aiBusy ? 'Looking in your diary…' : voiceMessage}
    </Text> : null}
    {error && <Body>Could not open your diary. Try going back and opening it again.</Body>}
    {clarification ? <Text accessibilityLiveRegion="polite" style={styles.body}>{clarification}</Text> : null}
    {ready && !aiBusy && !hasNoNotes && !clarification && Boolean(submitted) && !entry &&
      <Text accessibilityLiveRegion="polite" style={styles.body}>I couldn’t find that. Try another word or open your diary.</Text>}
    {example && !entry && <Action disabled={aiBusy || !ready} label="Try “Where are my spectacles?”"
      onPress={() => void findWithNano('Where are my spectacles?', records)} />}
    {entry && <Card>
      <Heading>{example ? 'From the example diary' : 'From your diary'}</Heading>
      <Text accessibilityLiveRegion="polite" style={find.quote}>{entry.text}</Text>
      <Body>{new Date(entry.eventTime ?? entry.recordedAt).toLocaleDateString(undefined,
        { month: 'long', day: 'numeric', year: 'numeric' })}
        {example ? ' · Example' : account ? ' · ' + account.displayName : ''}
      </Body>
      {anchorNative && <Action primary label="Read it to me" onPress={() => void readAloud(entry.text)} />}
      <Action label="Open original memory" onPress={() => router.push({ pathname: '/diary', params: { id: entry.id, sample } })} />
    </Card>}
    {hasNoNotes ? <Card>
      <Heading>Your diary is empty</Heading>
      <Action primary label="Save a memory" onPress={() => router.replace('/capture')} />
      <Action label="Try an example" onPress={() => router.push({ pathname: '/find', params: { sample: 'yes' } })} />
    </Card> : null}
    {!hasNoNotes && <Action label="Open my diary" onPress={() => router.push('/browse')} />}
    {(aiMessage || diaryMessage || matches.length > 1) && <Action
      label={showDetails ? 'Hide search details' : 'Search details'} onPress={() => setShowDetails(value => !value)} />}
    {showDetails && <>
      {aiMessage ? <Body>{aiMessage}</Body> : null}
      {diaryMessage ? <Body>{diaryMessage}</Body> : null}
      {matches.slice(1).map(item => <Action key={item.id}
        label={`Earlier entry · ${new Date(item.eventTime ?? item.recordedAt).toLocaleDateString()}`}
        onPress={() => router.push({ pathname: '/diary', params: { id: item.id, sample } })} />)}
    </>}
  </Screen>;
}

const find = StyleSheet.create({
  quote: { fontSize: 23, lineHeight: 32, color: colors.ink },
});
