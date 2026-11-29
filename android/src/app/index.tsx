import Feather from '@expo/vector-icons/Feather';
import { router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { Animated, Easing, Image, Platform, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useReducedMotion } from '../components/motion';
import { type IconName, NavigationMenu } from '../components/navigation';
import { Screen, colors } from '../components/ui';
import { type Entry, readEntries, readPreference } from '../services/diary';

type AgendaItem = { title: string; time: string; done: boolean };

function shortcut(title: string, icon: IconName, onPress: () => void) {
  return { title, icon, onPress };
}

const shortcuts = [
  shortcut('My diary', 'book-open', () => router.push('/browse')),
  shortcut('Find a memory', 'search', () => router.push('/find')),
  shortcut('My day', 'calendar', () => router.push('/day')),
];

export default function Home() {
  const db = useSQLiteContext();
  const reduced = useReducedMotion();
  const [progress] = useState(() => new Animated.Value(1));
  const [date, setDate] = useState(() => new Date());
  const [entries, setEntries] = useState<Entry[]>([]);
  const [agenda, setAgenda] = useState<AgendaItem[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [issue, setIssue] = useState('');

  const load = useCallback(async () => {
    const now = new Date();
    const [memories, tasks] = await Promise.all([
      readEntries(db),
      readPreference<AgendaItem[]>(db, 'agenda:' + now.toDateString(), []),
    ]);
    return { now, memories, tasks };
  }, [db]);

  useFocusEffect(useCallback(() => {
    let active = true;
    void load().then(({ now, memories, tasks }) => {
      if (!active) return;
      setDate(now);
      setEntries(memories);
      setAgenda(tasks);
      setIssue('');
    }).catch(() => { if (active) setIssue('Could not refresh your diary or plans.'); });
    if (!reduced) {
      progress.setValue(0);
      Animated.timing(progress, { toValue: 1, duration: 330, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== 'web' }).start();
    } else progress.setValue(1);
    return () => { active = false; progress.stopAnimation(); };
  }, [load, progress, reduced]));

  async function refresh() {
    setRefreshing(true);
    try {
      const { now, memories, tasks } = await load();
      setDate(now);
      setEntries(memories);
      setAgenda(tasks);
      setIssue('');
    } catch { setIssue('Could not refresh your diary or plans.'); }
    finally { setRefreshing(false); }
  }

  const next = agenda.find(item => !item.done);

  return <SafeAreaView style={home.safe} edges={['top', 'left', 'right']}>
    <View style={home.masthead}>
      <NavigationMenu />
      <View style={home.wordmark}>
        <Feather name="anchor" size={21} color={colors.blue} />
        <Text style={home.brand}>Anchor</Text>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel="Call family" onPress={() => router.push({ pathname: '/contacts', params: { mode: 'family' } })} style={({ pressed }) => [home.mastButton, pressed && home.pressed]}>
        <Feather name="phone" size={20} color={colors.blue} />
      </Pressable>
    </View>
    <Screen contentContainerStyle={home.content} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} tintColor={colors.blue} />}>
      <Animated.View style={[home.sections, { opacity: progress, transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [9, 0] }) }] }]}>
        <View style={home.intro}>
          <Text style={home.date}>{date.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</Text>
          <Text accessibilityRole="header" style={home.title}>Today</Text>
        </View>
        <View style={home.hero}>
          <Image accessible={false} source={require('../../assets/journal-cover.jpg')} resizeMode="cover" style={home.heroArt} />
          <View pointerEvents="none" style={home.tint} />
          <View style={home.heroCopy}>
            <Text style={home.heroTitle}>Save a memory</Text>
            <Text style={home.heroDescription}>Write a note, record your voice, or add a photo.</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="New memory" onPress={() => router.push('/capture')} style={({ pressed }) => [home.heroButton, pressed && home.pressed]}>
              <Feather name="plus" size={20} color={colors.ink} />
              <Text style={home.heroButtonText}>New memory</Text>
            </Pressable>
          </View>
        </View>

        <View style={home.shortcuts}>
          {shortcuts.map(({ title, icon, onPress }) => <Pressable key={title} accessibilityRole="button" accessibilityLabel={title} onPress={onPress}
            style={({ pressed }) => [home.shortcut, pressed && home.pressed]}>
            <View style={home.shortcutIcon}><Feather name={icon} size={21} color={colors.blue} /></View>
            <Text style={home.shortcutLabel}>{title}</Text>
          </Pressable>)}
        </View>

        <View style={home.section}>
          <View style={home.sectionHeading}>
            <Text accessibilityRole="header" style={home.sectionTitle}>Recent memories</Text>
            {entries.length > 0 && <Pressable accessibilityRole="button" onPress={() => router.push('/browse')} style={home.textButton}><Text style={home.link}>See all</Text></Pressable>}
          </View>
          {issue ? <Text accessibilityLiveRegion="polite" style={home.muted}>{issue}</Text> : null}
          {entries.length ? <View style={home.list}>
            {entries.slice(0, 2).map(entry => {
              const photo = entry.attachments.find(item => item.kind === 'photo');
              return <Pressable key={entry.id} accessibilityRole="button" onPress={() => router.push({ pathname: '/diary', params: { id: entry.id } })}
                style={({ pressed }) => [home.record, pressed && home.pressed]}>
                {photo ? <Image source={{ uri: photo.uri }} style={home.thumbnail} /> : <View style={home.thumbnail}><Feather name={entry.attachments.some(item => item.kind === 'audio') ? 'mic' : 'file-text'} color={colors.blue} size={20} /></View>}
                <View style={home.recordCopy}>
                  <Text style={home.recordDate}>{new Date(entry.recordedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</Text>
                  <Text numberOfLines={2} style={home.recordText}>{entry.text || (photo ? 'Photo memory' : 'Voice memory')}</Text>
                </View>
                <Feather name="chevron-right" size={18} color={colors.muted} />
              </Pressable>;
            })}
          </View> : <View style={home.empty}>
            <Text style={home.muted}>Your diary is empty.</Text>
            <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: '/diary', params: { sample: 'yes' } })} style={home.textButton}>
              <Text style={home.link}>Open example diary</Text>
            </Pressable>
          </View>}
        </View>

        <View style={home.section}>
          <Text accessibilityRole="header" style={home.sectionTitle}>Today’s plans</Text>
          <Pressable accessibilityRole="button" onPress={() => router.push('/day')} style={({ pressed }) => [home.record, home.plan, pressed && home.pressed]}>
            <View style={home.shortcutIcon}><Feather name="clock" color={colors.blue} size={20} /></View>
            <View style={home.recordCopy}>
              <Text style={home.recordText}>{next ? next.title : agenda.length ? 'All items marked done' : 'No plans for today'}</Text>
              <Text style={home.muted}>{next ? next.time : 'Open My day'}</Text>
            </View>
            <Feather name="chevron-right" size={18} color={colors.muted} />
          </Pressable>
        </View>
      </Animated.View>
    </Screen>
  </SafeAreaView>;
}

const home = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.paper },
  masthead: { width: '100%', maxWidth: 620, alignSelf: 'center', paddingHorizontal: 13, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 3, paddingBottom: 4 },
  wordmark: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  brand: { color: colors.ink, fontFamily: 'serif', fontSize: 25, fontWeight: '700' },
  mastButton: { width: 48, height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  content: { paddingTop: 8 },
  sections: { gap: 22 },
  intro: { gap: 2 },
  date: { fontSize: 15, lineHeight: 20, color: colors.muted, fontWeight: '600' },
  title: { color: colors.ink, fontFamily: 'serif', fontSize: 44, lineHeight: 52, fontWeight: '700' },
  hero: { position: 'relative', backgroundColor: '#173b57', borderRadius: 22, overflow: 'hidden', minHeight: 211, justifyContent: 'center' },
  heroArt: { ...StyleSheet.absoluteFill, width: '100%', height: '100%' },
  tint: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(9,25,40,0.37)' },
  heroCopy: { padding: 20, gap: 8 },
  heroTitle: { color: colors.white, fontFamily: 'serif', fontSize: 30, lineHeight: 36, fontWeight: '700' },
  heroDescription: { color: '#edf5fa', maxWidth: 205, fontSize: 16, lineHeight: 22 },
  heroButton: { alignSelf: 'flex-start', minHeight: 49, marginTop: 7, borderRadius: 12, backgroundColor: '#f7fbfd', paddingHorizontal: 13, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 7 },
  heroButtonText: { color: colors.ink, fontWeight: '800', fontSize: 16, flexShrink: 1 },
  pressed: { opacity: 0.74 },
  shortcuts: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  shortcut: { flexGrow: 1, flexBasis: 84, paddingHorizontal: 8, paddingVertical: 12, minHeight: 98, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line, borderRadius: 15, alignItems: 'center', gap: 7 },
  shortcutIcon: { backgroundColor: colors.mist, width: 37, height: 37, alignItems: 'center', justifyContent: 'center', borderRadius: 11 },
  shortcutLabel: { color: colors.ink, textAlign: 'center', fontWeight: '700', fontSize: 14 },
  section: { gap: 9 },
  sectionHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  sectionTitle: { flexShrink: 1, fontFamily: 'serif', fontSize: 24, fontWeight: '700', color: colors.ink },
  textButton: { minHeight: 44, justifyContent: 'center', paddingVertical: 4 },
  link: { color: colors.blue, fontSize: 15, fontWeight: '800' },
  list: { gap: 8 },
  record: { flexDirection: 'row', alignItems: 'center', borderRadius: 15, borderColor: colors.line, borderWidth: 1, gap: 12, padding: 11, minHeight: 68, backgroundColor: colors.white },
  recordCopy: { flex: 1, gap: 3, minWidth: 0 },
  recordDate: { color: colors.blue, fontSize: 14, fontWeight: '700' },
  recordText: { color: colors.ink, fontSize: 16, lineHeight: 21, fontWeight: '700' },
  thumbnail: { width: 46, height: 46, backgroundColor: colors.mist, alignItems: 'center', justifyContent: 'center', borderRadius: 10 },
  empty: { padding: 13, borderWidth: 1, borderColor: colors.line, borderRadius: 15, backgroundColor: colors.white },
  muted: { color: colors.muted, fontSize: 15, lineHeight: 20 },
  plan: { backgroundColor: colors.mist },
});
