import { useAudioPlayer } from 'expo-audio';
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Alert, Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { EntryContent } from '../components/entry';
import { Action, Body, Screen, colors } from '../components/ui';
import { useShared } from '../services/shared-session';
import { type Entry, readEntries, readPreference, removeEntry, writePreference } from '../services/diary';
import { examples } from '../services/examples';

export default function Diary() {
  const db = useSQLiteContext();
  const { account } = useShared();
  const { id, sample } = useLocalSearchParams<{ id?: string; sample?: string }>();
  const example = sample === 'yes';
  const [entries, setEntries] = useState<Entry[]>([]);
  const [index, setIndex] = useState(0);
  const [sound, setSound] = useState(false);
  const [reduced, setReduced] = useState(true);
  const [showIndex, setShowIndex] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  const scrollStart = useRef({ x: 0, y: 0 });
  const [turnProgress] = useState(() => new Animated.Value(1));
  const player = useAudioPlayer(require('../../assets/page-turn.wav'));
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setReduced);
    const listener = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    return () => listener.remove();
  }, []);
  useFocusEffect(useCallback(() => {
    let active = true;
    void Promise.all([example ? examples : readEntries(db), readPreference(db, 'pageSound', false)]).then(([items, enabled]) => {
      if (!active) return;
      setEntries(items);
      setIndex(previous => id ? Math.max(0, items.findIndex(item => item.id === id)) : Math.min(previous, Math.max(0, items.length - 1)));
      setSound(enabled);
      setLoaded(true);
    }).catch(() => { if (active) setError('Could not open the diary.'); });
    return () => { active = false; };
  }, [db, id, example]));

  function turn(page: number, userInitiated = true) {
    if (page === index || page < 0 || page >= entries.length) return;
    setIndex(page);
    if (!reduced) {
      turnProgress.setValue(0);
      Animated.timing(turnProgress, { toValue: 1, duration: 380, useNativeDriver: true }).start();
    }
    if (sound && userInitiated) void player.seekTo(0).then(() => player.play()).catch(() => undefined);
    AccessibilityInfo.announceForAccessibility(`Page ${page + 1} of ${entries.length}`);
  }
  const entry = entries[index];
  function confirmDelete() {
    if (!entry) return;
    Alert.alert('Delete this memory?', 'The entry and its local attachments will be removed.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => void removeEntry(db, entry.id, account ?? undefined).then(() => {
        setEntries(entries.filter(item => item.id !== entry.id));
        setIndex(Math.max(0, Math.min(index, entries.length - 2)));
      }).catch(() => setError('Could not delete the memory.')) },
    ]);
  }

  return <Screen>
    <Stack.Screen options={{ headerRight: () => <Pressable accessibilityRole="switch" accessibilityLabel="Page sound" accessibilityState={{ checked: sound }}
      onPress={() => {
        const previous = sound;
        setSound(!previous);
        void writePreference(db, 'pageSound', !previous).catch(() => { setSound(previous); setError('Could not save the sound setting.'); });
      }} style={{ minHeight: 48, justifyContent: 'center', paddingHorizontal: 8 }}>
      <Text style={{ color: colors.ink, fontSize: 13, fontWeight: '600' }}>{sound ? 'Sound on' : 'Page sound'}</Text>
    </Pressable> }} />
    {error ? <Body>{error}</Body> : null}
    <View style={book.cover}>
      <View pointerEvents="none" style={book.spine} />
      <View pointerEvents="none" style={book.edges} />
      <Animated.View style={[book.page, { transform: [{ perspective: 1100 }, { rotateY: turnProgress.interpolate({ inputRange: [0, 1], outputRange: ['-58deg', '0deg'] }) }] }]}
        onTouchStart={({ nativeEvent }) => { scrollStart.current = { x: nativeEvent.pageX, y: nativeEvent.pageY }; }}
        onTouchEnd={({ nativeEvent }) => {
          const x = nativeEvent.pageX - scrollStart.current.x;
          const y = nativeEvent.pageY - scrollStart.current.y;
          if (Math.abs(x) > 70 && Math.abs(x) > Math.abs(y) * 2) turn(index + (x < 0 ? 1 : -1));
        }}>
        <View pointerEvents="none" style={book.margin} />
        <View pointerEvents="none" style={book.bookmark} />
        <Text style={book.eyebrow}>{example ? 'FICTIONAL EXAMPLE' : 'PRIVATE JOURNAL'}</Text>
        <Text accessibilityRole="header" style={book.title}>{entry ? new Date(entry.recordedAt).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) : 'My diary'}</Text>
        <View style={book.rule} />
        {entry ? <EntryContent key={entry.id} entry={entry} page /> : <Body>{loaded ? 'Your story starts on this page. Save a memory to make it yours.' : 'Opening your diary…'}</Body>}
        <View style={book.footer}><Text style={book.eyebrow}>{entry ? `PAGE ${index + 1} OF ${entries.length}` : 'FIRST PAGE'}</Text></View>
        <View pointerEvents="none" style={book.corner} />
      </Animated.View>
      <View pointerEvents="none" style={book.rings} importantForAccessibility="no">
        {Array.from({ length: 8 }, (_, ring) => <View key={ring} style={book.ring}><View style={book.ringHole} /></View>)}
      </View>
    </View>
    {!entry && loaded && <Action label="Open example diary" onPress={() => router.push({ pathname: '/diary', params: { sample: 'yes' } })} />}
    {entry && <>
      <View style={book.navigation}>
        <View style={book.navButton}><Action label="‹ Previous" disabled={index === 0} onPress={() => turn(index - 1)} /></View>
        <View style={book.navButton}><Action primary label="Next ›" disabled={index === entries.length - 1} onPress={() => turn(index + 1)} /></View>
      </View>
      <Action label={showIndex ? 'Hide date index' : 'Browse by date'} onPress={() => setShowIndex(!showIndex)} />
      {showIndex && entries.map((item, page) => <Action key={item.id} label={`${new Date(item.recordedAt).toLocaleDateString()} · Page ${page + 1}`} onPress={() => { turn(page); setShowIndex(false); }} />)}
      {!example && <><Action label="Edit memory" onPress={() => router.push({ pathname: '/capture', params: { id: entry.id } })} />
      <Action label="Delete memory" onPress={confirmDelete} /></>}
    </>}
    {example ? <Action label="Search example diary" onPress={() => router.push({ pathname: '/find', params: { sample: 'yes' } })} /> : <Action primary label="Save a memory" onPress={() => router.push('/capture')} />}
  </Screen>;
}

const book = StyleSheet.create({
  cover: { backgroundColor: '#b5a98f', borderRadius: 16, paddingTop: 3, paddingBottom: 12, paddingLeft: 13, paddingRight: 3, elevation: 5 },
  spine: { position: 'absolute', top: 3, bottom: 3, left: 5, width: 12, borderRadius: 7, borderLeftWidth: 2, borderLeftColor: '#7596ba', backgroundColor: '#21476f' },
  edges: { position: 'absolute', left: 23, right: 10, bottom: 8, height: 26, borderRadius: 5, borderBottomWidth: 4, borderColor: '#d1c6ad', backgroundColor: '#eee4cd' },
  page: { backgroundColor: '#fffaf0', paddingTop: 32, paddingBottom: 22, paddingLeft: 27, paddingRight: 18, borderTopRightRadius: 9, borderBottomRightRadius: 14, minHeight: 340, gap: 13 },
  margin: { position: 'absolute', left: 14, top: 15, bottom: 17, width: 1, backgroundColor: '#cfbcae' },
  bookmark: { position: 'absolute', width: 17, height: 33, right: 22, top: 0, borderBottomLeftRadius: 7, borderBottomRightRadius: 7, backgroundColor: '#356f9d' },
  eyebrow: { color: '#43566e', fontSize: 11, fontWeight: '700', letterSpacing: 1.4 },
  title: { color: colors.ink, fontFamily: 'serif', fontSize: 30, fontWeight: '700' },
  rule: { height: 1, backgroundColor: '#d9cdb8', marginBottom: 1 },
  footer: { flex: 1, justifyContent: 'flex-end', alignItems: 'center', minHeight: 36 },
  corner: { position: 'absolute', right: 0, bottom: 0, width: 0, height: 0, borderBottomWidth: 22, borderLeftWidth: 22, borderLeftColor: 'transparent', borderBottomColor: '#e5d9bf' },
  navigation: { flexDirection: 'row', gap: 10 },
  navButton: { flex: 1 },
  rings: { position: 'absolute', left: 0, top: 22, bottom: 27, justifyContent: 'space-between' },
  ring: { backgroundColor: '#326891', width: 27, height: 7, borderRadius: 4, borderTopWidth: 2, borderTopColor: '#709dc1', alignItems: 'flex-end', paddingRight: 2 },
  ringHole: { height: 4, width: 4, borderRadius: 2, backgroundColor: '#102748' },
});
