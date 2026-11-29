import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useState } from 'react';
import { Action, Body, Card, Heading, Screen } from '../components/ui';
import { readEntries, type Entry } from '../services/diary';

export default function CheckIn() {
  const db = useSQLiteContext();
  const [recent, setRecent] = useState<Entry[]>([]);
  useEffect(() => {
    let active = true;
    void readEntries(db).then(entries => {
      if (active) setRecent(entries.filter(entry => entry.text).slice(0, 2));
    }).catch(() => undefined);
    return () => { active = false; };
  }, [db]);

  return <Screen>
    <Heading>Would you like to save a memory?</Heading>
    {recent.length > 0 && <Card>
      <Body>Recent memories</Body>
      {recent.map(entry => <Body key={entry.id}>{entry.text}</Body>)}
    </Card>}
    <Action primary label="Save a memory" onPress={() => router.replace('/capture')} />
    <Action label="Not now" onPress={() => router.replace('/')} />
  </Screen>;
}
