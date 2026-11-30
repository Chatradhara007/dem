import Feather from '@expo/vector-icons/Feather';
import { router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Action, Body, Screen, colors } from '../components/ui';
import { type Entry, readEntries } from '../services/diary';

export default function Browse() {
  const db = useSQLiteContext();
  const [entries, setEntries] = useState<Entry[]>();
  const [error, setError] = useState(false);
  useFocusEffect(useCallback(() => {
    let active = true;
    void readEntries(db).then(items => { if (active) { setEntries(items); setError(false); } })
      .catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [db]));

  return <Screen>
    {entries && entries.length > 0 && <Text style={list.kicker}>{entries.length} {entries.length === 1 ? 'memory' : 'memories'}</Text>}
    {error && <Body>Could not load your diary.</Body>}
    {entries?.map((entry, index) => {
      const photo = entry.attachments.find(item => item.kind === 'photo');
      const date = new Date(entry.recordedAt).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
      return <Pressable accessibilityRole="button" key={entry.id} style={[list.row, index === 0 && { backgroundColor: '#e3f0fd' }]}
        onPress={() => router.push({ pathname: '/diary', params: { id: entry.id } })}>
        {photo ? <Image source={{ uri: photo.uri }} style={list.image} /> : <View style={list.placeholder}><Feather name="book-open" size={22} color={colors.blue} /></View>}
        <View style={{ flex: 1, gap: 4 }}><Text style={list.date}>{date}</Text><Text numberOfLines={2} style={{ color: colors.ink, fontSize: 16 }}>{entry.text || 'Media entry'}</Text></View>
        <Feather name="chevron-right" size={20} color={colors.muted} />
      </Pressable>;
    })}
    {entries?.length === 0 && <View style={list.empty}>
      <View style={list.placeholder}><Feather name="book-open" size={26} color={colors.blue} /></View>
      <Text style={list.emptyTitle}>A fresh page</Text>
      <Text style={list.emptyCopy}>Your saved memories will appear here.</Text>
    </View>}
    <Action primary label="Capture a memory" onPress={() => router.push('/capture')} />
    {entries?.length === 0 && <Action label="Open example diary" onPress={() => router.push({ pathname: '/diary', params: { sample: 'yes' } })} />}
  </Screen>;
}

const list = StyleSheet.create({
  kicker: { fontSize: 15, color: colors.muted, fontWeight: '600' },
  empty: { alignItems: 'center', padding: 24, gap: 9, borderRadius: 19, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.white },
  emptyTitle: { fontFamily: 'serif', fontWeight: '700', fontSize: 24, color: colors.ink },
  emptyCopy: { textAlign: 'center', fontSize: 16, color: colors.muted },
  row: { minHeight: 76, padding: 10, flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderColor: '#d8e4ef', borderRadius: 14, backgroundColor: colors.white },
  image: { width: 64, height: 61, borderRadius: 8 },
  placeholder: { width: 64, height: 61, borderRadius: 8, backgroundColor: colors.mist, alignItems: 'center', justifyContent: 'center' },
  date: { color: colors.ink, fontWeight: '800', fontSize: 17 },
});
