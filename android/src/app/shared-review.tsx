import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useRef, useState } from 'react';
import { Action, Body, Card, Heading, Screen } from '../components/ui';
import { readPreference, writePreference } from '../services/diary';

type ReviewState = 'pending' | 'approved' | 'rejected';
const demo = [
  { id: 'memory', heading: 'Family memory from Anya', summary: 'We had tea on the balcony after Sunday lunch.' },
  { id: 'visit', heading: 'Visit proposal from Anya', summary: 'Sunday, 6 December 2026 at 3:00 PM · Asia/Kolkata' },
];

export default function SharedReview() {
  const db = useSQLiteContext();
  const [states, setStates] = useState<Record<string, ReviewState>>({});
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState(false);
  const locked = useRef(true);

  useEffect(() => {
    void readPreference<Record<string, ReviewState>>(db, 'demoSharedReview', {}).then(setStates)
      .catch(() => setError(true)).finally(() => { locked.current = false; setBusy(false); });
  }, [db]);

  async function update(id: string, status: ReviewState) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    try {
      const next = { ...states, [id]: status };
      await writePreference(db, 'demoSharedReview', next);
      setStates(next);
      setError(false);
    } catch { setError(true); }
    finally { locked.current = false; setBusy(false); }
  }

  return <Screen>
    <Heading>Review shared items</Heading>
    <Body>These are fictional examples. Changes stay in this preview.</Body>
    {demo.map(item => {
      const state = states[item.id] ?? 'pending';
      return <Card key={item.id}>
        <Heading>{item.heading}</Heading>
        <Body>{item.summary}</Body>
        {state === 'pending' ? <>
          <Action primary disabled={busy} label={item.id === 'visit' ? 'Accept visit' : 'Approve memory'} onPress={() => void update(item.id, 'approved')} />
          <Action disabled={busy} label={item.id === 'visit' ? 'Decline visit' : 'Reject memory'} onPress={() => void update(item.id, 'rejected')} />
        </> : <>
          <Body>{state === 'approved' ? 'Approved in this preview' : 'Declined in this preview'}</Body>
          <Action disabled={busy} label="Reset example" onPress={() => void update(item.id, 'pending')} />
        </>}
      </Card>;
    })}
    {error && <Body>Could not update the preview.</Body>}
  </Screen>;
}
