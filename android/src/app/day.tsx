import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Action, Body, Card, Screen, colors, styles } from '../components/ui';
import { readPreference, writePreference } from '../services/diary';

import { useShared } from '../services/shared-session';

type Item = { id: string; title: string; time: string; done: boolean };

export default function MyDay() {
  const db = useSQLiteContext();
  const shared = useShared();
  const { occurrenceId } = useLocalSearchParams<{ occurrenceId?: string }>();
  const [updatingShared, setUpdatingShared] = useState(false);
  const visits = shared.occurrences.flatMap(occurrence => {
    const task = shared.tasks.find(item => item.id === occurrence.taskId);
    return task ? [{ occurrence, task }] : [];
  }).sort((a, b) => Number(b.occurrence.id === occurrenceId) - Number(a.occurrence.id === occurrenceId) ||
    Date.parse(a.occurrence.scheduledAt) - Date.parse(b.occurrence.scheduledAt));

  async function updateVisit(occurrence: typeof shared.occurrences[number], status: 'done' | 'scheduled' | 'snoozed') {
    if (updatingShared) return;
    setUpdatingShared(true);
    setMessage('');
    try { await shared.update(occurrence, status); }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Could not update this visit.'); }
    finally { setUpdatingShared(false); }
  }
  const [now, setNow] = useState(() => new Date());
  const [items, setItems] = useState<Item[]>([]);
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState('');
  const [time, setTime] = useState('');
  const [message, setMessage] = useState('');
  const pending = useRef(false);
  const key = 'agenda:' + now.toDateString();

  useFocusEffect(useCallback(() => {
    setNow(new Date());
    let active = true;
    void readPreference<Item[]>(db, key, []).then(result => { if (active) setItems(result); })
      .catch(() => { if (active) setMessage('Could not load today’s items.'); });
    return () => { active = false; };
  }, [db, key]));

  async function save(next: Item[], after?: () => void) {
    if (pending.current) return;
    pending.current = true;
    try {
      await writePreference(db, key, next);
      setItems(next);
      setMessage('');
      after?.();
    } catch { setMessage('Could not save today’s items.'); }
    finally { pending.current = false; }
  }

  function add() {
    if (!title.trim() || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) {
      setMessage('Enter an activity and a time such as 09:00 or 14:30.');
      return;
    }
    const next = [...items, { id: String(items.length + 1), title: title.trim(), time, done: false }].sort((a, b) => a.time.localeCompare(b.time));
    void save(next, () => { setAdding(false); setTitle(''); setTime(''); });
  }

  function localTime(value: string) {
    const [hour, minute] = value.split(':').map(Number);
    const date = new Date(now);
    date.setHours(hour, minute, 0, 0);
    return date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  }

  return <Screen>
    <Text accessibilityRole="header" style={agenda.heading}>Today, {now.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}</Text>
    {!items.length && <Body>No activities for today. Add one to start your list.</Body>}
    {items.map(item => <Pressable key={item.id} accessibilityRole="checkbox" accessibilityState={{ checked: item.done }}
      accessibilityLabel={localTime(item.time) + ' ' + item.title} style={agenda.row}
      onPress={() => void save(items.map(current => current.id === item.id ? { ...current, done: !current.done } : current))}>
      <View style={[agenda.checkbox, item.done && agenda.checked]}>{item.done && <Text style={{ color: colors.white }}>✓</Text>}</View>
      <Text style={agenda.time}>{localTime(item.time)}</Text>
      <Text style={[agenda.activity, item.done && { textDecorationLine: 'line-through' }]}>{item.title}</Text>
    </Pressable>)}
    {adding ? <>
      <TextInput accessibilityLabel="Activity" style={styles.input} placeholder="Activity" value={title} onChangeText={setTitle} />
      <TextInput accessibilityLabel="Time" style={styles.input} placeholder="Time (HH:MM)" value={time} onChangeText={setTime} />
      <Action primary label="Save item" onPress={add} />
      <Action label="Cancel" onPress={() => { setAdding(false); setMessage(''); }} />
    </> : <Action label="+  Add an item" onPress={() => setAdding(true)} />}
    {visits.map(({ occurrence, task }) => <Card key={occurrence.id}>
      <Text style={agenda.activity}>{task.title}</Text>
      <Body>{new Date(occurrence.snoozeUntil ?? occurrence.scheduledAt).toLocaleString()}</Body>
      <Body>{occurrence.status === 'done' ? 'Done' : occurrence.status === 'snoozed' ? 'Snoozed' : 'Shared visit'}</Body>
      {occurrence.status === 'done' ? <Action disabled={updatingShared} label="Undo" onPress={() => void updateVisit(occurrence, 'scheduled')} />
        : <>
          <Action disabled={updatingShared} label="Done" onPress={() => void updateVisit(occurrence, 'done')} />
          <Action disabled={updatingShared} label="Snooze 10 minutes" onPress={() => void updateVisit(occurrence, 'snoozed')} />
        </>}
    </Card>)}
    {message ? <Body>{message}</Body> : null}
    <Action label={shared.configured ? 'Review shared visits' : 'Preview shared approvals'} onPress={() => router.push('/shared-review')} />
  </Screen>;
}

const agenda = StyleSheet.create({
  heading: { color: colors.ink, fontSize: 21, fontWeight: '800', marginVertical: 4 },
  row: { backgroundColor: colors.white, borderRadius: 13, borderColor: colors.line, borderWidth: 1, minHeight: 56, alignItems: 'center', padding: 10, gap: 10, flexDirection: 'row' },
  checkbox: { width: 22, height: 22, borderColor: colors.line, borderWidth: 2, borderRadius: 5, alignItems: 'center', justifyContent: 'center' },
  checked: { backgroundColor: colors.blue, borderColor: colors.blue },
  time: { color: colors.ink, fontSize: 15, fontWeight: '700', width: 82 },
  activity: { color: colors.ink, fontSize: 17, flex: 1 },
});
