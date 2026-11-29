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
    {error && <Body>Could not load your diary.</Body>}
    {entries?.map((entry, index) => {
      const photo = entry.attachments.find(item => item.kind === 'photo');
      const date = new Date(entry.recordedAt).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
      return <Pressable accessibilityRole="button" key={entry.id} style={[list.row, index === 0 && { backgroundColor: '#e3f0fd' }]}
        onPress={() => router.push({ pathname: '/diary', params: { id: entry.id } })}>
        {photo ? <Image source={{ uri: photo.uri }} style={list.image} /> : <View style={list.placeholder}><Text style={list.date}>▤</Text></View>}
        <View style={{ flex: 1, gap: 4 }}><Text style={list.date}>{date}</Text><Text numberOfLines={2} style={{ color: colors.ink, fontSize: 16 }}>{entry.text || 'Media entry'}</Text></View>
        <Text style={list.date}>›</Text>
      </Pressable>;
    })}
    {entries?.length === 0 && <Body>Your diary is ready for its first memory.</Body>}
    <Action primary label="Capture a memory" onPress={() => router.push('/capture')} />
    {entries?.length === 0 && <Action label="Open example diary" onPress={() => router.push({ pathname: '/diary', params: { sample: 'yes' } })} />}
  </Screen>;
}

const list = StyleSheet.create({
  row: { minHeight: 76, padding: 10, flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderColor: '#d8e4ef', borderRadius: 14, backgroundColor: colors.white },
  image: { width: 64, height: 61, borderRadius: 8 },
  placeholder: { width: 64, height: 61, borderRadius: 8, backgroundColor: colors.mist, alignItems: 'center', justifyContent: 'center' },
  date: { color: colors.ink, fontWeight: '800', fontSize: 17 },
});
